import type { BridgeCommandInput, BridgeCommandResult } from './CommandRouter'
import { createCommandRouter } from './CommandRouter'

/**
 * Interface for router-like objects that can execute commands
 */
interface RouterLike {
	execute: (command: BridgeCommandInput) => Promise<BridgeCommandResult>
}

/**
 * Execution engine that manages command execution queue
 */
export class ExecutionEngine {
	private queue: Promise<void> = Promise.resolve()
	private readonly router: RouterLike

	/**
	 * Creates a new execution engine
	 * @param router The command router to use for command execution (defaults to createCommandRouter())
	 */
	constructor(router: RouterLike = createCommandRouter()) {
		this.router = router
	}

	/**
	 * Executes a command in the queue
	 * @param command The command to execute
	 * @returns A promise resolving to the command result
	 */
	execute(command: BridgeCommandInput): Promise<BridgeCommandResult> {
		const run = this.queue.then(() => this.router.execute(command))
		this.queue = run.then(
			() => undefined,
			() => undefined
		)
		return run
	}
}
