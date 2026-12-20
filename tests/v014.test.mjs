import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import { registerHooks } from "node:module";
import * as V from "../scripts/automation/visibility.js";
import * as C from "../scripts/automation/combat-conditions.js";
import * as F from "../scripts/automation/formula-compat.js";
import * as S from "../scripts/automation/sneak-attack.js";
import { MODULE_ID as M } from "../scripts/constants.js";
const hooks = {},
  messages = [],
  warnings = [],
  sent = [],
  writes = [];
let receive,
  gm,
  second,
  player,
  hero,
  enemy,
  left,
  right,
  approve,
  docs,
  sequence = 0;
const flags = (i) => i.flags[M],
  cond = (i) => i.system.attributes.conditions;
const fail = () => {
  throw Error("test");
};
class ActorPF {
  constructor(id) {
    this.id = id;
    this.name = id;
    this.uuid = "Actor." + id;
    this.documentName = "Actor";
    this.items = [];
    this.items.get = (id) => this.items.find((i) => i.id === id);
    this.system = {
      attributes: { conditions: {}, ac: { normal: { total: 16 }, flatFooted: { total: 12 } } },
    };
  }
  testUserPermission(u) {
    return u.isGM || this === hero;
  }
  update(o) {
    writes.push(o);
    for (const [k, v] of Object.entries(o)) cond(this)[k.split(".").at(-1)] = v;
  }
  createEmbeddedDocuments(type, [i]) {
    i.parent = this;
    i.id = String(++sequence);
    i.update = (o) => Object.entries(o).forEach(([k, v]) => (flags(i)[k.split(".").at(-1)] = v));
    this.items.push(i);
    return [i];
  }
  deleteEmbeddedDocuments(type, ids) {
    for (const id of ids)
      this.items.splice(
        this.items.findIndex((i) => i.id === id),
        1,
      );
  }
  rollDefenseDialog(o) {
    return o;
  }
  rollSavingThrow() {
    return { total: 10 };
  }
}
class ItemUse {
  constructor(i) {
    this.item = i;
  }
  useSpell(ev) {
    return ev ? ev() : true;
  }
  rollAttack(f, form, i, actor, d) {
    return d;
  }
}
class ChatAttack {
  addAttack(o) {
    this.attack = {};
    return o;
  }
}
class ItemRolls {
  rollDamage(o) {
    return o;
  }
}
class Roll35e {
  constructor(v, d) {
    this.total = Number(v);
  }
  evaluateSync() {
    return this;
  }
}
globalThis.vMocks = { ActorPF, ItemUse, ChatAttack, ItemRolls, Roll35e };
registerHooks({
  resolve(s, c, n) {
    return s.includes("/systems/D35E/")
      ? {
          shortCircuit: true,
          url: "data:text/javascript,export const {ActorPF,ItemUse,ChatAttack,ItemRolls,Roll35e}=globalThis.vMocks",
        }
      : n(s, c);
  },
});
globalThis.Hooks = {
  on(k, f) {
    hooks[k] = f;
    return f;
  },
  off(k) {
    delete hooks[k];
  },
};
globalThis.game = {
  socket: {
    on(k, f) {
      receive = f;
    },
    emit(k, d) {
      sent.push(d);
    },
  },
};
globalThis.foundry = {
  utils: { deepClone: structuredClone, duplicate: structuredClone, randomID: () => String(++sequence) },
  applications: { api: { DialogV2: { confirm: () => approve() } } },
};
globalThis.CONST = { GRID_TYPES: { SQUARE: 1 } };
globalThis.ui = { notifications: { info: (x) => warnings.push(x), warn: (x) => warnings.push(x) } };
globalThis.ChatMessage = { create: (o) => messages.push(o) };
const token = (actor, x) => ({
  id: "t" + actor.id,
  actor,
  x,
  y: 0,
  w: 100,
  h: 100,
  center: { x: x + 50, y: 50 },
  checkCollision: () => false,
  isVisible: true,
});
const spell = (name, actor = hero) => ({
  id: "s",
  uuid: "Item.s",
  name,
  type: "spell",
  actor,
  system: { clOffset: 2 },
});
const cast = (name, ev) => new ItemUse(spell(name)).useSpell(ev);
const area = (kind = "fog", t = "circle") => ({
  id: "doc",
  t,
  x: 50,
  y: 50,
  width: 10,
  distance: 10,
  direction: 360,
  angle: 90,
  flags: { [M]: { visibilityArea: { kind } } },
  update: (o) => writes.push(o),
});
beforeEach((t) => {
  for (const list of [messages, warnings, sent, writes]) list.length = 0;
  gm = { id: "g", isGM: true };
  second = { id: "g2", isGM: true };
  player = { id: "p", active: true, name: "PL" };
  const users = [gm, second, player];
  users.get = (id) => users.find((x) => x.id === id);
  users.activeGM = gm;
  hero = new ActorPF("a");
  enemy = new ActorPF("b");
  left = token(hero, 0);
  right = token(enemy, 100);
  Object.assign(game, { user: gm, users, time: { worldTime: 100 }, i18n: { localize: (x) => x } });
  globalThis.fromUuid = (id) => [hero, enemy].find((x) => x.uuid === id);
  docs = [];
  Object.defineProperty(docs, "contents", {
    get() {
      return this;
    },
  });
  docs.get = (id) => docs.find((x) => x.id === id);
  globalThis.canvas = {
    grid: { size: 100 },
    dimensions: { size: 100, distance: 5 },
    tokens: { placeables: [left, right] },
    scene: {
      id: "map",
      grid: { units: "ft", type: 1, distance: 5 },
      templates: docs,
      deleteEmbeddedDocuments: (k, ids) => writes.push(ids),
    },
  };
  approve = () => true;
  t.mock.method(console, "warn", (...args) => warnings.push(args));
  t.mock.method(console, "error", (...args) => warnings.push(args));
});
for (let i = 0; i < 2; i++) {
  await V.installVisibilityAutomation();
  await C.installTacticalRules();
  await F.installFormulaCompatibility();
}

