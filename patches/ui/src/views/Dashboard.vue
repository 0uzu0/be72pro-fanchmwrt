<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { api, fmtB, fmtR, fmtUp } from '../api.js'
import AreaChart from '../components/AreaChart.vue'
import Donut from '../components/Donut.vue'
import RingGauge from '../components/RingGauge.vue'
import StackBars from '../components/StackBars.vue'
import AppIcon from '../components/AppIcon.vue'

const d = ref(null), hourly = ref([]), topUsers = ref([]), cats = ref([])
const rate = ref({ up: 0, down: 0 }), err = ref('')
let timer, catTimer, prev = null

const ss = computed(() => (d.value && d.value.system_status) || {})
const flow = computed(() => ss.value.flow || (d.value && d.value.flow) || {})
const ns = computed(() => (d.value && d.value.network_status) || {})
const online = computed(() => Number(ns.value.internet) === 1)
const conns = computed(() => d.value ? (d.value.connections ?? ss.value.connections ?? '--') : '--')
const todayBytes = computed(() => (Number(flow.value.today_up) || 0) + (Number(flow.value.today_down) || 0))
const memPct = computed(() => {
	const t = Number(ss.value.total_mem) || 0, u = Number(ss.value.used_mem) || 0
	return t ? (u / t) * 100 : 0
})
const apps = computed(() => {
	const list = (d.value && d.value.active_app && d.value.active_app.list) || []
	const seen = new Map()
	for (const a of list) if (a && a.name && !seen.has(a.name)) seen.set(a.name, a)
	return Array.from(seen.values())
})
const hosts = computed(() => (d.value && d.value.active_host && d.value.active_host.list) || [])
const ports = computed(() => ns.value.port_status || [])

const chartPoints = computed(() => {
	const arr = (hourly.value || []).map((x) => ({
		label: String(x.hour) + ':00',
		up: Number((x.traffic || {}).up_bytes) || 0,
		down: Number((x.traffic || {}).down_bytes) || 0,
	}))
	return arr.length ? arr : [{ label: '0:00', up: 0, down: 0 }]
})
const hasTraffic = computed(() => (hourly.value || []).some((x) => {
	const t = x.traffic || {}
	return (Number(t.up_bytes) || 0) + (Number(t.down_bytes) || 0) > 0
}))
const topRows = computed(() => (topUsers.value || []).map((u) => {
	const down = Number(u.down_bytes) || 0
	const up = Number(u.up_bytes) || Math.max(0, (Number(u.total_bytes) || 0) - down)
	return { name: u.nickname || u.hostname || u.mac || '未知', up, down }
}))
const catItems = computed(() => cats.value.filter((c) => c.value > 0))

async function load() {
	try {
		const [c, t, tr] = await Promise.all([
			api.dashboard(), api.dailyTopUsers(), api.trafficStats(1).catch(() => null),
		])
		d.value = c
		topUsers.value = (t && t.users) || []
		if (tr) hourly.value = tr.hourly_traffic || []
		const up = Number(flow.value.today_up) || 0, down = Number(flow.value.today_down) || 0
		const now = Date.now()
		if (prev) {
			const dt = (now - prev.t) / 1000
			if (dt >= 1) rate.value = {
				up: Math.max(0, (up - prev.up) / dt),
				down: Math.max(0, (down - prev.down) / dt),
			}
		}
		prev = { t: now, up, down }
		err.value = ''
	} catch (e) { err.value = '加载失败：' + e.message }
}

// 应用时长分布：fwxd 没有 per-app 分类接口，用今日流量 Top5 终端的 30 天汇总里的
// category_seconds 聚合（真实数据、抽样口径，页面上写明）。
const CAT_NAME = { game: '游戏', video: '视频', chat: '聊天', shopping: '购物', music: '音乐' }
async function loadCats() {
	const top = topUsers.value.slice(0, 5).filter((u) => u.mac)
	if (!top.length) { cats.value = []; return }
	const sum = {}
	await Promise.all(top.map(async (u) => {
		try {
			const r = await api.userDaily(u.mac)
			const today = ((r && r.list) || [])[0] || {}
			const cs = today.category_seconds || {}
			for (const k of Object.keys(cs)) sum[k] = (sum[k] || 0) + (Number(cs[k]) || 0)
		} catch (e) {}
	}))
	cats.value = Object.keys(sum).sort((a, b) => sum[b] - sum[a])
		.map((k) => ({ name: CAT_NAME[k] || k, value: sum[k] }))
}

