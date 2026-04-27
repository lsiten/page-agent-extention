import type { BridgeState } from './BridgeProtocol'

export function getBackoffDelayMs(attempt: number): number {
	const safeAttempt = Math.max(1, Math.floor(attempt))
	const base = Math.min(30_000, 500 * 2 ** (safeAttempt - 1))
	const jitter = Math.floor(Math.random() * 200)
	return base + jitter
}

export function shouldRunPeriodicReconnect(state: BridgeState, enabled: boolean): boolean {
	if (!enabled) return false
	return state === 'idle' || state === 'failed' || state === 'degraded' || state === 'reconnecting'
}
