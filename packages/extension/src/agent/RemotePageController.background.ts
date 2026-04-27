/**
 * background logics for RemotePageController
 * - redirect messages from RemotePageController(Agent, extension pages) to ContentScript
 */

export function handlePageControlMessage(
	message: { type: 'PAGE_CONTROL'; action: string; payload: any; targetTabId: number },
	sender: chrome.runtime.MessageSender,
	sendResponse: (response: unknown) => void
): true | undefined {
	executePageControlAction(
		message.action,
		message.payload,
		message.targetTabId,
		sender.tab?.id ?? null
	)
		.then((result) => sendResponse(result))
		.catch((error) => {
			sendResponse({
				success: false,
				error: error instanceof Error ? error.message : String(error),
			})
		})
	return true
}

const PREFIX = '[RemotePageController.background]'
const debug = console.debug.bind(console, `\x1b[90m${PREFIX}\x1b[0m`)

export async function executePageControlAction(
	action: string,
	payload: any,
	targetTabId: number,
	senderTabId: number | null = null
): Promise<any> {
	if (action === 'get_my_tab_id') {
		debug('get_my_tab_id', senderTabId)
		return { tabId: senderTabId }
	}

	try {
		return await chrome.tabs.sendMessage(targetTabId, {
			type: 'PAGE_CONTROL',
			action,
			payload,
		})
	} catch (error) {
		console.error(PREFIX, error)
		return {
			success: false,
			error: error instanceof Error ? error.message : String(error),
		}
	}
}
