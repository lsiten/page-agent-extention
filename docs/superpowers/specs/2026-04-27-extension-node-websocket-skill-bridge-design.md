# 扩展 Node WebSocket Skill 桥接设计

## 1. 背景

本设计定义一套生产级架构，满足以下约束：

- 浏览器扩展作为“浏览器操作执行引擎”。
- 本地 Node 服务作为唯一编排中枢。
- 外部 Skill 运行时与扩展都连接到同一个 Node 服务。
- 用户交互发生在外部 Agent/Skill 侧，而非扩展侧边栏对话。

本方案为完整方案（非 MVP），必须覆盖可靠性、安全性、可观测性与可运维性。

## 2. 目标

- 通过扩展内 Tab/页面控制能力，提供稳定的浏览器自动化执行能力。
- 通过 Node 编排支持 Skill 驱动的自然语言工作流。
- 采用扩展主动发起到 Node 服务的连接方式。
- 在扩展中可视化展示连接状态与执行健康度。
- 通过明确协议与错误模型保证行为可预测、可追踪。

## 3. 非目标

- 不提供扩展侧边栏自然语言聊天入口。
- 不依赖 MCP。
- 不允许无追踪的“尽力而为”静默执行。
- 不保留扩展侧 LLM 运行时、LLM 配置 UI、扩展内 Prompt 执行链路。

## 4. 总体架构

### 4.1 组件

1. Node 编排服务（Node Orchestrator Server）
- 承载 WebSocket 端点。
- 维护会话注册、命令路由、任务编排。
- 为 Skill 客户端与扩展客户端提供统一逻辑总线。

2. Skill 客户端（Skill Client）
- 将自然语言意图转换为结构化命令计划。
- 通过 WebSocket 连接 Node 服务并提交任务/步骤指令。

3. 扩展桥接客户端（Extension Bridge Client，运行于 background service worker）
- 主动建立并维持到 Node 服务的 WebSocket 连接。
- 负责认证、心跳、接收命令、返回结果/事件。

4. 扩展执行引擎（Extension Execution Engine）
- 将命令动作路由到现有 tab/page 控制器。
- 强制执行队列、超时、重试、取消、幂等等策略。

5. 扩展状态 UI（Extension Status UI）
- 使用 action badge + popup 状态页。
- 展示连接状态、任务状态、最近错误、诊断入口。

### 4.2 数据流

1. Skill 向 Node 服务发送 `task.start`（含步骤计划）。
2. Node 服务将步骤级 `command` 下发到目标扩展会话。
3. 扩展通过现有控制器执行浏览器动作。
4. 扩展回传 `event` 流与最终 `result`。
5. Node 服务聚合后返回 Skill。

## 5. 协议规范

### 5.1 传输与会话

- 传输层：WebSocket。
- 扩展必须主动连接到配置的 Node 端点。
- Skill 与扩展连接同一服务命名空间。
- 所有消息必须带协议版本（`version`）。

### 5.2 消息包络（Envelope）

所有消息统一结构：

```json
{
  "version": "1.0.0",
  "traceId": "string",
  "messageId": "string",
  "timestamp": 0,
  "source": "skill|server|extension",
  "target": "server|skill|extension",
  "type": "auth|ack|ping|pong|command|result|event|status|cancel|resume",
  "payload": {}
}
```

### 5.3 认证与配对

- 首次配对：
  - 用户在扩展 popup 中生成短时有效配对码。
  - Node 服务校验配对码并绑定扩展 `clientId`。
- 运行时认证：
  - 使用可轮换 token。
  - 每条消息附带签名元信息，用于防篡改与防重放。

### 5.4 命令契约

命令载荷：

```json
{
  "id": "cmd_xxx",
  "action": "open_new_tab",
  "params": {},
  "policy": {
    "timeoutMs": 30000,
    "retry": { "maxAttempts": 2, "backoffMs": 300 },
    "idempotencyKey": "idem_xxx",
    "priority": "normal",
    "requiresForeground": false
  }
}
```

结果载荷：

```json
{
  "id": "cmd_xxx",
  "ok": true,
  "data": {},
  "error": null,
  "metrics": { "queueMs": 10, "execMs": 1200, "retries": 0 }
}
```

