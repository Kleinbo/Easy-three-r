import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import { registerHooks } from "node:module";
import * as F from "../scripts/automation/weapon-finesse.js";
import * as P from "../scripts/automation/point-blank-shot.js";
import * as H from "../scripts/automation/presets.js";
import * as E from "../scripts/automation/effects.js";
import * as B from "../scripts/automation/bonus-types.js";
import * as C from "../scripts/automation/checks.js";
import * as I from "../scripts/automation/content-index.js";
import * as T from "../scripts/time.mjs";
import * as S from "../scripts/automation/sources.js";
import * as K from "../scripts/automation/conditions.js";
import { applyCommonAction } from "../scripts/automation/common-actions.js";
import { satisfiesRequirement as meets } from "../scripts/automation/predicates.js";
const key = "easy-three-r";
let actor, feat, item, data, weapon, source, target, settings;
globalThis.foundry = { utils: { deepClone: structuredClone, mergeObject: Object.assign } };
globalThis.CONST = { GRID_TYPES: { SQUARE: 1 } };
globalThis.NativeRoll = class {
  rollAttack(opts) {
    return opts;
  }
  rollDamage(opts) {
    return opts;
  }
};
registerHooks({
  resolve(s, c, n) {
    if (s.includes("/systems/D35E/"))
      return { shortCircuit: true, url: "data:text/javascript,export const ItemRolls=globalThis.NativeRoll" };
    return n(s, c);
  },
});
for (let i = 0; i < 2; i++) {
  await F.installWeaponFinesseRules();
  await P.installPointBlankShot();
}
beforeEach(() => {
  settings = {};
  globalThis.game = {
    time: { worldTime: 1 },
    user: { isGM: true, targets: new Set() },
    settings: { get: () => settings, set: (_, k, v) => (settings = v) },
    i18n: { localize: (s) => s },
    system: { id: "D35E" },
  };
  actor = {
    uuid: "a",
    items: [],
    system: { attributes: { bab: { total: 1 } } },
    getRollData: () => ({ abilities: { dex: { mod: 3 }, str: { mod: 1 } } }),
    createEmbeddedDocuments: async (_, d) => d,
  };
  feat = { type: "feat", name: "武器娴熟", originalName: "Weapon Finesse", system: {}, getFlag: () => false };
  weapon = { type: "weapon", id: "w", system: { weaponSubtype: "light" } };
  actor.items.push(weapon, feat);
  actor.items.get = (id) => id && actor.items.find((i) => i.id === id);
  item = {
    actor,
    type: "attack",
    uuid: "Item.a",
    system: { originalWeaponId: "w", actionType: "mwak", ability: { attack: "str" } },
    getRollData: () => ({}),
  };
  data = { ...actor.getRollData(), item: structuredClone(item.system) };
  source = { id: "s", actor, x: 0, y: 0, w: 100, h: 100 };
  target = { ...source, id: "t", actor: { uuid: "b" }, x: 600 };
  globalThis.canvas = {
    scene: { grid: { distance: 5, type: 1, units: "ft" } },
    grid: { size: 100 },
    tokens: { placeables: [source, target] },
  };
});
const shield = { type: "equipment", system: { equipped: true, equipmentSubtype: "盾", armor: { acp: 2 } } };
for (const [mode, ok] of Object.entries({
  普通: true,
  标签: true,
  未选: false,
  低基础攻击: false,
  未满足: false,
  通过: true,
  检查异常: true,
  缺属性: false,
  其他专长: false,
  敏捷不足: false,
  非法敏捷: false,
  非法力量: false,
  非近战: false,
  非法属性: false,
  无武器: false,
  天生: true,
})) {
  test("娴熟分支·" + mode, () => {
    switch (mode) {
      case "标签":
        delete feat.name;
        delete feat.originalName;
        feat.system.customTag = "weaponFinesse";
        break;
      case "未选":
        feat.getFlag = () => true;
        break;
      case "低基础攻击":
        actor.system = {};
        break;
      case "未满足":
        feat.hasUnmetRequirements = () => ["BAB"];
        break;
      case "通过":
        feat.hasUnmetRequirements = () => [];
        break;
      case "检查异常":
        feat.hasUnmetRequirements = () => {
          throw Error("D35E");
        };
        break;
      case "缺属性":
        delete data.abilities;
        break;
      case "其他专长":
        feat.name = feat.originalName = "other";
        break;
      case "敏捷不足":
        data.abilities.dex.mod = 1;
        break;
      case "非法敏捷":
        data.abilities.dex.mod = "?";
        break;
      case "非法力量":
        data.abilities.str.mod = NaN;
        break;
      case "非法属性":
        data.item.ability.attack = "cha";
        break;
      case "非近战":
        data.item.actionType = "rwak";
        break;
      case "无武器":
        item.system.originalWeaponId = "x";
        break;
      case "天生":
        item.system.originalWeaponId = "x";
        data.item.attackType = "natural";
        break;
    }
    const opts = { extraParts: [{ part: "0" }] };
    actor.items.push(shield);
    a.equal(F.applyWeaponFinesse(item, data, opts), ok);
    a.equal(opts.extraParts.length, ok ? 2 : 1);
    if (ok) a.equal(opts.extraParts[1].value, -2);
  });
}
test("娴熟·盾牌排除、武器类别、原生参数隔离", () => {
  a.equal(F.shieldCheckPenalty(null), 0);
  a.equal(F.applyWeaponFinesse(null), false);
  actor.items.push(
    shield,
    { type: "equipment", system: { equipped: true } },
    { type: "equipment", system: { equipped: true, melded: true } },
    { type: "equipment", system: { equipped: true, equipmentType: "shield" } },
  );
  a.equal(F.shieldCheckPenalty(actor), -2);
  for (const w of [
    { name: "whip" },
    { system: { properties: { fin: true } } },
    { system: { baseWeaponType: "细剑" } },
  ])
    a.ok(F.isFinesseableWeapon(w));
  a.ok(F.isFinesseableWeapon(null, { baseWeaponType: "spiked chain" }));
  const r = new NativeRoll();
  a.deepEqual(r.rollAttack(), {});
  r.item = item;
  for (const opts of [{ data }, {}]) {
    const p = r.rollAttack(opts);
    a.equal(p.data.item.ability.attack, "dex");
    a.equal(p.extraParts[0].value, -2);
  }
  a.equal(data.item.ability.attack, "str");
  a.equal(item.system.ability.attack, "str");
});
for (const mode of [
  "边界",
  "清空后",
  "无标识",
  "多目标",
  "无目标",
  "自己",
  "超距",
  "记忆过期",
  "自定义",
  "未选",
  "无来源",
  "投掷",
  "米制",
  "不同高程",
  "其他网格",
  "未知单位",
  "缺目标集合",
])
  test("近射分支·" + mode, (t) => {
    feat.name = "Point Blank Shot";
    item.system.actionType = "rwak";
    game.user.targets.add(target);
    switch (mode) {
      case "无标识":
        delete item.uuid;
        break;
      case "多目标":
        game.user.targets.add(source);
        break;
      case "无目标":
        game.user.targets.clear();
        break;
      case "自己":
        game.user.targets = new Set([source]);
        break;
      case "超距":
        target.x = 650;
        break;
      case "自定义":
        delete feat.name;
        delete feat.originalName;
        feat.system.customTag = "pointBlankShot";
        break;
      case "未选":
        feat.getFlag = () => true;
        break;
      case "无来源":
        canvas.tokens.placeables = [];
        break;
      case "投掷":
        delete item.type;
        item.system = { properties: { thr: true } };
        break;
      case "米制":
        canvas.scene.grid.units = "米";
        canvas.scene.grid.distance = 1.524;
        break;
      case "不同高程":
        target.document = { elevation: 10 };
        break;
      case "未知单位":
        canvas.scene.grid.units = "";
        break;
      case "其他网格":
        canvas.scene.grid.type = 2;
        canvas.grid.measurePath = () => ({ distance: 20 });
        break;
      case "缺目标集合":
        delete game.user.targets;
        break;
    }
    const r = new NativeRoll();
    r.item = item;
    const ok = ["边界", "清空后", "记忆过期", "自定义", "投掷", "米制", "其他网格", "无标识"].includes(mode);
    const attack = r.rollAttack();
    a.equal(attack.extraParts.length, ok ? 1 : 0);
    if (ok) a.equal(P.applyPointBlankShot(item, attack), false);
    if (["清空后", "记忆过期", "无标识"].includes(mode)) game.user.targets.clear();
    if (mode === "记忆过期") t.mock.method(Date, "now", () => 1e15);
    a.equal(
      r.rollDamage({ extraParts: ["base"] }).extraParts.length,
      ok && !["记忆过期", "无标识"].includes(mode) ? 2 : 1,
    );
  });
