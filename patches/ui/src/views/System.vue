<script setup>
import { ref, onMounted } from 'vue'
import { api, fmtUp } from '../api.js'

const s = ref(null), net = ref(null), feat = ref(null), err = ref(''), msg = ref('')
const fw = ref({ syn_flood: 0, fullcone: 0, input: 'ACCEPT', output: 'ACCEPT', forward: 'ACCEPT' })
const zones = ['ACCEPT', 'REJECT', 'DROP']

async function load() {
	err.value = ''
	try {
		const [c, f, w] = await Promise.all([api.dashboard(), api.feature(), api.firewall()])
		s.value = (c && c.system_status) || null
		net.value = (c && c.network_status) || null
		feat.value = f
		if (w && w.basic) fw.value = Object.assign({}, fw.value, w.basic)
	} catch (e) { err.value = '加载失败：' + e.message }
}
async function save() {
	err.value = ''; msg.value = ''
	try {
		const basic = {
			syn_flood: Number(fw.value.syn_flood) || 0,
			fullcone: Number(fw.value.fullcone) || 0,
			input: fw.value.input, output: fw.value.output, forward: fw.value.forward,
		}
		const r = await api.setFirewall(basic)
		if (r && r.basic) fw.value = Object.assign({}, fw.value, r.basic)
		msg.value = '防火墙基础设置已保存'
	} catch (e) { err.value = '保存失败：' + e.message }
}
const dnsText = (v) => (Array.isArray(v) && v.length ? v.join(', ') : '--')
onMounted(load)
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok">{{ msg }}</div>
	<div class="ds-col2">
		<div class="ds-card">
			<h3>系统信息</h3>
			<div class="kv"><span>型号</span><span>{{ s?.model || '--' }}</span></div>
			<div class="kv"><span>CPU</span><span>{{ s?.cpu_model_name || '--' }}</span></div>
			<div class="kv"><span>主机名</span><span>{{ s?.hostname || '--' }}</span></div>
			<div class="kv"><span>DPI 版本</span><span>{{ s?.fwx_version || '--' }}</span></div>
			<div class="kv"><span>内核</span><span>{{ s?.kernel_version || '--' }}</span></div>
			<div class="kv"><span>运行时长</span><span>{{ fmtUp(s?.uptime) }}</span></div>
			<div class="kv"><span>温度</span><span>{{ s?.cpu_temp ?? '--' }} ℃ / WiFi {{ s?.wifi_temp ?? '--' }} ℃</span></div>
			<div class="kv"><span>连接数</span><span>{{ s?.connections ?? '--' }} 条</span></div>
		</div>
		<div class="ds-card">
			<h3>依赖能力</h3>
			<div class="kv"><span>特征库版本</span><span>v{{ feat?.version || '--' }}</span></div>
			<div class="kv"><span>已加载特征</span><span>{{ feat?.feature_count ?? feat?.count ?? '--' }} 条</span></div>
			<div class="kv"><span>LAN DNS</span><span class="mono">{{ dnsText(net?.lan?.dns) }}</span></div>
			<div class="kv"><span>WAN DNS</span><span class="mono">{{ dnsText(net?.wan?.dns) }}</span></div>
			<div class="hint">全部来自 fwxd 运行时真实读取</div>
		</div>
	</div>
	<div class="ds-card" style="margin-top:16px">
		<h3>防火墙基础设置</h3>
		<p class="hint">策略取值为 ACCEPT（允许）/ REJECT（拒绝）/ DROP（丢弃）。保存后立即写入 firewall 配置并重载。</p>
		<div class="form-grid">
			<label>SYN Flood 防护
				<select class="inp" v-model.number="fw.syn_flood"><option :value="0">关闭</option><option :value="1">开启</option></select>
			</label>
			<label>FullCone NAT
				<select class="inp" v-model.number="fw.fullcone"><option :value="0">关闭</option><option :value="1">开启</option></select>
			</label>
			<label>INPUT 策略<select class="inp" v-model="fw.input"><option v-for="z in zones" :key="z">{{ z }}</option></select></label>
			<label>OUTPUT 策略<select class="inp" v-model="fw.output"><option v-for="z in zones" :key="z">{{ z }}</option></select></label>
			<label>FORWARD 策略<select class="inp" v-model="fw.forward"><option v-for="z in zones" :key="z">{{ z }}</option></select></label>
		</div>
		<div style="margin-top:12px"><button class="btn" @click="save">保存设置</button></div>
	</div>
</template>
