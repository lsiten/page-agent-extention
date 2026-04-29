/**
 * Bridge Command Handler
 * Processes commands received from WebSocket and returns results
 */
import { getTaskGroupManager } from './TaskGroupManager'

export interface BridgeCommand {
	id: string
	action: string
	params: Record<string, unknown>
}

export interface BridgeResult {
	id: string
	ok: boolean
	data?: unknown
	error?: {
		code: string
		message: string
	}
}

/**
 * Handle incoming bridge commands
 */
export async function handleCommand(command: BridgeCommand): Promise<BridgeResult> {
	try {
		console.log('[CommandHandler] Processing command:', command.action)

		switch (command.action) {
			case 'get_browser_state':
				return await getBrowserState(command)

			case 'open_new_tab':
				return await openNewTab(command)

			case 'switch_to_tab':
				return await switchToTab(command)

			case 'close_tab':
				return await closeTab(command)

			case 'click_element':
				return await clickElement(command)

			case 'double_click_element':
				return await doubleClickElement(command)

			case 'right_click_element':
				return await rightClickElement(command)

			case 'hover_element':
				return await hoverElement(command)

			case 'input_text':
				return await inputText(command)

			case 'select_option':
				return await selectOption(command)

			case 'check_checkbox':
				return await checkCheckbox(command)

			case 'choose_radio':
				return await chooseRadio(command)

			case 'scroll':
				return await scroll(command)

			case 'drag_element':
				return await dragElement(command)

			case 'press_key':
				return await pressKey(command)

			case 'wait_for_element':
				return await waitForElement(command)

			case 'upload_file':
				return await uploadFile(command)

			case 'execute_javascript':
				return await executeJavaScript(command)

			case 'create_task_group':
				return await createTaskGroup(command)

			case 'close_task_group':
				return await closeTaskGroup(command)

			case 'get_task_groups':
				return await getTaskGroups(command)

			case 'get_current_task':
				return await getCurrentTask(command)

			case 'list_tabs':
				return await listTabs(command)

			default:
				return {
					id: command.id,
					ok: false,
					error: {
						code: 'ACTION_UNSUPPORTED',
						message: `Unknown action: ${command.action}`,
					},
				}
		}
	} catch (error: unknown) {
		console.error('[CommandHandler] Error:', error)
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INTERNAL_ERROR',
				message: error instanceof Error ? error.message : 'Unknown error',
			},
		}
	}
}

/**
 * Get browser state (tabs list and active tab)
 */
async function getBrowserState(command: BridgeCommand): Promise<BridgeResult> {
	const tabs = await chrome.tabs.query({})
	const activeTab = await chrome.tabs.query({ active: true, currentWindow: true })

	return {
		id: command.id,
		ok: true,
		data: {
			tabs: tabs.map((tab) => ({
				id: tab.id,
				url: tab.url,
				title: tab.title,
				active: tab.active,
			})),
			activeTab: activeTab[0]
				? {
						id: activeTab[0].id,
						url: activeTab[0].url,
						title: activeTab[0].title,
					}
				: null,
		},
	}
}

/**
 * Open new tab with URL
 */
async function openNewTab(command: BridgeCommand): Promise<BridgeResult> {
	const { url, taskId } = command.params

	if (!url || typeof url !== 'string') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid url parameter',
			},
		}
	}

	const tab = await chrome.tabs.create({ url, active: true })

	// If taskId is provided, add tab to task group
	if (taskId && typeof taskId === 'string' && tab.id) {
		try {
			const manager = getTaskGroupManager()
			await manager.addTabToGroup(taskId, tab.id)
		} catch (error) {
			console.log('[openNewTab] Could not add to task group:', error)
			// Don't fail the command if grouping fails
		}
	}

	return {
		id: command.id,
		ok: true,
		data: {
			tabId: tab.id,
			url: tab.url,
			taskId: taskId || null,
		},
	}
}

/**
 * Switch to existing tab
 */
