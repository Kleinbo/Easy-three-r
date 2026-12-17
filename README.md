# Easy 3R

面向 **D35E 系统 + 中文 3R 合集（`zzzzz_3r_chn`）** 的 Foundry VTT 单模块整合版：把战斗 HUD、世界时间轴和 3R 规则自动化放进同一个模块，统一使用 `easy-three-r` 模块 ID、模板、样式、计时与 API。

当前版本：`0.1.0-test.5`（测试版）。

## 安装

### 通过清单地址安装（推荐）

在 Foundry VTT 的「安装模块 → 通过清单地址安装」中填写：

```text
https://kleinbo.github.io/Easy-three-r/module.json
```

该地址是固定清单，后续版本会随仓库 `main` 分支自动更新，不需要重新复制地址。如果当前网络无法访问 GitHub Pages，可尝试备用清单：

```text
https://gcore.jsdelivr.net/gh/Kleinbo/Easy-three-r@main/module.json
```

说明：`raw.githubusercontent.com` 在部分网络环境下会超时，导致 Foundry 更新模块时出现 `[easy-three-r] fetch failed`；因此清单改由 GitHub Pages 提供。压缩包仍从 GitHub Release 下载。jsDelivr 可能有缓存延迟，仅作为备用。

### 手动安装

1. 将本仓库目录放到 Foundry 的 `modules/easy-three-r`，确保 `module.json` 直接位于该目录下。
2. 世界启用 `Easy 3R`，重载世界。
3. 如曾使用旧模块 `three-r-combat-hud`、`d35e-world-timeline`、`samson-3r-automation`，建议停用并删除，避免重复 HUD、重复计时和旧规则触发。

测试版压缩包：<https://github.com/Kleinbo/Easy-three-r/releases/download/v0.1.0-test.5/easy-three-r-v0.1.0-test.5.zip>

### 迁移说明

旧角色身上以旧模块 ID 写入的 flag（如 `samson-3r-automation` 的 `nextSwiftSpent`）不会自动迁移，首次使用前请清理或重新记录。时间轴旧数据（`d35e-world-timeline` flag）当前也不自动迁移，新数据统一写入 `easy-three-r` flag。

## 已实现

### 战斗 HUD

- 原 `three-r-combat-hud` 已并入统一模块：角色资源、快捷操作、动作记录、移动记录、状态页和 GM 临时私设入口。
- 直接调用同一模块内的自动化 API，不再查找第三方模块或兼容层。
- 卧倒、起身等状态操作改走统一的 D35E 原生状态入口。

### 世界时间轴

- 原 `d35e-world-timeline` 已并入统一模块：世界时间、日历天气、场景天气、combat clock、休息恢复联动。
- 带 `easy-three-r` 计时标记的 buff/effect 由统一到期队列处理；休息流程直接调用同一模块实例的时间推进与到期逻辑。
- 日历导入格式保留 `d35e-world-timeline-calendar`。

### 通用动作与状态

- **全防御**：自动施加 AC +4 闪避加值；翻滚技能达到 5 级时提升为 +6。
- **防御式战斗**：D35E 原生攻击窗口处理攻击检定 -4；攻击真正结算后，由自动化施加 AC +2/+3 闪避加值，持续至下一轮。
- **冲锋**：D35E 原生攻击窗口处理攻击检定 +2；攻击结算后由自动化施加 AC -2 减值，持续至下一轮。
- **专注检定**：HUD 的「专注检定」按 3R 场景表计算 DC（施法防御、受伤、持续伤害、被擒抱/压制、剧烈运动、强风、纠缠、恶劣天气、分心法术），再调用 D35E 原生专注技能检定，DC 显示在技能卡上。
- **擒抱**：HUD 的「擒抱」读取当前选中的单一目标，自动依次结算：目标对攻击者的借机攻击（攻击者有「精通擒抱」、目标无法行动或不能威胁攻击者时跳过；借机命中并造成伤害则擒抱失败）、攻击者的近战接触攻击对抗目标接触 AC、双方对抗擒抱检定。检定成功且目标不比攻击者大两个体型等级以上时，双方自动获得 D35E 原生擒抱状态；目标角色若不在当前玩家所有权下，会通过在线 GM 施加。怪物攻击未填写触及数据时按 5 尺处理；NPC 的近战攻击条目即使底层武器未勾选装备也会用于威胁判定。徒手击打伤害、后续维持、免擒抱生物与特殊能力由角色卡／DM核对；生命值不自动扣除。
- **状态入口**：`api.conditions` 读取和设置 D35E 原生 `system.attributes.conditions.*`。目盲、眩目、耳聋、纠缠、擒抱、无助、麻痹、被压制、恐惧、恶心、震慑、疲乏、力竭、颤栗、俯卧等惩罚由 D35E 原生处理，自动化不重复叠加。
- 无法确定是否可自动施加时，HUD 仍保留动作声明路径。

