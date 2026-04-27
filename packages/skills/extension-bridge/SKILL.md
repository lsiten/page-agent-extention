---
name: using-extension-bridge
description: Use when needing to control browser via Page Agent extension WebSocket bridge for automation, navigation, or page manipulation
---

# Using Extension Bridge

## Overview

The Extension Bridge skill enables browser automation through the Page Agent Chrome extension via WebSocket connection to a Node.js server. The extension runs in the browser and executes commands sent over the bridge.

**Core principle:** Send structured commands over WebSocket → Extension executes → Get back structured results.

**Auto-start behavior:** Skill auto-detects, auto-starts server, and auto-connects extension. No manual setup needed.

**Detection Rules (CRITICAL):**
- **Extension installation**: ALWAYS ask the user to confirm at `chrome://extensions/` - do NOT guess from file system
- **Server running status**: ALWAYS check via port connectivity (`nc -z`) - do NOT check file existence
- **Connection health**: Poll extension state until `healthy` or timeout

## Skill Entry Flow (MANDATORY)

**Before ANY command is sent, ALWAYS run this full flow:**

```
┌───────────────────────────────────────────┐
│ Start                                   │
└───────────────────────────────────────────┘
            │
            ▼
┌───────────────────────────────────────────┐
│ 1. Check if extension is installed        │
│ Always ASK user to confirm via chrome://extensions/  │
│ If NOT installed:                        │
│  - Give user path to compiled zip:        │
│    `packages/skills/extension-bridge/assets/` │
│    `page-agent-ext-<version>-chrome.zip`  │
│  - Instruct how to install:              │
│    1. Open chrome://extensions/          │
│    2. Enable Developer mode              │
│    3. Click "Load unpacked"             │
│    4. After unzipping, select the output  │
│       `chrome-mv3/` directory            │
└───────────────────────────────────────────┘
            │
            ▼
┌───────────────────────────────────────────┐
│ 2. Check server on port 18765            │
│ nc -z 127.0.0.1 18765                     │
└───────────────────────────────────────────┘
            │
       ┌────┴────┐
       │         │
  Not Running  Running
       │         │
       ▼         │
┌─────────────┐  │
│ Start server│  │
│ npm run     │  │
│ bridge:server │
└─────────────┘  │
       │         │
       ▼         │
┌─────────────────────────────────────────┐
│ Wait 2-3s for init             │
└─────────────────────────────────┘
            │
            ▼
┌─────────────────────────────────┐
│ Trigger extension connect       │
│ BRIDGE_MANUAL_CONNECT           │
└─────────────────────────────────┘
            │
            ▼
┌─────────────────────────────────┐
│ Poll for healthy state (max 5s) │
└─────────────────────────────────┘
            │
            ▼
┌─────────────────────────────────┐
│ Ready to send commands!        │
└─────────────────────────────────┘
```

**Retry logic:**
- Extension installation: Must instruct user to install before continuing (cannot proceed without extension)
- Server startup: 1 attempt (auto-start)
- Connection: 3 retries with 2s delay
- If all fail: Show error with troubleshooting steps

## Quick Reference - Available Commands

| Command | Action | Parameters |
|---------|--------|------------|
| `open_new_tab` | Open new tab with URL | `url: string` |
| `switch_to_tab` | Switch to existing tab | `tab_id: number` |
| `close_tab` | Close current or specific tab | `tab_id?: number` |
| `get_browser_state` | Get tabs and active tab | None |
| `click_element` | Click element by index | `index: number` |
| `input_text` | Type text into element | `index: number, text: string` |
| `scroll` | Scroll page | `down?: boolean, numPages?: number` |
| `execute_javascript` | Run JS in page | `code: string` |

## When to Use

**Use this skill when:**
- You need to automate browser interactions (clicking, typing, navigation)
- You want to test web application functionality end-to-end
- You need to extract data from web pages programmatically
- You want to demonstrate browser automation to your human partner
- You need to perform repetitive browser tasks at scale

