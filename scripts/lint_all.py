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
    files = sorted(set(
        glob.glob(os.path.join(ROOT, "scripts", "*.sh")) +
        glob.glob(os.path.join(ROOT, "patches", "**", "*.sh"), recursive=True)
    ))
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
def check_lua():
    """lua 脚本 + LuCI Lua 模板（.htm 里的 <% %>）"""
    files = sorted(glob.glob(os.path.join(ROOT, "patches", "**", "*.lua"), recursive=True))
    pages = sorted(glob.glob(os.path.join(ROOT, "patches", "**", "*.htm"), recursive=True))
    has_lua = have("lua")
    if not has_lua:
        print("  [lua] %d 个脚本 + %d 个模板（无 lua 解释器，跳过语法检查）"
              % (len(files), len(pages)))
        return
    for f in files:
        lua_check(read(f), rel(f))
    n_tpl = 0
    for p in pages:
        for i, code in enumerate(re.findall(r"<%(?![-+=#+:])(.*?)%>", read(p), re.S)):
            if not code.strip():
                continue
            n_tpl += 1
            lua_check(code + "\n", "%s[#%d]" % (rel(p), i))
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
    print("  [js] %d 个（node --check）" % len(files))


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


# ------------------------------------------------------------------ 6. ucode 模板
def check_ucode():
    """ucode 模板（.ut）：标签配对 + if/for 闭合。

    login.ut 这类页面一旦语法错，设备上就是「登录页 500 / 全站进不去」，
    而且 CI 里没有 ucode 解释器可跑，只能做静态配对检查。
    """
    files = sorted(glob.glob(os.path.join(ROOT, "patches", "**", "*.ut"), recursive=True))
    for f in files:
        src = read(f)
        for op, cl, name in (("{#", "#}", "注释"), ("{%", "%}", "语句"), ("{{", "}}", "表达式")):
            if src.count(op) != src.count(cl):
                fails.append("ucode %s: %s 不配对（%d 开 / %d 闭）"
                             % (rel(f), name, src.count(op), src.count(cl)))
        stmts = re.findall(r"\{%(.*?)%\}", src, re.S)
        depth = 0
        for s in stmts:
            s = s.strip()
            if re.match(r"^(if|for|while)\b", s):
                depth += 1
            elif s.startswith(("endif", "endfor", "endwhile")):
                depth -= 1
                if depth < 0:
                    fails.append("ucode %s: 多余的 %s" % (rel(f), s))
                    depth = 0
        if depth != 0:
            fails.append("ucode %s: 有 %d 个未闭合的 if/for" % (rel(f), depth))
    print("  [ucode] %d 个模板" % len(files))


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


def main():
    print("== lint_all ==")
    check_python()
    check_shell()
    check_lua()
    check_js()
    check_vue()
    check_ucode()
    check_dist()
    check_nav()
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
