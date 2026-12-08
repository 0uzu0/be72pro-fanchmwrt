-- 旧仪表盘入口（老链接/书签）跳到新控制台的仪表盘页
module("luci.controller.fwx_dashboard", package.seeall)

function index()
	if not nixio.fs.access("/etc/config/fwx") then
		return
	end
	entry({"admin", "fwx_dashboard"}, alias("admin", "fwx_ui", "dashboard"), "仪表盘", 9).leaf = true
end
