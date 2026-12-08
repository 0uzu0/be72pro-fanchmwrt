#!/usr/bin/env node
// 校验 LuCI 的 JS 类模块（menu-fanchmwrt.js 这类）语法。
//
// 为什么不能直接 node --check：这些文件的第一行是 `'require baseclass'` 之类的伪语句，
// 最后一行是**顶层 return**（return baseclass.extend({...})）——它们会被 LuCI 塞进
// `(function(window, document, L, baseclass…) { …源码… })` 里 eval 执行。
// 对普通脚本来说顶层 return 是语法错误，于是 node --check 永远失败，等于没有门禁。
//
// 这里照 LuCI 的方式包一层 function 再解析：只构造不执行，纯语法检查。
//
// 用法：node tools/check-luci-js.cjs <file.js> [more.js …]
// 退出码：0 通过 / 1 语法错误

'use strict'

const fs = require('fs')

const args = process.argv.slice(2)
if (!args.length) {
	console.error('usage: node tools/check-luci-js.cjs <file.js> [...]')
	process.exit(2)
}

let bad = 0
for (const f of args) {
	let src
	try {
		src = fs.readFileSync(f, 'utf8')
	}
	catch (e) {
		console.error('读取失败 ' + f + ': ' + e.message)
		bad++
		continue
	}
	try {
		// eslint-disable-next-line no-new-func
		new Function('window', 'document', 'L', 'baseclass', 'return function(){\n' + src + '\n}')
	}
	catch (e) {
		console.error('JS 语法 ' + f + ': ' + e.message)
		bad++
	}
}
process.exit(bad ? 1 : 0)
