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
				reject(new Error(`Timeout`))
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

async function extractResults() {
	console.log('🔍 提取百度搜索结果\n')

	const client = new BridgeClient()
	await client.connect()

	// 获取当前所有标签页，找到百度搜索页面
	const stateResult = await client.sendCommand('get_browser_state')

	if (!stateResult.ok) {
		console.log('❌ 无法获取浏览器状态')
		client.close()
		return
	}

	const baiduTab = stateResult.data.tabs.find((tab) => tab.url && tab.url.includes('baidu.com/s?'))

	if (!baiduTab) {
		console.log('❌ 未找到百度搜索结果页面')
		console.log('💡 请先运行: node baidu-search-simple.cjs')
		client.close()
		return
	}

	console.log(`✅ 找到百度搜索页面: ${baiduTab.title}\n`)

	// 切换到该标签页
	await client.sendCommand('switch_to_tab', { tab_id: baiduTab.id })
	await new Promise((r) => setTimeout(r, 500))

	// 提取搜索结果
	console.log('📊 提取搜索结果...\n')

	const extractResult = await client.sendCommand('execute_javascript', {
		code: `
      (function() {
        const results = [];
        const items = document.querySelectorAll('.result, .c-container, [tpl]');

        items.forEach((item, index) => {
          if (index >= 10) return; // 只取前10个

          // 提取标题
          const titleEl = item.querySelector('h3 a, .t a, .c-title a');
          const title = titleEl ? titleEl.textContent.trim() : '';
          const link = titleEl ? titleEl.href : '';

          // 提取摘要
          const descEl = item.querySelector('.c-abstract, .c-span-last, .content-right_8Zs40');
          const desc = descEl ? descEl.textContent.trim().substring(0, 150) : '';

          if (title && link) {
            results.push({ title, link, desc });
          }
        });

        return JSON.stringify(results);
      })();
    `,
	})

	if (!extractResult.ok || !extractResult.data) {
		console.log('❌ 无法提取搜索结果')
		console.log('ℹ️  返回数据:', extractResult.data)
		client.close()
		return
	}

	let results = []
	try {
		results = JSON.parse(extractResult.data)
	} catch (e) {
		console.log('❌ 解析结果失败')
		client.close()
		return
	}

	if (results.length === 0) {
		console.log('⚠️  未提取到搜索结果，页面可能还在加载')
		client.close()
		return
	}

	console.log(`✅ 成功提取 ${results.length} 条搜索结果\n`)
	console.log('═══════════════════════════════════════════════════════════')
	console.log('📚 浏览器插件控制浏览器方案 - 搜索结果')
	console.log('═══════════════════════════════════════════════════════════\n')

	results.forEach((result, index) => {
		console.log(`${index + 1}. ${result.title}`)
		console.log(`   🔗 ${result.link}`)
		if (result.desc) {
			console.log(`   📝 ${result.desc}`)
		}
		console.log()
	})

	console.log('═══════════════════════════════════════════════════════════\n')

	// 分析并推荐
	console.log('💡 优秀方案推荐:\n')

	const recommendations = []

	results.forEach((result, index) => {
		const titleLower = result.title.toLowerCase()
		const score =
			(titleLower.includes('chrome') || titleLower.includes('插件') ? 2 : 0) +
			(titleLower.includes('webdriver') ||
			titleLower.includes('puppeteer') ||
			titleLower.includes('playwright')
				? 3
				: 0) +
			(titleLower.includes('extension') ? 2 : 0) +
			(titleLower.includes('api') ? 1 : 0) +
			(titleLower.includes('自动化') ? 2 : 0)

		if (score >= 3) {
			recommendations.push({ ...result, index: index + 1, score })
		}
	})

	recommendations.sort((a, b) => b.score - a.score)

	if (recommendations.length > 0) {
		recommendations.slice(0, 5).forEach((rec, idx) => {
			console.log(`⭐ 推荐 ${idx + 1}: 结果 #${rec.index}`)
			console.log(`   ${rec.title}`)
			console.log(`   ${rec.link}\n`)
		})
	} else {
		console.log('所有搜索结果都值得参考，请根据具体需求选择。\n')
	}

	client.close()
}

extractResults().catch((err) => {
	console.error('\n❌ 提取失败:', err.message)
	process.exit(1)
})
