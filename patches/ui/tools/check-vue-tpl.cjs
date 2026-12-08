#!/usr/bin/env node
// 用 @vue/compiler-sfc 编译每个 .vue 的 <template>，抓「模板层」错误。
//
// 为什么需要它：`[vue]` 门禁只查了脚本语法与 import 目标，`[dist]` 只比内容指纹 ——
// 两关都过、但模板编译不过的情况确实发生过：把某个页签从 v-else 改成 v-else-if 之后
// 链条断了（v-else 后面不能再跟 v-else-if），`npm run build` 直接失败而 lint 全绿。
// 这里补的就是这一关。
//
// 用法：node tools/check-vue-tpl.cjs <file.vue> [...]
// 退出码：0 通过 / 1 有模板错误 / 2 缺 @vue/compiler-sfc（视为跳过）

'use strict'

const fs = require('fs')

let sfc
try {
	sfc = require('@vue/compiler-sfc')
}
catch (e) {
	console.log('[tpl] 未安装 @vue/compiler-sfc，跳过（patches/ui 下 npm i 即启用）')
	process.exit(2)
}

const args = process.argv.slice(2)
if (!args.length) {
	console.error('usage: node tools/check-vue-tpl.cjs <file.vue> [...]')
	process.exit(2)
}

let bad = 0
for (const f of args) {
	const src = fs.readFileSync(f, 'utf8')
	const { descriptor, errors } = sfc.parse(src, { filename: f })

	for (const e of errors) {
		console.error('模板错误 ' + f + ': ' + (e.message || e))
		bad++
	}
	if (!descriptor.template) continue

	const res = sfc.compileTemplate({
		source: descriptor.template.content,
		filename: f,
		id: 'tplcheck',
		compilerOptions: { mode: 'module' },
	})
	for (const e of (res.errors || [])) {
		console.error('模板错误 ' + f + ': ' + (e.message || e))
		bad++
	}
}
process.exit(bad ? 1 : 0)