test("近射·非攻击与缺角色", () => {
  a.equal(P.isRangedAttack(null), false);
  a.equal(P.isRangedAttack({ type: "buff" }), false);
  a.equal(P.applyPointBlankShotDamage(null), false);
  a.deepEqual(new NativeRoll().rollDamage(), {});
});
const row = [1, "ac", "ac", "dodge"],
  good = { name: "<test>", changes: [row] };
for (const [i, p] of [
  undefined,
  {},
  { name: "x" },
  { ...good, seconds: 0 },
  { ...good, seconds: "bad" },
  { ...good, changes: [[]] },
  { ...good, changes: [[2, null, "ac"]] },
  { ...good, changes: [[2, "a", null, "unknown"]] },
].entries())
  test("预设·拒绝非法定义 " + i, () => a.throws(() => H.normalizePreset("id", p)));
test("预设·永久、轮数、读写隔离、权限、标记清除", async () => {
  a.throws(() => H.normalizePresetId());
  a.equal(H.getPreset(), null);
  await H.savePreset("p", good);
  const permanent = await H.applyPreset(actor, "p");
  a.equal(permanent.system.timeline.enabled, false);
  a.match(permanent.system.description.value, /&lt;test&gt;/);
  const preset = await H.savePreset("q", {
    ...good,
    description: '&"',
    img: "x",
    rounds: 1,
    changes: [[null, "ac", null]],
  });
  a.equal(preset.seconds, 6);
  a.deepEqual(preset.changes[0], ["0", "ac", "", "untyped"]);
  const temp = await H.applyPreset(actor, "q", { seconds: "20" });
  a.equal(E.effectDeadline(temp), 21);
  await a.rejects(H.applyPreset(actor, "q", { seconds: -1 }));
  await a.rejects(H.applyPreset(null, "q"));
  await a.rejects(H.applyPreset(actor, "none"));
  a.equal(await H.deletePreset("x"), false);
  a.ok(await H.deletePreset("q"));
  game.user.isGM = false;
  await a.rejects(H.savePreset("p", good));
  await a.rejects(H.deletePreset("p"));
  settings = [];
  a.deepEqual(H.listPresets(), []);
  game.settings.get = () => {
    throw Error();
  };
  a.deepEqual(H.listPresets(), []);
});
test("效果·移除与截止时间边界", async () => {
  a.throws(() => E.timedBuffData());
  a.throws(() => E.timedBuffData({ key: "k", name: "n", seconds: -1 }));
  await a.rejects(E.replaceTimedBuff(null, {}));
  const buff = await E.replaceTimedBuff(actor, { key: "k", name: "<n>", seconds: 1 });
  buff.id = "b";
  actor.items.push(buff);
  a.ok(!E.effectIsActive(buff, 2));
  a.ok(E.effectIsActive(buff, 1));
  a.equal(E.effectDeadline({}), null);
  let ids;
  actor.deleteEmbeddedDocuments = (_, arr) => (ids = arr);
  a.equal(await E.removeTimedEffects(actor, "k"), 1);
  a.deepEqual(ids, ["b"]);
  a.equal(await E.removeTimedEffects(null, "k"), 0);
  a.equal(await applyCommonAction(actor, "other"), false);
  await a.rejects(applyCommonAction(null, "charge"));
  a.ok(K.isSystemHandledCondition("blind"));
  await a.rejects(K.setCondition(null, "bad"));
  await a.rejects(K.setCondition(null, "blind"));
});
test("加值·同源极值、公式、空行和特殊类型", () => {
  a.deepEqual(B.stackBonusRows(), []);
  a.equal(B.bonusTypeLabel("unknown"), "unknown");
  a.ok(B.bonusTypeLabel("DODGE"));
  const run = (type, x, y) =>
    B.stackChanges(
      [
        [x, "a", "a", type],
        [y, "a", "a", type],
      ],
      { sourceKey: "k" },
    );
  a.equal(run("penalty", -1, -3)[0][0], "-3");
  a.equal(run("dodge", 2, 3)[0][0], "3");
  a.equal(run("dodge", "@x", 3).length, 1);
  a.equal(run("morale", 3, "@x").length, 2);
  a.equal(B.stackChanges([null, [], [null, "a", "speedMult"], [1, "a", "b", "base"], row, row]).length, 4);
});
for (const [i, r, ok] of [
  [0, [true, null], true],
  [1, { all: [false] }, false],
  [2, { any: [false, false] }, false],
  [3, { not: true }, false],
  [4, { condition: "dead" }, false],
  [5, { skill: "x" }, true],
  [6, { skill: "x", min: 1 }, false],
  [7, { effect: "x" }, true],
  [8, { effect: "missing" }, false],
  [9, { itemKey: "x" }, true],
  [10, { itemKey: "bad" }, false],
  [11, { predicate: () => false }, false],
  [12, { any: [true], all: [true], not: false }, true],
])
  test("规则条件·组合 " + i, () => {
    actor.items.push({ type: "buff", flags: { [key]: { key: "x" } }, system: { active: true } });
    a.equal(meets(actor, r), ok);
  });
