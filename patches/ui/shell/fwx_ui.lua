module("luci.controller.fwx_ui", package.seeall)

-- 智能控制台（Vue）：一个页面 = 一个视图片段 + 一个 Vue 视图名。
--
-- 与旧版的区别：以前是「一个 entry + 整页接管」，菜单里只有一项、Vue 自带侧栏，
-- 所以必须靠主题菜单的模式白名单把它藏起来；现在每个页面都是 LuCI 自己的节点，
-- 侧栏由主题渲染，页面只是 #maincontent 里的一块内容 —— 不再需要任何「模式」。
--
-- 注意：module() 作用域下匿名闭包拿不到全局，模板模块必须先 require 到 local
-- （patches/accel/fwx_accel.lua 的 entry 曾因匿名闭包 404）。

local function page(view)
	local tpl = require "luci.template"

	return function()
		tpl.render("fwx_ui/page", { view = view })
	end
end

function index()
	-- 分组节点：没有自己的页面，落到第一个子节点（order 最小），旧地址 /admin/fwx_ui 因此仍可用
	entry({"admin", "fwx_ui"}, firstchild(), "智能控制台", 10).dependent = true

	entry({"admin", "fwx_ui", "dashboard"}, page("dashboard"), "控制台", 11).leaf = true
	entry({"admin", "fwx_ui", "users"}, page("users"), "终端列表", 12).leaf = true
	entry({"admin", "fwx_ui", "traffic"}, page("traffic"), "流量统计", 13).leaf = true
	entry({"admin", "fwx_ui", "sessions"}, page("sessions"), "会话统计", 14).leaf = true
	entry({"admin", "fwx_ui", "audit"}, page("audit"), "上网审计", 15).leaf = true
	entry({"admin", "fwx_ui", "appfilter"}, page("appfilter"), "应用过滤", 16).leaf = true
	entry({"admin", "fwx_ui", "macfilter"}, page("macfilter"), "MAC 过滤", 17).leaf = true
end
