import { initPageController } from '@/agent/RemotePageController.content'

const DEBUG_PREFIX = '[Content]'

export default defineContentScript({
	matches: ['<all_urls>'],
	runAt: 'document_end',

	main() {
		console.debug(`${DEBUG_PREFIX} Loaded on ${window.location.href}`)
		initPageController()

		// Listen for bridge commands from background
		chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
			console.log(`${DEBUG_PREFIX} Received message:`, message.type)

			const handlers: Record<string, () => Promise<unknown>> = {
				EXECUTE_JAVASCRIPT: () => handleExecuteJavaScript(message.code),
				CLICK_ELEMENT: () => handleClickElement(message.index),
				INPUT_TEXT: () => handleInputText(message.index, message.text),
				SCROLL: () => handleScroll(message.down, message.numPages),
				DOUBLE_CLICK_ELEMENT: () => handleDoubleClick(message.index),
				RIGHT_CLICK_ELEMENT: () => handleRightClick(message.index),
				HOVER_ELEMENT: () => handleHover(message.index),
				SELECT_OPTION: () => handleSelectOption(message.index, message.value),
				CHECK_CHECKBOX: () => handleCheckbox(message.index, message.checked),
				CHOOSE_RADIO: () => handleRadio(message.index),
				DRAG_ELEMENT: () => handleDragElement(message.fromIndex, message.toIndex),
				WAIT_FOR_ELEMENT: () => handleWaitForElement(message.selector, message.timeout),
				PRESS_KEY: () => handlePressKey(message.key, message.modifiers),
			}

			const handler = handlers[message.type]
			if (handler) {
				handler()
					.then((result) => {
						console.log(`${DEBUG_PREFIX} Handler success:`, result)
						sendResponse(result)
					})
					.catch((error) => {
						console.error(`${DEBUG_PREFIX} Handler error:`, error)
						sendResponse({
							ok: false,
							error: {
								code: `${message.type}_FAILED`,
								message: error.message,
							},
						})
					})
				return true // Keep channel open for async response
			}
		})
	},
})

/**
 * Execute JavaScript code in page context
 * Uses script injection to bypass CSP restrictions
 */
async function handleExecuteJavaScript(code: string): Promise<{ ok: boolean; data?: unknown }> {
	console.log(`${DEBUG_PREFIX} handleExecuteJavaScript called with code:`, code)

	if (!code || typeof code !== 'string') {
		throw new Error('Invalid code parameter')
	}

	return new Promise((resolve, reject) => {
		// Generate unique ID for this execution
		const executeId = `exec_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`
		console.log(`${DEBUG_PREFIX} Execute ID:`, executeId)

		// Create script element to execute in main world (bypasses CSP)
		const script = document.createElement('script')
		script.textContent = `
			(function() {
				try {
					// Execute the code and store result
					const __result = (function() { return (${code}); })();

					// Post result back to content script
					window.postMessage({
						type: 'JS_EXEC_RESULT',
						executeId: '${executeId}',
						success: true,
						data: __result
					}, '*');
				} catch (error) {
					// Post error back
					window.postMessage({
						type: 'JS_EXEC_RESULT',
						executeId: '${executeId}',
						success: false,
						error: error.message
					}, '*');
				}
			})();
		`

		// Listen for result from main world
		const messageHandler = (event: MessageEvent) => {
			if (event.source !== window) return
			if (event.data?.type !== 'JS_EXEC_RESULT') return
			if (event.data?.executeId !== executeId) return

			console.log(`${DEBUG_PREFIX} Received result from main world:`, event.data)

			// Clean up
			window.removeEventListener('message', messageHandler)
			script.remove()

			// Resolve with result
			if (event.data.success) {
				resolve({ ok: true, data: event.data.data })
			} else {
				reject(new Error(`JavaScript execution failed: ${event.data.error}`))
			}
		}

		// Set timeout
		const timeout = setTimeout(() => {
			window.removeEventListener('message', messageHandler)
			script.remove()
			reject(new Error('JavaScript execution timeout'))
		}, 5000)

		window.addEventListener('message', messageHandler)

		// Inject and execute
		try {
			console.log(`${DEBUG_PREFIX} Injecting script into page`)
			;(document.head || document.documentElement).appendChild(script)
			console.log(`${DEBUG_PREFIX} Script injected successfully`)

			// Clear timeout on success
			setTimeout(() => clearTimeout(timeout), 100)
		} catch (error) {
			console.error(`${DEBUG_PREFIX} Script injection failed:`, error)
			clearTimeout(timeout)
			window.removeEventListener('message', messageHandler)
			reject(
				new Error(
					`Script injection failed: ${error instanceof Error ? error.message : 'Unknown error'}`
				)
			)
		}
	})
}

/**
 * Click element by index
 */
