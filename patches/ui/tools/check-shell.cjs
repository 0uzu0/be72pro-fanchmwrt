#!/usr/bin/env node
// 用 fengari（JS 里的 Lua 5.3）把「壳」跑一遍：controller 的 index() + page.htm 的渲染。
//
// 为什么需要它：本机和 CI 都没有 lua 解释器、更没有路由器，而壳这一层恰恰是
// 「改错一行就整页 500」的地方（历史上登录页 500、fwx_accel entry 404 都出在这里）。
// 这个脚本用桩模拟 luci 的最小面，做四件事：
//   1. 跑 fwx_ui.lua 的 index()，断言 1 个分组节点 + 6 个页面节点，标题/leaf/路径都对；
//   2. 逐个调用页面节点，断言它渲染 fwx_ui/page 并传入正确的 view 名；
//   3. 跑 fwx_dashboard.lua，断言旧书签的 alias 指向 admin/fwx_ui/dashboard；
//   4. 用迷你转译器渲染 page.htm，断言片段含 header/footer 占位、data-view 正确、
//      注入了 __FWX、并且不再有 <html>/<body>/luci.js。
//
// 用法：node tools/check-shell.cjs <仓库根目录>
// 退出码：0 通过 / 1 失败 / 2 缺 fengari（视为跳过）

'use strict'

const fs = require('fs')
const path = require('path')

let fg
try {
	fg = require('fengari')
}
catch (e) {
	console.log('[shell] 未安装 fengari，跳过（在 patches/ui 下 npm i 即启用）')
	process.exit(2)
}

const { lua, lauxlib, lualib, to_luastring, to_jsstring } = fg
const repo = process.argv[2] || path.resolve(__dirname, '..', '..', '..')
const read = (p) => fs.readFileSync(path.join(repo, p), 'utf8')

// 用 Lua 长括号把源码塞进 harness：选一个不会与内容冲突的层级
const luaLongString = (s) => {
	let eq = ''
	while (s.includes(']' + eq + ']')) eq += '='
	return '[' + eq + '[' + s + ']' + eq + ']'
}

