import { describe, expect, it } from 'vitest'

import { getBackoffDelayMs, shouldRunPeriodicReconnect } from '../ReconnectPolicy'

describe('ReconnectPolicy', () => {
	it('backoff increases with attempts', () => {
		expect(getBackoffDelayMs(1)).toBeLessThan(getBackoffDelayMs(3))
	})

	it('periodic reconnect only in offline states', () => {
		expect(shouldRunPeriodicReconnect('healthy', true)).toBe(false)
		expect(shouldRunPeriodicReconnect('failed', true)).toBe(true)
	})
})
