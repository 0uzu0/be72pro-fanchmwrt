<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { api, fmtB, fmtR, fmtUp, asArr } from '../api.js'
import AppIcon from '../components/AppIcon.vue'
import Modal from '../components/Modal.vue'
import Tabs from '../components/Tabs.vue'
import AreaChart from '../components/AreaChart.vue'
import Donut from '../components/Donut.vue'

const rows = ref([]), appMap = ref({}), err = ref('')
const q = ref(''), onlyOnline = ref(false)
const sel = ref(null), tab = ref('basic')
const detail = ref({ daily: [], cats: [], topApps: [] })
// 家长控制详情（vendor 终端详情里的同名页签）：{ status, af, mf, appfilter[], macfilter[] }
const pc = ref({ status: '', af: 0, mf: 0, appfilter: [], macfilter: [] })
const PC_TEXT = { mac_blocked: '命中上网黑名单', app_limited: '受应用过滤限制', unlimited: '未受管控' }
const renameOpen = ref(false), renameVal = ref('')
let timer

async function load() {
	try {
		const [u, d] = await Promise.all([api.users(), api.dashboard().catch(() => null)])
		rows.value = asArr(u && (u.list || u.users))
		const m = {}
		const list = asArr(d && d.active_app && d.active_app.list)
		for (const a of list) {
			if (!a || !a.mac) continue
			const e = m[a.mac] || (m[a.mac] = { apps: [], urls: [] })
			if (a.name && !e.apps.includes(a.name)) e.apps.push(a.name)
			if (a.domain && !e.urls.includes(a.domain)) e.urls.push(a.domain)
		}
		appMap.value = m
		err.value = ''
	} catch (e) { err.value = '加载失败：' + e.message }
}

const list = computed(() => {
	const kw = q.value.trim().toLowerCase()
	return rows.value.filter((u) => {
		if (onlyOnline.value && !isOnline(u)) return false
		if (!kw) return true
		return [u.nickname, u.hostname, u.mac, u.ip].some((v) => String(v || '').toLowerCase().includes(kw))
	})
})
const isOnline = (u) => u.online === true || u.online === 1 || u.status === 1 || u.is_online === 1
const appsOf = (u) => (appMap.value[u.mac] || {}).apps || []
const urlOf = (u) => ((appMap.value[u.mac] || {}).urls || [])[0] || '--'
const today = (u) => (Number(u.today_up_bytes) || 0) + (Number(u.today_down_bytes) || 0)

// 家长控制详情里的展示辅助（字段口径来自 fwxd 的 get_parental_control_detail）
const pcApps = (r) => {
	const names = asArr(r && r.app_list).map((a) => (a && (a.name || a.id)) || '').filter(Boolean)
	if (!names.length) return '全部应用'
	return names.length > 6 ? names.slice(0, 6).join('、') + ' 等 ' + names.length + ' 个' : names.join('、')
}
const pcTime = (r) => {
	const t = asArr(r && r.time_rules)
	if (!t.length) return '全天'
	return t.map((x) => (x.start_time || '?') + '-' + (x.end_time || '?')).join('，')
}
const pcToday = (r) => !!(r && r.today_status && Number(r.today_status.effective_today))
const pcType = (r) => (r && r.match_type === 'blacklist'
	? '上网黑名单'
	: (Number(r && r.mode) === 2 ? '指定设备' : '所有设备'))

function open(u) {
	sel.value = u; tab.value = 'basic'
	detail.value = { daily: [], cats: [], topApps: [] }
	pc.value = { status: '', af: 0, mf: 0, appfilter: [], macfilter: [] }
	api.parentalDetail(u.mac).then((r) => {
		pc.value = {
			status: (r && (r.pc_status || r.pc_status_key)) || '',
			af: Number(r && r.af_whitelist) || 0,
			mf: Number(r && r.mf_whitelist) || 0,
			appfilter: asArr(r && r.appfilter_rules),
			macfilter: asArr(r && r.macfilter_rules),
		}
	}).catch(() => { /* 家长控制不可用不影响其它页签 */ })
	api.userDaily(u.mac).then((r) => {
		const l = asArr(r && r.list)
		const todayRow = l[0] || {}
		const cs = todayRow.category_seconds || {}
		const CAT = { game: '游戏', video: '视频', chat: '聊天', shopping: '购物', music: '音乐' }
		detail.value = {
			daily: l.slice(0, 30).reverse().map((x, i) => ({
				label: x.date_str || x.date || String(i + 1),
				up: Number(x.up_bytes) || 0,
				down: Number(x.down_bytes) || 0,
			})),
			cats: Object.keys(cs).map((k) => ({ name: CAT[k] || k, value: Number(cs[k]) || 0 })).filter((x) => x.value > 0),
			topApps: todayRow.top_apps || [],
			today: todayRow,
		}
	}).catch(() => {})
}

