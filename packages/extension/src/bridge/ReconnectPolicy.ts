import type { BridgeState } from './BridgeProtocol'

export function getBackoffDelayMs(attempt: number): number {
	const base = Math.min(30_000, 500 * 2 ** Math.max(0, attempt - 1))
	const jitter = Math.floor(Math.random() * 200)
	return base + jitter
}

export function shouldRunPeriodicReconnect(state: BridgeState, enabled: boolean): boolean {
	if (!enabled) return false
	return state === 'idle' || state === 'failed' || state === 'degraded' || state === 'reconnecting'
}
