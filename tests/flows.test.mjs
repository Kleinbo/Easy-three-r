import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import { registerHooks } from "node:module";
import * as M from "../scripts/automation/maneuvers.js";
import { startGrapple } from "../scripts/automation/grapple.js";
import { installCombatClock } from "../scripts/combat-clock.js";
import { installRestSync } from "../scripts/rest.js";
import * as Move from "../scripts/movement.js";
import * as Index from "../scripts/automation/content-index.js";
import { evaluateSneak } from "../scripts/automation/sneak-attack.js";
import { HudStore } from "../scripts/state.js";
import { COMMON_ACTIONS } from "../scripts/common-actions.js";
import { postHudAction } from "../scripts/actions.js";
import {
  prepareAreaSpellCast,
  installAreaTargeting,
  armAreaSpellAutoCast,
  disarmAreaSpellAutoCast,
} from "../scripts/automation/area-targeting.js";

let hit, totals, u, v, t, opts, handlers, choice, clock, notes, held, lastDialog;
globalThis.foundry = {
  utils: {
    duplicate: structuredClone,
    randomID: () => "session",
    deepClone: structuredClone,
    mergeObject: (x, y) => ({ ...x, ...y }),
  },
  applications: {
    api: {
      DialogV2: {
        wait: async (cfg) => {
          lastDialog = cfg;
          return choice;
        },
      },
      HandlebarsApplicationMixin: (x) => x,
      ApplicationV2: class {},
    },
  },
};
const { ThreeRCombatHud } = await import("../scripts/hud.js");
class Roll35e {
  async roll() {
    return { total: totals.shift() };
  }
}
class ItemRolls {
  constructor(item) {
    if (item?.name === "近战接触攻击") a.equal(item.isSpellLike(), false);
  }
  async rollAttack() {
    return { total: hit };
  }
  async rollDamage() {
    return [{ roll: { total: 11 } }];
  }
}
class ItemUse {
  async useSpell() {
    if (this.item.hasAction) {
      this.item.charges--;
      return;
    }
    return { documentName: "ChatMessage" };
  }
  constructor(item) {
    this.item = item;
  }
  async rollAttack() {
    return 42;
  }
}
class AbilityTemplate {
  static fromItem(use) {
    const doc = {
      t: use.item.shape,
      distance: 10,
      width: 5,
      angle: 60,
      updateSource(pos) {
        Object.assign(this, pos);
      },
      toObject() {
        return { ...this };
      },
    };
    return Object.assign(new this(), { document: doc });
  }
  getTokensWithin() {
    return [];
  }
}
globalThis.qa = {
  D35ECombatTracker: class {
    async _prepareTrackerContext() {}
  },
  Item35E: class {},
  ActorDamageHelper: {},
  ActorPF: { SPELL_AUTO_HIT: 999 },
  ItemRolls,
  Roll35e,
  ItemUse,
  AbilityTemplate,
  ItemCombatChangesHelper: { getAllSelectedCombatChangesForRoll: () => [] },
};
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.includes("/systems/D35E/"))
      return {
        shortCircuit: true,
        url: "data:text/javascript,export const {ItemRolls,Roll35e,ItemUse,AbilityTemplate,ItemCombatChangesHelper,ActorDamageHelper,ActorPF,D35ECombatTracker,Item35E}=globalThis.qa",
      };
    return next(specifier, context);
  },
});
let serial = 0;
function actor(uuid) {
  return {
    uuid,
    name: uuid,
    items: [],
    testUserPermission: () => true,
    getRollData: () => ({}),
    system: {
      traits: { size: "med" },
      attributes: {
        conditions: {},
        cmb: { total: 3 },
        ac: { touch: { total: 12 } },
        speed: { land: { total: 30 } },
      },
    },
    async update(obj) {
      for (const [k, b] of Object.entries(obj)) this.system.attributes.conditions[k.split(".").pop()] = b;
    },
  };
}
function token(actor, x) {
  return {
    id: actor.uuid,
    actor,
    x,
    y: 0,
    w: 100,
    h: 100,
    center: { x: x + 50, y: 50 },
    isVisible: true,
    checkCollision: () => false,
    document: {
      uuid: "tok" + serial++,
      id: actor.uuid,
      parent: { id: "s" },
      actor,
      isOwner: true,
      getFlag() {},
      async setFlag(_, k, v) {
        this[k] = v;
      },
    },
    async setTarget(on) {
      if (on) game.user.targets.add(this);
      else game.user.targets.delete(this);
    },
  };
}
beforeEach(() => {
  handlers = {};
  hit = 16;
  totals = [21, 12];
  notes = [];
  clock = 0;
  globalThis.Hooks = { on: (k, fn) => (handlers[k] = fn) };
  globalThis.ui = { notifications: { info() {}, warn() {} } };
  globalThis.ChatMessage = {
    getSpeaker: () => ({}),
    create: async (o) => {
      notes.push(o);
      return o;
    },
  };
  globalThis.CONST = { GRID_TYPES: { SQUARE: 1 } };
  globalThis.game = {
    system: { id: "D35E" },
    world: { id: "w" },
    user: { id: "gm", isGM: true, targets: new Set() },
    users: { activeGM: { id: "gm" } },
    modules: new Map(),
    settings: { get: () => null },
    time: { worldTime: 0 },
    socket: { on() {} },
    i18n: { localize: (x) => x },
  };
  u = actor("src");
  v = actor("dst");
  t = token(v, 100);
  opts = { attackerToken: token(u, 0) };
  u.items = ["精通绊摔", "精通卸除武器", "精通击破武器", "精通擒抱", "精通冲撞", "精通闯越"].map((name) => ({
    name,
    type: "feat",
    system: {},
  }));
  u.items.push({ type: "attack", name: "斧", system: { actionType: "mwak" } });
  held = {
    type: "weapon",
    name: "剑",
    system: { equipped: true, hp: { value: 15 }, hardness: 4 },
    async update(o) {
      this.system.hp.value = o["system.hp.value"];
    },
  };
  v.items = [held];
  globalThis.canvas = {
    ready: true,
    scene: {
      id: "s",
      grid: { units: "ft", distance: 5, type: 1 },
      createEmbeddedDocuments: async (_, docs) => docs,
    },
    grid: { size: 100 },
    dimensions: { size: 100, distance: 5 },
    tokens: { placeables: [opts.attackerToken, t] },
  };
});
for (const [label, fn] of [
  ["绊摔", M.startTrip],
  ["卸除武器", M.startDisarm],
  ["击破武器", M.startSunder],
  ["擒抱", startGrapple],
]) {
  test("战技·" + label + " 接触未命中应正常返回且不进入对抗", async () => {
    hit = 5;
    const r = await fn(u, t, opts);
    a.equal(r.stage, "touch");
    a.equal(r.success, false);
    a.equal(totals.length, 2);
  });
  test("战技·" + label + " 成功结算及副作用", async () => {
    const r = await fn(u, t, opts);
    a.ok(r.success);
    a.equal(r.stages.aoo.performed, false);
    if (fn === M.startTrip) a.equal(v.system.attributes.conditions.prone, true);
    if (fn === M.startDisarm) {
      a.equal(r.itemName, "剑");
      a.ok(held.system.equipped);
    }
    if (fn === M.startSunder) a.equal(held.system.hp.value, 8);
    if (fn === startGrapple)
      a.ok(v.system.attributes.conditions.grappled && u.system.attributes.conditions.grappled);
  });
  test("战技·" + label + " 对抗失败不写状态", async () => {
    totals = [10, 18];
    const r = await fn(u, t, opts);
    a.equal(r.success, false);
    a.deepEqual(v.system.attributes.conditions, {});
    a.equal(held.system.hp.value, 15);
  });
  test("战技·" + label + " 禁止自身目标", async () => a.rejects(fn(u, opts.attackerToken, opts), /自身/));
}
test("战技·精通绊摔加4，同点同调整值后重掷", async () => {
  v.system.attributes.cmb.total = 7;
  totals = [15, 15, 17, 14];
  const r = await M.startTrip(u, t, opts);
  a.equal(r.opposed.attacker.modifier, 7);
  a.equal(r.opposed.attempts, 2);
});
test("战技·中型擒抱超大型自动失败", async () => {
  v.system.traits.size = "huge";
  a.equal((await startGrapple(u, t, opts)).stage, "size");
});
test("战技·目标无武器中止卸除与击破", async () => {
  v.items = [];
  for (const f of [M.startDisarm, M.startSunder]) a.equal((await f(u, t, opts)).stage, "target");
});
test("战技·击破缺攻击条目按说明应暂停", async () => {
  u.items.pop();
  const r = await M.startSunder(u, t, opts);
  a.ok(r.pending && !r.success, r.summary);
});
test("战技·非所有者绊摔委托在线GM", async () => {
  game.user = { id: "pl", isGM: false };
  v.testUserPermission = () => false;
  let data;
  game.socket.emit = (_, p) => (data = p);
  await M.startTrip(u, t, opts);
  a.equal(data.actorUuid, v.uuid);
  a.equal(data.condition, "prone");
  a.deepEqual(v.system.attributes.conditions, {});
});
test("战技·精通冲撞与闯越识别", () => {
  a.equal(M.hasImprovedBullRush(u), true);
  a.equal(M.hasImprovedOverrun(u), true);
});
test("战技·冲撞力量对抗与推退距离", async () => {
  totals = [20, 12];
  const r = await M.startBullRush(u, t, opts);
  a.equal(r.success, true);
  a.equal(r.pushFeet, 10);
  a.equal(r.stages.aoo.performed, false);
  a.ok(r.stages.aoo.skipped);
  a.equal(r.opposed.attacker.modifier, 4);
  a.deepEqual(v.system.attributes.conditions, {});
});
test("战技·冲撞失败不推退，冲锋可选加值", async () => {
  totals = [10, 18];
  const r = await M.startBullRush(u, t, { ...opts, charge: true });
  a.equal(r.success, false);
  a.equal(r.pushFeet, 0);
  a.equal(r.opposed.attacker.modifier, 6);
});
test("战技·冲撞与闯越目标不能大两个体型", async () => {
  v.system.traits.size = "huge";
  a.equal((await M.startBullRush(u, t, opts)).stage, "size");
  a.equal((await M.startOverrun(u, t, opts)).stage, "size");
});
test("战技·闯越成功撞倒目标", async () => {
  totals = [20, 12];
  const r = await M.startOverrun(u, t, opts);
  a.equal(r.success, true);
  a.equal(r.stage, "check");
  a.equal(v.system.attributes.conditions.prone, true);
  a.equal(r.opposed.defender.ability, "str");
});
test("战技·闯越失败不施加俯卧", async () => {
  totals = [10, 18];
  const r = await M.startOverrun(u, t, opts);
  a.equal(r.success, false);
  a.deepEqual(v.system.attributes.conditions, {});
});
for (const [type, x, want] of [
  ["undead", 100, false],
  ["construct", 100, false],
  ["plant", 100, false],
  ["ooze", 100, false],
  ["humanoid", 700, false],
  ["humanoid", 600, true],
])
  test("偷袭·失敏目标 " + type + " " + x / 20 + "尺", () => {
    u.system.attributes.sneakAttackDiceTotal = 2;
    v.system.attributes.conditions.helpless = true;
    v.system.attributes.creatureType = type;
    t.x = x;
    game.user.targets.add(t);
    const r = evaluateSneak({ actor: u, system: { actionType: "rwak" }, hasAttack: true, hasDamage: true });
    a.equal(r.eligible, want, r.reason);
  });
