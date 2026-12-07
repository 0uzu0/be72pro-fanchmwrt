<script setup>
import { ref, onMounted } from 'vue'
import { call, uciSetValues } from '../api.js'

const on = ref({ game: false, video: false, download: false, office: false })
const err = ref(''), msg = ref('')
// -1 = 读不到（内核模块没加载 / rpcd file 无权限），0 = 位图为空
const ids = ref(-1), audit = ref(false)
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
	audit.value = await readAudit()
	ids.value = await readIds()
}

// /proc/sys/fwx/accel_ids 是 rule_manager 每 10 秒同步的产物，读它才知道「真的生效了没」
async function readIds() {
	try {
		const r = await call('file', 'read', { path: '/proc/sys/fwx/accel_ids' })
		if (!r || !r.data) return -1
		const txt = atob(r.data)
		return (txt.match(/\d+/g) || []).length
	} catch (e) { return -1 }
}

async function readAudit() {
	try {
		const r = await call('uci', 'get', { config: 'fwx', section: 'record' })
		return String((r && r.values && r.values.enable) || '') === '1'
	} catch (e) { return false }
}

async function toggle(k, val) {
	err.value = ''
	try {
		// 设备上 /etc/config/fwx 里通常没有 accel 段，而 ubus uci set 不会自动建段，
		// 直接 set 会静默丢写、页面还提示「已保存」——所以走 uciSetValues 先建段。
		await uciSetValues('fwx', 'accel', 'accel', { [k]: val ? '1' : '0' })
		msg.value = '已保存，10 秒内同步到内核'
		setTimeout(() => { msg.value = '' }, 4000)
		ids.value = await readIds()
	} catch (e) {
		err.value = '保存失败：' + e.message
		on.value[k] = !val
	}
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
		<h3>当前生效情况</h3>
		<div class="kv"><span>内核加速位图</span>
			<span v-if="ids < 0">读取失败（内核模块未加载？）</span>
			<span v-else>{{ ids }} 个应用</span></div>
		<div class="kv"><span>审计记录</span>
			<span>{{ audit ? '开启中（硬件加速钩子已让位）' : '关闭（硬件加速钩子生效）' }}</span></div>
		<div class="hint" style="margin:0">
			开关只写 uci，内核位图由 rule_manager 每 10 秒同步一次，刚改完可能还是旧值。
			注意优先级：已加速类别里的应用，其流量在内核钩子里直接放行，不再进入审计记录，
			也不受应用过滤与 MAC 黑名单限制。要拦某个应用，先关掉它所属的加速类别。
		</div>
	</div>
</template>
