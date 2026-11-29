<script setup>
import { ref, onMounted } from 'vue'
import { api } from '../api.js'

const f = ref(null), err = ref('')
onMounted(async () => {
	try { f.value = await api.feature() } catch (e) { err.value = '加载失败：' + e.message }
})
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div class="ds-grid g3">
		<div class="ds-card"><div class="kpi-label">特征库版本</div><div class="kpi kpi-sm">{{ f?.version || '--' }}</div><div class="sub-text">/etc/fwxd/feature.cfg</div></div>
		<div class="ds-card"><div class="kpi-label">已加载特征</div><div class="kpi">{{ f?.feature_count ?? f?.count ?? '--' }}<small>条</small></div><div class="sub-text">内核实时计数</div></div>
		<div class="ds-card"><div class="kpi-label">支持应用</div><div class="kpi">{{ f?.app_count ?? '--' }}<small>个</small></div><div class="sub-text">DPI 可识别</div></div>
	</div>
</template>
