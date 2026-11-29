#!/bin/sh
# be72 告警推送：新设备接入 / 拦截事件 → ntfy（不依赖 fwxd 事件钩子，纯轮询）
# 由 cron 每 5 分钟执行：*/5 * * * * /usr/bin/fwx-alert >/dev/null 2>&1
# 配置：uci fwx.alert.enable / uci fwx.alert.url（ntfy 完整地址，如 https://ntfy.sh/my-topic）

UCI="uci -q"
ENABLE=$($UCI get fwx.alert.enable 2>/dev/null || echo 0)
URL=$($UCI get fwx.alert.url 2>/dev/null || echo "")
SEEN=/tmp/fwx_alert_seen
[ "$ENABLE" = "1" ] || exit 0
[ -n "$URL" ] || exit 0

notify() {
	# $1=标题 $2=正文
	curl -s -m 10 -H "Title: $1" -H "Tags: bell" -d "$2" "$URL" >/dev/null 2>&1 || true
}

MACLIST=$(ubus call fwx common '{"api":"get_active_users","data":{"count":100}}' 2>/dev/null \
	| grep -oE '"mac": *"[0-9a-fA-F:]{17}"' | sed 's/.*"\([0-9a-fA-F:]\{17\}\)"/\1/' | tr 'A-Z' 'a-z' | sort -u)

[ -n "$MACLIST" ] || exit 0

if [ ! -f "$SEEN" ]; then
	# 首次运行只建基线，不告警（避免重启后全量误报）
	echo "$MACLIST" > "$SEEN"
	exit 0
fi

NEW=$(comm -13 "$SEEN" "$MACLIST" 2>/dev/null)
if [ -n "$NEW" ]; then
	for m in $NEW; do
		name=$(ubus call fwx common '{"api":"get_active_users","data":{"count":100}}' 2>/dev/null \
			| awk -v mac="$m" 'BEGIN{RS="}"} index($0,mac){ if (match($0,/"nickname": *"[^"]*"/)) { s=substr($0,RSTART+13,RLENGTH-14); if (s!="") {print s; exit} } }')
		[ -n "$name" ] || name=$m
		notify "新设备接入" "$name 上线（$m）"
	done
fi
echo "$MACLIST" > "$SEEN"

# 拦截事件（active_app.drop=1）
DROP=$(ubus call fwx common '{"api":"get_dashboard_common","data":{}}' 2>/dev/null \
	| grep -c '"drop": *1')
DSN=/tmp/fwx_alert_drop
LASTD=$(cat "$DSN" 2>/dev/null || echo 0)
if [ "$DROP" -gt "$LASTD" ] 2>/dev/null; then
	notify "拦截事件" "当前被拦截连接 $DROP 条（上次 $LASTD）"
fi
echo "$DROP" > "$DSN"
