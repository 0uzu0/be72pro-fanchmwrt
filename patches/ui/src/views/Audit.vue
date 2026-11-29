<script setup>
import { ref, onMounted } from 'vue'
import { api } from '../api.js'

const cfg = ref(null), err = ref(''), msg = ref('')
async function load() {
	try { cfg.value = await api.recordBase(); err.value = '' } catch (e) { err.value = '加载失败：' + e.message }
}
async function save() {
	try {
		const c = cfg.value
		await api.setRecordBase({
			enable: c.enable ? 1 : 0,
			app_valid_time: Number(c.app_valid_time) || 0,
			base_data_path: c.base_data_path || '',
			history_data_path: c.history_data_path || ''
		})
		msg.value = '已保存'
		await load()
	} catch (e) { err.value = '保存失败：' + e.message }
}
onMounted(load)
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok" style="margin-bottom:10px">{{ msg }}</div>
	<div class="ds-col2">
		<div class="ds-card">
			<h3>记录设置</h3>
			<div class="form-grid">
				<label>记录开关</label>
				<label class="switch"><input type="checkbox" v-model="cfg.enable"><span class="sl"></span></label>
				<label>应用最短时长(秒)</label>
				<input class="inp" type="number" v-model="cfg.app_valid_time">
				<label>基础数据路径</label>
				<input class="inp" v-model="cfg.base_data_path">
				<label>历史数据路径</label>
				<input class="inp" v-model="cfg.history_data_path">
			</div>
			<div style="margin-top:13px"><button class="btn" @click="save">保存设置</button></div>
		</div>
		<div class="ds-card">
			<h3>数据维护</h3>
			<div class="kv"><span>已用数据</span><span>{{ cfg?.status?.data_size ?? '--' }} {{ cfg?.status?.data_size_unit || '' }}</span></div>
			<div class="kv"><span>历史路径</span><span>{{ cfg?.history_data_path || '--' }}</span></div>
			<div class="kv"><span>审计状态</span><span :class="['tag', cfg?.enable ? 'ok' : '']">{{ cfg?.enable ? '记录中' : '已停止' }}</span></div>
			<div class="hint">审计开启时内核硬件加速钩子会自动让位（rule_manager 每 10 秒同步），保证统计准确、过滤生效；关闭后恢复硬件满速转发。</div>
		</div>
	</div>
</template>
