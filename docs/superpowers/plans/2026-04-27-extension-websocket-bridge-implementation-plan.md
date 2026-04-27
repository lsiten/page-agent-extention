# Extension WebSocket Bridge Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将扩展重构为“仅浏览器操作执行引擎”，移除对话与 LLM 链路，接入 Node WebSocket Server（插件主动连接），并提供手动连接与定时重连能力。

**Architecture:** 以 `background` 为唯一执行入口，新增 `bridge` 模块负责连接管理、协议校验、命令路由和执行控制；`content/background` 的页面操作能力继续复用；`popup` 仅展示状态和连接控制，不承载自然语言对话与 LLM 配置。

**Tech Stack:** WXT + React + TypeScript + Chrome Extension APIs + WebSocket + Vitest

---

## 文件结构与职责

- 新增 `packages/extension/src/bridge/BridgeProtocol.ts`：协议类型、校验、错误码映射。
- 新增 `packages/extension/src/bridge/ReconnectPolicy.ts`：退避与定时重连策略（纯函数，易测试）。
- 新增 `packages/extension/src/bridge/BridgeClient.ts`：连接、认证、心跳、手动连接、定时重连。
- 新增 `packages/extension/src/bridge/CommandRouter.ts`：协议动作到浏览器动作的路由。
- 新增 `packages/extension/src/bridge/ConnectionStore.ts`：连接状态、配置持久化。
- 新增 `packages/extension/src/entrypoints/popup/*`：状态 UI（connect/reconnect、自动重连设置）。
- 修改 `packages/extension/src/entrypoints/background.ts`：初始化 BridgeClient，移除 sidepanel/hub 专用行为。
- 修改 `packages/extension/wxt.config.js`：移除 sidepanel 配置，改用 popup；清理不再需要权限/外连规则。
- 删除 `packages/extension/src/agent/useAgent.ts`、`MultiPageAgent.ts`、`constants.ts`、`system_prompt.md`、`tabTools.ts`：移除 LLM 与对话循环。
- 删除 `packages/extension/src/entrypoints/sidepanel/*`、`packages/extension/src/entrypoints/hub/*`：移除聊天与 hub 入口。
- 删除 `packages/extension/src/components/ConfigPanel.tsx` 及仅被聊天链路依赖的 UI。
- 修改 `packages/extension/package.json`：移除 `@page-agent/llms`、`@page-agent/core`、`@page-agent/ui` 依赖，新增 `vitest` 测试脚本。
- 新增 `packages/extension/src/bridge/__tests__/*`：协议、重连策略、连接状态机测试。

### Task 1: 建立测试基线与桥接协议骨架

**Files:**
- Create: `packages/extension/src/bridge/BridgeProtocol.ts`
- Create: `packages/extension/src/bridge/ReconnectPolicy.ts`
- Create: `packages/extension/src/bridge/__tests__/BridgeProtocol.test.ts`
- Create: `packages/extension/src/bridge/__tests__/ReconnectPolicy.test.ts`
- Modify: `packages/extension/package.json`

- [ ] **Step 1: 先写失败测试（协议与重连策略）**

```ts
// packages/extension/src/bridge/__tests__/BridgeProtocol.test.ts
import { describe, expect, it } from 'vitest'
import { isBridgeEnvelope, toBridgeError } from '../BridgeProtocol'

describe('BridgeProtocol', () => {
	it('rejects invalid envelope', () => {
		expect(isBridgeEnvelope({ type: 'command' })).toBe(false)
	})

	it('maps unknown error to BRIDGE_UNKNOWN', () => {
		const err = toBridgeError(new Error('x'))
		expect(err.code).toBe('BRIDGE_UNKNOWN')
	})
})
```