for (const mode of ["直接", "默认", "关闭", "取消"])
  test("专注·表单 " + mode, async () => {
    globalThis.Dialog = class {
      constructor(o) {
        this.o = o;
      }
      render() {
        const { buttons, close } = this.o;
        if (mode === "取消") buttons.cancel.callback();
        else if (mode !== "关闭") {
          const el = {
            nodeType: 1,
            querySelector: (s) => ({ value: s.includes("dc") ? (mode === "直接" ? "21" : "") : " ".trim() }),
          };
          buttons.roll.callback(mode === "直接" ? el : [el]);
        }
        close();
      }
    };
    const v = await C.promptConcentration();
    if (["关闭", "取消"].includes(mode)) a.equal(v, null);
    else {
      a.equal(v.scenario, "defensive");
      a.equal(v.dc, mode === "直接" ? 21 : null);
    }
  });
test("专注·非法输入、权限与放弃", async () => {
  a.throws(() => C.concentrationDc("x"));
  a.throws(() => C.concentrationCheckSpec({ dc: -1 }));
  a.throws(() => C.concentrationCheckSpec());
  a.throws(() => C.concentrationCheckSpec({ dc: 0 }));
  a.equal(C.concentrationDc("defensive"), 15);
  await a.rejects(C.rollConcentration());
  actor.rollSkill = () => null;
  await a.rejects(C.rollConcentration(actor));
  actor.testUserPermission = () => true;
  a.equal((await C.rollConcentration(actor, { event: {}, dc: 1 })).success, null);
});
test("图鉴·并发索引、别名、空搜索与缺失文档类型", async () => {
  a.ok(S.isD35E());
  a.equal(S.moduleFlag({ getFlag: () => 1 }, "x"), 1);
  a.equal(S.moduleFlag({ flags: { [key]: { x: 2 } } }, "x"), 2);
  I.clearContentIndex();
  let calls = 0;
  game.packs = new Map([
    [
      S.packCollection("spells"),
      {
        getDocuments: async () => {
          calls++;
          return [
            { id: "1", name: "火球术", uuid: "s", documentName: "Item" },
            { id: "2", name: "Ice" },
          ];
        },
      },
    ],
  ]);
  const [v, w] = await Promise.all([I.findContent("火"), I.findContent("火球术")]);
  a.equal(v, w);
  a.equal(calls, 1);
  a.equal(await I.findContent(), null);
  a.equal(await I.findContent("none"), null);
  a.equal((await I.searchContent("IceStorm", { limit: 0 })).length, 1);
  a.deepEqual(await I.searchContent(null), []);
  a.equal((await I.searchContent("冰", { pack: "spells" })).length, 0);
});
test("计时·日历错误回退、默认值和零剩余", () => {
  a.equal(T.durationLabel(NaN), "—");
  a.equal(T.nativeBuffSeconds({ system: { active: true, timeline: { enabled: true, total: 0 } } }), null);
  a.equal(T.nativeEffectTimer({ duration: { seconds: 2 } }), null);
  a.match(
    T.clockLabel(2, {
      timeToComponents() {
        throw Error();
      },
    }),
    /2/,
  );
  a.match(T.clockLabel(2, { timeToComponents: () => ({ month: 1 }) }), /2月 1日 00:00/);
});
import * as N from "../scripts/automation/sneak-attack.js";
function melee() {
  const attack = {
    type: "attack",
    name: "claw",
    actor,
    hasAttack: true,
    hasDamage: true,
    system: { actionType: "mwak", attackType: "natural" },
  };
  actor.items = [attack];
  actor.system.attributes.sneakAttackDiceTotal = 2;
  actor.system.attributes.conditions = {};
  target.x = 100;
  target.actor = { uuid: "b", items: [], system: { attributes: { conditions: { flatFooted: true } } } };
  source.document = { disposition: 1 };
  target.document = { disposition: -1 };
  source.checkCollision = target.checkCollision = () => false;
  game.user.targets.add(target);
  canvas.scene.id = "world";
  return attack;
}
for (const [mode, expected] of Object.entries({
  普通: 1,
  远程: 1,
  超距: 0,
  高度: 2,
  灵体: 2,
  不死: 0,
  元素: 0,
  软泥: 0,
  无骰: 0,
  旧职业: 2,
  标签: 2,
  免疫: 0,
  看不见: 0,
  盲视: 1,
  真知: 1,
  侦测: 1,
  侦测未开: 2,
  盲目: 0,
  隐形: 1,
  隐形待定: 2,
  擒抱: 1,
  双方擒抱: 0,
  敏捷丧失: 1,
  直觉闪避: 0,
  失能: 0,
  阻挡: 2,
  遮蔽: 0,
  盲视模式: 1,
  墙: 0,
  无视野: 2,
  无楼层: 2,
  无检测: 2,
  失败视野: 0,
  可见: 1,
  关掉: 0,
  先攻: 1,
  已行动: 0,
  非致命: 0,
  天生非致命: 1,
  缺触及: 2,
  近战太远: 0,
  长兵器过近: 0,
  错误攻击: 0,
  无来源: 2,
  GM夹击: 1,
  GM无骰: 0,
  GM裁定: 1,
  GM空骰: 0,
  玩家裁定: 0,
  麻痹: 1,
  盲目标: 1,
  技能: 1,
  无目标: 2,
})) {
  test("偷袭判定·" + mode, () => {
    const attack = melee(),
      A = actor.system.attributes,
      D = target.actor.system.attributes,
      c = D.conditions,
      ctx = { flanking: false };
    const detector = (visible, id = "basicSight") => {
      source.document.detectionModes = { other: { enabled: false }, [id]: { enabled: true } };
      source.vision = { active: true };
      canvas.scene.levels = { get: () => ({}) };
      target.document.getVisibilityTestPoints = () => [{}];
      globalThis.CONFIG = { Canvas: { detectionModes: { [id]: { testVisibility: () => visible } } } };
    };
    switch (mode) {
      case "远程":
        attack.system.actionType = "rwak";
        break;
      case "超距":
        attack.system.actionType = "rwak";
        target.x = 700;
        break;
      case "高度":
        target.document.elevation = 20;
        break;
      case "灵体":
        target.actor.system.traits = { incorporeal: true };
        break;
      case "不死":
        D.creatureType = "undead";
        break;
      case "软泥":
        D.creatureType = "ooze";
        break;
      case "元素":
        target.actor.items.push({ type: "race", system: { subTypes: ["elemental"] } });
        break;
      case "无骰":
        A.sneakAttackDiceTotal = 0;
        break;
      case "旧职业":
        A.sneakAttackDiceTotal = 0;
        actor.items.push({ type: "class", name: "Rogue", system: { levels: 3 } });
        break;
      case "标签":
        A.sneakAttackDiceTotal = 0;
        actor.items.push({ type: "feat", flags: { [key]: { key: "sneak-attack" } } });
        break;
      case "免疫":
        target.actor.system.combinedResistances = [{ uid: "damage-precision", immunity: true }];
        break;
      case "看不见":
        c.invisible = true;
        break;
      case "盲视":
        A.conditions.blind = true;
        A.senses = { blindsight: 10 };
        break;
      case "真知":
        c.invisible = true;
        A.senses = { truesight: 10 };
        break;
      case "侦测":
        c.invisible = true;
        detector(true, "seeInvisibility");
        break;
      case "侦测未开":
        c.invisible = true;
        source.document.detectionModes = [{ id: "seeInvisibility", enabled: true }];
        break;
      case "盲目":
        A.conditions.blind = true;
        break;
      case "隐形":
      case "隐形待定":
        c.flatFooted = false;
        A.conditions.invisible = true;
        if (mode === "隐形待定") target.document.detectionModes = { seeInvisibility: { enabled: true } };
        break;
      case "擒抱":
      case "双方擒抱":
        c.flatFooted = false;
        c.grappled = true;
        A.conditions.grappled = mode === "双方擒抱";
        break;
      case "敏捷丧失":
        c.flatFooted = false;
        target.actor.getFlag = (_, k) => k === "loseDexToAC";
        break;
      case "直觉闪避":
        target.actor.items.push({ name: "直觉闪避" });
        break;
      case "失能":
        A.conditions.stunned = true;
        break;
      case "阻挡":
        source.checkCollision = (_, o) => o.type === "move";
        break;
      case "墙":
        source.checkCollision = (_, o) => o.type === "sight";
        break;
      case "遮蔽":
        D.concealment = { total: 1 };
        break;
      case "盲视模式":
        D.concealment = { total: 1 };
        source.document.detectionModes = { blindSight: { enabled: true, range: 10 } };
        break;
      case "无视野":
        canvas.scene.tokenVision = true;
        break;
      case "无楼层":
        canvas.scene.tokenVision = true;
        source.vision = { active: true };
        break;
      case "无检测":
      case "失败视野":
      case "可见":
        canvas.scene.tokenVision = true;
        detector(mode === "可见");
        if (mode === "无检测") CONFIG.Canvas = {};
        break;
      case "关掉":
        ctx.mode = "off";
        break;
      case "先攻":
      case "已行动":
        c.flatFooted = false;
        game.combat = {
          started: true,
          scene: canvas.scene,
          turn: 0,
          round: 1,
          turns: [{}, { tokenId: "t", id: "b" }],
          getFlag: () => ({ roster: ["b"], acted: mode === "先攻" ? [] : ["b"] }),
        };
        break;
      case "非致命":
      case "天生非致命":
        ctx.nonLethal = true;
        attack.system.nonLethalNoPenalty = mode === "天生非致命";
        break;
      case "缺触及":
        actor.system.traits = { reach: "?" };
        break;
      case "近战太远":
        target.x = 300;
        break;
      case "长兵器过近":
        attack.system.originalWeaponProperties = { rch: true };
        break;
      case "错误攻击":
        attack.hasAttack = false;
        break;
      case "无来源":
        ctx.sourceId = "other";
        break;
      case "GM夹击":
      case "GM无骰":
      case "GM裁定":
      case "GM空骰":
      case "玩家裁定":
        ctx.mode = ["GM夹击", "GM无骰"].includes(mode) ? "gm-flank" : "gm-eligible";
        game.user.isGM = mode !== "玩家裁定";
        if (mode.endsWith("骰")) A.sneakAttackDiceTotal = 0;
        c.flatFooted = false;
        break;
      case "麻痹":
        c.paralyzed = true;
        break;
      case "盲目标":
        c.blind = true;
        break;
      case "技能":
        c.flatFooted = false;
        target.actor.items = [{ type: "feat", system: { changeFlags: { loseDexToAC: true } } }];
        break;
      case "无目标":
        game.user.targets.clear();
        break;
    }
    const result = N.evaluateSneak(attack, ctx);
    a.ok(!result.error);
    a.equal(result.eligible ? 1 : result.pending ? 2 : 0, expected, result.reason);
  });
}
for (const [mode, expected] of Object.entries({
  同格: false,
  零触及: false,
  昏迷: false,
  高低: null,
  未知: null,
  目盲: false,
  超距: false,
  墙: false,
  移动墙: false,
  失效: false,
  正常: true,
  全部: true,
  未知单位: null,
}))
  test("威胁·" + mode, () => {
    const attack = melee();
    switch (mode) {
      case "同格":
        target.x = 0;
        break;
      case "零触及":
        actor.system.traits = { reach: 0 };
        break;
      case "未知":
        actor.system.traits = { reach: "?" };
        break;
      case "昏迷":
        actor.statuses = new Set(["dazed"]);
        break;
      case "高低":
        source.document.elevation = 1;
        break;
      case "未知单位":
        canvas.scene.grid.units = "x";
        break;
      case "目盲":
        actor.system.attributes.conditions.blind = true;
        break;
      case "超距":
        target.x = 200;
        break;
      case "墙":
        source.checkCollision = () => true;
        break;
      case "移动墙":
        source.checkCollision = (_, o) => o.type === "move";
        break;
      case "失效":
        attack.system.melded = true;
        break;
    }
    a.equal(N.threatens(source, target, mode === "全部" ? null : attack).value, expected);
  });
