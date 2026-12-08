<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { api, compressAppIds, asArr } from '../api.js'
// <script setup> 里不 import 就只是「未知元素」：<Tabs> 会被当成原生标签渲染成空，
// 页签条整条消失（只剩默认 rules 页，切不到「活跃应用」），且控制台只有一条 warning。
import Tabs from '../components/Tabs.vue'

const tab = ref('rules')
const rules = ref([]), live = ref([]), users = ref([])
const err = ref(''), msg = ref('')
const name = ref(''), mode = ref(1), target = ref(''), filterQuic = ref(false)
const enabled = ref(true), showForm = ref(false), editing = ref(null)
const selectedApps = ref([])
// 白名单与「启用」开关（原本只在 vendor 的 appfilter/whitelist、appfilter/advance 两页里）
const wl = ref([]), wlMac = ref(''), adv = ref({ enable: 0 })
const weekdays = ref([1, 2, 3, 4, 5, 6, 0]), start = ref('00:00'), end = ref('23:59')
let timer

const WEEK = [['日', 0], ['一', 1], ['二', 2], ['三', 3], ['四', 4], ['五', 5], ['六', 6]]
const ruleApps = (r) => {
	const ids = (r && r.app_ids) || []
	return ids.map((x) => String(x)).join('、') || '全部应用'
}
const timeText = (r) => {
	const t = (r && r.time_rules) || []
	if (!t.length) return '全天'
	return t.map((x) => (x.start_time || '?') + '-' + (x.end_time || '?')).join('，')
}
const weekText = (r) => {
	const t = (r && r.time_rules) || []
	if (!t.length || !t[0].weekdays || !t[0].weekdays.length) return '每天'
	return t[0].weekdays.map((d) => '周' + WEEK[d][0]).join('')
}

async function load() {
	try {
		const [r, c, u] = await Promise.all([
			api.appRules(), api.dashboard(), api.users({ flag: 2, page: 1, page_size: 200 }),
		])
		rules.value = asArr(r && r.list)
		users.value = asArr(u && u.list)
		const seen = {}
		live.value = asArr(c && c.active_app && c.active_app.list).filter((a) => {
			if (!a.name || seen[a.name]) return false
			seen[a.name] = 1
			return true
		}).slice(0, 12)
		err.value = ''
	} catch (e) { err.value = '加载失败：' + e.message }
}

function edit(r) {
	editing.value = r
	name.value = r.name || ''
	mode.value = Number(r.mode) || 1
	target.value = mode.value === 2 ? (r.user_mac || '') : ''
	filterQuic.value = Number(r.filter_quic) === 1
	enabled.value = Number(r.enabled) !== 0
	const t = (r.time_rules && r.time_rules[0]) || {}
	weekdays.value = t.weekdays && t.weekdays.length ? t.weekdays.slice() : [0, 1, 2, 3, 4, 5, 6]
	start.value = t.start_time || '00:00'
	end.value = t.end_time || '23:59'
	// 后端 app_ids 是压缩字符串数组（如 ["1001-1005"]），这里展开成对象供多选控件显示
	const ids = (r.app_ids || []).map((x) => String(x))
	selectedApps.value = []
	ids.forEach((s) => {
		if (/^\d+$/.test(s)) {
			const id = parseInt(s, 10)
			const name = appOptions.value.find((a) => a.id === id)
			selectedApps.value.push({ id, name: name ? name.name : ('app' + id) })
		} else if (/^(\d+)-(\d+)$/.test(s)) {
			const m = s.match(/^(\d+)-(\d+)$/)
			for (let i = parseInt(m[1], 10); i <= parseInt(m[2], 10) && i <= parseInt(m[1], 10) + 30; i++) {
				const nm = appOptions.value.find((a) => a.id === i)
				selectedApps.value.push({ id: i, name: nm ? nm.name : ('app' + i) })
			}
		}
	})
	showForm.value = true
}
function reset() {
	editing.value = null
	name.value = ''; mode.value = 1; target.value = ''; filterQuic.value = false
	enabled.value = true; weekdays.value = [0, 1, 2, 3, 4, 5, 6]
	start.value = '00:00'; end.value = '23:59'
	selectedApps.value = []
}
function toggleDay(d) {
	const i = weekdays.value.indexOf(d)
	if (i >= 0) weekdays.value.splice(i, 1)
	else weekdays.value.push(d)
}
function payload(id) {
	return {
		id: id || 0,
		name: name.value.trim() || ('过滤规则 ' + (rules.value.length + 1)),
		mode: mode.value,
		user_mac: mode.value === 2 ? target.value.trim() : '',
		user_name: '',
		time_rules: [{ start_time: start.value, end_time: end.value, weekdays: weekdays.value.slice() }],
		app_ids: compressAppIds(selectedApps.value.map((a) => a.id)),
		enabled: enabled.value ? 1 : 0,
		filter_quic: filterQuic.value ? 1 : 0,
	}
}

