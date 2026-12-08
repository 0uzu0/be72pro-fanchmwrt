#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""快速门禁：python / shell / lua / JS / Vue / ucode 模板 / dist 新鲜度 / 组件完整性

用法：python3 scripts/lint_all.py
返回非 0 = 有硬错误，应立即停止构建（不要跑满 80 分钟才发现）。

设计约束（2026-11-30 重写的原因）：
  Vue 化之后 `patches/*/*.htm` 一个都不剩了，旧版 check_page_js() 实际检查 0 段 JS，
  却照样打印「[v] 全部通过」—— 这正是 project-review.md 里 A4「页面 JS 零实测」
  的回归形态：门禁在，但检查对象消失了，失败变成静默。所以这里所有检查都必须
  **打印实际检查数量**，数量为 0 且该类别应当有文件时直接判失败。
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UI = os.path.join(ROOT, "patches", "ui")
DIST = os.path.join(UI, "dist")
fails = []
warns = []

# 不参与门禁的目录：npm 依赖、git 元数据、缓存
SKIP_DIRS = {"node_modules", ".git", "__pycache__", "dist-preview", ".vite"}
# Vue 内置组件，不需要 import
VUE_BUILTIN = {"Teleport", "Transition", "TransitionGroup", "KeepAlive",
               "Suspense", "Component", "Slot"}


def src_files(*patterns):
    """glob 但不进 node_modules 等目录。

    以前 `patches/**/*.sh` 会把 node_modules 里的脚本一起 bash -n（fengari 依赖的
    readline-sync 就带一个 read.sh），CI 上 npm ci 之后文件数会莫名其妙变多。
    """
    out = []
    for pat in patterns:
        for p in glob.glob(pat, recursive=True):
            parts = os.path.normpath(p).replace("\\", "/").split("/")
            if any(s in SKIP_DIRS for s in parts):
                continue
            out.append(p)
    return sorted(set(out))


def have(cmd):
    return shutil.which(cmd) is not None


def run(cmd):
    """cmd 为 list，避免 shell 引号在不同平台上表现不一致"""
    try:
        return subprocess.run(cmd, capture_output=True, text=True,
                              encoding="utf-8", errors="replace")
    except OSError as e:
        r = subprocess.CompletedProcess(cmd, 127, "", str(e))
        return r


def read(p):
    return open(p, encoding="utf-8", errors="replace").read()


def rel(p):
    return os.path.relpath(p, ROOT).replace("\\", "/")


def node_check(code, suffix=".mjs", label=""):
    """node --check 一段 JS。suffix 用 .mjs 以允许 import/export（ESM）"""
    fd, tmp = tempfile.mkstemp(suffix=suffix)
    os.close(fd)
    try:
        open(tmp, "w", encoding="utf-8").write(code)
        r = run(["node", "--check", tmp])
        if r.returncode != 0:
            # node 把错误打在 stderr 首行，末行是 "Node.js vX.Y.Z" 横幅，取有信息的那行
            lines = [l for l in (r.stderr or r.stdout).splitlines()
                     if l.strip() and not l.startswith("Node.js v")]
            msg = " | ".join(lines[:2]) if lines else "?"
            fails.append("JS 语法 %s: %s" % (label, msg[:180]))
            return False
        return True
    finally:
        os.unlink(tmp)


def lua_check(code, label):
    fd, tmp = tempfile.mkstemp(suffix=".lua")
    os.close(fd)
    try:
        open(tmp, "w", encoding="utf-8").write(code)
        r = run(["lua", "-e", "local f,e=loadfile('%s'); if not f then print(e) os.exit(1) end"
                 % tmp.replace("\\", "/")])
        if r.returncode != 0:
            fails.append("lua 语法 %s: %s" % (label, (r.stdout or r.stderr).strip()[:180]))
            return False
        return True
    finally:
        os.unlink(tmp)