for (const [mode, expected] of Object.entries({
  盾: false,
  装备: true,
  收起: false,
  NPC: true,
  损坏: false,
  易碎: false,
  远程: false,
  融合: false,
  徒手: false,
  精通: true,
  关联: true,
  无类型: false,
}))
  test("武装·" + mode, () => {
    weapon.actor = actor;
    weapon.system.equipped = true;
    let w = weapon;
    switch (mode) {
      case "盾":
        w = shield;
        break;
      case "收起":
        weapon.system.equipped = false;
        break;
      case "NPC":
        actor.type = "npc";
        weapon.system.equipped = false;
        break;
      case "损坏":
        weapon.system.hp = { max: 5, value: 0 };
        break;
      case "易碎":
        weapon.getFlag = () => ({ state: "destroyed" });
        break;
      case "远程":
        weapon.system.weaponSubtype = "ranged";
        break;
      case "融合":
        weapon.system.melded = true;
        break;
      case "精通":
      case "徒手":
        w = item;
        delete item.system.originalWeaponId;
        item.system.attackType = "weapon";
        item.name = "徒手";
        if (mode === "精通") feat.name = "精通徒手击打";
        break;
      case "关联":
        w = item;
        break;
      case "无类型":
        w = { type: "attack", system: {} };
        break;
    }
    a.equal(Boolean(N.armed(w)), expected);
  });
