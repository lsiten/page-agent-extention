import { executePageControlAction } from '../agent/RemotePageController.background'
import { executeTabAction } from '../agent/TabsController.background'

/**
 * Input command structure for bridge commands
 */
export interface BridgeCommandInput {
	id: string
	action: string
	params: Record<string, unknown>
}

/**
 * Result structure for bridge command execution
 */
export interface BridgeCommandResult {
	id: string
	ok: boolean
	data?: unknown
	error?: {
		code: string
		message: string
	}
}

/**
 * Error codes used in command execution
 */
const ErrorCodes = {
	UNSUPPORTED_ACTION: 'ACTION_UNSUPPORTED',
	EXECUTION_FAILED: 'ACTION_EXECUTION_FAILED',
	MISSING_CURRENT_TAB: 'MISSING_CURRENT_TAB',
	INVALID_PARAMETER: 'INVALID_PARAMETER',
} as const

type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes]

/**
 * Validates that a parameter is a valid tab identifier
 */
function validateTabId(
	tabId: unknown
): { valid: true; value: number | string } | { valid: false; error: string } {
	if (tabId == null) {
		return { valid: false, error: 'tab_id is required' }
	}
	if (typeof tabId !== 'number' && typeof tabId !== 'string') {
		return { valid: false, error: 'tab_id must be a number or string' }
	}
	const num = Number(tabId)
	if (typeof tabId === 'string' && !Number.isFinite(num)) {
		return { valid: false, error: 'tab_id must be a valid number string' }
	}
	return { valid: true, value: tabId }
}

/**
 * Validates that a parameter is a valid element index
 */
function validateElementIndex(
	index: unknown
): { valid: true; value: number } | { valid: false; error: string } {
	if (index == null) {
		return { valid: false, error: 'index is required' }
	}
	if (typeof index !== 'number') {
		return { valid: false, error: 'index must be a number' }
	}
	if (!Number.isFinite(index) || index < 0) {
		return { valid: false, error: 'index must be a non-negative finite number' }
	}
	return { valid: true, value: index }
}

/**
 * Validates that a parameter is a valid text string
 */
function validateText(
	text: unknown
): { valid: true; value: string } | { valid: false; error: string } {
	if (text == null) {
		return { valid: false, error: 'text is required' }
	}
	if (typeof text !== 'string') {
		return { valid: false, error: 'text must be a string' }
	}
	return { valid: true, value: text }
}

/**
 * Validates scroll direction parameters
 */
function validateScrollParams(
	params: unknown
): { valid: true; value: unknown } | { valid: false; error: string } {
	if (params == null) {
		return { valid: false, error: 'scroll parameters are required' }
	}
	if (typeof params !== 'object' || params === null) {
		return { valid: false, error: 'scroll parameters must be an object' }
	}

	const scrollParams = params as Record<string, unknown>

	// Check that we have a valid direction
	const hasValidDirection =
		typeof scrollParams.down === 'boolean' || typeof scrollParams.up === 'boolean'

	// Check that numPages is a positive number if provided
	const hasValidNumPages =
		scrollParams.numPages == null ||
		(typeof scrollParams.numPages === 'number' && scrollParams.numPages > 0)

	if (!hasValidDirection || !hasValidNumPages) {
		return {
			valid: false,
			error:
				'scroll parameters must include a valid direction (down/up as boolean) and optional positive numPages',
		}
	}

	return { valid: true, value: params }
}

/**
 * Validates that a parameter is valid JavaScript code
 */
function validateJavascriptCode(
	code: unknown
): { valid: true; value: string } | { valid: false; error: string } {
	if (code == null) {
		return { valid: false, error: 'script is required' }
	}
	if (typeof code !== 'string') {
		return { valid: false, error: 'script must be a string' }
	}
	return { valid: true, value: code }
}

/**
 * Validates that a URL is present and valid
 */
