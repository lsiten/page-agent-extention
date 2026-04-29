const { WebSocket } = require('ws')

async function test() {
	const ws = new WebSocket('ws://127.0.0.1:18765')

	ws.on('open', () => {
		console.log('✅ Connected\n')

		console.log('Testing JavaScript execution on active tab...\n')

		// Test 1
		console.log('1️⃣  Execute: "hello"')
		ws.send(
			JSON.stringify({
				id: 'test-1',
				action: 'execute_javascript',
				params: { code: '"hello"' },
			})
		)

		setTimeout(() => {
			// Test 2
			console.log('\n2️⃣  Execute: document.title')
			ws.send(
				JSON.stringify({
					id: 'test-2',
					action: 'execute_javascript',
					params: { code: 'document.title' },
				})
			)
		}, 2000)

		setTimeout(() => {
			ws.close()
		}, 5000)
	})

	ws.on('message', (data) => {
		const msg = JSON.parse(data.toString())
		if (msg.id?.startsWith('test-')) {
			if (msg.ok) {
				console.log(`   ✅ Result:`, JSON.stringify(msg.data))
			} else {
				console.log(`   ❌ Error:`, msg.error?.message)
			}
		}
	})
}

test()
