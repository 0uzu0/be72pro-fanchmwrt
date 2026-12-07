<script setup>
import { computed } from 'vue'

const p = defineProps({
	rows: { type: Array, default: () => [] },   // [{ name, up, down }]
	fmt: { type: Function, default: v => String(v) },
	max: { type: Number, default: 0 },
	limit: { type: Number, default: 8 },
})

const list = computed(() => p.rows.slice(0, p.limit))
const maxV = computed(() => p.max || Math.max(1, ...p.rows.map(r => (Number(r.up) || 0) + (Number(r.down) || 0))))
const w = v => Math.max(0, Math.min(100, ((Number(v) || 0) / maxV.value) * 100))
</script>

<template>
	<div class="sbars">
		<div v-for="r in list" :key="r.name" class="sbar">
			<div class="sbar-nm" :title="r.name">{{ r.name }}</div>
			<div class="sbar-track">
				<div class="up" :style="{ width: w(r.up) + '%' }"></div>
				<div class="down" :style="{ width: w(r.down) + '%' }"></div>
			</div>
			<div class="sbar-v">{{ fmt((Number(r.up) || 0) + (Number(r.down) || 0)) }}</div>
		</div>
		<div v-if="!list.length" class="empty">暂无数据</div>
	</div>
</template>
