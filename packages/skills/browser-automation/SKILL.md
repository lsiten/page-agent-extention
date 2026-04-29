# MCP Browser Automation Skill

## Overview

This skill provides browser automation capabilities through an MCP (Model Context Protocol) server. It communicates with a browser extension via WebSocket (port 18766) to control browser tabs, interact with web pages, and manage task groups.

## Architecture

```
Claude Code (MCP Client)
    ↓ stdio
mcp-server.js (MCP Server)
    ↓ WebSocket (ws://127.0.0.1:18766)
Browser Extension (BridgeClient)
    ↓ chrome.tabs API
Browser Tabs
```

## Installation

### 1. Configure Claude Code

Run the init script to add this skill to your Claude Code configuration:

```bash
npm run init
```

This will update `~/.claude/settings.json` with:

```json
{
  "mcpServers": {
    "mcp-browser-automation": {
      "command": "node",
      "args": ["/path/to/mcp-server.js"]
    }
  }
}
```

### 2. Restart Claude Code

Restart Claude Code to load the MCP server.

### 3. Install Browser Extension

Install the browser extension from `packages/extension/`. The extension will automatically connect to the MCP server's WebSocket at `ws://127.0.0.1:18766`.

## Available Tools

### Navigation

#### browser_open_url
Open a URL in a new browser tab.

```typescript
browser_open_url({
  url: string,
  taskId?: string  // Optional: associate tab with task group
})
```

### Page Information

#### browser_get_page_content
Get the current page DOM content as simplified HTML.

```typescript
browser_get_page_content({
  tabId?: number  // Optional: defaults to active tab
})
```

#### browser_get_page_info
Get current page information (URL, title, etc.).

```typescript
browser_get_page_info({
  tabId?: number
})
```

### Page Interaction

#### browser_execute_js
Execute JavaScript code in the page context.

```typescript
browser_execute_js({
  code: string,
  tabId?: number
})
```

#### browser_click_element
Click an element by its index in the DOM tree.

```typescript
browser_click_element({
  index: number,  // Element index from simplified DOM
  tabId?: number
})
```

#### browser_input_text
Input text into an element.

```typescript
browser_input_text({
  index: number,
  text: string,
  tabId?: number
})
```

#### browser_scroll
Scroll the page.

```typescript
browser_scroll({
  direction: 'up' | 'down',
  numPages?: number,  // Default: 1
  tabId?: number
})
```

### Tab Management

#### browser_list_tabs
List all open browser tabs.

```typescript
browser_list_tabs()
```

#### browser_close_tab
Close a specific browser tab.

```typescript
browser_close_tab({
  tabId: number
})
```

### Task Groups

#### browser_create_task_group
Create a task group to organize related tabs.

```typescript
browser_create_task_group({
  name: string,
  description?: string
})
```

#### browser_get_task_groups
Get all task groups and their tabs.

```typescript
browser_get_task_groups()
```

#### browser_close_task_group
Close a task group and all its tabs.

```typescript
browser_close_task_group({
  taskId: string
})
```

## Usage Example

```typescript
// 1. Create a task group for research
const taskResult = await browser_create_task_group({
  name: "Research Project",
  description: "Collecting information about MCP"
})

const taskId = taskResult.taskId

// 2. Open multiple tabs in the task group
await browser_open_url({
  url: "https://modelcontextprotocol.io",
  taskId
})

await browser_open_url({
  url: "https://github.com/modelcontextprotocol",
  taskId
})

// 3. Get page content
const content = await browser_get_page_content()

// 4. Interact with page
await browser_click_element({ index: 5 })
await browser_input_text({ index: 10, text: "search query" })
await browser_scroll({ direction: "down", numPages: 2 })

// 5. Clean up
await browser_close_task_group({ taskId })
```

## Technical Details

### Single Process Architecture

The MCP server runs as a single process that:

1. Starts a WebSocket server on port 18766 (module load time)
2. Waits for extension connection
3. Handles MCP tool calls via stdio
4. Forwards commands to extension via WebSocket
5. Returns results to Claude Code

### Command Flow

```
MCP Client → stdio → mcp-server.js
                      ↓
                  sendCommand()
                      ↓
                  WebSocket.send({ id, action, params })
                      ↓
                  Browser Extension
                      ↓
                  WebSocket.send({ id, ok, data/error })
                      ↓
                  pendingCommands.resolve(result)
                      ↓
                  return to MCP Client
```

### Error Handling

- Connection errors: "Extension not connected"
- Timeout errors: 30s default timeout
- Execution errors: Forwarded from extension

## Troubleshooting

### Extension not connected

Check that:
1. Browser extension is installed and running
2. Extension background script is active
3. WebSocket connection to `ws://127.0.0.1:18766` is successful

### Command timeout

If commands timeout:
1. Check browser console for errors
2. Ensure extension has necessary permissions
3. Verify WebSocket connection is stable

### Port conflict

If port 18766 is in use:
1. Find the process using the port: `lsof -i :18766`
2. Kill the process or change the port in `mcp-server.js`

## Development

### Testing the Server

```bash
# Start the server manually
node mcp-server.js

# Check WebSocket server
# Should see: [WebSocket] Server listening on ws://127.0.0.1:18766

# Connect extension
# Should see: [WebSocket] Extension connected
```

### Testing Tools

Use Claude Code to test individual tools:

```
Can you list all browser tabs?
```

```
Can you open https://example.com?
```

## Port Configuration

The MCP server uses **port 18766** for WebSocket communication. This port must match the port configured in the browser extension's BridgeClient.

If you need to change the port:
1. Update `PORT` constant in `mcp-server.js`
2. Update extension's WebSocket URL in `BridgeClient.ts`
3. Restart both server and extension