function openRename(u) {
	sel.value = u; renameVal.value = u.nickname || u.hostname || ''; renameOpen.value = true
}
async function doRename() {
	try {
		await api.rename(sel.value.mac, renameVal.value.trim())
		renameOpen.value = false
		await load()
	} catch (e) { err.value = '保存失败：' + e.message }
}

onMounted(() => { load(); timer = setInterval(load, 5000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>

	<div class="filter-bar">
		<input v-model="q" class="inp" placeholder="搜索 昵称 / 主机名 / MAC / IP" style="max-width:280px" />
		<label class="chk"><input v-model="onlyOnline" type="checkbox" />只看在线</label>
		<span class="sp"></span>
		<span class="sub-text">共 {{ list.length }} 台</span>
	</div>

	<div class="ds-card">
		<table class="tbl">
			<thead>
				<tr>
					<th>设备信息</th><th>IP地址</th><th>上行速率</th><th>下行速率</th><th>今日流量</th>
					<th>常用APP</th><th>正在访问URL</th><th>在线状态</th><th>操作</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="u in list" :key="u.mac">
					<td>
						<div class="dev-nm">{{ u.nickname || u.hostname || '未知设备' }}</div>
						<div class="dev-mac">{{ u.mac }}</div>
					</td>
					<td class="mono">{{ u.ip || '--' }}</td>
					<td>{{ fmtR(u.up_rate) }}</td>
					<td>{{ fmtR(u.down_rate) }}</td>
					<td>{{ today(u) ? fmtB(today(u)) : '--' }}</td>
					<td>
						<div v-if="appsOf(u).length" class="icon-strip">
							<AppIcon v-for="n in appsOf(u).slice(0, 5)" :key="n" :name="n" :size="20" :radius="6" />
						</div>
						<span v-else class="sub-text">--</span>
					</td>
					<td class="mono ell">{{ urlOf(u) }}</td>
					<td>
						<span class="tag" :class="isOnline(u) ? 'ok' : ''">{{ isOnline(u) ? '在线' : '离线' }}</span>
					</td>
					<td class="ops">
						<button class="btn ghost sm" @click="open(u)">详情</button>
						<button class="btn ghost sm" @click="openRename(u)">编辑</button>
					</td>
				</tr>
			</tbody>
		</table>
		<div v-if="!list.length" class="empty">没有匹配的终端</div>
	</div>

	<Modal :open="!!sel && !renameOpen" :title="'终端详情 ' + (sel?.mac || '')" :width="760" @close="sel = null">
		<Tabs v-model="tab" :tabs="[
			{ id: 'basic', label: '基本信息' },
			{ id: 'app', label: 'APP统计' },
			{ id: 'flow', label: '近30天流量' },
			{ id: 'top', label: '今日常用APP' },
			{ id: 'pc', label: '家长控制' },
		]" />

		<div v-if="tab === 'basic'" class="tab-pane">
			<div class="mini-kv">
				<span>MAC</span><b class="mono">{{ sel?.mac }}</b>
				<span>IP</span><b class="mono">{{ sel?.ip || '--' }}</b>
				<span>昵称</span><b>{{ sel?.nickname || '--' }}</b>
				<span>主机名</span><b>{{ sel?.hostname || '--' }}</b>
				<span>状态</span><b>{{ isOnline(sel) ? '在线' : '离线' }}</b>
				<span>上行 / 下行</span><b>{{ fmtR(sel?.up_rate) }} / {{ fmtR(sel?.down_rate) }}</b>
				<span>今日流量</span><b>{{ today(sel || {}) ? fmtB(today(sel)) : '--' }}</b>
				<span>在线时长</span><b>{{ fmtUp(sel?.online_duration || sel?.online_time) }}</b>
			</div>
		</div>

		<div v-else-if="tab === 'app'" class="tab-pane">
			<Donut v-if="detail.cats.length" :items="detail.cats" />
			<div v-else class="empty">今日暂无 APP 分类时长</div>
			<div class="hint">来源：get_user_daily_summary 的 category_seconds（fwxd 只提供五类聚合）</div>
		</div>

		<div v-else-if="tab === 'flow'" class="tab-pane">
			<AreaChart v-if="detail.daily.length > 1" :points="detail.daily" :height="180" />
			<div v-else class="empty">流量记录不足两天</div>
			<div class="hint">官方该页为「今日 24 小时」；fwxd 无终端级逐小时接口，此处用近 30 天日流量代替</div>
		</div>

		<div v-else-if="tab === 'top'" class="tab-pane">
			<table class="tbl">
				<thead><tr><th>应用</th><th>时长</th></tr></thead>
				<tbody>
					<tr v-for="a in detail.topApps" :key="a.appid || a.name">
						<td><AppIcon :name="a.name" :size="20" :radius="6" /> {{ a.name }}</td>
						<td>{{ fmtUp(a.seconds) }}</td>
					</tr>
				</tbody>
			</table>
			<div v-if="!detail.topApps.length" class="empty">今日暂无应用时长</div>
		</div>
		<div v-else-if="tab === 'pc'" class="tab-pane">
			<div class="mini-kv">
				<span>管控状态</span>
				<b :class="pc.status === 'unlimited' || !pc.status ? 'net-ok' : 'net-bad'">{{ PC_TEXT[pc.status] || '未知' }}</b>
				<span>应用过滤白名单</span><b>{{ pc.af ? '在名单内（不受应用过滤限制）' : '不在' }}</b>
				<span>MAC 过滤白名单</span><b>{{ pc.mf ? '在名单内（不受 MAC 过滤限制）' : '不在' }}</b>
			</div>

			<h3 style="margin:16px 0 8px">应用过滤规则 <span class="tag">{{ pc.appfilter.length }} 条</span></h3>
			<table class="tbl">
				<thead><tr><th>规则</th><th>生效对象</th><th>受限应用</th><th>时段</th><th>今天</th></tr></thead>
				<tbody>
					<tr v-for="r in pc.appfilter" :key="'a' + r.rule_id">
						<td>{{ r.rule_name || ('#' + r.rule_id) }}</td>
						<td>{{ Number(r.mode) === 2 ? '指定设备' : '所有设备' }}</td>
						<td class="ell" style="max-width:220px">{{ pcApps(r) }}</td>
						<td class="mono">{{ pcTime(r) }}</td>
						<td><span class="tag" :class="pcToday(r) ? 'ok' : ''">{{ pcToday(r) ? '生效中' : '不在时段' }}</span></td>
					</tr>
					<tr v-if="!pc.appfilter.length"><td colspan="5" class="empty">没有命中该终端的应用过滤规则</td></tr>
				</tbody>
			</table>

			<h3 style="margin:16px 0 8px">MAC 过滤规则 <span class="tag">{{ pc.macfilter.length }} 条</span></h3>
			<table class="tbl">
				<thead><tr><th>规则</th><th>类型</th><th>时段</th><th>今天</th></tr></thead>
				<tbody>
					<tr v-for="r in pc.macfilter" :key="'m' + r.rule_id + (r.match_type || '')">
						<td>{{ r.rule_name || ('#' + r.rule_id) }}</td>
						<td>{{ pcType(r) }}</td>
						<td class="mono">{{ r.match_type === 'blacklist' ? '全天' : pcTime(r) }}</td>
						<td><span class="tag" :class="r.match_type === 'blacklist' || pcToday(r) ? 'bad' : ''">{{ r.match_type === 'blacklist' ? '已断网' : (pcToday(r) ? '生效中' : '不在时段') }}</span></td>
					</tr>
					<tr v-if="!pc.macfilter.length"><td colspan="4" class="empty">没有命中该终端的 MAC 过滤或黑名单规则</td></tr>
				</tbody>
			</table>

			<div class="hint">数据来自 get_parental_control_detail：fwxd 从 uci 规则实时聚合，24.10 没有家长控制缓存，所以看到的就是当前生效的配置。</div>
		</div>
	</Modal>

	<Modal :open="renameOpen" title="编辑终端名称" :width="420" @close="renameOpen = false">
		<div class="form-grid">
			<label>名称</label>
			<input v-model="renameVal" class="inp" placeholder="例如 客厅电视" />
		</div>
		<div class="hint">名称仅用于展示，不会影响设备本身</div>
		<template #footer>
			<button class="btn ghost" @click="renameOpen = false">取消</button>
			<button class="btn" @click="doRename">保存</button>
		</template>
	</Modal>
</template>
