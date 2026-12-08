-- 旧仪表盘入口（老链接/书签）跳到新控制台的仪表盘页。
--
-- 注意：这里**不要**用 nixio 之类的全局做「配置文件存在吗」的判据。
-- 以前写过 `if not nixio.fs.access("/etc/config/fwx") then return end`，
-- 而 nixio 只是别处的 local（luci.sys 就是 local nixio），vendor 包里没人给全局赋值，
-- 一旦那些包下线，这里就变成 “attempt to index a nil value (global 'nixio')”。
-- index() 抛错会让整棵菜单索引建不出来：左侧导航空白 + 所有页面 No page is registered。
-- 这个判据本来也没有意义（fwx 的配置随 fwxd 包一起装），直接去掉。
module("luci.controller.fwx_dashboard", package.seeall)

function index()
	entry({"admin", "fwx_dashboard"}, alias("admin", "fwx_ui", "dashboard"), "仪表盘", 9).leaf = true
end
