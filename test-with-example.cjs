const { WebSocket } = require('ws')

async function test() {
	const ws = new WebSocket('ws://127.0.0.1:18765')

	ws.on('open', async () => {
		console.log('✅ Connected\n')

		// Step 1: Open example.com (fresh page)
		console.log('1️⃣  Opening https://example.com...')
		ws.send(
			JSON.stringify({
				id: 'open',
				action: 'open_new_tab',
				params: { url: 'https://example.com' },
			})
		)

		// Wait for page to load and become active
		await new Promise((r) => setTimeout(r, 5000))

		// Step 2: Test JavaScript execution
		console.log('\n2️⃣  Testing JavaScript: "hello world"')
		ws.send(
			JSON.stringify({
				id: 'js-1',
				action: 'execute_javascript',
				params: { code: '"hello world"', waitFor: 1000 },
			})
		)

		await new Promise((r) => setTimeout(r, 3000))

		console.log('\n3️⃣  Testing JavaScript: document.title')
		ws.send(
			JSON.stringify({
				id: 'js-2',
				action: 'execute_javascript',
				params: { code: 'document.title' },
			})
		)

		await new Promise((r) => setTimeout(r, 3000))

		console.log('\n4️⃣  Testing JavaScript: window.location.href')
		ws.send(
			JSON.stringify({
				id: 'js-3',
				action: 'execute_javascript',
				params: { code: 'window.location.href' },
			})
		)

		setTimeout(() => ws.close(), 5000)
	})

	ws.on('message', (data) => {
		const msg = JSON.parse(data.toString())

		if (msg.id === 'open' && msg.ok) {
			console.log(`   ✅ Tab opened: ${msg.data.tabId}`)
			console.log('   Waiting for page load and content script injection...')
		} else if (msg.id?.startsWith('js-')) {
			if (msg.ok) {
				console.log(`   ✅ Result: ${JSON.stringify(msg.data)}`)
			} else {
				console.log(`   ❌ Error: ${msg.error?.message}`)
			}
		}
	})
}

test()
