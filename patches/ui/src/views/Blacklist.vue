<script setup>
import { ref, onMounted } from 'vue'
import { api, asArr } from '../api.js'
import Tabs from '../components/Tabs.vue'

const tab = ref('blacklist')
const list = ref([]), mac = ref(''), err = ref(''), msg = ref('')
const rules = ref([]), showForm = ref(false), editing = ref(null)
const form = ref({ name: '', mode: 1, user_mac: '', time_mode: 1, time_limit: '', flow_limit: '' })
const MAC = /^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/
const tabs = [
	{ id: 'blacklist', label: '上网黑名单' },
	{ id: 'rules', label: 'MAC 过滤规则' },
	{ id: 'adv', label: '高级设置' },
]
// MAC 过滤的总开关（vendor 的 macfilter/advance 页只有这一个开关，接口 set_mac_filter_adv）
const adv = ref({ enable: 0 })

async function load() {
	err.value = ''
	try {
		const r = await api.blacklist()
		list.value = asArr(r && r.list)
	} catch (e) { err.value = '加载失败：' + e.message }
}
async function loadRules() {
	err.value = ''
	try {
		const r = await api.macRules()
		rules.value = (r && r.list) || (Array.isArray(r) ? r : [])
	} catch (e) { err.value = '加载失败：' + e.message }
}
async function add() {
	const m = mac.value.trim()
	if (!MAC.test(m)) { err.value = 'MAC 格式不对'; return }
	try { await api.addBlacklist(m); mac.value = ''; msg.value = '已加入黑名单'; await load() }
	catch (e) { err.value = '操作失败：' + e.message }
}
async function del(m) {
	if (!confirm('移出黑名单：' + m + '?')) return
	try { await api.delBlacklist(m); await load() } catch (e) { err.value = '操作失败：' + e.message }
}
function reset() {
	editing.value = null
	form.value = { name: '', mode: 1, user_mac: '', time_mode: 1, time_limit: '', flow_limit: '' }
}
function edit(r) {
	editing.value = r
	form.value = {
		name: r.name || '', mode: Number(r.mode) || 1, user_mac: r.user_mac || '',
		time_mode: Number(r.time_mode) || 1, time_limit: r.time_limit || '', flow_limit: r.flow_limit || '',
	}
	showForm.value = true
}
function payload() {
	const f = form.value
	const p = {
		name: f.name.trim(), mode: Number(f.mode), user_mac: f.user_mac.trim(),
		time_mode: Number(f.time_mode), time_limit: f.time_limit, flow_limit: f.flow_limit,
	}
	if (editing.value) p.id = editing.value.id
	return p
}
async function save() {
	if (!form.value.name.trim()) { err.value = '请填写规则名称'; return }
	if (form.value.user_mac && !MAC.test(form.value.user_mac.trim())) { err.value = 'MAC 格式不对'; return }
	showForm.value = false
	try {
		if (editing.value) await api.macRuleUpdate(payload())
		else await api.macRuleAdd(payload())
		msg.value = '已保存规则'; reset(); await loadRules()
	} catch (e) { err.value = '保存失败：' + e.message }
}
async function delRule(id) {
	if (!confirm('删除规则 #' + id + '?')) return
	try { await api.macRuleDel(id); await loadRules() } catch (e) { err.value = '删除失败：' + e.message }
}
const modeText = (r) => Number(r.mode) === 1 ? '禁止上网' : '限制速度'
const timeText = (r) => {
	const tm = Number(r.time_mode) || 1
	if (tm === 2) return '限时 ' + (r.time_limit || '--')
	if (tm === 3) return '限流 ' + (r.flow_limit || '--')
	return '按时间段'
}
async function loadAdv() {
	try {
		const r = await api.macFilterAdv()
		adv.value = { enable: Number(r && r.enable) || 0 }
	} catch (e) { /* 接口不可用时不挡黑名单页 */ }
}
async function saveAdv(on) {
	try {
		await api.setMacFilterAdv(on)
		adv.value = { enable: on ? 1 : 0 }
		msg.value = on ? 'MAC 过滤已启用' : 'MAC 过滤已停用'
	} catch (e) { err.value = '保存失败：' + e.message }
}
function changeTab(t) {
	tab.value = t
	if (t === 'rules') loadRules()
	else if (t === 'adv') loadAdv()
	else load()
}
onMounted(load)
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok">{{ msg }}</div>
	<Tabs :tabs="tabs" :model-value="tab" @update:model-value="changeTab" />

	<div v-if="tab === 'blacklist'" class="ds-card">
		<h3>上网黑名单 <span class="tag">{{ list.length }} 台</span></h3>
		<p class="hint">黑名单设备立即断网，可在终端列表一键加入。</p>
		<div class="inline-form">
			<input class="inp" v-model="mac" placeholder="aa:bb:cc:dd:ee:ff">
			<button class="btn" @click="add">加入黑名单</button>
		</div>
		<table class="tbl">
			<thead><tr><th>设备</th><th>MAC</th><th>昵称</th><th></th></tr></thead>
			<tbody>
				<tr v-for="x in list" :key="x.mac || x">
					<td>{{ x.hostname || '--' }}</td>
					<td class="mono">{{ x.mac || x }}</td>
					<td>{{ x.nickname || '--' }}</td>
					<td><button class="btn sm danger" @click="del(x.mac || x)">移出</button></td>
				</tr>
				<tr v-if="!list.length"><td colspan="4" class="empty">黑名单为空</td></tr>
			</tbody>
		</table>
	</div>

		<div v-else-if="tab === 'adv'" class="ds-card">
		<h3>高级设置</h3>
		<div class="form-grid">
			<label>启用 MAC 过滤</label>
			<label class="switch">
				<input type="checkbox" :checked="adv.enable === 1" @change="saveAdv($event.target.checked)" />
				<span class="sl"></span>
			</label>
		</div>
		<div class="hint">
			对应 vendor「MAC 过滤 › 高级设置」里的唯一开关（set_mac_filter_adv）。关闭后规则与黑名单仍保留，只是不再下发内核。
		</div>
	</div>

