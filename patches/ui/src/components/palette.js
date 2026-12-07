// 图表与图标共用的分类色板（顺序取用，保证同一实体在不同页面颜色一致）
export const PALETTE = [
	'#0a7cff', '#2f9e44', '#f59f00', '#e8590c', '#7048e8',
	'#0ca678', '#d6336c', '#1c7ed6', '#82c91e', '#ae3ec9',
	'#f76707', '#1098ad', '#5c7cfa', '#37b24d', '#f03e3e',
]

// 由字符串稳定派生一个色板下标（APP 名、MAC 都可）
export function hueOf(str) {
	let h = 0
	for (const ch of String(str || '?')) h = (h * 31 + ch.codePointAt(0)) % 997
	return PALETTE[h % PALETTE.length]
}
