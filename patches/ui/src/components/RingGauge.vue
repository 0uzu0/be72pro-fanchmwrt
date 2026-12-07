<script setup>
const p = defineProps({
	value: { type: Number, default: 0 },
	size: { type: Number, default: 84 },
	thickness: { type: Number, default: 9 },
	sub: { type: String, default: '' },
	color: { type: String, default: 'var(--accent)' },
})
const v = () => Math.max(0, Math.min(100, Number(p.value) || 0))
</script>

<template>
	<div class="ring" :style="{ width: size + 'px', height: size + 'px' }">
		<svg :width="size" :height="size" viewBox="0 0 100 100" role="img">
			<circle cx="50" cy="50" r="44" fill="none" stroke="var(--panel2)" :stroke-width="thickness / size * 100" />
			<circle cx="50" cy="50" r="44" fill="none" :stroke="color" :stroke-width="thickness / size * 100"
				stroke-linecap="round" path-length="100" :stroke-dasharray="`${v()} ${100 - v()}`"
				transform="rotate(-90 50 50)" />
		</svg>
		<div class="ring-txt">
			<b>{{ Math.round(v()) }}<small>%</small></b>
			<span v-if="sub">{{ sub }}</span>
		</div>
	</div>
</template>
