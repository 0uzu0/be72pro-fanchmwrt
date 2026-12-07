<script setup>
import { ref, onMounted } from 'vue'
import { api } from '../api.js'

const list = ref([]), mac = ref(''), err = ref('')
async function load() {
	try { const r = await api.whitelist(); list.value = (r && (r.list || (Array.isArray(r) ? r : []))) || []; err.value = '' }
	catch (e) { err.value = '加载失败：' + e.message }
}
async function add() {
	const m = mac.value.trim()
	if (!/^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(m)) { err.value = 'MAC 格式不对'; return }
	try { await api.addWhitelist(m); mac.value = ''; await load() } catch (e) { err.value = '操作失败：' + e.message }
}
async function del(m) {
	if (!confirm('移出白名单：' + m + '?')) return
	try { await api.delWhitelist(m); await load() } catch (e) { err.value = '操作失败：' + e.message }
}
onMounted(load)
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div class="ds-card">
		<h3>记录白名单 <span class="tag">{{ list.length }} 台</span></h3>
		<div class="hint" style="margin:0 0 12px">白名单设备只记录联网行为、不产生审计明细。</div>
		<div style="display:flex;gap:9px;margin-bottom:13px">
			<input class="inp" style="max-width:240px" v-model="mac" placeholder="aa:bb:cc:dd:ee:ff">
			<button class="btn" @click="add">加入白名单</button>
		</div>
		<table class="tbl">
			<thead><tr><th>MAC</th><th>备注</th><th></th></tr></thead>
			<tbody>
				<tr v-for="x in list" :key="x.mac || x">
					<td>{{ x.mac || x }}</td><td>{{ x.nickname || x.hostname || '' }}</td>
					<td><button class="btn sm danger" @click="del(x.mac || x)">移出</button></td>
				</tr>
				<tr v-if="!list.length"><td colspan="3" class="empty">白名单为空</td></tr>
			</tbody>
		</table>
	</div>
</template>
