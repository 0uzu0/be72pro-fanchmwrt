module("luci.controller.fwx_ui", package.seeall)

function index()
	entry({"admin", "fwx_ui"}, template("fwx_ui/shell"), "智能控制台", 10).leaf = true
end
