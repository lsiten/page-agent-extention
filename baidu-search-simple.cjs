#!/usr/bin/env node
const { WebSocket } = require('ws')

class BridgeClient {
	constructor() {
		this.ws = null
		this.commandId = 0
		this.pendingCommands = new Map()
	}

	async connect() {
		return new Promise((resolve, reject) => {
			this.ws = new WebSocket('ws://127.0.0.1:18765')
			this.ws.on('open', () => resolve())
			this.ws.on('message', (data) => {
				const result = JSON.parse(data)
				const pending = this.pendingCommands.get(result.id)
				if (pending) {
					pending.resolve(result)
					this.pendingCommands.delete(result.id)
				}
			})
			this.ws.on('error', reject)
		})
	}

	async sendCommand(action, params = {}) {
		const id = `cmd-${++this.commandId}`
		return new Promise((resolve, reject) => {
			const timeout = setTimeout(() => {
				this.pendingCommands.delete(id)
				reject(new Error(`Command ${action} timeout`))
			}, 10000)
			this.pendingCommands.set(id, {
				resolve: (result) => {
					clearTimeout(timeout)
					resolve(result)
				},
			})
			this.ws.send(JSON.stringify({ id, action, params }))
		})
	}

	close() {
		if (this.ws) this.ws.close()
	}
}

async function baiduSearchSimple() {
	console.log('🚀 百度搜索自动化演示\n')

	const client = new BridgeClient()
	await client.connect()
	console.log('✅ 已连接到 Extension Bridge\n')

	// 使用 URL 参数直接搜索
	const searchQuery = '浏览器插件方案控制浏览器的方案'
	const encodedQuery = encodeURIComponent(searchQuery)
	const searchUrl = `https://www.baidu.com/s?wd=${encodedQuery}`

	console.log('📄 步骤 1: 打开百度搜索页面')
	console.log(`   关键词: "${searchQuery}"`)
	console.log(`   URL: ${searchUrl}\n`)

	const baiduTab = await client.sendCommand('open_new_tab', { url: searchUrl })

	if (!baiduTab.ok) {
		console.log(`❌ 打开失败: ${baiduTab.error.message}`)
		client.close()
		return
	}

	console.log(`✅ 已打开标签页 ${baiduTab.data.tabId}\n`)

	// 等待页面加载
	console.log('⏳ 等待搜索结果加载...')
	await new Promise((r) => setTimeout(r, 5000))

	// 滚动页面查看更多结果
	console.log('\n📜 步骤 2: 滚动查看搜索结果')

	for (let i = 1; i <= 3; i++) {
		console.log(`   向下滚动 ${i} 页...`)
		const scrollResult = await client.sendCommand('scroll', { down: true, numPages: 1 })
		if (scrollResult.ok) {
			console.log(`   ✅ 滚动到 ${scrollResult.data.to}px`)
		}
		await new Promise((r) => setTimeout(r, 1500))
	}

	console.log('\n⬆️  滚动回顶部...')
	await client.sendCommand('scroll', { down: false, numPages: 3 })

	console.log('\n═══════════════════════════════════════════')
	console.log('✅ 自动化搜索完成！')
	console.log('═══════════════════════════════════════════')
	console.log('\n执行的操作:')
	console.log('  1. ✅ 构建搜索 URL')
	console.log('  2. ✅ 打开百度搜索结果页')
	console.log('  3. ✅ 等待页面加载')
	console.log('  4. ✅ 滚动浏览结果')
	console.log('\n💡 搜索关键词: "浏览器插件方案控制浏览器的方案"')
	console.log('👁️  请在浏览器中查看搜索结果\n')
	console.log('🎉 Extension Bridge 完整功能演示:')
	console.log('   • WebSocket 连接: ✅')
	console.log('   • 打开新标签页: ✅')
	console.log('   • 页面滚动: ✅')
	console.log('   • 多命令协调: ✅\n')

	client.close()
}

baiduSearchSimple().catch((err) => {
	console.error('\n❌ 自动化失败:', err.message)
	process.exit(1)
})
