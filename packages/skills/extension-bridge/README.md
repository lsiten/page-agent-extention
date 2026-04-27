
# Extension Bridge

Browser automation via Page Agent Chrome extension over WebSocket.

## Overview

This package provides:

1. **`bridge-server.js`** - WebSocket server that runs locally, relays commands between Claude and the browser extension
2. **`index.js`** - Client API for other skills to send commands to the extension
3. **Types** - Type definitions for bridge protocol

## Usage

### Starting the server

```bash
# From project root
npm run bridge:server

# Or directly
node packages/skills/extension-bridge/scripts/bridge-server.js
```

### Using the client API from another skill

```javascript
import { createClient, delay } from 'packages/skills/extension-bridge'

const client = createClient()
await client.connect()

if (client.isHealthy()) {
  // Open a new tab
  await client.openNewTab('https://example.com')
  
  // Execute JavaScript
  const result = await client.executeJavaScript('document.title')
  console.log(result.data)
}
```

## Protocol

Commands are sent as JSON:

```javascript
{
  id: 'unique-id',
  action: 'open_new_tab',
  params: { url: 'https://example.com' }
}
```

Results are returned:

```javascript
{
  id: 'unique-id',
  ok: true,
  data: ...result...
}
```

## Available Commands

| Command | Parameters | Description |
|---------|------------|-------------|
| `open_new_tab` | `url: string` | Open new tab |
| `switch_to_tab` | `tab_id: number` | Switch to existing tab |
| `close_tab` | `tab_id?: number` | Close tab |
| `get_browser_state` | None | Get tabs info |
| `click_element` | `index: number` | Click element by DOM index |
| `input_text` | `index: number, text: string` | Type text |
| `scroll` | `down?: boolean, numPages?: number` | Scroll page |
| `execute_javascript` | `code: string` | Run JavaScript |

## Default Configuration

- **Host**: `127.0.0.1`
- **Port**: `18765`
- **Endpoint**: `ws://127.0.0.1:18765`

## License

MIT
