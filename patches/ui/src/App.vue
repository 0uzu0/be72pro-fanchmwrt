<script setup>
import { ref, computed } from 'vue'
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
const view = computed(() => (NAV.find(n => n.id === cur.value) || NAV[0]).c)
window.addEventListener('hashchange', () => { cur.value = (location.hash || '#dashboard').slice(1) })
</script>

<template>
	<div class="fwx-ui">
		<div class="ui-tabs">
			<a v-for="n in NAV" :key="n.id" :href="'#' + n.id" :class="{ on: cur === n.id }">{{ n.name }}</a>
		</div>
		<component :is="view" />
	</div>
</template>
