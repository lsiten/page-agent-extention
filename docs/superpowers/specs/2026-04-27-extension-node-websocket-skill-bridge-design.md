# Extension Node WebSocket Skill Bridge Design

## 1. Context

This design defines a production-grade architecture where:

- The browser extension acts as a browser operation engine.
- A local Node server is the single orchestration hub.
- External Skill runtime and the extension both connect to that same Node server.
- User interaction happens in external Agent/Skill runtime, not in extension sidepanel chat.

The scope is explicitly non-MVP and must include reliability, security, observability, and operability.

## 2. Goals

- Provide stable browser automation capability through extension-managed tab/page operations.
- Enable Skill-driven natural language workflows through Node orchestration.
- Use extension-initiated connection to Node server.
- Show extension connection and execution health to users.
- Ensure deterministic behavior with explicit protocol and error model.

## 3. Non-Goals

- No direct natural language chat UI in extension sidepanel.
- No MCP dependency in this architecture.
- No silent best-effort execution without traceability.

## 4. Architecture Overview

### 4.1 Components

1. Node Orchestrator Server
- Hosts WebSocket endpoints.
- Maintains session registry, command routing, and task orchestration.
- Exposes one logical bus for Skill client and extension client.

2. Skill Client
- Converts natural language intent into structured command plans.
- Connects to Node server over WebSocket and submits task/step commands.

3. Extension Bridge Client (background service worker)
- Initiates and maintains WebSocket connection to Node server.
- Authenticates, heartbeats, receives commands, and returns results/events.

4. Extension Execution Engine
- Routes command actions to existing tab/page controllers.
- Enforces queue, timeout, retry, cancellation, and idempotency.

5. Extension Status UI
- Uses action badge + popup status page.
- Displays connection state, active task state, latest failures, and diagnostics shortcuts.

### 4.2 Data Flow

1. Skill sends `task.start` with step plan to Node server.
2. Node server dispatches step-level `command` to target extension session.
3. Extension executes against browser via existing controllers.
4. Extension streams `event` and final `result`.
5. Node server aggregates and replies to Skill.

## 5. Protocol Specification

### 5.1 Transport and Session

- Transport: WebSocket.
- Extension must actively connect to configured Node endpoint.
- Skill and extension both connect to the same server namespace.
- Protocol versioning is mandatory (`version` field in every envelope).

### 5.2 Envelope

All messages use:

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

### 5.3 Auth and Pairing

- First-time pairing:
  - User generates short-lived pairing code in extension popup.
  - Node server validates code and binds extension `clientId`.
- Runtime auth:
  - Token-based auth with rotation support.
  - Every message includes signature metadata for anti-tamper and anti-replay.

### 5.4 Command Contract

Command payload:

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

Result payload:

```json
{
  "id": "cmd_xxx",
  "ok": true,
  "data": {},
  "error": null,
  "metrics": { "queueMs": 10, "execMs": 1200, "retries": 0 }
}
```

### 5.5 Event Contract

- Lifecycle: `task_started`, `step_started`, `step_finished`, `task_finished`, `task_canceled`
- Browser: `tab_created`, `tab_switched`, `tab_closed`, `page_loaded`, `dom_updated`
- System: `connected`, `reconnecting`, `degraded`, `disconnected`, `auth_failed`

### 5.6 Error Model

Error object:

```json
{
  "code": "EXT_PERMISSION_DENIED",
  "message": "Operation not allowed on this page",
  "retriable": false,
  "details": {}
}
```

Error categories:

- Protocol: schema/version/signature failures
- Auth: pairing/token/authorization failures
- Operation: invalid action, invalid params, unsupported target page
- Runtime: timeout, cancellation, transient connection errors

## 6. Extension-Side Design

### 6.1 Module Layout

Add:

- `packages/extension/src/bridge/BridgeClient.ts`
- `packages/extension/src/bridge/BridgeProtocol.ts`
- `packages/extension/src/bridge/CommandRouter.ts`
- `packages/extension/src/bridge/ExecutionEngine.ts`
- `packages/extension/src/bridge/ConnectionStateStore.ts`
- `packages/extension/src/bridge/Diagnostics.ts`

Integrate into:

- `packages/extension/src/entrypoints/background.ts`

Reuse from existing code:

- `TabsController.background.ts`
- `RemotePageController.background.ts`
- Tab/page operation logic already in extension agent modules

### 6.2 Execution Engine Rules