### 5.5 事件契约

- 生命周期：`task_started`、`step_started`、`step_finished`、`task_finished`、`task_canceled`
- 浏览器：`tab_created`、`tab_switched`、`tab_closed`、`page_loaded`、`dom_updated`
- 系统：`connected`、`reconnecting`、`degraded`、`disconnected`、`auth_failed`

### 5.6 错误模型

错误对象：

```json
{
  "code": "EXT_PERMISSION_DENIED",
  "message": "Operation not allowed on this page",
  "retriable": false,
  "details": {}
}
```

错误分类：

- 协议错误：schema/version/signature 校验失败
- 认证错误：配对/token/鉴权失败
- 操作错误：action 非法、参数非法、页面不支持
- 运行时错误：超时、取消、瞬时连接故障

## 6. 扩展侧设计

### 6.1 模块布局

新增：

- `packages/extension/src/bridge/BridgeClient.ts`
- `packages/extension/src/bridge/BridgeProtocol.ts`
- `packages/extension/src/bridge/CommandRouter.ts`
- `packages/extension/src/bridge/ExecutionEngine.ts`
- `packages/extension/src/bridge/ConnectionStateStore.ts`
- `packages/extension/src/bridge/Diagnostics.ts`

集成到：

- `packages/extension/src/entrypoints/background.ts`

复用现有：

- `TabsController.background.ts`
- `RemotePageController.background.ts`
- 扩展现有 tab/page 操作核心能力

### 6.2 执行引擎规则

- 默认串行执行，避免 DOM 竞争。
- 可选按 tab 分区队列实现安全并行。
- 每条命令强制超时。
- 仅对可重试错误执行重试。
- 支持取消令牌。
- 基于 `idempotencyKey` 实现幂等缓存。

### 6.3 连接状态机

`idle -> connecting -> authenticating -> healthy -> degraded -> reconnecting -> failed`

迁移规则：

- 心跳连续丢失进入 `degraded`。
- 指数退避重连进入 `reconnecting`。
- 认证硬失败进入 `failed`，需用户介入。
- 用户手动点击 `Connect/Reconnect` 时，允许从 `idle/degraded/failed` 直接进入 `connecting`。
- 当状态为 `failed` 且启用“定时重连”时，按固定周期触发重连（不依赖用户操作）。

### 6.4 状态展示

- Badge 颜色：
  - 绿色：healthy
  - 黄色：reconnecting/degraded
  - 红色：failed/disconnected
  - 灰色：idle/unconfigured
- Popup 信息：
  - endpoint、协议版本、心跳延迟
  - 当前任务/步骤摘要
  - 最近错误码/错误信息
  - 操作按钮：connect、reconnect、pause queue、export diagnostics
  - 自动重连配置：开关、重连间隔（秒）、最大连续失败阈值

## 7. Node 服务设计

### 7.1 职责

- 维护 `skill` 与 `extension` 双端 WebSocket hub。
- 按扩展身份与工作空间做会话路由。
- 校验命令 schema 与策略约束。
- 持久化 trace 维度审计记录。
- 暴露健康检查与指标端点。

### 7.2 路由与隔离

- 按 workspace/user 划分逻辑通道。
- 默认一个扩展会话同一时刻处理一个活动任务流。
- 目标扩展会话不可用时拒绝命令并返回明确错误。

### 7.3 编排语义

- Skill 提交确定性步骤计划。
- 默认逐步下发，策略允许时才受控并行。
- 支持 `cancel` 传播与最终结果归并。

## 8. Skill 运行时设计

- 自然语言输入 -> 结构化命令计划。
- 计划必须显式包含动作、参数、超时策略、失败兜底。
- Skill 消费扩展事件流进行自适应下一步决策。
- Skill 最终输出必须包含 traceId，便于排查。

## 9. 安全设计

- 开发环境仅允许 localhost 端点。
- 生产环境强制 TLS。
- 消息包签名 + 时间窗校验。
- 基于 `messageId` 缓存防重放。
- 动作白名单与参数策略强校验。
- 日志与诊断信息必须脱敏。

