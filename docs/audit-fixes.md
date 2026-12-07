# 全面审计与修复记录（2026-12）

> 行号为提交 `68c1b5b` 时的位置。两个提交：`94d5c3b`（第一批）、`68c1b5b`（第二批）。
> 本机没有 C 编译器、没有 lua 解释器、没有路由器，所以 **C 与 Lua 的改动只做了静态校验**（括号配平、锚点唯一、字段名对齐源码），真实编译与运行只能靠 CI 和真机——见文末「真机验证清单」。

## 一句话结论

修掉的都不是「功能写错」，而是**改了没生效、失败不报错、报错被吞掉**这一类静默失效：门禁检查了 0 个文件却打印「全部通过」、前端拿到的数据永远缺一层信封所以全站显示 0、告警脚本调 `comm` 传错参数所以新设备永远不告警、升级脚本装失败还继续起服务且不留回滚。共改动 39 个文件（+1248 / −283），其中 2 个是新增文件。

---

## 一、门禁与构建

### 1. `scripts/lint_all.py` 整文件重写
- 原问题：Vue 化后 `patches/*/*.htm` 一个不剩，旧 `check_page_js()` 实际检查 **0 段**却打印「全部通过」；`patches/ui/src/**`（真正的界面源码）完全没被检查。
- 现覆盖 8 项，每项打印真实数量，数量为 0 而该类别应有文件时直接判失败：`check_python`（进程内 `compile()`）、`check_shell`（`scripts/*.sh` + `patches/**/*.sh` 全部 `bash -n`）、`check_lua`（`.lua` + `.htm` 内 `<% %>` 模板）、`check_js`（src + dist，`node --check`）、`check_vue`（`lint_all.py:167`，模板/脚本块/相对 import 目标是否存在）、`check_ucode`（`.ut` 配平与 if/for 深度）、`check_dist`（`lint_all.py:222`，**内容指纹**：每个视图最长中文串必须出现在 `dist/assets/app.js` 里，不用 mtime 因为克隆后 mtime 全一样）、`check_nav`（`App.vue` 的 NAV 与 `views/*.vue` 对齐）。
- 负向验证：故意加 `const broken = ;` → 报 `JS 语法 patches/ui/src/api.js:...`；故意留未闭合 `{% if %}` → 报 `有 1 个未闭合的 if/for`。两种都能抓到，改完已还原。
- 顺带删掉 8 个误提交的 `scripts/__pycache__/*.pyc` 并加进 `.gitignore`。

### 2. `scripts/build.sh`
| 位置 | 问题 | 处理 |
|---|---|---|
| 新增第 0 步（`build.sh:12` 有说明） | 构建从不跑门禁，门禁只在 CI 里 | `SKIP_LINT=1` 可跳，默认先跑 `lint_all.py`，失败即中止 |
| `build.sh:64` `patch_fail()` | `patch_fwxd_ext.py` / `patch_kernel_extras.py` 失败只 `warn` 继续，出来的是缺功能的固件 | 默认 `exit 1`；`ALLOW_PATCH_MISS=1` 才降级为警告并汇总 |
| `build.sh:202` 2a-4 | 告警脚本全仓库没有安装点，`install.sh` 里 `if [ -f /usr/bin/fwx-alert ]` 是死分支 | 新增安装步骤（脚本 + uci-defaults，`chmod 0755`，因为 Windows checkout 没有 +x） |
| accel controller 拷贝 | 目标目录不存在，`cp` 失败被 `|| warn` 吞（A2 类） | 补 `mkdir -p` |
| `fwx_dashboard.lua` 拷贝 | 同一件事写了两遍（第二份用制表符分隔） | 删掉重复的一行 |
| 注释「界面：17 个」 | 实际 `APPS` 是 14 个 | 改为 14 并注明「增删包请同步本行」 |
| `check_api.py` 调用 | 只查 LuCI 侧的 api 名，Vue 侧完全不查 | 传入 `patches/ui/src/api.js`，脚本新增 `fwx('x')` 提取与比对 |

### 3. `scripts/check_api.py`
新增 `UI_API_RE = re.compile(r"\bfwx\(\s*['\"]([A-Za-z0-9_]+)['\"]")`，把 `api.js` 里出现的 api 名与上游 `fwx_ubus.c` 的 `provided` 集合求差。以前 Vue 页面调了不存在的 api，构建期毫无提示。

### 4. `scripts/patch_fwxd_ext.py:154` `miss()` 自递归
函数体是 `MISSES.append(...)` 之后 `miss("" + str(msg))`（本意 `print`），任何锚点失配都 `RecursionError`，而不是走到文件末尾那句「N 处锚点未命中 → 中止」。已改为 `print`。

