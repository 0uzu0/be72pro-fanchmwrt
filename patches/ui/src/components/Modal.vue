<script setup>
import { onMounted, onUnmounted } from 'vue'

const p = defineProps({
	open: { type: Boolean, default: false },
	title: { type: String, default: '' },
	width: { type: Number, default: 560 },
})
const emit = defineEmits(['close'])

function onKey(e) {
	if (e.key === 'Escape' && p.open) emit('close')
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
	<Teleport to="body">
		<div v-if="open" class="fwx-portal" @click.self="emit('close')">
			<div class="modal" :style="{ maxWidth: width + 'px' }" role="dialog" aria-modal="true">
				<div class="modal-hd">
					<h3>{{ title }}</h3>
					<button class="modal-x" type="button" aria-label="关闭" @click="emit('close')">×</button>
				</div>
				<div class="modal-bd"><slot></slot></div>
				<div v-if="$slots.footer" class="modal-ft"><slot name="footer"></slot></div>
			</div>
		</div>
	</Teleport>
</template>