test("计时·开战0、换人0、跨轮6秒", () => {
  installCombatClock();
  for (const [round, change, delta] of [
    [0, { round: 1 }, 0],
    [1, { turn: 2 }, 0],
    [1, { round: 2 }, 6],
  ]) {
    const o = {};
    handlers.preUpdateCombat({ active: true, round }, change, o);
    a.equal(o.worldTime.delta, delta);
  }
});
for (const units of ["ft", "米"])
  test("移动·" + units + " 五尺快步、重复拒绝、GM更正及换轮", async () => {
    const d = t.document;
    canvas.scene.grid.units = units;
    await a.rejects(Move.startStep(t), /战斗/);
    game.combat = { id: "c", sceneId: "s", round: 1, started: true, combatants: [{ tokenId: t.id }] };
    await Move.startStep(t);
    a.equal(Move.movementState(t).stepLeft, units === "ft" ? 5 : 1.524);
    await a.rejects(Move.startStep(t), /快步/);
    game.user.isGM = false;
    await a.rejects(Move.resetMovement(t), /DM/);
    game.user.isGM = true;
    await Move.resetMovement(t);
    a.equal(d.movement.mode, "normal");
    await Move.startStep(t);
    game.combat.round++;
    a.equal(Move.movementState(t).mode, "normal");
  });
test("休息·新休息、同次加入、仅恢复、取消及无GM", async () => {
  class Hero {
    constructor(uuid) {
      this.uuid = uuid;
      this.name = uuid;
    }
    testUserPermission() {
      return true;
    }
    async refresh() {}
    async rest() {
      this.rested = true;
      await this.update({});
    }
    async update() {
      clock++;
    }
  }
  globalThis.CONFIG = { Actor: { documentClass: Hero } };
  let last = null;
  game.settings = { get: () => last, set: (_, k, v) => (last = v) };
  game.time.advance = (n) => (game.time.worldTime += n);
  installRestSync();
  choice = "new";
  await new Hero("a").rest(true, true);
  a.equal(game.time.worldTime, 28800);
  choice = "join";
  await new Hero("b").rest(true, true);
  a.ok(lastDialog.buttons.some((b) => b.action === "join"));
  a.equal(last.actors.length, 2);
  choice = "recover";
  await new Hero("c").rest(true, true);
  choice = null;
  await new Hero("d").rest(true, true);
  game.users.activeGM = null;
  await new Hero("e").rest(true, true);
  a.equal(clock, 3);
  a.equal(game.time.worldTime, 28800);
});
test("内容·中英别名、缓存、刷新和搜索上限", async () => {
  let reads = 0;
  game.packs = {
    get: () => ({
      getDocuments: async () => {
        reads++;
        return [
          { id: "1", name: "飞行术 Fly" },
          { id: "2", name: "飞行术群体" },
        ];
      },
    }),
  };
  a.equal((await Index.findContent("Fly", { pack: "spells" })).id, "1");
  a.equal((await Index.searchContent("飞行术", { pack: "spells", limit: 1 })).length, 1);
  a.equal(reads, 1);
  await Index.buildContentIndex({ packs: ["spells"], refresh: true });
  a.equal(reads, 2);
});
for (const entry of COMMON_ACTIONS)
  test("聊天·" + entry.name + " 仅验证声明卡名称、动作类型与转义", async () => {
    const c = await postHudAction(u, t, {
      label: entry.name,
      kind: entry.kind ?? null,
      detail: "<x>",
      declared: true,
    });
    a.ok(c.content.includes(entry.name) && c.content.includes("&lt;x&gt;"));
    a.equal(c.flags["easy-three-r"].operation.kind, entry.kind ?? null);
  });
test("拖拽·解析物品期间 dragend 不得将排序误变为收藏", async () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => null, setItem() {} },
  });
  const choice = { actor: u, key: "src" };
  u.items = ["a", "b"].map((id) => ({ id, type: "attack", name: id, system: {}, actor: u }));
  const hud = {
    draggedId: "b",
    selection: () => ({ choice }),
    currentChoice: choice,
    store: new HudStore(),
    tab: "weapons",
    refresh() {},
  };
  globalThis.fromUuid = async () => {
    hud.draggedId = null;
    return u.items[1];
  };
  await ThreeRCombatHud.prototype.drop.call(hud, {
    preventDefault() {},
    target: { closest: () => ({ dataset: { itemId: "a" } }) },
    dataTransfer: { getData: () => JSON.stringify({ type: "Item", uuid: "b" }) },
  });
  a.deepEqual(hud.store.layout(u).favorites, []);
  a.deepEqual(hud.store.layout(u).order, ["b", "a"]);
});
for (const shape of ["circle", "ray", "cone"])
  test("拖放施法·" + shape + " 起点、方向及旧目标清除", async () => {
    u.getRollData = () => ({});
    game.user.targets.add(token(actor("stale"), 500));
    const r = await prepareAreaSpellCast(u, { shape, system: {} }, { x: 150, y: 50 });
    a.equal(r.doc.x, shape === "circle" ? 150 : 50);
    a.equal(r.doc.direction, 0);
    a.ok(game.user.targets.has(t));
    a.ok(![...game.user.targets].some((i) => i.id === "stale"));
  });
test("施法·移除过期目标字段及自动确认仅匹配窗口一次", async () => {
  await installAreaTargeting();
  let removed = 0,
    clicked = 0;
  const measure = { checked: true },
    form = { querySelector: (q) => (q.includes("measure-template") ? measure : { remove: () => removed++ }) },
    root = { querySelector: (q) => (q.includes("attack-form") ? form : { click: () => clicked++ }) };
  const item = { id: "x", type: "spell", name: "火球", hasTemplate: true };
  await new ItemUse(item).rollAttack(false, form);
  a.equal(removed, 1);
  armAreaSpellAutoCast(u, item);
  try {
    for (const title of ["Other", "D35E.Use: 火球 - src", "D35E.Use: 火球 - src"])
      handlers.renderDialog({ title, element: root }, root);
    await new Promise((r) => setTimeout(r, 10));
    a.equal(clicked, 1);
    a.equal(measure.checked, false);
  } finally {
    disarmAreaSpellAutoCast();
  }
});

import { flank, threatens } from "../scripts/automation/sneak-attack.js";
import { installMovementOpportunities } from "../scripts/automation/movement-opportunities.js";
import { installAreaDamageAutomation } from "../scripts/automation/area-damage.js";
import { readCalendarFile } from "../scripts/calendar-io.mjs";
import { findCommonBuffFallback } from "../scripts/automation/compendium-compat.js";
import { satisfiesRequirement } from "../scripts/automation/predicates.js";
function arm(who) {
  const bite = {
    name: "Bite",
    id: "bite",
    type: "attack",
    actor: who,
    system: { attackType: "natural", actionType: "mwak" },
  };
  who.items = [bite];
  return bite;
}
test("夹击·相对边成立、同侧和隔墙不成立", () => {
  const src = opts.attackerToken,
    ally = token(actor("ally"), 200);
  const bite = arm(u);
  arm(ally.actor);
  src.document.disposition = ally.document.disposition = 1;
  canvas.tokens.placeables.push(ally);
  a.ok(flank(src, t, bite).value);
  ally.x = 0;
  a.equal(flank(src, t, bite).value, false);
  ally.x = 200;
  src.checkCollision = () => true;
  a.equal(flank(src, t, bite).value, false);
});
test("触及·长柄武器不能威胁邻格但能威胁十尺", () => {
  const bite = arm(u);
  bite.system.originalWeaponProperties = { rch: true };
  a.equal(threatens(opts.attackerToken, t, bite).value, false);
  t.x = 200;
  a.equal(threatens(opts.attackerToken, t, bite).value, true);
});
test("借机·普通移动提示去重、快步传送撤退和撤销忽略", async () => {
  installMovementOpportunities();
  arm(u);
  const d = t.document;
  d.object = t;
  d.disposition = -1;
  opts.attackerToken.document.disposition = 1;
  game.users.filter = (f) => [game.user].filter(f);
  game.combat = { id: "C", round: 1, turn: 0, started: true, combatants: [] };
  globalThis.CONFIG = { Token: { movement: { actions: { tp: { teleport: true } } } } };
  const move = (action = "walk", isUndo = false) =>
    handlers.moveToken(
      d,
      { origin: { x: 100, y: 0 }, passed: { waypoints: [{ x: 200, y: 0, action }] } },
      { isUndo },
    );
  move("tp");
  move("walk", true);
  d.getFlag = () => ({ turn: "C:1", mode: "step" });
  move();
  d.getFlag = () => null;
  v.getFlag = () => ({ combatId: "C", round: 1, turn: 0, tokenId: t.id });
  move();
  v.getFlag = () => null;
  a.equal(notes.length, 0);
  move();
  move();
  await new Promise((r) => setImmediate(r));
  a.equal(notes.length, 1);
  a.match(notes[0].content, /Bite/);
  a.deepEqual(notes[0].whisper, ["gm"]);
});
test("借机·命中并造成伤害中止擒抱，生成独立伤害按钮", async () => {
  u.items = [];
  u.system.attributes.ac.normal = { total: 10 };
  arm(v);
  const r = await startGrapple(u, t, opts);
  a.equal(r.stage, "aoo");
  a.equal(r.success, false);
  a.match(notes[0].content, /应用伤害/);
});
test("合集·Fly buff 中英别名回退、去ID、唯一去重", async () => {
  const entry = { _id: "x", name: "Fly", type: "buff" },
    pack = {
      index: [entry],
      async getIndex() {},
      async getDocument() {
        return { toObject: () => ({ ...entry }) };
      },
    };
  const args = {
    actor: u,
    collection: "D35E.commonbuffs",
    name: "Fly buff",
    getOriginalNameIfExists: (e) => e.name,
    getPack: () => null,
    getChinesePack: () => pack,
  };
  const r = await findCommonBuffFallback(args);
  a.equal(r.data.name, args.name);
  a.ok(!r.data._id);
  u.items = [r.data];
  a.equal((await findCommonBuffFallback({ ...args, unique: true })).data, undefined);
});
test("条件·组合与、或、否和技能等级", () => {
  u.system.skills = { tmb: { rank: 5 } };
  a.ok(
    satisfiesRequirement(u, {
      all: [{ skill: "tmb", min: 5 }, { not: { condition: "blind" } }],
      any: [false, true],
    }),
  );
  a.ok(!satisfiesRequirement(u, { skill: "tmb", min: 6 }));
});
test("日历·原生有效日、越界拒绝及Simple Calendar固定月", () => {
  globalThis.CONFIG = {
    time: {
      worldCalendarClass: class {
        constructor(c) {
          this.c = c;
        }
        validate() {}
        toObject() {
          return this.c;
        }
      },
    },
  };
  const base = {
    format: "d35e-world-timeline-calendar",
    version: 1,
    events: [{ year: 1, month: 0, day: 30, title: "记录" }],
    calendar: { months: { values: [{ days: 30 }] }, days: { values: [{}] } },
  };
  a.equal(readCalendarFile(base).events.length, 1);
  base.events[0].day++;
  a.throws(() => readCalendarFile(base), /超出/);
  const source = {
    calendar: {
      months: [{ name: "甲", numberOfDays: 30, numberOfLeapYearDays: 30 }],
      weekdays: [{ name: "日" }],
    },
    notes: [],
  };
  a.equal(readCalendarFile(source, "a.json").calendar.months.values[0].days, 30);
});
test("范围伤害·仅活跃GM处理、双目标去重、半伤和全伤、私聊汇总", async () => {
  let hits = [];
  globalThis.qa.ActorDamageHelper.applyDamage = async (...args) =>
    hits.push([args[14].uuid, args[0].applyHalf]);
  game.users.filter = (f) => [game.user].filter(f);
  const old = globalThis.Dialog;
  u.rollSavingThrow = async () => ({ total: 19 });
  v.rollSavingThrow = async () => ({ total: 13 });
  const msg = {
    id: "msg",
    author: { id: "caster" },
    flags: {
      D35E: {
        template: "attack-roll.html",
        chatTemplateData: {
          measureId: "placed",
          targets: [{ id: u.uuid }, { id: v.uuid }, { id: v.uuid }],
          dc: { type: "reflexhalf", dc: 15 },
          attacks: [{ cards: [{ action: "applyDamage", data: "[]" }] }],
        },
      },
    },
  };
  installAreaDamageAutomation();
  game.user.isGM = false;
  handlers.createChatMessage(msg);
  await new Promise((r) => setImmediate(r));
  a.equal(notes.length, 0);
  game.user.isGM = true;
  handlers.createChatMessage(msg);
  handlers.createChatMessage(msg);
  await new Promise((r) => setImmediate(r));
  a.deepEqual(hits, [
    ["src", true],
    ["dst", false],
  ]);
  a.deepEqual(notes[0].whisper, ["gm", "caster"]);
  a.equal(globalThis.Dialog, old);
});

