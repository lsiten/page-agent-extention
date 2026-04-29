const { WebSocket } = require('ws')

async function test() {
	const ws = new WebSocket('ws://127.0.0.1:18765')

	await new Promise((resolve) => {
		ws.on('open', async () => {
			console.log('✅ Connected\n')

			// Get browser state to see active tab
			console.log('1️⃣  Getting active tab info...')
			ws.send(
				JSON.stringify({
					id: 'cmd-state',
					action: 'get_browser_state',
					params: {},
				})
			)

			await new Promise((r) => setTimeout(r, 1000))

			// Execute JS on current active tab
			console.log('\n2️⃣  Execute JS on active tab: document.title')
			ws.send(
				JSON.stringify({
					id: 'cmd-1',
					action: 'execute_javascript',
					params: { code: 'document.title', waitFor: 500 },
				})
			)

			await new Promise((r) => setTimeout(r, 2000))

			console.log('\n3️⃣  Execute JS: window.location.href')
			ws.send(
				JSON.stringify({
					id: 'cmd-2',
					action: 'execute_javascript',
					params: { code: 'window.location.href' },
				})
			)

			setTimeout(() => {
				ws.close()
				resolve()
			}, 5000)
		})

		ws.on('message', (data) => {
			const msg = JSON.parse(data.toString())

			if (msg.id === 'cmd-state' && msg.ok) {
				const activeTab = msg.data.activeTab
				console.log(`   Active tab: [${activeTab.id}] ${activeTab.title}`)
				console.log(`   URL: ${activeTab.url}`)
			} else if (msg.id?.startsWith('cmd-')) {
				if (msg.ok) {
					console.log(`   ✅ [${msg.id}] Result: ${JSON.stringify(msg.data)}`)
				} else {
					console.log(`   ❌ [${msg.id}] Error: ${msg.error?.message}`)
				}
			}
		})
	})
}

test()
