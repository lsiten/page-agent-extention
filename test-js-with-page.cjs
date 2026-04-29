const { WebSocket } = require('ws')

async function test() {
	const ws = new WebSocket('ws://127.0.0.1:18765')

	await new Promise((resolve) => {
		ws.on('open', async () => {
			console.log('✅ Connected\n')

			// Step 1: Open example.com
			console.log('1️⃣  Opening example.com...')
			ws.send(
				JSON.stringify({
					id: 'cmd-open',
					action: 'open_new_tab',
					params: { url: 'https://example.com' },
				})
			)

			await new Promise((r) => setTimeout(r, 3000)) // Wait for page load

			// Step 2: Execute simple JS
			console.log('\n2️⃣  Execute JS: "hello world"')
			ws.send(
				JSON.stringify({
					id: 'cmd-1',
					action: 'execute_javascript',
					params: { code: '"hello world"' },
				})
			)

			await new Promise((r) => setTimeout(r, 1000))

			// Step 3: Execute document.title
			console.log('\n3️⃣  Execute JS: document.title')
			ws.send(
				JSON.stringify({
					id: 'cmd-2',
					action: 'execute_javascript',
					params: { code: 'document.title' },
				})
			)

			await new Promise((r) => setTimeout(r, 1000))

			// Step 4: Execute window.location.href
			console.log('\n4️⃣  Execute JS: window.location.href')
			ws.send(
				JSON.stringify({
					id: 'cmd-3',
					action: 'execute_javascript',
					params: { code: 'window.location.href' },
				})
			)

			await new Promise((r) => setTimeout(r, 1000))

			// Step 5: Execute object
			console.log('\n5️⃣  Execute JS: ({ foo: "bar", num: 42 })')
			ws.send(
				JSON.stringify({
					id: 'cmd-4',
					action: 'execute_javascript',
					params: { code: '({ foo: "bar", num: 42 })' },
				})
			)

			setTimeout(() => {
				ws.close()
				resolve()
			}, 6000)
		})

		ws.on('message', (data) => {
			const msg = JSON.parse(data.toString())
			if (msg.id?.startsWith('cmd-')) {
				if (msg.ok) {
					console.log(`   ✅ Result: ${JSON.stringify(msg.data)}`)
				} else {
					console.log(`   ❌ Error: ${msg.error?.message}`)
				}
			}
		})
	})
}

test()
