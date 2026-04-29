#!/usr/bin/env node
const fs = require('fs')
const path = require('path')
const os = require('os')

const CLAUDE_CONFIG_PATH = path.join(os.homedir(), '.claude', 'settings.json')

console.log('Initializing MCP Browser Automation Skill...')

// Read existing config
let config = {}
try {
	const content = fs.readFileSync(CLAUDE_CONFIG_PATH, 'utf8')
	config = JSON.parse(content)
} catch (error) {
	console.warn('Warning: Could not read existing Claude config:', error.message)
	console.log('Creating new config...')
}

// Ensure mcpServers exists
if (!config.mcpServers) {
	config.mcpServers = {}
}

// Add mcp-browser-automation server
const serverConfig = {
	command: 'node',
	args: [path.join(__dirname, '..', 'mcp-server.js')],
}

config.mcpServers['mcp-browser-automation'] = serverConfig

// Write config back
try {
	fs.mkdirSync(path.dirname(CLAUDE_CONFIG_PATH), { recursive: true })
	fs.writeFileSync(CLAUDE_CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8')
	console.log('✓ Successfully configured MCP Browser Automation Skill')
	console.log(`✓ Config location: ${CLAUDE_CONFIG_PATH}`)
	console.log('\nNext steps:')
	console.log('1. Restart Claude Code to load the MCP server')
	console.log('2. Install and run the browser extension')
	console.log('3. Extension will connect to WebSocket server at ws://127.0.0.1:18766')
	console.log('4. Use browser automation tools in Claude Code')
} catch (error) {
	console.error('Error: Failed to write config:', error.message)
	process.exit(1)
}