# ------------------------------------------------------------------ 1. python
def check_python():
    """进程内 compile()：不落 __pycache__，也不为每个文件起一个解释器"""
    files = sorted(glob.glob(os.path.join(ROOT, "scripts", "*.py")))
    for f in files:
        try:
            compile(read(f), f, "exec")
        except SyntaxError as e:
            fails.append("py 语法 %s:%s: %s" % (rel(f), e.lineno, e.msg))
    print("  [py] %d 个" % len(files))


# ------------------------------------------------------------------ 2. shell
def check_shell():
    """scripts/*.sh 与 patches/**/*.sh 都要查。

    旧版只查 scripts/，于是 patches/alert/fwx-alert.sh 这种「装到路由器上定时跑」
    的脚本完全没有语法门禁 —— project-review.md 的 A3 事故（rule_manager 多了个
    end，一个月没运行过）就是这一类。
    """
    files = src_files(
        os.path.join(ROOT, "scripts", "*.sh"),
        os.path.join(ROOT, "patches", "**", "*.sh"),
    )
    if not have("bash"):
        print("  [sh] %d 个（无 bash，跳过）" % len(files))
        return
    n = 0
    for f in files:
        r = run(["bash", "-n", f])
        n += 1
        if r.returncode != 0:
            fails.append("shell 语法 %s: %s" % (rel(f), (r.stderr or r.stdout).strip()[:200]))
    print("  [sh] %d 个（含 patches/**）" % n)


# ------------------------------------------------------------------ 3. lua
def lua_template_blocks(src):
    """按 LuCI 的规则把 .htm 模板切成 Lua 代码块。

    和 template_parser.c 保持一致：找到 `<%` 后一路找到**第一个** `%>`；
    `<%` 后紧跟的 `-` 是「裁剪前导空白」标记、`%>` 前的 `-` 是「裁剪尾随空白」标记，
    两者都不是代码。`#`（注释）/ `+`（include）/ `:`（i18n）不是 Lua，跳过；`=` 是表达式。

    历史事故：旧实现用 `<%(?![-+=#+:])` 正则直接抓内容，没去掉结尾的 `-`，
    于是 `<% ... -%>` 被当成「代码以减号结尾」→ CI 报 unexpected symbol near '<eof>'。
    本机没有 lua 解释器时走 fengari 那条路（那个脚本处理了 `-`），所以这个 bug 只在 CI 暴露。
    """
    out = []
    i = 0
    while True:
        s = src.find("<%", i)
        if s < 0:
            break
        e = src.find("%>", s + 2)
        if e < 0:
            break
        inner = src[s + 2:e]
        if inner.startswith("-"):
            inner = inner[1:].lstrip(" \t")
        if inner.endswith("-"):
            inner = inner[:-1].rstrip(" \t")
        kind = inner[:1]
        if kind == "=":
            out.append(("expr", inner[1:]))
        elif kind not in ("#", "+", ":"):
            out.append(("code", inner))
        i = e + 2
    return out


