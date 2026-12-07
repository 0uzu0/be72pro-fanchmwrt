// SPDX-License-Identifier: GPL-2.0-or-later
/*
 * 防火墙基础设置 —— 从 fanchmwrt 25.12.6 的
 *   package/fcm/fwxd/src/fwx_firewall.c
 * 移植而来，**set_basic_setting 已改写**（见该函数上方注释）：
 * 上游只处理 fullcone 一项，GET 却把 syn_flood/input/output/forward 都读出来了，
 * 界面五项一起提交时后四项被静默丢弃，还照样 reload 一次防火墙。
 *
 * 为什么这个文件能直接搬到 24.10.4：
 *   - 它只读写 fw4 的标准 uci 节点 firewall.@defaults[0]
 *     （syn_flood / input / output / forward / fullcone），
 *     没有 fanchmwrt 自有的规则模型，与锐捷这棵树的 fw4/nftables 完全同构。
 *   - 依赖的 fwx_uci_get_value / fwx_uci_set_int_value / fwx_uci_commit
 *     来自 libfwx_common，两个版本源码逐字节相同。
 * 因此这里不构成「两套防火墙打架」，只是一个 FullCone + 基础策略的开关页。
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <json-c/json.h>
#include <uci.h>
#include "fwx.h"
#include "fwx_firewall.h"
#include "fwx_uci.h"

static struct json_object *get_basic_setting(void)
{
    struct uci_context *ctx = uci_alloc_context();
    struct json_object *data_obj = NULL;
    struct json_object *basic_obj = NULL;
    char syn_flood[16] = {0};
    char input[32] = {0};
    char output[32] = {0};
    char forward[32] = {0};
    char fullcone[16] = {0};
    char section_type[32] = {0};

    if (!ctx) {
        return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
    }
    if (fwx_uci_get_value(ctx, "firewall.@defaults[0]",
                          section_type, sizeof(section_type)) != UCI_OK) {
        LOG_ERROR("Failed to read firewall defaults\n");
        uci_free_context(ctx);
        return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
    }
    fwx_uci_get_value(ctx, "firewall.@defaults[0].syn_flood", syn_flood, sizeof(syn_flood));
    fwx_uci_get_value(ctx, "firewall.@defaults[0].input", input, sizeof(input));
    fwx_uci_get_value(ctx, "firewall.@defaults[0].output", output, sizeof(output));
    fwx_uci_get_value(ctx, "firewall.@defaults[0].forward", forward, sizeof(forward));
    fwx_uci_get_value(ctx, "firewall.@defaults[0].fullcone", fullcone, sizeof(fullcone));

    data_obj = json_object_new_object();
    basic_obj = json_object_new_object();
    if (!data_obj || !basic_obj) {
        if (data_obj) {
            json_object_put(data_obj);
        }
        if (basic_obj) {
            json_object_put(basic_obj);
        }
        uci_free_context(ctx);
        return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
    }

    json_object_object_add(basic_obj, "syn_flood",
                           json_object_new_int(atoi(syn_flood)));
    json_object_object_add(basic_obj, "input", json_object_new_string(input));
    json_object_object_add(basic_obj, "output", json_object_new_string(output));
    json_object_object_add(basic_obj, "forward", json_object_new_string(forward));
    json_object_object_add(basic_obj, "fullcone",
                           json_object_new_int(atoi(fullcone)));
    json_object_object_add(data_obj, "basic", basic_obj);

    uci_free_context(ctx);
    return fwx_gen_api_response_data(API_CODE_SUCCESS, data_obj);
}

/* 往 firewall.@defaults[0] 写一个选项。
 * 这里走 uci 命令行而不是 fwx_uci_set_int_value()，有两个原因：
 *   1) 本仓库能看到的 fwx_uci_* 只有 int 版 setter，input/output/forward 是字符串枚举；
 *   2) uci 命令行的 set 走 /tmp/.uci 增量 + commit，和 libuci 的 ctx 提交混用会把
 *      对方的改动覆盖掉，全用命令行语义最稳。
 * option 与 value 都来自本文件内的白名单常量，不含引号/空格，拼接是安全的。 */
static int fwx_fw_uci_set(const char *option, const char *value)
{
    char cmd[192];
    int rc;

    snprintf(cmd, sizeof(cmd),
             "uci set 'firewall.@defaults[0].%s=%s' 2>/dev/null", option, value);
    rc = system(cmd);
    if (rc != 0) {
        LOG_ERROR("uci set %s=%s failed (rc=%d)\n", option, value, rc);
        return -1;
    }
    return 0;
}

static int fwx_fw_zone_ok(const char *v)
{
    return v && (strcmp(v, "ACCEPT") == 0 ||
                 strcmp(v, "REJECT") == 0 ||
                 strcmp(v, "DROP") == 0);
}