import { installSpellAutomation } from "../scripts/automation/spells.js";
import { applyGrappleOpportunityDamage } from "../scripts/automation/grapple.js";
import { useNative } from "../scripts/actions.js";
import { THEMES, LAYOUTS, appearanceContext } from "../scripts/appearance.js";
import { HudFrame } from "../scripts/frame.js";
import { spellResources, actorResources, reminderView } from "../scripts/model.js";
const { weatherSummary } = await import("../scripts/calendar-weather.js");
test("施法接入·D35E 3.1.0 有动作且扣次后返回空值也应派发护盾术", async () => {
  const jobs = [];
  game.user = { id: "pl", isGM: false, targets: new Set() };
  game.socket.emit = (_, o) => jobs.push(o);
  const item = { name: "护盾术", type: "spell", actor: u, hasAction: true, charges: 2, system: {} };

  await installSpellAutomation();
  await new ItemUse(item).useSpell({}, {}, u);
  a.equal(item.charges, 1);
  a.equal(jobs.length, 1);
});
test("施法接入·返回消息的护盾术派发给在线GM", async () => {
  await installSpellAutomation();
  game.user = { id: "pl", isGM: false, targets: new Set() };
  let job;
  game.socket.emit = (_, o) => (job = o);
  const item = { name: "护盾术", type: "spell", actor: u, hasAction: false, system: {} };
  await new ItemUse(item).useSpell({}, {}, u);
  a.equal(job.jobs[0].actorUuid, u.uuid);
  a.equal(job.jobs[0].spellId, "shield");
});
test("借机伤害·减免后优先扣临时生命并累计非致命", async () => {
  globalThis.qa.ActorDamageHelper.calculateDamageToActor = () => ({ damage: 8, nonLethalDamage: 2 });
  u.system.attributes.hp = { temp: 3, value: 20, max: 20, nonlethal: 1 };
  let result;
  u.update = async (x) => (result = x);
  await applyGrappleOpportunityDamage(u, { damage: 12, damageEntries: [{}] });
  a.deepEqual(result, {
    "system.attributes.hp.temp": 0,
    "system.attributes.hp.value": 15,
    "system.attributes.hp.nonlethal": 3,
  });
});
test("模板·开关开启后延时清除仅创建的模板", async () => {
  game.settings.get = (_, k) => k === "autoRemoveAreaTemplate";
  let del;
  canvas.scene.createEmbeddedDocuments = async (_, docs) => [{ ...docs[0], id: "mine" }];
  canvas.scene.deleteEmbeddedDocuments = async (...args) => (del = args);
  await prepareAreaSpellCast(u, { shape: "circle", system: {} }, { x: 100, y: 50 });
  a.equal(del, undefined);
  await new Promise((r) => setTimeout(r, 200));
  a.deepEqual(del, ["MeasuredTemplate", ["mine"]]);
});
test("拖放·唯一目标、繁忙拦截、范围落点与空画布", async () => {
  let calls = [],
    target;
  const choice = { key: "k", actor: u };
  const hud = {
    selection: () => ({ choice }),
    currentChoice: choice,
    handle: (...args) => calls.push(args),
    canvasPointToWorld: () => ({ x: 80, y: 90 }),
  };
  t.setTarget = async (on, opts) => (target = opts);
  const spell = { type: "spell", hasTemplate: true };
  u.items.get = () => spell;
  const drop = (p, who) => ThreeRCombatHud.prototype.dropActionOnToken.call(hud, p, who, {});
  await drop({ action: "common" }, t);
  a.equal(target.releaseOthers, true);
  hud.busy = true;
  await drop({ action: "common" }, t);
  a.equal(calls.length, 1);
  hud.busy = false;
  await drop({ action: "use", itemId: "s" }, t);
  a.deepEqual(calls[1][1].areaPoint, t.center);
  await drop({ action: "use", itemId: "s" }, null);
  a.deepEqual(calls[2][1].areaPoint, { x: 80, y: 90 });
});
for (const [mode, kind] of [
  ["normal", "standard"],
  ["charge", "full"],
  ["defensive", "standard"],
  ["aao", "aao"],
  ["cancel", null],
  ["multi", "full"],
])
  test("原生攻击·" + mode + " 动作归类与AC写入时机", async () => {
    const boxes = { charge: {}, defensive: {} };
    let updated;
    const item = {
      type: "attack",
      id: "x",
      name: "剑",
      hasAction: true,
      system: { activation: { type: "attack" } },
      async use() {
        handlers.renderDialog(
          { title: "D35E.Use: 剑 - src", data: { default: mode } },
          {
            nodeType: 1,
            querySelector: (s) =>
              s.includes("charge") ? boxes.charge : s.includes("defensive") ? boxes.defensive : {},
            addEventListener() {},
          },
        );
        return mode === "cancel" ? { wasRolled: false } : true;
      },
    };
    u.items.get = () => item;
    u.createEmbeddedDocuments = async (_, d) => {
      updated = d[0];
      return d;
    };
    Hooks.off = (k) => delete handlers[k];
    const r = await useNative(u, null, "x", {}, {}, mode === "cancel" ? "charge" : mode);
    if (kind === null) {
      a.equal(r.state, "cancelled");
      a.equal(updated, undefined);
    } else {
      a.equal(r.kind, kind);
      if (["defensive", "charge"].includes(mode))
        a.equal(updated.system.changes[0][0], mode === "charge" ? "-2" : "2");
    }
    a.equal(handlers.renderDialog, undefined);
  });
test("HUD·即发、准备、灵能点与角色资源", () => {
  u.items = [
    { type: "spell", charges: 3, system: { level: 1, spellbook: "primary" } },
    { type: "feat", id: "pool", system: { uses: { isResource: true, value: 3, max: 6 } } },
  ];
  u.system.attributes.spells = {
    spellbooks: {
      primary: {},
      secondary: { class: "wiz", spontaneous: true, spells: { spell2: { max: 4, value: 2 } } },
      tertiary: { class: "psi", usePowerPoints: true, powerPoints: 5, powerPointsTotal: 12 },
    },
  };
  const b = spellResources(u);
  a.equal(b[0].levels[0].value, "3");
  a.equal(b[1].levels[0].value, "2");
  a.equal(b[2].power, "5 / 12");
  a.deepEqual(
    actorResources(u).map((x) => x.percent),
    [50, (100 * 5) / 12],
  );
});
test("HUD·全回合占用标准与移动、即时占用迅捷、重复警告", () => {
  const counts = { standard: 0, move: 0, full: 1, swift: 1, immediate: 1 };
  const r = reminderView(u, t, { counts: () => counts, ledger: () => [] }, {});
  for (const id of ["standard", "move", "swift", "immediate"])
    a.equal(r.actions.find((x) => x.id === id).remaining, 0);
  a.ok(r.messages.length >= 2);
});
test("外观·全部主题和两套布局选择、未知配置回退", () => {
  for (const theme of Object.keys(THEMES))
    for (const layout of Object.keys(LAYOUTS)) {
      game.settings.get = (_, k) => ({ theme, layout })[k];
      const r = appearanceContext();
      a.equal(r.theme, theme);
      a.equal(r.layout, layout);
    }
  game.settings.get = () => "-";
  a.equal(appearanceContext().theme, "noir");
  a.equal(appearanceContext().layout, "command");
});
test("布局·越界位置、过大宽度和过小高度限制", () => {
  const f = HudFrame.prototype.constrain.call(
    {
      limits: () => ({
        left: 10,
        right: 810,
        top: 8,
        bottom: 608,
        minWidth: 200,
        maxWidth: 800,
        minHeight: 100,
        maxHeight: 600,
        identityHeight: 0,
      }),
    },
    null,
    { x: -20, y: 1000, width: 900, height: 10 },
  );
  a.deepEqual(f, { x: 10, y: 508, width: 800, height: 100 });
});
test("天气·手动降雪、负温及同日同种子稳定", () => {
  const s = { id: "s", getFlag: () => ({ mode: "manual", tempC: -4, type: "snow" }) };
  a.equal(weatherSummary(s).temperature, "-4°C");
  a.equal(weatherSummary(s).name, "降雪");
  game.time.calendar = {
    months: { values: [{}] },
    timeToComponents: () => ({ year: 1, month: 0, dayOfMonth: 2 }),
  };
  s.getFlag = () => ({ mode: "auto", climate: "temperate", seed: 3 });
  a.deepEqual(weatherSummary(s), weatherSummary(s));
});

