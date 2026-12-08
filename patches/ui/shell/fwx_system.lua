-- 覆盖 vendor 的 luci-app-fwx-system 控制器。
--
-- 原页面「高级设置 › 系统配置」只有三项（LAN 接口名 / 过滤时发 TCP RST / 主题模式），
-- 以及「仪表板配置」一项（监控终端）—— 现在都在智能控制台的「系统设置」页里。
-- 所以这里只留一个 alias：老地址 /admin/fwx_advance/system 仍能跳过去，
-- vendor 的 admin/fwx/get_system_info|set_system_info 端点不再注册（Vue 直接调 fwx.common）。
--
-- 该包仍要保留：智能控制台的 bundle、controller、ACL、告警脚本都装在这个包里
-- （build.sh 的 UI_PKG / ALERT_PKG 指向它）。

module("luci.controller.fwx_system", package.seeall)

function index()
	entry({"admin", "fwx_advance"}, firstchild(), "高级设置", 90).dependent = true
	entry({"admin", "fwx_advance", "system"}, alias("admin", "fwx_ui", "system"), "系统设置", 70).leaf = true
end
