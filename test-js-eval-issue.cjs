const { WebSocket } = require('ws')

async function test() {
	const ws = new WebSocket('ws://127.0.0.1:18765')

	await new Promise((resolve) => {
		ws.on('open', async () => {
			console.log('✅ Connected\n')

			const tests = [
				{ name: 'String literal', code: '"hello world"' },
				{ name: 'Number', code: '42' },
				{ name: 'Object literal', code: '({ foo: "bar" })' },
				{ name: 'document.title', code: 'document.title' },
				{ name: 'window.location.href', code: 'window.location.href' },
				{ name: 'Return statement', code: '(function() { return document.title })()' },
			]

			for (let i = 0; i < tests.length; i++) {
				const test = tests[i]
				console.log(`${i + 1}️⃣  ${test.name}`)
				console.log(`   Code: ${test.code}`)

				ws.send(
					JSON.stringify({
						id: `cmd-${i + 1}`,
						action: 'execute_javascript',
						params: { code: test.code },
					})
				)

				await new Promise((r) => setTimeout(r, 800))
			}

			setTimeout(() => {
				ws.close()
				resolve()
			}, 6000)
		})

		ws.on('message', (data) => {
			const msg = JSON.parse(data.toString())
			if (msg.id?.startsWith('cmd-')) {
				console.log(`   📥 Result: ${JSON.stringify(msg.data)}`)
				if (!msg.ok) {
					console.log(`   ❌ Error: ${msg.error?.message}`)
				}
				console.log()
			}
		})
	})
}

test()