- Default serial execution to avoid DOM contention.
- Optional per-tab partition queue for safe parallelization.
- Strict timeout per command.
- Retry only for retriable errors.
- Cancellation token support.
- Idempotency cache keyed by `idempotencyKey`.

### 6.3 Connection State Machine

`idle -> connecting -> authenticating -> healthy -> degraded -> reconnecting -> failed`

Transition rules:

- Heartbeat miss threshold enters `degraded`.
- Exponential backoff reconnect enters `reconnecting`.
- Auth hard failure enters `failed` and requires user action.

### 6.4 Status Presentation

- Badge colors:
  - Green: healthy
  - Yellow: reconnecting/degraded
  - Red: failed/disconnected
  - Gray: idle/unconfigured
- Popup:
  - endpoint, protocol version, heartbeat age
  - current task/step summary
  - last error code/message
  - actions: reconnect, pause queue, export diagnostics

## 7. Node Server Design

### 7.1 Responsibilities

- Maintain WebSocket hubs for `skill` and `extension`.
- Session routing by extension identity and workspace.
- Validate command schema and policy constraints.
- Persist trace-oriented audit records.
- Expose health and metrics endpoints.

### 7.2 Routing and Isolation

- Logical channels by workspace/user.
- One extension session can process one active task stream by default.
- Reject command if target extension session is unavailable.

### 7.3 Orchestration Semantics

- Skill submits task plan with deterministic step list.
- Server dispatches one step at a time unless policy enables controlled parallelism.
- Server supports `cancel` propagation and final reconciliation.

## 8. Skill Runtime Design

- NL input -> structured command plan.
- Plan must explicitly specify action, params, timeout policy, and fallback.
- Skill consumes extension events for adaptive next-step decisions.
- Skill final output includes trace ID for debugging.

## 9. Security Design

- Localhost-only endpoint allowed for development.
- Production endpoint requires TLS.
- Signed message envelopes and timestamp window checks.
- Replay protection using `messageId` cache.
- Action allowlist and parameter policy enforcement.
- Sensitive data redaction in logs and diagnostics.

## 10. Reliability and Recovery

- Heartbeat interval and miss threshold configurable.
- Reconnect with exponential backoff + jitter.
- Resume handshake after reconnect:
  - extension reports in-flight commands
  - server reconciles via idempotency keys
- If state mismatch is detected, force safe task abort with explicit error.

## 11. Observability

Metrics:

- connection_uptime
- reconnect_count
- command_success_rate
- command_timeout_rate
- command_latency_p50/p95/p99
- auth_failure_rate

Structured logs:

- include `traceId`, `taskId`, `commandId`, `clientId`, `action`, `status`, `errorCode`

Diagnostics bundle export:

- extension version, protocol version, connection timeline, redacted logs, queue snapshots

## 12. Testing Strategy (Full)

### 12.1 Unit Tests

- protocol validation and version negotiation
- signature and replay guard logic
- state machine transitions
- execution engine queue/timeout/retry/cancel

### 12.2 Integration Tests

- skill -> server -> extension command roundtrip
- reconnect and resume reconciliation
- auth rotation and re-auth flows

### 12.3 Contract Tests

- schema compatibility across protocol versions
- backward compatibility checks within support window

### 12.4 E2E Tests

- real browser tab actions on allowed pages
- blocked page behavior
- long-running multi-step task with intermittent disconnections

### 12.5 Security Tests

- invalid signature
- stale timestamp replay
- forbidden action/param attempts
- sensitive log leakage checks

## 13. Deployment and Operations

- rollout phases: internal -> canary -> general
- capability flags for high-risk actions (e.g., `execute_javascript`)
- rollback strategy:
  - server protocol downgrade path
  - extension feature flag kill switch
- runbook:
  - connection failure triage
  - auth failure remediation
  - queue deadlock recovery

## 14. Migration Plan from Current Extension UX

- Keep sidepanel route for configuration/history display only if needed.
- Remove sidepanel task input path from primary flow.
- Move operational status to popup/badge and bridge diagnostics.
- Preserve existing browser operation controllers as execution backend.

## 15. Open Decisions (Resolved)

- Transport: WebSocket selected.
- Connection initiator: extension selected.
- Orchestration hub: single Node server selected.
- Skill integration: connects to same server and controls browser through structured commands.

## 16. Acceptance Criteria

- Extension connects and authenticates reliably with visible status.
- Skill commands execute deterministically with traceable result/error.
- Recovery from transient disconnect without silent state corruption.
- Security checks reject unauthorized or replayed messages.
- Observability is sufficient to diagnose failures without reproducing manually.