import { spellChanges, findSpellEffect } from "../scripts/automation/spells.js";
import { sneakDamage } from "../scripts/automation/sneak-attack.js";
import { readFileSync } from "node:fs";
test("清单·跨客户端消息需要声明 socket 通道", () => {
  const manifest = JSON.parse(readFileSync(new URL("../module.json", import.meta.url)));
  a.equal(manifest.socket, true);
});
for (const [id, cl, expected] of [
  ["神恩", 3, 1],
  ["树皮术", 6, 3],
  ["虔诚护盾", 6, 3],
  ["高等魔化武器", 8, 2],
])
  test("规则·" + id + " CL" + cl + " 加值应为+" + expected, () =>
    a.equal(Number(spellChanges(findSpellEffect({ type: "spell", name: id }), cl)[0][0]), expected),
  );
for (const name of ["祝福术", "灾祸术", "援助术"])
  test("规则·" + name + " 不应修改非恐惧豁免", () =>
    a.ok(!spellChanges(findSpellEffect({ type: "spell", name })).some((r) => r[2] === "allSavingThrows")),
  );
test("偷袭·精准骰不乘重击且失手不追加", () => {
  for (const f of [true, false]) {
    const o = { critical: true };
    sneakDamage({ _threeRSneak: { eligible: true, dice: 3 }, attack: { isFumble: f } }, o);
    a.equal(o.extraParts?.[0][0], f ? undefined : "3d6");
  }
});
test("移动·五尺快步拒绝超距和困难地形，移动后余量归零", async () => {
  globalThis.CONFIG = { Token: { movement: { actions: {} } } };
  game.combat = { id: "C", sceneId: "s", round: 1, started: true, combatants: [{ tokenId: t.id }] };
  Move.installMovement(() => {});
  await Move.startStep(t);
  const pre = (distance, cost) =>
    handlers.preMoveToken(
      t.document,
      { passed: { waypoints: [], distance: 0, cost: 0 }, pending: { distance, cost } },
      {},
    );
  a.equal(pre(10, 10), false);
  a.equal(pre(3, 5), false);
  a.equal(pre(5, 5), undefined);
  handlers.moveToken(t.document, { passed: { waypoints: [], distance: 5, cost: 5 } }, {}, game.user);
  a.equal(Move.movementState(t).stepLeft, 0);
  await new Promise((r) => setImmediate(r));
});
test("战斗追踪·GM血条、效果去重及PL隐藏目标保护", async () => {
  const { BetterD35ECombatTracker: Tracker } = await import("../scripts/combat-tracker.js");
  u.system.attributes.hp = { value: 8, max: 20 };
  u.items = [{ uuid: "b", type: "buff", system: { active: true }, getFlag: () => null }];
  u.effects = [{ origin: "b" }];
  u.testUserPermission = () => false;
  const c = { actor: u, hidden: true };
  const tracker = new Tracker();
  tracker.viewed = { combatant: c, combatants: new Map([["a", c]]) };
  const ctx = { turns: [{ id: "a" }] };
  await tracker._prepareTrackerContext(ctx, {});
  a.equal(ctx.turns[0].dwtHpPercent, 40);
  a.equal(ctx.turns[0].dwtEffects.length, 1);
  game.user.isGM = false;
  await tracker._prepareTrackerContext(ctx, {});
  a.equal(ctx.dwtCurrentName, "未知目标");
  a.equal(ctx.turns[0].dwtHp, "");
  a.equal(ctx.turns[0].dwtEffects.length, 0);
});
test("时间轴·非主GM跳过、原生效果与自管计时到期、去重与Times Up兼容", async () => {
  Hooks.once = () => {};
  const { timelineApi } = await import("../scripts/timeline-main.js");
  const deleted = [];
  const effect = (id, own) => ({
    duration: { startTime: 0, seconds: 5 },
    getFlag: () => (own ? { end: 5 } : null),
    delete: async () => deleted.push(id),
  });
  u.items = [];
  u.effects = [effect("native", false), effect("own", true)];
  game.actors = { contents: [u] };
  canvas.scene.tokens = { contents: [{ actor: u }] };
  game.time.worldTime = 6;
  game.users.activeGM = { id: "other" };
  await timelineApi.processExpirations();
  a.deepEqual(deleted, []);
  game.users.activeGM = game.user;
  game.modules.set("times-up", { active: true });
  await timelineApi.processExpirations();
  a.deepEqual(deleted, ["own"]);
  u.effects.shift();
  u.effects = [effect("native", false)];
  game.modules.clear();
  await timelineApi.processExpirations();
  a.deepEqual(deleted, ["own", "native"]);
});
import { rollConcentration } from "../scripts/automation/checks.js";
function hudFixture() {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => null, setItem() {} },
  });
  const c = { actor: u, token: opts.attackerToken, key: "src" };
  return {
    currentChoice: c,
    selection: () => ({ choice: c }),
    store: new HudStore(),
    handle: ThreeRCombatHud.prototype.handle,
    refresh() {},
  };
}
for (const entry of COMMON_ACTIONS.filter(
  (e) =>
    ![
      "defense",
      "charge",
      "defensive",
      "aao",
      "grapple",
      "trip",
      "disarm",
      "sunder",
      "bull-rush",
      "overrun",
      "concentration",
      "step",
      "movement-correction",
    ].includes(e.id),
)) {
  test("通用动作·" + entry.name + " 取消无写入、确认后核对提醒与聊天", async () => {
    const hud = hudFixture();
    game.combat = { started: true, round: 2, id: "fight", turn: 1, combatants: [] };
    let flag;
    u.setFlag = async (_, k, v) => (flag = v);
    const ctx = hud.store.context(u, opts.attackerToken),
      go = () => hud.handle("common", { common: entry.id }, {});
    if (entry.id === "stand") u.system.attributes.conditions.prone = true;
    foundry.applications.api.DialogV2.confirm = async () => false;
    await go();
    a.equal(notes.length, 0);
    a.equal(hud.store.ledger(ctx).length, 0);
    foundry.applications.api.DialogV2.confirm = async () => true;
    await go();
    a.equal(notes.length, 1);
    a.ok(notes[0].content.includes(entry.name));
    a.deepEqual(
      hud.store.ledger(ctx).map((i) => i.kind),
      entry.id === "double-move" ? ["standard", "move"] : entry.kind ? [entry.kind] : [],
    );
    if (["stand", "prone"].includes(entry.id))
      a.equal(u.system.attributes.conditions.prone, entry.id === "prone");
    if (entry.id === "withdraw") a.deepEqual(flag, { combatId: "fight", turn: 1, round: 2, tokenId: "src" });
  });
}
test("HUD·先攻创建、仅GM当前棋子可结束回合与清空目标", async () => {
  const hud = hudFixture();
  let n = 0;
  game.combat = { current: { tokenId: "src" }, nextTurn: () => n++ };
  u.rollInitiative = (o) => a.equal(o.createCombatants, true);
  await hud.handle("initiative", {});
  game.user.isGM = false;
  await hud.handle("end-turn", {});
  a.equal(n, 0);
  game.user.isGM = true;
  await hud.handle("end-turn", {});
  a.equal(n, 1);
  game.user.targets.add(t);
  await hud.handle("clear-targets", {});
  a.equal(game.user.targets.size, 0);
});
test("HUD·展开折叠、抽屉、切页与重置筛选", async () => {
  const h = hudFixture();
  await h.handle("collapse", {});
  a.ok(h.store.data.collapsed);
  await h.handle("drawer", { drawer: "resources" });
  a.equal(h.drawer, "resources");
  await h.handle("tab", { tab: "weapons" });
  await h.handle("filter-action", { kind: "standard" });
  a.equal(h.actionFilter, "standard");
  await h.handle("clear-filters", {});
  a.equal(h.actionFilter, "");
  await h.handle("tab", { tab: "skills" });
  a.equal(h.tab, "skills");
});
test("专注·原生技能参数与成功失败取消", async () => {
  for (const total of [20, 18, null]) {
    u.rollSkill = (id, o) => {
      a.equal(id, "coc");
      a.equal(o.target, 19);
      return total ? { total } : null;
    };
    const r = await rollConcentration(u, { scenario: "defensive", spellLevel: 4 });
    a.equal(r.success, total === null ? null : total >= 19);
  }
});
test("初始化·入口、模块版本与三个子系统公共接口", async () => {
  const init = [];
  globalThis.window = { addEventListener() {} };
  Hooks.once = (key, fn) => {
    if (key === "init") init.push(fn);
  };
  game.modules.set("easy-three-r", {});
  await import("../scripts/main.js");
  init.at(-1)();
  const api = game.modules.get("easy-three-r").api;
  for (const k of ["toggle", "processExpirations", "commonAction", "openCalendar", "recordAction"])
    a.equal(typeof api[k], "function");
  const c = await import("../scripts/constants.js");
  a.equal(JSON.parse(readFileSync(new URL("../module.json", import.meta.url))).version, c.MODULE_VERSION);
});
test("模板·延迟期间切换场景只清理原场景", async () => {
  game.settings.get = (_, k) => k === "autoRemoveAreaTemplate";
  const log = [];
  canvas.scene.createEmbeddedDocuments = async (_, docs) => [{ ...docs[0], id: "original" }];
  canvas.scene.deleteEmbeddedDocuments = async () => log.push("old");
  await prepareAreaSpellCast(u, { shape: "circle", system: {} }, { x: 100, y: 50 });
  canvas.scene = { id: "next", deleteEmbeddedDocuments: async () => log.push("new") };
  await new Promise((r) => setTimeout(r, 200));
  a.deepEqual(log, ["old"]);
});
for (const match of ["同源", "不同物品", "不同棋子", "抛错"])
  test("HUD范围卡·模板标记与钩子清理 " + match, async () => {
    const changes = [];
    Hooks.off = (k) => delete handlers[k];
    canvas.scene.createEmbeddedDocuments = async (_, docs) => [{ ...docs[0], id: "placed" }];
    const item = {
      id: "fire",
      type: "spell",
      shape: "circle",
      name: "火球术",
      hasTemplate: true,
      system: { activation: { type: "standard" } },
      use: async ({ ev }) => {
        a.equal(ev.shiftKey, false);
        ev.preventDefault();
        if (match === "抛错") throw Error("中止");
        const m = {
          author: game.user,
          updateSource: (d) => changes.push(d),
          flags: {
            D35E: {
              template: "chat/attack-roll.html",
              chatTemplateData: {
                actor: { id: u.id },
                item: { id: match === "不同物品" ? "other" : "fire" },
                tokenId: "s." + (match === "不同棋子" ? "other" : opts.attackerToken.id),
              },
            },
          },
        };
        handlers.preCreateChatMessage(m);
        handlers.createChatMessage(m);
      },
    };
    u.items.get = () => item;
    const run = () =>
      useNative(u, opts.attackerToken, "fire", {}, {}, null, { areaPoint: { x: 150, y: 50 } });
    if (match === "抛错") await a.rejects(run, /中止/);
    else a.equal((await run()).state, match === "同源" ? "performed" : "unknown");
    a.deepEqual(changes, match === "同源" ? [{ "flags.easy-three-r.areaTemplateId": "placed" }] : []);
    a.equal(handlers.preCreateChatMessage, undefined);
  });