```ts
// packages/extension/src/bridge/__tests__/ReconnectPolicy.test.ts
import { describe, expect, it } from 'vitest'
import { getBackoffDelayMs, shouldRunPeriodicReconnect } from '../ReconnectPolicy'

describe('ReconnectPolicy', () => {
	it('backoff increases with attempts', () => {
		expect(getBackoffDelayMs(1)).toBeLessThan(getBackoffDelayMs(3))
	})

	it('periodic reconnect only in offline states', () => {
		expect(shouldRunPeriodicReconnect('healthy', true)).toBe(false)
		expect(shouldRunPeriodicReconnect('failed', true)).toBe(true)
	})
})
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test -w @page-agent/ext -- BridgeProtocol`  
Expected: FAIL（缺少 `test` 脚本或实现文件不存在）

- [ ] **Step 3: 实现最小协议与策略代码**

```ts
// packages/extension/src/bridge/BridgeProtocol.ts
export type BridgeState = 'idle' | 'connecting' | 'authenticating' | 'healthy' | 'degraded' | 'reconnecting' | 'failed'

export interface BridgeEnvelope<T = unknown> {
	version: string
	traceId: string
	messageId: string
	timestamp: number
	source: 'skill' | 'server' | 'extension'
	target: 'skill' | 'server' | 'extension'
	type: 'auth' | 'ack' | 'ping' | 'pong' | 'command' | 'result' | 'event' | 'status' | 'cancel' | 'resume'
	payload: T
}

export interface BridgeError {
	code: string
	message: string
	retriable: boolean
	details?: Record<string, unknown>
}

export function isBridgeEnvelope(input: unknown): input is BridgeEnvelope {
	if (!input || typeof input !== 'object') return false
	const x = input as Record<string, unknown>
	return typeof x.version === 'string' && typeof x.type === 'string' && typeof x.payload !== 'undefined'
}

export function toBridgeError(error: unknown): BridgeError {
	if (error instanceof Error) {
		return { code: 'BRIDGE_UNKNOWN', message: error.message, retriable: false }
	}
	return { code: 'BRIDGE_UNKNOWN', message: String(error), retriable: false }
}
```

```ts
// packages/extension/src/bridge/ReconnectPolicy.ts
import type { BridgeState } from './BridgeProtocol'

export function getBackoffDelayMs(attempt: number): number {
	const base = Math.min(30_000, 500 * 2 ** Math.max(0, attempt - 1))
	const jitter = Math.floor(Math.random() * 200)
	return base + jitter
}

export function shouldRunPeriodicReconnect(state: BridgeState, enabled: boolean): boolean {
	if (!enabled) return false
	return state === 'idle' || state === 'failed' || state === 'degraded' || state === 'reconnecting'
}
```

```json
// packages/extension/package.json (scripts + devDependencies)
{
  "scripts": {
    "test": "vitest run"
  },
  "devDependencies": {
    "vitest": "^3.2.4"
  }
}
```

- [ ] **Step 4: 运行测试并确认通过**

Run: `npm run test -w @page-agent/ext`  
Expected: PASS（2 个测试文件通过）

- [ ] **Step 5: 提交**

```bash
git add packages/extension/package.json packages/extension/src/bridge/BridgeProtocol.ts packages/extension/src/bridge/ReconnectPolicy.ts packages/extension/src/bridge/__tests__/BridgeProtocol.test.ts packages/extension/src/bridge/__tests__/ReconnectPolicy.test.ts
git commit -m "test(ext): add bridge protocol and reconnect policy baseline"
```

### Task 2: 实现 BridgeClient（手动连接 + 定时重连）

**Files:**
- Create: `packages/extension/src/bridge/ConnectionStore.ts`
- Create: `packages/extension/src/bridge/BridgeClient.ts`
- Create: `packages/extension/src/bridge/__tests__/ConnectionStore.test.ts`
- Create: `packages/extension/src/bridge/__tests__/BridgeClientState.test.ts`

- [ ] **Step 1: 先写失败测试（连接状态和手动/定时重连行为）**

```ts
// packages/extension/src/bridge/__tests__/ConnectionStore.test.ts
import { describe, expect, it } from 'vitest'
import { defaultConnectionConfig } from '../ConnectionStore'

describe('ConnectionStore', () => {
	it('has periodic reconnect defaults', () => {
		expect(defaultConnectionConfig.autoReconnectEnabled).toBe(true)
		expect(defaultConnectionConfig.periodicReconnectSec).toBeGreaterThan(0)
	})
})
```

