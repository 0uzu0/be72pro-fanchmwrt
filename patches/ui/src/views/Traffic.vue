<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { api, fmtB, asArr } from '../api.js'
import Tabs from '../components/Tabs.vue'
import AreaChart from '../components/AreaChart.vue'
import StackBars from '../components/StackBars.vue'

const tab = ref('today')
const day = ref(null), month = ref(null), top = ref([])
const err = ref('')
let timer, last = null, rate = ref({ up: 0, down: 0 })

async function load() {
	try {
		const [d, m, t] = await Promise.all([
			api.trafficStats(1),
			api.trafficStats(30),
			api.dailyTopUsers(),
		])
		day.value = d; month.value = m
		top.value = asArr(t && t.users)
		const nowUp = Number(d && d.total_up_bytes) || 0
		const nowDown = Number(d && d.total_down_bytes) || 0
		if (last) {
			const dt = (Date.now() - last.t) / 1000
			if (dt > 0) rate.value = {
				up: Math.max(0, (nowUp - last.up) / dt),
				down: Math.max(0, (nowDown - last.down) / dt),
			}
		}
		last = { t: Date.now(), up: nowUp, down: nowDown }
		err.value = ''
	} catch (e) { err.value = '加载失败：' + e.message }
}

const hourly = computed(() => {
	const h = asArr(day.value && day.value.hourly_traffic)
	const m = {}
	for (const x of h) {
		const hr = Number(x.hour)
		const tr = x.traffic || x
		m[hr] = { up: Number(tr.up_bytes) || 0, down: Number(tr.down_bytes) || 0 }
	}
	const out = []
	for (let i = 0; i < 24; i++) out.push({ label: i + ':00', up: (m[i] || {}).up || 0, down: (m[i] || {}).down || 0 })
	return out
})
const daily = computed(() => {
	const l = asArr(month.value && month.value.list)
	return l.map((x) => ({
		label: (x.date_str || x.date || '').slice(5),
		up: Number(x.up_bytes) || 0,
		down: Number(x.down_bytes) || 0,
		date: x.date_str || x.date || '',
		total: Number(x.total_bytes) || 0,
		isToday: !!x.is_today,
	}))
})
const sum = (k) => daily.value.reduce((a, b) => a + b[k], 0)
const topRows = computed(() => top.value.map((u) => ({
	name: u.nickname || u.hostname || u.mac,
	up: Number(u.up_bytes) || 0,
	down: Number(u.down_bytes) || 0,
})))

onMounted(() => { load(); timer = setInterval(load, 10000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>

	<Tabs v-model="tab" :tabs="[
		{ id: 'today', label: '今日流量' },
		{ id: 'month', label: '近30天' },
		{ id: 'rank', label: '终端排行', badge: topRows.length },
	]" />

	<template v-if="tab === 'today'">
		<div class="ds-grid g3">
			<div class="ds-card">
				<div class="kpi-label">今日上行</div>
				<div class="kpi kpi-sm">{{ fmtB(day?.total_up_bytes) }}</div>
				<div class="sub-text">当前 {{ fmtB(rate.up) }}/s</div>
			</div>
			<div class="ds-card">
				<div class="kpi-label">今日下行</div>
				<div class="kpi kpi-sm">{{ fmtB(day?.total_down_bytes) }}</div>
				<div class="sub-text">当前 {{ fmtB(rate.down) }}/s</div>
			</div>
			<div class="ds-card">
				<div class="kpi-label">今日合计</div>
				<div class="kpi kpi-sm">{{ fmtB(day?.total_bytes) }}</div>
				<div class="sub-text">{{ day?.date_str || day?.date || '今天' }}</div>
			</div>
		</div>
		<div class="ds-card">
			<h3>今日流量（逐小时）</h3>
			<AreaChart :points="hourly" :height="200" />
			<div class="chart-legend">
				<span><i style="background:#0a7cff"></i>上行</span>
				<span><i style="background:#2f9e44"></i>下行</span>
				<span class="sub-text">数据源：get_history_traffic_stats.hourly_traffic</span>
			</div>
		</div>
	</template>

	<template v-else-if="tab === 'month'">
		<div class="ds-grid g3">
			<div class="ds-card"><div class="kpi-label">30天上行</div><div class="kpi kpi-sm">{{ fmtB(sum('up')) }}</div></div>
			<div class="ds-card"><div class="kpi-label">30天下行</div><div class="kpi kpi-sm">{{ fmtB(sum('down')) }}</div></div>
			<div class="ds-card"><div class="kpi-label">30天合计</div><div class="kpi kpi-sm">{{ fmtB(sum('up') + sum('down')) }}</div></div>
		</div>
		<div class="ds-card">
			<h3>近 30 天流量</h3>
			<AreaChart v-if="daily.length > 1" :points="daily" :height="200" />
			<div v-else class="empty">历史数据不足</div>
			<div class="chart-legend">
				<span><i style="background:#0a7cff"></i>上行</span>
				<span><i style="background:#2f9e44"></i>下行</span>
			</div>
		</div>
		<div class="ds-card">
			<h3>每日明细</h3>
			<table class="tbl">
				<thead><tr><th>日期</th><th>上行</th><th>下行</th><th>合计</th></tr></thead>
				<tbody>
					<tr v-for="d in daily.slice().reverse()" :key="d.date">
						<td>{{ d.date }}<span v-if="d.isToday" class="tag ok" style="margin-left:6px">今天</span></td>
						<td>{{ fmtB(d.up) }}</td><td>{{ fmtB(d.down) }}</td><td>{{ fmtB(d.total) }}</td>
					</tr>
				</tbody>
			</table>
		</div>
	</template>

	<template v-else>
		<div class="ds-card">
			<h3>终端流量排行 <span class="sub-text" style="font-weight:400">（今日）</span></h3>
			<StackBars v-if="topRows.length" :rows="topRows" :fmt="fmtB" :limit="10" />
			<div v-else class="empty">今天还没有流量记录</div>
			<div class="hint">来源 get_daily_top_users；条内蓝色为上行、绿色为下行</div>
		</div>
	</template>
</template>
