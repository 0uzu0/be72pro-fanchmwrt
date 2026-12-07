// ubus JSON-RPC 直连：完全绕开 LuCI controller / CBI / XHR
// session 来自 page.htm 注入的 window.__FWX.sid（薄壳里没有 window.L，别指望它）
const SID = () => (window.__FWX && window.__FWX.sid) ||
	(window.L && window.L.env && window.L.env.sessionid) || ''

// ubus 返回码（libubus.h），4/5 是「没有数据」，属正常空列表，不当错误抛
const UBUS_MSG = {
	1: '无效命令', 2: '参数错误', 3: '方法不存在', 4: '未找到',
	5: '无数据', 6: '权限不足', 7: '超时', 8: '不支持', 9: '未知错误', 10: '连接失败'
}
// fwxd 的统一信封：{"code":2000,"data":{...}}，2000 = API_CODE_SUCCESS
const API_CODE_SUCCESS = 2000

export async function call(object, method, params) {
	const r = await fetch('/ubus', {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			jsonrpc: '2.0', id: Date.now(), method: 'call',
			params: [SID(), object, { method, params: params || {} }]
		})
	})
	if (r.status === 403) throw new Error('会话已失效，请刷新页面重新登录')
	if (!r.ok) throw new Error('HTTP ' + r.status)
	const j = await r.json()
	if (j.error) throw new Error(j.error.message || ('ubus 错误 ' + j.error.code))
	if (!Array.isArray(j.result)) throw new Error('ubus 响应格式异常（' + object + '.' + method + '）')

	const st = Number(j.result[0])
	if (st === 4 || st === 5) return {}          // 未找到 / 无数据 → 空结果
	if (st !== 0) throw new Error('ubus ' + st + ' ' + (UBUS_MSG[st] || '') +
		'（' + object + '.' + method + '）')

	const body = j.result[1]
	// 旧写法直接 return j.result[1]，于是视图拿到的是 {code,data} 信封而不是数据本身，
	// 所有字段都读成 undefined —— 全站显示 0/空白，而且 code!=2000 的失败也被吞掉。
	if (body && typeof body === 'object' && !Array.isArray(body) && 'code' in body) {
		if (Number(body.code) !== API_CODE_SUCCESS)
			throw new Error('接口 ' + method + ' 返回 code=' + body.code)
		return body.data == null ? {} : body.data
	}
	return body || {}
}

// ---------------------------------------------------------------- uci 小工具
// rpcd 的 uci get 在段不存在时回 ubus 4（NOT_FOUND），被上面的 call() 折成 {}；
// 段存在时一定带 values 表（rpcd uci.c: rpc_uci_dump_section(ptr.s, "values", -1)）。
// 所以「有没有 values」是唯一可靠的段存在判据。
export async function uciHas(config, section) {
	const r = await call('uci', 'get', { config, section })
	return !!(r && r.values && typeof r.values === 'object')
}

// ubus 的 uci set 不会自动建段：段不存在时 rpc_uci_set 里 merge 全部失败、
// 直接返回 NOT_FOUND，整次写入被丢弃；而 4 又被 call() 当空结果吞掉 ——
// 页面于是提示「已保存」，实际一个字都没写进 /etc/config。
// 写之前必须先 uci add 建一次命名段（带 name 才是 `config accel 'accel'`）。
export async function uciSetValues(config, section, type, values) {
	if (!(await uciHas(config, section))) {
		await call('uci', 'add', { config, type, name: section })
		await call('uci', 'commit', { config })
	}
	await call('uci', 'set', { config, section, values })
	await call('uci', 'commit', { config })
}

const fwx = (apiName, data) => call('fwx', 'common', { api: apiName, data: data || {} })

// app_ids 必须压缩成 "7" / "3-9" 这种字符串数组（与 appfilter.lua 的 compressAppIds 同算法）
export const compressAppIds = (ids) => {
	const arr = Array.from(new Set((ids || []).map((v) => parseInt(v, 10))
		.filter((v) => !isNaN(v) && v > 0))).sort((a, b) => a - b)
	if (!arr.length) return []
	const out = []
	let start = arr[0], prev = arr[0]
	for (let i = 1; i < arr.length; i++) {
		const cur = arr[i]
		if (cur === prev + 1) { prev = cur; continue }
		out.push(start === prev ? String(start) : start + '-' + prev)
		start = prev = cur
	}
	out.push(start === prev ? String(start) : start + '-' + prev)
	return out
}