const harness = `
local SRC_CTRL = ${luaLongString(read('patches/ui/shell/fwx_ui.lua'))}
local SRC_DASH = ${luaLongString(read('patches/ui/shell/fwx_dashboard.lua'))}
local SRC_SYS  = ${luaLongString(read('patches/ui/shell/fwx_system.lua'))}
local SRC_TPL  = ${luaLongString(read('patches/ui/shell/page.htm'))}

local fails = {}
local function ok(cond, msg) if not cond then fails[#fails + 1] = msg end end

-- ---------------- LuCI 最小桩 ----------------
-- 只给 luci-compat 真实提供的那些全局。特别注意：
--   * 不提供 nixio —— 以前这里塞过一个 nixio 桩，于是「控制器依赖某个全局」
--     这类 bug 在门禁里永远看不见（真机上 vendor 包一撤就变成 nil，整棵菜单建不出来）。
--   * index() 期间禁止 require —— 菜单索引构建阶段抛错 = 左侧空白 + 所有页面 404。
local entries = {}
local in_index = false
function entry(p, target, title, order)
	entries[#entries + 1] = { path = p, target = target, title = title, order = order }
	return entries[#entries]
end
function firstchild() return { type = "firstchild" } end
function alias(...) return { type = "alias", path = { ... } } end
function call(name, ...) return { type = "call", ["function"] = name, parameters = { ... } } end
function module() return {} end

local renders = {}
local fake_tpl = { render = function(name, scope) renders[#renders + 1] = { name = name, scope = scope } end }
local real_require = require
function require(m)
	if in_index then
		error("index() 里不要 require 模块（" .. tostring(m) .. "）：菜单索引构建阶段抛错会让整棵菜单建不出来")
	end
	if m == "luci.template" then return fake_tpl end
	return real_require(m)
end

-- 触发一个 entry 的 target：函数直接调；call() 节点按名字取模块里的函数
local unpack = table.unpack or unpack   -- Lua 5.1 用全局 unpack，5.2+ 用 table.unpack
local function invoke(target, label)
	if type(target) == "function" then
		return target()
	end
	if type(target) == "table" and target.type == "call" then
		local name = target["function"]
		local fn = _G[name]
		ok(type(fn) == "function", "call 目标函数不存在：" .. tostring(name) .. "（" .. label .. "）")
		if type(fn) == "function" then
			return fn(unpack(target.parameters or {}))
		end
	end
	return nil
end


-- ---------------- controller：多个页面节点 ----------------
local f = assert(load(SRC_CTRL, "fwx_ui.lua"))
f()
ok(type(index) == "function", "fwx_ui.lua 没有定义 index()")
in_index = true
local ok_idx, err_idx = pcall(index)
in_index = false
ok(ok_idx, "index() 执行失败：" .. tostring(err_idx))

ok(#entries == 8, "entry 数量 = " .. #entries .. "（期望 1 个分组 + 7 个页面）")
local g1 = entries[1]
ok(g1 and #g1.path == 2 and g1.path[1] == "admin" and g1.path[2] == "fwx_ui",
   "第一个 entry 应是 admin/fwx_ui 分组节点")
ok(g1 and g1.target and g1.target.type == "firstchild", "分组节点 target 应是 firstchild()")
ok(g1 and g1.title == "智能控制台", "分组节点标题 = " .. tostring(g1 and g1.title))

local want = { "dashboard", "users", "traffic", "sessions", "audit", "appfilter", "macfilter" }
for i = 2, #entries do
	local e = entries[i]
	local id = want[i - 1]
	ok(e.path[3] == id, "第 " .. i .. " 个 entry 路径 = " .. table.concat(e.path, "/"))
	ok(e.leaf == true, "页面节点必须是 leaf：" .. table.concat(e.path, "/"))
	ok(type(e.title) == "string" and #e.title > 0, "页面节点缺标题：" .. table.concat(e.path, "/"))
	ok(type(e.target) == "function" or (type(e.target) == "table" and e.target.type == "call"),
	   "页面节点 target 应是 call() 或函数：" .. table.concat(e.path, "/"))
	local before = #renders
	invoke(e.target, table.concat(e.path, "/"))
	local r = renders[#renders]
	ok(#renders == before + 1, "页面节点没有调用 template.render：" .. table.concat(e.path, "/"))
	ok(r and r.name == "fwx_ui/page", "渲染的模板名 = " .. tostring(r and r.name))
	ok(r and r.scope and r.scope.view == id,
	   "传入的 view = " .. tostring(r and r.scope and r.scope.view) .. "（期望 " .. id .. "）")
end

-- ---------------- 旧书签：fwx_dashboard ----------------
entries, renders = {}, {}
local g = assert(load(SRC_DASH, "fwx_dashboard.lua"))
g()
ok(type(index) == "function", "fwx_dashboard.lua 没有定义 index()")
in_index = true
local ok_d, err_d = pcall(index)
in_index = false
ok(ok_d, "fwx_dashboard.index() 执行失败：" .. tostring(err_d))
ok(#entries == 1, "fwx_dashboard entry 数量 = " .. #entries)
local d = entries[1]
ok(d and d.target and d.target.type == "alias", "旧仪表盘应是 alias")
ok(d and d.target and d.target.path and table.concat(d.target.path, "/") == "admin/fwx_ui/dashboard",
   "alias 目标 = " .. tostring(d and d.target and d.target.path and table.concat(d.target.path, "/")))

-- ---------------- 系统配置页被覆盖成 alias ----------------
entries, renders = {}, {}
local s2 = assert(load(SRC_SYS, "fwx_system.lua"))
s2()
ok(type(index) == "function", "fwx_system.lua 没有定义 index()")
in_index = true
local ok_s, err_s = pcall(index)
in_index = false
ok(ok_s, "fwx_system.index() 执行失败：" .. tostring(err_s))
ok(#entries == 2, "fwx_system entry 数量 = " .. #entries .. "（期望 分组 + alias 两个）")
local g2 = entries[1]
ok(g2 and g2.target and g2.target.type == "firstchild", "fwx_system 第一个 entry 应是 fwx_advance 分组节点")
local a2 = entries[2]
ok(a2 and a2.target and a2.target.type == "alias", "系统配置应是 alias（vendor 页面已并入智能控制台）")
ok(a2 and a2.target and table.concat(a2.target.path, "/") == "admin/fwx_ui/system",
   "alias 目标 = " .. tostring(a2 and a2.target and table.concat(a2.target.path, "/")))

-- ---------------- 渲染 page.htm ----------------
-- 迷你转译器：与 LuCI 的解析规则一致（找 <%，再找第一个 %>），够跑我们自己的片段
local function transpile(src)
	local out = {}
	local i = 1
	while true do
		local s = src:find("<%", i, true)
		if not s then break end
		local e = src:find("%>", s + 2, true)
		if not e then break end
		local text = src:sub(i, s - 1)
		if #text > 0 then out[#out + 1] = string.format("__w(%q)", text) end
		local inner = src:sub(s + 2, e - 1)
		if inner:sub(-1) == "-" then inner = inner:sub(1, -2) end
		local c = inner:sub(1, 1)
		if c == "#" then
			-- 注释块
		elseif c == "=" then
			out[#out + 1] = "__w(tostring(" .. inner:sub(2) .. "))"
		elseif c == "+" then
			out[#out + 1] = "__w('INCLUDE:' .. " .. string.format("%q", inner:sub(2)) .. ")"
		else
			out[#out + 1] = inner
		end
		i = e + 2
	end
	local tail = src:sub(i)
	if #tail > 0 then out[#out + 1] = string.format("__w(%q)", tail) end
	return table.concat(out, "\\n")
end

local code = transpile(SRC_TPL)
local chunk, err = load("local _ENV = ...\\n" .. code, "page.htm")
ok(chunk ~= nil, "模板编译失败：" .. tostring(err))

local buf = {}
local luci_stub = {
	dispatcher = { context = { authsession = "abc'def" } },
	util = { serialize_json = function(v)
		v = tostring(v)
		return '"' .. v:gsub("\\\\", "\\\\\\\\"):gsub('"', '\\\\"'):gsub("\\n", "\\\\n") .. '"'
	end },
}
local env = { __w = function(s) buf[#buf + 1] = s end, view = "users", luci = luci_stub, tostring = tostring }
if chunk then
	local ok2, e2 = pcall(chunk, env)
	ok(ok2, "模板执行失败：" .. tostring(e2))
end
local text = table.concat(buf)

ok(text:find("INCLUDE:header", 1, true) ~= nil, "片段缺少 header 占位")
ok(text:find("INCLUDE:footer", 1, true) ~= nil, "片段缺少 footer 占位")
ok(text:find('data-view="users"', 1, true) ~= nil, "data-view 不是 users")
ok(text:find("window.__FWX", 1, true) ~= nil, "缺少 __FWX 注入")
ok(text:find("abc'def", 1, true) ~= nil, "sid 没渲染出来")
ok(text:find("<html", 1, true) == nil, "片段里不应再有 html 根元素")
ok(text:find("<body", 1, true) == nil, "片段里不应再有 body 元素")
ok(text:find("luci.js", 1, true) == nil, "片段里不应再自己加载 luci.js")
ok(text:find("fwx-ui/assets/app.js", 1, true) ~= nil, "片段没有加载 Vue bundle")

if #fails > 0 then
	for _, m in ipairs(fails) do io.stderr:write("  ! " .. m .. "\\n") end
	error(#fails .. " 项失败")
end
print("  [shell] 8 个 entry / 7 个视图 / 模板渲染 通过")
`

const L = lauxlib.luaL_newstate()
lualib.luaL_openlibs(L)
const status = lauxlib.luaL_dostring(L, to_luastring(harness))
if (status !== lua.LUA_OK) {
	console.error('shell 检查失败：' + to_jsstring(lua.lua_tostring(L, -1)))
	process.exit(1)
}