for (const mode of ["创建", "失败", "多选取消", "多选确认", "现有"])
  test("武器·原生攻击条目 " + mode, async () => {
    const weapon = { id: "w", type: "weapon", name: "剑" },
      attack = {
        id: "x",
        hasAction: true,
        type: "attack",
        name: "挥砍",
        system: { originalWeaponId: "w", activation: { type: "attack" } },
        use: async () => true,
      };
    u.items = [weapon];
    u.items.get = (id) => u.items.find((i) => i.id === id);
    Hooks.off = (k) => delete handlers[k];
    u.createAttackFromWeapon = async (w, opt) => {
      a.equal(opt.deleteExistingAttack, false);
      if (mode === "创建") u.items.push(attack);
    };
    if (mode === "现有" || mode.startsWith("多选")) u.items.push(attack);
    if (mode.startsWith("多选")) u.items.push({ ...attack, id: "y" });
    choice = mode === "多选确认" ? "y" : null;
    if (mode.startsWith("多选")) {
      const prior = foundry.applications.api.DialogV2.wait;
      foundry.applications.api.DialogV2.wait = async (o) => {
        foundry.applications.api.DialogV2.wait = prior;
        return choice ? o.buttons[1].callback() : null;
      };
    }
    const run = () => useNative(u, null, "w", {}, { offTurn: true });
    if (mode === "失败") await a.rejects(run, /未能/);
    else {
      const r = await run();
      a.equal(r.state, mode === "多选取消" ? "cancelled" : "performed");
      if (r.state === "performed") a.equal(r.kind, "aao");
    }
  });
test("物品·增益开关、详情与已删除条目", async () => {
  let seen;
  u.items.get = (id) =>
    id === "b"
      ? { type: "buff", name: "b", system: { active: true }, update: (d) => (seen = d) }
      : id === "f"
        ? {
            type: "feat",
            sheet: {
              render() {
                seen = true;
              },
            },
          }
        : null;
  a.equal((await useNative(u, null, "b")).state, "toggled");
  a.deepEqual(seen, { "system.active": false });
  a.equal((await useNative(u, null, "f")).state, "details");
  a.equal(seen, true);
  await a.rejects(() => useNative(u, null, "gone"), /移除/);
});
for (const mode of [
  "取消再试",
  "确认",
  "连续点击",
  "已使用",
  "过期",
  "棋子消失",
  "失去权限",
  "次数耗尽",
  "武器收起",
])
  test("借机确认·" + mode, async () => {
    installMovementOpportunities();
    const weapon = arm(u);
    let calls = 0,
      flag,
      warning;
    weapon.use = async () => ({ wasRolled: ++calls > 1 || mode !== "取消再试" });
    u.setFlag = async (_, k, d) => (flag = d);
    game.combat = { id: "C", started: true, round: 1, turn: 0, combatants: [] };
    t.document.object = t;
    const data = {
      combatId: "C",
      round: 1,
      turn: 0,
      enemyActorUuid: u.uuid,
      enemyTokenId: opts.attackerToken.id,
      moverActorUuid: v.uuid,
      moverTokenId: t.id,
      triggerPoint: { x: 100, y: 0 },
      weapons: [{ id: "bite", name: "Bite" }],
      used: mode === "已使用",
    };
    const message = {
      flags: { "easy-three-r": { aooPrompt: data } },
      setFlag: async (_, k, d) => (message.flags["easy-three-r"].aooPrompt = d),
    };
    const buttons = [0, 1].map(() => ({
      dataset: {},
      getAttribute: () => weapon.id,
      addEventListener(k, f) {
        this.click = () => f({ preventDefault() {} });
      },
    }));
    if (mode === "过期") game.combat.turn++;
    if (mode === "棋子消失") data.moverTokenId = "missing";
    if (mode === "失去权限") {
      game.user.isGM = false;
      u.testUserPermission = () => false;
    }
    if (mode === "次数耗尽")
      u.getFlag = () => ({ combatId: "C", round: 1, counts: { [opts.attackerToken.id]: 99 } });
    if (mode === "武器收起") u.items = [];
    handlers.renderChatMessageHTML(message, { querySelectorAll: () => buttons });
    if (mode === "已使用") {
      a.ok(buttons.every((b) => b.disabled));
      return;
    }
    if (["过期", "失去权限", "棋子消失", "次数耗尽", "武器收起"].includes(mode)) {
      ui.notifications.warn = (s) => (warning = s);
      const saved = console.error;
      try {
        console.error = () => {};
        await buttons[0].click();
      } finally {
        console.error = saved;
      }
      a.ok(warning);
      a.equal(calls, 0);
      a.equal(flag, undefined);
      a.equal(buttons[0].disabled, false);
      return;
    }
    if (mode === "取消再试") {
      await buttons[0].click();
      a.equal(flag, undefined);
      a.equal(buttons[0].disabled, false);
    }
    if (mode === "连续点击") await Promise.all(buttons.map((b) => b.click()));
    else await buttons[0].click();
    a.equal(calls, mode === "取消再试" ? 2 : 1);
    a.equal(flag.counts[opts.attackerToken.id], 1);
    a.ok(buttons.every((b) => b.disabled));
    a.ok(message.flags["easy-three-r"].aooPrompt.used);
  });
import * as G from "../scripts/automation/grapple.js";
for (const [title, fn] of [
  ["擒抱", G.startGrapple],
  ["绊摔", M.startTrip],
]) {
  for (const [mode, stage] of Object.entries({
    无棋子: "token",
    无单位: "range",
    无攻击: "aoo",
    无AC: "aoo",
    命中: "aoo",
    目盲: "touch",
    未命中: "touch",
    无接触AC: "touch",
    失能: "touch",
    无威胁: "touch",
    连续平局: "check",
    低调整: "check",
    空骰: "check",
    不合规: "error",
    自己: "error",
    无目标: "error",
    无权限: "error",
  }))
    test(title + "流程·" + mode, async () => {
      u.items = [];
      v.items = [];
      hit = 1;
      switch (mode) {
        case "无棋子":
          canvas.tokens.placeables = [];
          break;
        case "无单位":
          canvas.scene.grid.units = "?";
          delete t.name;
          break;
        case "无攻击":
          v.items = [{ actor: v, type: "weapon", system: { equipped: true } }];
          break;
        case "无AC":
          arm(v);
          break;
        case "命中":
          arm(v);
          u.system.attributes.ac.normal = { total: 10 };
          hit = 16;
          delete t.name;
          break;
        case "目盲":
          v.system.attributes.conditions.blind = true;
          break;
        case "未命中":
          arm(v);
          u.system.attributes.ac.normal = { total: 30 };
          delete t.name;
          break;
        case "无接触AC":
          hit = undefined;
          delete v.system.attributes.ac.touch;
          break;
        case "失能":
          v.system.attributes.conditions.stunned = true;
          break;
        case "连续平局":
          hit = 20;
          totals = Array(20).fill(10);
          break;
        case "低调整":
          hit = 20;
          totals = [17, 17];
          v.system.attributes.cmb.total = 8;
          break;
        case "空骰":
          hit = 20;
          totals = [NaN, 13];
          break;
        case "自己":
          t = opts.attackerToken;
          break;
        case "不合规":
          u = null;
          break;
        case "无目标":
          t = null;
          break;
        case "无权限":
          u.testUserPermission = () => false;
          break;
      }
      if (stage === "error") {
        await a.rejects(fn(u, t));
        return;
      }
      const r = await fn(u, t);
      a.equal(r.stage, stage, r.summary);
      if (["连续平局", "空骰"].includes(mode)) a.ok(r.pending, r.summary);
      if (mode === "低调整") a.equal(r.success, false);
    });
}
for (const mode of ["已施加", "离线", "委托", "高调整", "体型缺失"])
  test("擒抱成功·" + mode, async () => {
    let req;
    if (mode === "已施加") {
      u.system.attributes.conditions.grappled = true;
      v.system.attributes.conditions.grappled = true;
    }
    if (mode === "离线" || mode === "委托") {
      game.user = { id: "p" };
      v.testUserPermission = () => false;
      game.socket.emit = (_, d) => (req = d);
      if (mode === "离线") game.users.activeGM = null;
    }
    if (mode === "高调整") {
      u.system.attributes.cmb.total = 6;
      totals = [11, 11];
    }
    if (mode === "体型缺失") {
      u.system.traits = {};
      v.system.traits.actualSize = "tiny";
    }
    const r = await startGrapple(u, t);
    a.equal(r.success, true);
    if (mode === "委托") a.equal(req.actorUuid, v.uuid);
    if (mode === "离线") a.equal(r.stages.conditions.target, "no-gm");
  });
test("擒抱宏·CMD、CMB、取消、未授权与无效目标", async () => {
  const f = G.rollGrappleAction;
  await a.rejects(f());
  u.rollGrapple = async (dc) => ({ total: dc });
  await a.rejects(f(u, null));
  await a.rejects(f(u, opts.attackerToken));
  v.system.attributes.cmd = { total: 22 };
  a.equal((await f(u, t)).dc, 22);
  delete v.system.attributes.cmd;
  a.equal((await f(u, t)).dc, 13);
  delete u.system.attributes.cmb;
  u.rollGrapple = () => null;
  a.equal((await f(u, { actor: v })).success, null);
  a.equal(G.grappleModifier(u), null);
  delete v.system.attributes.cmb;
  await a.rejects(f(u, t));
  u.testUserPermission = () => false;
  await a.rejects(f(u, t));
});
for (const mode of ["未选", "不满足", "空要求", "检查异常", "英文", "标签"])
  test("战技·专长校验 " + mode, () => {
    for (const [check, tag, name] of [
      [G.hasImprovedGrapple, "improvedGrapple", "Improved Grapple"],
      [M.hasImprovedTrip, "improvedTrip", "Improved Trip"],
    ]) {
      const feat = {
        type: "feat",
        system: { customTag: tag },
        getFlag: () => mode === "未选",
        hasUnmetRequirements() {
          if (mode === "检查异常") throw Error();
          return mode === "不满足" ? [1] : [];
        },
      };
      if (mode === "英文") feat.originalName = name;
      u.items = [{ type: "feat", name: "Improved Grab" }, feat];
      a.equal(check(u), !["未选", "不满足"].includes(mode));
    }
  });