async function switchToTab(command: BridgeCommand): Promise<BridgeResult> {
	const { tab_id } = command.params

	if (!tab_id || typeof tab_id !== 'number') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid tab_id parameter',
			},
		}
	}

	try {
		await chrome.tabs.update(tab_id, { active: true })
		const tab = await chrome.tabs.get(tab_id)

		return {
			id: command.id,
			ok: true,
			data: {
				tabId: tab.id,
				url: tab.url,
				title: tab.title,
			},
		}
	} catch (error: unknown) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'TAB_OPERATION_FAILED',
				message: error instanceof Error ? error.message : 'Tab not found',
			},
		}
	}
}

/**
 * Close tab
 */
async function closeTab(command: BridgeCommand): Promise<BridgeResult> {
	const { tab_id } = command.params

	if (tab_id && typeof tab_id === 'number') {
		await chrome.tabs.remove(tab_id)
	} else {
		// Close current active tab
		const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
		if (activeTab.id) {
			await chrome.tabs.remove(activeTab.id)
		}
	}

	return {
		id: command.id,
		ok: true,
		data: { closed: true },
	}
}

/**
 * Click element (requires content script)
 */
async function clickElement(command: BridgeCommand): Promise<BridgeResult> {
	const { index } = command.params

	if (typeof index !== 'number') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid index parameter',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	// Send message to content script
	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'CLICK_ELEMENT',
		index,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Input text (requires content script)
 */
async function inputText(command: BridgeCommand): Promise<BridgeResult> {
	const { index, text } = command.params

	if (typeof index !== 'number' || typeof text !== 'string') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid index/text parameters',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'INPUT_TEXT',
		index,
		text,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Scroll page (requires content script)
 */
async function scroll(command: BridgeCommand): Promise<BridgeResult> {
	const { down = true, numPages = 1 } = command.params

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'SCROLL',
		down,
		numPages,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Execute JavaScript in active tab with retry and wait support
 * Uses chrome.scripting.executeScript with world: 'MAIN' to bypass CSP
 */
async function executeJavaScript(command: BridgeCommand): Promise<BridgeResult> {
	const { code, waitFor = 0, maxRetries = 3 } = command.params

	if (!code || typeof code !== 'string') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid code parameter',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	// Wait before execution if requested
	if (typeof waitFor === 'number' && waitFor > 0) {
		await new Promise((resolve) => setTimeout(resolve, waitFor))
	}

	// Retry loop
	const retries = typeof maxRetries === 'number' ? maxRetries : 3
	let lastError: Error | null = null

	for (let attempt = 0; attempt < retries; attempt++) {
		try {
			// Execute in MAIN world to bypass CSP restrictions
			const results = await chrome.scripting.executeScript({
				target: { tabId: activeTab.id },
				world: 'MAIN', // Execute in page context, not isolated world
				func: (codeStr: string) => {
					// Use Function constructor in page context
					try {
						// eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
						return new Function('return (' + codeStr + ')')()
					} catch (e) {
						// Fallback to direct eval if Function fails
						// eslint-disable-next-line no-eval
						return eval(codeStr)
					}
				},
				args: [code],
			})

			const result = results[0]?.result

			// Success - return result (even if null/undefined)
			return {
				id: command.id,
				ok: true,
				data: result,
			}
		} catch (error: unknown) {
			lastError = error instanceof Error ? error : new Error('Script execution failed')

			// If not the last attempt, retry after delay
			if (attempt < retries - 1) {
				console.log(
					`[executeJavaScript] Error on attempt ${attempt + 1}, retrying...`,
					lastError.message
				)
				await new Promise((resolve) => setTimeout(resolve, 500))
				continue
			}
		}
	}

	// All retries failed
	return {
		id: command.id,
		ok: false,
		error: {
			code: 'JS_EXECUTION_FAILED',
			message: lastError?.message || 'Script execution failed after retries',
		},
	}
}

/**
 * Double click element (requires content script)
 */
async function doubleClickElement(command: BridgeCommand): Promise<BridgeResult> {
	const { index } = command.params

	if (typeof index !== 'number') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid index parameter',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'DOUBLE_CLICK_ELEMENT',
		index,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Right click element (requires content script)
 */
async function rightClickElement(command: BridgeCommand): Promise<BridgeResult> {
	const { index } = command.params

	if (typeof index !== 'number') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid index parameter',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'RIGHT_CLICK_ELEMENT',
		index,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Hover over element (requires content script)
 */
async function hoverElement(command: BridgeCommand): Promise<BridgeResult> {
	const { index } = command.params

	if (typeof index !== 'number') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid index parameter',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'HOVER_ELEMENT',
		index,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Select option in dropdown (requires content script)
 */
async function selectOption(command: BridgeCommand): Promise<BridgeResult> {
	const { index, value } = command.params

	if (typeof index !== 'number' || typeof value !== 'string') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid index/value parameters',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'SELECT_OPTION',
		index,
		value,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Check or uncheck checkbox (requires content script)
 */
async function checkCheckbox(command: BridgeCommand): Promise<BridgeResult> {
	const { index, checked = true } = command.params

	if (typeof index !== 'number') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid index parameter',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'CHECK_CHECKBOX',
		index,
		checked,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Choose radio button (requires content script)
 */
async function chooseRadio(command: BridgeCommand): Promise<BridgeResult> {
	const { index } = command.params

	if (typeof index !== 'number') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid index parameter',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'CHOOSE_RADIO',
		index,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Drag element from one position to another (requires content script)
 */
async function dragElement(command: BridgeCommand): Promise<BridgeResult> {
	const { fromIndex, toIndex } = command.params

	if (typeof fromIndex !== 'number' || typeof toIndex !== 'number') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid fromIndex/toIndex parameters',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'DRAG_ELEMENT',
		fromIndex,
		toIndex,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Press keyboard key with optional modifiers (requires content script)
 */
async function pressKey(command: BridgeCommand): Promise<BridgeResult> {
	const { key, modifiers = [] } = command.params

	if (typeof key !== 'string') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid key parameter',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	const response = await chrome.tabs.sendMessage(activeTab.id, {
		type: 'PRESS_KEY',
		key,
		modifiers,
	})

	return {
		id: command.id,
		ok: response.ok,
		data: response.data,
		error: response.error,
	}
}

/**
 * Wait for element to appear (requires content script)
 */
async function waitForElement(command: BridgeCommand): Promise<BridgeResult> {
	const { selector, timeout = 5000 } = command.params

	if (typeof selector !== 'string') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid selector parameter',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	try {
		const response = await chrome.tabs.sendMessage(activeTab.id, {
			type: 'WAIT_FOR_ELEMENT',
			selector,
			timeout,
		})

		return {
			id: command.id,
			ok: response.ok,
			data: response.data,
			error: response.error,
		}
	} catch (error: unknown) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'WAIT_TIMEOUT',
				message: error instanceof Error ? error.message : 'Wait timeout',
			},
		}
	}
}

/**
 * Upload file using DataTransfer API (requires content script with file data)
 */
async function uploadFile(command: BridgeCommand): Promise<BridgeResult> {
	const { index, file } = command.params

	if (typeof index !== 'number' || !file || typeof file !== 'object') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid index/file parameters',
			},
		}
	}

	const fileData = file as { name: string; content: string; type: string }

	if (!fileData.name || !fileData.content || !fileData.type) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'File data must include name, content (base64), and type',
			},
		}
	}

	const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
	if (!activeTab.id) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'MISSING_CURRENT_TAB',
				message: 'No active tab found',
			},
		}
	}

	try {
		const result = await chrome.scripting.executeScript({
			target: { tabId: activeTab.id },
			func: (idx: number, fData: { name: string; content: string; type: string }) => {
				const inputs = document.querySelectorAll('input[type="file"]')
				const fileInput = inputs[idx] as HTMLInputElement

				if (!fileInput) {
					throw new Error(`File input at index ${idx} not found`)
				}

				// Decode base64 content
				const binaryString = atob(fData.content)
				const bytes = new Uint8Array(binaryString.length)
				for (let i = 0; i < binaryString.length; i++) {
					bytes[i] = binaryString.charCodeAt(i)
				}

				// Create File object
				const blob = new Blob([bytes], { type: fData.type })
				const file = new File([blob], fData.name, { type: fData.type })

				// Create DataTransfer and assign to input
				const dataTransfer = new DataTransfer()
				dataTransfer.items.add(file)
				fileInput.files = dataTransfer.files

				// Trigger change event
				const event = new Event('change', { bubbles: true })
				fileInput.dispatchEvent(event)

				return { fileName: fData.name, size: file.size }
			},
			args: [index, fileData],
		})

		return {
			id: command.id,
			ok: true,
			data: result[0]?.result,
		}
	} catch (error: unknown) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'UPLOAD_FAILED',
				message: error instanceof Error ? error.message : 'File upload failed',
			},
		}
	}
}