for (const [mode, expected] of Object.entries({
  远程: false,
  软泥: false,
  无方格: null,
  无职业: null,
  等级低: false,
  等级足: true,
  中立: false,
  中立同侧: true,
  同为敌对: true,
  同为友善: true,
  默认中立: true,
  敌人: false,
  不可见: false,
  隐藏: false,
  无威胁: false,
  未知触及: null,
  站位错误: false,
  上下: true,
  近战: true,
}))
  test("夹击·" + mode, () => {
    const attack = melee(),
      ally = {
        ...source,
        id: "ally",
        document: { disposition: 1, name: "友" },
        actor: { items: [attack] },
        x: 200,
        isVisible: true,
      };
    canvas.tokens.placeables.push({ id: "none" }, ally);
    switch (mode) {
      case "远程":
        attack.system.actionType = "rwak";
        break;
      case "软泥":
        target.actor.system.attributes.creatureType = "ooze";
        break;
      case "无方格":
        canvas.scene.grid.type = 0;
        break;
      case "无职业":
      case "等级低":
      case "等级足":
        target.actor.items = [{ name: "精通直觉闪避" }];
        if (mode !== "无职业")
          target.actor.items.push({ type: "class", name: "Barbarian", system: { levels: 4 } });
        actor.items.push({ type: "class", name: "Rogue", system: { levels: mode === "等级足" ? 8 : 7 } });
        break;
      case "中立同侧":
        source.document.disposition = ally.document.disposition = 0;
        break;
      case "同为敌对":
        source.document.disposition = -1;
        ally.document.disposition = -2;
        break;
      case "同为友善":
        ally.document.disposition = 2;
        break;
      case "默认中立":
        delete source.document.disposition;
        delete ally.document.disposition;
        break;
      case "中立":
        source.document.disposition = 0;
        break;
      case "敌人":
        ally.document.disposition = -1;
        break;
      case "不可见":
        game.user.isGM = false;
        ally.isVisible = false;
        break;
      case "隐藏":
        game.user.isGM = false;
        ally.document.hidden = true;
        break;
      case "无威胁":
        ally.actor.items = [];
        break;
      case "未知触及":
        ally.actor.system = { traits: { reach: "?" } };
        ally.actor.items = [{ ...attack, actor: ally.actor }];
        break;
      case "站位错误":
        ally.x = 0;
        break;
      case "上下":
        source.y = -100;
        ally.y = 100;
        source.x = ally.x = 100;
        break;
    }
    a.equal(N.flank(source, target, attack).value, expected);
  });
