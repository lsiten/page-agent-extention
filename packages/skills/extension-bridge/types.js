/**
 * @typedef {'idle' | 'connecting' | 'healthy' | 'degraded' | 'reconnecting' | 'failed'} BridgeState
 */

/**
 * @typedef {Object} BridgeCommand
 * @property {string} id - Unique command ID
 * @property {string} action - Action name
 * @property {Record<string, unknown>} params - Action parameters
 */

/**
 * @typedef {Object} BridgeResult
 * @property {string} id - Command ID matching request
 * @property {boolean} ok - Success/failure
 * @property {unknown} [data] - Result data on success
 * @property {BridgeError} [error] - Error details on failure
 */

/**
 * @typedef {Object} BridgeError
 * @property {string} code - Error code
 * @property {string} message - Error message
 * @property {boolean} retriable - Whether this error can be retried
 * @property {Record<string, unknown>} [details] - Additional error details
 */

/**
 * @typedef {Object} BrowserState
 * @property {Array<{id: number, title: string, url: string}>} tabs - List of tabs
 * @property {number} activeTabId - Active tab ID
 */

export {}
