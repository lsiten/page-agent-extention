import { beforeEach, describe, expect, it, vi } from 'vitest'

import { BridgeClient } from '../BridgeClient'
import { createBridgeRuntime } from '../BridgeRuntime'

// Mock BridgeClient
vi.mock('../BridgeClient')
const MockedBridgeClient = vi.mocked(BridgeClient)

describe('BridgeRuntime', () => {
	beforeEach(() => {
		// Reset all mocks
		vi.clearAllMocks()
	})

	it('exposes manual connect', () => {
		const rt = createBridgeRuntime()
		expect(typeof rt.manualConnect).toBe('function')
	})

	it('exposes start method', () => {
		const rt = createBridgeRuntime()
		expect(typeof rt.start).toBe('function')
	})

	it('uses default endpoint when not provided', () => {
		createBridgeRuntime()
		expect(MockedBridgeClient).toHaveBeenCalledWith({
			endpoint: 'ws://127.0.0.1:18765',
		})
	})

	it('uses custom endpoint when provided', () => {
		const customEndpoint = 'ws://localhost:8888'
		createBridgeRuntime({ endpoint: customEndpoint })
		expect(MockedBridgeClient).toHaveBeenCalledWith({
			endpoint: customEndpoint,
		})
	})

	it('calls start on the client when start is called', async () => {
		const mockStart = vi.fn().mockResolvedValue(undefined)
		MockedBridgeClient.prototype.start = mockStart

		const rt = createBridgeRuntime()
		await rt.start()

		expect(mockStart).toHaveBeenCalledTimes(1)
	})

	it('calls manualConnect on the client when manualConnect is called', async () => {
		const mockManualConnect = vi.fn().mockResolvedValue(undefined)
		MockedBridgeClient.prototype.manualConnect = mockManualConnect

		const rt = createBridgeRuntime()
		await rt.manualConnect()

		expect(mockManualConnect).toHaveBeenCalledTimes(1)
	})
})
