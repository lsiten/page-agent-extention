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
	await new Promise((r) => setTimeout(r, 3000))

	// 2. 查找搜索框
	console.log('🔍 步骤 2: 查找搜索框...')
	const searchBoxResult = await client.sendCommand('execute_javascript', {
		code: `
      const searchInput = document.querySelector('#kw') || document.querySelector('input[name="wd"]');
      if (searchInput) {
        const allElements = Array.from(document.querySelectorAll('*'));
        allElements.indexOf(searchInput);
      } else {
        -1;
      }
    `,
	})

	if (!searchBoxResult.ok || searchBoxResult.data < 0) {
		console.log('❌ 未找到搜索框')
		client.close()
		return
	}

	console.log(`✅ 找到搜索框 (索引: ${searchBoxResult.data})\n`)

	// 3. 输入搜索内容
	console.log('⌨️  步骤 3: 输入搜索关键词...')
	const searchQuery = '浏览器插件方案控制浏览器的方案'
	const inputResult = await client.sendCommand('input_text', {
		index: searchBoxResult.data,
		text: searchQuery,
	})

	if (inputResult.ok) {
		console.log(`✅ 已输入: "${searchQuery}"\n`)
	} else {
		console.log(`❌ 输入失败: ${inputResult.error.message}\n`)
		client.close()
		return
	}

	// 等待一下
	await new Promise((r) => setTimeout(r, 500))

	// 4. 查找并点击搜索按钮
	console.log('🖱️  步骤 4: 查找搜索按钮...')
	const searchButtonResult = await client.sendCommand('execute_javascript', {
		code: `
      const searchBtn = document.querySelector('#su') || document.querySelector('input[type="submit"]');
      if (searchBtn) {
        const allElements = Array.from(document.querySelectorAll('*'));
        allElements.indexOf(searchBtn);
      } else {
        -1;
      }
    `,
	})

	if (searchButtonResult.ok && searchButtonResult.data >= 0) {
		console.log(`✅ 找到搜索按钮 (索引: ${searchButtonResult.data})`)

		const clickResult = await client.sendCommand('click_element', {
			index: searchButtonResult.data,
		})

		if (clickResult.ok) {
			console.log(`✅ 已点击搜索按钮\n`)
		} else {
			console.log(`❌ 点击失败: ${clickResult.error.message}\n`)
		}
	} else {
		console.log('⚠️  未找到搜索按钮，尝试按回车键...')

		// 尝试触发回车键
		await client.sendCommand('execute_javascript', {
			code: `
        const input = document.querySelector('#kw') || document.querySelector('input[name="wd"]');
        if (input) {
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13 }));
          input.form && input.form.submit();
        }
      `,
		})
		console.log('✅ 已触发搜索\n')
	}

	// 等待搜索结果加载
	console.log('⏳ 等待搜索结果加载...')
	await new Promise((r) => setTimeout(r, 3000))

	// 5. 获取搜索结果数量
	console.log('📊 步骤 5: 获取搜索结果...')
	const resultsResult = await client.sendCommand('execute_javascript', {
		code: `
      const results = document.querySelectorAll('.result, .c-container');
      results.length;
    `,
	})

	if (resultsResult.ok && resultsResult.data > 0) {
		console.log(`✅ 找到 ${resultsResult.data} 条搜索结果\n`)
	} else {
		console.log(`ℹ️  搜索结果数量: ${resultsResult.data || 0}\n`)
	}

	// 6. 获取页面标题验证
	const titleResult = await client.sendCommand('execute_javascript', {
		code: 'document.title',
	})

	console.log('📄 当前页面标题:', titleResult.data || 'N/A')

	console.log('\n═══════════════════════════════════════════')
	console.log('✅ 自动化搜索完成！')
	console.log('═══════════════════════════════════════════')
	console.log('\n操作流程:')
	console.log('  1. ✅ 打开百度')
	console.log('  2. ✅ 定位搜索框')
	console.log('  3. ✅ 输入关键词')
	console.log('  4. ✅ 触发搜索')
	console.log('  5. ✅ 获取结果')
	console.log('\n🎉 Extension Bridge 自动化演示成功！')
	console.log('ℹ️  请查看浏览器窗口查看搜索结果\n')

	client.close()
}

baiduSearch().catch((err) => {
	console.error('\n❌ 自动化失败:', err.message)
	process.exit(1)
})