---

## 二、CI

### 5. `.github/workflows/build.yml`
`paths-ignore` 补 `audit/**`、`.github/**`。原配置下改 CI 文件自己也会触发 80 分钟全量构建（run 99 就是这样烧掉的），而 `scripts/**`、`patches/fwxd/**` 必须留在触发范围内——已在注释里写明这条取舍。

### 6. `.github/workflows/build-ui.yml` 整文件重写
原文件从未真正跑起来过（run 1/2/3 全部 0 jobs），静态审计另有 6 处硬伤：拷到不存在的目录、`[ -d ... ] &&` 在 `set -e` 下整步退出、`ar x` 后只重打 `www` 丢掉 ipk 其余文件、`echo 2.0 > debian-binary` 重封不可靠、版本号取自旧 tag、替换 ipk 后不更新 `sha256sums`（`install.sh` 会拒绝安装）。

新流程 10 个 step：`npm ci && npm run build` → **`dist` 与 `src` 同步性硬校验**（`git status --porcelain -- patches/ui/dist` 非空即失败，因为 dist 入仓且 build.sh 直接取用，不同步等于「仓库里的界面」和「发出去的界面」不是同一个东西）→ `lint_all.py` → 取最新 prerelease 的整合包 → `scripts/ui_repack.sh` → 校验（`sha256sum -c`、解包断言 4 个关键文件、build 号必须大于基础包，否则 `fwx update` 会认为已是最新）→ `gh release create --prerelease`。

### 7. `scripts/ui_repack.sh`（新增，178 行）
只换前端的整合包重打包器：解 ipk → 换 `www/luci-static/fwx-ui` + `shell.htm` + `fwx_ui.lua` + `usr/bin/fwx-alert` + 主题包 `menu-fanchmwrt.js` → 逐 ipk 重算并改写 `sha256sums` 对应行 → 全量 `sha256sum -c` → 改 `manifest` 的 version/build/commit/built → 重打包。本机对真实 b99 包跑通（build 99 → 100，1132KB），末行输出 `RESULT name=... version=... build=... path=...` 供 CI 解析。

过程中踩到三个真 bug：`local root="$1" ui="$root/..."` 在 `set -u` 下报 unbound variable；本机 `python3` 是应用商店占位程序（能 `command -v` 到但执行即失败）→ 改为逐个探测可用解释器；暂存目录放在整合包内部导致自己拷自己 → 移到包外。

---

## 三、前端（简易模式）

### 8. `patches/ui/src/api.js:14` `call()` —— 全站 P0
固件里的 `luci-app-fwx-appfilter` 的 controller 写 `if resp_obj and resp_obj.code == 2000 then`，`patches/fwxd/fwx_ext_compat.c` 的返回也是 `fwx_gen_api_response_data(API_CODE_SUCCESS, data_obj)` —— 即 ubus 负载是 `{"code":2000,"data":{...}}`。旧代码 `return j.result[1] || {}` 把**整个信封**当数据返回，于是所有视图的字段都是 `undefined`：列表空、数字 0、开关不动，而且 `code != 2000` 的业务失败被完全吞掉。

现在：`403` → 抛「会话已失效，请刷新页面重新登录」；`j.error` → 抛；`result` 非数组 → 抛；`st === 4 || 5` → 返回 `{}`（未找到/无数据属正常空列表，不该弹错）；`st !== 0` → 抛带中文码名与 `object.method`；负载含 `code` 时校验 2000 并解包 `data`。错误统一进各视图的 `err` 条，不再静默。

### 9. `api.js` 的参数契约（对着 C 源码的 `json_object_object_get_ex` 逐个核过）
- `addWhitelist` / `addBlacklist` 原来发 `{mac}`，后端要的是 **`mac_list` 数组** → 改为 `{mac_list:[mac]}`。这类错误的表现是「界面把输入框清空了，看起来成功」。
- `addAppRule` 原来发 `{app_id, action}`，`appfilter.lua` 要求 `rule_data.name / mode / time_rules / app_ids` 四者齐全，否则 `Missing required fields` → 改为发完整规则对象，`app_ids` 经新增的 `compressAppIds()`（`api.js` 末尾）压成 `"7"` / `"3-9"`，与 LuCI 版一致。
- 返回字段对齐：`get_record_whitelist` 没有 `note`/`comment`（只有 `nickname`/`hostname`）→ `Whitelist.vue` 改读 `nickname || hostname`；`get_feature_info` 没有 `app_count`（只有 `count`）→ `Feature.vue:16` 改读 `count`。

