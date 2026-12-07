// 仅本地预览用：拦截 /ubus 返回示例数据（生产构建不包含此文件）
const DASH = {
	system_status: {
		cpu: '12', cpu_model_name: 'MT7986A 4×A53 @2.0GHz', cpu_temp: '51', wifi_temp: '48',
		total_mem: '983040', used_mem: '305152', client_num: '14', connections: '1287',
		uptime: '43260', fwx_version: 'v1.7.3', kernel_version: '6.6.94',
		model: 'BE72 PRO', hostname: 'FanchmWrt',
		flow: { today_up: 324841472, today_down: 9843812352 }
	},
	network_status: {
		wan: { ip: '116.147.108.213', dns: ['223.5.5.5', '119.29.29.29'] },
		internet: 1, work_mode: 0,
		port_status: [
			{ name: 'lan1', up: 1, speed: 1000, role: 'lan' },
			{ name: 'lan2', up: 1, speed: 1000, role: 'lan' },
			{ name: 'lan3', up: 0, speed: 0, role: 'lan' },
			{ name: 'lan4', up: 0, speed: 0, role: 'lan' },
			{ name: 'wan', up: 1, speed: 1000, role: 'wan' }
		]
	},
	active_app: {
		list: [
			{ id: 2001, name: '哔哩哔哩', domain: 'api.bilibili.com', mac: '3e:8c:9e:71:f8:ce' },
			{ id: 2005, name: '腾讯视频', domain: 'vv.video.qq.com', mac: 'a8:5e:45:9b:7d:6b' },
			{ id: 2010, name: '微信', domain: 'short.weixin.qq.com', mac: '3e:8c:9e:71:f8:ce' },
			{ id: 2033, name: '抖音', domain: 'aweme.snssdk.com', mac: '2a:9c:99:aa:fd:18' },
			{ id: 2040, name: '王者荣耀', domain: 'game.qq.com', mac: '2a:9c:99:aa:fd:18' }
		]
	}
}
const USERS = {
	list: [
		{ mac: '3e:8c:9e:71:f8:ce', ip: '192.168.110.131', hostname: 'vivo-X100-Pro', nickname: '我的手机', online: 1, down_rate: 2457600, up_rate: 131072, today_down_bytes: 9843812352, today_up_bytes: 324841472 },
		{ mac: 'a8:5e:45:9b:7d:6b', ip: '192.168.110.121', hostname: 'DESKTOP-7K2M', nickname: '书房 PC', online: 1, down_rate: 524288, up_rate: 32768, today_down_bytes: 458780672, today_up_bytes: 18949120 },
		{ mac: '2a:9c:99:aa:fd:18', ip: '192.168.110.196', hostname: '', nickname: '孩子 iPad', online: 1, down_rate: 8945664, up_rate: 65536, today_down_bytes: 191912960, today_up_bytes: 9383936 },
		{ mac: '5c:02:14:8a:3f:21', ip: '192.168.110.88', hostname: 'MiTV-4A', nickname: '客厅电视', online: 0, down_rate: 0, up_rate: 0, today_down_bytes: 96206848, today_up_bytes: 2097152 },
		{ mac: 'd8:3a:dd:0e:7f:b4', ip: '192.168.110.45', hostname: 'raspberrypi', nickname: '', online: 1, down_rate: 40960, up_rate: 8192, today_down_bytes: 12582912, today_up_bytes: 1048576 }
	],
	total_page: 1
}
const TOP = {
	users: [
		{ mac: '3e:8c:9e:71:f8:ce', nickname: '我的手机', ip: '192.168.110.131', up_bytes: 324841472, down_bytes: 9843812352, total_bytes: 10168653824 },
		{ mac: 'a8:5e:45:9b:7d:6b', nickname: '书房 PC', ip: '192.168.110.121', up_bytes: 18949120, down_bytes: 458780672, total_bytes: 477729792 },
		{ mac: '2a:9c:99:aa:fd:18', nickname: '孩子 iPad', ip: '192.168.110.196', up_bytes: 9383936, down_bytes: 191912960, total_bytes: 201296896 },
		{ mac: '5c:02:14:8a:3f:21', nickname: '客厅电视', ip: '192.168.110.88', up_bytes: 2097152, down_bytes: 96206848, total_bytes: 98304000 },
		{ mac: 'd8:3a:dd:0e:7f:b4', nickname: 'raspberrypi', ip: '192.168.110.45', up_bytes: 1048576, down_bytes: 12582912, total_bytes: 13631488 }
	]
}
const SESS = { range: 'hour', minutes: 60, current: 654, avg: 714, peak: 2073,
	list: [298, 378, 450, 554, 652, 720, 845, 902, 880, 960, 1024, 1180, 1320, 1288, 1400, 1520, 1680, 1740, 1690, 1820, 1950, 2073, 1990, 1860, 1720, 1580, 1440, 1320, 1250, 1140] }
const RECORD = { enable: 1, app_valid_time: 300, base_data_path: '/tmp/fwx', history_data_path: '/tmp/fwx', record_time: 3,
	status: { data_size: 186, data_size_unit: 'MB' } }
