<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { api, asArr } from '../api.js'
import Tabs from '../components/Tabs.vue'

// 会话统计：数据来自 fwx.common 的 get_history_session。
// 契约取自 vendor 的 luci-app-fwx-session-stat（它自己也是把 range 转发给 fwx.common）：
//   { minutes, current, avg, peak, list: [ {value} | 数字 ] }
// list 是「按窗口右对齐」的采样序列，缺的补 0；day 窗口有 1440 个点，画图前要降采样。
const RANGES = [
	{ id: '5min', label: '近 5 分钟', points: 60 },
	{ id: 'hour', label: '近 1 小时', points: 60 },
	{ id: 'day', label: '近 24 小时', points: 1440 },
]

const range = ref('5min')
const data = ref({})
const err = ref('')
let timer

const totals = computed(() => ({
	current: Number(data.value.current) || 0,
	avg: Number(data.value.avg) || 0,
	peak: Number(data.value.peak) || 0,
}))

const series = computed(() => {
	const win = (RANGES.find(r => r.id === range.value) || RANGES[0]).points
	const vals = asArr(data.value.list).map(x => Number((x && typeof x === 'object') ? x.value : x) || 0)
	const out = new Array(win).fill(0)
	const tail = vals.slice(-win)
	out.splice(out.length - tail.length, tail.length, ...tail)
	return out
})

// 画图前降到 <=120 个点（取每桶最大值，峰值不会被抹平）
const points = computed(() => {
	const v = series.value
	const bucket = Math.ceil(v.length / 120) || 1
	const out = []
	for (let i = 0; i < v.length; i += bucket) {
		let m = 0
		for (let j = i; j < Math.min(i + bucket, v.length); j++) m = Math.max(m, v[j])
		out.push(m)
	}
	return out
})

const CH = 150, CW = 600, PADL = 34, PADB = 18, PADT = 8, PADR = 6
const maxV = computed(() => {
	let m = 0
	for (const v of points.value) m = Math.max(m, v)
	return m > 0 ? m : 1
})
const px = (i) => PADL + (CW - PADL - PADR) * (points.value.length <= 1 ? 0.5 : i / (points.value.length - 1))
const py = (v) => PADT + (CH - PADT - PADB) * (1 - v / maxV.value)
const line = computed(() => points.value.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' '))
const area = computed(() => (points.value.length
	? `${line.value} L${px(points.value.length - 1).toFixed(1)},${CH - PADB} L${px(0).toFixed(1)},${CH - PADB} Z`
	: ''))
const yTicks = computed(() => [1, .5, 0].map(f => ({ y: py(maxV.value * f), v: Math.round(maxV.value * f) })))
const xTicks = computed(() => {
	const label = range.value === 'day' ? '24 小时前' : (range.value === 'hour' ? '1 小时前' : '5 分钟前')
	return [{ x: PADL, t: label, anchor: 'start' }, { x: CW - PADR, t: '现在', anchor: 'end' }]
})

async function load() {
	try {
		data.value = await api.sessionStats(range.value)
		err.value = ''
	} catch (e) {
		err.value = '加载失败：' + e.message
	}
}

function pick(id) {
	if (range.value === id) return
	range.value = id
	load()
}

onMounted(() => { load(); timer = setInterval(load, 5000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>

	<Tabs v-model="range" :tabs="RANGES.map(r => ({ id: r.id, label: r.label }))" @update:model-value="pick" />

	<div class="ds-grid g3">
		<div class="ds-card">
			<div class="kpi-label">当前会话数</div>
			<div class="kpi">{{ totals.current }}</div>
		</div>
		<div class="ds-card">
			<div class="kpi-label">窗口平均</div>
			<div class="kpi">{{ Math.round(totals.avg) }}</div>
		</div>
		<div class="ds-card">
			<div class="kpi-label">窗口峰值</div>
			<div class="kpi">{{ totals.peak }}</div>
		</div>
	</div>

	<div class="ds-card">
		<h3>会话数趋势 <span class="tag">{{ points.length }} 点</span></h3>
		<svg class="area-chart" :viewBox="`0 0 ${CW} ${CH}`" :style="{ height: CH + 'px' }" preserveAspectRatio="none" role="img">
			<line v-for="t in yTicks" :key="'g' + t.v" :x1="PADL" :x2="CW - PADR" :y1="t.y" :y2="t.y" class="ac-grid" />
			<text v-for="t in yTicks" :key="'l' + t.v" :x="PADL - 6" :y="t.y + 3" class="ac-tick" text-anchor="end">{{ t.v }}</text>
			<path :d="area" fill="var(--accent)" fill-opacity=".14" />
			<path :d="line" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-linejoin="round" />
			<text v-for="t in xTicks" :key="t.t" :x="t.x" :y="CH - 4" class="ac-tick" :text-anchor="t.anchor">{{ t.t }}</text>
		</svg>
		<div class="hint">每 5 秒刷新一次；数字来自内核会话统计，去掉硬件加速（HNAT）后才准确。</div>
	</div>
</template>
