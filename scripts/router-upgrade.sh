#!/bin/sh
# be72pro-fanchmwrt —— 整合包安装器（只在整合包里运行）
#
#   tar -xzf be72pro-fwx-pkg-<版本>-b<构建号>.tar.gz -C /tmp
#   sh /tmp/be72pro-fwx-pkg-*/install.sh
#
# 安装前会校验：① 包内每个 ipk 的 sha256 ② 目标内核版本与本机 uname -r
#
# 参数：--force 跳过内核版本校验（不建议；装错内核模块会直接起不来）
#
# 能覆盖：fwxd（接口/规则脚本/配置/特征库）、fwx.ko、LuCI 页面、主题样式。
# 不能覆盖：内核补丁（980 nf_conn）、DTS、defconfig、底座版本切换 —— 那些必须刷整机。

set -u

FORCE=0
for a in "$@"; do
	case "$a" in
		--force|-f) FORCE=1 ;;
		*) echo "[upgrade] 忽略未知参数：$a" ;;
	esac
done

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
MANIFEST="$SCRIPT_DIR/manifest"

log() { echo "[upgrade] $*"; }
die() { echo "[upgrade][FATAL] $*" >&2; exit 1; }

# ---------- 0. 只接受整合包 ----------
[ -f "$MANIFEST" ] || die "这个安装器要在整合包里运行 —— 请用 be72pro-fwx-pkg-*.tar.gz 解包后执行包内 install.sh"

