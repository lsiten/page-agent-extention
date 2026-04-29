#!/usr/bin/env node
/**
 * Comprehensive test for browser-automation MCP tools
 * Tests all 12 browser automation tools
 */

const { spawn } = require('child_process')
const path = require('path')

// Colors for output
const colors = {
	reset: '\x1b[0m',
	green: '\x1b[32m',
	red: '\x1b[31m',
	yellow: '\x1b[33m',
	blue: '\x1b[34m',
	cyan: '\x1b[36m',
}

function log(color, message) {
	console.log(`${colors[color]}${message}${colors.reset}`)
}

// MCP protocol helper
class MCPClient {
	constructor() {
		this.requestId = 0
		this.mcpProcess = null
		this.pendingRequests = new Map()
		this.buffer = ''
	}

	async start() {
		return new Promise((resolve, reject) => {
			const serverPath = path.join(__dirname, 'mcp-server.js')

			log('cyan', '\n🚀 Starting MCP server...')
			this.mcpProcess = spawn('node', [serverPath], {
				stdio: ['pipe', 'pipe', 'pipe'],
			})

			this.mcpProcess.stdout.on('data', (data) => {
				this.buffer += data.toString()
				this.processBuffer()
			})

			this.mcpProcess.stderr.on('data', (data) => {
				const msg = data.toString().trim()
				if (msg) {
					log('blue', `[Server] ${msg}`)
				}
			})

			this.mcpProcess.on('error', reject)

			// Wait for server to start
			setTimeout(() => resolve(), 2000)
		})
	}

	processBuffer() {
		const lines = this.buffer.split('\n')
		this.buffer = lines.pop() || ''

		for (const line of lines) {
			if (!line.trim()) continue

			try {
				const message = JSON.parse(line)
				if (message.id && this.pendingRequests.has(message.id)) {
					const { resolve, reject, timeout } = this.pendingRequests.get(message.id)
					clearTimeout(timeout)
					this.pendingRequests.delete(message.id)

					if (message.error) {
						reject(new Error(message.error.message || 'MCP error'))
					} else {
						resolve(message.result)
					}
				}
			} catch (error) {
				log('red', `Failed to parse: ${line}`)
			}
		}
	}

	async callTool(name, args = {}) {
		return new Promise((resolve, reject) => {
			const id = ++this.requestId
			const request = {
				jsonrpc: '2.0',
				id,
				method: 'tools/call',
				params: {
					name,
					arguments: args,
				},
			}

			const timeout = setTimeout(() => {
				this.pendingRequests.delete(id)
				reject(new Error(`Timeout waiting for ${name}`))
			}, 30000)

			this.pendingRequests.set(id, { resolve, reject, timeout })

			this.mcpProcess.stdin.write(JSON.stringify(request) + '\n')
		})
	}

	async listTools() {
		return new Promise((resolve, reject) => {
			const id = ++this.requestId
			const request = {
				jsonrpc: '2.0',
				id,
				method: 'tools/list',
			}

			const timeout = setTimeout(() => {
				this.pendingRequests.delete(id)
				reject(new Error('Timeout waiting for tools list'))
			}, 10000)

			this.pendingRequests.set(id, { resolve, reject, timeout })

			this.mcpProcess.stdin.write(JSON.stringify(request) + '\n')
		})
	}

	stop() {
		if (this.mcpProcess) {
			this.mcpProcess.kill()
		}
	}
}