export const api = {
	dashboard: () => fwx('get_dashboard_common'),
	users: (p) => fwx('get_all_users', p || { flag: 3, page: 1, page_size: 100 }),
	rename: (mac, nickname) => fwx('set_nickname', { mac, nickname }),
	dailyTopUsers: () => fwx('get_daily_top_users'),
	session: () => fwx('get_history_session'),
	// 终端上下线记录（审计页真正的记录源；get_history_session 只返回连接数数组）
	userRecords: (p) => fwx('get_user_records', p || {}),
	// 记录基础设置：五个可写字段（base_data_path 后端忽略，属兼容占位）
	cleanRecords: () => fwx('record_action', { action: 'clean_all_data' }),
	// 流量统计：days 天历史 + 今日逐小时（hourly_traffic），比本机 localStorage 快照可靠
	trafficStats: (days) => fwx('get_history_traffic_stats', { days: days || 1 }),
	// 终端 30 天汇总：category_seconds（分类时长）+ top_apps（应用时长）
	userDaily: (mac) => fwx('get_user_daily_summary', { mac }),
	recordBase: () => fwx('get_record_base'),
	setRecordBase: (d) => fwx('set_record_base', d),
	whitelist: (p) => fwx('get_record_whitelist', p || {}),
	addWhitelist: (mac) => fwx('add_record_whitelist', { mac_list: [mac] }),
	delWhitelist: (mac) => fwx('del_record_whitelist', { mac }),
	blacklist: () => fwx('get_mac_blacklist'),
	addBlacklist: (mac) => fwx('add_mac_blacklist', { mac_list: [mac] }),
	delBlacklist: (mac) => fwx('del_mac_blacklist', { mac }),
	appRules: () => fwx('get_filter_rules'),
	// 旧写法发 {app_id, action}，而 appfilter.lua 要求 name/mode/time_rules/app_ids 四者齐全，
	// 缺一项就回 {code:1,message:"Missing required fields"} —— 界面提示成功、规则一条没建。
	// mode：1=所有用户，2=单用户（带 user_mac/user_name）；时间窗留空 = 全天生效。
	addAppRule: (rule) => {
		const r = rule || {}
		const name = r.name || ('拒绝 ' + (r.app_name || ('app' + r.app_id)))
		let appIds = r.app_ids
		if (!appIds || !appIds.length) {
			const id = parseInt(r.id || r.app_id, 10)
			if (!id || id <= 0) throw new Error('应用缺少有效 id，无法建规则')
			appIds = compressAppIds([id])
		}
		return fwx('add_filter_rule', {
			name, mode: Number(r.mode) || 1,
			user_mac: r.user_mac || '', user_name: r.user_name || '',
			time_rules: r.time_rules || [], app_ids: appIds,
			enabled: r.enabled == null ? 1 : Number(r.enabled),
			filter_quic: r.filter_quic ? 1 : 0,
		})
	},
	updateAppRule: (rule) => fwx('update_filter_rule', {
		id: rule.id, name: rule.name, mode: Number(rule.mode) || 1,
		user_mac: rule.user_mac || '', user_name: rule.user_name || '',
		time_rules: rule.time_rules || [], app_ids: rule.app_ids || [],
		enabled: Number(rule.enabled) || 0, filter_quic: Number(rule.filter_quic) || 0,
	}),
	delAppRule: (id) => fwx('delete_filter_rule', { id: Number(id) }),
	featureClassList: () => fwx('class_list'),
	macRules: () => fwx('get_mac_filter_rules'),
	macRuleAdd: (rule) => fwx('add_mac_filter_rule', rule),
	macRuleUpdate: (rule) => fwx('update_mac_filter_rule', rule),
	macRuleDel: (id) => fwx('delete_mac_filter_rule', { id: Number(id) }),
	macRuleStatus: () => fwx('get_mf_status'),
	macWhitelist: () => fwx('get_mac_filter_whitelist'),
	addMacWhitelist: (mac) => fwx('add_mac_filter_whitelist', { mac_list: [mac] }),
	delMacWhitelist: (mac) => fwx('del_mac_filter_whitelist', { mac }),
	feature: () => fwx('get_feature_info'),
	customFeatures: () => fwx('get_custom_feature'),
	customClasses: () => fwx('get_custom_feature_class_list'),
	customSave: (app_list) => fwx('set_custom_feature', { app_list }),
	firewall: () => fwx('get_firewall'),
	setFirewall: (basic) => fwx('set_firewall', { action: 'set_basic', basic }),
	system: () => fwx('get_system_base_info'),
}

// 格式化工具
export const fmtB = (b) => {
	b = Number(b) || 0
	if (b >= 1073741824) return (b / 1073741824).toFixed(1) + ' G'
	if (b >= 1048576) return (b / 1048576).toFixed(1) + ' M'
	if (b >= 1024) return (b / 1024).toFixed(0) + ' K'
	return b + ' B'
}
export const fmtR = (bps) => {
	bps = Number(bps) || 0
	if (bps >= 1048576) return (bps / 1048576).toFixed(1) + ' M/s'
	if (bps >= 1024) return (bps / 1024).toFixed(0) + ' K/s'
	return bps + ' B/s'
}
export const fmtUp = (s) => {
	s = Number(s) || 0
	const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60)
	return d ? d + ' 天 ' + h + ' 时' : h ? h + ' 时 ' + m + ' 分' : m + ' 分'
}