const seconds = [60, 6, 60, 60, 6, 6, 6, 600, 600, 60, 60, 60, 6, 60, 600, 86400, 600, 60, 60, 6, 6];
for (const [i, d] of V.VISIBILITY_SPELLS.entries())
  test("视觉法术·" + d.name, async () => {
    for (const name of d.aliases) a.equal(V.findVisibilitySpell(spell(name)), d);
    a.equal(V.visibilityDuration(d.id), seconds[i]);
    gm.targets = [right, right, {}];
    const doc = area();
    docs.push(doc);
    await cast(d.name, () => {
      hooks.createMeasuredTemplate(doc, {}, gm.id);
      return { wasRolled: true };
    });
    a.equal(messages.length, 1);
    a.match(messages[0].content, new RegExp(d.name));
    a.deepEqual(messages[0].whisper, ["g", "g2"]);
    if (d.kind === "area") {
      a.equal(writes.length, 1);
      a.equal(writes[0]["flags." + M + ".visibilityArea"].expiresAt, 100 + seconds[i] * 2);
    } else if (d.kind !== "purge") {
      const actor = d.target === "self" ? hero : enemy;
      a.equal(flags(actor.items[0]).spellId, d.id);
      if (d.condition) a.equal(cond(actor).invisible, true);
      if (d.detection) a.ok(V.hasVisibilityDetection(actor, d.detection));
      if (d.outlined) a.ok(V.isOutlined(actor));
    }
  });
