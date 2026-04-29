#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { WebSocketServer } from 'ws'

// WebSocket Server Configuration
const PORT = 18766
const HOST = '127.0.0.1'

// Global state
const connections = { extension: null }
const pendingCommands = new Map()
let commandId = 0

// Initialize WebSocket Server FIRST (before MCP server)
const wss = new WebSocketServer({ port: PORT, host: HOST })

console.error(`[WebSocket] Server listening on ws://${HOST}:${PORT}`)

wss.on('connection', (ws) => {
	console.error('[WebSocket] Extension connected')
	connections.extension = ws

	ws.on('message', (data) => {
		try {
			const result = JSON.parse(data.toString())
			console.error(`[WebSocket] Received response: ${result.id}`)

			const pending = pendingCommands.get(result.id)
			if (pending) {
				clearTimeout(pending.timeout)
				pending.resolve(result)
				pendingCommands.delete(result.id)
			}
		} catch (error) {
			console.error('[WebSocket] Failed to parse message:', error)
		}
	})

	ws.on('close', () => {
		console.error('[WebSocket] Extension disconnected')
		connections.extension = null
	})

	ws.on('error', (error) => {
		console.error('[WebSocket] Error:', error)
	})
})

// Send command to extension and wait for response
async function sendCommand(action, params, timeoutMs = 30000) {
	if (!connections.extension) {
		throw new Error('Extension not connected. Please ensure the browser extension is running.')
	}

	const id = `cmd-${++commandId}`
	console.error(`[Command] Sending ${action} (${id})`)

	return new Promise((resolve, reject) => {
		const timeout = setTimeout(() => {
			pendingCommands.delete(id)
			reject(new Error(`Command timeout after ${timeoutMs}ms`))
		}, timeoutMs)

		pendingCommands.set(id, { resolve, reject, timeout })
		connections.extension.send(JSON.stringify({ id, action, params }))
	})
}

// Initialize MCP Server
const server = new Server(
	{
		name: 'mcp-browser-automation',
		version: '1.0.0',
	},
	{
		capabilities: {
			tools: {},
		},
	}
)

// Tool definitions (12 tools)
const TOOLS = [
	{
		name: 'browser_open_url',
		description: 'Open a URL in a new browser tab',
		inputSchema: {
			type: 'object',
			properties: {
				url: {
					type: 'string',
					description: 'The URL to open',
				},
				taskId: {
					type: 'string',
					description: 'Optional task group ID to associate with this tab',
				},
			},
			required: ['url'],
		},
	},
	{
		name: 'browser_get_page_content',
		description: 'Get the current page DOM content as simplified HTML',
		inputSchema: {
			type: 'object',
			properties: {
				tabId: {
					type: 'number',
					description: 'Optional tab ID (defaults to current active tab)',
				},
			},
		},
	},
	{
		name: 'browser_get_page_info',
		description: 'Get current page information (URL, title, etc.)',
		inputSchema: {
			type: 'object',
			properties: {
				tabId: {
					type: 'number',
					description: 'Optional tab ID (defaults to current active tab)',
				},
			},
		},
	},
	{
		name: 'browser_execute_js',
		description: 'Execute JavaScript code in the current page context',
		inputSchema: {
			type: 'object',
			properties: {
				code: {
					type: 'string',
					description: 'JavaScript code to execute',
				},
				tabId: {
					type: 'number',
					description: 'Optional tab ID (defaults to current active tab)',
				},
			},
			required: ['code'],
		},
	},
	{
		name: 'browser_click_element',
		description: 'Click an element by its index in the DOM tree',
		inputSchema: {
			type: 'object',
			properties: {
				index: {
					type: 'number',
					description: 'Element index from the simplified DOM tree',
				},
				tabId: {
					type: 'number',
					description: 'Optional tab ID (defaults to current active tab)',
				},
			},
			required: ['index'],
		},
	},
	{
		name: 'browser_input_text',
		description: 'Input text into an element by its index',
		inputSchema: {
			type: 'object',
			properties: {
				index: {
					type: 'number',
					description: 'Element index from the simplified DOM tree',
				},
				text: {
					type: 'string',
					description: 'Text to input',
				},
				tabId: {
					type: 'number',
					description: 'Optional tab ID (defaults to current active tab)',
				},
			},
			required: ['index', 'text'],
		},
	},
	{
		name: 'browser_scroll',
		description: 'Scroll the page',
		inputSchema: {
			type: 'object',
			properties: {
				direction: {
					type: 'string',
					enum: ['up', 'down'],
					description: 'Scroll direction',
				},
				numPages: {
					type: 'number',
					description: 'Number of pages to scroll (default: 1)',
				},
				tabId: {
					type: 'number',
					description: 'Optional tab ID (defaults to current active tab)',
				},
			},
			required: ['direction'],
		},
	},
	{
		name: 'browser_create_task_group',
		description: 'Create a new task group to organize related tabs',
		inputSchema: {
			type: 'object',
			properties: {
				name: {
					type: 'string',
					description: 'Task group name',
				},
				description: {
					type: 'string',
					description: 'Task group description',
				},
			},
			required: ['name'],
		},
	},
	{
		name: 'browser_close_task_group',
		description: 'Close a task group and all its associated tabs',
		inputSchema: {
			type: 'object',
			properties: {
				taskId: {
					type: 'string',
					description: 'Task group ID',
				},
			},
			required: ['taskId'],
		},
	},
	{
		name: 'browser_get_task_groups',
		description: 'Get all task groups and their tabs',
		inputSchema: {
			type: 'object',
			properties: {},
		},
	},
	{
		name: 'browser_list_tabs',
		description: 'List all open browser tabs',
		inputSchema: {
			type: 'object',
			properties: {},
		},
	},
	{
		name: 'browser_close_tab',
		description: 'Close a specific browser tab',
		inputSchema: {
			type: 'object',
			properties: {
				tabId: {
					type: 'number',
					description: 'Tab ID to close',
				},
			},
			required: ['tabId'],
		},
	},
]