**Do NOT use when:**
- Simple HTTP request would suffice (use fetch instead)
- Task requires OAuth or complex authentication (use Playwright directly)
- Task needs screenshot or visual verification (extension doesn't capture visuals)
- You need multi-browser testing (extension only works in Chrome)

## Connection Setup

### Auto-Start Workflow (Skill Entry Point)

**Before sending any commands, the skill MUST:**

1. **Check if WebSocket Server is running:**
   ```bash
   # Test port 18765 connectivity
   nc -z 127.0.0.1 18765 || echo "Server not running"
   ```

2. **If server NOT running - Start it automatically:**
   ```bash
   # From project root
   npm run bridge:server
   # OR
   node packages/skills/extension-bridge/scripts/bridge-server.js
   ```

3. **Wait for server ready:**
   ```
   Wait 2-3 seconds for server to initialize
   ```

4. **Trigger extension reconnect:**
   ```typescript
   // Send message to extension to connect
   await chrome.runtime.sendMessage({ type: 'BRIDGE_MANUAL_CONNECT' })
   ```

5. **Verify connection state:**
   Poll until bridge shows `healthy` state

6. **Proceed with commands**

### Server Startup Commands

| Environment | Command |
|-------------|---------|
| Project root | `npm run bridge:server` |
| Direct | `node packages/skills/extension-bridge/scripts/bridge-server.js` |

**Default Server Config:**
```
Host: 127.0.0.1
Port: 18765
Protocol: ws://
Endpoint: ws://127.0.0.1:18765
```

### Configuration (via Extension Popup)

```
Endpoint: ws://127.0.0.1:18765
Auto Reconnect: ON (recommended)
Periodic Reconnect: 10s (default)
```

**If connection fails:**
1. Skill auto-retries connection up to 3 times with 2s delay
2. If still fails - Click "Connect / Reconnect" button manually
3. Verify server is running at the configured endpoint
4. Check Chrome extension permissions

**Server Troubleshooting:**
```bash
# Check if port is in use
lsof -i :18765

# Kill existing server if needed
kill -9 <PID>

# Restart server
npm run bridge:server
```

**Project Structure:**
```
packages/skills/extension-bridge/
├── README.md           # Documentation
├── SKILL.md            # This file - Claude Code skill flow
├── package.json        # npm package metadata
├── index.js            # Client API for other skills
├── types.js            # Type definitions
├── scripts/
│   └── bridge-server.js  # WebSocket server executable
└── assets/             # Compiled extension .zip (to be added)
```

## Command Pattern

### Sending Commands

Commands are sent as JSON over WebSocket:

```typescript
interface BridgeCommand {
  id: string           // Unique command ID for correlation
  action: string       // One of the 8 supported actions
  params: Record<string, unknown>  // Action-specific parameters
}
```

### Receiving Results

```typescript
interface BridgeResult {
  id: string           // Matches command ID
  ok: boolean          // Success/failure
  data?: unknown       // Result data on success
  error?: {            // Error details on failure
    code: string
    message: string
  }
}
```

## Usage Examples

### Example 1: Navigate and Extract Data

```typescript
// 1. Open new tab
await sendCommand({
  id: 'cmd-1',
  action: 'open_new_tab',
  params: { url: 'https://example.com' }
})

// 2. Get browser state to find tab
const state = await sendCommand({
  id: 'cmd-2',
  action: 'get_browser_state',
  params: {}
})

// 3. Execute JS to extract
const result = await sendCommand({
  id: 'cmd-3',
  action: 'execute_javascript',
  params: { code: 'document.title' }
})
```

### Example 2: Fill Form

```typescript
// Click email input
await sendCommand({
  id: 'email-click',
  action: 'click_element',
  params: { index: 3 }  // Use DOM tree index
})

// Type email
await sendCommand({
  id: 'email-type',
  action: 'input_text',
  params: { index: 3, text: 'user@example.com' }
})
```

### Example 3: Navigate Pages

```typescript
// Scroll down 2 pages
await sendCommand({
  id: 'scroll',
  action: 'scroll',
  params: { down: true, numPages: 2 }
})

// Switch back to first tab
await sendCommand({
  id: 'switch',
  action: 'switch_to_tab',
  params: { tab_id: 1 }
})
```

## Error Handling

### Common Error Codes

| Code | Meaning | Fix |
|------|---------|-----|
| `ACTION_UNSUPPORTED` | Invalid action name | Check spelling against command list |
| `MISSING_CURRENT_TAB` | No active tab context | Switch to or open tab first |
| `ELEMENT_NOT_FOUND` | DOM index invalid | Re-fetch DOM tree, use valid index |
| `JS_EXECUTION_FAILED` | Script error | Check syntax and browser console |
| `TAB_OPERATION_FAILED` | Tab management error | Verify tab ID exists |

### Retry Strategy

```typescript
async function executeWithRetry(command: BridgeCommand, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    const result = await sendCommand(command)
    if (result.ok) return result
    // If connection error, wait for reconnect and retry
    if (isConnectionError(result.error)) {
      await delay(2000 * (i + 1))
      continue
    }
    throw new Error(result.error.message)
  }
}
```

## Common Mistakes

### ❌ Forgetting DOM Tree is Snapshot

The DOM tree shown in extension is a snapshot. If page changes after getting tree, indices may be stale.

**Fix:** Refresh DOM tree after navigation or actions that change page structure:
```typescript
// After click that triggers navigation
await delay(1000)  // Wait for navigation
await getBrowserState()  // Refresh tree
```

### ❌ Hardcoding Element Indices

Element indices change if page content is dynamic.

**Fix:** Use `execute_javascript` to find elements by selector:
```typescript
const result = await sendCommand({
  id: 'find',
  action: 'execute_javascript',
  params: {
    code: `
      Array.from(document.querySelectorAll('button.submit'))
        .map(el => el.textContent.trim())
    `
  }
})
```

### ❌ Not Handling Async Page Changes

Clicking may trigger async navigation or API calls.

**Fix:** Add delays and verify state:
```typescript
await sendCommand({ id: 'submit', action: 'click_element', params: { index: 5 } })
await delay(2000)  // Wait for navigation
// Verify we're on the expected page
```

### ❌ Ignoring Reconnection

WebSocket can disconnect mid-session.

**Fix:** Always check connection before sending commands:
```typescript
if (bridgeState !== 'healthy') {
  // Manual reconnect or wait for auto-reconnect
  await chrome.runtime.sendMessage({ type: 'BRIDGE_MANUAL_CONNECT' })
}
```

## Best Practices

### 1. Keep Commands Atomic

Each command should do ONE thing. Don't try to batch multiple actions.

### 2. Validate Parameters

Validate all parameters BEFORE sending to extension. The bridge will reject invalid params.

### 3. Use Meaningful Command IDs

Use descriptive IDs for debugging: `click-submit-button`, not just `cmd-123`.

### 4. Log All Commands

Log every command and result for debugging automation issues.

### 5. Clean Up Resources

Close tabs when done to prevent browser resource exhaustion:
```typescript
// After task completes
await sendCommand({ id: 'cleanup', action: 'close_tab', params: { tab_id: createdTabId } })
```

## Debugging Connection Issues

### Connection States

| State | Meaning | Action |
|-------|---------|--------|
| `idle` | Not connected | Click Connect |
| `connecting` | Connecting | Wait |
| `healthy` | Connected ✓ | Ready to use |
| `degraded` | Reconnecting | Wait or manual reconnect |
| `failed` | Disconnected | Check server, click Reconnect |

### Manual Reconnect

If auto-reconnect fails, force manual reconnect via popup or API:
```typescript
// From skill or other extension context
await chrome.runtime.sendMessage({ type: 'BRIDGE_MANUAL_CONNECT' })
```

### Check Server Logs

WebSocket server logs show:
- Connection/disconnection events
- Command received/results sent
- Protocol validation errors

## Integration with Skills

### From Another Skill

Other skills can import and use the client API directly:

```javascript
import { createClient, delay } from 'packages/skills/extension-bridge'

// Create client
const client = createClient()

// Connect
await client.connect()

// Check connection
if (!client.isHealthy()) {
  throw new Error('Bridge not connected')
}

// Use convenience methods
await client.openNewTab('https://example.com')
await client.clickElement(3)
await client.inputText(3, 'user@example.com')
const result = await client.executeJavaScript('document.title')
console.log(result.data)
```

### Available Methods

| Method | Description |
|--------|-------------|
| `connect()` | Connect to bridge server |
| `disconnect()` | Close connection |
| `isHealthy()` | Check if connected and healthy |
| `sendCommand(command)` | Send raw command |
| `openNewTab(url)` | Open new tab |
| `getBrowserState()` | Get tabs info |
| `clickElement(index)` | Click element by index |
| `inputText(index, text)` | Type text |
| `scroll(down, numPages)` | Scroll page |
| `executeJavaScript(code)` | Run JavaScript |
| `switchToTab(tabId)` | Switch to tab |
| `closeTab(tabId)` | Close tab |

This bridge enables skills to:
- Drive browser for end-to-end testing
- Perform data extraction from web pages
- Automate repetitive form filling
- Demonstrate web application functionality
- Create browser-based automation demos

**Pattern:** Skill → Node Server (WebSocket) → Extension → Browser Actions

## Security Notes

- Bridge only accepts localhost connections by default
- No authentication for local use (trusted environment)
- JavaScript execution is powerful - validate scripts
- Never execute untrusted code via `execute_javascript`

## Limitations

- **Chrome only** - Extension is Chrome-specific
- **No screenshots** - Use Playwright if visuals needed
- **No video recording** - Extension doesn't capture
- **Single browser instance** - Not designed for parallel testing
- **DOM tree only** - No computed styles or full accessibility tree
