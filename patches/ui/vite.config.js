import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: '/luci-static/fwx-ui/',
  build: {
    outDir: 'dist',
    // 固定文件名 + 多入口（壳页面/登录页静态引用，不能用 hash）
    rollupOptions: {
      input: {
        app: 'index.html',
        login: 'login.html'
      },
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]'
      }
    }
  }
})
