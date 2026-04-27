import { describe, expect, it } from 'vitest'

import { createCommandRouter } from '../CommandRouter'

describe('CommandRouter', () => {
	;(globalThis as any).chrome = {
		storage: {
			local: {
				get: async () => ({ currentTabId: null }),
				set: async () => undefined,
			},
		},
	}

	it('returns unsupported action error', async () => {
		const router = createCommandRouter()
		const result = await router.execute({
			id: '1',
			action: 'unknown_action',
			params: {},
		})
		expect(result.ok).toBe(false)
		expect(result.error?.code).toBe('ACTION_UNSUPPORTED')
	})

	it('returns missing tab error for page action without currentTabId', async () => {
		const router = createCommandRouter()
		const result = await router.execute({
			id: '2',
			action: 'get_browser_state',
			params: {},
		})
		expect(result.ok).toBe(false)
		expect(result.error?.code).toBe('MISSING_CURRENT_TAB')
	})
})
