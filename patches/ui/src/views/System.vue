<script setup>
import { ref, onMounted } from 'vue'
import { api, fmtUp } from '../api.js'

const s = ref(null), net = ref(null), feat = ref(null), err = ref('')

async function load() {
	err.value = ''
	try {
		const [c, f] = await Promise.all([api.dashboard(), api.feature()])
		s.value = (c && c.system_status) || null
		net.value = (c && c.network_status) || null
		feat.value = f
	} catch (e) { err.value = '加载失败：' + e.message }
}
const dnsText = (v) => (Array.isArray(v) && v.length ? v.join(', ') : '--')
onMounted(load)
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div class="page-sub">设备与 fwxd 运行时的只读概览，全部字段来自真实接口。</div>
	<div class="ds-col2">
		<div class="ds-card">
			<h3>系统信息</h3>
			<div class="kv"><span>型号</span><span>{{ s?.model || '--' }}</span></div>
			<div class="kv"><span>主机名</span><span>{{ s?.hostname || '--' }}</span></div>
			<div class="kv"><span>CPU</span><span class="ell" style="max-width:220px">{{ s?.cpu_model_name || '--' }}</span></div>
			<div class="kv"><span>DPI 版本</span><span class="mono">{{ s?.fwx_version || '--' }}</span></div>
			<div class="kv"><span>内核</span><span class="mono">{{ s?.kernel_version || '--' }}</span></div>
			<div class="kv"><span>运行时长</span><span>{{ fmtUp(s?.uptime) }}</span></div>
			<div class="kv"><span>连接数</span><span>{{ s?.connections ?? '--' }} 条</span></div>
		</div>
		<div class="ds-card">
			<h3>运行状态</h3>
			<div class="kv"><span>CPU 温度</span><span>{{ s?.cpu_temp ?? '--' }} ℃</span></div>
			<div class="kv"><span>WiFi 温度</span><span>{{ s?.wifi_temp ?? '--' }} ℃</span></div>
			<div class="kv"><span>特征库版本</span><span class="mono">v{{ feat?.version || '--' }}</span></div>
			<div class="kv"><span>已加载特征</span><span>{{ feat?.feature_count ?? feat?.count ?? '--' }} 条</span></div>
			<div class="kv"><span>LAN DNS</span><span class="mono ell" style="max-width:200px">{{ dnsText(net?.lan?.dns) }}</span></div>
			<div class="kv"><span>WAN DNS</span><span class="mono ell" style="max-width:200px">{{ dnsText(net?.wan?.dns) }}</span></div>
			<div class="hint">全部来自 fwxd 运行时真实读取，非静态配置。</div>
		</div>
	</div>
</template>
