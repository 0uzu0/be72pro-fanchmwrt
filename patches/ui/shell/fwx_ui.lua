module("luci.controller.fwx_ui", package.seeall)

-- 智能控制台（Vue）：每个菜单项都是 LuCI 自己的节点，渲染同一个视图片段，
-- 片段的 data-view 决定挂哪个 Vue 组件（见 shell/page.htm）。
--
-- 两条硬约束（都是踩过的）：
--   1. index() 是「构建菜单索引」时执行的一次性代码，**里面不要 require 任何模块、
--      也不要用闭包当 target**。index() 抛错会让整棵菜单建不出来 ——
--      表现是左侧导航空白 + 所有页面「No page is registered」，
--      比单独一个页面打不开难查得多。
--   2. 只用 Lua 5.1 + luci-compat 提供的全局（entry/call/alias/firstchild），
--      不要指望 vendor 包里某个模块顺带设置的全局（例如 nixio）—— 那些包已经下线了。
--
-- 所以这里用「一页一个具名函数 + call()」：target 是普通的 call 节点，
-- 取模块在**渲染时**才 require，索引构建阶段零依赖。

function page_dashboard()
	require("luci.template").render("fwx_ui/page", { view = "dashboard" })
end

function page_users()
	require("luci.template").render("fwx_ui/page", { view = "users" })
end

function page_traffic()
	require("luci.template").render("fwx_ui/page", { view = "traffic" })
end

function page_sessions()
	require("luci.template").render("fwx_ui/page", { view = "sessions" })
end

function page_audit()
	require("luci.template").render("fwx_ui/page", { view = "audit" })
end

function page_appfilter()
	require("luci.template").render("fwx_ui/page", { view = "appfilter" })
end

function page_macfilter()
	require("luci.template").render("fwx_ui/page", { view = "macfilter" })
end

function index()
	-- 分组节点：没有自己的页面，落到第一个子节点（order 最小），旧地址 /admin/fwx_ui 因此仍可用
	entry({"admin", "fwx_ui"}, firstchild(), "智能控制台", 10).dependent = true

	entry({"admin", "fwx_ui", "dashboard"}, call("page_dashboard"), "控制台", 11).leaf = true
	entry({"admin", "fwx_ui", "users"}, call("page_users"), "终端列表", 12).leaf = true
	entry({"admin", "fwx_ui", "traffic"}, call("page_traffic"), "流量统计", 13).leaf = true
	entry({"admin", "fwx_ui", "sessions"}, call("page_sessions"), "会话统计", 14).leaf = true
	entry({"admin", "fwx_ui", "audit"}, call("page_audit"), "上网审计", 15).leaf = true
	entry({"admin", "fwx_ui", "appfilter"}, call("page_appfilter"), "应用过滤", 16).leaf = true
	entry({"admin", "fwx_ui", "macfilter"}, call("page_macfilter"), "MAC 过滤", 17).leaf = true
end
