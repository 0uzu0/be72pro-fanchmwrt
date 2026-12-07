<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { api, fmtB, fmtR, fmtUp } from '../api.js'
import AppIcon from '../components/AppIcon.vue'
import Modal from '../components/Modal.vue'
import Tabs from '../components/Tabs.vue'
import AreaChart from '../components/AreaChart.vue'
import Donut from '../components/Donut.vue'

const rows = ref([]), appMap = ref({}), err = ref('')
const q = ref(''), onlyOnline = ref(false)
const sel = ref(null), tab = ref('basic')
const detail = ref({ daily: [], cats: [], topApps: [] })
const renameOpen = ref(false), renameVal = ref('')
let timer

async function load() {
	try {
		const [u, d] = await Promise.all([api.users(), api.dashboard().catch(() => null)])
		rows.value = (u && (u.list || u.users)) || []
		const m = {}
		const list = (d && d.active_app && d.active_app.list) || []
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

function open(u) {
	sel.value = u; tab.value = 'basic'
	detail.value = { daily: [], cats: [], topApps: [] }
	api.userDaily(u.mac).then((r) => {
		const l = (r && r.list) || []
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

		<div v-else class="tab-pane">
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
