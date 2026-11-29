import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: '/luci-static/fwx-ui/',
  build: {
    outDir: 'dist',
    // 固定文件名：壳页面（LuCI 模板）要静态引用，不能用 hash
    rollupOptions: {
      output: {
        entryFileNames: 'assets/app.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]'
      }
    }
  }
})
