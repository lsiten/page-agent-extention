import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('docs gate', () => {
	it('mentions manual reconnect and periodic reconnect', () => {
		const doc = readFileSync(
			new URL(
				'../../../../../docs/superpowers/specs/2026-04-27-extension-node-websocket-skill-bridge-design.md',
				import.meta.url
			),
			'utf8'
		)
		expect(doc.includes('手动')).toBe(true)
		expect(doc.includes('定时重连')).toBe(true)
	})
})
