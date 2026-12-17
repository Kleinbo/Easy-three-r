# Easy 3R 架构与路线图

## 设计原则

1. **单模块、单 ID**：所有功能使用 `MODULE_ID = "easy-three-r"`；模板路径、样式、flag、设置项、计时器统一。
2. **直接整合，不做兼容层**：HUD、时间轴、自动化彼此直接导入或调用同一个 `api`，不再检测别的模块是否启用。
3. **内容与规则分离**：内容来自中文合集 `zzzzz_3r_chn`；自动化只负责匹配、计算、效果与提醒，不把某个角色的私设写进通用逻辑。
4. **声明优先、可回退**：没有对应自动化规则时，HUD 仍可记录动作和发送声明；有规则时才自动施加效果。
5. **数据最小化**：不批量改写角色数据；效果优先用临时 buff，并带可追踪 flag。

## 当前模块分工

- `scripts/hud-main.js` / `hud.js` / `model.js` 等：战斗操作栏、角色资源展示、动作记录、移动与战斗提醒。
- `scripts/timeline-main.js` / `rest.js` / `surface.js` 等：世界时间、日历天气、buff/effect 计时与到期、休息恢复联动。
- `scripts/automation/main.js`：规则自动化入口。
  - `common-actions.js`：通用动作（全防御、防御式战斗、冲锋 AC 后续效果）。
  - `sources.js`：`zzzzz_3r_chn` pack 名到 Foundry collection 的映射。
  - `effects.js`：`timedBuffData` / `replaceTimedBuff` / 统一计时读取。
  - `bonus-types.js`：3R 加值类型、别名归一化与 `stackBonusRows` 叠层工具。
  - `predicates.js`：规则生效条件判定（状态、技能、效果、组合条件）。
  - `content-index.js`：中文合集名称索引（中英混排别名、搜索）。
  - `conditions.js`：D35E 原生状态读取/设置，标记系统已自动处理的状态。

## 已完成的直接整合点

1. HUD 全防御按钮不再查找 `samson-3r-automation`，直接 `import { applyCommonAction } from "./automation/main.js"`。
2. 时间轴的 `cast` / `extendSelf` / `expiresAt` 读取改用统一 `easy-three-r` flag；不再判断旧模块是否 active。
3. 休息流程的 `processExpirations` 与 `processTime` 都从同一模块实例调用。
4. HUD 的 `nextSwiftSpent` 提醒读取统一 flag；旧 `legalistic/promise` 角色专用显示已移除。
5. HUD 样式清理器只移除同路径的旧 `hud.css`，不会误删时间轴的 `timeline.css`。

## 规则自动化骨架

```text
sources.js      内容定位（中文合集 pack）
common-actions.js  动作级处理器（全防御）
main.js         注册与生命周期
```

后续建议分层为：

```text
automation/
  sources.js         中文合集 pack 列表与 collection 映射
  content-index.js   中文合集名称索引：别名归一化、pack 查询、缓存（不写世界）
  effects.js         临时 buff 构造/替换、统一计时与到期读取
  bonus-types.js     加值类型表、别名归一化、同名取高/叠层工具
  predicates.js      规则生效条件判定
  conditions.js      D35E 原生状态入口与系统已处理清单
  common-actions.js  动作级处理器（全防御、防御式战斗、冲锋）
  presets.js         GM 临时私设效果预设
  checks.js          3R 专注 DC 表与原生技能检定入口
  grapple.js         擒抱 DC 与原生擒抱检定入口
  weapon-finesse.js  3R 武器娴熟攻击检定接入
  point-blank-shot.js 近程射击攻击/伤害 +1
  sneak-attack.js    3R 夹击判定、偷袭伤害与攻击窗口自动勾选、移动威胁判定
  movement-opportunities.js  离开威胁格时的借机提示、原生攻击窗口与次数统计
  spells.js          常见 3.5 增益法术自动施加临时 buff
  main.js            注册与 API 导出
```

## 3R 规则落地顺序

**阶段 1：效果与计时基础（已完成）**
- `timedBuffData` 统一生成 D35E buff 数据与 `flags.easy-three-r` 的 `key/timer/expiresAt/source`；`replaceTimedBuff` 按 key 替换。
- 加值类型表与别名归一化；`stackBonusRows` 负责同名取高、无名/减值相加、同一 `sourceKey` 不重复叠加。
- `satisfiesRequirement` 支持状态、技能等级、激活效果、条目 key 与 all/any/not 组合。
- 这些工具只读取/构造数据，不自动改写 D35E 原生角色卡。

**阶段 2：中文合集索引（已完成骨架）**
- `buildContentIndex` 延迟读取 `zzzzz_3r_chn` 的 pack，缓存文档级条目。
- `extractAliases` 生成完整名、ASCII 名和中文名别名，可匹配「飞跑Run」这类混排名称。
- `findContent` 先做精确别名匹配，再做包含匹配；`searchContent` 提供查询。
- 索引不写世界、不安装内容；pack 缺失时返回空结果。