### 武器娴熟

- 3R 武器娴熟在攻击检定时自动用敏捷替换力量，并按规则处理盾牌防具检定减值。
- 只影响攻击检定，不改变伤害，也不写回角色卡持久数据。

### 近程射击（Point Blank Shot）

- 当角色拥有「近程射击 Point Blank Shot」专长、使用远程或投掷攻击、且单一目标在 30 尺内时自动生效。
- 攻击检定 +1，伤害 +1；伤害加值按重击倍率结算，不额外生成伤害骰。
- 攻击时短暂记住目标，清空目标后立即点击伤害卡仍可按原距离计算；超出 30 尺或目标不唯一时不施加。
- 只处理武器攻击，不把远程法术当作近程射击目标。

### 偷袭与夹击

- 在方格地图上判定夹击：对面威胁、免疫夹击类型、精通直觉闪避、30 尺远程限制等。
- 在 D35E 原生攻击窗口自动勾选夹击；结算时加入夹击 +2 无名加值。
- 符合 3.5 偷袭条件时追加 `Xd6` 精准伤害，不乘重击，不穿透精准免疫。
- 首轮措手不及、失去敏捷防御、隐身、目盲等条件纳入判定；视野、地形等无法确定的情况留给 GM 裁定。

### 移动借机提醒

- 战斗进行中，棋子实际离开敌人威胁格时向 GM 发送提醒。
- 快步模式、传送和撤销操作不会误触发。
- 只做提醒，不自动掷骰、不扣除借机次数。

### 法术效果自动化

- 在 D35E 施法结算后，按法术名、英文名、中文名和常用别名匹配 25 个常见 3.5 增益法术。
- 自动创建带统一 `easy-three-r` 计时 key 的 D35E 临时 buff；重复施放会刷新同名效果。
- 自身法术施加给施法者；目标法术读取当前选中的 Token，多目标法术对选中角色逐个施加。
- 覆盖示例：提升抗力、祝福术、灾祸术、护盾术、法师护甲、防护邪恶、虔诚护盾、魔化武器、高等魔化武器、神恩、六项属性强化、变巨术、缩小术、加速术、英雄气概、脚底抹油、祈祷术、援助术、树皮术、飞行术。

### GM 临时私设效果

- `api.presets` 可按 ID 保存、列出、删除并施加带加值类型、描述和持续时间的临时效果。
- 预设保存在世界设置 `temporaryPresets`，不绑定角色；施加时替换同名效果并沿用统一计时/到期队列。
- HUD「状态」页会显示当前世界的临时私设卡片，点击即可施加给当前选中的角色。

```js
const api = game.modules.get("easy-three-r").api;
await api.presets.save("homebrew-bless", {
  name: "私设：祝福",
  rounds: 10,
  changes: [
    ["1", "attack", "attack", "morale"],
    ["1", "savingThrows", "allSavingThrows", "morale"]
  ],
  description: "临时私设：攻击与豁免 +1 士气。"
});
await api.presets.apply(token.actor, "homebrew-bless");
```

## 尚未实现与已知限制