test("偷袭·重击确认、失手与多次攻击", () => {
  const chat = { item: melee(), rollData: {}, attack: {} };
  const o = { critical: true };
  a.equal(N.prepareSneakAttack(chat, o), o);
  N.finishSneakAttack(chat, o);
  a.equal(chat.attack.threeRSneak, undefined);
  N.prepareSneakAttack(chat, { extraParts: [{ part: "x" }, { threeRFlanking: true }] });
  for (const d of [{ multiattack: 1 }, {}]) {
    chat.attack.isFumble = !d.multiattack;
    N.sneakDamage(chat, d);
    a.equal(d.extraParts, undefined);
  }
  a.deepEqual(N.movementThreats({}, {}), []);
  actor.token = { id: "s" };
  a.equal(N.actorToken(actor), source);
});
test("娴熟与近射·原生接口异常回退", (t) => {
  const log = t.mock.method(console, "error", () => {});
  const r = new NativeRoll();
  r.item = {
    get actor() {
      throw Error("invalid");
    },
  };
  a.deepEqual(r.rollAttack(), {});
  a.deepEqual(r.rollDamage(), {});
  a.equal(log.mock.callCount(), 3);
});
test("专注·无界面与非数值表单", async () => {
  delete globalThis.Dialog;
  a.throws(C.promptConcentration);
  globalThis.Dialog = class {
    constructor(o) {
      this.o = o;
    }
    render() {
      this.o.buttons.roll.callback({ querySelector: () => ({ value: "bad" }) });
    }
  };
  a.equal((await C.promptConcentration()).damage, 0);
  a.equal(B.normalizeBonusType("enhance"), "enh");
});