test("视觉法术·中英文合并、空值与原名", async () => {
  a.equal(V.findVisibilitySpell(spell("高等隐形术Greater Invisibility")).id, "greater-invisibility");
  a.equal(
    V.findVisibilitySpell({ type: "spell", flags: { D35E: { originalName: "Darkness" } } }).id,
    "darkness",
  );
  a.equal(V.findVisibilitySpell(spell("Fireball")), null);
  a.equal(V.findVisibilitySpell({}), null);
  a.equal(V.visibilityDuration("x"), 0);
  a.equal(V.visibilityDuration("darkness", -1), 0);
  await a.rejects(V.applyVisibilityEffect(null));
  await a.rejects(V.applyVisibilityEffect(hero, "?"));
  a.equal(await V.removeInvisibility(null), 0);
  const b = await V.applyVisibilityEffect(hero, "invisibility", { cl: NaN });
  a.equal(flags(b).cl, 1);
  a.equal(await V.removeInvisibility(hero), 1);
  a.equal(cond(hero).invisible, false);
});
test("多GM·副GM与PL收到广播不写，主GM同时收到停用与删除只清一次", async () => {
  const b = await V.applyVisibilityEffect(hero, "invisibility");
  b.system.active = false;
  for (game.user of [second, player]) await hooks.deleteItem(b, {}, player.id);
  a.equal(writes.length, 1);
  game.user = gm;
  await Promise.all([
    hooks.updateItem(b, { system: { active: false } }, {}, player.id),
    hooks.deleteItem(b, {}, player.id),
  ]);
  a.equal(writes.length, 2);
  a.equal(cond(hero).invisible, false);
  await hooks.updateItem(b, { "system.active": false }, {}, player.id);
  a.equal(writes.length, 2);
});
test("多GM·交接后仅新GM写，无GM时归发起人", async () => {
  const b = await V.applyVisibilityEffect(hero, "invisibility");
  game.users.activeGM = second;
  await hooks.deleteItem(b, {}, player.id);
  a.equal(writes.length, 1);
  game.user = second;
  await hooks.deleteItem(b, {}, player.id);
  a.equal(writes.length, 2);
  game.users.activeGM = null;
  game.user = player;
  cond(hero).invisible = true;
  await hooks.deleteItem(b, {}, gm.id);
  a.ok(cond(hero).invisible);
  await hooks.deleteItem(b, {}, player.id);
  a.equal(cond(hero).invisible, false);
});
test("状态·多来源、手工状态、仍启用、权限不足与异常", async () => {
  await hooks.deleteItem({});
  await hooks.deleteItem({ parent: hero });
  await hooks.updateItem({}, {});
  a.equal(await V.releaseConditionForBuff(null), false);
  cond(hero).invisible = true;
  for (const n of ["invisibility", "greater-invisibility"]) {
    const b = await V.applyVisibilityEffect(hero, n);
    a.equal(flags(b).conditionApplied, false);
  }
  hero.items.splice(0);
  cond(hero).invisible = false;
  const b = await V.applyVisibilityEffect(hero, "invisibility");
  a.equal(await V.releaseConditionForBuff(b, { deactivated: true }), false);
  const c = await V.applyVisibilityEffect(hero, "greater-invisibility");
  a.ok(flags(c).conditionApplied);
  a.equal(await V.releaseConditionForBuff(b), false);
  hero.testUserPermission = () => false;
  a.equal(await V.releaseConditionForBuff(c), false);
  hero.testUserPermission = () => true;
  hero.items.splice(0);
  hero.update = fail;
  a.equal(await V.releaseConditionForBuff(b), false);
  hero.items.push(b);
  hero.deleteEmbeddedDocuments = fail;
  await V.removeInvisibility(hero);
  a.equal(warnings.length, 3);
  hero.createEmbeddedDocuments = () => [];
  a.equal(await V.applyVisibilityEffect(hero, "swift-invisibility"), undefined);
});
test("攻击·仅普通隐形在非重击时破除", async () => {
  const c = new ChatAttack();
  await c.addAttack();
  c.item = { actor: hero };
  await V.applyVisibilityEffect(hero, "greater-invisibility");
  await c.addAttack();
  await V.applyVisibilityEffect(hero, "invisibility");
  await c.addAttack({ critical: true });
  a.equal(hero.items.length, 2);
  await c.addAttack();
  a.equal(hero.items.length, 1);
  await V.applyVisibilityEffect(hero, "invisibility");
  hero.deleteEmbeddedDocuments = fail;
  await c.addAttack();
  a.equal(warnings.length, 2);
});
for (const mode of [
  "成功",
  "换GM",
  "换场景",
  "拒绝",
  "异常",
  "假物品",
  "假目标",
  "无目标",
  "重复",
  "错误场景",
  "超限",
  "错误类型",
  "区域",
  "过期模板",
])
  test("PL视觉委托·" + mode, async () => {
    game.user = player;
    player.targets = [right];
    const isArea = ["区域", "过期模板"].includes(mode);
    const item = spell(isArea ? "Darkness" : "Invisibility");
    hero.items.push(item);
    const doc = area();
    doc.flags[M] = { preparedSpellUuid: item.uuid };
    docs.push(doc);
    await new ItemUse(item).useSpell();
    a.equal(sent.length, 1);
    a.equal(writes.length, 0);
    const d = sent[0];
    d.cl = 999;
    game.user = second;
    await receive(d);
    a.equal(writes.length, 0);
    game.user = gm;
    switch (mode) {
      case "换GM":
        approve = () => {
          game.users.activeGM = second;
          return true;
        };
        break;
      case "换场景":
        approve = () => {
          canvas.scene.id = "x";
          return true;
        };
        break;
      case "拒绝":
        approve = () => false;
        break;
      case "异常":
        approve = fail;
        break;
      case "假物品":
        d.itemId = "bad";
        break;
      case "假目标":
        d.targets = ["foo"];
        break;
      case "无目标":
        d.targets = [];
        item.name = "Glitterdust";
        break;
      case "错误场景":
        d.sceneId = "x";
        break;
      case "超限":
        d.targets = Array(101);
        break;
      case "错误类型":
        d.type = "unknown";
        break;
      case "过期模板":
        flags(doc).visibilityArea = {};
        break;
    }
    await receive(d);
    if (mode === "重复") await receive(d);
    if (["成功", "重复"].includes(mode)) {
      a.equal(flags(enemy.items[0]).cl, 2);
      a.equal(messages.length, 1);
      a.ok(messages[0].whisper.includes("p"));
    } else if (mode === "区域") {
      a.equal(writes.length, 1);
      a.equal(writes[0]["flags." + M + ".visibilityArea"].cl, 2);
    } else a.equal(writes.length, 0);
  });
