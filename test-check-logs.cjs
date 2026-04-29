// Test to trigger detailed logging
const { WebSocket } = require('ws')

async function main() {
	const ws = new WebSocket('ws://127.0.0.1:18765')

	await new Promise((resolve) => {
		ws.on('open', () => {
			console.log('Connected. Sending execute_javascript command...')
			console.log('Check Chrome extension console for [executeJavaScript] logs')
			console.log('')

			ws.send(
				JSON.stringify({
					id: 'test-1',
					action: 'execute_javascript',
					params: {
						code: '42',
						waitFor: 0,
						maxRetries: 3,
					},
				})
			)
		})

		ws.on('message', (data) => {
			const msg = JSON.parse(data.toString())
			console.log('Result:', JSON.stringify(msg, null, 2))
			ws.close()
			resolve()
		})

		setTimeout(() => {
			ws.close()
			resolve()
		}, 5000)
	})
}

main()
