import { describe, expect, it, vi } from 'vitest'

import { ExecutionEngine } from '../ExecutionEngine'

describe('ExecutionEngine', () => {
	it('continues processing after one command fails', async () => {
		const mock = vi
			.fn()
			.mockRejectedValueOnce(new Error('boom'))
			.mockResolvedValueOnce({ id: '2', ok: true, data: { done: true } })

		const engine = new ExecutionEngine({ execute: mock })

		await expect(engine.execute({ id: '1', action: 'any', params: {} })).rejects.toThrowError(
			'boom'
		)

		await expect(engine.execute({ id: '2', action: 'any', params: {} })).resolves.toMatchObject({
			id: '2',
			ok: true,
		})
	})
})
