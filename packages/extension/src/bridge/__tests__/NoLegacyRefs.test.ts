import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('legacy refs', () => {
	it('package.json does not depend on llms/core/ui', () => {
		const raw = readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')
		expect(raw.includes('@page-agent/llms')).toBe(false)
	})
})
