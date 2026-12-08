#!/usr/bin/env node
// 用 fengari（跑在 JS 里的 Lua 5.3）给 Lua 脚本与 LuCI 模板里的 <% %> 片段做「语法编译」，
// 只校验能否 compile，不执行任何代码。
//
// 为什么需要它：scripts/lint_all.py 的 lua 门禁依赖本机 lua 解释器，CI 与开发机都没有，
// 于是模板里的 Lua 一直是「没被检查过」的状态 —— 而模板语法错一次就是整页 500
// （历史事故：登录页 sysauth.ut）。CI 会 npm ci，天然有 fengari，这里就能补上这一环。
//
// 用法：node tools/lua-compile.cjs <file.lua|file.htm> [more ...]
// 退出码：0 = 全部通过；1 = 有语法错误；2 = 没有 fengari（调用方应视为「跳过」）

'use strict'

const fs = require('fs')
const path = require('path')

let fg
try {
	fg = require('fengari')
}
catch (e) {
	console.log('[lua] 未安装 fengari，跳过（在 patches/ui 下 npm i 即启用）')
	process.exit(2)
}

const { lua, lauxlib, lualib, to_luastring, to_jsstring } = fg

// LuCI 模板里的块：<%# 注释 %> / <%= 表达式 %> / <% 代码 %> / <%+include%> / <%:译文%>
// 后两种不是 Lua 代码（+ 是模板包含、: 是 i18n 字面量），必须跳过，否则会误报语法错
const BLOCK_RE = /<%([#+=:-]?)([\s\S]*?)-?%>/g
const NON_LUA = new Set(['#', '+', ':'])

function compile(code, label) {
	const L = lauxlib.luaL_newstate()
	lualib.luaL_openlibs(L)
	const status = lauxlib.luaL_loadstring(L, to_luastring(code))
	if (status !== lua.LUA_OK) {
		const msg = to_jsstring(lua.lua_tostring(L, -1)) || 'unknown error'
		lua.lua_close(L)
		return msg.split('\n')[0]
	}
	lua.lua_close(L)
	return null
}

function checkLuaFile(file) {
	const err = compile(fs.readFileSync(file, 'utf8'), file)
	if (err) {
		console.error('lua 语法 ' + file + ': ' + err)
		return 1
	}
	return 0
}

function checkTemplate(file) {
	const src = fs.readFileSync(file, 'utf8')
	let bad = 0

	// 先按 LuCI 的解析规则扫一遍：找 <%，再找第一个 %>。
	// 块里若再出现 <%，说明注释/代码里写了定界符 —— 解析器会在那个结束符处截断，
	// 剩下半截变成正文吐到页面上（本仓库踩过：注释里写了「<% %> 块」）。
	let i = 0
	while (true) {
		const s = src.indexOf('<%', i)
		if (s < 0) break
		const e = src.indexOf('%>', s + 2)
		const line = src.slice(0, s).split('\n').length
		if (e < 0) {
			bad++
			console.error('模板块未闭合 ' + file + ':' + line + '：缺少结束定界符')
			break
		}
		const inner = src.slice(s + 2, e)
		if (inner.includes('<%')) {
			bad++
			console.error('模板块里再出现 <% ' + file + ':' + line
				+ '：LuCI 会在第一个结束符处截断，后面的内容会变成正文')
		}
		i = e + 2
	}

	let m
	BLOCK_RE.lastIndex = 0
	while ((m = BLOCK_RE.exec(src)) !== null) {
		const kind = m[1]
		if (NON_LUA.has(kind)) continue                  // 注释 / include / 译文
		const line = src.slice(0, m.index).split('\n').length
		const code = (kind === '=') ? '\nreturn (' + m[2] + '\n)' : '\n' + m[2]
		const err = compile(code, file)
		if (err) {
			bad++
			console.error('lua 语法 ' + file + ':' + line + ': ' + err)
		}
	}
	return bad ? 1 : 0
}

const args = process.argv.slice(2)
if (!args.length) {
	console.error('usage: node tools/lua-compile.cjs <file.lua|file.htm> [...]')
	process.exit(2)
}

let rc = 0
for (const f of args) {
	if (!fs.existsSync(f)) { console.error('[lua] 文件不存在: ' + f); rc = 1; continue }
	rc |= (path.extname(f).toLowerCase() === '.htm') ? checkTemplate(f) : checkLuaFile(f)
}
process.exit(rc)
