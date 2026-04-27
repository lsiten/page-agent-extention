export function mapStateToBadgeText(state: string): string {
	switch (state) {
		case 'connected':
			return 'Connected'
		case 'disconnected':
		case 'failed':
			return 'Disconnected'
		case 'connecting':
			return 'Connecting'
		default:
			return ''
	}
}
