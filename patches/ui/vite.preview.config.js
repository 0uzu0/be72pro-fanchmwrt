import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 仅用于生成离线预览：单入口 + 不拆 chunk，产物可内联成单个 HTML
export default defineConfig({
	plugins: [vue()],
	base: './',
	build: {
		outDir: 'dist-preview',
		cssCodeSplit: false,
		modulePreload: false,
		rollupOptions: {
			input: { mock: 'mock.html' },
			output: {
				entryFileNames: 'mock.js',
				assetFileNames: 'mock.css',
				inlineDynamicImports: true
			}
		}
	}
})
