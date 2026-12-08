<script setup>
import { computed, onErrorCaptured, ref } from 'vue'
import Dashboard from './views/Dashboard.vue'
import Users from './views/Users.vue'
import Traffic from './views/Traffic.vue'
import Session from './views/Session.vue'
import Audit from './views/Audit.vue'
import AppFilter from './views/AppFilter.vue'
import Blacklist from './views/Blacklist.vue'
import Whitelist from './views/Whitelist.vue'
import Feature from './views/Feature.vue'
import Accel from './views/Accel.vue'
import System from './views/System.vue'

// 视图注册表：id 必须与 shell/page.htm 里的 data-view 一致，
// 也对应 luci.controller.fwx_ui 里每个 entry 传入的 view 名。
//
// 合并（P2）之后这里不再渲染导航：侧栏/顶栏/深浅色都由 LuCI 主题负责，
// 这一层只负责「按当前页面挂哪个组件」。name 保留给 title 兜底与 lint 的 [nav] 门禁。
const NAV = [
	{ id: 'dashboard', name: '仪表盘', c: Dashboard },
	{ id: 'users', name: '终端列表', c: Users },
	{ id: 'traffic', name: '流量统计', c: Traffic },
	{ id: 'sessions', name: '会话统计', c: Session },
	{ id: 'audit', name: '上网审计', c: Audit },
	{ id: 'appfilter', name: '应用过滤', c: AppFilter },
	{ id: 'macfilter', name: '上网黑名单', c: Blacklist },
	{ id: 'whitelist', name: '记录白名单', c: Whitelist },
	{ id: 'feature', name: '特征库', c: Feature },
	{ id: 'accel', name: '网络加速', c: Accel },
	{ id: 'system', name: '系统设置', c: System },
]

const el = document.getElementById('fwx-app')
const name = (window.__FWX && window.__FWX.view) || (el && el.dataset.view) || 'dashboard'
const cur = ref(name)
const view = computed(() => (NAV.find(n => n.id === cur.value) || NAV[0]).c)

// 页面组件抛错时不要把整个内容区打成空白（用户只会描述成「界面乱了」）：
// 拦住错误、显示一条可读信息，侧栏和别的页面照常可用。
const crash = ref('')
onErrorCaptured((e) => {
	crash.value = (e && e.message) ? e.message : String(e)
	console.error('[fwx] 页面渲染出错：', e)
	return false
})
</script>

<template>
	<div class="fwx-page">
		<div v-if="crash" class="err">这个页面渲染出错：{{ crash }}（刷新可重试，明细见浏览器控制台）</div>
		<component :is="view" v-else />
	</div>
</template>
