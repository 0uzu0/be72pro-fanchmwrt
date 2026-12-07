<script setup>
import { ref, onMounted } from 'vue'
import { call } from '../api.js'

const on = ref({ game: false, video: false, download: false, office: false })
const err = ref(''), msg = ref('')
const ITEMS = [
	{ k: 'game', n: '游戏加速', d: '降低游戏延迟（FPS/MOBA 类应用走独立队列）' },
	{ k: 'video', n: '视频加速', d: '视频流优先转发（在线视频/直播）' },
	{ k: 'download', n: '下载加速', d: '大文件下载走硬件加速通道' },
	{ k: 'office', n: '办公加速', d: '网页/工具/金融类应用优先' },
]

async function uciGet() {
	try {
		const r = await call('uci', 'get', { config: 'fwx', section: 'accel' })
		const v = (r && r.values) || {}
		ITEMS.forEach(i => { on.value[i.k] = String(v[i.k]) === '1' })
	} catch (e) { /* 段不存在时用默认全关 */ }
}
async function toggle(k, val) {
	try {
		await call('uci', 'set', { config: 'fwx', section: 'accel', values: { [k]: val ? '1' : '0' } })
		await call('uci', 'commit', { config: 'fwx' })
		msg.value = '已保存，rule_manager 10 秒内同步到内核'
		setTimeout(() => { msg.value = '' }, 4000)
	} catch (e) { err.value = '保存失败：' + e.message }
}
onMounted(uciGet)
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok" style="margin-bottom:10px">{{ msg }}</div>
	<div class="ds-grid g4">
		<div v-for="i in ITEMS" :key="i.k" class="ds-card">
			<h3>{{ i.n }} <label class="switch" style="margin-left:auto">
				<input type="checkbox" v-model="on[i.k]" @change="toggle(i.k, $event.target.checked)"><span class="sl"></span>
			</label></h3>
			<div class="sub-text" style="margin:0">{{ i.d }}</div>
		</div>
	</div>
	<div class="ds-card" style="margin-top:13px">
		<h3>与审计的联动</h3>
		<div class="hint" style="margin:0">
			审计开启时，内核硬件加速钩子自动让位（统计准确、过滤生效），加速位图仍然有效；
			审计关闭后钩子恢复，硬件满速转发，加速效果更明显。两者互不冲突。
		</div>
	</div>
</template>
