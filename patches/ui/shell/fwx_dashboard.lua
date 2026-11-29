-- 旧仪表盘入口已由 Vue 控制台接管：老链接（收藏/书签）自动跳转到新控制台
module("luci.controller.fwx_dashboard", package.seeall)

function index()
	if not nixio.fs.access("/etc/config/fwx") then
		return
	end
	entry({"admin", "fwx_dashboard"}, alias("admin", "fwx_ui"), "仪表盘", 9).leaf = true
end
