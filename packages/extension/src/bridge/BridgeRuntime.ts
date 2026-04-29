import { BridgeClient } from './BridgeClient'
import type { BridgeState } from './BridgeProtocol'

/**
 * Update extension icon badge based on connection state
 */
function updateIconBadge(state: BridgeState): void {
	const stateConfig: Record<BridgeState, { text: string; color: string }> = {
		idle: { text: '', color: '#808080' },
		connecting: { text: '...', color: '#FFA500' },
		authenticating: { text: '...', color: '#FFA500' },
		healthy: { text: '✓', color: '#00C853' },
		degraded: { text: '!', color: '#FFA500' },
		reconnecting: { text: '↻', color: '#FFA500' },
		failed: { text: '✗', color: '#D32F2F' },
	}

	const config = stateConfig[state]
	chrome.action.setBadgeText({ text: config.text })
	chrome.action.setBadgeBackgroundColor({ color: config.color })
}

/**
 * Configuration options for BridgeRuntime
 */
export interface BridgeRuntimeConfig {
	/**
	 * WebSocket endpoint URL for the bridge connection
	 * @default 'ws://127.0.0.1:18765'
	 */
	endpoint?: string
}

/**
 * Interface for the bridge runtime instance
 */
export interface BridgeRuntime {
	/**
	 * Starts the bridge client connection
	 */
	start: () => Promise<void>
	/**
	 * Manually triggers a connection attempt
	 */
	manualConnect: () => Promise<void>
	/**
	 * Get the current connection state
	 */
	getState: () => string
	/**
	 * Handle Service Worker activation event - reconnects if disconnected
	 */
	onServiceWorkerActivate: () => Promise<void>
}

/**
 * Global singleton BridgeClient instance (shared across service worker lifecycle)
 */
let globalClient: BridgeClient | null = null

/**
 * Creates a bridge runtime instance for managing the WebSocket connection
 * Uses a global singleton BridgeClient to prevent multiple concurrent connections
 * @param config Optional configuration for the bridge runtime
 * @returns A bridge runtime instance with start and manualConnect methods
 */
export function createBridgeRuntime(config: BridgeRuntimeConfig = {}): BridgeRuntime {
	const endpoint = config.endpoint ?? 'ws://127.0.0.1:18765'

	// Reuse existing client if available
	if (!globalClient) {
		console.log('[BridgeRuntime] Creating new global BridgeClient instance')
		globalClient = new BridgeClient({
			endpoint,
			onStateChange: (state) => {
				console.log('[BridgeRuntime] State changed to:', state)

				// Update extension icon badge
				updateIconBadge(state)

				// Broadcast state to popup and other listeners
				chrome.runtime
					.sendMessage({
						type: 'BRIDGE_STATE_CHANGED',
						payload: { state },
					})
					.catch((err) => {
						// Ignore errors if no listeners
						console.debug('[BridgeRuntime] No listeners for state change:', err.message)
					})
			},
		})
	} else {
		console.log('[BridgeRuntime] Reusing existing global BridgeClient instance')
	}

	const client = globalClient

	return {
		async start(): Promise<void> {
			try {
				await client.start()
			} catch (error: unknown) {
				console.error('[BridgeRuntime] Failed to start bridge', error)
				throw error
			}
		},

		async manualConnect(): Promise<void> {
			try {
				await client.manualConnect()
			} catch (error: unknown) {
				console.error('[BridgeRuntime] Manual connect failed', error)
				throw error
			}
		},

		getState(): string {
			return client.getState()
		},

		/**
		 * Handle Service Worker activation event
		 */
		async onServiceWorkerActivate(): Promise<void> {
			try {
				await client.onServiceWorkerActivate()
			} catch (error: unknown) {
				console.error('[BridgeRuntime] Service Worker activation failed', error)
			}
		},
	}
}
