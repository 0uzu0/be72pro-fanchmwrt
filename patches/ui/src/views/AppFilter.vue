<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { api } from '../api.js'

const rules = ref([]), live = ref([]), err = ref(''), msg = ref('')
let timer

async function load() {
	try {
		const [r, c] = await Promise.all([api.appRules(), api.dashboard()])
		rules.value = (r && r.list) || []
		const seen = {}
		live.value = ((c && c.active_app && c.active_app.list) || []).filter(a => {
			if (!a.name || seen[a.name]) return false
			seen[a.name] = 1; return true
		}).slice(0, 8)
		err.value = ''
	} catch (e) { err.value = '加载失败：' + e.message }
}
async function block(a) {
	try {
		await api.addAppRule(a.id, 0)
		msg.value = '已对「' + a.name + '」下拒绝规则'
		await load()
	} catch (e) { err.value = '操作失败：' + e.message }
}
onMounted(() => { load(); timer = setInterval(load, 8000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok" style="margin-bottom:10px">{{ msg }}</div>
	<div class="ds-col2">
		<div class="ds-card">
			<h3>过滤规则 <span class="tag">{{ rules.length }} 条</span></h3>
			<table class="tbl">
				<thead><tr><th>ID</th><th>应用</th><th>动作</th></tr></thead>
				<tbody>
					<tr v-for="r in rules" :key="r.id"><td>{{ r.id }}</td><td>{{ r.app_name || r.name || ('应用 ' + r.app_id) }}</td><td>拒绝</td></tr>
					<tr v-if="!rules.length"><td colspan="3" class="empty">还没有过滤规则</td></tr>
				</tbody>
			</table>
		</div>
		<div class="ds-card">
			<h3>活跃应用（一键禁止）</h3>
			<div v-if="!live.length" class="empty">当前无活跃连接</div>
			<div v-for="a in live" :key="a.id" style="display:flex;gap:10px;align-items:center;padding:5px 0">
				<span class="tag">{{ (a.name || '?').slice(0, 1) }}</span>
				<div style="flex:1;min-width:0">
					<div>{{ a.name }}</div>
					<div class="sub-text" style="margin:0">{{ a.domain || a.mac }}</div>
				</div>
				<button class="btn sm danger" @click="block(a)">禁止</button>
			</div>
		</div>
	</div>
</template>