test("施法·取消、无施法者、异常与无主GM权限", async () => {
  for (const v of [false, undefined, { rolled: false }]) await cast("Invisibility", () => v);
  await a.rejects(cast("Darkness", fail));
  a.ok(!hooks.createMeasuredTemplate);
  await cast("xx");
  await new ItemUse(spell("Darkness", null)).useSpell();
  a.equal(writes.length, 0);
  game.user = player;
  game.users.activeGM = null;
  player.targets = [right, left];
  await cast("Invisibility");
  a.match(messages[0].content, /所有权/);
  a.equal(warnings.length, 1);
  player.targets = [];
  await cast("Glitterdust");
  a.equal(warnings.length, 2);
  await cast("Invisibility");
  a.ok(cond(hero).invisible);
  hero.createEmbeddedDocuments = fail;
  await cast("See Invisibility");
  a.match(messages.at(-1).content, /失败/);
  game.socket.emit = fail;
  game.users.activeGM = gm;
  await cast("See Invisibility");
  a.equal(warnings.length, 4);
});
test("区域·他人模板不劫持、无模板、错误与预放置", async () => {
  const doc = area();
  await cast("Darkness", () => {
    hooks.createMeasuredTemplate(doc, {}, second.id);
    return true;
  });
  a.match(messages[0].content, /未找到/);
  a.equal(writes.length, 0);
  docs.push(doc, { ...doc, flags: { [M]: { preparedSpellUuid: "s" } }, update: fail });
  await cast("Darkness");
  a.match(messages[1].content, /失败/);
  const i = spell("Darkness");
  delete i.uuid;
  await new ItemUse(i).useSpell();
  a.match(messages[2].content, /未找到/);
  canvas.scene.templates = null;
  await cast("Darkness");
  a.match(messages[3].content, /未找到/);
});
test("范围·没有施法者棋子时仅自身", async () => {
  canvas.tokens.placeables = [];
  await cast("Invisibility Sphere");
  a.ok(cond(hero).invisible);
  a.ok(!cond(enemy).invisible);
});
for (const [mode, total] of [
  ["成功", 15],
  ["失败", 5],
  ["无结果", null],
  ["异常", fail],
])
  test("闪光尘·意志" + mode, async () => {
    gm.targets = [right];
    enemy.rollSavingThrow = total === fail ? fail : () => ({ total });
    const i = spell("Glitterdust");
    i.system.save = { dc: 12 };
    await new ItemUse(i).useSpell();
    a.equal(!!cond(enemy).blind, mode === "失败");
    a.match(messages[0].content, mode === "成功" ? /通过/ : mode === "失败" ? /豁免失败/ : /手动/);
  });
