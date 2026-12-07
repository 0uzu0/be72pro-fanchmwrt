<script setup>
import { computed } from 'vue'
import { PALETTE } from './palette.js'

const p = defineProps({
	items: { type: Array, default: () => [] },      // [{ name, value }]
	size: { type: Number, default: 148 },
	thickness: { type: Number, default: 16 },
})

const total = computed(() => p.items.reduce((s, x) => s + (Number(x.value) || 0), 0))
const segs = computed(() => {
	let off = 0
	return p.items
		.filter(x => Number(x.value) > 0)
		.map((x, i) => {
			const len = total.value ? (Number(x.value) / total.value) * 100 : 0
			const seg = { len, off, color: x.color || PALETTE[i % PALETTE.length], name: x.name, value: Number(x.value) }
			off += len
			return seg
		})
})
const pct = v => (total.value ? Math.round((v / total.value) * 100) : 0)
</script>

<template>
	<div class="donut">
		<svg :width="size" :height="size" viewBox="0 0 100 100" role="img">
			<circle cx="50" cy="50" :r="44" fill="none" stroke="var(--panel2)" :stroke-width="thickness / size * 100" />
			<circle v-for="s in segs" :key="s.name" cx="50" cy="50" :r="44" fill="none"
				:stroke="s.color" :stroke-width="thickness / size * 100"
				path-length="100" :stroke-dasharray="`${s.len} ${100 - s.len}`" :stroke-dashoffset="-s.off"
				transform="rotate(-90 50 50)" />
		</svg>
		<div class="donut-legend">
			<div v-for="s in segs" :key="s.name" class="donut-row">
				<i :style="{ background: s.color }"></i>
				<span class="nm">{{ s.name }}</span>
				<span class="pc">{{ pct(s.value) }}%</span>
			</div>
			<div v-if="!segs.length" class="empty">暂无数据</div>
		</div>
	</div>
</template>