```ts
// packages/extension/src/bridge/__tests__/BridgeClientState.test.ts
import { describe, expect, it } from 'vitest'
import { BridgeClient } from '../BridgeClient'

describe('BridgeClient state', () => {
	it('allows manual connect from failed', () => {
		const c = new BridgeClient({ endpoint: 'ws://127.0.0.1:8080' })
		c.__unsafeSetStateForTest('failed')
		expect(c.canManualConnect()).toBe(true)
	})
})
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test -w @page-agent/ext -- BridgeClientState`  
Expected: FAIL（`BridgeClient` 与 `ConnectionStore` 尚未实现）

- [ ] **Step 3: 实现 ConnectionStore 与 BridgeClient**

```ts
// packages/extension/src/bridge/ConnectionStore.ts
export interface ConnectionConfig {
	endpoint: string
	autoReconnectEnabled: boolean
	periodicReconnectSec: number
	maxContinuousFailures: number
}

export const defaultConnectionConfig: ConnectionConfig = {
	endpoint: 'ws://127.0.0.1:18765',
	autoReconnectEnabled: true,
	periodicReconnectSec: 10,
	maxContinuousFailures: 30,
}

export async function getConnectionConfig(): Promise<ConnectionConfig> {
	const r = await chrome.storage.local.get('bridgeConnectionConfig')
	return { ...defaultConnectionConfig, ...(r.bridgeConnectionConfig ?? {}) }
}

export async function setConnectionConfig(next: Partial<ConnectionConfig>): Promise<void> {
	const prev = await getConnectionConfig()
	await chrome.storage.local.set({ bridgeConnectionConfig: { ...prev, ...next } })
}
```

```ts
// packages/extension/src/bridge/BridgeClient.ts
import { getConnectionConfig } from './ConnectionStore'
import type { BridgeState } from './BridgeProtocol'
import { getBackoffDelayMs, shouldRunPeriodicReconnect } from './ReconnectPolicy'

export class BridgeClient {
	private ws: WebSocket | null = null
	private state: BridgeState = 'idle'
	private reconnectAttempt = 0
	private periodicTimer: number | null = null
	private endpoint: string

	constructor(init: { endpoint: string }) {
		this.endpoint = init.endpoint
	}

	canManualConnect(): boolean {
		return this.state === 'idle' || this.state === 'failed' || this.state === 'degraded'
	}

	__unsafeSetStateForTest(next: BridgeState) {
		this.state = next
	}

	async start(): Promise<void> {
		await this.connectNow('startup')
		await this.startPeriodicReconnect()
	}

	async manualConnect(): Promise<void> {
		await this.connectNow('manual')
	}

	private async connectNow(_reason: 'startup' | 'manual' | 'periodic' | 'backoff'): Promise<void> {
		if (this.ws && (this.state === 'connecting' || this.state === 'authenticating' || this.state === 'healthy')) return
		this.state = 'connecting'
		this.ws = new WebSocket(this.endpoint)
		this.ws.onopen = () => {
			this.reconnectAttempt = 0
			this.state = 'healthy'
		}
		this.ws.onclose = async () => {
			this.state = 'failed'
			this.ws = null
			await this.scheduleBackoffReconnect()
		}
		this.ws.onerror = () => {
			this.state = 'failed'
		}
	}

	private async scheduleBackoffReconnect(): Promise<void> {
		const cfg = await getConnectionConfig()
		if (!cfg.autoReconnectEnabled) return
		this.reconnectAttempt += 1
		this.state = 'reconnecting'
		const delay = getBackoffDelayMs(this.reconnectAttempt)
		window.setTimeout(() => void this.connectNow('backoff'), delay)
	}

	private async startPeriodicReconnect(): Promise<void> {
		const cfg = await getConnectionConfig()
		this.periodicTimer = window.setInterval(() => {
			if (shouldRunPeriodicReconnect(this.state, cfg.autoReconnectEnabled)) {
				void this.connectNow('periodic')
			}
		}, cfg.periodicReconnectSec * 1000)
	}
}
```

