/**
 * Extension Bridge Client
 * Provides programmatic access to the extension bridge from other skills
 */
import { WebSocket } from 'ws'

/**
 * @typedef {import('./types').BridgeCommand} BridgeCommand
 * @typedef {import('./types').BridgeResult} BridgeResult
 * @typedef {import('./types').BridgeState} BridgeState
 */

const DEFAULT_ENDPOINT = 'ws://127.0.0.1:18765'

export class ExtensionBridgeClient {
	/** @type {string} */
	#endpoint

	/** @type {WebSocket | null} */
	#ws = null

	/** @type {BridgeState} */
	#state = 'idle'

	/** @type {Map<string, (result: BridgeResult) => void>} */
	#pendingCallbacks = new Map()

	constructor(endpoint = DEFAULT_ENDPOINT) {
		this.#endpoint = endpoint
	}

	/**
	 * Connect to the bridge server
	 * @returns {Promise<void>}
	 */
	connect() {
		return new Promise((resolve, reject) => {
			if (this.#ws && this.#ws.readyState === WebSocket.OPEN) {
				resolve()
				return
			}

			this.#state = 'connecting'
			this.#ws = new WebSocket(this.#endpoint)

			this.#ws.on('open', () => {
				this.#state = 'healthy'
				resolve()
			})

			this.#ws.on('message', (data) => {
				this.#handleMessage(data.toString())
			})

			this.#ws.on('error', (err) => {
				this.#state = 'failed'
				reject(err)
			})

			this.#ws.on('close', () => {
				this.#state = 'failed'
				this.#pendingCallbacks.forEach((cb) => {
					cb({
						id: 'unknown',
						ok: false,
						error: { code: 'CONNECTION_CLOSED', message: 'WebSocket connection closed' },
					})
				})
				this.#pendingCallbacks.clear()
			})
		})
	}

	/**
	 * Close the connection
	 */
	disconnect() {
		if (this.#ws) {
			this.#ws.close()
			this.#ws = null
			this.#state = 'idle'
			this.#pendingCallbacks.clear()
		}
	}

	/**
	 * Get current connection state
	 * @returns {BridgeState}
	 */
	getState() {
		return this.#state
	}

	/**
	 * Check if connected and healthy
	 * @returns {boolean}
	 */
	isHealthy() {
		return this.#state === 'healthy' && this.#ws?.readyState === WebSocket.OPEN
	}

	/**
	 * Send a command to the extension and wait for result
	 * @param {Omit<BridgeCommand, 'id'>} command
	 * @param {number} timeoutMs
	 * @returns {Promise<BridgeResult>}
	 */
	sendCommand(command, timeoutMs = 30000) {
		return new Promise((resolve, reject) => {
			if (!this.isHealthy()) {
				reject(new Error(`Bridge not connected (state: ${this.#state})`))
				return
			}

			const id = `cmd-${Date.now()}-${Math.random().toString(36).slice(2)}`
			const fullCommand = { ...command, id }

			const timeout = setTimeout(() => {
				this.#pendingCallbacks.delete(id)
				reject(new Error(`Command timed out after ${timeoutMs}ms: ${command.action}`))
			}, timeoutMs)

			this.#pendingCallbacks.set(id, (result) => {
				clearTimeout(timeout)
				this.#pendingCallbacks.delete(id)
				resolve(result)
			})

			this.#ws.send(JSON.stringify(fullCommand))
		})
	}

	/**
	 * Convenience: open new tab
	 * @param {string} url
	 * @returns {Promise<BridgeResult>}
	 */
	openNewTab(url) {
		return this.sendCommand({
			action: 'open_new_tab',
			params: { url },
		})
	}

	/**
	 * Convenience: get browser state
	 * @returns {Promise<BridgeResult>}
	 */
	getBrowserState() {
		return this.sendCommand({
			action: 'get_browser_state',
			params: {},
		})
	}

	/**
	 * Convenience: click element by index
	 * @param {number} index
	 * @returns {Promise<BridgeResult>}
	 */
	clickElement(index) {
		return this.sendCommand({
			action: 'click_element',
			params: { index },
		})
	}

	/**
	 * Convenience: input text
	 * @param {number} index
	 * @param {string} text
	 * @returns {Promise<BridgeResult>}
	 */
	inputText(index, text) {
		return this.sendCommand({
			action: 'input_text',
			params: { index, text },
		})
	}

	/**
	 * Convenience: scroll
	 * @param {boolean} down
	 * @param {number} numPages
	 * @returns {Promise<BridgeResult>}
	 */
	scroll(down = true, numPages = 1) {
		return this.sendCommand({
			action: 'scroll',
			params: { down, numPages },
		})
	}

	/**
	 * Convenience: execute JavaScript
	 * @param {string} code
	 * @returns {Promise<BridgeResult>}
	 */
	executeJavaScript(code) {
		return this.sendCommand({
			action: 'execute_javascript',
			params: { code },
		})
	}

	/**
	 * Convenience: switch to tab by id
	 * @param {number} tabId
	 * @returns {Promise<BridgeResult>}
	 */
	switchToTab(tabId) {
		return this.sendCommand({
			action: 'switch_to_tab',
			params: { tab_id: tabId },
		})
	}

	/**
	 * Convenience: close tab
	 * @param {number} [tabId]
	 * @returns {Promise<BridgeResult>}
	 */
	closeTab(tabId) {
		/** @type {{tab_id?: number}} */
		const params = tabId ? { tab_id: tabId } : {}
		return this.sendCommand({
			action: 'close_tab',
			params,
		})
	}

	/**
	 * Handle incoming message from server
	 * @param {string} data
	 */
	#handleMessage(data) {
		try {
			const message = JSON.parse(data)
			if (message.id && this.#pendingCallbacks.has(message.id)) {
				const callback = this.#pendingCallbacks.get(message.id)
				callback(message)
			}
		} catch (err) {
			console.error('[ExtensionBridgeClient] Failed to parse message:', err)
		}
	}
}

/**
 * Wait for specified number of milliseconds
 * @param {number} ms
 * @returns {Promise<void>}
 */
export function delay(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Create a new extension bridge client
 * @param {string} [endpoint]
 * @returns {ExtensionBridgeClient}
 */
export function createClient(endpoint) {
	return new ExtensionBridgeClient(endpoint)
}

export default {
	createClient,
	ExtensionBridgeClient,
	delay,
}
