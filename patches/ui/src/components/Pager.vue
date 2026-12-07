<script setup>
const p = defineProps({
	page: { type: Number, default: 1 },
	pages: { type: Number, default: 1 },
	total: { type: Number, default: 0 },
	unit: { type: String, default: '条' },
})
const emit = defineEmits(['change'])
</script>

<template>
	<div class="pager">
		<button class="btn ghost sm" type="button" :disabled="page <= 1" @click="emit('change', page - 1)">上一页</button>
		<span class="pager-n">{{ page }} / {{ pages }}</span>
		<button class="btn ghost sm" type="button" :disabled="page >= pages" @click="emit('change', page + 1)">下一页</button>
		<span class="pager-total">共 {{ total }} {{ unit }}</span>
	</div>
</template>