test("DC·叠加、非法、缺失与异常", async () => {
  const dc = V.visibilityRuleHelpers.spellSaveDc;
  a.equal(await dc(null), null);
  hero.system.attributes.spells = { spellbooks: { a: { ability: "int", baseDCFormula: 10 } } };
  hero.system.abilities = { int: { mod: 3 } };
  hero.getRollData = () => ({ featSpellDCBonus: 2 });
  const i = { system: { level: 2, slOffset: 1, spellbook: "a", save: { dc: 3 } } };
  a.equal(await dc(i, hero), 15);
  i.system.save.dc = "bad";
  hero.getRollData = () => ({ featSpellDCBonus: "bad" });
  hero.system.attributes.spells.spellbooks.a.baseDCFormula = "bad";
  a.equal(await dc(i, hero), null);
  hero.getRollData = fail;
  a.equal(await dc(i, hero), null);
});
for (const shape of ["circle", "cone", "rect", "ray", "unknown"])
  test("遮挡·" + shape, () => {
    const doc = area("fog", shape);
    docs.push(doc);
    a.equal(V.visibilitySightObstruction(left, right).concealment, shape === "unknown" ? 0 : 0.2);
    doc.x = 2000;
    a.equal(V.visibilitySightObstruction(left, right).blocked, false);
  });
