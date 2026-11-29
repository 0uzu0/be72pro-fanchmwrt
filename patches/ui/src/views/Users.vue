<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { api, fmtB, fmtR } from '../api.js'

const list = ref([]), err = ref(''), kw = ref(''), filter = ref('all')
const editing = ref(''), editName = ref('')
let timer

async function load() {
	try {
		const r = await api.users({ flag: 3, page: 1, page_size: 200 })
		list.value = (r && r.list) || []
		err.value = ''
	} catch (e) { err.value = '加载失败：' + e.message }
}
const rows = computed(() => list.value.filter(u => {
	const on = Number(u.online) === 1
	if (filter.value === 'online' && !on) return false
	if (filter.value === 'offline' && on) return false
	if (!kw.value) return true
	const hay = ((u.nickname || '') + (u.hostname || '') + (u.ip || '') + (u.mac || '')).toLowerCase()
	return hay.includes(kw.value.toLowerCase())
}))

function startEdit(u) { editing.value = u.mac; editName.value = u.nickname || u.hostname || '' }
async function saveEdit(u) {
	try {
		await api.rename(u.mac, editName.value.trim())
		const target = list.value.find(x => x.mac === u.mac)
		if (target) target.nickname = editName.value.trim()
		editing.value = ''
	} catch (e) { err.value = '改名失败：' + e.message }
}
onMounted(() => { load(); timer = setInterval(load, 10000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div class="ds-card" style="margin-bottom:13px">
		<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
			<input class="inp" style="max-width:260px" v-model="kw" placeholder="搜索名称 / IP / MAC">
			<button class="btn sm" :class="{ ghost: filter !== 'all' }" @click="filter = 'all'">全部</button>
			<button class="btn sm" :class="{ ghost: filter !== 'online' }" @click="filter = 'online'">在线</button>
			<button class="btn sm" :class="{ ghost: filter !== 'offline' }" @click="filter = 'offline'">离线</button>
			<span class="sub-text" style="margin:0">共 {{ rows.length }} 台</span>
		</div>
	</div>
	<div class="ds-card">
		<table class="tbl">
			<thead><tr><th>设备</th><th>IP</th><th>状态</th><th>实时速率</th><th>今日流量</th><th></th></tr></thead>
			<tbody>
				<tr v-for="u in rows" :key="u.mac">
					<td>
						<input v-if="editing === u.mac" class="inp" style="max-width:160px" v-model="editName"
							@keyup.enter="saveEdit(u)" @keyup.esc="editing = ''" autofocus>
						<span v-else>{{ u.nickname || u.hostname || u.mac }}</span>
						<div class="sub-text" style="margin:0">{{ u.mac }}</div>
					</td>
					<td>{{ u.ip || '--' }}</td>
					<td><span class="tag" :class="{ ok: Number(u.online)===1 }">{{ Number(u.online)===1 ? '在线' : '离线' }}</span></td>
					<td>↓{{ fmtR(u.down_rate) }}<div class="sub-text" style="margin:0">↑{{ fmtR(u.up_rate) }}</div></td>
					<td>↓{{ fmtB(u.today_down_bytes) }}<div class="sub-text" style="margin:0">↑{{ fmtB(u.today_up_bytes) }}</div></td>
					<td>
						<button v-if="editing !== u.mac" class="btn sm ghost" @click="startEdit(u)">改名</button>
						<button v-else class="btn sm" @click="saveEdit(u)">保存</button>
					</td>
				</tr>
				<tr v-if="!rows.length"><td colspan="6" class="empty">没有匹配的设备</td></tr>
			</tbody>
		</table>
	</div>
</template>
