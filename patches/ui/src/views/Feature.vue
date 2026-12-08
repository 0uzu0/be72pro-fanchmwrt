<script setup>
import { ref, onMounted } from 'vue'
import { api, asArr } from '../api.js'
import Tabs from '../components/Tabs.vue'
import AppIcon from '../components/AppIcon.vue'

const tab = ref('basic')
const tabs = [
	{ id: 'basic', label: '基本信息' },
	{ id: 'online', label: '在线更新' },
	{ id: 'custom', label: '自定义应用' },
]
const f = ref(null), err = ref(''), msg = ref('')
const classes = ref([]), openClass = ref(0)
const classApps = ref([])

async function loadBasic() {
	try {
		const [info, cls] = await Promise.all([api.feature(), api.featureClassList()])
		f.value = info
		classApps.value = asArr(cls && cls.class_list)
	} catch (e) { err.value = '加载失败：' + e.message }
}

// ---- 自定义应用 ----
const apps = ref([]), classOpts = ref([]), showEditor = ref(false), editing = ref(-1)
const draft = ref(newApp())
const MAC_PORT = /^(\d{1,5})(-(\d{1,5}))?$/

function newApp() {
	return { appid: 0, class_id: 0, name: '', features: [{ protocol: 'tcp', dest_port: '', domain: '', uri: '', payload: [] }] }
}
function clone(o) { return JSON.parse(JSON.stringify(o)) }
const classText = (id) => {
	const c = classOpts.value.find(x => Number(x.class_id) === Number(id))
	return c ? c.class_name : ('分类 ' + id)
}
async function loadCustom() {
	err.value = ''
	try {
		const [d, cs] = await Promise.all([api.customFeatures(), api.customClasses()])
		apps.value = asArr(d && d.app_list)
		const list = asArr(cs && cs.class_list)
		classOpts.value = list
		if (!draft.value.class_id && list.length) draft.value.class_id = list[0].class_id
	} catch (e) { err.value = '加载失败：' + e.message }
}
function addApp() {
	editing.value = -1
	draft.value = newApp()
	if (classOpts.value.length) draft.value.class_id = classOpts.value[0].class_id
	showEditor.value = true
}
function editApp(i) { editing.value = i; draft.value = clone(apps.value[i]); showEditor.value = true }
function delApp(i) { apps.value.splice(i, 1) }
function addFeature() { draft.value.features.push({ protocol: 'tcp', dest_port: '', domain: '', uri: '', payload: [] }) }
function delFeature(i) { draft.value.features.splice(i, 1) }
function addPayload(feat) { feat.payload.push({ position: 0, value: '' }) }
function delPayload(feat, i) { feat.payload.splice(i, 1) }
function validate(d) {
	if (!d.name.trim() || d.name.length > 63) return '应用名不能为空且不超过 63 字符'
	if (!d.class_id) return '请选择分类'
	if (d.features.length < 1 || d.features.length > 16) return '每个应用需 1-16 条特征'
	for (const fe of d.features) {
		if (fe.dest_port) {
			const m = String(fe.dest_port).match(MAC_PORT)
			if (!m || Number(m[1]) < 1 || Number(m[1]) > 65535 || (m[3] && (Number(m[3]) < 1 || Number(m[3]) > 65535)))
				return '端口需在 1-65535 范围内（支持起止区间）'
		}
		if (fe.domain && fe.domain.length > 31) return '域名不超过 31 字符'
		if (fe.uri && fe.uri.length > 63) return 'URI 不超过 63 字符'
		if (fe.payload.length > 15) return '每条特征最多 15 个载荷'
		for (const p of fe.payload) {
			const n = Number(p.position)
			if (!Number.isInteger(n) || !/^-?\d+$/.test(String(p.position))) return '载荷位置必须是整数'
			const hex = String(p.value || '').replace(/\s+/g, '')
			if (!/^([0-9a-fA-F]{2})+$/.test(hex)) return '载荷值必须是成对的十六进制字节'
		}
	}
	return ''
}
function saveApp() {
	const v = validate(draft.value)
	if (v) { err.value = v; return }
	const d = clone(draft.value)
	d.appid = Number(d.appid) || 0
	d.class_id = Number(d.class_id)
	if (editing.value < 0) apps.value.push(d)
	else apps.value[editing.value] = d
	showEditor.value = false
}
async function saveAll() {
	err.value = ''; msg.value = ''
	if (apps.value.length > 64) { err.value = '最多支持 64 个自定义应用'; return }
	try {
		const r = await api.customSave(apps.value)
		if (r && (r.saved === 1 || r.reloaded === 0)) msg.value = '配置已保存，但内核重载失败，请检查日志'
		else msg.value = '已保存并重载内核'
		await loadCustom()
	} catch (e) { err.value = '保存失败：' + e.message }
}
function changeTab(t) {
	tab.value = t
	if (t === 'custom') loadCustom()
}
onMounted(loadBasic)
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok">{{ msg }}</div>
	<Tabs :tabs="tabs" :model-value="tab" @update:model-value="changeTab" />

	<!-- 基本信息 -->
	<div v-if="tab === 'basic'" class="ds-grid">
		<div class="ds-card">
			<h3>特征库信息</h3>
			<div class="kv"><span>版本</span><b>v{{ f?.version || '--' }}</b></div>
			<div class="kv"><span>已加载特征</span><b>{{ f?.feature_count ?? f?.count ?? '--' }} 条</b></div>
			<div class="kv"><span>库内特征数</span><b>{{ f?.count ?? '--' }} 条</b></div>
			<div class="kv"><span>数据源</span><b class="mono">/etc/fwxd/feature.cfg</b></div>
		</div>
		<div class="ds-card">
			<h3>应用分类 <span class="tag">{{ classApps.length }} 类</span></h3>
			<p class="hint">点击分类展开可识别的应用；图标为本地生成，不依赖外网。</p>
			<div class="accordion">
				<div v-for="(c, i) in classApps" :key="i" class="acc-head" @click="openClass = openClass === i ? -1 : i">
					<AppIcon :name="c.name" :size="22" />
					<b>{{ c.name }}</b>
					<span class="tag">{{ (c.app_list || []).length }} 应用</span>
					<span class="chev">{{ openClass === i ? '▾' : '▸' }}</span>
				</div>
				<div v-if="openClass >= 0 && classApps[openClass]" class="acc-body icon-grid">
					<div v-for="(a, j) in classApps[openClass].app_list || []" :key="j" class="icon-cell" :title="a">
						<AppIcon :name="String(a).split(',')[1] || String(a)" :size="26" />
						<span class="icon-nm">{{ String(a).split(',')[1] || String(a) }}</span>
					</div>
				</div>
			</div>
		</div>
	</div>

	<!-- 在线更新 -->
	<div v-else-if="tab === 'online'" class="ds-card">
		<h3>在线更新</h3>
		<p class="hint">当前固件未提供在线更新接口（需要 token、语言包与远端更新服务），此功能不可用。特征库随固件更新发布。</p>
	</div>

	<!-- 自定义应用 -->
	<div v-else class="ds-card">
		<div style="display:flex;justify-content:space-between;align-items:center">
			<h3>自定义应用 <span class="tag">{{ apps.length }} / 64</span></h3>
			<div style="display:flex;gap:9px">
				<button class="btn" @click="addApp">新建应用</button>
				<button class="btn" @click="saveAll">保存并重载</button>
			</div>
		</div>
		<p class="hint">自定义应用保存后立即下发内核。每应用最多 16 条特征，每条特征最多 15 个载荷。</p>

		<div v-if="showEditor" class="form-grid" style="margin:12px 0;padding:14px;border:1px solid var(--line);border-radius:10px">
			<label>应用名称<input class="inp" v-model="draft.name" maxlength="63" placeholder="例如：内网监控"></label>
			<label>分类<select class="inp" v-model="draft.class_id"><option v-for="c in classOpts" :key="c.class_id" :value="c.class_id">{{ c.class_name }}</option></select></label>
			<label>应用 ID（0=自动分配）<input class="inp" v-model.number="draft.appid" type="number" min="0"></label>
			<div style="grid-column:1/-1">
				<div style="display:flex;justify-content:space-between;align-items:center">
					<b>识别特征（{{ draft.features.length }} / 16）</b>
					<button class="btn sm ghost" @click="addFeature" :disabled="draft.features.length >= 16">+ 特征</button>
				</div>
				<div v-for="(fe, fi) in draft.features" :key="fi" class="feature-box">
					<div class="form-grid">
						<label>协议<select class="inp" v-model="fe.protocol"><option>tcp</option><option>udp</option></select></label>
						<label>目的端口<input class="inp" v-model="fe.dest_port" placeholder="80 或 8000-9000（留空不限）"></label>
						<label>域名<input class="inp" v-model="fe.domain" maxlength="31" placeholder="留空不限"></label>
						<label>URI<input class="inp" v-model="fe.uri" maxlength="63" placeholder="留空不限"></label>
					</div>
					<div style="margin-top:8px">
						<span>载荷特征（{{ fe.payload.length }} / 15）：</span>
						<div v-for="(p, pi) in fe.payload" :key="pi" class="inline-form" style="margin-top:5px">
							<input class="inp" v-model.number="p.position" type="number" placeholder="位置" style="width:120px">
							<input class="inp" v-model="p.value" placeholder="十六进制，如 16 03 01">
							<button class="btn sm danger" @click="delPayload(fe, pi)">删除</button>
						</div>
						<button class="btn sm ghost" style="margin-top:6px" @click="addPayload(fe)" :disabled="fe.payload.length >= 15">+ 载荷</button>
					</div>
					<button class="btn sm danger" style="margin-top:8px" @click="delFeature(fi)" :disabled="draft.features.length <= 1">删除该特征</button>
				</div>
			</div>
			<div style="grid-column:1/-1;display:flex;gap:9px">
				<button class="btn" @click="saveApp">确定</button>
				<button class="btn ghost" @click="showEditor = false">取消</button>
			</div>
		</div>

		<table class="tbl">
			<thead><tr><th>应用</th><th>分类</th><th>ID</th><th>特征数</th><th></th></tr></thead>
			<tbody>
				<tr v-for="(a, i) in apps" :key="i">
					<td><span class="inline-icon"><AppIcon :name="a.name" :size="20" /> {{ a.name }}</span></td>
					<td>{{ classText(a.class_id) }}</td>
					<td class="mono">{{ a.appid }}</td>
					<td>{{ (a.features || []).length }}</td>
					<td><button class="btn sm ghost" @click="editApp(i)">编辑</button>
						<button class="btn sm danger" @click="delApp(i)">删除</button></td>
				</tr>
				<tr v-if="!apps.length"><td colspan="5" class="empty">暂无自定义应用</td></tr>
			</tbody>
		</table>
	</div>
</template>
