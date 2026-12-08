// ubus JSON-RPC：优先走 LuCI 官方的 rpc（luci.js），拿不到就退回 fetch 直连 /ubus。
// session 取自 page.htm 注入的 window.__FWX.sid（与 luci.js 的 env.sessionid 同源）。
const SID = () => (window.__FWX && window.__FWX.sid) ||
	(window.L && window.L.env && window.L.env.sessionid) || ''

// ubus 返回码（libubus.h），4/5 是「没有数据」，属正常空列表，不当错误抛
const UBUS_MSG = {
	1: '无效命令', 2: '参数错误', 3: '方法不存在', 4: '未找到',
	5: '无数据', 6: '权限不足', 7: '超时', 8: '不支持', 9: '未知错误', 10: '连接失败'
}
// fwxd 的统一信封：{"code":2000,"data":{...}}，2000 = API_CODE_SUCCESS
const API_CODE_SUCCESS = 2000

let rpcSeq = 1

// 报文形状必须是四段式 [session, object, method(字符串), params(对象)]：
// uhttpd ubus.c:parse_call_params() 的 data_policy 是 STRING/STRING/STRING/TABLE，
// 第三段写成对象 { method, params } 时类型不符 → tb[2]=NULL → data.function 为空 →
// 直接 goto error，而 err 的初值是 ERROR_PARSE → 前端收到 -32700 "Parse error"，
// 表现为每个页面都「加载失败：Parse error」。走 L.rpc 时由 rpc.js 自己拼，同样不会错。
function rpcFrame(object, method, params) {
	return {
		jsonrpc: '2.0', id: rpcSeq++, method: 'call',
		params: [SID(), object, method, params || {}]
	}
}

// luci.js 的 require('rpc') 在 LuCI 构造后几毫秒才就绪，这里最多等 800ms。
// 只在「没有 LuCI 环境」时立刻放弃：本地 mock 预览（无 window.L、无 LuCI）、
// 或页面挂在 LuCI 里但 header 还没把 L 建出来（正常情况几毫秒后就有）。
let rpcWait = null
function waitLuciRpc() {
	if (window.L && window.L.rpc) return Promise.resolve(window.L.rpc)
	const hasLuci = !!window.L || window.__FWX?.luci === 'ok'
	if (!hasLuci) return Promise.resolve(null)
	if (rpcWait) return rpcWait
	rpcWait = new Promise((resolve) => {
		const t0 = Date.now()
		const tick = () => {
			if (window.L && window.L.rpc) return resolve(window.L.rpc)
			if (Date.now() - t0 > 800) { rpcWait = null; return resolve(null) }  // 超时后下次调用重试
			setTimeout(tick, 40)
		}
		tick()
	})
	return rpcWait
}

// 两条传输路径都只负责「拿到原始 JSON-RPC 负载」，信封/错误码解析在下面 call() 里只写一遍。
async function rpcPayload(object, method, params) {
	const msg = rpcFrame(object, method, params)
	const rpc = await waitLuciRpc()

	if (rpc) {
		try {
			const res = await new Promise((resolve, reject) => {
				try {
					// 第三参 nobatch：一次调用一次请求，与直连路径的时序保持一致
					rpc.call(msg, (r) => (r instanceof Error ? reject(r) : resolve(r)), true)
				} catch (e) { reject(e) }
			})
			if (!res) throw new Error('LuCI 响应为空')
			if (res.status === 403) throw new Error('会话已失效，请刷新页面重新登录')
			if (!res.ok) throw new Error('HTTP ' + res.status)
			return await res.json()
		} catch (e) {
			// 403 是真会话问题，直接上抛；其余传输层失败（例如 admin/ubus 基址探测还没完成、
			// 或容器里没有 luci-static 资源）退回直连，别让首屏因竞态报「加载失败」。
			if (/会话已失效/.test(String(e && e.message))) throw e
			console.warn('[fwx] L.rpc 不可用，退回 /ubus 直连：', e)
		}
	}

	const r = await fetch('/ubus', {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(msg)
	})
	if (r.status === 403) throw new Error('会话已失效，请刷新页面重新登录')
	if (!r.ok) throw new Error('HTTP ' + r.status)
	return await r.json()
}