<div v-else class="ds-card">
		<div style="display:flex;justify-content:space-between;align-items:center">
			<h3>MAC 过滤规则 <span class="tag">{{ rules.length }} 条</span></h3>
			<button class="btn" @click="reset(); showForm = true">新建规则</button>
		</div>
		<div v-if="showForm" class="form-grid" style="margin:12px 0">
			<label>规则名称<input class="inp" v-model="form.name" placeholder="例如：禁止夜间上网"></label>
			<label>模式<select class="inp" v-model.number="form.mode"><option :value="1">禁止上网</option><option :value="2">限制速度</option></select></label>
			<label>生效终端 MAC（留空=全部）<input class="inp" v-model="form.user_mac" placeholder="留空生效于所有终端"></label>
			<label>限制方式<select class="inp" v-model.number="form.time_mode"><option :value="1">按时间段</option><option :value="2">限时</option><option :value="3">限流</option></select></label>
			<label v-if="form.time_mode === 2">时长上限（分钟）<input class="inp" v-model="form.time_limit" placeholder="例如：120"></label>
			<label v-if="form.time_mode === 3">流量上限（MB）<input class="inp" v-model="form.flow_limit" placeholder="例如：500"></label>
			<div style="grid-column:1/-1;display:flex;gap:9px">
				<button class="btn" @click="save">保存</button>
				<button class="btn ghost" @click="showForm = false">取消</button>
			</div>
		</div>
		<table class="tbl">
			<thead><tr><th>ID</th><th>名称</th><th>模式</th><th>终端</th><th>限制</th><th></th></tr></thead>
			<tbody>
				<tr v-for="r in rules" :key="r.id">
					<td class="mono">#{{ r.id }}</td>
					<td>{{ r.name || '--' }}</td>
					<td>{{ modeText(r) }}</td>
					<td class="mono">{{ r.user_mac || '全部' }}</td>
					<td>{{ timeText(r) }}</td>
					<td><button class="btn sm ghost" @click="edit(r)">编辑</button>
						<button class="btn sm danger" @click="delRule(r.id)">删除</button></td>
				</tr>
				<tr v-if="!rules.length"><td colspan="6" class="empty">暂无过滤规则</td></tr>
			</tbody>
		</table>
	</div>
</template>
