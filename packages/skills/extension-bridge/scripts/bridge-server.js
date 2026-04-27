#!/usr/bin/env node
/**
 * Direct WebSocket Bridge Server for Extension Bridge Skill
 * Listens on port 18765, relays commands between Claude Skill and Page Agent Extension
 *
 * Protocol: follows BridgeEnvelope schema defined in extension
 */
import { WebSocketServer } from 'ws'

const PORT = 18765
const HOST = '127.0.0.1'

const wss = new WebSocketServer({ port: PORT, host: HOST })

console.log(`[bridge-server] WebSocket server starting on ws://${HOST}:${PORT}`)

/** @type {import('ws').WebSocket | null} */
let activeConnection = null

wss.on('connection', (ws) => {
	console.log('[bridge-server] Extension connected')

	if (activeConnection) {
		console.log('[bridge-server] Closing previous connection')
		activeConnection.close(4000, 'New connection established')
	}
	activeConnection = ws

	ws.on('message', (data) => {
		// Broadcast to all connected clients (usually just one - the skill)
		wss.clients.forEach((client) => {
			if (client !== ws && client.readyState === client.OPEN) {
				client.send(data)
			}
		})
	})

	ws.on('close', () => {
		console.log('[bridge-server] Extension disconnected')
		if (activeConnection === ws) {
			activeConnection = null
		}
	})

	ws.on('error', (err) => {
		console.error('[bridge-server] Connection error:', err)
	})
})

wss.on('error', (err) => {
	console.error('[bridge-server] Server error:', err)
	if (err.code === 'EADDRINUSE') {
		console.error(
			`[bridge-server] Port ${PORT} is already in use. Stop the existing process and try again.`
		)
		process.exit(1)
	}
})

wss.on('listening', () => {
	console.log(`[bridge-server] Ready! Waiting for extension to connect...`)
	console.log(`[bridge-server] Endpoint: ws://${HOST}:${PORT}`)
})

// Handle shutdown
process.on('SIGINT', () => {
	console.log('\n[bridge-server] Shutting down...')
	wss.close(() => {
		process.exit(0)
	})
})
