import { BridgeClient } from './BridgeClient'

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
}

/**
 * Creates a bridge runtime instance for managing the WebSocket connection
 * @param config Optional configuration for the bridge runtime
 * @returns A bridge runtime instance with start and manualConnect methods
 */
export function createBridgeRuntime(config: BridgeRuntimeConfig = {}): BridgeRuntime {
	const endpoint = config.endpoint ?? 'ws://127.0.0.1:18765'
	const client = new BridgeClient({ endpoint })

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
	}
}
