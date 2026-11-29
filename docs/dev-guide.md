# 开发与更新指南（Vue 架构版）

## 一、项目现在长什么样

```
scripts/
  build.sh               构建主流程（取源码→搬包→注入前端→打补丁→编固件→打整合包）
  patch_fwxd_ext.py      fwxd 树注入（rule_manager/审计/加速/接口扩展）
  patch_kernel_extras.py fwx.ko + hnat 钩子补丁
  lint_all.py            ★ 快速门禁（py/sh/页面 JS/lua 语法，本地与 CI 通用）
  seq_check.py           全链路时序检查（27 项，本地跑）
  check_api.py / check_c_sanity.py   接口与 C 安全校验
  router-upgrade.sh      设备端安装器（整合包内）
patches/
  fwxd/*.c|h|cfg         移植/补齐的 fwxd 源码（开机落盘、特征库、防火墙映射、兼容 API）
  fwxd/feature.cfg       特征库默认条目
  accel/fwx_accel.lua    加速 controller（entry 注册 + 告警端点）
  alert/fwx-alert.sh     告警推送脚本（cron 每 5 分钟，ntfy）
  fullconenat-nft/       nft FullCone 内核模块
  ui/                    ★ 前端的一切（应用 + 壳 + 入口）
    src/api.js           所有 API（ubus JSON-RPC 直连，不经 controller）
    src/views/*.vue      10 个页面
    src/styles.css       令牌 + 组件样式
    src/Login.vue        登录页
    dist/                构建产物（入库，build.sh 直接取用）
    shell/               ★ 所有「壳」与入口
      page.htm           简易模式页面容器（div + 2 个 script）
      login.ut           登录页容器（ucode 模板，装到主题包路径）
      fwx_ui.lua         controller（一个 entry）
      menu-fanchmwrt.js  vendor 主题菜单的修补（分段胶囊 + 单入口白名单）
docs/
  ui-redesign.html       最初的设计稿（参考）
  project-review.md      项目评估与整改记录
  dev-guide.md           本文件
```

**架构要点**：简易模式的全部数据走 `POST /ubus`（JSON-RPC，session 取自 `window.L.env.sessionid`），**不经过任何自建 controller**；高级模式是原生 LuCI，不做任何覆盖。

## 二、改前端页面（最常用）

```bash
cd patches/ui
npm install            # 首次
npm run dev            # 本地预览（mock 数据）http://localhost:5173/luci-static/fwx-ui/mock.html
# 改 src/views/xxx.vue 或 src/styles.css
npm run build          # 产物到 dist/
git add -A && git commit -m "feat(ui): ..." && git push    # 推送即触发 CI
```

**发布前自检（必须）**：
```bash
python3 scripts/lint_all.py      # 语法门禁
python3 scripts/seq_check.py     # 时序检查
```

**生成离线预览**（给自己/他人看效果）：
```bash
npx vite build --config vite.preview.config.js     # 页面预览
npx vite build --config vite.login.config.js       # 登录页预览
# 再把 dist-preview/mock.js + css 内联进单文件 HTML（见历史提交里的做法）
```

## 三、改后端（fwxd / 内核）

1. 改 `patches/fwxd/*.c` 或 `scripts/patch_*.py`
2. **本地必验**：`python3 scripts/check_c_sanity.py` + `lint_all.py` + `seq_check.py`
3. **改 lua 必须验证**：把文件传到设备 `lua -e "local f,e=loadfile('/path'); print(f and 'OK' or e)"`
   （历史上 rule_manager 因多一个 end 静默崩溃一个月）
4. 提交推送

## 四、发布与升级

- **只发整合包**：`be72pro-fwx-pkg-<ver>-b<build>.tar.gz` + `.sha256`
- VERSION 每次改动都递增（小修 +0.0.1）
- 推送后 CI 自动构建（约 80 分钟），**不要手动 workflow_dispatch**（会变成两个 run）
- 设备升级：`fwx update` 或 wget 整合包后 `sh install.sh`
- 装完看 `/etc/fwx_selftest.json`（六项快照）

## 五、排查经验（都是踩过的）

| 现象 | 首查 |
|---|---|
| 页面空白/无数据 | 顶部红色错误条（带 HTTP 状态）→ 说明 URL 或鉴权问题 |
| 改了页面没生效 | 是不是改了旧路径？现在只认 `patches/ui/src/` |
| 登录页 500 | `sysauth.ut` 的 ucode 语法；**改前先备份**，失败立即回滚 |
| 手机看不到模式切换 | 主题顶栏空间不足；mode-seg 样式已内嵌 JS（不依赖设计系统） |
| 构建失败 | 拉 CI 日志→`grep -E "error:|Error [0-9]"`；锚点失配会 fatal（exit 3） |
| 设备状态混乱 | 停止热更，等整合包覆盖；热更只用于应急 |