// List tools handler
server.setRequestHandler(ListToolsRequestSchema, async () => {
	return { tools: TOOLS }
})

// Call tool handler
server.setRequestHandler(CallToolRequestSchema, async (request) => {
	const { name, arguments: args } = request.params

	try {
		let result

		switch (name) {
			case 'browser_open_url':
				result = await sendCommand('open_new_tab', {
					url: args.url,
					taskId: args.taskId,
				})
				break

			case 'browser_get_page_content':
				result = await sendCommand('get_page_content', {
					tabId: args.tabId,
				})
				break

			case 'browser_get_page_info':
				result = await sendCommand('get_page_info', {
					tabId: args.tabId,
				})
				break

			case 'browser_execute_js':
				result = await sendCommand('execute_js', {
					code: args.code,
					tabId: args.tabId,
				})
				break

			case 'browser_click_element':
				result = await sendCommand('click_element', {
					index: args.index,
					tabId: args.tabId,
				})
				break

			case 'browser_input_text':
				result = await sendCommand('input_text', {
					index: args.index,
					text: args.text,
					tabId: args.tabId,
				})
				break

			case 'browser_scroll':
				result = await sendCommand('scroll', {
					direction: args.direction,
					numPages: args.numPages || 1,
					tabId: args.tabId,
				})
				break

			case 'browser_create_task_group':
				result = await sendCommand('create_task_group', {
					name: args.name,
					description: args.description,
				})
				break

			case 'browser_close_task_group':
				result = await sendCommand('close_task_group', {
					taskId: args.taskId,
				})
				break

			case 'browser_get_task_groups':
				result = await sendCommand('get_task_groups', {})
				break

			case 'browser_list_tabs':
				result = await sendCommand('list_tabs', {})
				break

			case 'browser_close_tab':
				result = await sendCommand('close_tab', {
					tabId: args.tabId,
				})
				break

			default:
				throw new Error(`Unknown tool: ${name}`)
		}

		if (result.ok) {
			return {
				content: [
					{
						type: 'text',
						text: JSON.stringify(result.data, null, 2),
					},
				],
			}
		} else {
			return {
				content: [
					{
						type: 'text',
						text: `Error: ${result.error?.message || 'Unknown error'}`,
					},
				],
				isError: true,
			}
		}
	} catch (error) {
		return {
			content: [
				{
					type: 'text',
					text: `Error: ${error.message}`,
				},
			],
			isError: true,
		}
	}
})

// Start MCP Server (after WebSocket server is ready)
async function main() {
	const transport = new StdioServerTransport()
	await server.connect(transport)
	console.error('[MCP] Browser automation server running on stdio')
}

main().catch((error) => {
	console.error('[MCP] Fatal error:', error)
	process.exit(1)
})
