# Easy 3R

面向 **D35E 系统 + 中文 3R 合集（`zzzzz_3r_chn`）** 的单模块整合版：把战斗 HUD、世界时间轴和 3R 规则自动化放进同一个 Foundry VTT 模块，共用 `easy-three-r` 模块 ID、模板、样式、计时与 API。

> 当前版本：`0.1.0-test.1`（测试版），**基础自动化阶段**。HUD 与时间轴已合并；规则自动化已落地全防御、防御式战斗、冲锋的 AC 后续效果、D35E 原生状态入口，以及 GM 可配置的临时私设效果预设。代码已做静态检查，未在运行中的 Foundry 世界做实测。

## 安装

### 通过清单地址安装（推荐）

在 Foundry VTT 的「安装模块 → 通过清单地址安装」中填写：

```text
https://raw.githubusercontent.com/Kleinbo/Easy-three-r/main/module.json
```

不要填写 `https://github.com/Kleinbo/Easy-three-r/blob/main/module.json`；那是 GitHub 的文件网页，不是可解析的 JSON 清单地址。

测试版压缩包：<https://github.com/Kleinbo/Easy-three-r/releases/download/v0.1.0-test.1/easy-three-r-v0.1.0-test.1.zip>

### 手动安装

1. 停用并删除旧模块：`three-r-combat-hud`、`d35e-world-timeline`、`samson-3r-automation`，避免重复 HUD、重复计时和旧私人规则触发。
2. 将本仓库目录放到 Foundry 的 `modules/easy-three-r`，确保 `module.json` 直接位于该目录下（不要在中间多套一层解压目录）。
3. 世界启用 `Easy 3R`，重载世界。
4. 旧角色身上以旧模块 ID 写入的 flag（如 `samson-3r-automation` 的 `nextSwiftSpent`）不会自动迁移，首次使用前请清理或重新记录。

## 模块结构

```text
module.json
scripts/
  main.js                 统一入口，挂载 game.modules.get("easy-three-r").api
  constants.js            MODULE_ID / VERSION / ROUND_SECONDS
  hud-main.js             HUD 初始化（原 three-r-combat-hud）
  hud.js, model.js, ...   HUD 界面与操作
  timeline-main.js        时间轴（原 d35e-world-timeline）
  rest.js, surface.js ... 时间轴附属功能
  automation/
    main.js               规则自动化入口
    common-actions.js     通用动作（全防御、防御式战斗、冲锋 AC 效果）
    sources.js            中文合集 pack 定位
    effects.js            临时效果与统一计时
    bonus-types.js        加值类型与叠层工具
    predicates.js         规则生效条件
    content-index.js      中文合集名称索引
    conditions.js         D35E 原生状态读取/设置与系统已处理清单
    presets.js            GM 临时私设效果预设（世界设置 + 宏/API 施加）
    weapon-finesse.js     3R 武器娴熟：敏捷替换力量攻击、盾牌检定减值
    sneak-attack.js       3R 夹击/偷袭：攻击窗口自动勾选夹击、命中追加精准伤害
    movement-opportunities.js  离开威胁格时的 GM 移动借机提醒
    spells.js             25 个常见 3.5 增益法术自动施加临时 buff
templates/                HUD 与时间轴模板
styles/                   HUD 与时间轴样式
docs/
  AUDIT.md                旧自动化模块审阅结论
  DESIGN.md               合并架构与规则自动化路线图
```

HUD、时间轴与自动化之间不再走第三方模块查找或兼容 API：`hud.js` 直接导入自动化的 `applyCommonAction`，`rest.js` 直接调用同一模块实例的 `api.processTime`，所有计时/状态读取统一使用 `easy-three-r` flag。

## 验证状态

- 已做：文件级合并、旧模块 ID 引用清理、Node 语法检查。
- 已做：效果/计时基础层、加值叠层工具、条件判定、中文合集索引骨架。
- 已做：防御式战斗/冲锋在原生攻击完成后自动施加 AC 效果；全防御保持自动；卧倒/起身改走统一状态 API。
- 已做：GM 临时私设效果预设；可按 ID 保存、列出、删除并施加带计时的 D35E buff；HUD「状态」页可直接点击施加，示例宏见 [docs/DESIGN.md](docs/DESIGN.md)。
- 已做：3R 武器娴熟自动用敏捷替换力量攻击，仅影响攻击检定，保留盾牌检定减值；不改变伤害。
- 已做：3R 偷袭/夹击判定与攻击窗口自动勾选，夹击 +2 无名加值和符合条件时的 `Xd6` 精准伤害自动加入 D35E 攻击结算。
- 已做：移动离开敌人威胁格时向 GM 发送借机攻击提醒；只提醒，不自动掷骰或扣借机次数。
- 已做：25 个常见 3.5 增益法术在 D35E 施法结算后自动施加带统一计时的临时 buff（目标取自选中 Token）。
- 未做：Foundry 内实际运行、D35E 数据交互、战斗回合/时间推进实测。
- 已知保留的兼容字符串：HUD 根元素 `id="three-r-combat-hud"`（CSS 选择器依赖）、时间轴 App id/class `d35e-world-timeline`、日历导入格式 `d35e-world-timeline-calendar`。这些是界面/数据格式标识，不是旧模块依赖。

## 许可

见 [LICENSE](LICENSE)。
