const { WebSocket } = require('ws')

const PORT = 18765

// Check connections via admin endpoint (if exists) or just try connecting
async function test() {
	console.log('🔍 Testing Bridge Server Connections\n')

	// Try skill connection
	console.log('1️⃣  Testing Skill Connection...')
	const skillClient = new WebSocket(`ws://127.0.0.1:${PORT}`)

	await new Promise((resolve) => {
		skillClient.on('open', () => {
			console.log('   ✅ Skill client connected')

			// Send a command
			skillClient.send(
				JSON.stringify({
					id: 'test-1',
					action: 'get_browser_state',
					params: {},
				})
			)

			skillClient.on('message', (data) => {
				const msg = JSON.parse(data.toString())
				console.log('   📥 Response:', msg)

				skillClient.close()
				resolve()
			})

			setTimeout(() => {
				console.log('   ⏱️  Timeout waiting for response')
				skillClient.close()
				resolve()
			}, 3000)
		})

		skillClient.on('error', (err) => {
			console.log('   ❌ Error:', err.message)
			resolve()
		})
	})
}

test()
