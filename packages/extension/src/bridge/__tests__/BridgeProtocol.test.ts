import { describe, expect, it } from 'vitest'

import { isBridgeEnvelope, toBridgeError } from '../BridgeProtocol'

describe('BridgeProtocol', () => {
	it('rejects invalid envelope', () => {
		expect(isBridgeEnvelope({ type: 'command' })).toBe(false)
	})

	it('maps unknown error to BRIDGE_UNKNOWN', () => {
		const err = toBridgeError(new Error('x'))
		expect(err.code).toBe('BRIDGE_UNKNOWN')
	})
})
