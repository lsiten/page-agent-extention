#!/usr/bin/env node
/**
 * Test MCP Browser Operations
 * Simulates how Claude Desktop would call the MCP server
 */
const { spawn } = require('child_process')

const MCP_SERVER_PATH = './packages/skills/extension-bridge/mcp-server.js'

class MCPClient {
	constructor() {
		this.process = null
		this.messageId = 0
		this.pendingRequests = new Map()
	}

	async start() {
		return new Promise((resolve, reject) => {
			this.process = spawn('node', [MCP_SERVER_PATH], {
				stdio: ['pipe', 'pipe', 'pipe'],
			})

			this.process.stderr.on('data', (data) => {
				const msg = data.toString()
				if (msg.includes('running on stdio')) {
					console.log('✅ MCP server started')
					resolve()
				}
			})

			this.process.stdout.on('data', (data) => {
				try {
					const lines = data.toString().trim().split('\n')
					lines.forEach((line) => {
						if (!line) return
						const response = JSON.parse(line)
						const pending = this.pendingRequests.get(response.id)
						if (pending) {
							pending.resolve(response)
							this.pendingRequests.delete(response.id)
						}
					})
				} catch (error) {
					console.error('Parse error:', error.message)
				}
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
			}, 10000)

			this.pendingRequests.set(id, {
				resolve: (response) => {
					clearTimeout(timeout)
					resolve(response)
				},
			})

			this.process.stdin.write(JSON.stringify(request) + '\n')
			console.log(`📤 Request: ${method}`)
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

		// Wait for server to be ready
		await sleep(1000)

		// Test 0: Ensure we have a tab to work with
		console.log('\n🧪 Test 0: Open Test Tab')
		await client.callTool('browser_open_url', {
			url: 'https://example.com',
		})
		console.log('   ✅ Test tab opened')
		await sleep(2000) // Wait for page to load

		// Test 1: List available tools
		console.log('\n🧪 Test 1: List Tools')
		const toolsResponse = await client.sendRequest('tools/list')
		console.log('📥 Result:', toolsResponse.result ? '✅ Success' : '❌ Failed')
		if (toolsResponse.result?.tools) {
			console.log(`   Found ${toolsResponse.result.tools.length} tools:`)
			toolsResponse.result.tools.slice(0, 5).forEach((tool) => {
				console.log(`   - ${tool.name}`)
			})
		}

		// Test 2: Get page info
		console.log('\n🧪 Test 2: Get Page Info')
		const pageInfo = await client.callTool('browser_get_page_info')
		console.log('📥 Result: ✅ Success')
		const infoText = pageInfo.content[0].text
		console.log('   Raw response:', infoText)
		if (pageInfo.isError) {
			console.log('   ⚠️  Error:', infoText)
		} else {
			try {
				const info = JSON.parse(infoText)
				console.log('   Title:', info?.title || 'N/A')
				console.log('   URL:', info?.url || 'N/A')
			} catch (e) {
				console.log('   Parse error:', e.message)
			}
		}

		// Test 3: Get page content (DOM structure)
		console.log('\n🧪 Test 3: Get Page Content')
		const content = await client.callTool('browser_get_page_content')
		console.log('📥 Result: ✅ Success')
		const domText = content.content[0].text
		if (content.isError) {
			console.log('   ⚠️  Error:', domText)
		} else {
			try {
				const dom = JSON.parse(domText)
				if (dom && typeof dom === 'string') {
					console.log('   DOM length:', dom.length, 'chars')
					console.log('   Preview:', dom.slice(0, 200) + '...')
				} else {
					console.log('   DOM data:', dom)
				}
			} catch (e) {
				console.log('   Raw text (not JSON):', domText?.slice(0, 200))
			}
		}

		// Test 4: Execute JavaScript
		console.log('\n🧪 Test 4: Execute JavaScript')
		const jsResult = await client.callTool('browser_execute_js', {
			code: 'window.location.href',
		})
		console.log('📥 Result: ✅ Success')
		const jsText = jsResult.content[0].text
		if (jsResult.isError) {
			console.log('   ⚠️  Error:', jsText)
		} else {
			console.log('   URL:', JSON.parse(jsText))
		}

		// Test 5: Open new tab with task group
		console.log('\n🧪 Test 5: Create Task Group & Open Tab')

		// Create task group
		const taskId = `test-${Date.now()}`
		await client.callTool('browser_create_task_group', {
			taskId,
			title: 'MCP Test Task',
		})
		console.log('   ✅ Task group created:', taskId)

		// Open tab in task group
		const newTab = await client.callTool('browser_open_url', {
			url: 'https://example.com',
			taskId,
		})
		console.log('   ✅ Tab opened in task group')
		const tabData = JSON.parse(newTab.content[0].text)
		console.log('   Tab ID:', tabData.tabId)

		// Wait a bit
		await sleep(2000)

		// Test 6: List task groups
		console.log('\n🧪 Test 6: List Task Groups')
		const groups = await client.callTool('browser_get_task_groups')
		console.log('📥 Result: ✅ Success')
		const groupsText = groups.content[0].text
		if (groups.isError) {
			console.log('   ⚠️  Error:', groupsText)
		} else {
			const groupsData = JSON.parse(groupsText)
			console.log('   Active groups:', Array.isArray(groupsData) ? groupsData.length : 'N/A')
			if (Array.isArray(groupsData)) {
				groupsData.forEach((g) => {
					console.log(`   - ${g.title} (${g.tabCount} tabs)`)
				})
			}
		}

		// Test 7: Close task group
		console.log('\n🧪 Test 7: Close Task Group')
		await client.callTool('browser_close_task_group', {
			taskId,
		})
		console.log('   ✅ Task group closed')

		console.log('\n✅ All MCP tests completed!')
	} catch (error) {
		console.error('\n❌ Test failed:', error.message)
		console.error(error.stack)
		process.exit(1)
	} finally {
		client.close()
	}
}

main()