async function handleClickElement(index: number): Promise<{ ok: boolean; data?: unknown }> {
	const elements = Array.from(document.querySelectorAll('*'))
	const element = elements[index]

	if (!element) {
		throw new Error(`Element at index ${index} not found`)
	}

	if (element instanceof HTMLElement) {
		element.click()
		return { ok: true, data: { index, tag: element.tagName } }
	}

	throw new Error(`Element at index ${index} is not clickable`)
}

/**
 * Input text into element by index
 */
async function handleInputText(
	index: number,
	text: string
): Promise<{ ok: boolean; data?: unknown }> {
	const elements = Array.from(document.querySelectorAll('*'))
	const element = elements[index]

	if (!element) {
		throw new Error(`Element at index ${index} not found`)
	}

	if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
		element.value = text
		element.dispatchEvent(new Event('input', { bubbles: true }))
		element.dispatchEvent(new Event('change', { bubbles: true }))
		return { ok: true, data: { index, value: text } }
	}

	if (element instanceof HTMLElement && element.isContentEditable) {
		element.textContent = text
		element.dispatchEvent(new Event('input', { bubbles: true }))
		return { ok: true, data: { index, value: text } }
	}

	throw new Error(`Element at index ${index} is not an input field`)
}

/**
 * Scroll page
 */
async function handleScroll(
	down: boolean = true,
	numPages: number = 1
): Promise<{ ok: boolean; data?: unknown }> {
	const windowHeight = window.innerHeight
	const scrollDistance = windowHeight * numPages
	const currentScroll = window.scrollY

	const targetScroll = down
		? currentScroll + scrollDistance
		: Math.max(0, currentScroll - scrollDistance)

	window.scrollTo({
		top: targetScroll,
		behavior: 'smooth',
	})

	return {
		ok: true,
		data: {
			from: currentScroll,
			to: targetScroll,
			direction: down ? 'down' : 'up',
		},
	}
}

/**
 * Double click element by index
 */
async function handleDoubleClick(index: number): Promise<{ ok: boolean; data?: unknown }> {
	const elements = Array.from(document.querySelectorAll('*'))
	const element = elements[index]

	if (!element) {
		throw new Error(`Element at index ${index} not found`)
	}

	if (element instanceof HTMLElement) {
		const event = new MouseEvent('dblclick', {
			bubbles: true,
			cancelable: true,
			view: window,
		})
		element.dispatchEvent(event)
		return { ok: true, data: { index, tag: element.tagName } }
	}

	throw new Error(`Element at index ${index} is not clickable`)
}

/**
 * Right click element by index
 */
async function handleRightClick(index: number): Promise<{ ok: boolean; data?: unknown }> {
	const elements = Array.from(document.querySelectorAll('*'))
	const element = elements[index]

	if (!element) {
		throw new Error(`Element at index ${index} not found`)
	}

	if (element instanceof HTMLElement) {
		const event = new MouseEvent('contextmenu', {
			bubbles: true,
			cancelable: true,
			view: window,
		})
		element.dispatchEvent(event)
		return { ok: true, data: { index, tag: element.tagName } }
	}

	throw new Error(`Element at index ${index} is not clickable`)
}

/**
 * Hover over element by index
 */
async function handleHover(index: number): Promise<{ ok: boolean; data?: unknown }> {
	const elements = Array.from(document.querySelectorAll('*'))
	const element = elements[index]

	if (!element) {
		throw new Error(`Element at index ${index} not found`)
	}

	if (element instanceof HTMLElement) {
		// Trigger mouseover and mouseenter events
		const mouseoverEvent = new MouseEvent('mouseover', {
			bubbles: true,
			cancelable: true,
			view: window,
		})
		const mouseenterEvent = new MouseEvent('mouseenter', {
			bubbles: false,
			cancelable: false,
			view: window,
		})

		element.dispatchEvent(mouseoverEvent)
		element.dispatchEvent(mouseenterEvent)

		return { ok: true, data: { index, tag: element.tagName } }
	}

	throw new Error(`Element at index ${index} is not hoverable`)
}

/**
 * Select option in dropdown by index and value
 */
async function handleSelectOption(
	index: number,
	value: string
): Promise<{ ok: boolean; data?: unknown }> {
	const elements = Array.from(document.querySelectorAll('*'))
	const element = elements[index]

	if (!element) {
		throw new Error(`Element at index ${index} not found`)
	}

	if (element instanceof HTMLSelectElement) {
		element.value = value

		// Trigger change event
		element.dispatchEvent(new Event('change', { bubbles: true }))
		element.dispatchEvent(new Event('input', { bubbles: true }))

		return { ok: true, data: { index, value, tag: element.tagName } }
	}

	throw new Error(`Element at index ${index} is not a select element`)
}