**阶段 3：通用动作（已接入核心动作）**
- 全防御：AC +4/+6 闪避加值，自动施加。
- 防御式战斗：D35E 原生攻击窗口已处理攻击检定 -4；原生攻击成功后由自动化施加 AC +2/+3 闪避加值，持续至下一轮。
- 冲锋：D35E 原生攻击窗口已处理攻击检定 +2；原生攻击成功后由自动化施加 AC -2 减值，持续至下一轮。
- HUD 的 `useNative` 读取原生窗口中防御式战斗/冲锋复选框的实际勾选状态，只有攻击真正结算后才施加 AC 效果；取消则不施加。施加失败只警告，不回滚已完成的攻击。
- HUD 动作拖拽：物品、法术、能力、通用动作按钮可拖到画布 Token 上；拖动时以全屏 SVG 绘制从按钮到指针/Token 的预览连线，松开在 Token 上后清除其他目标、设置该 Token 为唯一目标并执行原动作。**不引入新的动作执行通道**，仍调用 `handle` → `useNative` 或通用动作处理器。
- 专注检定由 `checks.js` 按 3R 场景表计算 DC，并调用 `actor.rollSkill("coc", { target: dc })`，把 DC 显示在 D35E 原生技能卡上；对话框与场景选择由 HUD 提供。
- 擒抱由 `grapple.js` 的 `startGrapple` 完成开场流程：先检查目标借机（精通擒抱／目标不能行动／不威胁时跳过，命中并造成伤害则停止），再掷近战接触攻击对抗目标接触 AC，随后双方各掷 `1d20 + 擒抱调整值` 对抗（平手按调整值、仍平手重掷）；成功后通过原生状态入口给双方写入擒抱状态，目标不在本玩家所有权下时经在线 GM 的 socket 施加。借机命中并造成伤害时创建聊天卡，附「应用伤害」按钮；点击后用 `ActorDamageHelper.calculateDamageToActor` 处理伤害减免/能量抗性/免疫，再写入 D35E HP（临时生命值、非致命伤害、-100 下限），并在消息 flag 记录已应用以防重复。威胁判定的触及距离在未填写时按 5 尺处理；NPC 武器的 `equipped` 关闭不会阻止其已列出的近战攻击用于借机。徒手伤害、后续维持与特殊能力不自动结算。
- 借机攻击提醒与其他涉及原生窗口的动作仍以 D35E 实际处理为准，避免重复施加。
- 每个动作在无法自动施加时回到 HUD 声明路径。

**阶段 4：条件与状态收益（已建入口）**
- D35E 3.1.0 已在角色准备/攻击窗口中自动处理以下状态：目盲、炫目、耳聋、纠缠、被擒抱、无助、麻痹、被压制、恐惧、恶心、震慑、疲乏、力竭、颤栗、俯卧。自动化不重复施加这些惩罚。
- `conditions.set(actor, key, active)` 只设置 D35E 原生 `system.attributes.conditions.*` 标记；HUD 的卧倒/起身已改走该入口。
- 夹击与偷袭由 `sneak-attack.js` 在 D35E `ChatAttack.addAttack` / `D35E.ChatAttack.preAddDamage` 入口处理：自动判定夹击并在攻击窗口勾选，命中结算时追加精准伤害；夹击加值与偷袭伤害不会写回角色卡。
- 离开敌人威胁格时由 `movement-opportunities.js` 给 GM 与可借机者发送提示卡；点击武器后打开 D35E 原生攻击窗口，不再自动掷骰。角色卡上的专注检定仍走 D35E 原生。
- 潜行/移动减值等仍需 DM 按实际场景裁定的项目继续走 HUD 提示，避免过度自动化。
- 规则保持“仅提醒/自动施加”的边界，避免过度自动化。

**阶段 5：GM 临时私设效果预设（已建入口）**
- `presets.save(id, preset)` 把一份带加值类型、描述和持续时间的临时效果写入世界设置 `temporaryPresets`；写入前校验 ID、加值类型与 changes 格式。
- `presets.apply(actor, id)` 按 ID 把预设施加为 D35E buff，复用时替换同名效果，并沿用统一计时/到期队列。
- `presets.list/get/remove` 管理预设；预设不绑定任何角色，不读取旧模块 flag。
- HUD「状态」页会显示当前世界的临时私设列表，点击卡片即可把预设施加到当前选中的角色。
- 示例宏（以 GM 身份执行）：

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

**阶段 6：通用专长自动化（进行中）**
- **武器娴熟**：`weapon-finesse.js` 在 D35E `ItemRolls.rollAttack` 入口读取基础攻击加值、专长、武器是否可娴熟及敏捷是否高于力量；满足时仅把本次攻击属性改为敏捷，并按 3R 把盾牌防具检定减值加入攻击；不改伤害、不改角色卡持久数据。
- **近程射击**：`point-blank-shot.js` 在 `ItemRolls.rollAttack` 与 `ItemRolls.rollDamage` 入口检查专长、远程/投掷攻击类型、单一目标和 Token 距离；30 尺内攻击 +1，伤害通过 `@critMult` 追加 +1，从而在重击时正常乘以重击倍率；攻击时短暂记住目标，便于清空目标后继续掷伤害。

