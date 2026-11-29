<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { api, fmtB, fmtUp } from '../api.js'

const d = ref(null), hosts = ref([]), err = ref('')
let timer

async function load() {
	try {
		const [c, h] = await Promise.all([api.dashboard(), api.dailyTopUsers()])
		d.value = c
		hosts.value = (h && h.users) || []
		err.value = ''
	} catch (e) { err.value = '数据加载失败：' + e.message }
}
onMounted(() => { load(); timer = setInterval(load, 5000) })
onUnmounted(() => clearInterval(timer))

const sys = () => (d.value && d.value.system_status) || {}
const net = () => (d.value && d.value.network_status) || {}
const apps = () => ((d.value && d.value.active_app && d.value.active_app.list) || [])
const pct = () => { const s = sys(); return s.total_mem ? Math.round(s.used_mem * 100 / s.total_mem) : '--' }
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div class="ds-grid g4" style="margin-bottom:13px">
		<div class="ds-card">
			<div class="kpi-label">CPU 占用</div>
			<div class="kpi">{{ sys().cpu ?? '--' }}<small>%</small></div>
			<div class="sub-text">{{ sys().cpu_model_name }} · {{ sys().cpu_temp }}℃</div>
		</div>
		<div class="ds-card">
			<div class="kpi-label">内存占用</div>
			<div class="kpi">{{ pct() }}<small>%</small></div>
			<div class="sub-text">{{ ((sys().used_mem||0)/1024).toFixed(0) }} / {{ ((sys().total_mem||0)/1024).toFixed(0) }} MB</div>
		</div>
		<div class="ds-card">
			<div class="kpi-label">在线终端</div>
			<div class="kpi">{{ sys().client_num ?? '--' }}<small>台</small></div>
			<div class="sub-text">连接 {{ sys().connections || 0 }} 条</div>
		</div>
		<div class="ds-card">
			<div class="kpi-label">运行时长</div>
			<div class="kpi kpi-sm">{{ fmtUp(sys().uptime) }}</div>
			<div class="sub-text">今日 ↑{{ fmtB(sys().flow && sys().flow.today_up) }} / ↓{{ fmtB(sys().flow && sys().flow.today_down) }}</div>
		</div>
	</div>

	<div class="ds-col2" style="margin-bottom:13px">
		<div class="ds-card">
			<h3>网络状态</h3>
			<div class="kv"><span>WAN IP</span><span>{{ net().wan && net().wan.ip || '--' }}</span></div>
			<div class="kv"><span>WAN 状态</span><span :class="['tag', Number(net().internet)===1 ? 'ok' : 'bad']">{{ Number(net().internet)===1 ? '已连接' : '未连接' }}</span></div>
			<div class="kv"><span>DNS</span><span>{{ (net().wan && net().wan.dns || []).join(' / ') || '--' }}</span></div>
			<div class="kv"><span>工作模式</span><span>{{ Number(net().work_mode)===1 ? '旁路' : '网关' }}</span></div>
			<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:9px">
				<span v-for="p in (net().port_status||[])" :key="p.name" class="tag" :class="{ ok: Number(p.up)===1 }">
					{{ p.role==='wan' ? 'WAN' : p.name.toUpperCase() }}{{ Number(p.up)===1 ? ' ●' + (p.speed>=1000 ? p.speed/1000+'G' : p.speed+'M') : ' ○' }}
				</span>
			</div>
		</div>
		<div class="ds-card">
			<h3>活跃应用 <span class="sub-text" style="margin:0">{{ apps().length }} 个连接</span></h3>
			<div v-if="!apps().length" class="empty">当前无活跃连接</div>
			<div v-for="a in apps().slice(0,5)" :key="a.id + a.name" style="display:flex;gap:10px;align-items:center;padding:5px 0">
				<span class="tag">{{ (a.name||'?').slice(0,1) }}</span>
				<div style="min-width:0">
					<div>{{ a.name }}</div>
					<div class="sub-text" style="margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{{ a.domain || a.mac }}</div>
				</div>
			</div>
		</div>
	</div>

	<div class="ds-card">
		<h3>活跃主机（今日流量）</h3>
		<div v-if="!hosts.length" class="empty">今日暂无记录</div>
		<table v-else class="tbl">
			<thead><tr><th>设备</th><th>IP</th><th>今日上行</th><th>今日下行</th></tr></thead>
			<tbody>
				<tr v-for="h in hosts.slice(0,6)" :key="h.mac">
					<td>{{ h.nickname || h.hostname || h.mac }}</td>
					<td>{{ h.ip || '--' }}</td>
					<td>{{ fmtB(h.up_bytes) }}</td>
					<td>{{ fmtB(h.down_bytes) }}</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>