def check_lua():
    """lua 脚本 + LuCI Lua 模板（.htm 里的 <% %>）

    没有 lua 解释器时不再直接放弃：改走 node + fengari（跑在 JS 里的 Lua 5.3）编译一遍。
    fengari 是 patches/ui 的 devDependency，CI 跑过 npm ci 就有；本机没装则照旧跳过。
    这条补的是历史盲区：模板里的 Lua 以前从未被检查过，而模板语法错一次就是整页 500
    （见 docs/audit-fixes.md「登录页 500」）。
    """
    files = src_files(os.path.join(ROOT, "patches", "**", "*.lua"))
    pages = src_files(os.path.join(ROOT, "patches", "**", "*.htm"))
    has_lua = have("lua")
    if not has_lua:
        bridge = os.path.join(UI, "tools", "lua-compile.cjs")
        if have("node") and os.path.exists(bridge):
            r = run(["node", bridge] + files + pages)
            out = [l for l in (r.stdout or "").splitlines() + (r.stderr or "").splitlines() if l.strip()]
            if r.returncode == 2:
                print("  [lua] %d 个脚本 + %d 个模板（未安装 fengari，跳过语法检查）"
                      % (len(files), len(pages)))
                return
            if r.returncode != 0:
                fails.extend(out[-10:] or ["模板/脚本 Lua 语法检查失败"])
            print("  [lua] %d 个脚本 + %d 个模板（fengari 编译校验）" % (len(files), len(pages)))
            return
        print("  [lua] %d 个脚本 + %d 个模板（无 lua 解释器，跳过语法检查）"
              % (len(files), len(pages)))
        return
    for f in files:
        lua_check(read(f), rel(f))
    n_tpl = 0
    for p in pages:
        for i, (kind, code) in enumerate(lua_template_blocks(read(p))):
            if not code.strip():
                continue
            n_tpl += 1
            # 表达式块要包一层 return(...) 才是合法 chunk；代码块原样编译
            snippet = ("\nreturn (" + code + "\n)") if kind == "expr" else code + "\n"
            lua_check(snippet, "%s[#%d]" % (rel(p), i))
    print("  [lua] %d 个脚本 + %d 个模板块" % (len(files), n_tpl))


# ------------------------------------------------------------------ 4. JS
def check_js():
    """patches/ui/src 与 dist 里的独立 .js"""
    files = sorted(
        glob.glob(os.path.join(UI, "src", "**", "*.js"), recursive=True) +
        glob.glob(os.path.join(DIST, "assets", "*.js"))
    )
    if not files:
        fails.append("JS 检查对象为 0 个（patches/ui 目录结构变了？门禁已失效）")
        print("  [js] 0 个 —— 检查对象消失")
        return
    if not have("node"):
        print("  [js] %d 个（无 node，跳过语法检查）" % len(files))
        return
    for f in files:
        node_check(read(f), label=rel(f))
    # LuCI 的 JS 类模块（顶层有 return）不能用 node --check，单独按 LuCI 的方式包一层校验
    luci_js = src_files(os.path.join(UI, "shell", "*.js"))
    if luci_js and have("node"):
        tool = os.path.join(UI, "tools", "check-luci-js.cjs")
        if os.path.exists(tool):
            r = run(["node", tool] + luci_js)
            if r.returncode != 0:
                fails.extend([l for l in ((r.stderr or "") + (r.stdout or "")).splitlines() if l.strip()])
    print("  [js] %d 个（node --check）+ %d 个 LuCI 类模块" % (len(files), len(luci_js)))


# ------------------------------------------------------------------ 5. Vue
IMPORT_RE = re.compile(r"""import\s+\w+\s+from\s+['"](\.{1,2}/[^'"]+\.vue)['"]""")


def check_vue():
    """单文件组件：结构 + <script setup> 语法 + import 目标存在"""
    files = sorted(glob.glob(os.path.join(UI, "src", "**", "*.vue"), recursive=True))
    if not files:
        fails.append("Vue 组件为 0 个（patches/ui/src 结构变了？门禁已失效）")
        print("  [vue] 0 个 —— 检查对象消失")
        return
    n_script = 0
    for f in files:
        src = read(f)
        if "<template>" not in src:
            fails.append("Vue 结构 %s: 缺 <template>" % rel(f))
        for m in re.finditer(r"<script([^>]*)>(.*?)</script>", src, re.S):
            n_script += 1
            if have("node"):
                node_check(m.group(2), label="%s<script>" % rel(f))
        # import 的相对 .vue 目标必须存在（改名/删文件后 dist 会悄悄少一页）
        for m in IMPORT_RE.finditer(src):
            tgt = os.path.normpath(os.path.join(os.path.dirname(f), m.group(1)))
            if not os.path.exists(tgt):
                fails.append("Vue 引用缺失 %s -> %s" % (rel(f), m.group(1)))
    print("  [vue] %d 个组件 / %d 个 script 块" % (len(files), n_script))

    # 模板层：用 @vue/compiler-sfc 真编一遍。
    # `[vue]` 只查脚本语法与 import 目标，`[dist]` 只比内容指纹 —— 两关都过但模板编译不过
    # 的情况真的发生过（v-else 链被拆断，`npm run build` 直接失败而 lint 全绿）。
    tpl_tool = os.path.join(UI, "tools", "check-vue-tpl.cjs")
    if have("node") and os.path.exists(tpl_tool):
        r = run(["node", tpl_tool] + files)
        if r.returncode == 2:
            print("  [tpl] 跳过（未安装 @vue/compiler-sfc）")
        elif r.returncode != 0:
            fails.extend([l for l in ((r.stderr or "") + (r.stdout or "")).splitlines() if l.strip()])
        else:
            print("  [tpl] %d 个模板编译通过" % len(files))