**阶段 7：偷袭／夹击、移动借机攻击与法术效果（已完成首版）**
- **偷袭／夹击**：`sneak-attack.js` 按 3.5 规则在方格地图上判定夹击（对面威胁、免疫夹击类型、精通直觉闪避、30 尺远程限制等），并在 D35E 原生攻击窗口自动勾选夹击；攻击结算时夹击提供 +2 无名加值，符合条件则追加 `Xd6` 精准偷袭伤害（不乘重击、不穿透精准免疫）。首轮措手不及、失去敏捷防御、隐身、目盲等条件纳入判定，无法确定视野或地形时留给 GM。
- **移动借机攻击**：`movement-opportunities.js` 监听 `moveToken`，在战斗进行中、棋子实际离开敌人威胁格时，生成 whisper 给 GM 与该敌人角色所有者的提示卡；每个仍能威胁离开格子的已装备／可用近战攻击条目对应一个武器按钮。点击按钮会选中移动者并调用 `weapon.use({skipDialog:false})` 打开 D35E 原生攻击窗口；只有确认并掷骰后才记录消耗，取消窗口不消耗。借机次数读取 D35E 战斗追踪器的 `aaoCount`／`usedAaoCount`，并用角色 flag `aooUsed` 记录提示卡确认过的次数，两者取较高值；「战斗反射」按 `1 + 敏捷调整值` 给出下限。多个不同移动者可在同一轮分别触发同一敌人的借机，每个敌人对同一个移动者每轮只提示一次。快步、传送、撤销不会误触发；HUD 声明「撤退」会写入 `withdraw` flag，只豁免起始格的借机，后续离开的威胁格仍会触发；非 HUD 撤退、滚翻与特殊能力留给 GM。
- **法术效果**：`spells.js` 在 `ItemUse.useSpell` 结算后按法术名/别名匹配 25 个常见 3.5 增益法术（提升抗力、祝福术、灾祸术、法师护甲、虔诚护盾、蛮牛之力等），自动创建带统一 `easy-three-r` 计时 key 的 D35E 临时 buff；目标法术读取选中 Token，多目标法术对选中角色逐个施加；条件性效果与临时生命值等仍由 GM 核对。

**阶段 8：专注与擒抱（已完成首版；擒抱已扩展为开场全流程和借机伤害按钮）**
- **专注检定**：`checks.js` 定义 10 个 3R 专注场景与 DC 公式，HUD 对话框收集法术环级、伤害、豁免 DC 或直接 DC；通过 `actor.rollSkill("coc", { target })` 让原生技能卡显示 DC 与成功/失败。只做检定入口，不自动扣法术位或处理施法打断。
- **擒抱**：`grapple.js` 的 `startGrapple` 按 3R 顺序自动结算目标借机攻击、近战接触攻击、体型差自动失败、双方对抗擒抱检定，并在成功后给双方写入原生擒抱状态；`rollGrappleAction` 仍保留为单一原生 CMB 检定入口供宏/API 使用。借机使用目标已装备近战攻击条目和 `ItemRolls.rollAttack/rollDamage`（保留武器增强加值），接触攻击使用合成徒手接触攻击，对抗检定使用 `Roll35e` 与 D35E 战斗加值。借机命中并造成伤害时生成独立聊天卡，按钮调用 `applyGrappleOpportunityDamage` 按 D35E 原生减伤与 HP 规则应用；普通接触攻击与对抗检定的结果摘要仍由 HUD 动作记录呈现。

## 尚未验证

- Foundry 13/14 与 D35E 3.1+ 的实际加载、模板渲染、样式表现。
- 全防御 buff 在 D35E 中的 `changes` 格式与到期删除行为。
- 防御式战斗/冲锋 buff 是否与 D35E 原生攻击窗口的勾选时机、回合推进和到期队列一致。
- 临时私设预设经 `game.settings` 世界设置持久化与施加时，D35E `changes` 目标/子目标字段在实际角色卡上的表现。
- 专注检定在 D35E 原生技能窗口中的 DC 显示、成功/失败与可选专长交互。
- 擒抱全流程在 Foundry 中的借机攻击、接触攻击、双方对抗、跨玩家状态施加（在线 GM socket）、体型差与动作记录表现；借机伤害按钮在 Foundry 中的 D35E 减伤/HP 更新、消息 flag 防重复与重复渲染表现。
- 移动借机攻击在 Foundry 中的提示卡 whisper、D35E 原生攻击窗口、取消不扣次、角色 flag `aooUsed` 与战斗追踪器 `usedAaoCount` 合并、战斗反射次数、跨页面/回合记录、HUD 撤退起始格豁免以及多敌人并行提示表现。
- 近程射击在 D35E 攻击窗口、重击伤害与清空目标后伤害卡中的 +1 注入。
- 时间轴旧数据（`d35e-world-timeline` flag）迁移策略：当前未迁移，只统一新写入数据。