async function save() {
	if (!selectedApps.value.length) { err.value = '请至少选择一个应用'; return }
	try {
		if (editing.value && editing.value.id) await api.updateAppRule(payload(editing.value.id))
		else await api.addAppRule(payload(0))
		msg.value = editing.value ? '规则已更新' : '规则已创建'
		showForm.value = false; reset(); await load()
	} catch (e) { err.value = '保存失败：' + e.message }
}
async function remove(r) {
	if (!window.confirm('删除规则「' + r.name + '」？')) return
	try { await api.delAppRule(r.id); await load() } catch (e) { err.value = '删除失败：' + e.message }
}
async function toggle(r, e) {
	try {
		await api.updateAppRule({
			id: r.id, name: r.name, mode: r.mode, user_mac: r.user_mac || '', user_name: r.user_name || '',
			time_rules: r.time_rules || [], app_ids: r.app_ids || [],
			enabled: e.target.checked ? 1 : 0, filter_quic: Number(r.filter_quic) || 0,
		})
		await load()
	} catch (e) { err.value = '操作失败：' + e.message; await load() }
}

const appOptions = ref([])
async function loadApps() {
	try {
		const r = await api.featureClassList()
		const out = []
		;((r && r.class_list) || []).forEach((c) => {
			;(c.app_list || []).forEach((s) => {
				const p = String(s).split(',')
				const id = parseInt(p[0], 10)
				if (id > 0 && !out.some((x) => x.id === id)) out.push({ id, name: p[1] || ('app' + id) })
			})
		})
		appOptions.value = out.slice(0, 300)
	} catch (e) { /* 特征库列表不可用时仍可手填 ID */ }
}

async function loadWhitelist() {
	try {
		const r = await api.appfilterWhitelist()
		wl.value = asArr(r && r.list)
	} catch (e) { /* 白名单接口不可用时不影响规则页 */ }
}

async function loadAdv() {
	try {
		const r = await api.appFilterAdv()
		adv.value = { enable: Number(r && r.enable) || 0 }
	} catch (e) { /* 同上 */ }
}

async function addWl() {
	const mac = wlMac.value.trim()
	if (!/^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(mac)) { err.value = "MAC 格式应为 AA:BB:CC:DD:EE:FF"; return }
	try {
		await api.addAppfilterWhitelist(mac)
		wlMac.value = ''
		msg.value = "已加入白名单"
		await loadWhitelist()
	} catch (e) { err.value = "添加失败：" + e.message }
}

async function delWl(mac) {
	if (!window.confirm("把 " + mac + " 移出白名单？")) return
	try {
		await api.delAppfilterWhitelist(mac)
		await loadWhitelist()
	} catch (e) { err.value = "删除失败：" + e.message }
}