test("战技·变化筛选与原生接口降级", async (c) => {
  const helper = qa.ItemCombatChangesHelper,
    log = c.mock.method(console, "warn", () => {});
  c.mock.method(helper, "getAllSelectedCombatChangesForRoll", () => [{ applyActionsOnlyOnce: true }, {}]);
  const i = { _addCombatChangesToRollData: (cs, d) => (d.n = cs.length) },
    d = G.prepareItemRollData(u, { getRollData: () => ({ x: 1 }) });
  a.equal(d.item.x, 1);
  await G.addCombatChanges(u, "attack", d, i);
  a.equal(d.n, 1);
  helper.getAllSelectedCombatChangesForRoll = () => {
    throw Error();
  };
  await G.addCombatChanges(u, "attack", d);
  a.equal(log.mock.callCount(), 1);
});
for (const mode of ["无武器", "优先级", "无伤害", "空伤害", "掷骰异常", "未命中", "数据无效"])
  test("擒抱借机·" + mode, async (c) => {
    u.system.attributes.ac.normal = { total: 10 };
    v.items = [];
    if (mode !== "无武器") {
      const w = arm(v);
      v.items.push(
        { ...w, name: "better", system: { ...w.system, attackBonus: 1 } },
        { ...w, name: "best", system: { ...w.system, enh: 3 } },
      );
    }
    if (mode === "无伤害") c.mock.method(ItemRolls.prototype, "rollDamage", () => null);
    if (mode === "空伤害") c.mock.method(ItemRolls.prototype, "rollDamage", () => [{}]);
    if (mode === "掷骰异常") {
      c.mock.method(console, "warn", () => {});
      c.mock.method(ItemRolls.prototype, "rollDamage", () => {
        throw Error();
      });
    }
    if (mode === "未命中") hit = 1;
    if (mode === "数据无效") hit = NaN;
    const r = await G.rollOpportunityAttack(t, opts.attackerToken, u);
    if (mode === "无武器") a.equal(r, null);
    else {
      a.equal(r.weapon, "best");
      a.equal(r.damage, mode === "优先级" ? 11 : 0);
    }
  });
for (const mode of ["无HP", "无硬度", "无GM", "委托", "多把武器", "伤害失败", "平局获胜", "无骰"])
  test("破武·" + mode, async (c) => {
    let req;
    held.uuid = "weapon";
    held.testUserPermission = () => false;
    if (mode === "无HP") delete held.system.hp;
    if (mode === "无硬度") delete held.system.hardness;
    if (mode === "无GM" || mode === "委托") {
      game.user = { id: "p" };
      game.socket.emit = (_, d) => (req = d);
      if (mode === "无GM") game.users.activeGM = null;
    }
    if (mode === "多把武器") {
      u.items.push(
        { type: "attack", name: "增强", system: { actionType: "mwak", enh: 4 } },
        { type: "attack", system: { actionType: "mwak", attackBonus: 2 } },
      );
      v.items.push({ ...held, system: { ...held.system, bonus: 1 }, name: "大剑" });
    }
    if (mode === "伤害失败") {
      c.mock.method(console, "warn", () => {});
      c.mock.method(ItemRolls.prototype, "rollDamage", () => {
        throw Error();
      });
    }
    if (mode === "平局获胜") totals = [15, 15];
    if (mode === "无骰") c.mock.method(ItemRolls.prototype, "rollDamage", () => null);
    const r = await M.startSunder(u, t);
    a.ok(r.success, r.summary);
    if (mode === "多把武器") a.deepEqual([r.weaponName, r.itemName], ["增强", "大剑"]);
    if (mode === "委托") a.equal(req.value, 8);
    if (mode === "无GM") a.equal(r.itemState, "no-gm");
    if (["无HP", "伤害失败"].includes(mode)) a.equal(r.itemState, null);
  });
test("绊摔·已俯卧和无活动GM", async () => {
  v.system.attributes.conditions.prone = true;
  const r = await M.startTrip(u, t);
  a.equal(r.state, "already");
  totals = [20, 3];
  game.user = { id: "p" };
  game.users.activeGM = null;
  v.testUserPermission = () => false;
  const q = await M.startTrip(u, t);
  a.equal(q.state, "no-gm");
});
test("擒抱伤害·聊天卡与重复点击", async (c) => {
  const warn = c.mock.method(console, "warn", () => {});
  c.mock.method(console, "error", () => {});
  G.installGrappleAutomation();
  G.installGrappleAutomation();
  const render = handlers.renderChatMessageHTML;
  globalThis.grappleRender = render;
  render({}, {});
  a.equal(await G.postOpportunityDamageMessage(null, u), null);
  const m = await G.postOpportunityDamageMessage({ hit: true, damage: 5 }, u);
  const btn = {
      dataset: {},
      addEventListener(_, fn) {
        this.click = () => fn({ preventDefault() {} });
      },
    },
    root = { querySelector: () => btn };
  render({}, root);
  let applied,
    made = 0;
  u.system.attributes.hp = { value: 12, max: 15 };
  u.update = (d) => {
    made++;
    applied = d;
  };
  m.setFlag = (_, k, d) => (m.flags["easy-three-r"][k] = d);
  c.mock.method(globalThis, "fromUuid", async () => ({ actor: u }));
  render(m, [root]);
  await Promise.all([btn.click(), btn.click()]);
  a.equal(made, 1);
  a.equal(applied["system.attributes.hp.value"], 7);
  render(m, root);
  a.equal(btn.textContent, "已应用伤害");
  ChatMessage.create = async () => {
    throw Error();
  };
  a.equal(await G.postOpportunityDamageMessage({ hit: true, damage: 1 }, u), null);
  a.equal(warn.mock.callCount(), 1);
});
test("擒抱伤害·权限、伤害池、治疗与临时生命", async (c) => {
  await a.rejects(G.applyGrappleOpportunityDamage(null, {}));
  game.user.isGM = false;
  u.testUserPermission = () => false;
  await a.rejects(G.applyGrappleOpportunityDamage(u, {}));
  game.user.isGM = true;
  let result, pool;
  u.update = (d) => (result = d);
  u.updateDamageReductionPoolItems = (d) => (pool = d);
  u.system.attributes.hp = { max: 10, value: 9, nonlethal: 2 };
  c.mock.method(qa.ActorDamageHelper, "calculateDamageToActor", () => ({
    damage: -4,
    damagePoolPossibleReductionsUpdate: [1],
  }));
  await G.applyGrappleOpportunityDamage(u, { damageEntries: [{}] });
  a.deepEqual(pool, [1]);
  a.equal(result["system.attributes.hp.value"], 10);
  a.equal(result["system.attributes.hp.nonlethal"], 0);
});
import { opportunityState, hasCombatReflexes } from "../scripts/automation/movement-opportunities.js";
test("借机计数·反射专长、原生计数、旧轮与损坏标记", () => {
  a.equal(opportunityState(null).remaining, 1);
  for (const f of [
    { name: "战斗反射" },
    { originalName: "Combat Reflexes" },
    { system: { customTag: "combatReflexes" } },
    { system: { customTag: "combat-reflexes" } },
  ]) {
    u.items = [{ ...f, type: "feat" }];
    a.ok(hasCombatReflexes(u));
    u.items[0].getFlag = () => true;
    a.ok(!hasCombatReflexes(u));
    delete u.items[0].getFlag;
  }
  u.system.abilities = { dex: { mod: 4 } };
  const c = { tokenId: "t", actor: u, flags: { D35E: { aaoCount: 3, usedAaoCount: 2 } } };
  game.combat = { id: "c", round: 2, combatants: [{ tokenId: "t", actor: v }, c] };
  u.getFlag = () => ({ combatId: "c", round: 2, counts: { default: 4 } });
  a.equal(opportunityState(u).remaining, 1);
  a.equal(opportunityState(u, "t").remaining, 3);
  game.combat.round = 3;
  delete u.system.abilities;
  delete c.flags;
  c.getFlag = (_, k) => (k === "aaoCount" ? 4 : undefined);
  a.equal(opportunityState(u).remaining, 4);
  u.getFlag = () => {
    throw Error();
  };
  a.equal(opportunityState(u).used, 0);
});
for (const mode of [
  "无可用攻击",
  "次数用完",
  "回执失败",
  "手动提示失败",
  "提示失败",
  "发动异常",
  "标记异常",
  "保留旧计数",
  "拒绝",
  "撤销",
  "传送",
])
  test("移动借机链·" + mode, async (c) => {
    installMovementOpportunities();
    handlers.canvasTearDown();
    const w = arm(u);
    const d = t.document;
    d.object = t;
    d.disposition = -1;
    opts.attackerToken.document.disposition = 1;
    game.users.filter = (f) => [game.user, { id: "p" }].filter(f);
    game.combat = { id: "C", round: 1, turn: 0, started: true, combatants: [] };
    globalThis.CONFIG = { Token: { movement: { actions: { tp: { teleport: true } } } } };
    d.getFlag = () => null;
    w.name = "<Bite>";
    const broken = mode.endsWith("提示失败");
    if (broken) {
      c.mock.method(console, "error", () => {});
      ChatMessage.create = async () => {
        throw Error("chat");
      };
    }
    if (mode === "无可用攻击" || mode === "手动提示失败")
      u.items = [{ type: "weapon", system: { equipped: true }, actor: u }];
    if (mode === "次数用完")
      u.getFlag = () => ({ combatId: "C", round: 1, counts: { [opts.attackerToken.id]: 1 } });
    handlers.moveToken(
      d,
      {
        origin: { x: 100, y: 0 },
        passed: { waypoints: [{ x: 200, y: 0, action: mode === "传送" ? "tp" : "walk" }] },
      },
      { isUndo: mode === "撤销" },
    );
    await new Promise((r) => setImmediate(r));
    if (broken) {
      a.equal(console.error.mock.callCount(), 1);
      return;
    }
    if (["传送", "撤销", "次数用完"].includes(mode)) {
      a.equal(notes.length, 0);
      return;
    }
    if (mode === "无可用攻击") {
      a.match(notes[0].content, /手动/);
      return;
    }
    const msg = notes[0],
      btn = {
        dataset: {},
        getAttribute: () => w.id,
        addEventListener(k, f) {
          this.click = () => f({ preventDefault() {} });
        },
      };
    const root = { querySelectorAll: () => [btn] };
    handlers.renderChatMessageHTML({}, root);
    handlers.renderChatMessageHTML(msg, [root]);
    game.user = { id: "p", targets: new Set([{ setTarget: async () => {} }]) };
    game.combat.combatants = [];
    let saved;
    u.testUserPermission = () => mode !== "拒绝";
    u.setFlag = async (_, k, d) => (saved = d);
    u.getFlag = () => ({ combatId: "C", round: 1, counts: { other: 2 } });
    if (mode === "回执失败") {
      c.mock.method(console, "warn", () => {});
      msg.setFlag = async () => {
        throw Error("chat");
      };
      u.setFlag = async () => {
        throw Error("flag");
      };
    }
    let reads = 0;
    if (mode === "标记异常")
      u.getFlag = () => {
        if (++reads > 1) throw Error();
      };
    w.use = async () => {
      if (mode === "发动异常") throw Error("roll");
      return { wasRolled: true };
    };
    const log = c.mock.method(console, "error", () => {});
    await btn.click();
    if (mode === "回执失败") {
      a.equal(console.warn.mock.callCount(), 2);
      a.ok(btn.disabled);
      return;
    }
    if (["拒绝", "发动异常"].includes(mode)) {
      a.equal(saved, undefined);
      a.ok(log.mock.callCount());
      a.equal(btn.disabled, false);
    } else {
      a.ok(saved, String(log.mock.calls[0]?.arguments[1]));
      a.equal(saved.counts[opts.attackerToken.id], 1);
      if (mode === "保留旧计数") a.equal(saved.counts.other, 2);
    }
  });