test("遮挡·黑暗、真知、妖火、距离、单位与几何回退", async () => {
  const see = () => V.visibilitySightObstruction(left, right);
  const d = area("darkness");
  docs.push(d);
  a.ok(see().blocked);
  a.equal(S.sight(left, right).value, false);
  flags(d).visibilityArea.spellName = "Darkness";
  a.match(see().reason, /Darkness/);
  await V.applyVisibilityEffect(hero, "true-seeing");
  a.ok(!see().blocked);
  flags(d).visibilityArea.kind = "fog";
  canvas.scene.grid.units = "米";
  a.ok(see().blocked);
  await V.applyVisibilityEffect(enemy, "faerie-fire");
  a.equal(see().concealment, 0);
  enemy.items[0].system.active = false;
  delete canvas.dimensions;
  delete canvas.grid;
  delete canvas.scene.grid;
  delete right.center;
  delete left.center;
  right.x = 200;
  left.width = 1;
  left.height = 1;
  delete d.t;
  d.type = "circle";
  a.ok(see().blocked);
  delete d.type;
  d.shape = "circle";
  d.distance = 0;
  a.ok(!see().blocked);
  d.distance = 10;
  d.y = undefined;
  a.ok(!see().blocked);
  d.y = 50;
  d.x = undefined;
  a.ok(!see().blocked);
  right.x = NaN;
  a.ok(!see().blocked);
  a.ok(!V.visibilitySightObstruction(null, right).blocked);
  a.equal(V.visibilityAreaData({}, null, 1, 6).casterUuid, null);
});
test("区域清理·到期边界、GM选举、永久区域与失败", async () => {
  for (const v of [99, 100, 101, null, "nan"]) {
    const d = area();
    d.id = v + "d";
    flags(d).visibilityArea.expiresAt = v;
    docs.push(d);
  }
  docs.push({}, { ...area(), id: null });
  a.equal(V.visibilityRuleHelpers.activeAreas().length, 3);
  for (game.user of [player, second]) a.equal(await V.cleanupExpiredVisibilityAreas(), 0);
  game.user = gm;
  await hooks.updateWorldTime();
  a.deepEqual(writes, [["99d", "100d"]]);
  canvas.scene.deleteEmbeddedDocuments = fail;
  await hooks.updateWorldTime();
  a.equal(warnings.length, 1);
  canvas.scene.templates = null;
  game.time = null;
  a.equal(await V.cleanupExpiredVisibilityAreas(), 0);
  a.deepEqual(V.visibilityRuleHelpers.activeAreas(), []);
  canvas.scene.templates = [area()];
  a.equal(V.visibilityRuleHelpers.activeAreas().length, 1);
  a.equal(V.visibilityAreaData({}, hero, 1, 10).expiresAt, 10);
});
for (const [input, output] of [
  [null, null],
  ["1d6"],
  ["min(1"],
  ["min(1)+2"],
  [" min(15,(@cl))d6", " (min(15,(@cl)))d6"],
  ["ceil(2) D4", "(ceil(2)) D4"],
])
  test("伤害公式·" + input, () => a.equal(F.normalizeDamageFormula(input), output ?? input));
