import type { BridgeState } from './BridgeProtocol'
import { getConnectionConfig } from './ConnectionStore'
import { getBackoffDelayMs, shouldRunPeriodicReconnect } from './ReconnectPolicy'

type ConnectReason = 'startup' | 'manual' | 'periodic' | 'backoff'

export interface BridgeClientOptions {
	endpoint: string
	webSocketFactory?: (endpoint: string) => WebSocket
}

export class BridgeClient {
	private ws: WebSocket | null = null
	private state: BridgeState = 'idle'
	private reconnectAttempt = 0
	private periodicTimer: ReturnType<typeof setInterval> | null = null
	private endpoint: string
	private webSocketFactory: (endpoint: string) => WebSocket

	constructor(options: BridgeClientOptions) {
		this.endpoint = options.endpoint
		this.webSocketFactory =
			options.webSocketFactory ?? ((endpoint: string) => new WebSocket(endpoint))
	}

	canManualConnect(): boolean {
		return this.state === 'idle' || this.state === 'failed' || this.state === 'degraded'
	}

	__unsafeSetStateForTest(next: BridgeState): void {
		this.state = next
	}

	async start(): Promise<void> {
		const cfg = await getConnectionConfig()
		this.endpoint = cfg.endpoint || this.endpoint
		await this.connectNow('startup')
		await this.startPeriodicReconnect()
	}

	async manualConnect(): Promise<void> {
		await this.connectNow('manual')
	}

	private async connectNow(_reason: ConnectReason): Promise<void> {
		if (
			this.ws &&
			(this.state === 'connecting' || this.state === 'authenticating' || this.state === 'healthy')
		) {
			return
		}

		this.state = 'connecting'
		this.ws = this.webSocketFactory(this.endpoint)

		this.ws.onopen = () => {
			this.reconnectAttempt = 0
			this.state = 'healthy'
		}

		this.ws.onclose = () => {
			this.state = 'failed'
			this.ws = null
			void this.scheduleBackoffReconnect()
		}

		this.ws.onerror = () => {
			this.state = 'failed'
		}
	}

	private async scheduleBackoffReconnect(): Promise<void> {
		const cfg = await getConnectionConfig()
		if (!cfg.autoReconnectEnabled) return

		this.reconnectAttempt += 1
		this.state = 'reconnecting'
		const delay = getBackoffDelayMs(this.reconnectAttempt)
		globalThis.setTimeout(() => {
			void this.connectNow('backoff')
		}, delay)
	}

	private async startPeriodicReconnect(): Promise<void> {
		const cfg = await getConnectionConfig()
		if (this.periodicTimer) return

		this.periodicTimer = globalThis.setInterval(() => {
			if (shouldRunPeriodicReconnect(this.state, cfg.autoReconnectEnabled)) {
				void this.connectNow('periodic')
			}
		}, cfg.periodicReconnectSec * 1000)
	}
}
