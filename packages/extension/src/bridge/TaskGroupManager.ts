/**
 * Task Group Manager
 * Manages tab groups for automation tasks
 */

export interface TaskGroup {
	id: number // Chrome tab group ID
	taskId: string // User-defined task identifier
	title: string
	color: chrome.tabGroups.ColorEnum
	tabIds: number[]
	createdAt: number
}

export class TaskGroupManager {
	private activeGroups = new Map<string, TaskGroup>()

	/**
	 * Create a new task group
	 */
	async createTaskGroup(taskId: string, title: string): Promise<TaskGroup> {
		// Check if task group already exists
		const existing = this.activeGroups.get(taskId)
		if (existing) {
			console.log(`[TaskGroupManager] Task group ${taskId} already exists`)
			return existing
		}

		// Create tab group with first tab (will be the task context tab)
		const colors: chrome.tabGroups.ColorEnum[] = [
			'blue',
			'red',
			'yellow',
			'green',
			'pink',
			'purple',
			'cyan',
			'orange',
		]
		const color = colors[Math.floor(Math.random() * colors.length)]

		// Create a placeholder tab first (required for creating a group)
		const placeholderTab = await chrome.tabs.create({
			url: 'about:blank',
			active: false,
		})

		// Create group
		const groupId = await chrome.tabs.group({
			tabIds: [placeholderTab.id!],
		})

		// Update group properties
		await chrome.tabGroups.update(groupId, {
			title: title,
			color: color,
			collapsed: false,
		})

		const taskGroup: TaskGroup = {
			id: groupId,
			taskId,
			title,
			color,
			tabIds: [placeholderTab.id!],
			createdAt: Date.now(),
		}

		this.activeGroups.set(taskId, taskGroup)

		console.log(`[TaskGroupManager] Created task group: ${taskId} (${title})`)

		return taskGroup
	}

	/**
	 * Add tab to task group
	 */
	async addTabToGroup(taskId: string, tabId: number): Promise<void> {
		const group = this.activeGroups.get(taskId)

		if (!group) {
			throw new Error(`Task group ${taskId} not found`)
		}

		// Add tab to group
		await chrome.tabs.group({
			groupId: group.id,
			tabIds: [tabId],
		})

		// Update task group record
		if (!group.tabIds.includes(tabId)) {
			group.tabIds.push(tabId)
		}

		console.log(`[TaskGroupManager] Added tab ${tabId} to group ${taskId}`)
	}

	/**
	 * Get task group by ID
	 */
	getTaskGroup(taskId: string): TaskGroup | undefined {
		return this.activeGroups.get(taskId)
	}

	/**
	 * Get all active task groups
	 */
	getAllTaskGroups(): TaskGroup[] {
		return Array.from(this.activeGroups.values())
	}

	/**
	 * Close task group and all its tabs
	 */
	async closeTaskGroup(taskId: string): Promise<void> {
		const group = this.activeGroups.get(taskId)

		if (!group) {
			console.log(`[TaskGroupManager] Task group ${taskId} not found`)
			return
		}

		try {
			// Close all tabs in the group
			await chrome.tabs.remove(group.tabIds)

			// Remove from active groups
			this.activeGroups.delete(taskId)

			console.log(`[TaskGroupManager] Closed task group: ${taskId}`)
		} catch (error) {
			console.error(`[TaskGroupManager] Error closing task group ${taskId}:`, error)
			throw error
		}
	}

	/**
	 * Close all task groups
	 */
	async closeAllTaskGroups(): Promise<void> {
		const taskIds = Array.from(this.activeGroups.keys())

		for (const taskId of taskIds) {
			await this.closeTaskGroup(taskId)
		}

		console.log(`[TaskGroupManager] Closed all task groups`)
	}

	/**
	 * Get current task ID (if any active tab is in a task group)
	 */
	async getCurrentTaskId(): Promise<string | null> {
		const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })

		if (!activeTab.id) {
			return null
		}

		// Find which group this tab belongs to
		for (const [taskId, group] of this.activeGroups.entries()) {
			if (group.tabIds.includes(activeTab.id)) {
				return taskId
			}
		}

		return null
	}

	/**
	 * Cleanup orphaned groups (groups with no tabs)
	 */
	async cleanup(): Promise<void> {
		for (const [taskId, group] of this.activeGroups.entries()) {
			try {
				const tabs = await chrome.tabs.query({ groupId: group.id })

				if (tabs.length === 0) {
					console.log(`[TaskGroupManager] Cleaning up empty group: ${taskId}`)
					this.activeGroups.delete(taskId)
				}
			} catch (error) {
				// Group might have been deleted externally
				console.log(`[TaskGroupManager] Group ${taskId} no longer exists, removing`)
				this.activeGroups.delete(taskId)
			}
		}
	}
}

// Global singleton instance
let globalManager: TaskGroupManager | null = null

export function getTaskGroupManager(): TaskGroupManager {
	if (!globalManager) {
		globalManager = new TaskGroupManager()
	}
	return globalManager
}
