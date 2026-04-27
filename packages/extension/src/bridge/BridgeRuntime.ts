import { BridgeClient } from './BridgeClient'

export function createBridgeRuntime() {
	const client = new BridgeClient({ endpoint: 'ws://127.0.0.1:18765' })
	return {
		start: () => client.start(),
		manualConnect: () => client.manualConnect(),
	}
}
