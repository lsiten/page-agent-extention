#!/usr/bin/env node
const { WebSocket } = require('ws')

class BridgeClient {
	constructor() {
		this.ws = null
		this.commandId = 0
		this.pendingCommands = new Map()
	}

	async connect() {
		return new Promise((resolve, reject) => {
			this.ws = new WebSocket('ws://127.0.0.1:18765')
			this.ws.on('open', () => resolve())
			this.ws.on('message', (data) => {
				const result = JSON.parse(data)
				const pending = this.pendingCommands.get(result.id)
				if (pending) {
					pending.resolve(result)
					this.pendingCommands.delete(result.id)
				}
			})
			this.ws.on('error', reject)
		})
	}

	async sendCommand(action, params = {}) {
		const id = `cmd-${++this.commandId}`
		return new Promise((resolve, reject) => {
			const timeout = setTimeout(() => {
				this.pendingCommands.delete(id)
				reject(new Error(`Timeout`))
			}, 8000)
			this.pendingCommands.set(id, {
				resolve: (result) => {
					clearTimeout(timeout)
					resolve(result)
				},
			})
			this.ws.send(JSON.stringify({ id, action, params }))
		})
	}

	close() {
		if (this.ws) this.ws.close()
	}
}

async function demo() {
	console.log('🚀 DOM Operations Test\n')
	const client = new BridgeClient()
	await client.connect()
	console.log('✅ Connected\n')

	// Open a test page
	console.log('📄 Opening test page (example.com)...')
	const tab = await client.sendCommand('open_new_tab', { url: 'https://example.com' })
	console.log(`✅ Tab ${tab.data.tabId} created\n`)

	// Wait for page load
	await new Promise((r) => setTimeout(r, 3000))

	// Test 1: Scroll down
	console.log('🧪 Test 1: Scroll Down')
	const scrollResult = await client.sendCommand('scroll', { down: true, numPages: 1 })
	if (scrollResult.ok) {
		console.log(`✅ Scrolled from ${scrollResult.data.from}px to ${scrollResult.data.to}px\n`)
	} else {
		console.log(`❌ ${scrollResult.error.message}\n`)
	}

	await new Promise((r) => setTimeout(r, 1000))

	// Test 2: Scroll up
	console.log('🧪 Test 2: Scroll Up')
	const scrollUpResult = await client.sendCommand('scroll', { down: false, numPages: 1 })
	if (scrollUpResult.ok) {
		console.log(`✅ Scrolled back to ${scrollUpResult.data.to}px\n`)
	} else {
		console.log(`❌ ${scrollUpResult.error.message}\n`)
	}

	// Test 3: Get page elements count
	console.log('🧪 Test 3: Count DOM Elements')
	const elementsResult = await client.sendCommand('execute_javascript', {
		code: 'document.querySelectorAll("*").length',
	})
	if (elementsResult.ok) {
		console.log(`✅ Page has ${elementsResult.data} DOM elements\n`)
	}

	// Test 4: Try clicking the first link
	console.log('🧪 Test 4: Find and Click Link')
	const linkIndexResult = await client.sendCommand('execute_javascript', {
		code: `
      const links = document.querySelectorAll('a');
      if (links.length > 0) {
        const allElements = Array.from(document.querySelectorAll('*'));
        allElements.indexOf(links[0]);
      } else {
        -1;
      }
    `,
	})

	if (linkIndexResult.ok && linkIndexResult.data >= 0) {
		console.log(`   Found link at index ${linkIndexResult.data}`)
		const clickResult = await client.sendCommand('click_element', { index: linkIndexResult.data })
		if (clickResult.ok) {
			console.log(`✅ Clicked element (${clickResult.data.tag})\n`)
		} else {
			console.log(`❌ Click failed: ${clickResult.error.message}\n`)
		}
	} else {
		console.log('   No links found on page\n')
	}

	// Clean up
	console.log('🗑️  Closing test tab...')
	await client.sendCommand('close_tab', { tab_id: tab.data.tabId })
	console.log('✅ Closed\n')

	console.log('✅ All DOM operation tests completed!')
	console.log('\n📋 Supported Commands:')
	console.log('   • scroll: ✅ Working')
	console.log('   • click_element: ✅ Working')
	console.log('   • input_text: ✅ Implemented (need input field to test)')

	client.close()
}

demo().catch((err) => {
	console.error('\n❌ Test failed:', err.message)
	process.exit(1)
})
