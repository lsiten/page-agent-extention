import type { BridgeState } from './BridgeProtocol'
import { getConnectionConfig, setConnectionConfig } from './ConnectionStore'
import { getBackoffDelayMs, shouldRunPeriodicReconnect } from './ReconnectPolicy'

type ConnectReason = 'startup' | 'manual' | 'periodic' | 'backoff'

/**
 * Options for creating a BridgeClient
 */
export interface BridgeClientOptions {
	/** The WebSocket endpoint URL to connect to */
	endpoint: string
	/** Optional factory function for creating WebSocket instances */
	webSocketFactory?: (endpoint: string) => WebSocket
	/** Optional callback for state change notifications */
	onStateChange?: (state: BridgeState) => void
}

/**
 * BridgeClient manages the WebSocket connection to the bridge server
 * with automatic reconnection and state management.
 *
 * States:
 * - idle: Initial state, not connected
 * - connecting: Connection in progress
 * - authenticating: [Reserved for future use] Authentication in progress
 * - healthy: Connected and authenticated
 * - degraded: [Reserved for future use] Connected but with issues
 * - reconnecting: Waiting to reconnect after a failure
 * - failed: Connection failed
 */
export class BridgeClient {
	private ws: WebSocket | null = null
	private state: BridgeState = 'idle'
	private reconnectAttempt = 0
	private periodicTimer: ReturnType<typeof setInterval> | null = null
	private endpoint: string
	private webSocketFactory: (endpoint: string) => WebSocket
	private onStateChange?: (state: BridgeState) => void

	constructor(options: BridgeClientOptions) {
		this.endpoint = options.endpoint
		this.webSocketFactory =
			options.webSocketFactory ?? ((endpoint: string) => new WebSocket(endpoint))
		this.onStateChange = options.onStateChange
	}

	/**
	 * Check if manual connection is allowed from the current state
	 */
	canManualConnect(): boolean {
		return this.state === 'idle' || this.state === 'failed' || this.state === 'degraded'
	}

	/**
	 * UNSAFE: Directly set the state for testing purposes only
	 */
	__unsafeSetStateForTest(next: BridgeState): void {
		this.state = next
	}

	/**
	 * Get the current connection state
	 */
	getState(): BridgeState {
		return this.state
	}

	/**
	 * Start the client and initiate connection
	 */
	async start(): Promise<void> {
		const cfg = await getConnectionConfig()
		this.endpoint = cfg.endpoint || this.endpoint
		await this.connectNow('startup')
		await this.startPeriodicReconnect()
	}

	/**
	 * Manually initiate a connection
	 */
	async manualConnect(): Promise<void> {
		await this.connectNow('manual')
	}

	/**
	 * Update connection configuration and restart periodic reconnect if needed
	 */
	async setConnectionConfig(
		config: Partial<{
			endpoint: string
			autoReconnectEnabled: boolean
			periodicReconnectSec: number
			maxContinuousFailures: number
		}>
	): Promise<void> {
		await setConnectionConfig(config)
		if (config.periodicReconnectSec !== undefined) {
			await this.restartPeriodicReconnect()
		}
		if (config.endpoint !== undefined) {
			this.endpoint = config.endpoint
		}
	}

	/**
	 * Stop the client, clean up resources and close the connection
	 */
	stop(): void {
		// Clear periodic reconnect timer
		if (this.periodicTimer) {
			globalThis.clearInterval(this.periodicTimer)
			this.periodicTimer = null
		}

		// Close WebSocket connection
		if (this.ws) {
			this.ws.close()
			this.ws = null
		}

		// Reset state
		this.setState('idle')
		this.reconnectAttempt = 0
	}

	/**
	 * Set the internal state and notify subscribers
	 */
	private setState(next: BridgeState): void {
		if (this.state !== next) {
			this.state = next
			this.onStateChange?.(next)
		}
	}

	/**
	 * Initiate a WebSocket connection immediately
	 */
	private async connectNow(_reason: ConnectReason): Promise<void> {
		// Prevent multiple simultaneous connection attempts
		if (
			this.ws &&
			(this.state === 'connecting' || this.state === 'authenticating' || this.state === 'healthy')
		) {
			return
		}

		// Close existing connection if any
		if (this.ws) {
			this.ws.close()
			this.ws = null
		}

		this.setState('connecting')
		this.ws = this.webSocketFactory(this.endpoint)

		this.ws.onopen = () => {
			this.reconnectAttempt = 0
			this.setState('healthy')
		}

		this.ws.onclose = () => {
			this.setState('failed')
			this.ws = null
			void this.scheduleBackoffReconnect()
		}

		this.ws.onerror = () => {
			this.setState('failed')
		}
	}

	/**
	 * Schedule a reconnection with exponential backoff
	 */
	private async scheduleBackoffReconnect(): Promise<void> {
		const cfg = await getConnectionConfig()
		if (!cfg.autoReconnectEnabled) return

		this.reconnectAttempt += 1
		this.setState('reconnecting')
		const delay = getBackoffDelayMs(this.reconnectAttempt)
		globalThis.setTimeout(() => {
			void this.connectNow('backoff')
		}, delay)
	}

	/**
	 * Start the periodic reconnect timer
	 */
	private async startPeriodicReconnect(): Promise<void> {
		const cfg = await getConnectionConfig()
		if (this.periodicTimer) return

		this.periodicTimer = globalThis.setInterval(() => {
			if (shouldRunPeriodicReconnect(this.state, cfg.autoReconnectEnabled)) {
				void this.connectNow('periodic')
			}
		}, cfg.periodicReconnectSec * 1000)
	}

	/**
	 * Restart the periodic reconnect timer with fresh configuration
	 */
	private async restartPeriodicReconnect(): Promise<void> {
		// Clear existing timer
		if (this.periodicTimer) {
			globalThis.clearInterval(this.periodicTimer)
			this.periodicTimer = null
		}
		// Start fresh
		await this.startPeriodicReconnect()
	}
}
