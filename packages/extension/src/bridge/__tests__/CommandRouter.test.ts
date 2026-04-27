import { beforeEach, describe, expect, it, vi } from 'vitest'

// Import the mocked functions for setting up mocks
import { executePageControlAction } from '../../agent/RemotePageController.background'
import { executeTabAction } from '../../agent/TabsController.background'
import { createCommandRouter } from '../CommandRouter'

// Mock the imported modules
vi.mock('../../agent/RemotePageController.background', () => ({
	executePageControlAction: vi.fn(),
}))

vi.mock('../../agent/TabsController.background', () => ({
	executeTabAction: vi.fn(),
}))

const mockedExecutePageControlAction = vi.mocked(executePageControlAction)
const mockedExecuteTabAction = vi.mocked(executeTabAction)

describe('CommandRouter', () => {
	beforeEach(() => {
		// Reset all mocks
		vi.clearAllMocks()

		// Set up chrome mock
		;(globalThis as any).chrome = {
			storage: {
				local: {
					get: async () => ({ currentTabId: null }),
					set: async () => undefined,
				},
			},
		}
	})

	// Keep existing tests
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

	// Tab command tests
	describe('Tab commands', () => {
		it('executes open_new_tab command successfully', async () => {
			mockedExecuteTabAction.mockResolvedValue({ success: true, tabId: 123 })

			const router = createCommandRouter()
			const result = await router.execute({
				id: '3',
				action: 'open_new_tab',
				params: { url: 'https://example.com' },
			})

			expect(result.ok).toBe(true)
			expect(result.data).toEqual({ success: true, tabId: 123 })
			expect(mockedExecuteTabAction).toHaveBeenCalledWith('open_new_tab', {
				url: 'https://example.com',
			})
		})

		it('validates open_new_tab parameters', async () => {
			const router = createCommandRouter()

			const result = await router.execute({
				id: '4',
				action: 'open_new_tab',
				params: {}, // Missing url
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('INVALID_PARAMETER')
		})

		it('executes switch_to_tab command successfully', async () => {
			mockedExecuteTabAction.mockResolvedValue({ success: true, tabId: 456 })

			const router = createCommandRouter()
			const result = await router.execute({
				id: '5',
				action: 'switch_to_tab',
				params: { tab_id: 456 },
			})

			expect(result.ok).toBe(true)
			expect(result.data).toEqual({ success: true, tabId: 456 })
			expect(mockedExecuteTabAction).toHaveBeenCalledWith('switch_to_tab', { tabId: 456 })
		})

		it('validates switch_to_tab parameters', async () => {
			const router = createCommandRouter()

			const result = await router.execute({
				id: '6',
				action: 'switch_to_tab',
				params: {}, // Missing tab_id
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('INVALID_PARAMETER')
		})

		it('rejects invalid tab_id for switch_to_tab', async () => {
			const router = createCommandRouter()

			const result = await router.execute({
				id: '7',
				action: 'switch_to_tab',
				params: { tab_id: {} }, // Invalid type
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('INVALID_PARAMETER')
		})

		it('executes close_tab command successfully', async () => {
			mockedExecuteTabAction.mockResolvedValue({ success: true })

			const router = createCommandRouter()
			const result = await router.execute({
				id: '8',
				action: 'close_tab',
				params: { tab_id: 789 },
			})

			expect(result.ok).toBe(true)
			expect(result.data).toEqual({ success: true })
			expect(mockedExecuteTabAction).toHaveBeenCalledWith('close_tab', { tabId: 789 })
		})

		it('validates close_tab parameters', async () => {
			const router = createCommandRouter()

			const result = await router.execute({
				id: '9',
				action: 'close_tab',
				params: {}, // Missing tab_id
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('INVALID_PARAMETER')
		})

		it('handles tab command execution errors', async () => {
			mockedExecuteTabAction.mockRejectedValue(new Error('Tab error'))

			const router = createCommandRouter()
			const result = await router.execute({
				id: '10',
				action: 'open_new_tab',
				params: { url: 'https://example.com' },
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('ACTION_EXECUTION_FAILED')
		})
	})

	// Page command tests
	describe('Page commands', () => {
		beforeEach(() => {
			// Set up a current tab ID for page action tests
			;(globalThis as any).chrome.storage.local.get = async () => ({ currentTabId: 123 })
		})

		it('executes get_browser_state command successfully', async () => {
			mockedExecutePageControlAction.mockResolvedValue({ success: true, state: 'active' })

			const router = createCommandRouter()
			const result = await router.execute({
				id: '11',
				action: 'get_browser_state',
				params: {},
			})

			expect(result.ok).toBe(true)
			expect(result.data).toEqual({ success: true, state: 'active' })
			expect(mockedExecutePageControlAction).toHaveBeenCalledWith('get_browser_state', [], 123)
		})

		it('executes click_element command successfully', async () => {
			mockedExecutePageControlAction.mockResolvedValue({ success: true })

			const router = createCommandRouter()
			const result = await router.execute({
				id: '12',
				action: 'click_element',
				params: { index: 3 },
			})

			expect(result.ok).toBe(true)
			expect(result.data).toEqual({ success: true })
			expect(mockedExecutePageControlAction).toHaveBeenCalledWith('click_element', [3], 123)
		})

		it('validates click_element parameters', async () => {
			const router = createCommandRouter()

			const result = await router.execute({
				id: '13',
				action: 'click_element',
				params: {}, // Missing index
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('INVALID_PARAMETER')
		})

		it('rejects invalid index for click_element', async () => {
			const router = createCommandRouter()

			const result = await router.execute({
				id: '14',
				action: 'click_element',
				params: { index: -1 }, // Negative index
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('INVALID_PARAMETER')
		})

		it('executes input_text command successfully', async () => {
			mockedExecutePageControlAction.mockResolvedValue({ success: true })

			const router = createCommandRouter()
			const result = await router.execute({
				id: '15',
				action: 'input_text',
				params: { index: 2, text: 'hello world' },
			})

			expect(result.ok).toBe(true)
			expect(result.data).toEqual({ success: true })
			expect(mockedExecutePageControlAction).toHaveBeenCalledWith(
				'input_text',
				[2, 'hello world'],
				123
			)
		})

		it('validates input_text parameters', async () => {
			const router = createCommandRouter()

			// Missing text
			const result1 = await router.execute({
				id: '16',
				action: 'input_text',
				params: { index: 1 },
			})

			expect(result1.ok).toBe(false)
			expect(result1.error?.code).toBe('INVALID_PARAMETER')

			// Missing index
			const result2 = await router.execute({
				id: '17',
				action: 'input_text',
				params: { text: 'test' },
			})

			expect(result2.ok).toBe(false)
			expect(result2.error?.code).toBe('INVALID_PARAMETER')
		})

		it('executes scroll command successfully', async () => {
			mockedExecutePageControlAction.mockResolvedValue({ success: true })

			const router = createCommandRouter()
			const result = await router.execute({
				id: '18',
				action: 'scroll',
				params: { down: true, numPages: 1 },
			})

			expect(result.ok).toBe(true)
			expect(result.data).toEqual({ success: true })
			expect(mockedExecutePageControlAction).toHaveBeenCalledWith(
				'scroll',
				[{ down: true, numPages: 1 }],
				123
			)
		})

		it('executes scroll with payload wrapper', async () => {
			mockedExecutePageControlAction.mockResolvedValue({ success: true })

			const router = createCommandRouter()
			const result = await router.execute({
				id: '19',
				action: 'scroll',
				params: { payload: { up: true } },
			})

			expect(result.ok).toBe(true)
			expect(result.data).toEqual({ success: true })
			expect(mockedExecutePageControlAction).toHaveBeenCalledWith('scroll', [{ up: true }], 123)
		})

		it('validates scroll parameters', async () => {
			const router = createCommandRouter()

			const result = await router.execute({
				id: '20',
				action: 'scroll',
				params: {}, // Invalid params
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('INVALID_PARAMETER')
		})

		it('executes execute_javascript command successfully', async () => {
			mockedExecutePageControlAction.mockResolvedValue({ success: true, result: 42 })

			const router = createCommandRouter()
			const result = await router.execute({
				id: '21',
				action: 'execute_javascript',
				params: { script: 'return 42' },
			})

			expect(result.ok).toBe(true)
			expect(result.data).toEqual({ success: true, result: 42 })
			expect(mockedExecutePageControlAction).toHaveBeenCalledWith(
				'execute_javascript',
				['return 42'],
				123
			)
		})

		it('validates execute_javascript parameters', async () => {
			const router = createCommandRouter()

			const result = await router.execute({
				id: '22',
				action: 'execute_javascript',
				params: {}, // Missing script
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('INVALID_PARAMETER')
		})

		it('rejects non-string script for execute_javascript', async () => {
			const router = createCommandRouter()

			const result = await router.execute({
				id: '23',
				action: 'execute_javascript',
				params: { script: 123 }, // Invalid type
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('INVALID_PARAMETER')
		})

		it('handles page command execution errors', async () => {
			mockedExecutePageControlAction.mockRejectedValue(new Error('Page error'))

			const router = createCommandRouter()
			const result = await router.execute({
				id: '24',
				action: 'get_browser_state',
				params: {},
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('ACTION_EXECUTION_FAILED')
		})

		it('handles page command success: false response', async () => {
			mockedExecutePageControlAction.mockResolvedValue({ success: false, error: 'Command failed' })

			const router = createCommandRouter()
			const result = await router.execute({
				id: '25',
				action: 'get_browser_state',
				params: {},
			})

			expect(result.ok).toBe(false)
			expect(result.error?.code).toBe('ACTION_EXECUTION_FAILED')
		})
	})
})
