<script setup>
import { ref, onMounted } from 'vue'

const cfg = window.__FWX_LOGIN || {}
const user = ref(cfg.duser || '')
const pwd = ref('')
const show = ref(false)
const busy = ref(false)
const bad = ref(!!cfg.fuser)
const form = ref(null)
const dark = ref(false)

function applyTheme(d) {
	dark.value = d
	document.documentElement.dataset.theme = d ? 'dark' : 'light'
	try { localStorage.setItem('fwx-theme', d ? 'dark' : 'light') } catch (e) {}
}

function submit() {
	if (busy.value) return
	busy.value = true
	form.value.submit()   // 原生提交到 /cgi-bin/luci（不走 fetch，保持 LuCI 的登录流程）
}
onMounted(() => {
	let saved = ''
	try { saved = localStorage.getItem('fwx-theme') || '' } catch (e) {}
	if (saved) applyTheme(saved === 'dark')
	else applyTheme(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
	if (!user.value) document.getElementById('luci_username')?.focus()
})
</script>

<template>
	<div class="login-wrap">
		<button class="theme-toggle" type="button" @click="applyTheme(!dark)">
			{{ dark ? '☀ 白天' : '☾ 夜晚' }}
		</button>
		<form ref="form" method="post" class="login-card" @submit.prevent="submit">
			<div class="logo">BE</div>
			<h1>智能路由控制台</h1>
			<p class="sub">BE72 PRO · FanchmWrt</p>

			<div v-if="bad" class="err">用户名或密码错误，请重试</div>

			<label>
				<span>用户名</span>
				<input id="luci_username" name="luci_username" type="text" autocomplete="username" v-model="user">
			</label>
			<label>
				<span>密码</span>
				<div class="pwd">
					<input id="luci_password" name="luci_password" :type="show ? 'text' : 'password'"
						autocomplete="current-password" v-model="pwd">
					<button type="button" class="eye" @click="show = !show">{{ show ? '隐藏' : '显示' }}</button>
				</div>
			</label>

			<button type="submit" class="go" :disabled="busy">{{ busy ? '登录中…' : '登 录' }}</button>
			<div class="foot">本设备仅限管理员访问</div>
		</form>
	</div>
</template>
