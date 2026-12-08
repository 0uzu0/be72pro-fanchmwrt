#!/usr/bin/env bash
# 只换前端的整合包重打包器（UI-only 发布）
#
# 用途：内核 / 固件 / 后端都不变，只把 Vue 产物与薄壳换进已有整合包，
#       重新算 sha256、递增 build 号，产出一个可直接 `fwx update` 的新包。
#
# 为什么要有这个脚本：以前这段逻辑直接写在 .github/workflows/build-ui.yml 里，
# 而且写错了三处致命的地方 ——
#   ① 去 luci-app-fwx-resources 里找前端（实际在 luci-app-fwx-system）；
#   ② 用 `ar x` + 只重打 `tar czf data.tar.gz www` 的方式重封 ipk，
#      ipk 里 www 以外的文件（controller/view）全部丢失；
#   ③ 改完 ipk 不更新 sha256sums / manifest，install.sh 的完整性校验必然失败，
#      而 fwx-update.sh 又会因为 build 号没变而认为「已是最新」。
# 现在是脚本：本地能跑、能验证，CI 只是调用它。
#
# 用法：
#   scripts/ui_repack.sh <整合包目录> <仓库根> [build号] [commit]
# 环境变量 VERSION：非空时覆盖包内 manifest 的版本（CI 里用来强制读取仓库 VERSION）。
# 例：
#   scripts/ui_repack.sh /tmp/be72pro-fwx-pkg-2.5.10-b99 . 100
#
# 产物：<整合包目录的父目录>/be72pro-fwx-pkg-<version>-b<build>.tar.gz (+ .sha256)
set -euo pipefail

BUNDLE="${1:?用法: ui_repack.sh <整合包目录> <仓库根> [build] [commit]}"
REPO="${2:?用法: ui_repack.sh <整合包目录> <仓库根> [build] [commit]}"
BUILD="${3:-}"
COMMIT="${4:-}"