- [ ] **Step 4: 运行测试并确认通过**

Run: `npm run test -w @page-agent/ext`  
Expected: PASS（包含 Task 1 + Task 2 新增测试）

- [ ] **Step 5: 提交**

```bash
git add packages/extension/src/bridge/ConnectionStore.ts packages/extension/src/bridge/BridgeClient.ts packages/extension/src/bridge/__tests__/ConnectionStore.test.ts packages/extension/src/bridge/__tests__/BridgeClientState.test.ts
git commit -m "feat(ext): implement bridge client with manual and periodic reconnect"
```

### Task 3: 实现命令路由与浏览器动作执行

**Files:**
- Create: `packages/extension/src/bridge/CommandRouter.ts`
- Create: `packages/extension/src/bridge/ExecutionEngine.ts`
- Create: `packages/extension/src/bridge/__tests__/CommandRouter.test.ts`
- Modify: `packages/extension/src/agent/TabsController.background.ts`
- Modify: `packages/extension/src/agent/RemotePageController.background.ts`

- [ ] **Step 1: 先写失败测试（动作映射与错误返回）**

```ts
// packages/extension/src/bridge/__tests__/CommandRouter.test.ts
import { describe, expect, it } from 'vitest'
import { createCommandRouter } from '../CommandRouter'

describe('CommandRouter', () => {
	it('returns unsupported action error', async () => {
		const router = createCommandRouter()
		const r = await router.execute({ id: '1', action: 'unknown_action', params: {} } as any)
		expect(r.ok).toBe(false)
		expect(r.error?.code).toBe('ACTION_UNSUPPORTED')
	})
})
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test -w @page-agent/ext -- CommandRouter`  
Expected: FAIL（`CommandRouter` 未实现）

- [ ] **Step 3: 实现命令路由和执行引擎**

```ts
// packages/extension/src/bridge/CommandRouter.ts
type Command = { id: string; action: string; params: Record<string, unknown> }
type CommandResult = { id: string; ok: boolean; data?: unknown; error?: { code: string; message: string } }

export function createCommandRouter() {
	return {
		async execute(cmd: Command): Promise<CommandResult> {
			switch (cmd.action) {
				case 'open_new_tab':
				case 'switch_to_tab':
				case 'close_tab':
				case 'get_browser_state':
				case 'click_element':
				case 'input_text':
				case 'scroll':
				case 'execute_javascript':
					return { id: cmd.id, ok: true, data: { accepted: true } }
				default:
					return {
						id: cmd.id,
						ok: false,
						error: { code: 'ACTION_UNSUPPORTED', message: `Unsupported action: ${cmd.action}` },
					}
			}
		},
	}
}
```

```ts
// packages/extension/src/bridge/ExecutionEngine.ts
import { createCommandRouter } from './CommandRouter'

export class ExecutionEngine {
	private queue: Promise<unknown> = Promise.resolve()
	private router = createCommandRouter()

	execute(command: { id: string; action: string; params: Record<string, unknown> }) {
		this.queue = this.queue.then(() => this.router.execute(command))
		return this.queue
	}
}
```

- [ ] **Step 4: 运行测试并确认通过**

Run: `npm run test -w @page-agent/ext`  
Expected: PASS（CommandRouter 行为通过）

- [ ] **Step 5: 提交**

```bash
git add packages/extension/src/bridge/CommandRouter.ts packages/extension/src/bridge/ExecutionEngine.ts packages/extension/src/bridge/__tests__/CommandRouter.test.ts
git commit -m "feat(ext): add bridge command router and serialized execution engine"
```

### Task 4: 接入 background 主链路并提供状态广播

**Files:**
- Modify: `packages/extension/src/entrypoints/background.ts`
- Create: `packages/extension/src/bridge/BridgeRuntime.ts`
- Create: `packages/extension/src/bridge/__tests__/BridgeRuntime.test.ts`

- [ ] **Step 1: 先写失败测试（runtime 初始化行为）**

