#!/bin/sh
# be72 告警推送：新设备接入 / 拦截事件 → ntfy
# 纯轮询实现，不依赖 fwxd 事件钩子，因此 fwxd 崩了也还能告警。
#
# 安装位置：/usr/bin/fwx-alert（由 luci-app-fwx-system 安装）
# 定时：/etc/crontabs/root 里 */5 * * * * /usr/bin/fwx-alert
# 配置：uci set fwx.alert.enable=1 ; uci set fwx.alert.url='https://ntfy.sh/你的主题' ; uci commit fwx
#
# 设计要点（都是踩过的坑）：
#   1. comm 的两个参数必须都是**文件**，不能拿字符串当第二个参数（旧版把 MAC 串传进去，
#      报错又被 2>/dev/null 吞掉 → 新设备告警从来没触发过）。
#   2. 状态文件必须原子替换（写 .tmp 再 mv），否则 cron 重叠时会被截断成半个文件。
#   3. 用 mkdir 做互斥锁：busybox 不一定带 flock，而 mkdir 在所有文件系统上都是原子的。
#   4. 只拉一次 ubus 数据，再在本地按 MAC 查名字；旧版每个新设备都重新拉一遍全量。
#   5. 拦截数是「当前被拦截的连接数」，天然会抖动，所以要求净增 ≥10 且 1 小时内最多报一次。

LC_ALL=C
export LC_ALL

UCI="uci -q"

ENABLE=$($UCI get fwx.alert.enable 2>/dev/null || echo 0)
[ "$ENABLE" = "1" ] || exit 0
URL=$($UCI get fwx.alert.url 2>/dev/null)
[ -n "$URL" ] || exit 0

# 精简固件可能没有 curl：明确记一条 syslog，而不是静默丢掉告警
if ! command -v curl >/dev/null 2>&1; then
	logger -t fwx-alert "缺少 curl，告警无法推送（opkg install curl）" 2>/dev/null
	exit 0
fi

ST=/tmp/fwx_alert
mkdir -p "$ST" || exit 0

# ---- 互斥：上一轮还没跑完（网络慢 / 推送超时）时直接退出 ----
LOCK=$ST/lock.d
if ! mkdir "$LOCK" 2>/dev/null; then
	OLD=$(cat "$LOCK/ts" 2>/dev/null || echo 0)
	NOW=$(date +%s)
	if [ $((NOW - OLD)) -gt 600 ]; then
		# 超过 10 分钟的锁认为是崩溃残留，清掉重来
		rm -rf "$LOCK"
		mkdir "$LOCK" 2>/dev/null || exit 0
	else
		exit 0
	fi
fi
date +%s > "$LOCK/ts" 2>/dev/null
trap 'rm -rf "$LOCK" 2>/dev/null' EXIT INT TERM

notify() {
	# $1=标题 $2=正文
	curl -fsS -m 10 -H "Title: $1" -H "Tags: bell" --data-binary "$2" "$URL" \
		>/dev/null 2>&1 || logger -t fwx-alert "推送失败：$1" 2>/dev/null
}

# ---- 在线设备：一次拉全量，解析成 "mac<TAB>名字" ----
USERS=$(ubus call fwx common '{"api":"get_active_users","data":{"count":200}}' 2>/dev/null)
[ -n "$USERS" ] || exit 0

CUR=$ST/cur.tmp
printf '%s' "$USERS" | awk '
{
	mac = ""; nick = ""
	if (match($0, /"mac"[ \t]*:[ \t]*"[^"]*"/)) {
		mac = substr($0, RSTART, RLENGTH)
		sub(/.*:[ \t]*"/, "", mac); sub(/"$/, "", mac)
		mac = tolower(mac)
	}
	if (match($0, /"nickname"[ \t]*:[ \t]*"[^"]*"/)) {
		nick = substr($0, RSTART, RLENGTH)
		sub(/.*:[ \t]*"/, "", nick); sub(/"$/, "", nick)
	}
	# 只保留形如 aa:bb:cc:dd:ee:ff 的 MAC，避免把空对象/其他字段当成设备
	if (mac ~ /^[0-9a-f][0-9a-f]:[0-9a-f][0-9a-f]:[0-9a-f][0-9a-f]:[0-9a-f][0-9a-f]:[0-9a-f][0-9a-f]:[0-9a-f][0-9a-f]$/)
		printf "%s\t%s\n", mac, (nick == "" ? mac : nick)
}' | sort -u > "$CUR" 2>/dev/null

[ -s "$CUR" ] || exit 0

SEEN=$ST/seen
if [ ! -f "$SEEN" ]; then
	# 首次运行只建基线，不告警（否则每次重启都会把全网设备报一遍）
	mv -f "$CUR" "$SEEN"
	exit 0
fi

# comm 只认文件，先各自切成「只有 MAC 的有序文件」
cut -f1 "$SEEN" | sort -u > "$ST/seen.mac"
cut -f1 "$CUR"  | sort -u > "$ST/cur.mac"
NEW=$(comm -13 "$ST/seen.mac" "$ST/cur.mac" 2>/dev/null)

if [ -n "$NEW" ]; then
	for m in $NEW; do
		name=$(awk -F'\t' -v m="$m" '$1 == m { print $2; exit }' "$CUR")
		[ -n "$name" ] || name=$m
		notify "新设备接入" "$name 上线（$m）"
	done
fi

mv -f "$CUR" "$SEEN"

# ---- 拦截事件：只在明显增长时报，避免计数抖动刷屏 ----
DASH=$(ubus call fwx common '{"api":"get_dashboard_common","data":{}}' 2>/dev/null)
[ -n "$DASH" ] || exit 0

DROP=$(printf '%s' "$DASH" | grep -o '"drop"[ \t]*:[ \t]*1' | wc -l | tr -d ' ')
DSN=$ST/drop
TSN=$ST/drop.ts
LASTD=$(cat "$DSN" 2>/dev/null || echo 0)
LASTT=$(cat "$TSN" 2>/dev/null || echo 0)
NOW=$(date +%s)

DELTA=$((DROP - LASTD))
if [ "$DELTA" -ge 10 ] && [ $((NOW - LASTT)) -ge 3600 ]; then
	notify "拦截事件" "新增拦截 $DELTA 条（当前共 $DROP 条）"
	echo "$NOW" > "$TSN.tmp" && mv -f "$TSN.tmp" "$TSN"
fi
echo "$DROP" > "$DSN.tmp" && mv -f "$DSN.tmp" "$DSN"

exit 0
