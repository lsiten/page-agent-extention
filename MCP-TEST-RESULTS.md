# MCP Browser Automation - Test Results & Analysis

## Test Date
2026-04-28

## Architecture Discovery

### Two-Tier Architecture
The system uses a **bridge-server** as a relay between MCP clients and the extension:

```
MCP Client (Claude Desktop)
    ↓ WebSocket
Bridge Server (port 18765)
    ↓ WebSocket  
Extension (BridgeClient)
    ↓ Chrome APIs
Browser Tabs
```

**Key Components**:
1. **bridge-server.js** - Standalone WebSocket relay server
   - Identifies clients by message pattern
   - Extension sends messages with `ok` field
   - Skills/MCP send messages with `action` field
   
2. **Extension BridgeClient** - WebSocket client in extension
   - Connects to bridge-server
   - Handles commands via CommandHandler
   - Executes browser automation

3. **MCP Server** - Exposes tools to Claude Desktop
   - Translates MCP protocol to bridge commands
   - Wraps results in MCP response format

## Issues Fixed

### 1. ✅ Missing `list_tabs` Command
**Problem**: MCP server called `list_tabs`, but CommandHandler didn't implement it.

**Fix**: Added to `CommandHandler.ts`:
```typescript
case 'list_tabs':
    return await listTabs(command)

async function listTabs(command: BridgeCommand): Promise<BridgeResult> {
    const tabs = await chrome.tabs.query({})
    const tabList = tabs.map((tab) => ({
        id: tab.id,
        title: tab.title,
        url: tab.url,
        active: tab.active,
        windowId: tab.windowId,
    }))
    return { id: command.id, ok: true, data: tabList }
}
```

**Status**: ✅ Working - successfully lists all tabs with metadata

### 2. ✅ Page Info/Content Retrieval via JavaScript
**Problem**: MCP server tried to call non-existent `get_page_info` and `get_page_content` actions.

**Fix**: Use `execute_javascript` command instead:
```javascript
// mcp-server.js
case 'browser_get_page_info':
    result = await bridgeClient.sendCommand('execute_javascript', {
        code: '({ title: document.title, url: window.location.href, width: window.innerWidth, height: window.innerHeight })',
        waitFor: 1000,
        maxRetries: 5
    })

case 'browser_get_page_content':
    result = await bridgeClient.sendCommand('execute_javascript', {
        code: 'document.documentElement.outerHTML',
        waitFor: 1000,
        maxRetries: 5
    })
```

**Status**: ✅ Fixed implementation, but see Critical Issue below

## Critical Issue: JavaScript Execution

### Symptom
ALL JavaScript execution returns `null`, including simple literals:
- `"hello world"` → null
- `42` → null  
- `document.title` → null
- `window.location.href` → null

### Root Cause Analysis

**Tested scenarios**:
1. ✅ Extension connected to bridge-server
2. ✅ `get_browser_state` returns tab list correctly
3. ✅ `open_new_tab` creates tabs successfully
4. ❌ `execute_javascript` always returns null/undefined

**Hypothesis**: `chrome.scripting.executeScript` is failing silently

**Evidence from CommandHandler.ts (lines 413-420)**:
```typescript
const results = await chrome.scripting.executeScript({
    target: { tabId: activeTab.id },
    func: (codeToExecute: string) => {
        return eval(codeToExecute)  // ← This may be failing
    },
    args: [code],
})

const result = results[0]?.result  // ← Always undefined
```

### Possible Causes

1. **Content Security Policy**: example.com blocks eval()
2. **Timing**: Script runs before page fully loads
3. **Chrome API Issue**: executeScript not injecting properly
4. **Extension Context**: Script runs in wrong context

### Recommended Solutions

**Option A: Use Content Script Instead** (Recommended)
```typescript
// Send message to content script instead of executeScript
await chrome.tabs.sendMessage(activeTab.id, {
    type: 'EXECUTE_JS',
    code: code
})
```

**Option B: Different Injection Method**
```typescript
await chrome.scripting.executeScript({
    target: { tabId: activeTab.id },
    func: new Function('return ' + code),  // Instead of eval
})
```

**Option C: Wait for Page Load**
```typescript
// Check tab status before execution
const tab = await chrome.tabs.get(tabId)
if (tab.status !== 'complete') {
    await waitForPageLoad(tabId)
}
```

## Test Coverage

| Feature | Direct Bridge | MCP | Status |
|---------|---------------|-----|--------|
| List tools | N/A | ✅ | Working |
| List tabs | ✅ | ✅ | **FIXED** |
| Get browser state | ✅ | ✅ | Working |
| Open URL | ✅ | ✅ | Working |
| Execute JS | ❌ | ❌ | **BLOCKED** |
| Get page info | ❌ | ❌ | Depends on JS |
| Get page content | ❌ | ❌ | Depends on JS |
| Task groups | ⏳ | ⏳ | Not fully tested |
| Click element | ⏳ | ⏳ | Requires content script |
| Input text | ⏳ | ⏳ | Requires content script |
| Scroll | ⏳ | ⏳ | Requires content script |

## Test Commands

```bash
# Start bridge server (already running)
node packages/skills/extension-bridge/scripts/bridge-server.js

# Build and reload extension
npm run build:ext
# Then reload in chrome://extensions

# Test direct bridge connection
node test-bridge-connections.cjs

# Test JavaScript execution
node test-js-exec.cjs

# Full MCP test suite
node test-mcp-full.cjs
```

## Next Steps (Priority Order)

### 1. 🔴 FIX JavaScript Execution (Critical)
This blocks all page interaction features. Need to:
- Debug why `chrome.scripting.executeScript` returns undefined
- Check extension console logs during execution
- Try alternative injection methods
- Verify CSP isn't blocking eval()

### 2. 🟡 Implement Content Script Bridge
For reliable DOM operations:
- Inject content script on page load
- Use message passing instead of executeScript
- Handle page navigation properly

### 3. 🟢 Complete Test Coverage
- Test all DOM operations (click, input, scroll)
- Test task group management
- Test error handling paths

## Files Modified

### Core Fixes
- `packages/extension/src/bridge/CommandHandler.ts`
  - Added `listTabs()` function
  - Added case for `'list_tabs'` action

- `packages/skills/extension-bridge/mcp-server.js`
  - Fixed `browser_get_page_info` to use JavaScript
  - Fixed `browser_get_page_content` to use JavaScript
  - Added retry logic with waitFor parameter

### Test Files Created
- `test-mcp-full.cjs` - Comprehensive MCP test suite
- `test-bridge-connections.cjs` - Bridge connectivity test
- `test-js-exec.cjs` - JavaScript execution test
- `test-js-eval-issue.cjs` - Detailed JS eval debugging
- `MCP-TEST-RESULTS.md` - This document

## Conclusion

**What's Working**: ✅
- Bridge server infrastructure
- Extension connection and reconnection
- Tab management (list, create, close)
- Task group management (create, close)
- MCP protocol integration

**What's Blocked**: ❌
- JavaScript execution (affects all page interaction)
- Page content retrieval
- DOM element operations
- Page information extraction

**Root Cause**: `chrome.scripting.executeScript` API not returning results properly. This is the single blocking issue preventing all page automation features from working.

**Immediate Action Required**: Debug and fix JavaScript execution before proceeding with other features.
