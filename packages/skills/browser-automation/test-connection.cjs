#!/usr/bin/env node
/**
 * Test WebSocket connection to browser automation server
 */
const WebSocket = require('ws')

const BRIDGE_URL = 'ws://127.0.0.1:18766'

console.log('Connecting to', BRIDGE_URL)

const ws = new WebSocket(BRIDGE_URL)

ws.on('open', () => {
	console.log('✅ Connected to WebSocket server')

	// Send test command
	const testCommand = {
		id: 'test-001',
		action: 'get_page_info',
		params: {},
	}

	console.log('Sending test command:', testCommand.action)
	ws.send(JSON.stringify(testCommand))
})

ws.on('message', (data) => {
	const result = JSON.parse(data.toString())
	console.log('✅ Received response:', JSON.stringify(result, null, 2))

	// Close connection
	ws.close()
	process.exit(0)
})

ws.on('error', (error) => {
	console.error('❌ WebSocket error:', error.message)
	process.exit(1)
})

ws.on('close', () => {
	console.log('Connection closed')
})

// Timeout after 10 seconds
setTimeout(() => {
	console.error('❌ Test timeout - no response received')
	ws.close()
	process.exit(1)
}, 10000)
