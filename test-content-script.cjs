const { WebSocket } = require('ws')

async function test() {
	const ws = new WebSocket('ws://127.0.0.1:18765')

	ws.on('open', () => {
		console.log('✅ Connected\n')

		console.log('Testing if content script responds to commands...\n')

		// Test 1: Scroll (requires content script)
		console.log('1️⃣  Testing SCROLL command')
		ws.send(
			JSON.stringify({
				id: 'test-scroll',
				action: 'scroll',
				params: { down: true, numPages: 0.1 },
			})
		)

		setTimeout(() => {
			// Test 2: Execute JavaScript
			console.log('\n2️⃣  Testing EXECUTE_JAVASCRIPT command')
			ws.send(
				JSON.stringify({
					id: 'test-js',
					action: 'execute_javascript',
					params: { code: '42' },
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
			console.log(`\n📥 Response for ${msg.id}:`)
			if (msg.ok) {
				console.log('   ✅ Success:', JSON.stringify(msg.data))
			} else {
				console.log('   ❌ Error:', msg.error?.message)
			}
		}
	})
}

test()