log()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m[x] %s\033[0m\n' "$*" >&2; exit 1; }
note() { printf '    %s\n' "$*"; }

BUNDLE="$(cd "$BUNDLE" && pwd)"
REPO="$(cd "$REPO" && pwd)"
DIST="$REPO/patches/ui/dist"
SHELL_DIR="$REPO/patches/ui/shell"

# python 解释器：Windows 上 `python3` 可能指向应用商店的占位程序（能 command -v
# 到、执行即失败），所以不光看是否存在，还要真跑一句 import。
pick_python() {
	local c
	for c in python3 python; do
		if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys' >/dev/null 2>&1; then
			echo "$c"
			return 0
		fi
	done
	return 1
}
PY="$(pick_python)" || die "找不到可用的 python3（重打包要改 manifest/sha256sums）"

[ -f "$DIST/assets/app.js" ] || die "缺少 $DIST/assets/app.js（先 cd patches/ui && npm ci && npm run build）"
[ -f "$BUNDLE/manifest" ] || die "$BUNDLE 不像整合包（缺 manifest）"
[ -d "$BUNDLE/ipk" ] || die "$BUNDLE 不像整合包（缺 ipk/）"

VERSION="${VERSION:-$(sed -n 's/^version=//p' "$BUNDLE/manifest" | head -1)}"
OLD_BUILD="$(sed -n 's/^build=//p' "$BUNDLE/manifest" | head -1)"
[ -n "$VERSION" ] || die "manifest 里没有 version="
[ -n "$BUILD" ] || BUILD=$(( ${OLD_BUILD:-0} + 1 ))
[ "$BUILD" -gt "${OLD_BUILD:-0}" ] 2>/dev/null || die "build 号必须大于现有值（$OLD_BUILD）"
COMMIT="${COMMIT:-$(git -C "$REPO" rev-parse --short HEAD 2>/dev/null || echo unknown)}"

log "重打包：v$VERSION build $OLD_BUILD -> $BUILD  commit=$COMMIT"

WORK="$BUNDLE/.ui-repack"
rm -rf "$WORK"
mkdir -p "$WORK"
cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

# ---------------------------------------------------------------- ipk 重封
# 关键点：data.tar.gz 必须从「只含文件系统」的目录重打，不能把 debian-binary
# 和 control.tar.gz 一起卷进去；ipk 本身是 tar.gz（不是 ar 归档），成员顺序
# 按 opkg 期望的 debian-binary → control.tar.gz → data.tar.gz 写。
repack_ipk() {
	local ipk="$1" hook="$2"
	local name d
	name="$(basename "$ipk" .ipk)"
	d="$WORK/$name"
	rm -rf "$d"
	mkdir -p "$d/root"
	tar xzf "$ipk" -C "$d"
	[ -f "$d/debian-binary" ] || die "$ipk 里没有 debian-binary"
	tar xzf "$d/data.tar.gz" -C "$d/root"
	"$hook" "$d/root"
	( cd "$d/root" && tar --owner=0 --group=0 --numeric-owner -czf ../data.tar.gz ./ )
	( cd "$d" && tar --owner=0 --group=0 --numeric-owner -czf "$ipk" \
		./debian-binary ./control.tar.gz ./data.tar.gz )
	note "重封 $(basename "$ipk")"
}

# system 包：静态前端 + 薄壳 + entry
put_ui() {
	# 注意：不能写 `local root="$1" ui="$root/..."` —— bash 先把整行做词展开再赋值，
	# 那时 $root 还不存在，set -u 直接报 unbound variable。必须拆成两行。
	local root="$1"
	local ui="$root/www/luci-static/fwx-ui"
	[ -d "$ui" ] || die "system 包内找不到 www/luci-static/fwx-ui"
	rm -rf "$ui"
	mkdir -p "$ui"
	cp -R "$DIST/." "$ui/"
	rm -f "$ui"/*.map
	mkdir -p "$root/usr/lib/lua/luci/view/fwx_ui" "$root/usr/lib/lua/luci/controller"
	# 2.6.0 起 controller 渲染的是 fwx_ui/page（视图片段），不再叫 shell.htm
	cp -f "$SHELL_DIR/page.htm" "$root/usr/lib/lua/luci/view/fwx_ui/page.htm"
	# 三个 controller 一起换：fwx_ui（页面）、fwx_dashboard / fwx_system（alias 兼容）
	# 只换 fwx_ui 的话，UI-only 发布修不了其它两个 controller 里的问题（曾经因此踩过）
	for c in fwx_ui fwx_dashboard fwx_system; do
		if [ -f "$SHELL_DIR/$c.lua" ]; then
			cp -f "$SHELL_DIR/$c.lua" "$root/usr/lib/lua/luci/controller/$c.lua"
		fi
	done
	# rpcd ACL（fwx.common + uci）：UI-only 发布也带上，老基础包里通常没有这一份
	if [ -f "$REPO/patches/ui/acl.d/luci-app-fwx.json" ]; then
		mkdir -p "$root/usr/share/rpcd/acl.d"
		cp -f "$REPO/patches/ui/acl.d/luci-app-fwx.json" "$root/usr/share/rpcd/acl.d/luci-app-fwx.json"
	fi
}

# 主题包：菜单 JS（图标/折叠/移动端；2.6.0 起已无模式切换）+ 登录页
put_menu() {
	local root="$1" t lp
	t="$(find "$root" -name menu-fanchmwrt.js -type f | head -1)"
	[ -n "$t" ] || die "主题包内找不到 menu-fanchmwrt.js"
	cp -f "$SHELL_DIR/menu-fanchmwrt.js" "$t"

	# 登录页：主题包里一定有 sysauth.ut（ucode 模板），就地覆盖
	lp="$(find "$root" -name sysauth.ut -type f | head -1)"
	if [ -n "$lp" ] && [ -f "$SHELL_DIR/login.ut" ]; then
		cp -f "$SHELL_DIR/login.ut" "$lp"
	fi
}

# system 包：告警脚本 + cron 注册。
# 以前这两个文件只在 patches/ 里躺着，没有任何安装点 —— install.sh 里
# `if [ -f /usr/bin/fwx-alert ]` 永远是假，告警功能整体不存在。
put_alert() {
	local root="$1"
	[ -f "$REPO/patches/alert/fwx-alert.sh" ] || die "缺 patches/alert/fwx-alert.sh"
	mkdir -p "$root/usr/bin" "$root/etc/uci-defaults"
	cp -f "$REPO/patches/alert/fwx-alert.sh" "$root/usr/bin/fwx-alert"
	chmod 0755 "$root/usr/bin/fwx-alert"
	cp -f "$REPO/patches/alert/95-fwx-alert" "$root/etc/uci-defaults/95-fwx-alert"
	chmod 0755 "$root/etc/uci-defaults/95-fwx-alert"
}

# system 包的钩子：前端 + 告警脚本一次做完
put_system() {
	put_ui "$1"
	put_alert "$1"
}

CHANGED=()
SYS_IPK="$(ls "$BUNDLE"/ipk/luci-app-fwx-system_*.ipk 2>/dev/null | head -1)"
[ -n "$SYS_IPK" ] || die "ipk/ 里没有 luci-app-fwx-system_*.ipk"
repack_ipk "$SYS_IPK" put_system
CHANGED+=("$(basename "$SYS_IPK")")

THEME_IPK="$(ls "$BUNDLE"/ipk/luci-theme-fanchmwrt_*.ipk 2>/dev/null | head -1)"
if [ -n "$THEME_IPK" ]; then
	repack_ipk "$THEME_IPK" put_menu
	CHANGED+=("$(basename "$THEME_IPK")")
fi

# ---------------------------------------------------------------- 校验和
log "更新 sha256sums"
# 注意：下面的 python 用相对路径（先 cd 进包目录）。
# msys 下 pwd 给的是 /d/... 形式，Windows 的 python 不认，只有相对路径两边通吃。
cd "$BUNDLE"
for f in "${CHANGED[@]}"; do
	new="$(sha256sum "ipk/$f" | cut -d' ' -f1)"
	"$PY" - sha256sums "$f" "$new" <<'PY'
import sys
p, name, digest = sys.argv[1], sys.argv[2], sys.argv[3]
lines = open(p, encoding="utf-8").read().splitlines()
hit = 0
out = []
for ln in lines:
    if ln.endswith("  ipk/" + name):
        out.append("%s  ipk/%s" % (digest, name))
        hit += 1
    else:
        out.append(ln)
if not hit:
    sys.exit("sha256sums 里没有 %s" % name)
open(p, "w", encoding="utf-8", newline="\n").write("\n".join(out) + "\n")
print("    已更新 %s" % name)
PY
done

( cd "$BUNDLE" && sha256sum -c sha256sums >/dev/null ) || die "sha256sums 校验失败（重打包有误）"
note "sha256sums 校验通过"

# ---------------------------------------------------------------- manifest
log "更新 manifest"
"$PY" - manifest "$BUILD" "$COMMIT" "$VERSION" <<'PY'
import sys, time
p, build, commit, version = sys.argv[1:5]
kv = {}
order = []
for ln in open(p, encoding="utf-8").read().splitlines():
    if "=" in ln:
        k, v = ln.split("=", 1)
        if k not in kv:
            order.append(k)
        kv[k] = v
kv["version"] = version
kv["build"] = build
kv["commit"] = commit
kv["built"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
open(p, "w", encoding="utf-8", newline="\n").write(
    "\n".join("%s=%s" % (k, kv[k]) for k in order) + "\n")
print("    build=%s commit=%s" % (build, commit))
PY

# ---------------------------------------------------------------- 打包
OUT_NAME="be72pro-fwx-pkg-${VERSION}-b${BUILD}"
OUT_DIR="$(dirname "$BUNDLE")"
log "打包 $OUT_NAME.tar.gz"
# 顶层目录名必须与包名一致：install.sh 用 $(basename $(dirname $0)) 之外的相对路径，
# 但用户解包后看到的名字要对得上，否则文档里的命令全部失效。
# 暂存目录必须放在 BUNDLE 之外：放里面会被下面的 cp -R "$BUNDLE/." 自己拷自己。
STAGE="$OUT_DIR/.ui-stage.$$"
rm -rf "$STAGE"
mkdir -p "$STAGE/$OUT_NAME"
cp -R "$BUNDLE/." "$STAGE/$OUT_NAME/"
trap 'cleanup; rm -rf "$STAGE"' EXIT
( cd "$STAGE" && tar --owner=0 --group=0 --numeric-owner -czf "$OUT_DIR/$OUT_NAME.tar.gz" "$OUT_NAME" )
( cd "$OUT_DIR" && sha256sum "$OUT_NAME.tar.gz" > "$OUT_NAME.tar.gz.sha256" )

log "完成"
note "$OUT_DIR/$OUT_NAME.tar.gz  ($(du -k "$OUT_DIR/$OUT_NAME.tar.gz" | cut -f1)KB)"
note "$OUT_DIR/$OUT_NAME.tar.gz.sha256"
note "组件版本：v$VERSION build $BUILD"
# 给 CI 用的机器可读行（build-ui.yml 用 grep '^RESULT ' 取值）
printf 'RESULT name=%s version=%s build=%s path=%s
' \
	"$OUT_NAME" "$VERSION" "$BUILD" "$OUT_DIR/$OUT_NAME.tar.gz"
