<script setup>
import { ref, onMounted } from 'vue'
import { api, asArr, fmtUp } from '../api.js'

// 只读概览 + 两项可配置（原 vendor 的「系统配置」「仪表板配置」两页，各只有很少的字段）
const s = ref(null), net = ref(null), feat = ref(null), err = ref(''), msg = ref('')

const cfg = ref({ lan_ifname: 'br-lan', tcp_rst: 1, theme_mode: 0 })
const monitor = ref('')
const devices = ref([])
const CFG_RE = /^[a-zA-Z0-9-]{2,16}$/   // 与 vendor 页的校验一致

async function load() {
	err.value = ''
	try {
		const [c, f, sc, dc, users] = await Promise.all([
			api.dashboard(),
			api.feature(),
			api.systemCfg().catch(() => null),
			api.dashboardCfg().catch(() => null),
			api.users().catch(() => null),
		])
		s.value = (c && c.system_status) || null
		net.value = (c && c.network_status) || null
		feat.value = f

		const fw = (sc && sc.fwx) || {}
		cfg.value = {
			lan_ifname: fw.lan_ifname || 'br-lan',
			tcp_rst: fw.tcp_rst === undefined ? 1 : Number(fw.tcp_rst),
			theme_mode: fw.theme_mode === undefined ? 0 : Number(fw.theme_mode),
		}
		monitor.value = (dc && dc.monitor_device) || ''
		devices.value = asArr(users && (users.list || users.users))
	} catch (e) { err.value = '加载失败：' + e.message }
}

async function saveCfg() {
	err.value = ''; msg.value = ''
	const name = String(cfg.value.lan_ifname || '').trim()
	if (!CFG_RE.test(name)) { err.value = 'LAN 接口名只能是 2-16 位字母/数字/短横线，例如 br-lan'; return }
	try {
		await api.setSystemCfg({ ...cfg.value, lan_ifname: name })
		cfg.value.lan_ifname = name
		msg.value = '系统配置已保存（主题模式在下次进入页面时生效）'
	} catch (e) { err.value = '保存失败：' + e.message }
}

async function saveMonitor() {
	err.value = ''; msg.value = ''
	try {
		await api.setDashboardCfg(monitor.value)
		msg.value = monitor.value ? '仪表板监控设备已更新' : '已关闭仪表板监控设备'
	} catch (e) { err.value = '保存失败：' + e.message }
}

const dnsText = (v) => (Array.isArray(v) && v.length ? v.join(', ') : '--')
const devLabel = (d) => (d.nickname || d.hostname || '未知设备') + ' (' + d.mac + ')'
onMounted(load)
</script>

<template>
	<div v-if="err" class="err">{{ err }}</div>
	<div v-if="msg" class="tag ok" style="margin-bottom:10px">{{ msg }}</div>
	<div class="page-sub">设备与 fwxd 运行时的概览；下面两张卡是可配置项（原「高级设置 › 系统配置 / 仪表板配置」两页）。</div>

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

	<div class="ds-card">
		<h3>系统配置</h3>
		<div class="form-grid">
			<label>LAN 接口名</label>
			<input v-model="cfg.lan_ifname" class="inp" placeholder="br-lan" style="max-width:220px" />
			<label>过滤时发 TCP RST</label>
			<label class="switch">
				<input type="checkbox" :checked="Number(cfg.tcp_rst) === 1" @change="cfg.tcp_rst = $event.target.checked ? 1 : 0" />
				<span class="sl"></span>
			</label>
			<label>主题模式</label>
			<select v-model.number="cfg.theme_mode" class="inp" style="max-width:160px">
				<option :value="0">浅色</option>
				<option :value="1">深色</option>
			</select>
		</div>
		<div class="hint">
			LAN 接口名用于终端识别（LAN 口改成物理接口时填 eth0 之类，需 2-16 位字母/数字/短横线）；
			「发 TCP RST」决定拦截 TCP 连接时是否回 RST 包。
		</div>
		<div style="margin-top:12px"><button class="btn" @click="saveCfg">保存系统配置</button></div>
	</div>

	<div class="ds-card">
		<h3>仪表板配置</h3>
		<div class="form-grid">
			<label>监控终端</label>
			<select v-model="monitor" class="inp" style="max-width:340px">
				<option value="">（不指定）</option>
				<option v-for="d in devices" :key="d.mac" :value="d.mac">{{ devLabel(d) }}</option>
			</select>
		</div>
		<div class="hint">指定后仪表板会固定展示这台终端的实时状态；留空则自动选择。</div>
		<div style="margin-top:12px"><button class="btn" @click="saveMonitor">保存仪表板配置</button></div>
	</div>
</template>
