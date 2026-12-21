import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import {
  classAbilityKind,
  performRanks,
  bardSongOptions,
  BARD_SONG_DEFINITIONS,
  turnCheckBonus,
  turnMaxHd,
  turnDamagePool,
  turnTargetMatches,
  actorHitDice,
  DIRECT_ORDER_OPTIONS,
  directOrderAction,
  directOrderTargets,
  detectAlignmentTargets,
  detectAuraStrength,
  defensiveStanceDuration,
  initiativeBonusLevel,
  mindBladeFormOptions,
  mindBladeAction,
  psychicStrikeDice,
  psychicStrikeFormula,
  psychicStrikeParts,
  battleCommandBonus,
  processTimedAbilityExpiry
} from "../scripts/automation/class-abilities.js";

function actor(overrides = {}) {
  return {
    name: "测试者",
    system: {
      abilities: {
        str: { value: 10, mod: 0 },
        con: { value: 14, mod: 2 },
        int: { value: 14, mod: 2 },
        wis: { value: 12, mod: 1 },
        cha: { value: 16, mod: 3 }
      },
      classes: {
        bard: { level: 15 },
        soulknife: { level: 9 },
        cleric: { level: 6 },
        Commmander: { level: 1 },
        Commander: { level: 9 }
      },
      skills: {
        prf: { subSkills: { prf1: { rank: 19 } } },
        kre: { rank: 6 }
      },
      attributes: {
        creatureType: "undead",
        hd: { total: 4 },
        turnUndeadHdTotal: 6,
        turnUndeadUses: 3,
        conditions: {}
      },
      details: { alignmentAxes: { goodEvil: "e" } }
    },
    items: [],
    flags: {},
    ...overrides
  };
}

function attack(name, extra = {}) {
  return { type: "attack", name, system: { specialActions: [] }, ...extra };
}

beforeEach(() => {
  globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
  globalThis.Hooks = { on() {} };
  globalThis.game = { time: { worldTime: 100 }, user: { targets: new Set() } };
  globalThis.canvas = { tokens: { placeables: [] } };
});

test("第二批职业能力·识别 attack 类型与被放弃的条目", () => {
  a.equal(classAbilityKind(attack("吟唱Bardic Music")), "bardic-music");
  a.equal(classAbilityKind(attack("直接命令Direct Order")), "direct-order");
  a.equal(classAbilityKind(attack("侦测邪恶Detect Evil")), "detect-evil");
  a.equal(classAbilityKind(attack("防御姿态Defensive Stance")), "defensive-stance");
  a.equal(classAbilityKind(attack("驱散/呵斥不死生物Turn/Rebuke Undead")), "turn-undead");
  a.equal(classAbilityKind(attack("驱散/呵斥土系或气系Turn Earth/Rebuke Air")), "turn-elemental");
  a.equal(classAbilityKind({ type: "feat", name: "念刃蚀魂Knife to the Soul" }), "knife-to-soul");
  a.equal(classAbilityKind({ type: "feat", name: "剑刃风暴Bladewind" }), "bladewind");
  a.equal(classAbilityKind({ type: "feat", name: "先攻加值Initiative Bonus" }), "initiative-bonus");
  // 具体念刃武器不应当再次触发“塑造念刃”。
  a.equal(classAbilityKind(attack("念刃短剑Mind Blade (Sword, Melee)")), null);
  a.equal(classAbilityKind({ type: "feat", name: "专攻武器（念刃）Weapon Focus (Mind Blade)" }), null);
  a.equal(classAbilityKind({ type: "buff", name: "吟唱Bardic Music" }), null);
});

test("第二批·吟唱可选歌曲与表演级数", () => {
  const actorData = actor();
  a.equal(performRanks(actorData), 19);
  a.deepEqual(bardSongOptions(actorData).map(song => song.id), ["courage", "greatness", "heroics"]);
  a.equal(BARD_SONG_DEFINITIONS[0].radius, 60);
  a.equal(BARD_SONG_DEFINITIONS[1].radius, 30);
  a.equal(BARD_SONG_DEFINITIONS[2].radius, 30);
  actorData.system.skills.prf.subSkills.prf1.rank = 1;
  a.deepEqual(bardSongOptions(actorData), []);
});

