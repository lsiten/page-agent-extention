/**
 * background logics for TabsController
 */
import type { TabAction } from './TabsController'

const PREFIX = '[TabsController.background]'

const debug = console.debug.bind(console, `\x1b[90m${PREFIX}\x1b[0m`)

export function handleTabControlMessage(
	message: { type: 'TAB_CONTROL'; action: TabAction; payload: any },
	sender: chrome.runtime.MessageSender,
	sendResponse: (response: unknown) => void
): true | undefined {
	executeTabAction(message.action, message.payload)
		.then((result) => sendResponse(result))
		.catch((error) => {
			sendResponse({ error: error instanceof Error ? error.message : String(error) })
		})
	return true // async response
}

export async function executeTabAction(action: TabAction, payload: any): Promise<any> {
	switch (action) {
		case 'get_active_tab': {
			debug('get_active_tab')
			const tabs = await chrome.tabs.query({ active: true })
			debug('get_active_tab: success', tabs)
			return { success: true, tab: tabs[0] }
		}

		case 'get_tab_info': {
			debug('get_tab_info', payload)
			const tab = await chrome.tabs.get(payload.tabId)
			debug('get_tab_info: success', tab)
			return tab
		}

		case 'open_new_tab': {
			debug('open_new_tab', payload)
			const newTab = await chrome.tabs.create({ url: payload.url, active: false })
			debug('open_new_tab: success', newTab)
			return { success: true, tabId: newTab.id }
		}

		case 'switch_to_tab': {
			debug('switch_to_tab', payload)
			const tabId = Number(payload.tabId)
			const tab = await chrome.tabs.update(tabId, { active: true })
			if (tab && typeof tab.windowId === 'number') {
				await chrome.windows.update(tab.windowId, { focused: true })
			}
			return { success: true, tabId: tab?.id }
		}

		case 'create_tab_group': {
			debug('create_tab_group', payload)
			const groupId = await chrome.tabs.group({
				tabIds: payload.tabIds,
				createProperties: { windowId: payload.windowId },
			})
			debug('create_tab_group: success', groupId)
			return { success: true, groupId }
		}

		case 'update_tab_group': {
			debug('update_tab_group', payload)
			await chrome.tabGroups.update(payload.groupId, payload.properties)
			return { success: true }
		}

		case 'add_tab_to_group': {
			debug('add_tab_to_group', payload)
			await chrome.tabs.group({ tabIds: payload.tabId, groupId: payload.groupId })
			return { success: true }
		}

		case 'close_tab': {
			debug('close_tab', payload)
			await chrome.tabs.remove(payload.tabId)
			return { success: true }
		}

		case 'get_window_tabs': {
			debug('get_window_tabs', payload)
			const tabs = await chrome.tabs.query({ windowId: payload.windowId })
			return { success: true, tabs }
		}

		default:
			return { error: `Unknown action: ${action}` }
	}
}

const tabEventPorts = new Set<chrome.runtime.Port>()

function broadcastTabEvent(message: object) {
	for (const port of tabEventPorts) {
		port.postMessage(message)
	}
}

/**
 * Port-based tab events: agents connect via `chrome.runtime.connect({ name: 'tab-events' })`
 * and receive tab change events through the port. Works for both extension pages and content scripts.
 */
export function setupTabEventsPort() {
	chrome.runtime.onConnect.addListener((port) => {
		if (port.name !== 'tab-events') return

		debug('port connected', port.sender?.tab?.id ?? port.sender?.url)
		tabEventPorts.add(port)

		port.onDisconnect.addListener(() => {
			debug('port disconnected')
			tabEventPorts.delete(port)
		})
	})

	chrome.tabs.onCreated.addListener((tab) => {
		broadcastTabEvent({ action: 'created', payload: { tab } })
	})

	chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
		broadcastTabEvent({ action: 'removed', payload: { tabId, removeInfo } })
	})

	chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
		broadcastTabEvent({ action: 'updated', payload: { tabId, changeInfo, tab } })
	})
}
