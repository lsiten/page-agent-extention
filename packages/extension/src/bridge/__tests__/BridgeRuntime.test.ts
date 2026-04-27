import { describe, expect, it } from 'vitest'

import { createBridgeRuntime } from '../BridgeRuntime'

describe('BridgeRuntime', () => {
	it('exposes manual connect', () => {
		const rt = createBridgeRuntime()
		expect(typeof rt.manualConnect).toBe('function')
	})
})
