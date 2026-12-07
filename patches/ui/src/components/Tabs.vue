<script setup>
const p = defineProps({
	tabs: { type: Array, default: () => [] },     // [{ id, label, badge }]
	modelValue: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])
</script>

<template>
	<div class="tabbar">
		<button v-for="t in tabs" :key="t.id" type="button" :class="{ on: t.id === modelValue }"
			@click="emit('update:modelValue', t.id)">
			{{ t.label }}<span v-if="t.badge != null" class="tab-badge">{{ t.badge }}</span>
		</button>
	</div>
</template>