function validateUrl(
	url: unknown
): { valid: true; value: string } | { valid: false; error: string } {
	if (url == null) {
		return { valid: false, error: 'url is required' }
	}
	if (typeof url !== 'string') {
		return { valid: false, error: 'url must be a string' }
	}

	// Basic URL validation
	try {
		new URL(url)
		return { valid: true, value: url }
	} catch {
		return { valid: false, error: 'url must be a valid URL format' }
	}
}

/**
 * Creates an error result with the given code and message
 */
function createErrorResult(id: string, code: ErrorCode, message: string): BridgeCommandResult {
	return { id, ok: false, error: { code, message } }
}

/**
 * Creates a success result with the given data
 */
function createSuccessResult(id: string, data: unknown): BridgeCommandResult {
	return { id, ok: true, data }
}

/**
 * Executes a tab action with proper error handling
 */
async function executeTabActionWithHandling(
	id: string,
	action: string,
	payload: unknown
): Promise<BridgeCommandResult> {
	let result: unknown
	try {
		result = await executeTabAction(action as any, payload)
	} catch (error) {
		return createErrorResult(
			id,
			ErrorCodes.EXECUTION_FAILED,
			error instanceof Error ? error.message : String(error)
		)
	}

	if (!result || (result as any).error || (result as any).success === false) {
		return createErrorResult(
			id,
			ErrorCodes.EXECUTION_FAILED,
			(result as any)?.error ?? `Failed to execute tab action: ${action}`
		)
	}

	if (action === 'open_new_tab' || action === 'switch_to_tab') {
		const nextTabId = Number((result as any).tabId)
		if (Number.isFinite(nextTabId)) {
			await chrome.storage.local.set({ currentTabId: nextTabId })
		}
	}

	return createSuccessResult(id, result)
}

/**
 * Executes a page control action with proper error handling
 */
async function executePageActionWithHandling(
	id: string,
	action: string,
	payload: unknown[]
): Promise<BridgeCommandResult> {
	const tabId = await readCurrentTabId()
	if (!tabId) {
		return createErrorResult(
			id,
			ErrorCodes.MISSING_CURRENT_TAB,
			'No current tab available for page operation'
		)
	}

	let result: unknown
	try {
		result = await executePageControlAction(action, payload, tabId)
	} catch (error) {
		return createErrorResult(
			id,
			ErrorCodes.EXECUTION_FAILED,
			error instanceof Error ? error.message : String(error)
		)
	}

	if (!result || (result as any).error || (result as any).success === false) {
		return createErrorResult(
			id,
			ErrorCodes.EXECUTION_FAILED,
			(result as any)?.error ?? `Failed to execute page action: ${action}`
		)
	}

	return createSuccessResult(id, result)
}

/**
 * Handles the open_new_tab command
 */
async function runOpenNewTabCommand(
	id: string,
	params: Record<string, unknown>
): Promise<BridgeCommandResult> {
	const urlValidation = validateUrl(params.url)
	if (!urlValidation.valid) {
		return createErrorResult(id, ErrorCodes.INVALID_PARAMETER, urlValidation.error)
	}
	return executeTabActionWithHandling(id, 'open_new_tab', { url: urlValidation.value })
}

/**
 * Handles the switch_to_tab command
 */
async function runSwitchToTabCommand(
	id: string,
	params: Record<string, unknown>
): Promise<BridgeCommandResult> {
	const tabIdValidation = validateTabId(params.tab_id)
	if (!tabIdValidation.valid) {
		return createErrorResult(id, ErrorCodes.INVALID_PARAMETER, tabIdValidation.error)
	}
	return executeTabActionWithHandling(id, 'switch_to_tab', { tabId: tabIdValidation.value })
}

/**
 * Handles the close_tab command
 */
async function runCloseTabCommand(
	id: string,
	params: Record<string, unknown>
): Promise<BridgeCommandResult> {
	const tabIdValidation = validateTabId(params.tab_id)
	if (!tabIdValidation.valid) {
		return createErrorResult(id, ErrorCodes.INVALID_PARAMETER, tabIdValidation.error)
	}
	return executeTabActionWithHandling(id, 'close_tab', { tabId: tabIdValidation.value })
}