export async function call(object, method, params) {
	if (typeof method !== 'string') throw new Error('ubus 方法名必须是字符串（' + object + '）')
	const j = await rpcPayload(object, method, params)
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

// 列表守卫：`(x && x.list) || []` 在 x.list 是对象/字符串时兜不住，
// 后面一个 .filter/.map/.length 就把整块内容区打成空白（看起来像「界面乱」而不是「报错」）。
export const asArr = (v) => (Array.isArray(v) ? v : [])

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
	// 会话统计（5min / hour / day 三种窗口）：{minutes, current, avg, peak, list:[{value}|n]}
	sessionStats: (range) => fwx('get_history_session', { range: range || '5min' }),
	// 应用过滤：白名单与「启用」开关。这两个页面原本只在 vendor 包里（appfilter/whitelist、/advance），
	// 契约取自 luci-app-fwx-appfilter 的 controller：add 传 mac_list 数组，del 传单个 mac，adv 只有 enable。
	appfilterWhitelist: () => fwx('get_appfilter_whitelist'),
	addAppfilterWhitelist: (mac) => fwx('add_appfilter_whitelist', { mac_list: [mac] }),
	delAppfilterWhitelist: (mac) => fwx('del_appfilter_whitelist', { mac }),
	appFilterAdv: () => fwx('get_app_filter_adv'),
	setAppFilterAdv: (enable) => fwx('set_app_filter_adv', { enable: enable ? 1 : 0 }),
	// MAC 过滤的「启用」开关（macfilter/advance 页只有这一个开关）
	macFilterAdv: () => fwx('get_mac_filter_adv'),
	setMacFilterAdv: (enable) => fwx('set_mac_filter_adv', { enable: enable ? 1 : 0 }),
	// 终端上下线记录（审计页真正的记录源；get_history_session 只返回连接数数组）
	userRecords: (p) => fwx('get_user_records', p || {}),
	// 记录基础设置：五个可写字段（base_data_path 后端忽略，属兼容占位）
	cleanRecords: () => fwx('record_action', { action: 'clean_all_data' }),
	// 流量统计：days 天历史 + 今日逐小时（hourly_traffic），比本机 localStorage 快照可靠
	trafficStats: (days) => fwx('get_history_traffic_stats', { days: days || 1 }),
	// 终端 30 天汇总：category_seconds（分类时长）+ top_apps（应用时长）
	userDaily: (mac) => fwx('get_user_daily_summary', { mac }),
	// 家长控制详情：fwxd 从 uci 规则实时聚合（24.10 没有家长控制缓存），
	// 返回 { pc_status, pc_status_key, af_whitelist, mf_whitelist, appfilter_rules[], macfilter_rules[] }
	parentalDetail: (mac) => fwx('get_parental_control_detail', { mac }),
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
	system: () => fwx('get_system_base_info'),
	// 系统配置（vendor 的 fwx_advance/system 页）：只三项
	//   lan_ifname 终端识别用的 LAN 接口名 / tcp_rst 过滤时是否发 RST / theme_mode 主题深浅
	// 注意 setter 的负载必须包一层 { fwx: {...} }，这是 vendor controller 里的写法。
	systemCfg: () => fwx('get_system_info'),
	setSystemCfg: (cfg) => fwx('set_system_info', {
		fwx: {
			lan_ifname: String((cfg && cfg.lan_ifname) || 'br-lan'),
			tcp_rst: Number(cfg && cfg.tcp_rst) ? 1 : 0,
			theme_mode: Number(cfg && cfg.theme_mode) ? 1 : 0,
		},
	}),
	// 仪表板配置（vendor 的 fwx_advance/dashboard_setting 页）：只有 monitor_device 一项
	dashboardCfg: () => fwx('get_dashboard_param'),
	setDashboardCfg: (mac) => fwx('set_dashboard_param', { monitor_device: String(mac || '') }),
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