/**
 * Create a new task group
 */
async function createTaskGroup(command: BridgeCommand): Promise<BridgeResult> {
	const { taskId, title } = command.params

	if (!taskId || typeof taskId !== 'string') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid taskId parameter',
			},
		}
	}

	const taskTitle = typeof title === 'string' ? title : `Task ${taskId}`

	try {
		const manager = getTaskGroupManager()
		const group = await manager.createTaskGroup(taskId, taskTitle)

		return {
			id: command.id,
			ok: true,
			data: {
				taskId: group.taskId,
				groupId: group.id,
				title: group.title,
				color: group.color,
				tabIds: group.tabIds,
			},
		}
	} catch (error: unknown) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'CREATE_GROUP_FAILED',
				message: error instanceof Error ? error.message : 'Failed to create task group',
			},
		}
	}
}

/**
 * Close task group and all its tabs
 */
async function closeTaskGroup(command: BridgeCommand): Promise<BridgeResult> {
	const { taskId } = command.params

	if (!taskId || typeof taskId !== 'string') {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'INVALID_PARAMS',
				message: 'Missing or invalid taskId parameter',
			},
		}
	}

	try {
		const manager = getTaskGroupManager()
		await manager.closeTaskGroup(taskId)

		return {
			id: command.id,
			ok: true,
			data: {
				taskId,
				closed: true,
			},
		}
	} catch (error: unknown) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'CLOSE_GROUP_FAILED',
				message: error instanceof Error ? error.message : 'Failed to close task group',
			},
		}
	}
}

