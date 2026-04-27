import type { BridgeCommandInput, BridgeCommandResult } from './CommandRouter'
import { createCommandRouter } from './CommandRouter'

interface RouterLike {
	execute: (command: BridgeCommandInput) => Promise<BridgeCommandResult>
}

export class ExecutionEngine {
	private queue: Promise<void> = Promise.resolve()

	private readonly router: RouterLike

	constructor(router: RouterLike = createCommandRouter()) {
		this.router = router
	}

	execute(command: BridgeCommandInput): Promise<BridgeCommandResult> {
		const run = this.queue.then(() => this.router.execute(command))
		this.queue = run.then(
			() => undefined,
			() => undefined
		)
		return run
	}
}
