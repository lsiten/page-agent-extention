import { useEffect, useState } from 'react'

interface ConnectionConfig {
	endpoint: string
	autoReconnectEnabled: boolean
	periodicReconnectSec: number
}

export default function App() {
	const [endpoint, setEndpoint] = useState('ws://127.0.0.1:18765')
	const [autoReconnectEnabled, setAutoReconnectEnabled] = useState(true)
	const [periodicReconnectSec, setPeriodicReconnectSec] = useState(10)
	const [status, setStatus] = useState<string>('Not connected')

	const connectNow = async () => {
		try {
			setStatus('Connecting...')
			await chrome.runtime.sendMessage({ type: 'BRIDGE_MANUAL_CONNECT' })
			setStatus('Connecting...')
		} catch (error) {
			console.error('Failed to connect:', error)
			setStatus('Failed to connect')
		}
	}

	const save = async () => {
		try {
			await chrome.storage.local.set({
				bridgeConnectionConfig: { endpoint, autoReconnectEnabled, periodicReconnectSec },
			})
			setStatus('Saved!')
			setTimeout(() => setStatus('Saved'), 2000)
		} catch (error) {
			console.error('Failed to save:', error)
			setStatus('Failed to save')
		}
	}

	useEffect(() => {
		// Load saved config on mount
		chrome.storage.local.get('bridgeConnectionConfig').then((result) => {
			if (result.bridgeConnectionConfig) {
				const config = result.bridgeConnectionConfig as ConnectionConfig
				if (config.endpoint) setEndpoint(config.endpoint)
				if (typeof config.autoReconnectEnabled === 'boolean') {
					setAutoReconnectEnabled(config.autoReconnectEnabled)
				}
				if (config.periodicReconnectSec) {
					setPeriodicReconnectSec(config.periodicReconnectSec)
				}
			}
		})

		// Listen for connection status updates
		const handleMessage = (message: { type: string; payload?: { state?: string } }) => {
			if (message.type === 'BRIDGE_STATE_CHANGED') {
				setStatus(message.payload?.state || 'Unknown')
			}
		}

		chrome.runtime.onMessage.addListener(handleMessage)

		// Get current state after listener is registered
		setTimeout(() => {
			chrome.runtime
				.sendMessage({ type: 'BRIDGE_GET_STATE' })
				.then((response) => {
					if (response?.ok && response.state) {
						console.log('[Popup] Current state:', response.state)
						setStatus(response.state)
					}
				})
				.catch((error) => {
					console.error('Failed to get bridge state:', error)
				})
		}, 100)

		return () => chrome.runtime.onMessage.removeListener(handleMessage)
	}, [])

	return (
		<div className="p-3 space-y-3 text-xs" style={{ minWidth: '280px' }}>
			<div className="font-semibold">Connection</div>

			<div className="space-y-1">
				<label className="block font-medium">Endpoint</label>
				<input
					className="w-full px-2 py-1 border rounded"
					value={endpoint}
					onChange={(e) => setEndpoint(e.target.value)}
					placeholder="ws://127.0.0.1:18765"
				/>
			</div>

			<label className="flex items-center space-x-2">
				<input
					type="checkbox"
					checked={autoReconnectEnabled}
					onChange={(e) => setAutoReconnectEnabled(e.target.checked)}
				/>
				<span>Auto Reconnect</span>
			</label>

			<div className="space-y-1">
				<label className="block font-medium">Reconnect Interval (seconds)</label>
				<input
					className="w-full px-2 py-1 border rounded"
					type="number"
					min="1"
					max="3600"
					value={periodicReconnectSec}
					onChange={(e) => setPeriodicReconnectSec(Number(e.target.value))}
				/>
			</div>

			<div className="flex space-x-2">
				<button
					className="flex-1 px-3 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
					onClick={connectNow}
				>
					Connect / Reconnect
				</button>
				<button
					className="flex-1 px-3 py-2 bg-gray-500 text-white rounded hover:bg-gray-600"
					onClick={save}
				>
					Save
				</button>
			</div>

			{status && (
				<div className="text-center text-sm font-medium text-gray-700 dark:text-gray-300">
					Status: {status}
				</div>
			)}
		</div>
	)
}