for (const mode of [
  "普通",
  "无单位",
  "移除",
  "低速",
  "轮切换",
  "保存失败",
  "断线",
  "无权限",
  "米",
  "标记刷新",
  "越界",
  "战斗外",
])
  test("移动状态·" + mode, async () => {
    let flag;
    const doc = t.document;
    doc.isOwner = true;
    doc.getFlag = () => flag;
    doc.setFlag = async (_, k, d) => (flag = d);
    Move.installMovement(() => {});
    handlers.canvasTearDown();
    game.combat = { started: true, id: "c", sceneId: "s", round: 1, combatants: [{ tokenId: doc.id }] };
    globalThis.CONFIG = { Token: { movement: { actions: { tp: { teleport: true } } } } };
    ui.notifications.error = () => {};
    if (mode === "战斗外") {
      game.combat = null;
      a.equal(await Move.resetMovement(doc), false);
      await a.rejects(Move.startStep(doc));
      return;
    }
    if (mode === "无权限") {
      doc.isOwner = false;
      a.equal(await Move.resetMovement(doc), false);
      await a.rejects(Move.startStep(doc));
      return;
    }
    if (mode === "无单位") {
      canvas.scene.grid.units = "";
      await a.rejects(Move.startStep(doc));
      a.equal(Move.movementState(doc).normalLeft, "—");
      return;
    }
    if (mode === "低速") {
      v.system.attributes.speed.land.total = 4;
      await a.rejects(Move.startStep(doc));
      return;
    }
    if (mode === "移除") {
      game.combat.combatants = [];
      a.equal(Move.movementState(doc).tracking, false);
      return;
    }
    if (mode === "保存失败") {
      doc.setFlag = async () => {
        throw Error();
      };
      await a.rejects(Move.startStep(doc));
      a.ok(!Move.movementState(doc).stepping);
      return;
    }
    if (mode === "轮切换") {
      const p = Move.startStep(doc);
      game.combat.round++;
      await a.rejects(p);
      return;
    }
    if (mode === "米") canvas.scene.grid.units = "米";
    const move = {
      passed: { waypoints: [{ action: "walk" }], cost: 0, distance: 0 },
      pending: { cost: 1, distance: 1 },
    };
    a.equal(handlers.preMoveToken(doc, move, {}), undefined);
    await Move.startStep(t);
    if (mode === "米") a.equal(Move.movementState(doc).stepLeft, 1.524);
    await a.rejects(Move.startStep(doc));
    a.equal(handlers.preMoveToken(doc, move, {}), undefined);
    for (const [cost, distance] of [
      [NaN, 1],
      [1, NaN],
      [1, 8],
      [8, 1],
      [1, 0],
    ]) {
      move.pending = { cost, distance };
      a.equal(handlers.preMoveToken(doc, move, {}), false);
    }
    handlers.updateToken(doc, { x: 1 });
    handlers.updateToken(doc, { "flags.easy-three-r.movement.revision": 1 });
    handlers.updateToken(doc, { flags: { "easy-three-r": { movement: flag } } });
    handlers.moveToken(doc, move, { isUndo: true }, game.user);
    handlers.moveToken(doc, move, {}, {});
    handlers.moveToken(doc, move, {}, game.user);
    move.passed.cost = NaN;
    handlers.moveToken(doc, move, {}, game.user);
    if (mode === "断线") {
      move.passed.cost = 1;
      move.passed.distance = 1;
      doc.setFlag = async () => {
        throw Error();
      };
      handlers.moveToken(doc, move, {}, game.user);
      await new Promise((r) => setImmediate(r));
    }
    handlers.deleteCombat();
    a.equal(Move.movementState(null).distance, 0);
  });
test("擒抱伤害卡·失效角色允许重试及名称转义", async (c) => {
  const log = c.mock.method(console, "error", () => {});
  u.name = "<u>";
  const m = await G.postOpportunityDamageMessage({ damage: 3, hit: true, weapon: "<剑>" }, u);
  a.match(m.content, /&lt;剑&gt;/);
  const btn = {
    dataset: {},
    addEventListener(_, f) {
      this.click = () => f({ preventDefault() {} });
    },
  };
  const render = globalThis.grappleRender;
  render(m, { querySelector: () => btn });
  globalThis.fromUuid = undefined;
  game.actors = new Map();
  await btn.click();
  a.ok(log.mock.callCount());
  a.equal(btn.disabled, false);
});

test("移动借机·场景卸载时捕获威胁计算异常", (c) => {
  installMovementOpportunities();
  handlers.canvasTearDown();
  const log = c.mock.method(console, "error", () => {});
  game.combat = { id: "x", round: 2, started: true };
  arm(u);
  const doc = t.document;
  doc.object = t;
  doc.disposition = -1;
  doc.getFlag = () => null;
  opts.attackerToken.document.disposition = 1;
  opts.attackerToken.checkCollision = () => {
    throw Error("scene");
  };
  CONFIG.Token = { movement: { actions: {} } };
  handlers.moveToken(doc, { origin: { x: 100, y: 0 }, passed: { waypoints: [{ x: 200, y: 0 }] } }, {});
  a.equal(log.mock.callCount(), 1);
  a.equal(notes.length, 0);
});
test("移动·写入失败不阻塞后续重置", async () => {
  Move.installMovement(() => {});
  handlers.canvasTearDown();
  const doc = t.document;
  doc.isOwner = true;
  doc.getFlag = () => null;
  let count = 0;
  doc.setFlag = async () => {
    if (++count === 1) throw Error("write");
  };
  game.combat = { started: true, id: "x", sceneId: "s", round: 1, combatants: [{ tokenId: doc.id }] };
  const results = await Promise.allSettled([Move.resetMovement(doc), Move.resetMovement(doc)]);
  a.deepEqual(
    results.map((r) => r.status),
    ["rejected", "fulfilled"],
  );
});
test("移动·传送、用户权限与缺字段", () => {
  Move.installMovement(() => {});
  const doc = t.document;
  game.combat = { started: true, id: "c", sceneId: "s", round: 1, combatants: [{ tokenId: doc.id }] };
  CONFIG.Token = { movement: { actions: { tp: { teleport: true } } } };
  const m = { passed: { waypoints: [{ action: "tp" }] } };
  doc.isOwner = false;
  handlers.moveToken(doc, m, {}, game.user);
  doc.isOwner = true;
  handlers.moveToken(doc, m, {}, game.user);
  a.equal(handlers.preMoveToken(doc, m, {}), undefined);
  a.equal(handlers.preMoveToken(doc, m, { isUndo: true }), undefined);
  doc.getFlag = () => ({ turn: "c:1", mode: "step", distance: 0, cost: 0 });
  canvas.scene.grid.units = undefined;
  a.equal(Move.movementState(doc).stepLeft, 0);
  handlers.updateToken(doc, { "flags.easy-three-r.movement": {} });
  handlers.canvasTearDown();
});

for (const mode of ["缺失伤者HP", "不完整HP", "非法伤害", "减免为零", "无所有权"])
  test("伤害写入校验·" + mode, async (c) => {
    const seen = [];
    u.update = (d) => seen.push(d);
    if (mode !== "缺失伤者HP")
      u.system.attributes.hp = mode === "不完整HP" ? { value: 20 } : { value: 9, max: 12 };
    if (mode === "无所有权") {
      game.user.isGM = false;
      u.testUserPermission = () => false;
    }
    if (mode === "减免为零") {
      c.mock.method(qa.ActorDamageHelper, "calculateDamageToActor", () => ({ damage: 0 }));
      await G.applyGrappleOpportunityDamage(u, { damage: 3, damageEntries: [{}] });
      a.equal(seen[0]["system.attributes.hp.value"], 9);
      return;
    }
    await a.rejects(G.applyGrappleOpportunityDamage(u, { damage: mode === "非法伤害" ? Infinity : 5 }));
    a.equal(seen.length, 0);
  });
test("擒抱·空修正、平局重掷与未选技能", async (c) => {
  u.items.push({ type: "feat", getFlag: () => true });
  u.items.unshift({ type: "feat", getFlag: () => true });
  delete u.system.attributes.cmb;
  delete v.system.attributes.cmb;
  totals = [13, 13, 17, 10];
  const r = await G.startGrapple(u, t);
  a.match(r.summary, /重掷/);
  u.rollGrapple = async () => ({ total: 10 });
  delete v.name;
  v.system.attributes.cmd = { total: 12 };
  a.equal((await G.rollGrappleAction(u, { actor: v })).targetName, "目标");
  a.deepEqual(G.threateningWeapons({}, t), []);
  const special = c.mock.method(qa.ItemCombatChangesHelper, "getAllSelectedCombatChangesForRoll", () => null);
  await G.addCombatChanges(u, "grapple", {});
  a.equal(special.mock.callCount(), 1);
  const w = arm(v);
  v.items.push({ ...w }, { ...w, system: { ...w.system, attackBonus: 4 } });
  a.equal(G.threateningWeapons(t, opts.attackerToken).length, 3);
});
test("擒抱与战技·任一方无结果暂停", async () => {
  for (const fn of [startGrapple, M.startTrip]) {
    delete u.system.attributes.cmb;
    totals = [undefined, 1];
    a.ok((await fn(u, t)).pending);
  }
});
for (const win of [true, false])
  for (const id of ["Disarm", "Sunder"])
    test("战技装备变动·" + id + " " + win, async (c) => {
      if (!win) totals = [10, 17];
      u.items = u.items.filter((i) => i.type === "attack");
      v.system.attributes.conditions.stunned = true;
      v.items.push({ name: "精通卸除武器", type: "feat" });
      const original = Roll35e.prototype.roll;
      c.mock.method(Roll35e.prototype, "roll", async function (...args) {
        v.items = v.items.filter((i) => i.type !== "weapon");
        u.items = [];
        return original.apply(this, args);
      });
      const r = await M["start" + id](u, t);
      a.equal(r.itemName, null);
      a.equal(r.success, win);
      if (id === "Disarm" && !win) a.match(r.summary, /精通卸除/);
    });
