#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""快速门禁：python / shell / 页面 JS / lua 语法（本地与 CI 通用）

用法：python3 scripts/lint_all.py
返回非 0 = 有硬错误，应立即停止构建（不要跑满 80 分钟才发现）。
"""
import glob
import os
import re
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []


def run(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True, encoding="utf-8", errors="replace")


def check_python():
    files = sorted(glob.glob(os.path.join(ROOT, "scripts", "*.py")))
    for f in files:
        r = run('"%s" -m py_compile "%s"' % (sys.executable, f))
        if r.returncode != 0:
            fails.append("py 语法 %s: %s" % (os.path.basename(f), r.stderr.strip()[:200]))
    print("  [py] %d 个" % len(files))


def check_shell():
    files = sorted(glob.glob(os.path.join(ROOT, "scripts", "*.sh")))
    for f in files:
        r = run('bash -n "%s"' % f)
        if r.returncode != 0:
            fails.append("shell 语法 %s: %s" % (os.path.basename(f), r.stderr.strip()[:200]))
    print("  [sh] %d 个" % len(files))


def check_page_js():
    """页面模板 <script> 段：有 node 用 node --check，否则括号粗检"""
    pages = sorted(glob.glob(os.path.join(ROOT, "patches", "*", "*.htm")))
    have_node = run("node --version").returncode == 0
    n_checked = 0
    for p in pages:
        src = open(p, encoding="utf-8", errors="replace").read()
        blocks = re.findall(r"<script>(.*?)</script>", src, re.S)
        for i, js in enumerate(blocks):
            if not js.strip():
                continue
            n_checked += 1
            if have_node:
                fd, tmp = tempfile.mkstemp(suffix=".js")
                os.close(fd)
                open(tmp, "w", encoding="utf-8").write(js)
                r = run('node --check "%s"' % tmp)
                os.unlink(tmp)
                if r.returncode != 0:
                    fails.append("JS 语法 %s[#%d]: %s" % (
                        os.path.basename(p), i, r.stderr.strip().splitlines()[-1][:160] if r.stderr.strip() else "?"))
            else:
                bal = sum(1 if c == "{" else (-1 if c == "}" else 0) for c in js)
                par = sum(1 if c == "(" else (-1 if c == ")" else 0) for c in js)
                if bal != 0 or par != 0:
                    fails.append("JS 括号不平衡 %s[#%d] (%d,%d)" % (os.path.basename(p), i, bal, par))
    print("  [js] %d 段%s" % (n_checked, "" if have_node else "（无 node，仅括号检查）"))


def check_lua():
    """lua 脚本与页面里的内联 lua（<%% ... %%>）语法；无 lua 解释器时跳过"""
    lua = run("command -v lua").returncode == 0
    if not lua:
        print("  [lua] 无 lua 解释器，跳过（CI 里有）")
        return
    files = sorted(glob.glob(os.path.join(ROOT, "patches", "**", "*.lua"), recursive=True))
    for f in files:
        r = run('lua -e "local f,e=loadfile(\'%s\'); if not f then print(e) os.exit(1) end"' % f)
        if r.returncode != 0:
            fails.append("lua 语法 %s: %s" % (os.path.basename(f), r.stdout.strip()[:200]))
    # 页面里的服务端 lua 块（模板标记之间）
    pages = sorted(glob.glob(os.path.join(ROOT, "patches", "*", "*.htm")))
    n_tpl = 0
    for p in pages:
        src = open(p, encoding="utf-8", errors="replace").read()
        blocks = re.findall(r"<%(?![-+=#+:])(.*?)%>", src, re.S)
        for i, code in enumerate(blocks):
            if not code.strip():
                continue
            n_tpl += 1
            fd, tmp = tempfile.mkstemp(suffix=".lua")
            os.close(fd)
            open(tmp, "w", encoding="utf-8").write(code + "\n")
            r = run('lua -e "local f,e=loadfile(\'%s\'); if not f then print(e) os.exit(1) end"' % tmp)
            os.unlink(tmp)
            if r.returncode != 0:
                fails.append("模板 lua %s[#%d]: %s" % (
                    os.path.basename(p), i, (r.stdout or r.stderr).strip()[:160]))
    print("  [lua] %d 个脚本 + %d 个模板块" % (len(files), n_tpl))


def main():
    print("== lint_all ==")
    check_python()
    check_shell()
    check_page_js()
    check_lua()
    if fails:
        print("\n[x] %d 个问题：" % len(fails))
        for f in fails:
            print("   -", f)
        return 1
    print("\n[v] 全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
