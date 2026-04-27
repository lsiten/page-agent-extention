import { describe, expect, it } from 'vitest'

import { defaultConnectionConfig } from '../ConnectionStore'

describe('ConnectionStore', () => {
	it('has periodic reconnect defaults', () => {
		expect(defaultConnectionConfig.autoReconnectEnabled).toBe(true)
		expect(defaultConnectionConfig.periodicReconnectSec).toBeGreaterThan(0)
	})
})
