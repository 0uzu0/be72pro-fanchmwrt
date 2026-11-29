// ubus JSON-RPC 直连：完全绕开 LuCI controller / CBI / XHR
// session 来自 LuCI 的 luci.js（window.L.env.sessionid）
const SID = () => (window.__FWX && window.__FWX.sid) ||
	(window.L && window.L.env && window.L.env.sessionid) || ''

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
	if (!r.ok) throw new Error('HTTP ' + r.status)
	const j = await r.json()
	if (!j.result) throw new Error(j.error && j.error.message || 'ubus error')
	return j.result[1] || {}
}

const fwx = (apiName, data) => call('fwx', 'common', { api: apiName, data: data || {} })

export const api = {
	dashboard: () => fwx('get_dashboard_common'),
	users: (p) => fwx('get_all_users', p || { flag: 3, page: 1, page_size: 100 }),
	rename: (mac, nickname) => fwx('set_nickname', { mac, nickname }),
	dailyTopUsers: () => fwx('get_daily_top_users'),
	session: () => fwx('get_history_session'),
	recordBase: () => fwx('get_record_base'),
	setRecordBase: (d) => fwx('set_record_base', d),
	whitelist: () => fwx('get_record_whitelist'),
	addWhitelist: (mac) => fwx('add_record_whitelist', { mac }),
	delWhitelist: (mac) => fwx('del_record_whitelist', { mac }),
	blacklist: () => fwx('get_mac_blacklist'),
	addBlacklist: (mac) => fwx('add_mac_blacklist', { mac }),
	delBlacklist: (mac) => fwx('del_mac_blacklist', { mac }),
	appRules: () => fwx('get_filter_rules'),
	addAppRule: (app_id, action) => fwx('add_filter_rule', { app_id, action: action == null ? 0 : action }),
	macRules: () => fwx('get_mac_filter_rules'),
	feature: () => fwx('get_feature_info'),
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