test("偷袭·地图接口异常保留人工裁定", (t) => {
  const log = t.mock.method(console, "error", () => {}),
    attack = melee();
  source.checkCollision = () => {
    throw Error("scene unloaded");
  };
  const out = N.evaluateSneak(attack);
  a.ok(out.flankingError && out.pending && out.error);
  a.equal(out.eligible, false);
  const chat = { item: attack, rollData: {} };
  canvas.tokens.get = () => {
    throw Error("canvas unavailable");
  };
  N.prepareSneakAttack(chat, {});
  a.equal(chat.rollData.flanking, 0);
  a.ok(chat._threeRSneak.error);
  a.equal(log.mock.callCount(), 3);
});
test("近射·记忆失效、正常命中与清除", () => {
  feat.name = "Point Blank Shot";
  item.system.actionType = "rwak";
  game.user.targets.add(target);
  const r = new NativeRoll();
  r.item = item;
  a.ok(P.applyPointBlankShot(item));
  game.user.targets.clear();
  canvas.tokens.get = () => target;
  a.equal(r.rollDamage().extraParts[0], "@critMult");
  delete canvas.tokens.get;
  canvas.tokens.placeables = [source];
  a.ok(!P.applyPointBlankShotDamage(item));
  a.ok(!P.applyPointBlankShot(item));
  a.ok(!P.applyPointBlankShotDamage(item));
});

