<script setup>
import { ref, onMounted } from 'vue'
import { api } from '../api.js'

const list = ref([]), mac = ref(''), err = ref(''), msg = ref('')
async function load() {
	try { const r = await api.blacklist(); list.value = (r && r.list) || []; err.value = '' }
	catch (e) { err.value = '加载失败：' + e.message }
}
async function add() {
	const m = mac.value.trim()
	if (!/^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(m)) { err.value = 'MAC 格式不对'; return }
	try { await api.addBlacklist(m); mac.value = ''; msg.value = '已加入黑名单'; await load() }
	catch (e) { err.value = '操作失败：' + e.message }
}
async function del(m) {
	if (!confirm('移出黑名单：' + m + '?')) return
	try { await api.delBlacklist(m); await load() } catch (e) { err.value = '操作失败：' + e.message }
}
onMounted(load)
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div class="ds-card">
		<h3>上网黑名单 <span class="tag">{{ list.length }} 台</span></h3>
		<div class="hint" style="margin:0 0 12px">黑名单设备立即断网（规则 102），可在终端列表一键加入。</div>
		<div style="display:flex;gap:9px;margin-bottom:13px">
			<input class="inp" style="max-width:240px" v-model="mac" placeholder="aa:bb:cc:dd:ee:ff">
			<button class="btn" @click="add">加入黑名单</button>
			<span v-if="msg" class="tag ok">{{ msg }}</span>
		</div>
		<table class="tbl">
			<thead><tr><th>设备</th><th>MAC</th><th></th></tr></thead>
			<tbody>
				<tr v-for="x in list" :key="x.mac">
					<td>{{ x.hostname || x.nickname || '--' }}</td><td>{{ x.mac || x }}</td>
					<td><button class="btn sm danger" @click="del(x.mac || x)">移出</button></td>
				</tr>
				<tr v-if="!list.length"><td colspan="3" class="empty">黑名单为空</td></tr>
			</tbody>
		</table>
	</div>
</template>