/**
 * Check or uncheck checkbox by index
 */
async function handleCheckbox(
	index: number,
	checked: boolean
): Promise<{ ok: boolean; data?: unknown }> {
	const elements = Array.from(document.querySelectorAll('*'))
	const element = elements[index]

	if (!element) {
		throw new Error(`Element at index ${index} not found`)
	}

	if (
		element instanceof HTMLInputElement &&
		(element.type === 'checkbox' || element.type === 'radio')
	) {
		element.checked = checked

		// Trigger change event
		element.dispatchEvent(new Event('change', { bubbles: true }))
		element.dispatchEvent(new Event('input', { bubbles: true }))

		return { ok: true, data: { index, checked, type: element.type } }
	}

	throw new Error(`Element at index ${index} is not a checkbox`)
}

/**
 * Choose radio button by index
 */
async function handleRadio(index: number): Promise<{ ok: boolean; data?: unknown }> {
	return handleCheckbox(index, true)
}

/**
 * Drag element from one index to another
 */
async function handleDragElement(
	fromIndex: number,
	toIndex: number
): Promise<{ ok: boolean; data?: unknown }> {
	const elements = Array.from(document.querySelectorAll('*'))
	const sourceEl = elements[fromIndex] as HTMLElement
	const targetEl = elements[toIndex] as HTMLElement

	if (!sourceEl || !targetEl) {
		throw new Error(`Source or target element not found`)
	}

	// Create DataTransfer object
	const dataTransfer = new DataTransfer()

	// Dispatch drag events sequence
	const dragStartEvent = new DragEvent('dragstart', {
		bubbles: true,
		cancelable: true,
		dataTransfer,
	})

	sourceEl.dispatchEvent(dragStartEvent)

	const dragEnterEvent = new DragEvent('dragenter', {
		bubbles: true,
		cancelable: true,
		dataTransfer,
	})

	targetEl.dispatchEvent(dragEnterEvent)

	const dragOverEvent = new DragEvent('dragover', {
		bubbles: true,
		cancelable: true,
		dataTransfer,
	})

	targetEl.dispatchEvent(dragOverEvent)

	const dropEvent = new DragEvent('drop', {
		bubbles: true,
		cancelable: true,
		dataTransfer,
	})

	targetEl.dispatchEvent(dropEvent)

	const dragEndEvent = new DragEvent('dragend', {
		bubbles: true,
		cancelable: true,
		dataTransfer,
	})

	sourceEl.dispatchEvent(dragEndEvent)

	return {
		ok: true,
		data: {
			from: fromIndex,
			to: toIndex,
			sourceTag: sourceEl.tagName,
			targetTag: targetEl.tagName,
		},
	}
}

/**
 * Wait for element to appear in DOM
 */
async function handleWaitForElement(
	selector: string,
	timeout: number = 5000
): Promise<{ ok: boolean; data?: unknown }> {
	return new Promise((resolve, reject) => {
		// Check if element already exists
		const existing = document.querySelector(selector)
		if (existing) {
			return resolve({ ok: true, data: { found: true, selector } })
		}

		// Setup timeout
		const timer = setTimeout(() => {
			observer.disconnect()
			reject(new Error(`Element ${selector} not found within ${timeout}ms`))
		}, timeout)

		// Observe DOM changes
		const observer = new MutationObserver(() => {
			const element = document.querySelector(selector)
			if (element) {
				clearTimeout(timer)
				observer.disconnect()
				resolve({ ok: true, data: { found: true, selector } })
			}
		})

		observer.observe(document.body, {
			childList: true,
			subtree: true,
		})
	})
}

/**
 * Press keyboard key with optional modifiers
 */
async function handlePressKey(
	key: string,
	modifiers: string[] = []
): Promise<{ ok: boolean; data?: unknown }> {
	const target = document.activeElement || document.body

	const keydownEvent = new KeyboardEvent('keydown', {
		key: key,
		code: key,
		ctrlKey: modifiers.includes('Control'),
		shiftKey: modifiers.includes('Shift'),
		altKey: modifiers.includes('Alt'),
		metaKey: modifiers.includes('Meta'),
		bubbles: true,
		cancelable: true,
	})

	target.dispatchEvent(keydownEvent)

	// Also dispatch keyup
	const keyupEvent = new KeyboardEvent('keyup', {
		key: key,
		code: key,
		ctrlKey: modifiers.includes('Control'),
		shiftKey: modifiers.includes('Shift'),
		altKey: modifiers.includes('Alt'),
		metaKey: modifiers.includes('Meta'),
		bubbles: true,
		cancelable: true,
	})

	target.dispatchEvent(keyupEvent)

	return {
		ok: true,
		data: {
			key,
			modifiers,
			target: target.tagName,
		},
	}
}