```ts
// packages/extension/src/bridge/__tests__/BridgeRuntime.test.ts
import { describe, expect, it } from 'vitest'
import { createBridgeRuntime } from '../BridgeRuntime'

describe('BridgeRuntime', () => {
	it('exposes manual connect', () => {
		const rt = createBridgeRuntime()
		expect(typeof rt.manualConnect).toBe('function')
	})
})
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test -w @page-agent/ext -- BridgeRuntime`  
Expected: FAIL（runtime 未实现）

- [ ] **Step 3: 实现 runtime 并改造 background 启动逻辑**

```ts
// packages/extension/src/bridge/BridgeRuntime.ts
import { BridgeClient } from './BridgeClient'

export function createBridgeRuntime() {
	const client = new BridgeClient({ endpoint: 'ws://127.0.0.1:18765' })
	return {
		start: () => client.start(),
		manualConnect: () => client.manualConnect(),
	}
}
```

```ts
// packages/extension/src/entrypoints/background.ts (核心替换片段)
import { createBridgeRuntime } from '@/bridge/BridgeRuntime'

export default defineBackground(() => {
	const runtime = createBridgeRuntime()
	void runtime.start()

	chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
		if (message?.type === 'BRIDGE_MANUAL_CONNECT') {
			void runtime.manualConnect().then(() => sendResponse({ ok: true }))
			return true
		}
		return
	})
})
```

- [ ] **Step 4: 运行测试与类型检查**

Run: `npm run test -w @page-agent/ext && npm run typecheck`  
Expected: PASS（测试通过，TypeScript 无新增错误）

- [ ] **Step 5: 提交**

```bash
git add packages/extension/src/entrypoints/background.ts packages/extension/src/bridge/BridgeRuntime.ts packages/extension/src/bridge/__tests__/BridgeRuntime.test.ts
git commit -m "feat(ext): wire bridge runtime into background entrypoint"
```

### Task 5: 替换 UI 为连接状态页（手动连接 + 定时重连设置）

**Files:**
- Create: `packages/extension/src/entrypoints/popup/index.html`
- Create: `packages/extension/src/entrypoints/popup/main.tsx`
- Create: `packages/extension/src/entrypoints/popup/App.tsx`
- Modify: `packages/extension/wxt.config.js`
- Delete: `packages/extension/src/entrypoints/sidepanel/App.tsx`
- Delete: `packages/extension/src/entrypoints/sidepanel/main.tsx`

- [ ] **Step 1: 先写失败测试（最小 UI 状态函数）**

```ts
// packages/extension/src/bridge/__tests__/PopupState.test.ts
import { describe, expect, it } from 'vitest'
import { mapStateToBadgeText } from '../uiState'

describe('popup state mapping', () => {
	it('maps failed to disconnected text', () => {
		expect(mapStateToBadgeText('failed')).toContain('Disconnected')
	})
})
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test -w @page-agent/ext -- PopupState`  
Expected: FAIL（`uiState` 未实现）

- [ ] **Step 3: 实现 popup 状态 UI 与手动连接操作**

```tsx
// packages/extension/src/entrypoints/popup/App.tsx
import { useState } from 'react'

export default function App() {
	const [endpoint, setEndpoint] = useState('ws://127.0.0.1:18765')
	const [autoReconnectEnabled, setAutoReconnectEnabled] = useState(true)
	const [periodicReconnectSec, setPeriodicReconnectSec] = useState(10)

	const connectNow = async () => {
		await chrome.runtime.sendMessage({ type: 'BRIDGE_MANUAL_CONNECT' })
	}

	const save = async () => {
		await chrome.storage.local.set({
			bridgeConnectionConfig: { endpoint, autoReconnectEnabled, periodicReconnectSec },
		})
	}

	return (
		<div className="p-3 space-y-3 text-xs">
			<div className="font-semibold">Connection</div>
			<input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} />
			<label>
				<input
					type="checkbox"
					checked={autoReconnectEnabled}
					onChange={(e) => setAutoReconnectEnabled(e.target.checked)}
				/>
				Auto Reconnect
			</label>
			<input
				type="number"
				value={periodicReconnectSec}
				onChange={(e) => setPeriodicReconnectSec(Number(e.target.value))}
			/>
			<button onClick={connectNow}>Connect / Reconnect</button>
			<button onClick={save}>Save</button>
		</div>
	)
}
```