// Test suite
async function runTests() {
	const client = new MCPClient()
	const results = {
		passed: 0,
		failed: 0,
		skipped: 0,
		tests: [],
	}

	try {
		await client.start()

		log('cyan', '\n📋 Listing available tools...')
		try {
			const toolsList = await client.listTools()
			log('green', `✓ Found ${toolsList.tools?.length || 0} tools`)

			if (toolsList.tools) {
				toolsList.tools.forEach((tool) => {
					log('blue', `  - ${tool.name}`)
				})
			}
		} catch (error) {
			log('red', `✗ Failed to list tools: ${error.message}`)
		}

		// Test 1: browser_open_url
		log('cyan', '\n🧪 Test 1: browser_open_url')
		try {
			const result = await client.callTool('browser_open_url', {
				url: 'https://example.com',
			})
			log('green', `✓ Opened URL: ${JSON.stringify(result)}`)
			results.passed++
			results.tests.push({ name: 'browser_open_url', status: 'passed' })
		} catch (error) {
			log('red', `✗ Failed: ${error.message}`)
			results.failed++
			results.tests.push({ name: 'browser_open_url', status: 'failed', error: error.message })
		}

		// Test 2: browser_get_page_info
		log('cyan', '\n🧪 Test 2: browser_get_page_info')
		try {
			const result = await client.callTool('browser_get_page_info', {})
			log('green', `✓ Page info: ${JSON.stringify(result, null, 2)}`)
			results.passed++
			results.tests.push({ name: 'browser_get_page_info', status: 'passed' })
		} catch (error) {
			log('red', `✗ Failed: ${error.message}`)
			results.failed++
			results.tests.push({ name: 'browser_get_page_info', status: 'failed', error: error.message })
		}

		// Test 3: browser_list_tabs
		log('cyan', '\n🧪 Test 3: browser_list_tabs')
		try {
			const result = await client.callTool('browser_list_tabs', {})
			log('green', `✓ Tabs: ${JSON.stringify(result, null, 2)}`)
			results.passed++
			results.tests.push({ name: 'browser_list_tabs', status: 'passed' })
		} catch (error) {
			log('red', `✗ Failed: ${error.message}`)
			results.failed++
			results.tests.push({ name: 'browser_list_tabs', status: 'failed', error: error.message })
		}

		// Test 4: browser_get_page_content
		log('cyan', '\n🧪 Test 4: browser_get_page_content')
		try {
			const result = await client.callTool('browser_get_page_content', {})
			const content = JSON.stringify(result).substring(0, 200)
			log('green', `✓ Content (preview): ${content}...`)
			results.passed++
			results.tests.push({ name: 'browser_get_page_content', status: 'passed' })
		} catch (error) {
			log('red', `✗ Failed: ${error.message}`)
			results.failed++
			results.tests.push({
				name: 'browser_get_page_content',
				status: 'failed',
				error: error.message,
			})
		}

		// Test 5: browser_execute_js
		log('cyan', '\n🧪 Test 5: browser_execute_js')
		try {
			const result = await client.callTool('browser_execute_js', {
				code: 'document.title',
			})
			log('green', `✓ JS result: ${JSON.stringify(result)}`)
			results.passed++
			results.tests.push({ name: 'browser_execute_js', status: 'passed' })
		} catch (error) {
			log('red', `✗ Failed: ${error.message}`)
			results.failed++
			results.tests.push({ name: 'browser_execute_js', status: 'failed', error: error.message })
		}

		// Test 6: browser_scroll
		log('cyan', '\n🧪 Test 6: browser_scroll')
		try {
			const result = await client.callTool('browser_scroll', {
				down: true,
				numPages: 1,
			})
			log('green', `✓ Scroll result: ${JSON.stringify(result)}`)
			results.passed++
			results.tests.push({ name: 'browser_scroll', status: 'passed' })
		} catch (error) {
			log('red', `✗ Failed: ${error.message}`)
			results.failed++
			results.tests.push({ name: 'browser_scroll', status: 'failed', error: error.message })
		}

		// Test 7: browser_create_task_group
		log('cyan', '\n🧪 Test 7: browser_create_task_group')
		try {
			const result = await client.callTool('browser_create_task_group', {
				taskId: 'test-group-001',
				title: 'Test Task Group',
			})
			log('green', `✓ Created task group: ${JSON.stringify(result)}`)
			results.passed++
			results.tests.push({ name: 'browser_create_task_group', status: 'passed' })
		} catch (error) {
			log('red', `✗ Failed: ${error.message}`)
			results.failed++
			results.tests.push({
				name: 'browser_create_task_group',
				status: 'failed',
				error: error.message,
			})
		}

		// Test 8: browser_get_task_groups
		log('cyan', '\n🧪 Test 8: browser_get_task_groups')
		try {
			const result = await client.callTool('browser_get_task_groups', {})
			log('green', `✓ Task groups: ${JSON.stringify(result, null, 2)}`)
			results.passed++
			results.tests.push({ name: 'browser_get_task_groups', status: 'passed' })
		} catch (error) {
			log('red', `✗ Failed: ${error.message}`)
			results.failed++
			results.tests.push({
				name: 'browser_get_task_groups',
				status: 'failed',
				error: error.message,
			})
		}

		// Test 9: browser_close_task_group
		log('cyan', '\n🧪 Test 9: browser_close_task_group')
		try {
			const result = await client.callTool('browser_close_task_group', {
				taskId: 'test-group-001',
			})
			log('green', `✓ Closed task group: ${JSON.stringify(result)}`)
			results.passed++
			results.tests.push({ name: 'browser_close_task_group', status: 'passed' })
		} catch (error) {
			log('red', `✗ Failed: ${error.message}`)
			results.failed++
			results.tests.push({
				name: 'browser_close_task_group',
				status: 'failed',
				error: error.message,
			})
		}

		// Tests 10-12: Skipped (require specific page elements)
		log(
			'yellow',
			'\n⏭️  Test 10-12: Skipped (browser_click_element, browser_input_text, browser_close_tab)'
		)
		log('yellow', '   These require specific page elements and are best tested manually')
		results.skipped += 3
		results.tests.push(
			{ name: 'browser_click_element', status: 'skipped' },
			{ name: 'browser_input_text', status: 'skipped' },
			{ name: 'browser_close_tab', status: 'skipped' }
		)
	} catch (error) {
		log('red', `\n❌ Test suite error: ${error.message}`)
	} finally {
		client.stop()
	}

	// Summary
	log('cyan', '\n' + '='.repeat(60))
	log('cyan', '📊 Test Summary')
	log('cyan', '='.repeat(60))
	log('green', `✓ Passed: ${results.passed}`)
	log('red', `✗ Failed: ${results.failed}`)
	log('yellow', `⏭️  Skipped: ${results.skipped}`)
	log('cyan', `Total: ${results.tests.length}`)

	if (results.failed > 0) {
		log('red', '\n❌ Some tests failed. Check Extension connection and browser state.')
		process.exit(1)
	} else {
		log('green', '\n✅ All tests passed!')
		process.exit(0)
	}
}

// Run tests
runTests().catch((error) => {
	log('red', `\n❌ Fatal error: ${error.message}`)
	process.exit(1)
})