static struct json_object *set_basic_setting(struct json_object *req_obj)
{
    struct json_object *obj = NULL;
    const char *zones[] = { "input", "output", "forward" };
    int changed = 0;
    int v;
    size_t i;

    if (!req_obj || !json_object_is_type(req_obj, json_type_object)) {
        LOG_ERROR("basic setting object is invalid\n");
        return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
    }

    if (json_object_object_get_ex(req_obj, "fullcone", &obj)) {
        if (!json_object_is_type(obj, json_type_int) &&
            !json_object_is_type(obj, json_type_boolean)) {
            LOG_ERROR("fullcone type is invalid\n");
            return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
        }
        v = json_object_get_int(obj);
        if (v != 0 && v != 1) {
            LOG_ERROR("invalid fullcone value: %d\n", v);
            return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
        }
        if (fwx_fw_uci_set("fullcone", v ? "1" : "0") != 0) {
            return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
        }
        changed = 1;
    }

    if (json_object_object_get_ex(req_obj, "syn_flood", &obj)) {
        if (!json_object_is_type(obj, json_type_int) &&
            !json_object_is_type(obj, json_type_boolean)) {
            LOG_ERROR("syn_flood type is invalid\n");
            return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
        }
        v = json_object_get_int(obj);
        if (v != 0 && v != 1) {
            LOG_ERROR("invalid syn_flood value: %d\n", v);
            return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
        }
        if (fwx_fw_uci_set("syn_flood", v ? "1" : "0") != 0) {
            return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
        }
        changed = 1;
    }

    for (i = 0; i < sizeof(zones) / sizeof(zones[0]); i++) {
        const char *z;

        if (!json_object_object_get_ex(req_obj, zones[i], &obj)) {
            continue;
        }
        if (!json_object_is_type(obj, json_type_string)) {
            LOG_ERROR("%s type is invalid\n", zones[i]);
            return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
        }
        z = json_object_get_string(obj);
        if (!fwx_fw_zone_ok(z)) {
            LOG_ERROR("invalid %s policy: %s\n", zones[i], z ? z : "");
            return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
        }
        if (fwx_fw_uci_set(zones[i], z) != 0) {
            return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
        }
        changed = 1;
    }

    if (!changed) {
        /* 以前这里在缺 fullcone 时直接报错，现在 fullcone 只是四个可选项之一；
         * 一个都没给才说明前端发错了包。 */
        LOG_ERROR("set_basic_setting: no known field in request\n");
        return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
    }

    if (system("uci commit firewall") != 0) {
        LOG_ERROR("uci commit firewall failed\n");
        return fwx_gen_api_response_data(API_CODE_ERROR, NULL);
    }
    system("/etc/init.d/firewall reload >/dev/null 2>&1");
    LOG_INFO("set_basic_setting applied\n");

    /* 回读真实状态作为 data：界面拿到的是落盘后的值，而不是它自己填的那个值，
     * 这样「保存成功但策略没变」会立刻在界面上暴露出来。 */
    return get_basic_setting();
}

struct json_object *fwx_api_get_firewall(struct json_object *req_obj)
{
    (void)req_obj;
    return get_basic_setting();
}

struct json_object *fwx_api_set_firewall(struct json_object *req_obj)
{
    struct json_object *action_obj = NULL;
    struct json_object *basic_obj = NULL;
    struct json_object *response_obj = NULL;
    const char *action = NULL;

    LOG_INFO("fwx_api_set_firewall request: %s\n",
             req_obj ? json_object_to_json_string(req_obj) : "null");

    if (!req_obj ||
        !json_object_object_get_ex(req_obj, "action", &action_obj)) {
        LOG_ERROR("Firewall setting request is invalid\n");
        response_obj = fwx_gen_api_response_data(API_CODE_ERROR, NULL);
        goto done;
    }

    action = json_object_get_string(action_obj);
    if (action && strcmp(action, "set_basic") == 0) {
        if (!json_object_object_get_ex(req_obj, "basic", &basic_obj) ||
            !json_object_is_type(basic_obj, json_type_object)) {
            LOG_ERROR("Firewall basic setting is invalid\n");
            response_obj = fwx_gen_api_response_data(API_CODE_ERROR, NULL);
            goto done;
        }
        response_obj = set_basic_setting(basic_obj);
        goto done;
    }

    LOG_ERROR("Unsupported firewall action: %s\n", action ? action : "");
    response_obj = fwx_gen_api_response_data(API_CODE_ERROR, NULL);

done:
    LOG_INFO("fwx_api_set_firewall response: %s\n",
             response_obj ? json_object_to_json_string(response_obj) : "null");
    return response_obj;
}
