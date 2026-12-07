-- be72: 四类网络加速（游戏/视频/下载/办公）
-- uci fwx.accel.{game,video,download,office} -> rule_manager 周期同步到
-- /proc/sys/fwx/accel_ids（内核位图），命中的应用跳过 DPI 深度解析与审计记录。
module("luci.controller.fwx_accel", package.seeall)

function index()
	-- 告警推送配置（/usr/bin/fwx-alert 读 uci fwx.alert）
	-- 这两条必须在任何 return 之前注册：以前它们写在
	-- `if not access("/etc/config/fwx")` 分支里，而正常设备上 /etc/config/fwx 一定存在，
	-- 于是两个 entry 从来没注册过，系统页一调就是 404（页面显示「保存成功」纯属假象）。
	entry({"admin", "fwx", "get_alert_cfg"}, call("get_alert_cfg"), nil).leaf = true
	entry({"admin", "fwx", "set_alert_cfg"}, call("set_alert_cfg"), nil).leaf = true

	if not nixio.fs.access("/etc/config/fwx") then
		return
	end
	-- 统一 UI（v2.1.0）：页面提升为顶级菜单节点（原注册在 admin/fwx 匿名 API
	-- 节点下，侧边栏没有入口，只能手输 URL）。旧地址留 alias 兼容。
	entry({"admin", "fwx_accel"}, template("fwx_accel/accel"), "网络加速", 26).dependent = true
	entry({"admin", "fwx", "fwx_accel"}, alias("admin", "fwx_accel"), nil).leaf = true
	entry({"admin", "fwx_accel", "status"}, call("api_status"), nil).leaf = true
	entry({"admin", "fwx_accel", "set"}, call("api_set"), nil).leaf = true
end

local function hook_state()
	local f = io.open("/sys/kernel/debug/hnat/hook_toggle", "r")
	if not f then
		return "unknown"
	end
	local v = (f:read("*l") or ""):gsub("%s+", "")
	f:close()
	return v
end

-- 真实读取内核位图条数（rule_manager 同步的结果）
local function accel_id_count()
	local f = io.open("/proc/sys/fwx/accel_ids", "r")
	if not f then
		return 0
	end
	local s = f:read("*a") or ""
	f:close()
	local n = 0
	for _ in s:gmatch("%d+") do
		n = n + 1
	end
	return n
end

-- 审计开关（fwx.record.enable）：审计开 = HNAT 钩子被联动关闭
local function audit_enabled()
	local uci = require "luci.model.uci"
	local x = uci.cursor()
	local v = tonumber(x:get("fwx", "record", "enable") or 0) or 0
	x:close()
	return v
end

local function accel_state()
	local uci = require "luci.model.uci"
	local x = uci.cursor()
	local function on(name)
		return tonumber(x:get("fwx", "accel", name) or 0) or 0
	end
	local r = {
		game = on("game"),
		video = on("video"),
		download = on("download"),
		office = on("office"),
		hook = hook_state(),
		accel_ids = accel_id_count(),
		audit = audit_enabled()
	}
	x:close()
	return r
end

function api_status()
	luci.http.prepare_content("application/json")
	local json = require "luci.jsonc"
	luci.http.write(json.stringify(accel_state()))
end

function api_set()
	luci.http.prepare_content("application/json")
	local json = require "luci.jsonc"
	local uci = require "luci.model.uci"
	local x = uci.cursor()

	local function v(name)
		return tonumber(luci.http.formvalue(name) or 0) or 0
	end

	if not x:get("fwx", "accel") then
		x:set("fwx", "accel", "accel")
	end
	x:set("fwx", "accel", "game", tostring(v("game")))
	x:set("fwx", "accel", "video", tostring(v("video")))
	x:set("fwx", "accel", "download", tostring(v("download")))
	x:set("fwx", "accel", "office", tostring(v("office")))
	x:save("fwx")
	x:commit("fwx")
	x:close()

	-- rule_manager 每 10 秒把开启类别的 app_id 同步到 /proc/sys/fwx/accel_ids
	luci.http.write(json.stringify({ code = 2000, data = accel_state() }))
end

-- ===== 告警推送配置（uci fwx.alert；设备侧 /usr/bin/fwx-alert 读取） =====
function get_alert_cfg()
	local uci = require "luci.model.uci"
	local x = uci.cursor()
	local enable = tonumber(x:get("fwx", "alert", "enable") or 0) or 0
	local url = x:get("fwx", "alert", "url") or ""
	x:close()
	luci.http.prepare_content("application/json")
	luci.http.write_json({
		code = 2000,
		data = { enable = enable, url = url }
	})
end

function set_alert_cfg()
	local uci = require "luci.model.uci"
	local x = uci.cursor()
	local enable = luci.http.formvalue("enable")
	local url = luci.http.formvalue("url") or ""
	-- ntfy 地址必须是 http(s)，否则 curl 会当成文件名；空串表示关闭
	if url ~= "" and not url:match("^https?://") then
		x:close()
		luci.http.prepare_content("application/json")
		luci.http.write_json({ code = 1, message = "地址必须以 http:// 或 https:// 开头" })
		return
	end
	x:set("fwx", "alert", "enable", tostring(enable) == "1" and "1" or "0")
	x:set("fwx", "alert", "url", url)
	x:commit("fwx")
	x:close()
	luci.http.prepare_content("application/json")
	luci.http.write_json({ code = 2000 })
end