async function saveAdv(on) {
	try {
		await api.setAppFilterAdv(on)
		adv.value = { enable: on ? 1 : 0 }
		msg.value = on ? "应用过滤已启用" : "应用过滤已停用"
	} catch (e) { err.value = "保存失败：" + e.message }
}

async function block(a) {
	reset()
	name.value = '拒绝 ' + (a.name || ('app' + a.id))
	selectedApps.value = [{ id: a.id, name: a.name }]
	showForm.value = true
	await save()
}

onMounted(() => { load(); loadApps(); loadWhitelist(); loadAdv(); timer = setInterval(load, 10000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok" style="margin-bottom:10px">{{ msg }}</div>

	<Tabs v-model="tab" :tabs="[
		{ id: 'rules', label: '过滤规则', badge: rules.length || undefined },
		{ id: 'whitelist', label: '白名单', badge: wl.length || undefined },
		{ id: 'adv', label: '高级设置' },
		{ id: 'live', label: '活跃应用' },
	]" />

	<template v-if="tab === 'rules'">
		<div class="filter-bar">
			<h3 style="margin:0">应用过滤</h3>
			<span class="sub-text">按应用拒绝指定终端的上网请求（规则上限 32 条）</span>
			<span class="sp"></span>
			<button class="btn" @click="reset(); showForm = true">+ 新建规则</button>
			<button class="btn ghost" @click="load">刷新</button>
		</div>

		<div v-if="showForm" class="ds-card" style="margin-bottom:14px">
			<h3>{{ editing ? '编辑规则' : '新建规则' }}</h3>
			<div class="form-grid">
				<label>规则名称</label><input v-model="name" class="inp" placeholder="给规则起个名字" />
				<label>生效对象</label>
				<select v-model="mode" class="inp">
					<option :value="1">所有终端</option>
					<option :value="2">指定终端</option>
				</select>
				<template v-if="mode === 2">
					<label>终端 MAC</label>
					<select v-model="target" class="inp">
						<option value="">请选择终端</option>
						<option v-for="u in users" :key="u.mac" :value="u.mac">
							{{ u.nickname || u.hostname || u.mac }} ({{ u.mac }})
						</option>
					</select>
				</template>
				<label>起始时间</label><input v-model="start" class="inp" type="time" />
				<label>结束时间</label><input v-model="end" class="inp" type="time" />
				<label>生效星期</label>
				<div class="week-pick">
					<button v-for="[n, v] in WEEK" :key="v" class="btn sm"
						:class="weekdays.indexOf(v) >= 0 ? '' : 'ghost'" @click="toggleDay(v)">周{{ n }}</button>
				</div>
				<label>过滤应用</label>
				<div class="app-pick">
					<span v-for="a in selectedApps" :key="a.id" class="tag ok">
						{{ a.name || a.id }} <b @click="selectedApps.splice(selectedApps.indexOf(a), 1)">×</b>
					</span>
					<select class="inp" style="max-width:260px" @change="if ($event.target.value) { const [id, nm] = $event.target.value.split('|'); if (!selectedApps.some(x => x.id === Number(id))) selectedApps.push({ id: Number(id), name: nm }); $event.target.value = '' }">
						<option value="">+ 选择应用</option>
						<option v-for="a in appOptions" :key="a.id" :value="a.id + '|' + a.name">{{ a.name }}</option>
					</select>
				</div>
				<label>QUIC 拦截</label>
				<label class="switch"><input type="checkbox" v-model="filterQuic" /><span class="sl"></span></label>
				<label>启用规则</label>
				<label class="switch"><input type="checkbox" v-model="enabled" /><span class="sl"></span></label>
			</div>
			<div style="margin-top:13px">
				<button class="btn" @click="save">保存</button>
				<button class="btn ghost" @click="showForm = false">取消</button>
			</div>
		</div>

		<div class="ds-card">
			<table class="tbl">
				<thead><tr><th>ID</th><th>规则名称</th><th>生效对象</th><th>应用</th><th>时间</th><th>星期</th><th>QUIC</th><th>启用</th><th></th></tr></thead>
				<tbody>
					<tr v-for="r in rules" :key="r.id">
						<td class="mono">{{ r.id }}</td>
						<td>{{ r.name }}</td>
						<td>{{ Number(r.mode) === 2 ? (r.user_name || r.user_mac || '指定终端') : '所有终端' }}</td>
						<td class="ell" style="max-width:220px">{{ ruleApps(r) }}</td>
						<td class="mono">{{ timeText(r) }}</td>
						<td>{{ weekText(r) }}</td>
						<td><span class="tag" :class="Number(r.filter_quic) ? 'ok' : ''">{{ Number(r.filter_quic) ? '开' : '关' }}</span></td>
						<td><label class="switch"><input type="checkbox" :checked="Number(r.enabled) !== 0" @change="toggle(r, $event)" /><span class="sl"></span></label></td>
						<td>
							<button class="btn sm ghost" @click="edit(r)">编辑</button>
							<button class="btn sm danger" @click="remove(r)">删除</button>
						</td>
					</tr>
					<tr v-if="!rules.length"><td colspan="9" class="empty">还没有过滤规则</td></tr>
				</tbody>
			</table>
		</div>
	</template>

	<template v-else-if="tab === 'whitelist'">
		<div class="ds-card">
			<h3>应用过滤白名单 <span class="tag">{{ wl.length }} 台</span></h3>
			<div class="hint" style="margin:0 0 12px">
				白名单里的终端不受应用过滤限制。这个页面原先只在 vendor 的「应用过滤 › 白名单」里，
				数据接口与那边相同（get/add/del_appfilter_whitelist）。
			</div>
			<div class="inline-form">
				<input class="inp" v-model="wlMac" placeholder="AA:BB:CC:DD:EE:FF" @keyup.enter="addWl" />
				<button class="btn" @click="addWl">加入白名单</button>
			</div>
			<table class="tbl">
				<thead><tr><th>MAC</th><th>备注</th><th></th></tr></thead>
				<tbody>
					<tr v-for="w in wl" :key="w.mac">
						<td class="mono">{{ w.mac }}</td>
						<td>{{ w.nickname || w.hostname || '--' }}</td>
						<td><button class="btn sm danger" @click="delWl(w.mac)">删除</button></td>
					</tr>
					<tr v-if="!wl.length"><td colspan="3" class="empty">白名单为空（所有终端都受规则限制）</td></tr>
				</tbody>
			</table>
		</div>
	</template>

	<template v-else-if="tab === 'adv'">
		<div class="ds-card">
			<h3>高级设置</h3>
			<div class="form-grid">
				<label>启用应用过滤</label>
				<label class="switch">
					<input type="checkbox" :checked="adv.enable === 1" @change="saveAdv($event.target.checked)" />
					<span class="sl"></span>
				</label>
			</div>
			<div class="hint">
				对应 vendor「应用过滤 › 高级设置」里的唯一开关（set_app_filter_adv）。关闭后规则仍保留，只是不再下发内核。
			</div>
		</div>
	</template>
	<template v-else>
		<div class="ds-card">
			<h3>当前活跃应用 <span class="tag">{{ live.length }} 个</span></h3>
			<div class="hint" style="margin:0 0 12px">一键为选中应用创建「拒绝所有终端」规则（全天生效）。</div>
			<div v-if="!live.length" class="empty">当前无活跃连接</div>
			<div v-for="a in live" :key="a.id" style="display:flex;gap:10px;align-items:center;padding:5px 0">
				<span class="tag">{{ (a.name || '?').slice(0, 1) }}</span>
				<div style="flex:1;min-width:0">
					<div>{{ a.name }}</div>
					<div class="sub-text" style="margin:0">{{ a.domain || a.mac }}</div>
				</div>
				<button class="btn sm danger" @click="block(a)">一键禁止</button>
			</div>
		</div>
	</template>
</template>