const BLACK = { list: [ { mac: '2a:9c:99:aa:fd:18', hostname: '孩子 iPad' } ] }
const WHITE = { list: [ { mac: 'd8:3a:dd:0e:7f:b4', note: '服务器' } ] }
const FEATURE = { version: 'v26.4.10', feature_count: 305, app_count: 305, count: 305 }
const RULES = { list: [ { id: 102, app_name: '王者荣耀', app_id: 2040, action: 0 } ] }
const CLASSES = { class_list: [
	{ name: '游戏', app_list: ['2040,王者荣耀,1', '2051,和平精英,0'] },
	{ name: '视频', app_list: ['2001,哔哩哔哩,1', '2005,腾讯视频,0'] },
	{ name: '社交', app_list: ['2010,微信,1', '2033,抖音,0'] },
] }
const CUSTOM_CLASSES = { class_list: [ { class_id: 1, class_name: '游戏' }, { class_id: 2, class_name: '办公' } ] }
const CUSTOM = { app_list: [
	{ appid: 9001, class_id: 1, name: '内网监控', features: [ { protocol: 'tcp', dest_port: '8000-9000', domain: '', uri: '', payload: [ { position: 0, value: '16 03 01' } ] } ] }
] }
const FIREWALL = { basic: { syn_flood: 1, fullcone: 0, input: 'ACCEPT', output: 'ACCEPT', forward: 'ACCEPT' } }
const MF_WHITE = { list: [ { mac: 'd8:3a:dd:0e:7f:b4', hostname: 'raspberrypi' } ] }
const MF_RULES = { list: [ { id: 1, name: '限制孩子 iPad', mode: 2, user_mac: '2a:9c:99:aa:fd:18', time_mode: 3, flow_limit: 10, time_limit: 0, enabled: 1 } ] }
const RECORDS = { total_num: 2, total_page: 1, page: 1, page_size: 15, list: [
	{ time_str: '2026-12-07 09:30:00', action: 1, mac: '3e:8c:9e:71:f8:ce', nickname: '我的手机', hostname: 'vivo-X100-Pro', up_bytes: 0, down_bytes: 0, online_duration: 0, active_duration: 0, recent_apps: [] },
	{ time_str: '2026-12-07 08:12:00', action: 0, mac: '3e:8c:9e:71:f8:ce', nickname: '我的手机', hostname: 'vivo-X100-Pro', up_bytes: 324841472, down_bytes: 9843812352, online_duration: 4320, active_duration: 3100, recent_apps: [{ name: '哔哩哔哩' }, { name: '微信' }] },
] }
const TRAFFIC = { days: [ { date: '2026-12-01', total_up_bytes: 1024000000, total_down_bytes: 9048000000 }, { date: '2026-12-02', total_up_bytes: 980000000, total_down_bytes: 8120000000 } ], hourly: [ { h: 0, down: 100000000 }, { h: 1, down: 200000000 } ] }
const USER_DAILY = { category_seconds: { game: 3600, video: 1800 }, top_apps: [ { name: '王者荣耀', seconds: 3600 } ] }

const MAP = {
	get_dashboard_common: DASH,
	get_all_users: USERS,
	get_daily_top_users: TOP,
	get_history_session: SESS,
	get_record_base: RECORD,
	get_mac_blacklist: BLACK,
	get_record_whitelist: WHITE,
	get_feature_info: FEATURE,
	get_filter_rules: RULES,
	class_list: CLASSES,
	get_custom_feature: CUSTOM,
	get_custom_feature_class_list: CUSTOM_CLASSES,
	get_firewall: FIREWALL,
	get_mac_filter_whitelist: MF_WHITE,
	get_mac_filter_rules: MF_RULES,
	get_user_records: RECORDS,
	get_history_traffic_stats: TRAFFIC,
	get_user_daily_summary: USER_DAILY,
}

window.fetch = async (url, opt = {}) => {
	let body = {}
	try { body = JSON.parse((opt && opt.body) || '{}') } catch (e) {}
	const p = body.params && body.params[2]
	const apiName = (p && p.method === 'common' && p.params && p.params.api) || ''
	const data = MAP[apiName] || {}
	return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: 1, result: [0, { code: 2000, data }] }) }
}

// 「今日流量（逐小时）」读的是本机 localStorage 快照，预览时没有历史会只剩空状态，
// 这里种 24 个小时点，累计值单调递增、末点接近 mock 的今日下载量（9.2G）。
try {
	if (!localStorage.getItem('fwx_flow_hourly')) {
		const nowH = new Date().getHours()
		const arr = []
		let acc = 0
		for (let i = 23; i >= 0; i--) {
			acc += Math.round(2.6e8 + Math.random() * 3.4e8)
			arr.push({ h: ((nowH - i) % 24 + 24) % 24, down: acc })
		}
		localStorage.setItem('fwx_flow_hourly', JSON.stringify(arr))
	}
} catch (e) {}

import('./main.js')
