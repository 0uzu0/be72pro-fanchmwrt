<script setup>
import { ref, computed, onMounted } from 'vue'
import Dashboard from './views/Dashboard.vue'
import Users from './views/Users.vue'
import Traffic from './views/Traffic.vue'
import Audit from './views/Audit.vue'
import AppFilter from './views/AppFilter.vue'
import Blacklist from './views/Blacklist.vue'
import Whitelist from './views/Whitelist.vue'
import Feature from './views/Feature.vue'
import Accel from './views/Accel.vue'
import System from './views/System.vue'

const NAV = [
	{ id: 'dashboard', name: '仪表盘', c: Dashboard },
	{ id: 'users', name: '终端列表', c: Users },
	{ id: 'traffic', name: '流量统计', c: Traffic },
	{ id: 'audit', name: '上网审计', c: Audit },
	{ id: 'appfilter', name: '应用过滤', c: AppFilter },
	{ id: 'blacklist', name: '上网黑名单', c: Blacklist },
	{ id: 'whitelist', name: '记录白名单', c: Whitelist },
	{ id: 'feature', name: '特征库', c: Feature },
	{ id: 'accel', name: '网络加速', c: Accel },
	{ id: 'system', name: '系统设置', c: System },
]

const cur = ref((location.hash || '#dashboard').slice(1))
const dark = ref(false)
const view = computed(() => (NAV.find(n => n.id === cur.value) || NAV[0]).c)

function applyTheme(d) {
	dark.value = d
	document.documentElement.dataset.theme = d ? 'dark' : 'light'
	document.documentElement.setAttribute('data-darkmode', d ? 'true' : 'false')
	try { localStorage.setItem('fwx-theme', d ? 'dark' : 'light') } catch (e) {}
}
onMounted(() => {
	let saved = ''
	try { saved = localStorage.getItem('fwx-theme') || '' } catch (e) {}
	if (saved) applyTheme(saved === 'dark')
	else {
		const luciDark = document.documentElement.getAttribute('data-darkmode') === 'true'
		const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
		applyTheme(luciDark || sysDark)
	}
})
function goAdvanced() {
	// LuCI 菜单按 localStorage['luci-menu-category'] 过滤（basic/advanced），
	// 不写这一行，跳到高级模式后菜单仍只剩简易项，看起来像「高级模式没生效」。
	try { localStorage.setItem('luci-menu-category', 'advanced') } catch (e) { /* 隐私模式忽略 */ }
	location.href = '/cgi-bin/luci/admin/status/overview'
}
window.addEventListener('hashchange', () => { cur.value = (location.hash || '#dashboard').slice(1) })
</script>

<template>
	<div class="fwx-ui">
		<aside class="ui-sidebar">
			<div class="ui-brand">◉ 智能路由控制台</div>
			<nav class="ui-nav" aria-label="页面导航">
				<a v-for="n in NAV" :key="n.id" :href="'#' + n.id" :class="{ on: cur === n.id }">{{ n.name }}</a>
			</nav>
			<div class="ui-side-foot">
				<a class="ui-advanced" href="/cgi-bin/luci/admin/status/overview" @click.prevent="goAdvanced" title="切换到高级模式">高级模式</a>
				<button class="ui-theme" type="button" @click="applyTheme(!dark)" :title="dark ? '切换到白天模式' : '切换到夜晚模式'">
					{{ dark ? '☀' : '☾' }}
				</button>
			</div>
		</aside>
		<main class="ui-content">
			<component :is="view" />
		</main>
	</div>
</template>