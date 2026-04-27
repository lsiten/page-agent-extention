import { describe, expect, it } from 'vitest'

import { mapStateToBadgeText } from '../uiState'

describe('popup state mapping', () => {
	it('maps failed to disconnected text', () => {
		expect(mapStateToBadgeText('failed')).toContain('Disconnected')
	})
})
