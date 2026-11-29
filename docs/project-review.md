# be72pro-fanchmwrt 项目全面评估与改进方案

> 评估时间：2026-11-29 · 项目周期 5 天 / 85 次提交 / 3129 行工具代码 / 11 个 1:1 页面
> 评估原则：**每条建议都必须可独立交付、可回滚；不引入新的运行时不稳定性**

---

## 一、总体判断

项目已经越过了「能出包」的门槛，现在的核心矛盾从**功能有无**转为**工程可靠性**：

- 功能覆盖：DPI 识别 / 审计 / 终端管控 / 流量统计 / 四类加速 / HNAT 联动 / 特征库在线更新 / 整合包增量升级 —— 主线完整
- 主要风险：**构建与运行时的"静默失效"**（补丁锚点失配跳过、lua 语法错误导致守护进程从未运行、页面 JS 假设错误导致整页空白）

5 天里 90% 的构建失败与 100% 的"功能不生效"都源于同一类问题：**错误没有被立刻暴露**，而是被 `|| warn`、幂等跳过、幂等标记、浏览器端异常吞掉。

---

## 二、架构评估

### 2.1 现状结构

```
GitHub Actions
  └─ build.sh (584 行)
       ├─ 1/8  取源码（RJ 底座 + fcm2410 fwx 生态 + fanchmwrt-packages 页面包）
       ├─ 2/8  搬 fwx 生态（fcm/）+ APPS 页面包（顶层）
       ├─ 2a-x 24 处 cp/rm/sed 覆盖（11 个页面 + 主题 + 菜单注入 + accel 并入）
       ├─ 2b   patch_fwxd_ext.py (913 行，字符串锚点注入 fwxd 树)
       ├─ 3.x  patch_kernel_extras.py (619 行，fwx 内核 + hnat 补丁)
       ├─ 4-6  defconfig → make → 整合包
       └─ 7    Release
运行时：fwxd(C) ─ ubus ─→ LuCI controller(Lua) ─→ 页面(Lua 模板 + JS)
                            ↑
        fwx.ko(DPI) ─ proc/sys/fwx/* ─ rule_manager(Lua, 10s 巡检)
```

### 2.2 五个结构性问题（全部来自实战事故）

| # | 问题 | 事故证据 | 影响 |
|---|---|---|---|
| A1 | **字符串锚点补丁 + 静默跳过** | accel_opt 未进包（2.3.8）、锚点失配只打 `[!]` | 补丁"看起来成功"但功能缺失 |
| A2 | **构建顺序隐式依赖** | build-41/43/44/49 四次因 cp 目标目录不存在 | 每次排查 80 分钟 |
| A3 | **运行时脚本无语法门禁** | rule_manager 多余 `end` → 一个月从未运行 | 审计联动/加速/黑名单全部静默失效 |
| A4 | **页面 JS 零实测** | `JSON.parse(已解析对象)` → 10 个页面全部"加载中" | 交付即不可用 |
| A5 | **覆盖清单散落 24 处** | 增删页面要改 build.sh 多处 | 易漏、难 review |

### 2.3 架构方案（按投入产出排序）

**方案 1：补丁系统从"字符串锚点"迁移到 unified diff（高价值，中风险）**
- 用 quilt 风格：`patches/fwxd/0001-fwx-ext.patch` 由 `diff -u` 生成，`patch -p1 --forward` 应用
- 关键收益：锚点失配 = **构建立即失败**（patch 返回非 0），不再静默跳过；补丁可 review、可 rebase
- 落地方式：**先对新补丁用 diff 格式，旧锚点补丁保持不动**（渐进迁移，避免一次性大改引入 bug）

**方案 2：构建前的四道本地门禁（高价值，低风险）**
```
python3 -m py_compile scripts/*.py           # 补丁脚本语法
for f in $(git ls-files '*.lua'); do lua -e "loadfile('$f')" || exit 1; done   # lua 语法（含 rule_manager/controller）
node --check 页面内嵌 JS（抽取 <script> 段） # 页面 JS 语法
bash -n build.sh + seq_check.py 21 项       # 结构与时序
```
- 已在设备上验证过 lua loadfile 的有效性（rule_manager 就是这样抓出来的）
- 建议固化进 CI 的 step 2（在下载工具链之前执行，**失败 3 分钟知道，不用等 80 分钟编译**）