/**
 * Get all task groups
 */
async function getTaskGroups(command: BridgeCommand): Promise<BridgeResult> {
	try {
		const manager = getTaskGroupManager()
		const groups = manager.getAllTaskGroups()

		return {
			id: command.id,
			ok: true,
			data: {
				groups: groups.map((g) => ({
					taskId: g.taskId,
					groupId: g.id,
					title: g.title,
					color: g.color,
					tabCount: g.tabIds.length,
					createdAt: g.createdAt,
				})),
			},
		}
	} catch (error: unknown) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'GET_GROUPS_FAILED',
				message: error instanceof Error ? error.message : 'Failed to get task groups',
			},
		}
	}
}

/**
 * Get current task ID (if active tab is in a task group)
 */
async function getCurrentTask(command: BridgeCommand): Promise<BridgeResult> {
	try {
		const manager = getTaskGroupManager()
		const taskId = await manager.getCurrentTaskId()

		return {
			id: command.id,
			ok: true,
			data: {
				taskId: taskId,
				inTask: taskId !== null,
			},
		}
	} catch (error: unknown) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'GET_CURRENT_TASK_FAILED',
				message: error instanceof Error ? error.message : 'Failed to get current task',
			},
		}
	}
}

/**
 * List all open tabs
 */
async function listTabs(command: BridgeCommand): Promise<BridgeResult> {
	try {
		const tabs = await chrome.tabs.query({})

		const tabList = tabs.map((tab) => ({
			id: tab.id,
			title: tab.title,
			url: tab.url,
			active: tab.active,
			windowId: tab.windowId,
		}))

		return {
			id: command.id,
			ok: true,
			data: tabList,
		}
	} catch (error: unknown) {
		return {
			id: command.id,
			ok: false,
			error: {
				code: 'LIST_TABS_FAILED',
				message: error instanceof Error ? error.message : 'Failed to list tabs',
			},
		}
	}
}