# ------------------------------------------------------------------ 6. ucode 模板
src_holder = [None]

UC_BLOCK_OPEN = {"#": "#}", "%": "%}", "{": "}}"}


def ucode_blocks(src):
    """按 ucode 模板语法切块：{# 注释 #} / {% 语句 %} / {{ 表达式 }}。

    返回 ([(kind, content, line)], [错误])。规则与 ucode 解析器一致：找到开标记后
    一直找到**第一个**对应结束符 —— 所以块里再出现开标记，会导致提前截断（和 LuCI
    Lua 模板的 `<% %>` 是同一类坑，登录页踩了就是 500 + 进不去后台）。
    """
    out, errs = [], []
    i, n = 0, len(src_holder[0])
    src = src_holder[0]
    while i < n:
        j = src.find("{", i)
        if j < 0:
            break
        nxt = src[j + 1:j + 2]
        close = UC_BLOCK_OPEN.get(nxt)
        if close is None:
            i = j + 1
            continue
        kind = {"#": "注释", "%": "语句", "{": "表达式"}[nxt]
        line = src.count("\n", 0, j) + 1
        k = src.find(close, j + 2)
        if k < 0:
            errs.append("第 %d 行的%s块没有结束符 %s" % (line, kind, close))
            break
        content = src[j + 2:k]
        for bad in ("{#", "{%", "{{"):
            if bad in content:
                errs.append("第 %d 行的%s块里又出现 %s（会被提前截断）" % (line, kind, bad))
        out.append((kind, content, line))
        i = k + len(close)
    return out, errs


UC_OPENERS = {"if": "if", "for": "for", "while": "while", "function": "function", "try": "try"}
UC_CLOSERS = {"endif": "if", "endfor": "for", "endwhile": "while",
              "endfunction": "function", "endtry": "try"}


