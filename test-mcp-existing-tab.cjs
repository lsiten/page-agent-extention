#!/usr/bin/env node
/**
 * Test MCP on Existing Tab
 * Tests JavaScript execution on an already loaded tab
 */
const { spawn } = require('child_process')

const MCP_SERVER_PATH = './packages/skills/extension-bridge/mcp-server.js'

class MCPClient {
	constructor() {
		this.process = null
		this.messageId = 0
		this.pendingRequests = new Map()
		this.buffer = ''
	}

	async start() {
		return new Promise((resolve, reject) => {
			this.process = spawn('node', [MCP_SERVER_PATH], {
				stdio: ['pipe', 'pipe', 'pipe'],
			})

			this.process.stderr.on('data', (data) => {
				const msg = data.toString()
				if (msg.includes('running on stdio')) {
					console.log('✅ MCP server started\n')
					resolve()
				}
			})

			this.process.stdout.on('data', (data) => {
				this.buffer += data.toString()
				const lines = this.buffer.split('\n')
				this.buffer = lines.pop() || ''

				lines.forEach((line) => {
					if (!line.trim()) return
					try {
						const response = JSON.parse(line)
						const pending = this.pendingRequests.get(response.id)
						if (pending) {
							clearTimeout(pending.timeout)
							pending.resolve(response)
							this.pendingRequests.delete(response.id)
						}
					} catch (error) {
						// Ignore parse errors
					}
				})
			})

			this.process.on('error', reject)
			setTimeout(() => reject(new Error('Server start timeout')), 5000)
		})
	}

	async sendRequest(method, params = {}) {
		const id = ++this.messageId
		const request = { jsonrpc: '2.0', id, method, params }

		return new Promise((resolve, reject) => {
			const timeout = setTimeout(() => {
				this.pendingRequests.delete(id)
				reject(new Error(`Request timeout: ${method}`))
			}, 30000)

			this.pendingRequests.set(id, {
				resolve: (response) => {
					clearTimeout(timeout)
					resolve(response)
				},
				timeout,
			})

			this.process.stdin.write(JSON.stringify(request) + '\n')
		})
	}

	async callTool(name, args = {}) {
		const response = await this.sendRequest('tools/call', {
			name,
			arguments: args,
		})

		if (response.error) {
			throw new Error(response.error.message || 'Tool call failed')
		}

		return response.result
	}

	close() {
		if (this.process) {
			this.process.kill()
		}
	}
}

async function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

async function main() {
	const client = new MCPClient()

	try {
		await client.start()
		await sleep(1000)

		console.log('🧪 Testing JavaScript Execution on Existing Tab\n')

		// Get current page info
		console.log('1️⃣  Get Current Page Info')
		try {
			const result = await client.callTool('browser_get_page_info')
			const text = result.content[0].text
			console.log('   Raw response:', text)

			if (text !== 'null') {
				const info = JSON.parse(text)
				console.log('   ✅ Title:', info.title)
				console.log('   ✅ URL:', info.url)
			} else {
				console.log('   ⚠️  Got null - trying alternative method...\n')

				// Try with explicit wait
				console.log('2️⃣  Execute JS with explicit wait')
				const jsResult = await client.callTool('browser_execute_js', {
					code: 'document.title',
					waitFor: 2000,
				})
				const jsText = jsResult.content[0].text
				console.log('   Raw response:', jsText)

				if (jsText !== 'null') {
					const title = JSON.parse(jsText)
					console.log('   ✅ Title via JS:', title)
				}
			}
		} catch (error) {
			console.log('   ❌ Error:', error.message)
		}

		console.log()

		// List tabs to see what's available
		console.log('3️⃣  List All Tabs')
		try {
			const tabs = await client.callTool('browser_list_tabs')
			const tabsData = JSON.parse(tabs.content[0].text)

			console.log(`   Found ${tabsData.length} tabs:\n`)
			tabsData.slice(0, 5).forEach((tab, i) => {
				const active = tab.active ? '🔴' : '⚪'
				console.log(`   ${active} [${tab.id}] ${tab.title?.slice(0, 60) || 'No title'}`)
			})

			const activeTab = tabsData.find((t) => t.active)
			if (activeTab) {
				console.log(`\n   ✅ Active tab: ${activeTab.title}`)
			}
		} catch (error) {
			console.log('   ❌ Error:', error.message)
		}

		console.log('\n' + '='.repeat(60))
		console.log('💡 Recommendation:')
		console.log('   If JavaScript returns null on the active tab,')
		console.log('   the page might be a special Chrome page (chrome://, about:)')
		console.log('   or a page with restricted script execution.')
		console.log('='.repeat(60))
	} catch (error) {
		console.error('\n❌ Fatal error:', error.message)
		process.exit(1)
	} finally {
		client.close()
	}
}

main()
