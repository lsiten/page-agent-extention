#!/usr/bin/env node
/**
 * Test Extension Bridge Commands (simulating skill behavior)
 */
const { WebSocket } = require('ws')

const BRIDGE_URL = 'ws://127.0.0.1:18765'

class BridgeClient {
	constructor() {
		this.ws = null
		this.commandId = 0
		this.pendingCommands = new Map()
	}

	async connect() {
		return new Promise((resolve, reject) => {
			this.ws = new WebSocket(BRIDGE_URL)

			this.ws.on('open', () => {
				console.log('✅ Connected to bridge')
				resolve()
			})

			this.ws.on('message', (data) => {
				try {
					const result = JSON.parse(data)
					const pending = this.pendingCommands.get(result.id)
					if (pending) {
						pending.resolve(result)
						this.pendingCommands.delete(result.id)
					}
				} catch (error) {
					console.error('Message parse error:', error)
				}
			})

			this.ws.on('error', (err) => {
				console.error('❌ Connection error:', err.message)
				reject(err)
			})

			this.ws.on('close', () => {
				console.log('Connection closed')
			})
		})
	}

	async sendCommand(action, params = {}) {
		const id = `cmd-${++this.commandId}`

		return new Promise((resolve, reject) => {
			const timeout = setTimeout(() => {
				this.pendingCommands.delete(id)
				reject(new Error(`Command ${action} timeout`))
			}, 5000)

			this.pendingCommands.set(id, {
				resolve: (result) => {
					clearTimeout(timeout)
					resolve(result)
				},
			})

			this.ws.send(JSON.stringify({ id, action, params }))
			console.log(`📤 Sent: ${action}`)
		})
	}

	close() {
		if (this.ws) {
			this.ws.close()
		}
	}
}

async function main() {
	const client = new BridgeClient()

	try {
		await client.connect()

		// Test 1: Get browser state
		console.log('\n🧪 Test 1: Get Browser State')
		const state = await client.sendCommand('get_browser_state')
		console.log('📥 Result:', state.ok ? '✅ Success' : '❌ Failed')
		if (state.ok && state.data?.tabs) {
			console.log(`   Found ${state.data.tabs.length} tabs`)
			state.data.tabs.slice(0, 3).forEach((tab, i) => {
				console.log(`   ${i + 1}. ${tab.title?.slice(0, 50) || tab.url}`)
			})
		} else if (state.error) {
			console.log('   Error:', state.error.message)
		}

		// Test 2: Execute JavaScript
		console.log('\n🧪 Test 2: Execute JavaScript')
		const jsResult = await client.sendCommand('execute_javascript', {
			code: 'document.title',
		})
		console.log('📥 Result:', jsResult.ok ? '✅ Success' : '❌ Failed')
		if (jsResult.ok) {
			console.log('   Page title:', jsResult.data)
		} else if (jsResult.error) {
			console.log('   Error:', jsResult.error.message)
		}

		// Test 3: Open new tab
		console.log('\n🧪 Test 3: Open New Tab')
		const newTab = await client.sendCommand('open_new_tab', {
			url: 'https://example.com',
		})
		console.log('📥 Result:', newTab.ok ? '✅ Success' : '❌ Failed')
		if (newTab.ok && newTab.data) {
			console.log('   Tab ID:', newTab.data.tabId)
			console.log('   URL:', newTab.data.url)
		} else if (newTab.error) {
			console.log('   Error:', newTab.error.message)
		}

		console.log('\n✅ All tests completed!')
	} catch (error) {
		console.error('\n❌ Test failed:', error.message)
		process.exit(1)
	} finally {
		client.close()
	}
}

main()
