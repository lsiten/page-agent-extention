#!/usr/bin/env node
/**
 * Full MCP Browser Test
 * Tests all MCP browser operations with proper error handling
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

				// Try to parse complete JSON objects
				const lines = this.buffer.split('\n')
				this.buffer = lines.pop() || '' // Keep incomplete line in buffer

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
						console.error('Parse error:', error.message, 'Line:', line.slice(0, 100))
					}
				})
			})

			this.process.on('error', reject)

			setTimeout(() => reject(new Error('Server start timeout')), 5000)
		})
	}

	async sendRequest(method, params = {}) {
		const id = ++this.messageId
		const request = {
			jsonrpc: '2.0',
			id,
			method,
			params,
		}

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

		console.log('='.repeat(60))
		console.log('🧪 MCP Browser Automation Test Suite')
		console.log('='.repeat(60) + '\n')

		// Test 1: List tools
		console.log('📋 Test 1: List Available Tools')
		const toolsResponse = await client.sendRequest('tools/list')
		if (toolsResponse.result?.tools) {
			console.log(`   Found ${toolsResponse.result.tools.length} tools`)
			toolsResponse.result.tools.forEach((tool, i) => {
				if (i < 5) console.log(`   ${i + 1}. ${tool.name}`)
			})
			console.log('   ✅ PASS\n')
		} else {
			console.log('   ❌ FAIL: No tools found\n')
		}

		// Test 2: List existing tabs
		console.log('📑 Test 2: List Browser Tabs')
		try {
			const tabs = await client.callTool('browser_list_tabs')
			const tabsData = JSON.parse(tabs.content[0].text)
			console.log(`   Found ${tabsData.length} tabs`)
			tabsData.slice(0, 3).forEach((tab, i) => {
				console.log(`   ${i + 1}. [${tab.id}] ${tab.title?.slice(0, 50) || tab.url}`)
			})
			console.log('   ✅ PASS\n')
		} catch (error) {
			console.log(`   ❌ FAIL: ${error.message}\n`)
		}

		// Test 3: Open new tab
		console.log('🌐 Test 3: Open New Tab')
		try {
			const result = await client.callTool('browser_open_url', {
				url: 'https://example.com',
			})
			const data = JSON.parse(result.content[0].text)
			console.log(`   Opened tab ID: ${data.tabId}`)
			console.log('   ✅ PASS')
			console.log('   Waiting for page load...')
			await sleep(5000) // Increased from 3s to 5s
			console.log()
		} catch (error) {
			console.log(`   ❌ FAIL: ${error.message}\n`)
		}

		// Test 4: Get page info
		console.log('ℹ️  Test 4: Get Page Info')
		try {
			const result = await client.callTool('browser_get_page_info')
			const info = JSON.parse(result.content[0].text)

			if (info && typeof info === 'object') {
				console.log(`   Title: ${info.title || 'N/A'}`)
				console.log(`   URL: ${info.url || 'N/A'}`)
				console.log(`   Size: ${info.width}x${info.height}`)
				console.log('   ✅ PASS\n')
			} else {
				console.log(`   ⚠️  WARNING: Got ${typeof info} instead of object`)
				console.log(`   Raw: ${result.content[0].text}\n`)
			}
		} catch (error) {
			console.log(`   ❌ FAIL: ${error.message}\n`)
		}

		// Test 5: Execute JavaScript
		console.log('⚡ Test 5: Execute JavaScript')
		try {
			const result = await client.callTool('browser_execute_js', {
				code: 'document.querySelector("h1")?.textContent || "No H1 found"',
			})
			const h1Text = JSON.parse(result.content[0].text)
			console.log(`   H1 content: "${h1Text}"`)
			console.log('   ✅ PASS\n')
		} catch (error) {
			console.log(`   ❌ FAIL: ${error.message}\n`)
		}

		// Test 6: Get page content (HTML)
		console.log('📄 Test 6: Get Page Content (HTML)')
		try {
			const result = await client.callTool('browser_get_page_content')
			const html = JSON.parse(result.content[0].text)

			if (html && typeof html === 'string') {
				console.log(`   HTML length: ${html.length} chars`)
				console.log(`   Preview: ${html.slice(0, 100)}...`)
				console.log('   ✅ PASS\n')
			} else {
				console.log(`   ⚠️  WARNING: Got ${typeof html}`)
				console.log(`   Data: ${html}\n`)
			}
		} catch (error) {
			console.log(`   ❌ FAIL: ${error.message}\n`)
		}

		// Test 7: Task Group Management
		console.log('📁 Test 7: Task Group Management')
		try {
			const taskId = `test-${Date.now()}`

			// Create task group
			await client.callTool('browser_create_task_group', {
				taskId,
				title: 'MCP Test Task',
			})
			console.log(`   ✅ Created task group: ${taskId}`)

			// Open tabs in task group
			await client.callTool('browser_open_url', {
				url: 'https://example.org',
				taskId,
			})
			console.log('   ✅ Opened tab in task group')

			await sleep(1000)

			// List task groups
			const groups = await client.callTool('browser_get_task_groups')
			const groupsData = JSON.parse(groups.content[0].text)
			console.log(`   Active groups: ${Array.isArray(groupsData) ? groupsData.length : 'N/A'}`)

			// Close task group
			await client.callTool('browser_close_task_group', {
				taskId,
			})
			console.log('   ✅ Closed task group')
			console.log('   ✅ PASS\n')
		} catch (error) {
			console.log(`   ❌ FAIL: ${error.message}\n`)
		}

		// Summary
		console.log('='.repeat(60))
		console.log('✅ MCP Browser Automation Test Suite Complete')
		console.log('='.repeat(60))
	} catch (error) {
		console.error('\n❌ Fatal error:', error.message)
		console.error(error.stack)
		process.exit(1)
	} finally {
		client.close()
	}
}

main()
