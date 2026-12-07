<script setup>
import { ref, computed, onMounted } from 'vue'
import { api, fmtB, fmtUp } from '../api.js'
import Tabs from '../components/Tabs.vue'
import Pager from '../components/Pager.vue'

const tab = ref('records')
const cfg = ref({}), err = ref(''), msg = ref('')
const recs = ref([]), mac = ref(''), from = ref(''), to = ref('')
const page = ref(1), size = 15, total = ref(0), pages = ref(1)
const loading = ref(false)

async function loadCfg() {
	try { cfg.value = await api.recordBase(); err.value = '' } catch (e) { err.value = '加载失败：' + e.message }
}
const ts = (v) => {
	if (!v) return 0
	const n = new Date(v).getTime()
	return isNaN(n) ? 0 : Math.floor(n / 1000)
}
async function loadRecs() {
	loading.value = true
	try {
		const r = await api.userRecords({
			mac: mac.value.trim(), start_time: ts(from.value), end_time: ts(to.value),
			page: page.value, page_size: size,
		})
		recs.value = Array.isArray(r && r.list) ? r.list : []
		total.value = Number(r && r.total_num) || 0
		pages.value = Number(r && r.total_page) || 1
		err.value = ''
	} catch (e) { err.value = '记录加载失败：' + e.message } finally { loading.value = false }
}
function search() { page.value = 1; loadRecs() }
function reset() { mac.value = ''; from.value = ''; to.value = ''; search() }
async function clean() {
	if (!window.confirm('确定清空所有历史记录吗？此操作不可恢复。')) return
	try { await api.cleanRecords(); msg.value = '数据已清空'; loadCfg(); loadRecs() }
	catch (e) { err.value = '清空失败：' + e.message }
}
async function save() {
	try {
		const c = cfg.value
		await api.setRecordBase({
			enable: c.enable ? 1 : 0,
			record_time: Number(c.record_time) || 0,
			app_valid_time: Number(c.app_valid_time) || 0,
			history_data_size: String(c.history_data_size || '1'),
			history_data_path: c.history_data_path || '',
			base_data_path: c.base_data_path || ''
		})
		msg.value = '已保存'
		await loadCfg()
	} catch (e) { err.value = '保存失败：' + e.message }
}

const pageRows = computed(() => recs.value)

const evName = (r) => {
	// 后端 action：1=上线 / 0=下线（tmp/up/fwx_ubus.c:4242）
	const v = r.action
	if (Number(v) === 1) return { t: r.action_str || '终端上线', ok: true }
	if (Number(v) === 0) return { t: r.action_str || '终端下线', ok: false }
	return { t: r.action_str || '--', ok: true }
}
const recApps = (r) => {
	const a = r.recent_apps || r.apps || r.app_names
	if (!a) return '--'
	if (Array.isArray(a)) return a.map(x => (x && typeof x === 'object') ? (x.name || x.app_name || x.app || '') : x).filter(Boolean).join('、') || '--'
	return a
}

onMounted(() => { loadCfg(); loadRecs() })
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok" style="margin-bottom:10px">{{ msg }}</div>

	<Tabs v-model="tab" :tabs="[
		{ id: 'records', label: '终端记录', badge: total || undefined },
		{ id: 'setting', label: '记录设置' },
	]" />

	<template v-if="tab === 'records'">
		<div class="filter-bar">
			<input v-model="mac" class="inp" placeholder="MAC 地址" style="max-width:180px" />
			<input v-model="from" class="inp" type="datetime-local" />
			<span class="sub-text">至</span>
			<input v-model="to" class="inp" type="datetime-local" />
			<button class="btn" @click="search">查询</button>
			<button class="btn ghost" @click="reset">重置</button>
			<span class="sp"></span>
			<span class="sub-text">共 {{ total }} 条</span>
		</div>
		<div class="ds-card">
			<table class="tbl">
				<thead>
					<tr><th>时间</th><th>事件</th><th>用户信息</th><th>上传流量</th><th>下载流量</th><th>在线时长</th><th>活跃时长</th><th>最近应用</th></tr>
				</thead>
				<tbody>
					<tr v-for="(r, i) in pageRows" :key="r.timestamp || r.mac + i">
						<td class="mono">{{ r.time_str || '--' }}</td>
						<td><span class="tag" :class="evName(r).ok ? 'ok' : 'bad'">{{ evName(r).t }}</span></td>
						<td>
							<div class="dev-nm">{{ r.nickname || r.hostname || '未知设备' }}</div>
							<div class="dev-mac">{{ r.mac }}</div>
						</td>
						<td>{{ Number(r.action) === 1 ? '-' : fmtB(r.up_bytes) }}</td>
						<td>{{ Number(r.action) === 1 ? '-' : fmtB(r.down_bytes) }}</td>
						<td>{{ Number(r.action) === 1 ? '-' : fmtUp(r.online_duration) }}</td>
						<td>{{ Number(r.action) === 1 ? '-' : fmtUp(r.active_duration) }}</td>
						<td class="ell" style="max-width:220px">{{ recApps(r) }}</td>
					</tr>
				</tbody>
			</table>
			<div v-if="!pageRows.length" class="empty">{{ loading ? '加载中…' : '暂无终端记录' }}</div>
			<Pager v-if="pages > 1" :page="page" :pages="pages" :total="total" unit="条" @change="(p) => { page = p; loadRecs() }" />
			<div class="hint">MAC 与日期区间在服务端筛选；与官方「终端记录」一致。</div>
		</div>
	</template>

	<template v-else>
		<div class="ds-col2">
			<div class="ds-card">
				<h3>记录设置</h3>
				<div class="form-grid">
					<label>记录开关</label>
					<label class="switch"><input type="checkbox" v-model="cfg.enable" /><span class="sl"></span></label>
					<label>记录保存时长</label>
					<select v-model="cfg.record_time" class="inp">
						<option v-for="n in [1,2,3,4,5,6,7,10,15,30]" :key="n" :value="n">{{ n }} 天</option>
					</select>
					<label>应用最短时长(秒)</label>
					<input v-model="cfg.app_valid_time" class="inp" type="number" />
					<label>历史数据大小(MB)</label>
					<input v-model="cfg.history_data_size" class="inp" type="number" min="1" max="1024" />
					<label>基础数据路径</label>
					<input v-model="cfg.base_data_path" class="inp" />
					<label>历史数据路径</label>
					<input v-model="cfg.history_data_path" class="inp" />
				</div>
				<div style="margin-top:13px"><button class="btn" @click="save">保存设置</button></div>
			</div>
			<div class="ds-card">
				<h3>数据维护</h3>
				<div class="kv"><span>已用数据</span><span>{{ cfg?.status?.data_size ?? '--' }} {{ cfg?.status?.data_size_unit || '' }}</span></div>
				<div class="kv"><span>历史路径</span><span class="mono">{{ cfg?.history_data_path || '--' }}</span></div>
				<div class="kv"><span>审计状态</span><span class="tag" :class="cfg?.enable ? 'ok' : ''">{{ cfg?.enable ? '记录中' : '已停止' }}</span></div>
				<div style="margin-top:13px"><button class="btn danger" @click="clean">清空历史数据</button></div>
				<div class="hint">审计开启时内核硬件加速钩子自动让位（rule_manager 每 10 秒同步），保证统计准确、过滤生效；关闭后恢复硬件满速转发。</div>
			</div>
		</div>
	</template>
</template>
