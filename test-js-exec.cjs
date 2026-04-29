const { WebSocket } = require('ws')

async function test() {
	const ws = new WebSocket('ws://127.0.0.1:18765')

	await new Promise((resolve) => {
		ws.on('open', async () => {
			console.log('✅ Connected\n')

			// Test 1: Get browser state
			console.log('1️⃣  Get active tab info')
			ws.send(
				JSON.stringify({
					id: 'cmd-1',
					action: 'get_browser_state',
					params: {},
				})
			)

			await new Promise((r) => setTimeout(r, 1000))

			// Test 2: Execute JS on active tab
			console.log('\n2️⃣  Execute JS: document.title')
			ws.send(
				JSON.stringify({
					id: 'cmd-2',
					action: 'execute_javascript',
					params: {
						code: 'document.title',
						waitFor: 0,
					},
				})
			)

			await new Promise((r) => setTimeout(r, 2000))

			// Test 3: Execute JS with longer wait
			console.log('\n3️⃣  Execute JS with 1s wait: document.URL')
			ws.send(
				JSON.stringify({
					id: 'cmd-3',
					action: 'execute_javascript',
					params: {
						code: 'window.location.href',
						waitFor: 1000,
						maxRetries: 5,
					},
				})
			)

			setTimeout(() => {
				ws.close()
				resolve()
			}, 5000)
		})

		ws.on('message', (data) => {
			const msg = JSON.parse(data.toString())
			console.log(`   📥 [${msg.id}]`, msg.ok ? '✅' : '❌', JSON.stringify(msg.data || msg.error))
		})
	})
}

test()