- **尚未在运行中的 Foundry 世界实测**：已做 Node 语法检查和部分数据构造/判定烟雾测试；实际加载、模板渲染、样式、D35E 数据交互、战斗回合推进和到期删除仍需在 Foundry 内验证。
- **法术自动化只覆盖数值型增益法术**：直接伤害、豁免法术、召唤、变形、控制、反制、法术抗力、专注维持、施法失败与奥术失败等不在自动处理范围。祝福/祈祷等目标上限、条件性效果、临时生命值、飞行机动性等由 GM 核对。
- **移动借机只提醒**：不自动掷借机攻击、不自动扣借机次数；撤退起始格、滚翻、专长和特殊能力由 GM 裁定。
- **偷袭与夹击依赖地图状态**：无法从 Token 视野、墙体或地形确定的情况会交由 GM；非方格地图不自动判定夹击。
- **擒抱尚非全规则**：自动流程覆盖目标借机攻击、精通擒抱免借机、近战接触攻击、体型差自动失败、双方对抗擒抱与双方状态；但不自动扣除借机或徒手击打的生命值、不结算伤害减免／免疫、不处理加入已有擒抱、精通攫抓等怪物特殊能力、后续维持／钉住／逃脱，以及目标同时被多人擒抱时的复杂对抗。没有可自动化攻击条目的目标、缺少可比较 AC／地图 Token 时会停下并要求 DM 核对；攻击数据未填写触及距离时统一按默认 5 尺，不会按体型推算更长触及。专注仅计算 DC 并调用原生技能检定，不负责施法打断与法术位损失。潜行/移动等护甲检定减值由 D35E 原生按技能与装备计算，模块不重复叠加。
- **中文合集依赖**：模块不内置 `zzzzz_3r_chn` 内容包；内容索引在 pack 缺失时返回空结果。
- **旧模块数据不自动迁移**：旧 flag、旧世界设置和旧时间轴数据需要手动清理或重新记录。

## 模块结构

```text
module.json
scripts/
  main.js                 统一入口，挂载 game.modules.get("easy-three-r").api
  constants.js            MODULE_ID / VERSION / ROUND_SECONDS
  hud-main.js             HUD 初始化
  hud.js, model.js, ...   HUD 界面与操作
  timeline-main.js        时间轴初始化
  rest.js, surface.js ... 时间轴附属功能
  automation/
    main.js               规则自动化入口与 API 聚合
    common-actions.js     通用动作（全防御、防御式战斗、冲锋 AC 效果）
    checks.js             3R 专注 DC 表与原生专注检定入口
    grapple.js            完整擒抱流程：借机、接触攻击、对抗检定与双方状态
    sources.js            中文合集 pack 定位
    effects.js            临时效果与统一计时
    bonus-types.js        加值类型与叠层工具
    predicates.js         规则生效条件
    content-index.js      中文合集名称索引
    conditions.js         D35E 原生状态读取/设置与系统已处理清单
    presets.js            GM 临时私设效果预设
    weapon-finesse.js     3R 武器娴熟攻击检定接入
    point-blank-shot.js   近程射击攻击/伤害 +1（30 尺内远程）
    sneak-attack.js       3R 夹击、偷袭伤害与移动威胁判定
    movement-opportunities.js  离开威胁格时的 GM 移动借机提醒
    spells.js             常见 3.5 增益法术自动施加临时 buff
templates/                HUD 与时间轴模板
styles/                   HUD 与时间轴样式
docs/
  AUDIT.md                旧自动化模块审阅结论
  DESIGN.md               合并架构与规则自动化路线图
```

HUD、时间轴与自动化彼此直接导入或调用同一个模块 `api`，所有计时、状态和预设读取统一使用 `easy-three-r` 模块 ID。

## 已知保留的标识

- HUD 根元素 `id="three-r-combat-hud"`：CSS 选择器依赖。
- 时间轴 App id/class `d35e-world-timeline`：界面标识。
- 日历导入格式 `d35e-world-timeline-calendar`：数据格式标识。

这些是界面或数据格式字符串，不代表运行时依赖旧模块。

## 开发与验证

- 已做：文件级合并、旧模块 ID 引用清理、35 个脚本的 Node 语法检查。
- 已做：法术名称匹配、buff 数据构造/替换、偷袭与夹击判定、专注 DC 表、擒抱 CMD/检定、近程射击攻击/伤害/距离判定的纯函数烟雾测试。
- 尚未做：Foundry 13/14 与 D35E 3.1+ 的实际运行测试。

## 许可

见 [LICENSE](LICENSE)。
