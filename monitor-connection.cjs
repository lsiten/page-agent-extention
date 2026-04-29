const { WebSocket } = require('ws')

let reconnectCount = 0

function connect() {
	console.log(
		`\n[${new Date().toLocaleTimeString()}] Attempting connection #${++reconnectCount}...`
	)

	const ws = new WebSocket('ws://127.0.0.1:18765')

	ws.on('open', () => {
		console.log('✅ Connected to bridge')

		// Test get_browser_state
		ws.send(
			JSON.stringify({
				id: 'test-1',
				action: 'get_browser_state',
				params: {},
			})
		)
	})

	ws.on('message', (data) => {
		const msg = JSON.parse(data.toString())
		if (msg.id === 'test-1') {
			if (msg.ok) {
				console.log('✅ Extension is connected and responding')
				console.log(`   Active tab: ${msg.data.activeTab?.title}`)
				ws.close()
				process.exit(0)
			} else {
				console.log('❌ Extension not connected:', msg.error?.message)
				ws.close()
				setTimeout(connect, 2000)
			}
		}
	})

	ws.on('error', (err) => {
		console.log('❌ Connection error:', err.message)
	})

	ws.on('close', () => {
		console.log('Connection closed')
	})

	setTimeout(() => {
		if (ws.readyState === WebSocket.OPEN) {
			console.log('⏱️  Timeout waiting for response')
			ws.close()
		}
		setTimeout(connect, 2000)
	}, 3000)
}

connect()
