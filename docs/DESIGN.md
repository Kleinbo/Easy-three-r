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
  - `common-actions.js`：通用动作（当前：全防御）。
  - `sources.js`：`zzzzz_3r_chn` pack 名到 Foundry collection 的映射。
  - `effects.js`：`timedBuffData` / `replaceTimedBuff` / 统一计时读取。
  - `bonus-types.js`：3R 加值类型、别名归一化与 `stackBonusRows` 叠层工具。
  - `predicates.js`：规则生效条件判定（状态、技能、效果、组合条件）。
  - `content-index.js`：中文合集名称索引（中英混排别名、搜索）。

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
  common-actions.js  动作级处理器（当前：全防御）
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

**阶段 3：通用动作**
- 全防御（已有，已改用 `timedBuffData` + `replaceTimedBuff`）。
- 防御式战斗、冲锋、擒抱、借机攻击提醒、专注检定等待接入；涉及原生攻击窗口的动作必须确认 D35E 是否已自动处理加值，避免重复施加。
- 每个动作在匹配不到内容或无法自动施加时回到 HUD 声明路径。

**阶段 4：条件与状态收益**
- 潜行、夹击、倒地、被擒抱、目盲/耳聋等基础状态的条件加值。
- 所有规则提供“仅提醒/自动施加”分档，避免过度自动化。

## 尚未验证

- Foundry 13/14 与 D35E 3.1+ 的实际加载、模板渲染、样式表现。
- 全防御 buff 在 D35E 中的 `changes` 格式与到期删除行为。
- 时间轴旧数据（`d35e-world-timeline` flag）迁移策略：当前未迁移，只统一新写入数据。
