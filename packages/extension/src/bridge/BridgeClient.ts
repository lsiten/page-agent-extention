import type { BridgeState } from './BridgeProtocol'
import { type BridgeCommand, type BridgeResult, handleCommand } from './CommandHandler'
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
	private reconnectOnClose = true // Flag to control reconnection behavior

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
		this.reconnectOnClose = true // Enable reconnection
		await this.connectNow('startup')
		// Note: No periodic reconnect timer. Auto-reconnect happens via backoff after disconnect.
	}

	/**
	 * Handle Service Worker activation - reconnect if disconnected
	 * Should be called from background script's activate event
	 */
	async onServiceWorkerActivate(): Promise<void> {
		console.log('[BridgeClient] Service Worker activated')
		if (this.state === 'idle' || this.state === 'failed') {
			console.log('[BridgeClient] Reconnecting after Service Worker activation')
			this.reconnectOnClose = true
			await this.connectNow('startup')
		}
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
		// Disable reconnection before closing
		this.reconnectOnClose = false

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

			// Send handshake to identify as extension
			if (this.ws) {
				this.ws.send(
					JSON.stringify({
						type: 'handshake',
						role: 'extension',
						ok: true,
					})
				)
			}
		}

		this.ws.onmessage = async (event) => {
			try {
				// Handle Blob data from WebSocket
				let data: string
				if (event.data instanceof Blob) {
					data = await event.data.text()
				} else {
					data = event.data
				}

				const command: BridgeCommand = JSON.parse(data)
				console.log('[BridgeClient] Received command:', command.action)

				const result: BridgeResult = await handleCommand(command)
				console.log('[BridgeClient] Sending result:', result.ok ? 'success' : 'error')

				if (this.ws && this.ws.readyState === WebSocket.OPEN) {
					this.ws.send(JSON.stringify(result))
				}
			} catch (error: unknown) {
				console.error('[BridgeClient] Message handling error:', error)
			}
		}

		this.ws.onclose = (event) => {
			// Check reconnectOnClose flag first
			if (!this.reconnectOnClose) {
				console.log('[BridgeClient] Manual close, not reconnecting')
				this.setState('idle')
				this.ws = null
				return
			}

			// Don't reconnect if closed by server due to new connection (code 4000)
			// or if closed normally (code 1000)
			if (event.code === 4000 || event.code === 1000) {
				console.log(
					`[BridgeClient] Connection closed (${event.code}: ${event.reason}), not reconnecting`
				)
				this.setState('idle')
				this.ws = null
				return
			}

			// Only reconnect on abnormal closure
			console.log(`[BridgeClient] Abnormal close (${event.code}), will reconnect`)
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
		// Don't start timer if autoReconnectEnabled is false
		if (!cfg.autoReconnectEnabled) return
		if (this.periodicTimer) return

		this.periodicTimer = globalThis.setInterval(async () => {
			// Re-check config each time in case it changed
			const currentCfg = await getConnectionConfig()
			if (shouldRunPeriodicReconnect(this.state, currentCfg.autoReconnectEnabled)) {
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
