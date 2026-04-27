export interface ConnectionConfig {
	endpoint: string
	autoReconnectEnabled: boolean
	periodicReconnectSec: number
	maxContinuousFailures: number
}

export const defaultConnectionConfig: ConnectionConfig = {
	endpoint: 'ws://127.0.0.1:18765',
	autoReconnectEnabled: true,
	periodicReconnectSec: 10,
	maxContinuousFailures: 30,
}

export async function getConnectionConfig(): Promise<ConnectionConfig> {
	const result = await chrome.storage.local.get('bridgeConnectionConfig')
	const stored = (result.bridgeConnectionConfig ?? {}) as Partial<ConnectionConfig>
	return {
		...defaultConnectionConfig,
		...stored,
	}
}

export async function setConnectionConfig(next: Partial<ConnectionConfig>): Promise<void> {
	const prev = await getConnectionConfig()
	await chrome.storage.local.set({
		bridgeConnectionConfig: {
			...prev,
			...next,
		},
	})
}