## 10. 可靠性与恢复

- 心跳周期与丢失阈值可配置。
- 指数退避 + 抖动重连。
- 定时重连机制可配置（如每 N 秒触发一次连接尝试），用于长时间离线后的自动恢复。
- 手动重连优先级高于定时重连与退避重连，手动触发后立即发起连接尝试。
- 断线恢复握手（resume）：
  - 扩展上报 in-flight 命令
  - 服务端基于幂等键对账
- 若检测到状态不一致，强制安全中止任务并返回明确错误。

## 11. 可观测性

指标：

- connection_uptime
- reconnect_count
- command_success_rate
- command_timeout_rate
- command_latency_p50/p95/p99
- auth_failure_rate

结构化日志：

- 必须包含 `traceId`、`taskId`、`commandId`、`clientId`、`action`、`status`、`errorCode`

诊断包导出：

- 扩展版本、协议版本、连接时间线、脱敏日志、队列快照

## 12. 测试策略（完整）

### 12.1 单元测试

- 协议校验与版本协商
- 签名与防重放逻辑
- 状态机迁移
- 执行引擎队列/超时/重试/取消

### 12.2 集成测试

- skill -> server -> extension 命令全链路
- 重连与 resume 对账
- token 轮换与重新认证

### 12.3 契约测试

- 协议版本间 schema 兼容性
- 兼容窗口内向后兼容校验

### 12.4 E2E 测试

- 真实浏览器可操作页面动作验证
- 禁止页面行为验证
- 长任务 + 间歇断连场景验证

### 12.5 安全测试

- 非法签名
- 过期时间戳重放
- 越权动作/参数尝试
- 敏感日志泄露扫描

## 13. 部署与运维

- 发布阶段：internal -> canary -> general
- 高风险动作（如 `execute_javascript`）采用能力开关
- 回滚策略：
  - 服务端协议降级路径
  - 扩展特性开关熔断
- 运维 runbook：
  - 连接故障排查
  - 认证失败修复
  - 队列死锁恢复

## 14. 从现有扩展 UX 的迁移计划

- 完整移除扩展内聊天/任务输入链路。
- 完整移除扩展内 LLM 运行时与配置链路。
- 将运行状态与诊断能力迁移到 popup/badge。
- 保留并复用现有浏览器操作控制器作为执行后端。

## 15. 源码清理范围（扩展）

### 15.1 必删项

- 侧边栏聊天执行入口与任务提交路径。
- 在扩展内实例化 LLM Agent 循环的 hooks/services。
- 扩展侧 LLM 配置持久化与迁移逻辑。
- 仅用于 LLM 设置或 Prompt 交互的 UI 面板。
- 仅用于扩展内自主聊天循环的 Prompt 模板。

### 15.2 必留项

- 浏览器动作所需的 background tab/page 操作后端。
- DOM 操作所需的 content/background bridge。
- 对操作审计仍有价值的 history/log 能力。
- 与连接、诊断、安全策略相关的设置项。

### 15.3 清理约束

- 不得破坏 bridge command router 依赖的 tab/page 操作契约。
- 对非 LLM/chat 相关的存储键保留向后兼容迁移。
- 对移除的 chat/LLM 设置输出明确废弃提示。

## 16. 关键决策（已确认）

- 传输层：WebSocket。
- 连接发起方：扩展。
- 编排中枢：单 Node Server。
- Skill 集成方式：Skill 连接同一 Server，以结构化命令控制浏览器。
- 扩展 UX：从源码中移除聊天与 LLM 运行链路。

## 17. 验收标准

- 扩展可稳定连接并认证，且状态可见。
- 连接失败后，用户可通过 UI 手动发起连接/重连并即时生效。
- 当开启定时重连后，扩展在离线状态下可按配置间隔持续尝试重连。
- Skill 命令执行可追踪、结果可复现、错误可定位。
- 瞬时断连可恢复，且不出现静默状态污染。
- 未授权与重放消息可被拒绝并记录。
- 可观测信息足以在不复现场景下完成问题诊断。
- 扩展源码中不再存在有效的聊天输入流程与 LLM 执行/配置流程。
