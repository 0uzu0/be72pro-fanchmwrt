<script setup>
import { computed } from 'vue'
import { hueOf } from './palette.js'

const p = defineProps({
	name: { type: String, default: '' },
	size: { type: Number, default: 26 },
	radius: { type: Number, default: 8 },
})

const text = computed(() => String(p.name || '?').trim().slice(0, 1).toUpperCase() || '?')
const color = computed(() => hueOf(p.name))
</script>

<template>
	<span class="app-icon" :title="name"
		:style="{ width: size + 'px', height: size + 'px', borderRadius: radius + 'px', background: color, fontSize: Math.round(size * 0.46) + 'px' }">{{ text }}</span>
</template>
