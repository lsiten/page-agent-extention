const { WebSocket } = require('ws')

async function test() {
	const ws = new WebSocket('ws://127.0.0.1:18765')

	await new Promise((resolve) => {
		ws.on('open', async () => {
			console.log('✅ Connected\n')

			// Step 1: List tabs to find a suitable one
			console.log('1️⃣  Listing tabs...')
			ws.send(
				JSON.stringify({
					id: 'cmd-list',
					action: 'list_tabs',
					params: {},
				})
			)

			await new Promise((r) => setTimeout(r, 1000))

			// Will be set by message handler
			let targetTabId = null

			ws.on('message', async (data) => {
				const msg = JSON.parse(data.toString())

				if (msg.id === 'cmd-list' && msg.ok) {
					// Find a non-chrome:// tab
					const tabs = msg.data
					const regularTab = tabs.find(
						(t) =>
							t.url && !t.url.startsWith('chrome://') && !t.url.startsWith('chrome-extension://')
					)

					if (regularTab) {
						targetTabId = regularTab.id
						console.log(`   Found tab: [${regularTab.id}] ${regularTab.title}`)
						console.log(`   URL: ${regularTab.url}\n`)

						// Step 2: Switch to that tab
						console.log('2️⃣  Switching to tab...')
						ws.send(
							JSON.stringify({
								id: 'cmd-switch',
								action: 'switch_to_tab',
								params: { tab_id: targetTabId },
							})
						)
					} else {
						console.log('   No suitable tab found, opening example.com...\n')
						ws.send(
							JSON.stringify({
								id: 'cmd-open',
								action: 'open_new_tab',
								params: { url: 'https://example.com' },
							})
						)
					}
				} else if ((msg.id === 'cmd-switch' || msg.id === 'cmd-open') && msg.ok) {
					console.log('   ✅ Tab ready\n')

					// Wait a bit for tab to be active
					await new Promise((r) => setTimeout(r, 2000))

					// Step 3: Execute simple string
					console.log('3️⃣  Execute JS: "hello world"')
					ws.send(
						JSON.stringify({
							id: 'cmd-1',
							action: 'execute_javascript',
							params: { code: '"hello world"' },
						})
					)

					await new Promise((r) => setTimeout(r, 1500))

					// Step 4: Execute number
					console.log('\n4️⃣  Execute JS: 42')
					ws.send(
						JSON.stringify({
							id: 'cmd-2',
							action: 'execute_javascript',
							params: { code: '42' },
						})
					)

					await new Promise((r) => setTimeout(r, 1500))

					// Step 5: Execute document.title
					console.log('\n5️⃣  Execute JS: document.title')
					ws.send(
						JSON.stringify({
							id: 'cmd-3',
							action: 'execute_javascript',
							params: { code: 'document.title' },
						})
					)

					setTimeout(() => {
						ws.close()
						resolve()
					}, 3000)
				} else if (msg.id?.startsWith('cmd-') && msg.id !== 'cmd-list') {
					if (msg.ok) {
						console.log(`   ✅ Result: ${JSON.stringify(msg.data)}`)
					} else {
						console.log(`   ❌ Error: ${msg.error?.message}`)
					}
				}
			})
		})
	})
}

test()
