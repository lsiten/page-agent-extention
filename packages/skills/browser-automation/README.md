# MCP Browser Automation

A Model Context Protocol (MCP) server that enables browser automation through a WebSocket-connected browser extension.

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Claude Code

```bash
npm run init
```

This adds the MCP server to `~/.claude/settings.json`.

### 3. Restart Claude Code

Restart Claude Code to load the new MCP server.

### 4. Install Browser Extension

Install the browser extension from `packages/extension/`. It will connect to `ws://127.0.0.1:18766`.

### 5. Use in Claude Code

```
Can you open https://example.com and get the page title?
```

## Features

- **12 Browser Automation Tools**: Navigate, interact, execute JS, manage tabs
- **Task Groups**: Organize related tabs for multi-step workflows
- **Single Process**: WebSocket server + MCP server in one process
- **Port 18766**: Dedicated WebSocket port for extension communication

## Tools

### Navigation
- `browser_open_url` - Open URLs in new tabs
- `browser_list_tabs` - List all open tabs
- `browser_close_tab` - Close specific tabs

### Page Interaction
- `browser_get_page_content` - Get simplified DOM
- `browser_get_page_info` - Get page metadata
- `browser_execute_js` - Run JavaScript
- `browser_click_element` - Click by element index
- `browser_input_text` - Type text into inputs
- `browser_scroll` - Scroll pages

### Task Management
- `browser_create_task_group` - Create task groups
- `browser_get_task_groups` - List task groups
- `browser_close_task_group` - Close task groups

## Architecture

```
Claude Code
    ↓ stdio (MCP protocol)
mcp-server.js
    ↓ WebSocket (port 18766)
Browser Extension
    ↓ chrome.tabs API
Browser Tabs
```

## Configuration

The init script configures Claude Code to run this MCP server:

```json
{
  "mcpServers": {
    "mcp-browser-automation": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-server.js"]
    }
  }
}
```

## Manual Testing

### Test WebSocket Server

```bash
node mcp-server.js
```

Expected output:
```
[WebSocket] Server listening on ws://127.0.0.1:18766
```

### Test Extension Connection

1. Start the MCP server
2. Install and run browser extension
3. Check for connection log:
```
[WebSocket] Extension connected
```

### Test MCP Tools

In Claude Code:
```
List all browser tabs
```

Expected: JSON array of tabs

## Troubleshooting

### Extension not connected

**Symptom**: "Extension not connected" error

**Solutions**:
1. Verify extension is installed and running
2. Check browser console for WebSocket errors
3. Ensure port 18766 is not blocked by firewall

### Command timeout

**Symptom**: Commands timeout after 30 seconds

**Solutions**:
1. Check extension background script is active
2. Verify WebSocket connection stability
3. Look for errors in browser console

### Port already in use

**Symptom**: WebSocket server fails to start

**Solutions**:
```bash
# Find process using port
lsof -i :18766

# Kill the process
kill -9 <PID>

# Or change port in mcp-server.js (update extension too)
```

## Development

### Project Structure

```
mcp-browser-automation/
├── package.json           # Dependencies and scripts
├── mcp-server.js          # Main MCP server (WebSocket + MCP)
├── scripts/
│   └── init.cjs           # Claude Code configuration script
├── SKILL.md               # Detailed skill documentation
└── README.md              # This file
```

### Key Components

**mcp-server.js**:
- WebSocket server (port 18766)
- MCP server (stdio transport)
- Command routing and timeout handling
- 12 tool definitions

**init.cjs**:
- Reads `~/.claude/settings.json`
- Adds `mcpServers.mcp-browser-automation` config
- Provides setup instructions

### Adding New Tools

1. Add tool definition to `TOOLS` array in `mcp-server.js`
2. Add case in `CallToolRequestSchema` handler
3. Map to extension command via `sendCommand()`
4. Update documentation in `SKILL.md`

## Technical Details

### WebSocket Protocol

**Client → Server (Command)**:
```json
{
  "id": "cmd-1",
  "action": "open_new_tab",
  "params": { "url": "https://example.com" }
}
```

**Server → Client (Response)**:
```json
{
  "id": "cmd-1",
  "ok": true,
  "data": { "tabId": 123 }
}
```

**Error Response**:
```json
{
  "id": "cmd-1",
  "ok": false,
  "error": { "message": "Tab not found" }
}
```

### MCP Protocol

The server implements MCP 1.0 spec:
- `tools/list` - Returns 12 tool definitions
- `tools/call` - Executes tool and returns result

### Single Process Design

The server is architected as a single process to avoid port conflicts and simplify deployment:

1. **Module load**: WebSocket server starts on port 18766
2. **Connection ready**: Extension connects and registers
3. **MCP ready**: Stdio transport connects to Claude Code
4. **Command flow**: MCP calls → WebSocket → Extension → Result

## Requirements

- Node.js >= 18.0.0
- Browser extension installed
- Claude Code with MCP support

## License

Part of the page-agent-extension monorepo.

## Related

- [Extension Bridge](../extension-bridge/) - Alternative skill using HTTP bridge server
- [Page Agent Extension](../../extension/) - Browser extension source code
- [MCP Specification](https://modelcontextprotocol.io) - Model Context Protocol docs