/**
 * Handles the get_browser_state command
 */
async function runGetBrowserStateCommand(id: string): Promise<BridgeCommandResult> {
	return executePageActionWithHandling(id, 'get_browser_state', [])
}

/**
 * Handles the click_element command
 */
async function runClickElementCommand(
	id: string,
	params: Record<string, unknown>
): Promise<BridgeCommandResult> {
	const indexValidation = validateElementIndex(params.index)
	if (!indexValidation.valid) {
		return createErrorResult(id, ErrorCodes.INVALID_PARAMETER, indexValidation.error)
	}
	return executePageActionWithHandling(id, 'click_element', [indexValidation.value])
}

/**
 * Handles the input_text command
 */
async function runInputTextCommand(
	id: string,
	params: Record<string, unknown>
): Promise<BridgeCommandResult> {
	const indexValidation = validateElementIndex(params.index)
	if (!indexValidation.valid) {
		return createErrorResult(id, ErrorCodes.INVALID_PARAMETER, indexValidation.error)
	}

	const textValidation = validateText(params.text)
	if (!textValidation.valid) {
		return createErrorResult(id, ErrorCodes.INVALID_PARAMETER, textValidation.error)
	}

	return executePageActionWithHandling(id, 'input_text', [
		indexValidation.value,
		textValidation.value,
	])
}

/**
 * Handles the scroll command
 */
async function runScrollCommand(
	id: string,
	params: Record<string, unknown>
): Promise<BridgeCommandResult> {
	const scrollParams = params && params.payload !== undefined ? params.payload : params
	const scrollValidation = validateScrollParams(scrollParams)
	if (!scrollValidation.valid) {
		return createErrorResult(id, ErrorCodes.INVALID_PARAMETER, scrollValidation.error)
	}
	return executePageActionWithHandling(id, 'scroll', [scrollValidation.value])
}

/**
 * Handles the execute_javascript command
 */
async function runExecuteJavascriptCommand(
	id: string,
	params: Record<string, unknown>
): Promise<BridgeCommandResult> {
	const codeValidation = validateJavascriptCode(params.script)
	if (!codeValidation.valid) {
		return createErrorResult(id, ErrorCodes.INVALID_PARAMETER, codeValidation.error)
	}
	return executePageActionWithHandling(id, 'execute_javascript', [codeValidation.value])
}

/**
 * Creates a command router for handling bridge commands
 * @returns A router object with an execute method
 */
export function createCommandRouter() {
	return {
		/**
		 * Executes a bridge command
		 * @param cmd The command to execute
		 * @returns A promise resolving to the command result
		 */
		async execute(cmd: BridgeCommandInput): Promise<BridgeCommandResult> {
			switch (cmd.action) {
				case 'open_new_tab': {
					return runOpenNewTabCommand(cmd.id, cmd.params)
				}
				case 'switch_to_tab': {
					return runSwitchToTabCommand(cmd.id, cmd.params)
				}
				case 'close_tab': {
					return runCloseTabCommand(cmd.id, cmd.params)
				}
				case 'get_browser_state': {
					return runGetBrowserStateCommand(cmd.id)
				}
				case 'click_element': {
					return runClickElementCommand(cmd.id, cmd.params)
				}
				case 'input_text': {
					return runInputTextCommand(cmd.id, cmd.params)
				}
				case 'scroll': {
					return runScrollCommand(cmd.id, cmd.params)
				}
				case 'execute_javascript': {
					return runExecuteJavascriptCommand(cmd.id, cmd.params)
				}
				default:
					return createErrorResult(
						cmd.id,
						ErrorCodes.UNSUPPORTED_ACTION,
						`Unsupported action: ${cmd.action}`
					)
			}
		},
	}
}

/**
 * Reads the current tab ID from storage
 * @returns A promise resolving to the current tab ID or null
 */
async function readCurrentTabId(): Promise<number | null> {
	const result = await chrome.storage.local.get('currentTabId')
	return typeof result.currentTabId === 'number' ? result.currentTabId : null
}