### 10. 其余前端修复
| 文件 | 问题 | 处理 |
|---|---|---|
| `src/views/Audit.vue:5` | `cfg = ref(null)` 却 `v-model="cfg.enable"`，首帧 TypeError 整页白屏 | `ref({})` |
| `src/views/Accel.vue:21,38` | `@change` 里读 `on.value[k]`，与 `v-model` 赋值顺序竞争 → 开关写反 | 改为 `toggle(k, $event.target.checked)` 直接读 DOM 值，与顺序无关 |
| `src/views/System.vue` | `saveTheme()` 写 uci 但模板里没有任何控件调用它（死代码），简易模式没有主题设置 | 删除死代码，只保留信息展示 |
| `src/App.vue:55,60` | 昼夜切换按钮在 `.ui-topbar` 与 `.ui-bar` 里各渲染一次 | 删掉 `.ui-bar` 那份 |
| `src/App.vue:54` | 「高级模式 →」跳过去后菜单仍按 `basic` 过滤，看起来像没切过去 | 跳转前写 `localStorage['luci-menu-category']='advanced'` |
| `shell/menu-fanchmwrt.js` | 两处调用 `this.hideMobileMenu()`，全文件无此方法 → 窄屏点菜单抛 ReferenceError | 补 `closeMobileMenu()` 并改调用 |
| `shell/page.htm:14` | `sid` 手工拼单引号，遇 `'` 或 `\` 会截断脚本、整页白屏 | 改用 `luci.util.serialize_json(...)` |

`patches/ui/dist` 已重新构建并与 `src` 同步（`lint_all.py` 的 `[dist] 11 个视图指纹全部命中` 即为证据）。

---

## 四、fwxd（C）

### 11. `patches/fwxd/fwx_ext_compat.c` 9 处内存泄漏
文件末尾的写法是 `resp = fwx_gen_api_response_data(API_CODE_SUCCESS, data_obj); json_object_put(data_obj);`，证明**该函数不接管 `data_obj`**。据此确认 9 个成功返回路径漏 `put`（原行号 220 / 249 / 497 / 805 / 1149 / 1247 / 1376 / 1503 / 2022）。其中 `get_init_status`、`get_system_base_info` 是被前端**秒级轮询**的接口 → fwxd 的 RSS 单调上涨，最终被 OOM-killer 杀掉，表现为「用一阵子后整个 DPI 消失」。9 处统一改为块作用域取回 `resp` 后 `put` 再返回。

### 12. `patches/fwxd/fwx_firewall.c:107` `set_basic_setting` 只处理 1/5 个字段
`get_basic_setting()` 读出 `fullcone / syn_flood / input / output / forward` 五项，而 setter 只认 `fullcone`，其余静默丢弃，还照样 `reload` 一次防火墙。已重写：五项逐个独立解析与校验（开关类必须 0/1，zone 类只允许 `ACCEPT/REJECT/DROP`），全部写完后 `uci commit` + reload 各一次，**返回 `get_basic_setting()`** 而不是空 data——界面拿到的是落盘后的真实值，「保存成功但策略没变」会立刻暴露。走 `uci` 命令行而非 libuci 的原因写在 `fwx_firewall.c:85` 上方：仓库里只有 int 版 libuci setter，且 CLI 的 `/tmp/.uci` 增量与 libuci 的 ctx 提交混用会互相覆盖。

### 13. 自定义特征（`fwx_custom_feature.c`）
先纠正一条审计结论：**「保存成功但永不下发内核」不成立**。`set_custom_feature` 确实调 `reload_feature()`，而上游 `main.c` 的 `reload_feature()` 会走 `fwx_load_feature_to_kernel()`，我们的下发钩子正是插在这个函数里（`patch_fwxd_ext.py` 的 `MAIN_ANCHOR` 锚在 `fclose(fp)` 之后），所以自定义特征会被重新下发。

真正的缺口是两个，都已修：
- `fwx_custom_feature.c:987` `set_custom_feature` 保存成功后没补名称表。`reload_feature()` 内部先 `init_app_name_table()` 清空重建（只含官方名字），于是**保存成功后自定义 App 的名字立刻变空白**，直到重启 fwxd。现在 reload 成功后调用 `fwx_custom_feature_add_app_names()`，失败只 `LOG_WARN` 不影响保存结果。
- `fwx_ext_compat.c:2157` `add_app_name_to_table` 是纯追加、无同 id 覆盖。每次保存都重放全部条目 → 累积到 `MAX_SUPPORT_APP_NUM` 满，之后新名字全部被丢弃。改为同 id 覆盖（改名后 `return 0`），容量检查移到循环之后。

`fwx_custom_feature_append_class_apps()`（分类列表拼接）**仍然零调用者**，且上游 `fwx_ubus.c` 里 grep `class_map` 为 0，没有可挂的锚点；同时当前没有任何前端页面调 `get_custom_feature*`，所以这个缺口暂不可达——等有 UI 时再接线（已在代码注释里标注）。

---

## 五、告警链路（原来整条不存在）

### 14. `patches/alert/fwx-alert.sh` 重写（48 → 140 行）
- `comm -13 "$SEEN" "$MACLIST"` 第二参数是 **MAC 字符串不是文件**，报错被 `2>/dev/null` 吞掉 → 新设备告警 100% 不触发。现在先把当前设备与已见设备各落到 `$ST/cur.mac`、`$ST/seen.mac` 两个真文件再 `comm`（`fwx-alert.sh:90,92`）。
- 状态文件改「写 `.tmp` 再 `mv -f`」原子替换；用 `mkdir` 做互斥锁（busybox 不一定有 `flock`），锁里存时间戳，超过 600 秒视为崩溃残留。
- 原来每台新设备都重拉一次全量设备列表，现在只拉一次（`count=200`），按 MAC 在本地查名字。
- 拦截数告警改为「增量 ≥ 10 且距上次 ≥ 1 小时」，避免计数抖动每 5 分钟刷一条。
- `curl` 缺失时明确 `logger -t fwx-alert`，不再静默丢。

### 15. `patches/alert/95-fwx-alert`（新增）
uci-defaults 里注册 `*/5 * * * * /usr/bin/fwx-alert`。选择「cron 常驻」而不是「开关打开再注册」，是因为脚本自身在 `fwx.alert.enable=0` 时立刻退出，常驻零副作用；按需注册会漏掉刚打开开关那 5 分钟。安装点用 luci 包的 `root/` 目录（`luci.mk:255` 会 `cp -pR $(PKG_BUILD_DIR)/root/* $(1)/`，`root/etc/uci-defaults/*` 自动注册），已在本机重打包产物里验证：`usr/bin/fwx-alert` 与 `etc/uci-defaults/95-fwx-alert` 均为 `-rwxr-xr-x`。

### 16. `patches/accel/fwx_accel.lua:11`
告警配置的两条 entry 原本写在 `if not nixio.fs.access("/etc/config/fwx") then ... return end` 分支**里面**——正常设备必然有该文件，所以这两个 entry 从未注册，系统页调 `get_alert_cfg`/`set_alert_cfg` 恒 404。已提到 `index()` 最前面；同时把匿名闭包 `function() get_alert_cfg() end` 改成 `call("get_alert_cfg")`（`module(...)` 下匿名闭包拿不到全局，属第二层隐藏 bug）；所有 uci cursor 补 `close()`；`set_alert_cfg` 增加 `url` 必须以 `http(s)://` 开头的校验（否则 curl 会把地址当文件名）。

---

## 六、升级 / 安装链路（`scripts/router-upgrade.sh`，install.sh）

| 位置 | 问题 | 处理 |
|---|---|---|
| 原 L47-53 | `sha256` 校验被 `command -v sha256sum` 包着，缺命令就**整段跳过** | 缺 `sha256sums` 或缺命令都直接 die |
| 原 L57-58 | `m_kernel=unknown` 只警告 | 非 `--force` 直接 die；并补「包内有 fwx.ko 但内核不匹配」的拦截 |
| 原 L124-143 | 单包 `opkg install` 失败只 `FAIL=1` 继续装，随后**无条件**起服务、无回滚、marker 不写（`--check` 仍报最新） | 装前备份已安装包的全部文件，失败即 `restore_all()` 回滚并 die；成功才写 marker |
| 新增 2.5 段（`router-upgrade.sh:105`） | 无 overlay 空间预检，ENOSPC 时落入半装状态 | `need_kb = Σipk×3 + 4096` 与 `df -k /overlay` 比较，不足即 die |
| 原起服务段 | 固定 `sleep 2` 后不确认 fwxd 是否活着 | `wait_ubus()` 轮询最多 10×1s；无应答立刻回滚并 die |
| 原 L274 | `grep -q '"code": 2000'` 判 fwxd 健康，但 ubus 输出是紧凑 JSON（无空格）→ **恒为 false** | 改为 `'"code"[[:space:]]*:[[:space:]]*2000'` |
| `pkg_name()` | `sed 's/_[0-9].*$//'` 把 `libfwx_common_1.0-r1_all` 截成 `libfwx` | 改为按版本分隔位截断，实测三种包名都正确 |
| `ORDER` 排序 | `luci-app-fwx` 是前缀匹配，会把 15 个 `luci-app-fwx-*` 全卷进来且顺序不定 | 先 `opkg list-installed` 取真实包名再按前缀分组 |
| 编号 | 两个「7.」、`6c` 排在 7 之后 | 统一为 0/1/2/2.5/3/4/5/6/7/8/9 |

取舍写在代码注释里：回滚只覆盖「已安装包的文件」，不做 opkg 版本级回退（离线环境拿不到旧 ipk），所以回滚后 `opkg list-installed` 里的版本号仍是新的，但磁盘文件与运行时已回到旧版；备份目录 `/tmp/fwx-upgrade-backup` 只在成功路径删除，失败时保留供人工核对。

### 17. `scripts/fwx-update.sh:98`
降级保护用 `sort -V`，busybox 没有该选项 → `LOWEST` 恒空，整段失效。改为纯 awk 的 `ver_lt()` 逐段数值比较，7 组用例实测通过（`2.5.9 < 2.5.10`、`2.10 >= 2.9`、`2.5 >= 2.5.0`、`2.5.10-rc1` 不判为降级等）。

### 18. `scripts/make_bundle.sh`
`manifest` 的 `pkg_list` 与 `sha256sums` 原来各自枚举一遍目录，信息可能不一致 → 改为单次枚举、两处共用。

---

## 七、其他

- `scripts/router-net-diag.sh:37`：`ping -M do` 在 busybox 下不存在，命令直接失败 → 100/1400/1500 全判「不通」，把正常 MTU 误诊成故障。改为先探测是否支持，不支持时明确打印「下面的 1500 字节结果不可信」。

---

## 八、审计结论被推翻或修正的（重要）

1. **「自定义特征保存后永不下发内核」——不成立**。`reload_feature()` → `fwx_load_feature_to_kernel()` → 我们的下发钩子，链路是通的。真问题是名称表（见 §13）。
2. **「`active_app.list` 条目没有 `id` 字段」——错误**。固件里的 `dashboard.htm` 明确用 `app.id`，条目含 `id/name/domain/mac`。
3. **「`fwxd` 二进制里没有 `get_daily_top_apps` 等 8 个 API」——过时**。`docs/project-review.md` 说 24.10.4 没有这些 API，但 b99 的 `fwxd` 二进制里 8 个名字全部存在。

## 九、未修 / 待验证

| 项 | 原因 |
|---|---|
| `fwx_custom_feature_append_class_apps()` 零调用 | 上游无可挂锚点，且当前无 UI 触达，暂不可达 |
| `feature.cfg` 里 finance 用 id 14、9/12/13 空缺 | 需要上游 `fwx.h` 的 `MAX_APP_TYPE` 才能判断是否越界 |
| `g_rw_macs` 静态缓存无锁 | 需确认 fwxd 是否多线程 |
| `router-pppoe-diag.sh` 的 `kill` 无 `wait`、`ifup wan` 真重拨 | 属「只读诊断」名不副实，需重新设计而不是小修 |
| `scripts/build.sh` 部分缩进不统一 | 纯风格 |
| `patches/theme/` 空目录仍在 `build.yml` 的 `paths-ignore` 里 | 无害 |

## 十、真机验证清单（本地无法验证的部分）

1. 跑一次全量构建（CI 或本机 Linux），确认 C 改动编译通过、`check_c_sanity.py` 与 `check_api.py` 通过。
2. 刷入后进简易模式，逐页看数据是否非空（这是 §8 信封修复的最终证据）。
3. 系统页改防火墙五项 → 保存 → 重新进入，确认五项都保留（§12）。
4. 添加一条自定义特征 → 保存 → 看应用列表里名字是否还在（§13，无需重启 fwxd）。
5. 接一台新设备上线，看 5 分钟内是否有告警推送（§14）。
6. 在测试机上故意装一个坏包，确认回滚后设备仍能正常上网、`--check` 不再报「最新」（§六）。

## 附：本地可复现的验证命令

```bash
export PATH="/c/Program Files/Git/bin:$PATH"   # Windows 上 bash 不在 PATH
cd repo
python scripts/lint_all.py                     # 8 项门禁，应全绿
bash -n scripts/build.sh scripts/router-upgrade.sh scripts/fwx-update.sh \
        scripts/ui_repack.sh scripts/make_bundle.sh scripts/router-net-diag.sh
cd patches/ui && npm ci && npm run build       # 重建 dist；CI 会校验 dist 与 src 同步
bash scripts/ui_repack.sh <整合包目录> .        # 只换前端的重打包，末行输出 RESULT
```