test("第二批·驱散/呵斥上限、检定加值与目标匹配", () => {
  const actorData = actor();
  a.equal(turnCheckBonus(actorData), 3 + 2);
  a.equal(turnMaxHd(22, 6), 10);
  a.equal(turnMaxHd(10, 6), 6);
  a.equal(turnMaxHd(0, 6), 2);
  a.equal(turnDamagePool(actorData, 7), 7 + 3 + 6);
  a.equal(turnTargetMatches(actorData, actorData, "turn-undead"), true);
  a.equal(turnTargetMatches(actorData, { name: "土元素", system: { attributes: { creatureType: "elemental" } } }, "turn-elemental", "earth"), true);
  a.equal(turnTargetMatches(actorData, { name: "气元素", system: { attributes: { creatureType: "elemental" } } }, "turn-elemental", "earth"), false);
  a.equal(actorHitDice(actorData), 4);
});

test("第二批·直接命令修补绊摔动作引用", () => {
  const item = attack("直接命令Direct Order", {
    system: {
      specialActions: [
        { name: "强韧豁免", action: 'Create unique "强韧豁免qrhm" from D35E.commonbuffs on target;' },
        {
          name: "绊摔尝试的攻击/防御检定",
          action: 'Create unique "绊摔bs" from D35E.commonbuffs on target;Activate buff "意志豁免yzhm" on target; Set buff "意志豁免yzhm" field data.level to 2 on target;'
        }
      ]
    }
  });
  a.equal(DIRECT_ORDER_OPTIONS.length, 9);
  const fixed = directOrderAction(item, "trip");
  a.match(fixed, /Activate buff "绊摔bs" on target/);
  a.match(fixed, /Set buff "绊摔bs" field data.level/);
  a.doesNotMatch(fixed, /意志豁免yzhm/);
});

test("第二批·侦测灵光强度与阵营过滤", () => {
  const undead = hd => ({ system: { attributes: { creatureType: "undead", hd: { total: hd } }, details: { alignmentAxes: { goodEvil: "e" } } } });
  a.equal(detectAuraStrength(undead(2), "e"), "faint");
  a.equal(detectAuraStrength(undead(8), "e"), "moderate");
  a.equal(detectAuraStrength(undead(20), "e"), "strong");
  a.equal(detectAuraStrength(undead(21), "e"), "overwhelming");
  const good = { system: { attributes: { creatureType: "humanoid", hd: { total: 10 } }, details: { alignmentAxes: { goodEvil: "g" } } } };
  a.equal(detectAuraStrength(good, "e"), null);
  a.equal(detectAuraStrength(good, "g"), "faint");
});

test("第二批·墙壁阻挡直接命令与侦测阵营范围", () => {
  globalThis.CONST = { GRID_TYPES: { SQUARE: 1 } };
  globalThis.canvas = {
    scene: { grid: { type: 1, units: "ft", distance: 5 } },
    grid: { size: 100 },
    tokens: { placeables: [] }
  };
  const caster = actor({ uuid: "caster-actor", id: "caster-id" });
  const evilNear = actor({
    name: "近处不死生物",
    uuid: "near-actor",
    id: "near-id",
    system: {
      ...actor().system,
      attributes: { ...actor().system.attributes, creatureType: "undead", hd: { total: 3 } },
      details: { alignmentAxes: { goodEvil: "e" } }
    }
  });
  const evilBehindWall = actor({
    name: "墙后不死生物",
    uuid: "far-actor",
    id: "far-id",
    system: evilNear.system
  });
  const makeToken = (id, actorData, x, disposition = 1) => ({
    id,
    name: actorData.name,
    actor: actorData,
    x,
    y: 0,
    w: 100,
    h: 100,
    formula: undefined,
    isVisible: true,
    checkCollision: (q, { type }) => q.x > 400 && (type === "sight" || type === "move"),
    document: { disposition, hidden: false, elevation: 0 }
  });
  globalThis.canvas.tokens.placeables = [
    makeToken("caster", caster, 0),
    makeToken("near", evilNear, 200),
    makeToken("far", evilBehindWall, 500)
  ];
  a.deepEqual(directOrderTargets(caster, 30).map(token => token.id), ["caster", "near"]);
  a.deepEqual(detectAlignmentTargets(caster, "e", 60).map(entry => entry.token.id), ["near"]);
});