def check_ucode():
    """ucode 模板（.ut）：块配对 + 语句嵌套 + 提前截断 + 登录页必备字段。

    为什么这么细：CI 里没有 ucode 解释器，而模板语法错一次就是「登录页 500、后台进不去」。
    静态检查抓不到 ucode 语义错误，但能把最常见的三类挡住：
      ① 块没闭合 / 块里又出现开标记（提前截断）
      ② if/for/while/function/try 没配平
      ③ sysauth.ut 少了用户名/密码字段（改了字段名 = 登录永远失败）
    """
    files = src_files(os.path.join(ROOT, "patches", "**", "*.ut"))
    for f in files:
        src = read(f)
        src_holder[0] = src
        blocks, errs = ucode_blocks(src)
        for e in errs:
            fails.append("ucode %s: %s" % (rel(f), e))

        stack = []
        for kind, content, line in blocks:
            if kind != "语句":
                continue
            for stmt in re.split(r"[;\n]", content):
                s = stmt.strip()
                m = re.match(r"^(if|elif|else|endif|for|endfor|while|endwhile|"
                             r"function|endfunction|try|catch|endtry)\b", s)
                if not m:
                    continue
                kw = m.group(1)
                if kw in UC_OPENERS:
                    stack.append((UC_OPENERS[kw], line))
                elif kw in ("elif", "else"):
                    if not stack or stack[-1][0] != "if":
                        fails.append("ucode %s: 第 %d 行的 %s 没有对应的 if" % (rel(f), line, kw))
                elif kw == "catch":
                    if not stack or stack[-1][0] != "try":
                        fails.append("ucode %s: 第 %d 行的 catch 没有对应的 try" % (rel(f), line))
                else:
                    want = UC_CLOSERS[kw]
                    if not stack or stack[-1][0] != want:
                        fails.append("ucode %s: 第 %d 行的 %s 与栈顶不匹配（栈顶 %s）"
                                     % (rel(f), line, kw, stack[-1][0] if stack else "空"))
                    else:
                        stack.pop()
        for want, line in stack:
            fails.append("ucode %s: 第 %d 行打开的 %s 没有闭合" % (rel(f), line, want))

        # 登录页：装到设备上叫 sysauth.ut，仓库里叫 login.ut —— 统一按「含用户名输入框」判定
        if f.endswith("sysauth.ut") or "luci_username" in src:
            # 只查「表单属性」，且先把注释剥掉 —— 注释里提到字段名不算数
            body = re.sub(r"\{#.*?#\}", "", src, flags=re.S)
            for need in ('name="luci_username"', 'name="luci_password"', 'method="post"'):
                if need not in body:
                    fails.append("ucode %s: 登录页缺少 %s（登录会永远失败）" % (rel(f), need))
    print("  [ucode] %d 个模板（块配对 / 语句嵌套 / 登录页字段）" % len(files))

# ------------------------------------------------------------------ 7. dist 新鲜度
def check_dist():
    """dist 是入仓产物（build.sh 直接取用，CI 不跑 npm），所以必须验证它没落后于 src。

    做法：每个视图取模板里最长的中文串当指纹，要求它出现在 dist/assets/app.js 里。
    内容比对而非 mtime —— 克隆出来的仓库 mtime 全一样，比 mtime 没有意义。
    """
    if not os.path.isdir(DIST):
        fails.append("缺少 patches/ui/dist（先 cd patches/ui && npm i && npm run build）")
        print("  [dist] 不存在")
        return
    app = os.path.join(DIST, "assets", "app.js")
    if not os.path.exists(app):
        fails.append("缺少 patches/ui/dist/assets/app.js")
        print("  [dist] 缺 app.js")
        return
    blob = read(app)
    views = sorted(glob.glob(os.path.join(UI, "src", "views", "*.vue"))) + \
        [os.path.join(UI, "src", "App.vue")]
    stale = []
    for v in views:
        cands = re.findall(r"[\u4e00-\u9fa5][\u4e00-\u9fa5A-Za-z0-9（）()·、：:，,。.\-]{3,}", read(v))
        cands = sorted(set(cands), key=len, reverse=True)[:8]
        if cands and not any(c in blob for c in cands):
            stale.append(os.path.basename(v))
    if stale:
        fails.append("dist 落后于源码（这些视图的内容在 dist/assets/app.js 里找不到：%s）"
                     " —— 重新 npm run build 并提交 dist" % ", ".join(stale))
    # 壳页面引用的资源必须真实存在
    for name in ("index.html",):
        p = os.path.join(DIST, name)
        if os.path.exists(p):
            for m in re.finditer(r"""(?:src|href)="[^"]*?/assets/([^"]+)\"""", read(p)):
                if not os.path.exists(os.path.join(DIST, "assets", m.group(1))):
                    fails.append("dist/%s 引用了不存在的 assets/%s" % (name, m.group(1)))
    print("  [dist] %d 个视图指纹 %s" % (len(views), "全部命中" if not stale else "有缺失"))