test("战技·装备筛选、未选条目、无伤害总值", async (c) => {
  const attack = u.items.at(-1);
  attack.getFlag = () => false;
  held.getFlag = () => false;
  v.items.push({ ...held, name: "小剑" }, { ...held, getFlag: () => true });
  u.items.push({ ...attack, name: "短剑" }, { ...attack, getFlag: () => true });
  c.mock.method(ItemRolls.prototype, "rollDamage", () => [{}]);
  const r = await M.startSunder(u, t);
  a.equal(r.damageTotal, null);
  a.equal(r.itemState, null);
  v.items = undefined;
  a.ok((await M.startSunder(u, t)).pending);
  u.items = undefined;
  v.items = [held];
  a.ok((await M.startSunder(u, t)).pending);
});
test("擒抱伤害卡·旧标记、非Error失败与恢复", async (c) => {
  c.mock.method(console, "error", () => {});
  const btn = {
    dataset: {},
    addEventListener(_, f) {
      this.click = () => f({ preventDefault() {} });
    },
  };
  const msg = { getFlag: () => ({ actorUuid: "a", damage: 3 }) };
  globalThis.grappleRender(msg, { querySelector: () => btn });
  u.documentName = "Actor";
  u.system.attributes.hp = { value: 10, max: 10 };
  u.update = () => {
    throw "write";
  };
  globalThis.fromUuid = async () => u;
  let warn;
  ui.notifications.warn = (s) => (warn = s);
  await btn.click();
  a.equal(warn, "write");
});
test("原生使用·扣次、延迟骰与取消", async () => {
  const item = { name: "药", type: "consumable", system: {}, charges: 3, id: "i" };
  u.items.get = () => item;
  Hooks.off = (k) => delete handlers[k];
  for (const [use, state] of [
    [
      () => {
        item.charges--;
      },
      "performed",
    ],
    [() => ({ roll: Promise.resolve({ rolled: true }) }), "performed"],
    [() => ({ roll: false }), "cancelled"],
  ]) {
    item.use = use;
    a.equal((await useNative(u, null, "i", {}, {})).state, state);
  }
});
test("移动·旧版标记、空版本和更新钩子", async () => {
  Move.installMovement(() => {});
  handlers.canvasTearDown();
  const doc = t.document;
  game.combat = { id: "legacy", round: 2, started: true, sceneId: "s", combatants: [{ tokenId: doc.id }] };
  let flag = { turn: "legacy:2", distance: 0, cost: 0, mode: "normal" };
  doc.isOwner = true;
  doc.getFlag = () => flag;
  doc.setFlag = async () => {};
  const clear = () => handlers.updateToken(doc, { "flags.easy-three-r.movement": true });
  await Move.startStep(doc);
  clear();
  a.ok(Move.movementState(doc).stepping);
  flag.revision = 3;
  clear();
  delete flag.revision;
  await Move.resetMovement(doc);
  flag.revision = 5;
  clear();
  delete flag.revision;
  handlers.moveToken(doc, { passed: { waypoints: [], distance: 1, cost: 1 } }, {}, game.user);
  await new Promise((r) => setImmediate(r));
  flag = { turn: "legacy:2", distance: 0, cost: 0, mode: "step", revision: 7 };
  clear();
  canvas.scene.grid.units = "unknown";
  a.equal(
    handlers.preMoveToken(
      doc,
      { passed: { waypoints: [], distance: 0, cost: 0 }, pending: { cost: 0, distance: 1 } },
      {},
    ),
    false,
  );
  handlers.canvasTearDown();
});
test("借机提示·角色与棋子名称缺失、标记回退、战斗终止", async (c) => {
  installMovementOpportunities();
  handlers.canvasTearDown();
  const w = arm(u),
    doc = t.document;
  doc.object = t;
  doc.disposition = -1;
  opts.attackerToken.document.disposition = 1;
  game.combat = { id: "C", round: 1, turn: 1, started: true, combatants: [] };
  CONFIG.Token = { movement: { actions: {} } };
  doc.getFlag = () => null;
  delete t.name;
  delete t.id;
  delete v.name;
  delete doc.name;
  doc.actor = { uuid: v.uuid };
  delete v.uuid;
  const movement = { origin: { x: 100, y: 0 }, passed: { waypoints: [{ x: 200, y: 0 }] } };
  handlers.moveToken(doc, movement, {});
  a.equal(notes.length, 1);
  a.match(notes[0].content, /移动者/);
  const data = notes[0].flags["easy-three-r"].aooPrompt,
    msg = { getFlag: () => data };
  const btn = {
    dataset: {},
    getAttribute: () => w.id,
    addEventListener(_, f) {
      this.click = () => f({ preventDefault() {} });
    },
  };
  const render = handlers.renderChatMessageHTML;
  render({}, {});
  render(msg, { querySelectorAll: () => [btn] });
  v.uuid = doc.actor.uuid;
  t.id = doc.id;
  u.getFlag = () => ({ combatId: "C", round: 1 });
  game.user.targets = null;
  t.setTarget = () => {};
  const log = c.mock.method(console, "error", () => {});
  const tokens = canvas.tokens.placeables;
  delete canvas.tokens.placeables;
  await btn.click();
  canvas.tokens.placeables = tokens;
  a.match(log.mock.calls[0].arguments[1].message, /Token/);
  w.use = async () => {
    throw "failed";
  };
  await btn.click();
  a.equal(log.mock.calls.at(-1).arguments[1], "failed");
  a.equal(btn.disabled, false);
  let counts;
  w.use = async () => ({ wasRolled: true });
  u.setFlag = async (_, k, d) => {
    counts = d.counts;
  };
  await btn.click();
  a.deepEqual(Object.values(counts), [1]);
  btn.dataset = {};
  render(msg, { querySelectorAll: () => [btn] });
  w.use = async () => {
    game.combat = null;
    return { wasRolled: true };
  };
  await btn.click();
  a.equal(game.combat, null);
  a.equal(btn.disabled, true);
});

test("擒抱·非法非致命伤不写减免池与生命值", async (c) => {
  a.equal(G.hasImprovedGrapple({ items: [{ type: "attack" }] }), false);
  u.system.attributes.hp = { value: 10, max: 10 };
  const writes = [];
  u.update = u.updateDamageReductionPoolItems = (x) => writes.push(x);
  c.mock.method(qa.ActorDamageHelper, "calculateDamageToActor", () => ({
    damage: 0,
    nonLethalDamage: Infinity,
    damagePoolPossibleReductionsUpdate: [1],
  }));
  await a.rejects(G.applyGrappleOpportunityDamage(u, { damageEntries: [{}] }), /无效/);
  a.deepEqual(writes, []);
});
test("战技·重复安装不增加监听", async () => {
  await M.installManeuverAutomation();
  const h = handlers.renderChatMessageHTML;
  await M.installManeuverAutomation();
  a.equal(handlers.renderChatMessageHTML, h);
});
test("移动·并行写入时前次失败保留后次缓存", async () => {
  Move.installMovement(() => {});
  handlers.canvasTearDown();
  const doc = t.document;
  game.combat = { id: "race", round: 1, started: true, sceneId: "s", combatants: [{ tokenId: doc.id }] };
  doc.isOwner = true;
  doc.getFlag = () => null;
  let calls = 0;
  doc.setFlag = async () => {
    if (!calls++) throw Error("conflict");
  };
  const first = Move.resetMovement(doc),
    second = Move.resetMovement(doc);
  await a.rejects(first, /conflict/);
  a.equal(await second, true);
  a.equal(Move.movementState(doc).revision, 2);
});
test("移动·最后一次写入失败回滚快步", async () => {
  Move.installMovement(() => {});
  handlers.canvasTearDown();
  const doc = t.document;
  game.combat = { id: "rollback", round: 1, started: true, sceneId: "s", combatants: [{ tokenId: doc.id }] };
  doc.isOwner = true;
  doc.getFlag = () => null;
  doc.setFlag = async () => {
    throw Error("offline");
  };
  await a.rejects(Move.startStep(doc), /offline/);
  a.equal(Move.movementState(doc).stepping, false);
});
for (const [title, fn] of [
  ["擒抱", startGrapple],
  ["绊摔", M.startTrip],
]) {
  for (const invalid of [" ", null, false])
    test(title + "·无效对抗结果 " + JSON.stringify(invalid), async () => {
      totals = [12, invalid];
      const res = await fn(u, t);
      a.equal(res.stage, "check");
      a.equal(res.pending, true);
    });
  test(title + "·借机伤害明细不完整则停止", async (c) => {
    u.items = [];
    v.items = [];
    arm(v);
    u.system.attributes.ac.normal = { total: 10 };
    hit = 16;
    c.mock.method(ItemRolls.prototype, "rollDamage", () => [{ roll: { total: 8 } }, {}]);
    const r = await fn(u, t);
    a.equal(r.stage, "aoo");
    a.equal(r.pending, true);
    a.match(r.summary, /伤害/);
    a.equal(notes.length, 0);
  });
}
test("破武·非有限伤害不扣物品生命", async (c) => {
  c.mock.method(ItemRolls.prototype, "rollDamage", () => [{ roll: { total: Infinity } }]);
  let called = false;
  held.update = () => {
    called = true;
  };
  const r = await M.startSunder(u, t);
  a.equal(called, false);
  a.equal(r.itemState, null);
  a.match(r.summary, /手动结算/);
});
test("接触攻击·空白AC不能当作零，合法零点保留", async () => {
  hit = "0";
  v.system.attributes.ac.touch.total = " ";
  a.equal((await G.rollTouchAttack(u, v)).hit, null);
  v.system.attributes.ac.touch.total = 0;
  a.equal((await G.rollTouchAttack(u, v)).hit, true);
});

for (const [label, fn] of [["擒抱", startGrapple], ["绊摔", M.startTrip], ["卸武", M.startDisarm], ["破武", M.startSunder]]) {
  for (const reason of ["30尺", "墙壁", "高差", "触及异常", "同格"]) {
    test("实机·" + label + "·" + reason + "时不掷骰或写入", async c => {
      if (reason === "30尺") t.x = 600;
      if (reason === "同格") t.x = 0;
      if (reason === "墙壁") opts.attackerToken.checkCollision = (_, { type }) => type === "move";
      if (reason === "高差") t.document.elevation = 10;
      if (reason === "触及异常") u.system.traits.reach = "?";
      const rolls = c.mock.method(ItemRolls.prototype, "rollAttack");
      const result = await fn(u, t, opts);
      a.equal(result.pending, true);
      a.equal(result.stage, "range");
      a.equal(rolls.mock.callCount(), 0);
      a.deepEqual(totals, [21, 12]);
      a.deepEqual(v.system.attributes.conditions, {});
      a.equal(held.system.hp.value, 15);
      a.equal(notes.length, 0);
    });
  }
}
for (const squares of [1, 2, 3]) {
  test("破武·长触及武器距离 " + squares, async () => {
    u.items.at(-1).system.originalWeaponProperties = { rch: true };
    t.x = squares * 100;
    const result = await M.startSunder(u, t, opts);
    a.equal(result.stage, squares === 2 ? "check" : "range");
    a.equal(held.system.hp.value, squares === 2 ? 8 : 15);
  });
}
test("擒抱·大体型以最近占格测量并检查视线", async () => {
  t.x = 300;
  opts.attackerToken.w = 200;
  u.system.traits.reach = 10;
  opts.attackerToken.checkCollision = (_, {type}) => type === "sight";
  a.equal((await startGrapple(u, t, opts)).stage, "range");
  opts.attackerToken.checkCollision = () => false;
  a.equal((await startGrapple(u, t, opts)).success, true);
});
for (const [label, fn] of [["擒抱", startGrapple], ["绊摔", M.startTrip]]) {
  test(label + "·己方触及合法但对方触及未知时暂停借机判定", async () => {
    u.items = [];
    arm(v);
    v.system.traits.reach = "?";
    delete t.name;
    const result = await fn(u, t, opts);
    a.equal(result.stage, "aoo");
    a.equal(result.pending, true);
    a.match(result.summary, /触及距离未记录/);
  });
}
