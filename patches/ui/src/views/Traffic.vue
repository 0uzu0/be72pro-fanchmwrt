<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { api, fmtB } from '../api.js'

const d = ref(null), top = ref([]), sess = ref(null), hourly = ref([]), err = ref('')
let timer

async function load() {
	try {
		const [c, t, s] = await Promise.all([api.dashboard(), api.dailyTopUsers(), api.session()])
		d.value = c; top.value = (t && t.users) || []; sess.value = s || null
		snapshot(); err.value = ''
	} catch (e) { err.value = '加载失败：' + e.message }
}
function snapshot() {
	const f = d.value && d.value.system_status && d.value.system_status.flow
	if (!f) return
	const key = 'fwx_flow_hourly', h = new Date().getHours()
	let arr = []
	try { arr = JSON.parse(localStorage.getItem(key) || '[]') } catch (e) { arr = [] }
	const last = arr[arr.length - 1]
	if (last && last.h === h) { last.down = f.today_down || 0 } else { arr.push({ h, down: f.today_down || 0 }) }
	hourly.value = arr.slice(-24)
	try { localStorage.setItem(key, JSON.stringify(hourly.value)) } catch (e) {}
}
const maxD = () => Math.max(1, ...hourly.value.map(x => x.down || 0))
const maxTop = () => Math.max(1, ...top.value.map(u => Number(u.total_bytes) || 0))
const linePts = () => {
	const arr = (sess.value && sess.value.list) || []
	if (!arr.length) return ''
	const mx = Math.max(1, ...arr)
	return arr.map((v, i) => `${(i * 300 / Math.max(1, arr.length - 1)).toFixed(1)},${(95 - v * 88 / mx).toFixed(1)}`).join(' ')
}
onMounted(() => { load(); timer = setInterval(load, 10000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div class="ds-grid g3" style="margin-bottom:13px">
		<div class="ds-card"><div class="kpi-label">今日上传</div><div class="kpi">{{ fmtB(d?.system_status?.flow?.today_up) }}</div></div>
		<div class="ds-card"><div class="kpi-label">今日下载</div><div class="kpi">{{ fmtB(d?.system_status?.flow?.today_down) }}</div></div>
		<div class="ds-card">
			<div class="kpi-label">当前会话</div>
			<div class="kpi">{{ sess?.current ?? '--' }}<small>条</small></div>
			<div class="sub-text">均值 {{ sess?.avg ?? '--' }} · 峰值 {{ sess?.peak ?? '--' }}</div>
		</div>
	</div>
	<div class="ds-col2" style="margin-bottom:13px">
		<div class="ds-card">
			<h3>今日流量排行（按设备）</h3>
			<div v-if="!top.length" class="empty">今日暂无记录</div>
			<div v-for="u in top.slice(0,8)" :key="u.mac" class="bar-row">
				<span class="nm">{{ u.nickname || u.hostname || u.mac }}</span>
				<div class="track"><div class="fill" :style="{ width: (Number(u.total_bytes)||0) * 100 / maxTop() + '%' }"></div></div>
				<span class="val">↓{{ fmtB(u.down_bytes) }}</span>
			</div>
		</div>
		<div class="ds-card">
			<h3>会话曲线 <span class="tag">最近 {{ sess?.minutes || 60 }} 分钟</span></h3>
			<svg viewBox="0 0 300 100" preserveAspectRatio="none" style="width:100%;height:130px">
				<polyline :points="linePts()" fill="none" style="stroke:var(--accent);stroke-width:2" />
			</svg>
			<div class="hint">点数 {{ (sess?.list || []).length }} · 数据来自内核 DPI 会话统计</div>
		</div>
	</div>
	<div class="ds-card">
		<h3>今日流量（逐小时） <span class="tag">本机快照</span></h3>
		<svg viewBox="0 0 300 100" preserveAspectRatio="none" style="width:100%;height:120px">
			<rect v-for="(x, i) in hourly" :key="i" :x="i * (300 / Math.max(1, hourly.length)) + 1"
				:y="96 - (x.down || 0) / maxD() * 88" :width="Math.max(1, 300 / Math.max(1, hourly.length) - 2)"
				:height="(x.down || 0) / maxD() * 88" style="fill:var(--accent);opacity:.7" />
		</svg>
		<div class="hint">每 10 分钟记录一次今日累计，滚动 24 小时（本机真实采样，首次打开开始积累）</div>
	</div>
</template>