test("公式·原生数据和备选伤害、复制与失败回退", () => {
  F.normalizeDamageData();
  F.normalizeDamageData({ damage: {} });
  const item = {
    damage: { parts: [["min(2)d6", "fire"], ["1d6"], null, [1]], alternativeParts: [["ceil(1)d8"]] },
  };
  const rolls = new ItemRolls();
  a.deepEqual(rolls.rollDamage(), {});
  rolls.item = { actor: { getRollData: () => ({}) }, system: item };
  a.equal(rolls.rollDamage().data.item.damage.parts[0][0], "(min(2))d6");
  a.equal(item.damage.parts[0][0], "min(2)d6");
  rolls.rollDamage({ data: { item } });
  a.equal(item.damage.alternativeParts[0][0], "(ceil(1))d8");
  rolls.item.actor.getRollData = fail;
  a.deepEqual(rolls.rollDamage(), {});
  a.equal(warnings.length, 1);
});
const weapon = (actionType = "mwak") => ({
  actor: hero,
  hasAttack: true,
  hasDamage: true,
  system: { actionType },
});
test("定位·角色ID、原型同名、控制优先与歧义", () => {
  const proto = { name: hero.name, id: "other", uuid: "Actor.other" };
  a.equal(S.actorToken({ ...proto, id: hero.id }), left);
  a.equal(S.actorToken(proto), left);
  enemy.name = hero.name;
  a.equal(S.actorToken(proto), null);
  right.controlled = true;
  a.equal(S.actorToken(proto), right);
  game.user = player;
  a.equal(S.actorToken(proto), null);
});
test("隐蔽·雾内禁止偷袭、识破隐形与未知单位", async () => {
  docs.push(area());
  hero.system.attributes.sneakAttackDiceTotal = 2;
  a.match(S.evaluateSneak(weapon(), { targetIds: [right.id], flanking: true }).reason, /云雾/);
  docs.pop();
  cond(enemy).invisible = true;
  canvas.scene.grid.units = "?";
  a.equal(S.sight(left, right).value, false);
  await V.applyVisibilityEffect(hero, "see-invisibility");
  a.ok(S.sight(left, right).value);
  await V.applyVisibilityEffect(enemy, "faerie-fire");
  a.ok(S.sight(left, right).value);
  S.deniedDex(left, right);
});
test("战术·近战俯卧、隐形与敏捷丧失不重复叠加", async () => {
  cond(hero).invisible = cond(hero).prone = true;
  const ctx = C.tacticalContext(weapon(), { targetIds: [right.id, "bad"] });
  const chat = new ChatAttack();
  chat.rollData = { threeRTactical: ctx };
  const out = await chat.addAttack({ extraParts: [{ threeRTactical: true }, { part: "1" }] });
  a.deepEqual(
    out.extraParts.map((p) => p.part),
    ["1", "-4", "2", "4"],
  );
  a.equal(chat.attack.threeRTactical.notes.length, 3);
  ctx.hasForm = true;
  ctx.targets[0].targetLostDex = false;
  a.equal(C.prepareTacticalAttack(chat).extraParts.length, 1);
  ctx.targets[0].targetSeeUnknown = true;
  a.equal(C.prepareTacticalAttack(chat).extraParts.length, 0);
  C.finishTacticalAttack({});
  C.finishTacticalAttack(chat, { critical: true });
  delete enemy.system.attributes.ac;
  canvas.tokens.get = () => right;
  a.equal(C.tacticalContext(weapon(), { targetIds: ["b"] }).targets[0].dexLoss, 0);
});
test("战术·盲斗在近战抵消隐形攻击优势，远程不抵消", () => {
  cond(hero).invisible = true;
  enemy.items.push({
    type: "feat",
    name: "盲斗Blind-Fight",
    system: {},
    getFlag() {}
  });
  const melee = C.tacticalContext(weapon("mwak"), { targetIds: [right.id] });
  a.equal(melee.targets[0].targetCannotSeeAttacker, false);
  a.equal(melee.targets[0].dexLoss, 0);
  const ranged = C.tacticalContext(weapon("rwak"), { targetIds: [right.id] });
  a.equal(ranged.targets[0].targetCannotSeeAttacker, true);
});
test("防御·原生俯卧修正、隐形、缺失与无关角色", () => {
  cond(enemy).prone = cond(enemy).invisible = true;
  const ctx = C.tacticalContext(weapon("rsak"), { targetIds: [right.id] });
  const base = { ac: 10 };
  a.equal(C.adjustDefense(enemy, base, ctx).ac, 16);
  a.equal(C.adjustDefense(enemy, { ac: 6, rollModifiers: ["D35E.Prone"] }, ctx).ac, 16);
  game.i18n = null;
  a.equal(C.adjustDefense(enemy, { ac: 6, rollModifiers: ["Prone"] }, ctx).ac, 16);
  a.equal(C.adjustDefense(hero, base, ctx), base);
  ctx.ranged = false;
  ctx.targets[0].attackerCannotSeeTarget = false;
  ctx.targets[0].tokenId = "other";
  a.equal(C.adjustDefense(enemy, base, ctx), base);
  a.equal(C.adjustDefense(enemy, null, ctx), null);
  a.equal(C.adjustDefense(enemy, {}, ctx).ac, undefined);
  canvas.tokens.placeables = [];
  a.equal(C.adjustDefense(enemy, base, ctx), base);
});
test("战术·原生表单、包装表单、回退、时效与异常", async (t) => {
  const use = new ItemUse({});
  a.equal(use.rollAttack(), undefined);
  use.item = weapon("rwak");
  cond(enemy).prone = true;
  const form = { nodeType: 1, 0: {}, querySelector: () => ({ value: right.id + ";" }) };
  const run = (f) => use.rollAttack(false, f, null, hero);
  a.equal(run(form).threeRTactical.targets.length, 1);
  a.ok(run([form]).threeRTactical.hasForm);
  a.equal((await enemy.rollDefenseDialog({ ac: 10 })).ac, 14);
  a.deepEqual(await hero.rollDefenseDialog(), {});
  const bad = {
    get ac() {
      throw Error("ac");
    },
  };
  a.equal(await enemy.rollDefenseDialog(bad), bad);
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 120001);
  a.equal((await enemy.rollDefenseDialog({ ac: 10 })).ac, 10);
  a.equal(run().threeRTactical.targets.length, 0);
  gm.targets = [right];
  a.equal(run().threeRTactical.targets.length, 1);
  canvas.tokens.placeables = [];
  a.equal(run().threeRTactical, null);
  a.equal(C.tacticalContext({}), null);
  a.equal(C.tacticalContext(weapon("special")), null);
});
test("战术·聊天隐藏、错误模板、重复渲染", () => {
  const draw = hooks.renderChatMessageHTML;
  const m = {
    isContentVisible: true,
    flags: { D35E: { template: "systems/D35E/templates/chat/attack-roll.html" } },
  };
  const rows = [{ querySelector: () => rows[0].p, append: (p) => (rows[0].p = p) }, {}];
  globalThis.document = { createElement: () => ({}) };
  const root = { querySelectorAll: () => rows };
  draw({});
  draw({ isContentVisible: true });
  draw(m);
  draw(m, root);
  m.flags.D35E.chatTemplateData = { attacks: [{ threeRTactical: { notes: ["a", "b"] } }, {}, {}] };
  draw(m, [root]);
  a.equal(rows[0].p.textContent, "a；b");
  const p = rows[0].p;
  draw(m, root);
  a.equal(rows[0].p, p);
});
test("视觉法术·旧标记、空名、异常与几何边界", async () => {
  a.equal(
    V.findVisibilitySpell({ type: "spell", flags: { [M]: { originalName: "Darkness" } } }).id,
    "darkness",
  );
  const d = area();
  docs.push(d);
  canvas.dimensions = { size: 100 };
  delete d.angle;
  delete d.direction;
  delete d.width;
  delete left.center;
  delete right.center;
  a.equal(V.visibilitySightObstruction(left, right).concealment, 0.2);
  docs.pop();
  hero.name = "";
  gm.targets = [right];
  const i = spell("Glitterdust");
  i.system.save = { dc: 20 };
  await new ItemUse(i).useSpell();
  a.ok(cond(enemy).blind);
  const boom = () => {
    throw "error";
  };
  enemy.createEmbeddedDocuments = boom;
  await cast("Faerie Fire");
  a.match(messages.at(-1).content, /error/);
  d.update = boom;
  await cast("Darkness", () => {
    hooks.createMeasuredTemplate(d, {}, gm.id);
    return true;
  });
  a.match(messages.at(-1).content, /error/);
});
test("战术·离开场景后按原棋子关联防御", () => {
  const ctx = C.tacticalContext(weapon("rwak"), { targetIds: [right.id] });
  canvas.tokens.placeables = [];
  enemy.token = { id: right.id };
  cond(enemy).prone = true;
  a.equal(C.adjustDefense(enemy, { ac: 10 }, ctx).ac, 14);
});
test("状态·隐形续施全程不解除，最终移除才清理", async () => {
  const b = await V.applyVisibilityEffect(hero, "invisibility");
  const remove = hero.deleteEmbeddedDocuments.bind(hero);
  hero.deleteEmbeddedDocuments = async (k, ids) => {
    remove(k, ids);
    await hooks.deleteItem(b, {}, gm.id);
  };
  const next = await V.applyVisibilityEffect(hero, "invisibility", { cl: 4 });
  a.equal(hero.items.length, 1);
  a.ok(flags(next).conditionApplied);
  a.equal(writes.length, 1);
  await hooks.deleteItem(next, {}, gm.id);
  a.equal(cond(hero).invisible, false);
});
test("战术·同一原型的不同合成角色不共享防御修正", async () => {
  const copy = new ActorPF(enemy.id);
  copy.uuid = "Scene.s.Token.c.Actor.b";
  cond(copy).prone = true;
  gm.targets = [right];
  new ItemUse(weapon("rwak")).rollAttack(false, null, null, hero);
  a.equal((await copy.rollDefenseDialog({ ac: 12 })).ac, 12);
});