test("第二批·防御姿态持续轮数与先攻加值等级", () => {
  a.equal(defensiveStanceDuration(actor()), 3 + 2 + 2);
  a.equal(initiativeBonusLevel(actor()), Math.floor((9 - 2) / 4) + 1);
  a.equal(initiativeBonusLevel(actor({ system: { ...actor().system, classes: { Commander: { level: 1 } } } })), 1);
});

test("第二批·念刃形态按魂刃者等级开放", () => {
  const mindBlade = attack("念刃Mind Blade", {
    system: {
      specialActions: [
        { name: "念刃短剑", action: 'Create "sword" on self;' },
        { name: "念刃长剑", action: 'Create "longsword" on self;' },
        { name: "念刃重剑", action: 'Create "bastard" on self;' }
      ]
    }
  });
  const low = actor();
  low.system.classes.soulknife.level = 4;
  a.deepEqual(mindBladeFormOptions(low, mindBlade).map(form => form.id), ["short"]);
  const high = actor();
  high.system.classes.soulknife.level = 5;
  a.deepEqual(mindBladeFormOptions(high, mindBlade).map(form => form.id), ["short", "long", "bastard"]);
  a.match(mindBladeAction(mindBlade, "long"), /longsword/);
});

test("第二批·精神打击骰数与伤害挂接", () => {
  for (const [level, dice] of [[3, 1], [7, 2], [11, 3], [15, 4], [19, 5]]) {
    const actorData = actor();
    actorData.system.classes.soulknife.level = level;
    a.equal(psychicStrikeDice(actorData), dice);
  }
  a.equal(psychicStrikeFormula(actor()), "2d8");
  let cleared = false;
  const actorData = actor({
    flags: { "easy-three-r": { "psychic-strike": { active: true, dice: 2, mode: "extra" } } }
  });
  actorData.unsetFlag = async () => { cleared = true; };
  const chat = {
    actor: actorData,
    item: { type: "weapon", system: { actionType: "mwak" }, actor: actorData },
    rollData: {}
  };
  const options = { extraParts: [] };
  psychicStrikeParts(chat, options);
  a.deepEqual(options.extraParts, [["2d8", "无类型", "damage-untyped", "精神打击"]]);
  a.equal(cleared, true);
  // 非武器攻击不消耗精神打击。
  let secondCleared = false;
  const actorData2 = actor({
    flags: { "easy-three-r": { "psychic-strike": { active: true, dice: 1, mode: "extra" } } }
  });
  actorData2.unsetFlag = async () => { secondCleared = true; };
  const options2 = { extraParts: [] };
  psychicStrikeParts({ actor: actorData2, item: { type: "attack", system: { actionType: "special" } } }, options2);
  a.equal(options2.extraParts.length, 0);
  a.equal(secondCleared, false);
});

test("第二批·战斗号令加值与定时增益到期", async () => {
  a.equal(battleCommandBonus(actor()), 3);
  const buff = { id: "stance-buff", type: "buff", name: "Defensive Stance" };
  const actorData = actor({
    items: [buff],
    flags: { "easy-three-r": { "defensive-stance": { endsAt: 50, buffId: "stance-buff" } } }
  });
  let deleted = false;
  let applied = null;
  actorData.deleteEmbeddedDocuments = async (type, ids) => { if (type === "Item" && ids[0] === "stance-buff") deleted = true; };
  actorData.applyActionOnSelf = async (action) => { applied = action; };
  actorData.update = async data => {
    if (data["flags.easy-three-r.defensive-stance"] === null) actorData.flags["easy-three-r"]["defensive-stance"] = null;
  };
  const changed = await processTimedAbilityExpiry(actorData, 100);
  a.equal(changed, true);
  a.equal(deleted, true);
  a.match(applied, /Defensive Stance Winded/);
});
