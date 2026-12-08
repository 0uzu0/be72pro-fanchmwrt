import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: '/luci-static/fwx-ui/',
  build: {
    outDir: 'dist',
    // 固定文件名（壳页面静态引用，不能用 hash）。
    // 单入口：登录页由 fanchmwrt 主题提供，本仓库不再打独立的 login 包（2.6.0 清理）。
    rollupOptions: {
      input: {
        app: 'index.html'
      },
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]'
      }
    }
  }
})
