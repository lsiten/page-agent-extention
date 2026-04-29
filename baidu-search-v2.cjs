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

// 辅助函数：等待元素出现
async function waitForElement(client, selector, maxRetries = 5) {
	for (let i = 0; i < maxRetries; i++) {
		const result = await client.sendCommand('execute_javascript', {
			code: `
        const el = document.querySelector('${selector}');
        if (el) {
          const allElements = Array.from(document.querySelectorAll('*'));
          allElements.indexOf(el);
        } else {
          -1;
        }
      `,
		})

		if (result.ok && result.data >= 0) {
			return result.data
		}

		console.log(`   等待元素出现... (尝试 ${i + 1}/${maxRetries})`)
		await new Promise((r) => setTimeout(r, 1000))
	}

	return -1
}

async function baiduSearch() {
	console.log('🚀 百度自动搜索演示\n')

	const client = new BridgeClient()
	await client.connect()
	console.log('✅ 已连接到 Extension Bridge\n')

	// 1. 打开百度
	console.log('📄 步骤 1: 打开百度...')
	const baiduTab = await client.sendCommand('open_new_tab', { url: 'https://www.baidu.com' })
	console.log(`✅ 已打开标签页 ${baiduTab.data.tabId}\n`)

	// 等待页面加载
	console.log('⏳ 等待页面加载...')
	await new Promise((r) => setTimeout(r, 4000))

	// 2. 等待搜索框出现
	console.log('🔍 步骤 2: 等待搜索框加载...')
	const searchBoxIndex = await waitForElement(client, '#kw')

	if (searchBoxIndex < 0) {
		console.log('❌ 未找到搜索框，页面可能未完全加载')
		client.close()
		return
	}

	console.log(`✅ 找到搜索框 (索引: ${searchBoxIndex})\n`)

	// 3. 输入搜索内容
	console.log('⌨️  步骤 3: 输入搜索关键词...')
	const searchQuery = '浏览器插件方案控制浏览器的方案'
	const inputResult = await client.sendCommand('input_text', {
		index: searchBoxIndex,
		text: searchQuery,
	})

	if (inputResult.ok) {
		console.log(`✅ 已输入: "${searchQuery}"\n`)
	} else {
		console.log(`❌ 输入失败: ${inputResult.error.message}\n`)
		client.close()
		return
	}

	await new Promise((r) => setTimeout(r, 500))

	// 4. 点击搜索按钮
	console.log('🖱️  步骤 4: 点击搜索按钮...')
	const searchButtonIndex = await waitForElement(client, '#su', 2)

	if (searchButtonIndex >= 0) {
		const clickResult = await client.sendCommand('click_element', {
			index: searchButtonIndex,
		})

		if (clickResult.ok) {
			console.log(`✅ 已点击搜索按钮\n`)
		} else {
			console.log(`❌ 点击失败: ${clickResult.error.message}\n`)
		}
	} else {
		console.log('⚠️  未找到搜索按钮，直接提交表单...')
		await client.sendCommand('execute_javascript', {
			code: `document.querySelector('#kw').form.submit();`,
		})
		console.log('✅ 已提交搜索\n')
	}

	// 等待搜索结果
	console.log('⏳ 等待搜索结果...')
	await new Promise((r) => setTimeout(r, 3000))

	// 5. 统计结果
	console.log('📊 步骤 5: 获取搜索结果...')
	const statsResult = await client.sendCommand('execute_javascript', {
		code: `
      const results = document.querySelectorAll('.result, .c-container, [tpl]');
      const title = document.title;
      JSON.stringify({ count: results.length, title: title });
    `,
	})

	if (statsResult.ok && statsResult.data) {
		try {
			const stats = JSON.parse(statsResult.data)
			console.log(`✅ 找到约 ${stats.count} 条搜索结果`)
			console.log(`📄 页面标题: ${stats.title}\n`)
		} catch (e) {
			console.log(`ℹ️  结果: ${statsResult.data}\n`)
		}
	}

	console.log('═══════════════════════════════════════════')
	console.log('✅ 自动化搜索完成！')
	console.log('═══════════════════════════════════════════')
	console.log('\n执行的操作:')
	console.log('  1. ✅ 打开百度首页')
	console.log('  2. ✅ 等待页面加载')
	console.log('  3. ✅ 定位搜索框元素')
	console.log('  4. ✅ 输入搜索关键词')
	console.log('  5. ✅ 点击搜索按钮')
	console.log('  6. ✅ 等待并获取结果')
	console.log('\n🎉 完整的浏览器自动化流程演示成功！')
	console.log('💡 搜索关键词: "浏览器插件方案控制浏览器的方案"')
	console.log('👁️  请在浏览器中查看搜索结果页面\n')

	client.close()
}

baiduSearch().catch((err) => {
	console.error('\n❌ 自动化失败:', err.message)
	console.error(err.stack)
	process.exit(1)
})
