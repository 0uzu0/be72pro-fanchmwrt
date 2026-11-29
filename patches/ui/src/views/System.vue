<script setup>
import { ref, onMounted } from 'vue'
import { api, call, fmtUp } from '../api.js'

const s = ref(null), feat = ref(null), theme = ref('0'), err = ref(''), msg = ref('')
onMounted(async () => {
	try {
		const [c, f] = await Promise.all([api.dashboard(), api.feature()])
		s.value = (c && c.system_status) || null
		feat.value = f
	} catch (e) { err.value = '加载失败：' + e.message }
})
async function saveTheme() {
	try {
		await call('uci', 'set', { config: 'fwx', section: 'global', values: { theme_mode: theme.value } })
		await call('uci', 'commit', { config: 'fwx' })
		msg.value = '已保存（刷新页面生效）'
	} catch (e) { err.value = '保存失败：' + e.message }
}
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok" style="margin-bottom:10px">{{ msg }}</div>
	<div class="ds-col2">
		<div class="ds-card">
			<h3>系统信息</h3>
			<div class="kv"><span>型号</span><span>{{ s?.model || '--' }}</span></div>
			<div class="kv"><span>主机名</span><span>{{ s?.hostname || '--' }}</span></div>
			<div class="kv"><span>DPI 版本</span><span>{{ s?.fwx_version || '--' }}</span></div>
			<div class="kv"><span>内核</span><span>{{ s?.kernel_version || '--' }}</span></div>
			<div class="kv"><span>运行时长</span><span>{{ fmtUp(s?.uptime) }}</span></div>
			<div class="kv"><span>温度</span><span>{{ s?.cpu_temp || '--' }} ℃ / WiFi {{ s?.wifi_temp || '--' }} ℃</span></div>
		</div>
		<div class="ds-card">
			<h3>依赖能力</h3>
			<div class="kv"><span>特征库版本</span><span>{{ feat?.version || '--' }}</span></div>
			<div class="kv"><span>已加载特征</span><span>{{ feat?.feature_count ?? feat?.count ?? '--' }} 条</span></div>
			<div class="kv"><span>DNS / 连接数</span><span>{{ s?.connections || 0 }} 条</span></div>
			<div class="hint">全部来自 fwxd 运行时真实读取</div>
		</div>
	</div>
</template>