**方案 3：页面清单驱动（消除 24 处散落覆盖）**
- 新增 `pages.yaml`：
```yaml
- src: patches/dashboard/dashboard.htm
  dst: luci-app-fwx-dashboard/luasrc/view/fwx_dashboard/dashboard.htm
  apis: [get_dashboard_common, get_daily_top_users]
- src: patches/accel/fwx_accel.lua
  dst: luci-app-fwx-system/luasrc/controller/fwx_accel.lua   # 并入
```
- build.sh 用一个循环处理全部覆盖；`apis` 字段直接喂给 check_api（契约唯一来源）
- 收益：新增页面只改 yaml；覆盖与 API 断言不会脱节

**方案 4：运行时自愈（中价值，低风险）**
- fwx.init 启动 rule_manager 时先 `lua -e loadfile` 预检，语法错则写 syslog 并**保持 fwxd 正常**（现在是 procd 反复 respawn 但无提示）
- install.sh 末尾增加 `selftest`：所有关键 API 调一遍 + 页面文件存在性 + 服务状态，结果写 `/etc/fwx_selftest.json`（用户/自动化都能读）

**方案 5：版本与变更自动化（低价值，极低风险）**
- VERSION 与 CHANGELOG 从 conventional commits 生成；Release notes 自动附「本版修复清单」

---

## 三、设计图评估

### 3.1 已对齐（11/17 view）

仪表盘（g4 指标 + 接口流量/网络状态 + 活跃应用/主机）、审计、终端、流量/会话、特征库、白名单、黑名单、MAC 过滤、应用过滤、系统、加速页。

### 3.2 结构性差距

| 差距 | 现状 | 建议 |
|---|---|---|
| **样式重复** | 10 个页面各自内嵌 30-50 行同构 CSS（ds-card/ds-grid/form-grid） | 抽成 `luci/view/fwx_widgets/*.htm` 组件（`<%+fwx_widgets/card%>`），每页只写结构 |
| **设计令牌漂移** | design-system.css 里硬编码色曾与主题偏差 | 令牌集中在 `:root` 且**只引用主题变量**（已做），建议再加一层 `tokens.json` 生成 CSS，避免手改漂移 |
| **缺浅色设计稿** | 设计稿只有暗色（#0d1117 系） | 声明「跟随主题」并补两套色板对照表；深色自动切换（按时间）作为可选开关 |
| **图表不一致** | 会话曲线手写 SVG，其他页面无图 | 抽一个 30 行无依赖的 mini-chart（折线/柱）组件，供流量/会话/命中统计复用 |
| **移动端** | 设计稿有 62px 图标侧栏 | 实际未验证；建议用响应式断点（≤768px 侧栏收成图标），只加媒体查询不加结构 |

### 3.3 设计层面的一个"反向建议"

设计稿里的「依赖能力」「逐小时/30天流量」「累计应用时长」目前**没有数据源**。与其造数据，不如：
- 把「依赖能力」做成**真实探针**（特征库版本/内核版本/模块加载/proc 可写性）——全部真实可得，已有 API
- 「逐小时流量」用**客户端采样归档**实现：页面每 5 分钟读 `system_status.flow` 快照写入 localStorage，滚动 24 小时柱图——**零后端改动、数据真实**（首次打开无历史，从当刻开始积累）
- 「累计应用时长」等 fwxd 侧有统计再上，**不在 UI 造假**

---

## 四、功能评估与创新方向

### 4.1 现状功能矩阵

| 能力 | 状态 | 数据链路 |
|---|---|---|
| DPI 应用识别 | ✅ 305 特征 + 自定义 | fwx.ko → active_app |
| 审计（记录/白名单/清空） | ✅ | record_enable → fwxd → /tmp/fwx |
| 终端管控 | ✅ 应用/MAC/黑名单/白名单 | uci → rule_manager → 规则链 |
| 流量统计 | ⚠️ 今日总量/用户榜真实，逐小时/30天缺 | daily_top_users |
| 四类加速 | ⚠️ 位图通道已通（2.3.9 待验证） | uci accel → rule_manager → proc |
| HNAT 联动 | ✅ 实测 | rule_manager hook_toggle |
| 特征库在线更新 | ✅ | feature_online |
| 远程运维 | ✅ fwx-cli | — |

### 4.2 创新方向（按"不引入 bug"的风险从低到高）

**P0（低风险、纯增量、当天可做）**
1. **客户端逐小时流量图**：localStorage 快照 + 24 点柱图（复用 mini-chart），零后端改动
2. **依赖能力探针页**：真实读取模块/内核/特征库/proc 可写性，替代设计稿的空模块
3. **诊断包一键导出**：fwx-cli diag → 收集 fwxd 状态/规则数/接口表/最近日志 → tar.gz 下载（排障神器，且不触碰现有逻辑）

