<script setup>
import { ref, onMounted } from 'vue'
import { api, asArr } from '../api.js'
import Tabs from '../components/Tabs.vue'
import Pager from '../components/Pager.vue'

const tab = ref('record')
const list = ref([]), page = ref(1), pages = ref(1), total = ref(0)
const mfList = ref([]), mac = ref(''), mfMac = ref('')
const err = ref(''), msg = ref('')
const MAC = /^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/
const tabs = [
	{ id: 'record', label: '记录白名单' },
	{ id: 'macfilter', label: 'MAC 过滤白名单' },
]

async function load() {
	err.value = ''
	try {
		const r = await api.whitelist({ page: page.value, page_size: 20 })
		list.value = asArr(r && r.list)
		pages.value = Number(r && r.total_page) || 1
		total.value = Number(r && r.total_num) || list.value.length
	} catch (e) { err.value = '加载失败：' + e.message }
}
async function loadMf() {
	err.value = ''
	try {
		const r = await api.macWhitelist()
		mfList.value = asArr(r && r.list)
	} catch (e) { err.value = '加载失败：' + e.message }
}
async function add() {
	const m = mac.value.trim()
	if (!MAC.test(m)) { err.value = 'MAC 格式不对'; return }
	try {
		await api.addWhitelist(m)
		mac.value = ''; msg.value = '已加入记录白名单'
		if (page.value > 1) page.value = 1
		await load()
	} catch (e) { err.value = '操作失败：' + e.message }
}
async function del(m) {
	if (!confirm('移出记录白名单：' + m + '?')) return
	try { await api.delWhitelist(m); await load() } catch (e) { err.value = '操作失败：' + e.message }
}
async function addMf() {
	const m = mfMac.value.trim()
	if (!MAC.test(m)) { err.value = 'MAC 格式不对'; return }
	try { await api.addMacWhitelist(m); mfMac.value = ''; msg.value = '已加入 MAC 白名单'; await loadMf() }
	catch (e) { err.value = '操作失败：' + e.message }
}
async function delMf(m) {
	if (!confirm('移出 MAC 白名单：' + m + '?')) return
	try { await api.delMacWhitelist(m); await loadMf() } catch (e) { err.value = '操作失败：' + e.message }
}
function changePage(p) { page.value = p; load() }
onMounted(() => { load(); loadMf() })
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok">{{ msg }}</div>
	<Tabs v-model="tab" :tabs="tabs" />

	<div v-if="tab === 'record'" class="ds-card">
		<h3>记录白名单 <span class="tag">{{ total }} 台</span></h3>
		<p class="hint">白名单设备只记录联网行为，不产生审计明细；最多 256 台。</p>
		<div class="inline-form">
			<input class="inp" v-model="mac" placeholder="aa:bb:cc:dd:ee:ff">
			<button class="btn" @click="add">加入白名单</button>
		</div>
		<table class="tbl">
			<thead><tr><th>MAC</th><th>昵称</th><th>主机名</th><th></th></tr></thead>
			<tbody>
				<tr v-for="x in list" :key="x.mac || x">
					<td class="mono">{{ x.mac || x }}</td>
					<td>{{ x.nickname || '--' }}</td>
					<td>{{ x.hostname || '--' }}</td>
					<td><button class="btn sm danger" @click="del(x.mac || x)">移出</button></td>
				</tr>
				<tr v-if="!list.length"><td colspan="4" class="empty">白名单为空</td></tr>
			</tbody>
		</table>
		<Pager :page="page" :pages="pages" :total="total" unit="台" @change="changePage" />
	</div>

	<div v-else class="ds-card">
		<h3>MAC 过滤白名单 <span class="tag">{{ mfList.length }} 台</span></h3>
		<p class="hint">白名单设备不受 MAC 过滤规则限制。</p>
		<div class="inline-form">
			<input class="inp" v-model="mfMac" placeholder="aa:bb:cc:dd:ee:ff">
			<button class="btn" @click="addMf">加入白名单</button>
			<button class="btn ghost" @click="loadMf">刷新</button>
		</div>
		<table class="tbl">
			<thead><tr><th>MAC</th><th>设备</th><th></th></tr></thead>
			<tbody>
				<tr v-for="x in mfList" :key="x.mac || x">
					<td class="mono">{{ x.mac || x }}</td>
					<td>{{ x.hostname || x.nickname || '--' }}</td>
					<td><button class="btn sm danger" @click="delMf(x.mac || x)">移出</button></td>
				</tr>
				<tr v-if="!mfList.length"><td colspan="3" class="empty">白名单为空</td></tr>
			</tbody>
		</table>
	</div>
</template>