onMounted(async () => {
	await load()
	catTimer = setInterval(loadCats, 60000)
	loadCats()
	timer = setInterval(load, 5000)
})
onUnmounted(() => { clearInterval(timer); clearInterval(catTimer) })
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>

	<div class="ds-grid kpi-row">
		<div class="ds-card">
			<div class="kpi-label">联网状态</div>
			<div class="kpi" :style="{ color: online ? 'var(--ok)' : 'var(--bad)' }">{{ online ? '已联网' : '未联网' }}</div>
			<div class="sub-text">{{ ns.wan && ns.wan.ip ? 'WAN ' + ns.wan.ip : '无 WAN 地址' }}</div>
		</div>
		<div class="ds-card">
			<div class="kpi-label">在线APP</div>
			<div class="kpi">{{ apps.length }}</div>
			<div class="sub-text">活跃连接 {{ (d?.active_app?.list || []).length }} 条</div>
		</div>
		<div class="ds-card">
			<div class="kpi-label">在线用户</div>
			<div class="kpi">{{ ss.client_num ?? '--' }}</div>
			<div class="sub-text">端口 {{ ports.length }} 个</div>
		</div>
		<div class="ds-card">
			<div class="kpi-label">连接数</div>
			<div class="kpi">{{ conns }}</div>
			<div class="sub-text">内核 DPI 会话</div>
		</div>
		<div class="ds-card">
			<div class="kpi-label">今日流量</div>
			<div class="kpi">{{ fmtB(todayBytes) }}</div>
			<div class="sub-text">↑ {{ fmtB(flow.today_up) }} · ↓ {{ fmtB(flow.today_down) }}</div>
		</div>
	</div>

	<div class="split-2">
		<div class="ds-card">
			<h3>流量统计（wan）</h3>
			<AreaChart v-if="hasTraffic" :points="chartPoints" :height="170" />
			<div v-else class="empty">今日暂无流量记录</div>
			<div class="chart-legend">
				<span><i style="background:#3b82f6"></i>上传</span>
				<span><i style="background:#22c55e"></i>下载</span>
				<span class="sp"></span>
				<span>上传 {{ fmtR(rate.up) }}</span>
				<span>下载 {{ fmtR(rate.down) }}</span>
			</div>
		</div>
		<div class="ds-card">
			<h3>系统信息</h3>
			<div class="mini-kv"><span>设备型号</span><b>{{ d?.model || '--' }}</b></div>
			<div class="mini-kv"><span>固件版本</span><b>{{ d?.fwx_version || '--' }}</b></div>
			<div class="mini-kv"><span>内核版本</span><b>{{ d?.kernel_version || '--' }}</b></div>
			<div class="mini-kv"><span>运行时间</span><b>{{ fmtUp(ss.uptime) }}</b></div>
			<div class="mini-kv"><span>工作模式</span><b>{{ Number(ns.work_mode) === 1 ? '旁路' : '网关' }}</b></div>
		</div>
	</div>

	<div class="split-2">
		<div class="ds-card">
			<h3>活跃APP <span class="tag">{{ apps.length }}</span></h3>
			<div v-if="!apps.length" class="empty">当前没有识别到应用流量</div>
			<div class="icon-grid">
				<div v-for="a in apps" :key="a.name" class="icon-cell">
					<AppIcon :name="a.name" :size="30" />
					<span class="icon-nm">{{ a.name }}</span>
				</div>
			</div>
			<div class="hint">来自内核 DPI 实时连接；图标按应用名首字母着色（固件内无应用图标库）</div>
		</div>
		<div class="ds-card">
			<h3>运行状态</h3>
			<div class="ring-row">
				<RingGauge :value="Number(ss.cpu) || 0" sub="CPU" />
				<RingGauge :value="memPct" sub="内存" color="#22c55e" />
				<div class="stat-inline">
					<div>内存 <b>{{ fmtB((Number(ss.used_mem) || 0) * 1024) }}</b> / {{ fmtB((Number(ss.total_mem) || 0) * 1024) }}</div>
					<div>CPU 温度 <b>{{ ss.cpu_temp ?? '--' }}℃</b></div>
					<div>WIFI 温度 <b>{{ ss.wifi_temp ?? '--' }}℃</b></div>
				</div>
			</div>
		</div>
	</div>

	<div class="split-2">
		<div class="ds-card">
			<h3>APP使用时长分布</h3>
			<Donut v-if="catItems.length" :items="catItems" />
			<div v-else class="empty">暂无分类时长数据（需终端有 APP 统计记录）</div>
			<div class="hint">fwxd 无全站 per-app 接口，此处为今日流量 Top5 终端的分类时长汇总</div>
		</div>
		<div class="ds-card">
			<h3>网络</h3>
			<div class="mini-kv"><span>WAN IP</span><b>{{ ns.wan?.ip || '--' }}</b></div>
			<div class="mini-kv"><span>网关</span><b>{{ ns.wan?.gateway || '--' }}</b></div>
			<div class="mini-kv"><span>DNS</span><b>{{ (ns.wan?.dns || []).join(' / ') || '--' }}</b></div>
			<div class="mini-kv"><span>联网</span>
				<b :class="online ? 'dot-ok' : 'dot-bad'">{{ online ? '正常' : '断开' }}</b></div>
			<div class="port-tags">
				<span v-for="p in ports" :key="p.name || p.port" class="tag" :class="p.carrier ? 'ok' : ''">
					{{ p.name || p.port }}{{ p.speed ? ' ' + p.speed : '' }}
				</span>
			</div>
		</div>
	</div>

	<div class="split-2">
		<div class="ds-card">
			<h3>用户流量 Top8</h3>
			<StackBars :rows="topRows" :fmt="fmtB" :limit="8" />
		</div>
		<div class="ds-card">
			<h3>活跃URL</h3>
			<div v-if="!hosts.length" class="empty">暂无访问记录</div>
			<div v-for="h in hosts.slice(0, 8)" :key="(h.name || '') + (h.url || '')" class="url-row">
				<AppIcon :name="h.name || h.hostname || '?'" :size="20" :radius="6" />
				<span class="url-nm">{{ h.nickname || h.hostname || h.name || '--' }}</span>
				<span class="url-v">{{ h.url || '--' }}</span>
			</div>
		</div>
	</div>
</template>