**P1（中等风险、需后端小幅扩展）**
4. **规则命中统计**：rule_manager 在应用规则时累加 per-rule 命中计数（写 /tmp/fwx/rule_hits.json）→ 页面显示"哪条规则真的在拦"，**只加计数不改判定**
5. **配置备份/恢复**：fwx 相关 uci（record/accel/appfilter/macfilter/user_info/feature 自定义）导出为 JSON，页面一键恢复（复用现有 API，不新增格式）
6. **时段管控**：macfilter 已有 `get_mac_filter_time` API（24.10.4 可用）→ 做"上网时段"页面（工作日/周末/时间段），规则由 rule_manager 按时间窗生效

**P2（创新、需要明确设计）**
7. **告警推送**：新设备接入 / 黑名单触发 / 流量超阈值 → ntfy/Server 酱 webhook（只读事件、不拦截流量）
8. **应用画像**：按设备聚合 app 类别分布（游戏/视频/办公）→ 家庭上网行为周报（数据全部来自现有审计）
9. **简易/高级渐进式引导**：高级模式加"回到简易"入口 + 首次进入高级的提示气泡（改善双模式切换体验）

### 4.3 明确不做（风险控制）

- ❌ 内核/底座升级（6.6.94 与驱动、DTS 强耦合）
- ❌ 特征库自动替换（需逐条验证 app_id 兼容）
- ❌ 把 CBI 页面全部重写（11 个已覆盖页面之外，收益低风险高）
- ❌ 用假数据填设计稿的空模块（违反本项目"数据真实"原则）

---

## 五、建议执行顺序（每阶段可独立出包验收）

| 阶段 | 内容 | 风险 | 验收方式 |
|---|---|---|---|
| S1 | 四道本地门禁 + selftest + 单触发纪律 | 极低 | 门禁跑红一次即证有效 |
| S2 | mini-chart 组件 + 逐小时流量图 + 依赖能力探针 | 低 | 页面数据真实可核 |
| S3 | pages.yaml 覆盖清单（迁移 11 页） | 中（仅构建期） | seq_check 22 项全绿 |
| S4 | 规则命中统计 + 配置备份/恢复 | 中 | 只增计数/只读写 uci，不动判定 |
| S5 | 时段管控 + 告警推送 | 中 | 独立页面，开关默认关 |
| S6 | 补丁系统迁移 diff 格式（新补丁先行） | 中高 | 失配即失败，旧补丁保留 |

**贯穿原则**：每阶段一个 VERSION 递增 + 一次构建 + 一次装机验证；任何改动先过 seq_check，lua 改动必须设备 loadfile 验语法，页面改动必须浏览器实测一次（PowerShell/Playwright 均可）。

---

## 六、整改执行记录（2026-11-29）

### 已完成

| 项 | 落地方式 | 验证 |
|---|---|---|
| A1 锚点补丁静默跳过 | **替代 diff 迁移**：锚点未命中改为 `miss()` 汇总 + main 末尾 **exit 3 构建中止**（`FWX_ALLOW_MISS=1` 可放宽）；本轮实测标准树 19 处锚点全部命中、退出 0 | sim 树 patch 全绿 |
| A2 构建顺序 | seq_check 20 项时序检查（已有，逐轮加固） | 全绿 |
| A3 运行时脚本语法 | `scripts/lint_all.py`（py/sh/JS/lua 四类，本地+CI 通用）+ CI "Lint (fast gate)" + lua 改动必须设备 loadfile 验语法 | 本地全绿 |
| A4 页面 JS 实测 | lint_all 用 `node --check` 逐段检查页面 `<script>` | 11 段全过 |
| A5 24 处散落覆盖 | `pages.json` 13 项清单 + 4 类校验（源存在/覆盖一致/反向未登记/inject 识别） | seq_check 全绿 |
| 设计图 样式重复 | design-system.css 组件层 168 行（栅格/卡片/KPI/表单/表格/按钮/标签/进度条/列表/端口芯片/提示区） | CSS 括号平衡 0 |
| 设计图 图表不一致 | `.ds-chart` 规范（折线 accent 2px / 柱 accent 70% / 无网格） | — |
| 设计图 移动端 | ≤900px / ≤640px 两级断点（栅格降列、表单单列、表格横向滚动、按钮换行） | — |
| 设计图 令牌漂移 | v2.3.5 起 `--ds-*` 全部映射主题 HSL 变量 | — |
| P0 逐小时流量 | 流量页 localStorage 5 分钟快照 + 24 点柱图（本机真实采样） | 页面校验通过 |
| P0 依赖能力探针 | 系统页卡片：特征库版本/条数/DPI 版本/内核（真实 API） | 页面校验通过 |
| P0 selftest | 安装器写 `/etc/fwx_selftest.json` 六项快照 | 脚本 bash -n 通过 |
| P1 配置备份 | 系统页「配置备份」：并发拉 6 个真实配置接口 → JSON 下载（只导出，恢复按文件逐项在对应页面操作，避免误写破坏配置） | 页面校验通过 |
| P1 规则效果可视化 | **替代 iptables 计数**：应用过滤页「最近被拦截」直接读 `active_app.drop=1` 实时记录（只读、零后端改动，比解析 iptables 计数器安全） | 页面校验通过 |