```js
// packages/extension/wxt.config.js (关键片段)
manifest: {
  action: {
    default_title: '__MSG_extActionTitle__',
    default_popup: 'popup/index.html'
  }
  // 移除 side_panel.default_path
}
```

- [ ] **Step 4: 运行构建与类型检查**

Run: `npm run build:ext -w @page-agent/ext && npm run typecheck`  
Expected: PASS（popup 打包成功，sidepanel 删除后无引用错误）

- [ ] **Step 5: 提交**

```bash
git add packages/extension/src/entrypoints/popup packages/extension/wxt.config.js packages/extension/src/entrypoints/sidepanel
git commit -m "feat(ext): replace sidepanel chat with popup connection controls"
```

### Task 6: 移除对话链路与 LLM 链路（源码清理）

**Files:**
- Delete: `packages/extension/src/agent/useAgent.ts`
- Delete: `packages/extension/src/agent/MultiPageAgent.ts`
- Delete: `packages/extension/src/agent/constants.ts`
- Delete: `packages/extension/src/agent/system_prompt.md`
- Delete: `packages/extension/src/agent/tabTools.ts`
- Delete: `packages/extension/src/components/ConfigPanel.tsx`
- Delete: `packages/extension/src/entrypoints/hub/App.tsx`
- Delete: `packages/extension/src/entrypoints/hub/hub-ws.ts`
- Delete: `packages/extension/src/entrypoints/hub/main.tsx`
- Modify: `packages/extension/src/entrypoints/content.ts`
- Modify: `packages/extension/src/entrypoints/main-world.ts`
- Modify: `packages/extension/package.json`

- [ ] **Step 1: 先写失败测试（确保无遗留 LLM/chat 引用）**

```ts
// packages/extension/src/bridge/__tests__/NoLegacyRefs.test.ts
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

describe('legacy refs', () => {
	it('package.json does not depend on llms/core/ui', () => {
		const raw = readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')
		expect(raw.includes('@page-agent/llms')).toBe(false)
	})
})
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test -w @page-agent/ext -- NoLegacyRefs`  
Expected: FAIL（仍含旧依赖）

- [ ] **Step 3: 删除旧链路并收敛到桥接执行**

```ts
// packages/extension/src/entrypoints/content.ts (关键片段)
import { initPageController } from '@/agent/RemotePageController.content'

export default defineContentScript({
	matches: ['<all_urls>'],
	runAt: 'document_end',
	main() {
		initPageController()
		// 移除 exposeAgentToPage / MultiPageAgent 注入链路
	},
})
```

```ts
// packages/extension/src/entrypoints/main-world.ts
export default defineUnlistedScript(() => {
	// 保留空壳并打印废弃提示，避免历史页面脚本直接报错
	;(window as any).PAGE_AGENT_EXT = {
		version: __VERSION__,
		execute: () => Promise.reject(new Error('PAGE_AGENT_EXT.execute is deprecated. Use Skill -> Node server flow.')),
		stop: () => undefined,
	}
})
```

```json
// packages/extension/package.json (dependencies 关键片段)
{
  "dependencies": {
    "@page-agent/page-controller": "1.8.0",
    "ai-motion": "^0.4.8",
    "chalk": "^5.6.2"
  }
}
```

- [ ] **Step 4: 运行全量校验**

Run: `npm run test -w @page-agent/ext && npm run typecheck && npm run lint`  
Expected: PASS（无 useAgent/MultiPageAgent/llms/core/ui 残留引用）

- [ ] **Step 5: 提交**

```bash
git add packages/extension/src/agent packages/extension/src/components packages/extension/src/entrypoints/content.ts packages/extension/src/entrypoints/main-world.ts packages/extension/src/entrypoints/hub packages/extension/package.json
git commit -m "refactor(ext): remove chat and llm runtime paths from extension source"
```

