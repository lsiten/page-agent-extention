export type BridgeState =
	| 'idle'
	| 'connecting'
	| 'authenticating'
	| 'healthy'
	| 'degraded'
	| 'reconnecting'
	| 'failed'

export interface BridgeEnvelope<T = unknown> {
	version: string
	traceId: string
	messageId: string
	timestamp: number
	source: 'skill' | 'server' | 'extension'
	target: 'skill' | 'server' | 'extension'
	type:
		| 'auth'
		| 'ack'
		| 'ping'
		| 'pong'
		| 'command'
		| 'result'
		| 'event'
		| 'status'
		| 'cancel'
		| 'resume'
	payload: T
}

export interface BridgeError {
	code: string
	message: string
	retriable: boolean
	details?: Record<string, unknown>
}

export function isBridgeEnvelope(input: unknown): input is BridgeEnvelope {
	if (!input || typeof input !== 'object') return false
	const candidate = input as Record<string, unknown>
	return (
		typeof candidate.version === 'string' &&
		typeof candidate.type === 'string' &&
		typeof candidate.payload !== 'undefined'
	)
}

export function toBridgeError(error: unknown): BridgeError {
	if (error instanceof Error) {
		return {
			code: 'BRIDGE_UNKNOWN',
			message: error.message,
			retriable: false,
		}
	}

	return {
		code: 'BRIDGE_UNKNOWN',
		message: String(error),
		retriable: false,
	}
}