test("效果·同标记仅替换匹配来源", async () => {
  const b = E.timedBuffData({ name: "b", key: "same" });
  actor.items = [
    { ...b, id: 1 },
    { ...b, id: 2 },
  ];
  let ids;
  actor.deleteEmbeddedDocuments = (_, v) => (ids = v);
  await E.replaceTimedBuff(actor, b, { matches: [(old) => old.id === 1] });
  a.deepEqual(ids, [1]);
});
test("专注·自定义场景名称转义", async () => {
  const sc = C.CONCENTRATION_SCENARIOS[0],
    name = sc.name;
  let html;
  globalThis.Dialog = class {
    constructor(o) {
      this.o = o;
    }
    render() {
      html = this.o.content;
      this.o.close();
    }
  };
  try {
    sc.name = "<测试>";
    await C.promptConcentration();
    a.match(html, /&lt;测试&gt;/);
  } finally {
    sc.name = name;
  }
});
test("偷袭·目标缺位、检测模式、职业与职业标签", () => {
  const attack = melee();
  game.user.targets = new Set([source]);
  a.ok(N.evaluateSneak(attack).pending);
  game.user.targets = new Set([target]);
  source.document.detectionModes = [
    { id: "blindSight", enabled: false },
    { id: "blindSight", enabled: true, range: 0 },
  ];
  actor.system.attributes.conditions.blind = true;
  target.actor.system.attributes.conditions.flatFooted = false;
  a.equal(N.threatens(source, target, attack).value, false);
  actor.system.attributes.conditions.blind = false;
  actor.items.push({ type: "class", name: "rogue" });
  target.actor.items = [
    { type: "feat", system: { customTag: "improvedUncannyDodge" } },
    { type: "class", system: { customTag: "rogue", levels: 1 } },
  ];
  a.equal(N.flank(source, target, attack).value, false);
  actor.system.attributes.conditions.invisible = true;
  target.checkCollision = () => true;
  a.ok(N.evaluateSneak(attack, { flanking: false }).eligible);
  delete canvas.scene.grid.units;
  a.equal(N.feetUnit(), null);
  canvas.scene.grid.units = "ft";
  delete canvas.scene.grid.distance;
  target.x = 125;
  a.equal(N.distance(source, target), 6.25);
  canvas.tokens.placeables.push({ ...source, id: "dup" });
  a.equal(N.actorToken(actor), null);
});
test("偷袭·盲视侦测与主动夹击", () => {
  const attack = melee();
  target.actor.system.attributes.conditions = {};
  actor.system.attributes.conditions.invisible = true;
  target.document.detectionModes = { blindSight: { enabled: true, range: 20 } };
  a.ok(!N.evaluateSneak(attack, { flanking: false }).eligible);
  a.ok(N.evaluateSneak(attack, { flanking: true }).eligible);
  actor.system.attributes.sneakAttackDiceTotal = 0;
  actor.items = [{ type: "class", system: { customTag: "rogue", levels: 1 } }];
  a.ok(N.evaluateSneak(attack, { flanking: true }).pending);
});
test("共享转义·空值与特殊字符", async () => {
  const { escapeHtml } = await import("../scripts/constants.js");
  a.equal(escapeHtml(null), "");
  a.equal(escapeHtml("<>&'\""), "&lt;&gt;&amp;&#39;&quot;");
});
test("偷袭·控制权、不可见场景与全防御", () => {
  melee();
  source.controlled = true;
  canvas.tokens.placeables.push({ ...source, id: "z", controlled: false });
  a.equal(N.actorToken(actor), source);
  const doc = { object: target, disposition: -1 },
    mov = { origin: { x: 100, y: 0 }, passed: { waypoints: [{ x: 200, y: 0 }] } };
  actor.items.push({ type: "feat", getFlag: () => "common-total-defense" });
  a.deepEqual(N.movementThreats(doc, mov), []);
  delete canvas.tokens.placeables;
  a.equal(N.actorToken(actor), null);
  a.deepEqual(N.movementThreats(doc, mov), []);
});
test("偷袭·同格同伴、缺职业及前提条件", () => {
  const w = melee();
  canvas.tokens.placeables.push({ ...source, id: "ally", x: target.x });
  a.equal(N.flank(source, target, w).value, false);
  target.actor.items = [
    { type: "feat", actor, hasUnmetRequirements: () => [], system: { customTag: "improvedUncannyDodge" } },
    { type: "class" },
    { type: "class", name: "rogue", system: { levels: 3 } },
  ];
  delete actor.items;
  a.match(N.flank(source, target, w).reason, /闪避/);
});
test("偷袭·视野没有检测点", () => {
  const w = melee();
  canvas.scene.tokenVision = true;
  source.document.detectionModes = { basicSight: { enabled: true } };
  source.vision = { active: true };
  canvas.scene.levels = { get: () => ({}) };
  globalThis.CONFIG = { Canvas: { detectionModes: { basicSight: { testVisibility: () => false } } } };
  a.equal(N.evaluateSneak(w, { flanking: false }).eligible, false);
});
test("偷袭·目标集合尚未初始化", () => {
  const w = melee();
  delete game.user.targets;
  a.equal(N.evaluateSneak(w).pending, true);
});
test("伤害骰·缺失、空列表、混合损坏与合法零", () => {
  for (const input of [null, [], [{}], [{ roll: { total: "2" } }, { roll: { total: " " } }]])
    a.equal(C.damageRollTotal(input), null);
  a.equal(C.damageRollTotal([{ roll: { total: "3" } }, { roll: { total: -3 } }]), 0);
});
