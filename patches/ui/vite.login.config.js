import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 登录页离线预览：单入口 + 不拆 chunk
export default defineConfig({
	plugins: [vue()],
	base: './',
	build: {
		outDir: 'dist-login',
		cssCodeSplit: false,
		modulePreload: false,
		rollupOptions: {
			input: { login: 'login-preview.html' },
			output: { entryFileNames: 'login.js', assetFileNames: 'login.css', inlineDynamicImports: true }
		}
	}
})
