# 旧自动化模块审阅

审阅对象：`mod/samson-3r-automation` v0.4.13（约 33 万字节 JS，31 个脚本文件）。

## 结论

旧模块不是纯 3R 通用自动化，而是以 **PF1 / Pathfinder 内容 + 特定角色私设** 为主体的个人化规则包，不能原样并入 `Easy 3R`。其中可复用的只有少量基础设施思路，规则内容必须按 3R 重写。

## 内容盘点

| 部分 | 旧模块做法 | 3R 处理 |
| --- | --- | --- |
| 内容目录 `catalog.js` | 以 PF 书缩写（pf/pfu/arg/apg/um/uca/hhc/boc/iswg/tob/cs/teog/bof/lotfw/uw/bm/hots）组织条目，包含 PF 人类、变体职业与大量私设物品 | 丢弃，改由 `zzzzz_3r_chn` 的 `packs` 提供 3R 内容 |
| 角色专用逻辑 `main.js` | 知识虔诚、神恩/持久神恩（7 次驱散）、石拳/石拳药水、猛击破物、修道牧师、引导能量 Turn Undead、自发法术、固定角色面板 | 丢弃，不进入通用模块 |
| 规则桥接 `rules-bridge.js` | 691 行，含誓言/契约/隐修/noble-scion/samsaran/vigilante 等私人角色规则，以及 PF 先知女巫等职业逻辑 | 丢弃，仅保留“加值类型/叠层/计时/条件收益”的设计经验 |
| 战斗选项 `check-options.js`、`sneak-attack.js` 等 | PF 规则细节与特定专长链路 | 不作为 3R 依据；3R 对应规则另行实现 |
| 效果与计时 `fragile.js`、`stacking.js`、`effect-state.js` | 通过带 `changes` 的 buff、持续时间字段及 `expiresAt` 与时间轴协作 | 保留思路，统一使用 `easy-three-r` flag 和 `time.mjs` 计时 |
| 角色卡 UI `character-panel.js`、`card-spells.js`、`card-selections.js` | 深度依赖旧角色卡/法术卡结构与旧内容 key | 骨架阶段不搬；后续按 HUD 现有入口重做 |

## 可直接复用的观察

1. **Buff 数据形态**：D35E 的 `buff` 物品通过 `system.changes` 修改属性，`system.timeline` 负责原生持续时间；自动化额外写 `flags[MODULE_ID].timer/expiresAt` 与时间轴到期队列协作。
2. **全防御规则属于 3R 通用动作**：翻滚技能 `tmb` 5 级时 AC 闪避加值从 +4 提升到 +6。已在新模块 `automation/common-actions.js` 实现，并保留 HUD 在无法自动施加时的声明回退。
3. **时间轴到期队列**：`timeline-main.js` 的 `queueExpiry` 会处理带 `timer` flag 的物品与效果；自动化计时统一使用相同 flag 即可被时间轴收走。

## 旧模块中可参考但不直接照搬的机制

- 加值类型与不叠加规则（`bonus-types.js`、`stacking.js`）需要在 3R 规则下重建。3R 同时存在无名、闪避、偏斜、天然、盔甲、盾牌、洞察、幸运、士气、环境、体型、抗力等类型，且同名不叠加、条件来源决定是否生效。
- 条件收益（潜行/疾跑/擒抱/防御式战斗等）应做成“声明 + 可选自动施加”的规则处理器，未匹配到内容时退回 HUD 提醒，而不是静默失败。
- 旧模块把角色专用逻辑写在通用入口里，这是本次审阅最应避免的结构；新骨架按 `content / rules / effects / ui` 分层。

## 保留的旧模块数据兼容性

- 不读取 `samson-3r-automation` flag。
- 不注册旧设置项。
- 不安装旧 compendium、不强写世界 actor。
- 旧 `three-r-combat-hud` 与 `d35e-world-timeline` 的界面 id 仅作为 CSS/App 标识保留（见 README）。
