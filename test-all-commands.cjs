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
			this.ws.on('open', () => {
				console.log('✅ Connected\n')
				resolve()
			})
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
			}, 5000)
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

async function main() {
	const client = new BridgeClient()
	await client.connect()

	// Test get_browser_state
	console.log('🧪 Get Browser State')
	const state = await client.sendCommand('get_browser_state')
	console.log(state.ok ? `✅ ${state.data.tabs.length} tabs` : `❌ ${state.error.message}`)

	// Test open_new_tab
	console.log('\n🧪 Open New Tab')
	const newTab = await client.sendCommand('open_new_tab', { url: 'https://example.com' })
	if (newTab.ok) {
		console.log(`✅ Tab ${newTab.data.tabId} created`)

		// Wait for page load
		await new Promise((r) => setTimeout(r, 2000))

		// Test execute_javascript on new tab
		console.log('\n🧪 Execute JavaScript')
		const jsResult = await client.sendCommand('execute_javascript', { code: 'document.title' })
		console.log(jsResult.ok ? `✅ Title: "${jsResult.data}"` : `❌ ${jsResult.error.message}`)

		// Test close_tab
		console.log('\n🧪 Close Tab')
		const closeResult = await client.sendCommand('close_tab', { tab_id: newTab.data.tabId })
		console.log(closeResult.ok ? '✅ Closed' : `❌ ${closeResult.error.message}`)
	} else {
		console.log(`❌ ${newTab.error.message}`)
	}

	console.log('\n✅ All tests completed!')
	client.close()
}

main().catch((err) => {
	console.error('❌', err.message)
	process.exit(1)
})