DIR="$SCRIPT_DIR/ipk"
[ -d "$DIR" ] || die "整合包里没有 ipk/ 目录（包不完整，重新下载）"
PKGS=$(ls "$DIR"/*.ipk 2>/dev/null)
[ -n "${PKGS:-}" ] || die "ipk/ 目录里没有包（包不完整，重新下载）"

# ---------- 1. 整合包校验 ----------
m_version=$(sed -n 's/^version=//p' "$MANIFEST" | head -1)
m_build=$(sed -n 's/^build=//p' "$MANIFEST" | head -1)
m_kernel=$(sed -n 's/^kernel=//p' "$MANIFEST" | head -1)
m_commit=$(sed -n 's/^commit=//p' "$MANIFEST" | head -1)
cur_kernel=$(uname -r)

log "整合包：v${m_version:-?} (build ${m_build:-?})  commit=${m_commit:-?}  目标内核=${m_kernel:-?}"

if [ -f "$SCRIPT_DIR/sha256sums" ] && command -v sha256sum >/dev/null 2>&1; then
	if ( cd "$SCRIPT_DIR" && sha256sum -c sha256sums >/dev/null 2>&1 ); then
		log "完整性校验通过（sha256）"
	else
		die "整合包校验失败 —— 下载不完整或被改过，请重新下载"
	fi
fi

# 内核版本未知时不做拦截（只警告）：说明打包时没读到内核 release，
# 这种情况下 opkg 自身的 kernel 依赖校验仍是最后一道防线。
if [ -n "$m_kernel" ] && [ "$m_kernel" = "unknown" ]; then
	log "[警告] 整合包没记录目标内核版本，跳过版本校验（opkg 仍会校验依赖）"
fi
if [ -n "$m_kernel" ] && [ "$m_kernel" != "unknown" ] && [ "$m_kernel" != "$cur_kernel" ]; then
	if [ "$FORCE" = "1" ]; then
		log "[警告] 内核版本不匹配（包 $m_kernel / 本机 $cur_kernel），已按 --force 继续"
	else
		die "内核版本不匹配：包是 $m_kernel，本机是 $cur_kernel。
     这个包不是给当前固件构建的 —— fwx.ko 装上去也加载不了。
     正确做法：用与本机固件同批次的整合包；确要强装加 --force。"
	fi
fi

# ---------- 2. 安装顺序：库 → 主程序 → 内核模块 → 界面 → 主题 ----------
ORDER="libfwx_common fwxd kmod-fwx luci-app-fwx luci-theme-fanchmwrt"
ORDERED=""
for key in $ORDER; do
	for p in $PKGS; do
		case "$(basename "$p")" in
			$key*) ORDERED="$ORDERED $p" ;;
		esac
	done
done
# 其余包（i18n 等）补在后面
for p in $PKGS; do
	case " $ORDERED " in
		*" $p "*) ;;
		*) ORDERED="$ORDERED $p" ;;
	esac
done
ORDERED=$(echo "$ORDERED" | tr ' ' '\n' | sed '/^$/d')
[ -n "$ORDERED" ] || die "没解析出可安装的包"

log "将安装以下包："
echo "$ORDERED" | sed 's/^/    /'

echo
log "升级前版本："
opkg list-installed 2>/dev/null | grep -E '^(fwxd|libfwx_common|kmod-fwx|luci-theme-fanchmwrt) ' | sed 's/^/    /' || true

# ---------- 3. 停服务 ----------
echo
if [ -x /etc/init.d/fwx ]; then
	log "停止 fwx 服务"
	/etc/init.d/fwx stop 2>/dev/null || true
fi

# ---------- 4. 卸内核模块（只有带 kmod-fwx 时才需要） ----------
NEED_RMMOD=0
for p in $ORDERED; do
	case "$(basename "$p")" in
		kmod-fwx*) NEED_RMMOD=1 ;;
	esac
done
if [ "$NEED_RMMOD" = "1" ] && lsmod 2>/dev/null | grep -q '^fwx '; then
	log "卸载 fwx.ko（新模块必须重新 insmod 才生效）"
	rmmod fwx 2>/dev/null || log "  rmmod 失败（可能仍被占用），继续尝试"
	if lsmod 2>/dev/null | grep -q '^fwx '; then
		# 模块还在内存里：opkg 换掉的是磁盘上的文件，运行中的内核仍跑旧代码。
		# 旧 fwx.ko 没有 /proc/sys/fwx/accel_ids，rule_manager 的加速联动会静默失效。
		log "  [!] fwx 仍在内存中 —— 新内核模块要重启后才生效"
		MOD_STILL_LOADED=1
	fi
fi

# ---------- 5. 安装 ----------
echo
FAIL=0
for p in $ORDERED; do
	log "安装 $(basename "$p")"
	# 不能用 `opkg ... | sed` 判断成败：管道退出码是 sed 的
	if opkg install --force-reinstall "$p" >/tmp/.fwx-upgrade-opkg.log 2>&1; then
		sed 's/^/    /' /tmp/.fwx-upgrade-opkg.log
	else
		FAIL=1
		sed 's/^/    /' /tmp/.fwx-upgrade-opkg.log
		echo "    ^^ 这一个失败了，继续装其余包"
	fi
done
rm -f /tmp/.fwx-upgrade-opkg.log

# ---------- 6. 起服务 ----------
echo
if [ -x /etc/init.d/fwx ]; then
	log "启动 fwx 服务"
	/etc/init.d/fwx start 2>/dev/null || true
fi
# LuCI 页面是 Lua，改完要清编译缓存，否则界面还是旧的
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/* 2>/dev/null || true

# ---------- 6a. 安装升级命令（fwx update / fwx-update） ----------
if [ -f "$(dirname "$0")/fwx-update.sh" ]; then
	cp "$(dirname "$0")/fwx-update.sh" /usr/sbin/fwx-update 2>/dev/null && \
		chmod +x /usr/sbin/fwx-update 2>/dev/null && \
		log "升级命令已安装：/usr/sbin/fwx-update"
fi
cat > /usr/sbin/fwx <<'FWXEOF'
#!/bin/sh
# be72: fwx 命令入口（fwx update = 升级组件包）
case "$1" in
	update)
		shift
		exec /usr/sbin/fwx-update "$@"
		;;
	version|-v|--version)
		echo "组件版本：v$(cat /etc/fwx_pkg_version 2>/dev/null || echo 未知) (build $(cat /etc/fwx_pkg_build 2>/dev/null || echo 未知))"
		;;
	""|help|-h|--help)
		echo "用法："
		echo "  fwx update [--check] [--url <直链>] [--force]   # 升级组件包"
		echo "  fwx version                                      # 查看当前组件版本"
		;;
	*)
		echo "未知子命令：$1（试 fwx help）" >&2
		exit 1
		;;
esac
FWXEOF
chmod +x /usr/sbin/fwx 2>/dev/null || true

# ---------- 6b. 清理废弃组件（新版本不含、旧版本装过的包不会自动消失） ----------
log "清理废弃组件"
for pkg in luci-app-fwx-network luci-app-fwx-app-center; do
	if opkg list-installed 2>/dev/null | grep -q "^$pkg "; then
		log "  卸载 $pkg"
		opkg remove --force-depends "$pkg" >/dev/null 2>&1 || true
	fi
done
# 兜底：opkg 卸载不干净时直接删残留文件（页面与菜单）
rm -f /usr/lib/lua/luci/controller/fwx_network.lua 2>/dev/null || true
rm -rf /usr/lib/lua/luci/view/fwx_network 2>/dev/null || true
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/* 2>/dev/null || true

# ---------- 7. 验证 ----------
echo
log "验证："
if lsmod 2>/dev/null | grep -q '^fwx '; then
	echo "    [v] fwx.ko 已加载"
else
	echo "    [x] fwx.ko 未加载 —— 若是未编译内核模块的包属正常；否则看 logread | grep fwx"
fi
if [ -x /usr/sbin/fwxd ]; then
	echo "    [v] fwxd 时间戳：$(ls -l /usr/sbin/fwxd | awk '{print $6" "$7" "$8"  "$5" bytes"}')"
else
	echo "    [x] 没有 /usr/sbin/fwxd"
fi
R=$(ubus call fwx common '{"api":"get_init_status","data":{}}' 2>/dev/null)
if echo "$R" | grep -q '"code"'; then
	echo "    [v] fwxd 应答正常：$(echo "$R" | head -c 120)"
else
	echo "    [x] fwxd 无应答 —— 看 logread | grep fwxd"
fi
echo "    特征库条目：$(grep -c '^[0-9]' /etc/fwxd/feature.cfg 2>/dev/null || echo '?')"
# rule_manager 是 fwx 的规则守护（黑名单/审计/四类加速都靠它）。它是 lua 脚本，
# 语法错一个 end 就会让 procd 崩溃重启 —— 页面照常打开，规则与加速却全静默失效。
# v2.3.9 首装就踩过：opkg 返回成功但磁盘上仍是旧文件，必须在这里硬校验。
if [ -x /usr/bin/rule_manager ]; then
	if ! command -v lua >/dev/null 2>&1; then
		echo "    [!] 无 lua，跳过 rule_manager 语法校验"
	elif lua -e 'assert(loadfile("/usr/bin/rule_manager"))' >/dev/null 2>&1; then
		echo "    [v] rule_manager 语法正常（$(wc -c < /usr/bin/rule_manager) 字节）"
	else
		echo "    [x] rule_manager 语法错误 —— procd 会崩溃重启，黑名单与四类加速全部失效"
		FAIL=1
	fi
	if grep -q "check_and_apply_accel" /usr/bin/rule_manager 2>/dev/null; then
		echo "    [v] rule_manager 含四类加速联动"
	else
		echo "    [x] rule_manager 缺四类加速联动（旧文件没被替换）"
		FAIL=1
	fi
else
	echo "    [x] 没有 /usr/bin/rule_manager"
	FAIL=1
fi
# 内核位图：只有本次真的换上了新 fwx.ko 才会出现。缺失时 rule_manager 的
# 四类加速联动（uci fwx.accel.* -> /proc/sys/fwx/accel_ids）会一直失败。
if [ -e /proc/sys/fwx/accel_ids ]; then
	echo "    [v] 内核加速位图可用：/proc/sys/fwx/accel_ids"
elif [ "${MOD_STILL_LOADED:-0}" = "1" ]; then
	echo "    [!] /proc/sys/fwx/accel_ids 暂不可用 —— 旧模块仍在内存，重启路由器后生效"
elif [ "$NEED_RMMOD" = "1" ]; then
	echo "    [!] 已装 kmod-fwx 但没有 /proc/sys/fwx/accel_ids —— 看 logread | grep fwx（模块可能加载失败）"
fi
echo "    黑名单规则日志：$(grep -c 'blacklist rule' /tmp/log/rule_manager.log 2>/dev/null || echo '?') 条"

echo
if [ "$FAIL" = "1" ]; then
	echo "[upgrade] 有包安装失败。常见原因："
	echo "  1) 整合包与本机固件不是同一版本 → 内核校验不过（这是保护，换正确的包）"
	echo "  2) 磁盘空间不足 → df -h /overlay"
	echo "  3) 依赖缺失 → opkg install --force-depends <包>（谨慎）"
	exit 1
fi

# 装成功才记录版本，供 fwx-update --check 比对
[ -n "$m_version" ] && echo "$m_version" > /etc/fwx_pkg_version 2>/dev/null || true
[ -n "$m_build" ] && echo "$m_build" > /etc/fwx_pkg_build 2>/dev/null || true
log "已记录组件版本：v${m_version:-?} (build ${m_build:-?}) → /etc/fwx_pkg_version"

echo "[upgrade] 完成（v${m_version:-?} / build ${m_build:-?}）。界面刷新一下（CSS/JS 有浏览器缓存，必要时 Ctrl+F5）。"

# ---------- 6c. 告警 cron（每 5 分钟；存在才装，避免影响无关设备） ----------
if [ -f /usr/bin/fwx-alert ]; then
	chmod +x /usr/bin/fwx-alert 2>/dev/null || true
	mkdir -p /etc/crontabs
	grep -q "fwx-alert" /etc/crontabs/root 2>/dev/null || \
		echo "*/5 * * * * /usr/bin/fwx-alert >/dev/null 2>&1" >> /etc/crontabs/root
	/etc/init.d/cron restart 2>/dev/null || true
	log "告警 cron 已就绪（后台上报，/etc/crontabs/root）"
fi

# ---------- 7. 自检快照（供用户/自动化读取；任何一项失败都不影响已完成的升级） ----------
{
	printf '{\n'
	printf '  "version": "%s",\n' "${m_version:-?}"
	printf '  "build": "%s",\n' "${m_build:-?}"
	printf '  "fwxd": %s,\n' "$(ubus call fwx common '{"api":"get_dashboard_common","data":{}}' 2>/dev/null | grep -q '"code": 2000' && echo true || echo false)"
	printf '  "accel_ids": %s,\n' "$([ -e /proc/sys/fwx/accel_ids ] && echo true || echo false)"
	printf '  "rule_manager": %s,\n' "$(pidof rule_manager >/dev/null 2>&1 && echo true || echo false)"
	printf '  "accel_page": %s,\n' "$([ -f /usr/lib/lua/luci/controller/fwx_accel.lua ] && echo true || echo false)"
	printf '  "feature_count": %s\n' "$(cat /proc/sys/fwx/feature_count 2>/dev/null || echo 0)"
	printf '}\n'
} > /etc/fwx_selftest.json 2>/dev/null || true
log "自检快照 → /etc/fwx_selftest.json"