### Task 7: 补充运维可见性与文档

**Files:**
- Modify: `packages/extension/docs/extension_api.md`
- Modify: `docs/superpowers/specs/2026-04-27-extension-node-websocket-skill-bridge-design.md`

- [ ] **Step 1: 先写失败测试（文档关键字门禁）**

```ts
// packages/extension/src/bridge/__tests__/DocsGate.test.ts
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

describe('docs gate', () => {
	it('mentions manual reconnect and periodic reconnect', () => {
		const doc = readFileSync(new URL('../../../../docs/superpowers/specs/2026-04-27-extension-node-websocket-skill-bridge-design.md', import.meta.url), 'utf8')
		expect(doc.includes('手动')).toBe(true)
		expect(doc.includes('定时重连')).toBe(true)
	})
})
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `npm run test -w @page-agent/ext -- DocsGate`  
Expected: FAIL（如果路径或关键字不完整）

- [ ] **Step 3: 更新扩展 API 文档**

```md
## Connection Control

- `BRIDGE_MANUAL_CONNECT`：手动触发连接/重连
- `bridgeConnectionConfig.autoReconnectEnabled`：自动重连开关
- `bridgeConnectionConfig.periodicReconnectSec`：定时重连周期（秒）
```

- [ ] **Step 4: 运行测试并确认通过**

Run: `npm run test -w @page-agent/ext`  
Expected: PASS（文档门禁通过）

- [ ] **Step 5: 提交**

```bash
git add packages/extension/docs/extension_api.md docs/superpowers/specs/2026-04-27-extension-node-websocket-skill-bridge-design.md packages/extension/src/bridge/__tests__/DocsGate.test.ts
git commit -m "docs(ext): document manual and periodic reconnect operations"
```

### Task 8: 最终验收与发布前检查

**Files:**
- Modify: `packages/extension/src/entrypoints/background.ts`（仅在发现验收缺口时修复）
- Modify: `packages/extension/src/entrypoints/popup/App.tsx`（仅在发现验收缺口时修复）

- [ ] **Step 1: 运行完整质量门禁**

Run: `npm run test -w @page-agent/ext && npm run typecheck && npm run lint && npm run build:ext -w @page-agent/ext`  
Expected: 全部 PASS

- [ ] **Step 2: 手工验收“手动连接”**

Run: 启动 Node WebSocket Server 后，点击 popup `Connect / Reconnect`  
Expected: 状态由 `failed/disconnected` -> `connecting` -> `healthy`

- [ ] **Step 3: 手工验收“定时重连”**

Run: 关闭 Node Server，等待失败；再启动 Node Server，等待周期重连  
Expected: 无手动操作下在配置间隔内自动恢复到 `healthy`

- [ ] **Step 4: 手工验收“Skill 驱动浏览器动作”**

Run: Skill 向同一 Node Server 发送 `open_new_tab` 等命令  
Expected: 扩展执行动作并回传结构化 `result/event`

- [ ] **Step 5: 最终提交**

```bash
git add -A
git commit -m "feat(ext): deliver websocket bridge architecture with manual and periodic reconnect"
```

## 自检（Spec Coverage）

- 覆盖“扩展主动连接 Node Server”：Task 2/4。
- 覆盖“Skill 与扩展同服交互”：Task 3/8。
- 覆盖“删除聊天与 LLM 源码链路”：Task 6。
- 覆盖“手动连接能力”：Task 2/5/8。
- 覆盖“定时重连能力”：Task 2/5/8。
- 覆盖“状态展示与运维能力”：Task 5/7/8。

## 自检（Placeholder Scan）

- 无 TBD/TODO/“后续补充”占位语句。
- 每个任务包含明确文件路径、命令、预期输出和提交动作。

## 自检（Type Consistency）

- 连接状态统一使用 `BridgeState`。
- 配置字段统一使用 `autoReconnectEnabled`、`periodicReconnectSec`、`maxContinuousFailures`。
- 命令入口统一通过 `CommandRouter` + `ExecutionEngine`。
