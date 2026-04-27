export default defineUnlistedScript(() => {
	// 保留空壳并打印废弃提示，避免历史页面脚本直接报错
	;(window as any).PAGE_AGENT_EXT = {
		version: __VERSION__,
		execute: () =>
			Promise.reject(
				new Error('PAGE_AGENT_EXT.execute is deprecated. Use Skill -> Node server flow.')
			),
		stop: () => undefined,
	}
})