### 明确留待（需后端扩展，不在本轮冒险）

| 项 | 阻塞原因 |
|---|---|
| 时段管控 | `get_mac_filter_time` 在 24.10.4 的字段结构未验证，页面写错会改坏现有 MAC 过滤规则 |
| 告警推送 | 需要 fwxd 侧事件钩子（新设备接入/黑名单触发），属后端改造 |
| 配置恢复 | 需逐接口 set 语义确认；当前只提供导出，恢复走页面逐项操作更安全 |
| diff 补丁迁移 | fwxd 源码为 CRLF，diff 生成的脆弱性高于锚点 + fatal 判定；A1 的收益（失败即暴露）已由 miss() 机制拿到 |
| 应用时长统计 | 24.10.4 无 `get_daily_top_apps` / `get_app_type_stats` |
| 逐小时/30 天流量（服务端） | 无 `get_today_traffic` / `get_history_traffic`（已用客户端快照替代 24 小时视图） |

### 留待项处理结果（2026-11-29 第二轮实测）

| 留待项 | 实测 | 处理 |
|---|---|---|
| 时段管控 | `get_mac_filter_time` → **4000 不存在**（两个版本都没实现） | ❌ 需 fwxd 补 C 实现（读 macfilter 时间配置并下发 iptables time 规则），不在本轮冒险 |
| 服务端逐小时/30 天流量 | `/tmp/fwx` 为空、`get_today_traffic`/`get_history_traffic` → 4000 | ❌ 需 fwxd 补统计落盘 + API；已用客户端 24 小时快照替代 |
| 应用时长 | `get_user_records` 有 `online_duration`/`active_duration`（设备维度），`recent_apps` 为空 | ⚠️ 设备维度时长已有；应用维度需 fwxd 记录 per-app 累计，列为后续 |
| **告警推送** | 不需要 fwxd 事件钩子——cron 轮询 + ntfy 即可 | ✅ **已实现**：`/usr/bin/fwx-alert`（新设备接入 / 拦截数增加），系统页配置 uci fwx.alert（enable/url），install.sh 自动装 cron |
| **配置恢复** | 各 set/add API 字段明确 | ✅ **已实现**：系统页「导入配置」只恢复审计设置/白名单/黑名单三类（逐项确认 + 只写这三类，过滤规则明确提示手动），避免误写大面积配置 |
| diff 补丁迁移 | A1 的 miss() + fatal 已拿到同等收益 | ✅ 视为解决（fwxd 源码 CRLF，diff 更脆） |

结论：6 项留待 → **3 项已解决**（告警/配置恢复/diff）、**3 项明确需后端 C 实现**（时段管控/服务端逐小时流量/应用维度时长），均已在页面与文档中如实标注，不造假数据。

### 加速位图实测结论（2026-11-29 17:10）

设备实测 v2.3.9 build 83：
- `rule_manager` 进程在跑（pid 23541），`grep accel_opt /usr/bin/rule_manager` = **5 处**（兼容代码已进包）
- 建立命名段 `config accel 'accel'` 并 `game=1` 后：
  **`/proc/sys/fwx/accel_ids` = 61 个真实 app_id**（2001,2005,...,2111）✓
  → 四类加速的「uci → rule_manager → 内核位图」全链路首次打通
- 遗留：设备上手动测试产生的匿名段（@accel[0]）与命名段并存，已 delete 匿名段
- 修复：build.sh 在 fwxd 的 fwx.config 里默认补命名 accel 段（无则创建），
  新装设备不再依赖页面首次保存

加速剩余观感项（不阻塞）：位图清空需要等 rule_manager 下一个周期（10s），
页面开关后立即查看可能看到旧值——可在加速页加「10 秒后自动刷新」提示。