# ------------------------------------------------------------------ 8. 菜单与视图一致
def check_nav():
    """App.vue 的 NAV 列表必须覆盖 src/views 下所有视图，且组件都 import 了"""
    app = os.path.join(UI, "src", "App.vue")
    if not os.path.exists(app):
        return
    src = read(app)
    views = {os.path.splitext(os.path.basename(p))[0]
             for p in glob.glob(os.path.join(UI, "src", "views", "*.vue"))}
    imported = set(re.findall(r"import\s+(\w+)\s+from\s+['\"]\./views/(\w+)\.vue['\"]", src))
    imported_names = {b for _, b in imported}
    missing = sorted(views - imported_names)
    if missing:
        warns.append("App.vue 未挂载的视图：%s（写了页面但进不去）" % ", ".join(missing))
    nav = re.search(r"const NAV\s*=\s*\[(.*?)\]", src, re.S)
    if nav:
        ids = re.findall(r"id:\s*'([^']+)'", nav.group(1))
        if len(ids) != len(set(ids)):
            fails.append("App.vue NAV 里有重复 id")
        if not ids:
            fails.append("App.vue NAV 解析为空")
    print("  [nav] %d 个视图 / %d 个已挂载" % (len(views), len(imported_names)))


def check_components():
    """每个视图模板里用到的大写标签（Vue 组件）必须在本文件 import 过。

    `<script setup>` 下没 import 的标签会被编译成 resolveComponent()，运行时解析不到就
    **原样当原生标签渲染成空元素**，只在控制台留一条 warning，页面上什么都不报。
    AppFilter.vue 的 <Tabs> 就这么丢掉了整条页签栏（行为管理页只剩一半），
    而当时的 check_nav 只校验「视图被 App.vue 挂载」，覆盖不到层内组件。
    """
    targets = (sorted(glob.glob(os.path.join(UI, "src", "views", "*.vue"))) +
               sorted(glob.glob(os.path.join(UI, "src", "components", "*.vue"))) +
               sorted(glob.glob(os.path.join(UI, "src", "*.vue"))))
    n = 0
    for f in targets:
        src = read(f)
        tpl = re.search(r"(?s)<template>(.*)</template>", src)
        if not tpl:
            continue
        used = set(re.findall(r"<([A-Z][A-Za-z0-9]*)", tpl.group(1)))
        imported = set(re.findall(r"import\s+([A-Z][A-Za-z0-9]*)\s+from", src))
        # Vue 内置组件（<Teleport>/<Transition>…）不需要 import
        missing = sorted(used - imported - VUE_BUILTIN)
        n += 1
        if missing:
            fails.append("组件未 import %s: %s" % (rel(f), ", ".join(missing)))
    print("  [cmp] %d 个文件" % n)


def check_shell_page():
    """把 Lua 壳真跑一遍：controller 的 index() + page.htm 的渲染（fengari 做 Lua VM）。

    这一层是最容易「改错一行整页 500」的地方（历史事故：登录页 500、fwx_accel entry 404），
    以前只做语法编译，跑不到「entry 数量对不对、模板渲染出什么」。
    """
    tool = os.path.join(UI, "tools", "check-shell.cjs")
    if not (have("node") and os.path.exists(tool)):
        print("  [shell] 跳过（无 node 或缺 tools/check-shell.cjs）")
        return
    r = run(["node", tool, ROOT])
    out = [l for l in ((r.stdout or "") + "\n" + (r.stderr or "")).splitlines() if l.strip()]
    if r.returncode == 2:
        print("  [shell] 跳过（未安装 fengari）")
        return
    if r.returncode != 0:
        fails.extend(out[-8:] or ["Lua 壳冒烟测试失败"])
        return
    print("  [shell] controller + 模板渲染")


def main():
    print("== lint_all ==")
    check_python()
    check_shell()
    check_lua()
    check_shell_page()
    check_js()
    check_vue()
    check_ucode()
    check_dist()
    check_nav()
    check_components()
    for w in warns:
        print("  [warn] %s" % w)
    if fails:
        print("\n[x] %d 个问题：" % len(fails))
        for f in fails:
            print("   -", f)
        return 1
    print("\n[v] 全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())