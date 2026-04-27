import { describe, expect, it } from 'vitest'

import { BridgeClient } from '../BridgeClient'

describe('BridgeClient state', () => {
	it('allows manual connect from failed', () => {
		const client = new BridgeClient({ endpoint: 'ws://127.0.0.1:8080' })
		client.__unsafeSetStateForTest('failed')
		expect(client.canManualConnect()).toBe(true)
	})
})
