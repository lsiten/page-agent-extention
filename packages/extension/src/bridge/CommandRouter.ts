import { executePageControlAction } from '../agent/RemotePageController.background'
import { executeTabAction } from '../agent/TabsController.background'

export interface BridgeCommandInput {
	id: string
	action: string
	params: Record<string, unknown>
}

export interface BridgeCommandResult {
	id: string
	ok: boolean
	data?: unknown
	error?: {
		code: string
		message: string
	}
}

export function createCommandRouter() {
	const runTab = async (id: string, action: any, payload: any): Promise<BridgeCommandResult> => {
		let result: any
		try {
			result = await executeTabAction(action, payload)
		} catch (error) {
			return {
				id,
				ok: false,
				error: {
					code: 'ACTION_EXECUTION_FAILED',
					message: error instanceof Error ? error.message : String(error),
				},
			}
		}
		if (!result || result.error || result.success === false) {
			return {
				id,
				ok: false,
				error: {
					code: 'ACTION_EXECUTION_FAILED',
					message: result?.error ?? `Failed to execute tab action: ${action}`,
				},
			}
		}
		if (action === 'open_new_tab' || action === 'switch_to_tab') {
			const nextTabId = Number(result.tabId)
			if (Number.isFinite(nextTabId)) {
				await chrome.storage.local.set({ currentTabId: nextTabId })
			}
		}
		return { id, ok: true, data: result }
	}

	const runPage = async (
		id: string,
		action: string,
		payload: any[]
	): Promise<BridgeCommandResult> => {
		const tabId = await readCurrentTabId()
		if (!tabId) {
			return {
				id,
				ok: false,
				error: {
					code: 'MISSING_CURRENT_TAB',
					message: 'No current tab available for page operation',
				},
			}
		}
		const result = await executePageControlAction(action, payload, tabId)
		if (!result || result.error || result.success === false) {
			return {
				id,
				ok: false,
				error: {
					code: 'ACTION_EXECUTION_FAILED',
					message: result?.error ?? `Failed to execute page action: ${action}`,
				},
			}
		}
		return { id, ok: true, data: result }
	}

	return {
		async execute(cmd: BridgeCommandInput): Promise<BridgeCommandResult> {
			switch (cmd.action) {
				case 'open_new_tab': {
					return runTab(cmd.id, 'open_new_tab', { url: cmd.params.url })
				}
				case 'switch_to_tab': {
					return runTab(cmd.id, 'switch_to_tab', { tabId: cmd.params.tab_id })
				}
				case 'close_tab': {
					return runTab(cmd.id, 'close_tab', { tabId: cmd.params.tab_id })
				}
				case 'get_browser_state': {
					return runPage(cmd.id, 'get_browser_state', [])
				}
				case 'click_element': {
					return runPage(cmd.id, 'click_element', [cmd.params.index])
				}
				case 'input_text': {
					return runPage(cmd.id, 'input_text', [cmd.params.index, cmd.params.text])
				}
				case 'scroll': {
					return runPage(cmd.id, 'scroll', [cmd.params.payload ?? cmd.params])
				}
				case 'execute_javascript': {
					return runPage(cmd.id, 'execute_javascript', [cmd.params.script])
				}
				default:
					return {
						id: cmd.id,
						ok: false,
						error: {
							code: 'ACTION_UNSUPPORTED',
							message: `Unsupported action: ${cmd.action}`,
						},
					}
			}
		},
	}
}

async function readCurrentTabId(): Promise<number | null> {
	const result = await chrome.storage.local.get('currentTabId')
	return typeof result.currentTabId === 'number' ? result.currentTabId : null
}
