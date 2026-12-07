<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'

const p = defineProps({
	points: { type: Array, default: () => [] },   // [{ label, up, down }]
	height: { type: Number, default: 150 },
	unit: { type: String, default: '' },
})

// viewBox width follows the real rendered width so 1 unit = 1px on both axes;
// without this, preserveAspectRatio stretch distorts text and slopes.
const svgEl = ref(null)
const W = ref(620)
let ro
onMounted(() => {
	if (!svgEl.value || typeof ResizeObserver === 'undefined') return
	ro = new ResizeObserver(entries => {
		const w = Math.round(entries[0].contentRect.width)
		if (w > 0) W.value = w
	})
	ro.observe(svgEl.value)
})
onBeforeUnmount(() => { if (ro) ro.disconnect() })

const PADL = 40, PADB = 20, PADT = 10, PADR = 8
const H = computed(() => p.height)
const n = computed(() => p.points.length)
const maxV = computed(() => {
	let m = 0
	for (const pt of p.points) m = Math.max(m, Number(pt.up) || 0, Number(pt.down) || 0)
	return m > 0 ? m : 1
})
const x = i => PADL + (W.value - PADL - PADR) * (n.value <= 1 ? 0.5 : i / (n.value - 1))
const y = v => PADT + (H.value - PADT - PADB) * (1 - (Number(v) || 0) / maxV.value)
const line = key => p.points.map((pt, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(pt[key]).toFixed(1)}`).join(' ')
const area = key => (n.value ? `${line(key)} L${x(n.value - 1).toFixed(1)},${(H.value - PADB).toFixed(1)} L${x(0).toFixed(1)},${(H.value - PADB).toFixed(1)} Z` : '')
const yTicks = computed(() => [1, .75, .5, .25, 0].map(f => ({ y: y(maxV.value * f), v: maxV.value * f })))
const xTicks = computed(() => {
	const step = Math.max(1, Math.ceil(n.value / 6))
	return p.points.map((pt, i) => ({ i, label: pt.label })).filter(o => o.i % step === 0)
})
const uid = 'ac' + Math.random().toString(36).slice(2, 8)
const fmt = v => {
	const a = Math.abs(Number(v) || 0)
	if (a >= 1e9) return (a / 1e9).toFixed(1) + 'G'
	if (a >= 1e6) return (a / 1e6).toFixed(0) + 'M'
	if (a >= 1e3) return (a / 1e3).toFixed(0) + 'K'
	return a.toFixed(a < 10 && a % 1 ? 1 : 0)
}
</script>

<template>
	<svg ref="svgEl" class="area-chart" :viewBox="`0 0 ${W} ${H}`" :style="{ height: height + 'px' }" preserveAspectRatio="none" role="img">
		<defs>
			<linearGradient :id="uid + 'u'" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color="var(--accent)" stop-opacity=".35" />
				<stop offset="100%" stop-color="var(--accent)" stop-opacity="0" />
			</linearGradient>
			<linearGradient :id="uid + 'd'" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color="var(--ok)" stop-opacity=".30" />
				<stop offset="100%" stop-color="var(--ok)" stop-opacity="0" />
			</linearGradient>
		</defs>
		<g>
			<line v-for="t in yTicks" :key="'g' + t.v" :x1="PADL" :x2="W - PADR" :y1="t.y" :y2="t.y" class="ac-grid" />
			<text v-for="t in yTicks" :key="'l' + t.v" :x="PADL - 6" :y="t.y + 3" class="ac-tick" text-anchor="end">{{ fmt(t.v) }}</text>
		</g>
		<template v-if="n > 1">
			<path :d="area('down')" :fill="`url(#${uid}d)`" />
			<path :d="area('up')" :fill="`url(#${uid}u)`" />
			<path :d="line('down')" fill="none" stroke="var(--ok)" stroke-width="1.6" stroke-linejoin="round" />
			<path :d="line('up')" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-linejoin="round" />
		</template>
		<text v-for="t in xTicks" :key="'x' + t.i" :x="x(t.i)" :y="H - 6" class="ac-tick" text-anchor="middle">{{ t.label }}</text>
	</svg>
</template>
