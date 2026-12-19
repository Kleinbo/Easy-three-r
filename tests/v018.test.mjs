import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import {
  classAbilityKind,
  hasAuraOfCourage,
  hasAuraOfDespair,
  auraSaveBonus,
  auraDespairPenalty,
  poisonSaveBonus,
  trapSenseBonus,
  indomitableWillBonus,
  immunityToDisease,
  immunityToPoison,
  kiStrikeTier,
  kiStrikeQualities,
  isUnarmedStrikeItem,
  kiStrikeDamageBypass,
  applyKiStrikeBypass,
  damageReductionValue,
  perfectSelfBenefits,
  slowFallDistance,
  favoredEnemyBonus,
  favoredEnemyParts,
  barbarianDamageReductionParts
} from "../scripts/automation/class-abilities.js";

function actor(classes = {}, items = [], flags = {}) {
  return {
    name: "测试者",
    system: {
      abilities: {},
      classes: Object.fromEntries(Object.entries(classes).map(([key, level]) => [key, { level }])),
      details: { alignmentAxes: { goodEvil: "g" } }
    },
    items,
    flags
  };
}

beforeEach(() => {
  globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
  globalThis.game = { user: { targets: new Set() } };
});

test("第三批·被动能力识别", () => {
  const feat = name => ({ type: "feat", name, system: {} });
  for (const name of ["勇气灵光Aura of Courage", "绝望灵光Aura of Despair", "对毒素豁免加值Save Bonus against Poison",
    "陷阱感知Trap Sense", "不屈意志Indomitable Will", "神佑Divine Health", "百病不侵Purity of Body",
    "金刚体Diamond Body", "斗气击Ki Strike", "伤害减免Damage Reduction", "超凡入圣Perfect Self",
    "轻身坠Slow Fall", "宿敌 Favored Enemy"]) {
    a.ok(classAbilityKind(feat(name)), name);
  }
});

test("第三批·灵光与豁免加值", () => {
  a.equal(hasAuraOfCourage(actor({ paladin: 3 })), true);
  a.equal(hasAuraOfCourage(actor({ paladin: 2 })), false);
  a.equal(hasAuraOfCourage(actor({ barbarian: 14 })), true);
  a.equal(auraSaveBonus(actor({ paladin: 3 }), "fear"), 4);
  a.equal(auraSaveBonus(actor({ paladin: 3 }), "poison"), 0);
  a.equal(hasAuraOfDespair(actor({ blackguard: 3 })), true);
  a.equal(auraDespairPenalty(actor({ blackguard: 3 })), -2);
  a.equal(poisonSaveBonus(actor({ assassin: 1 })), 1);
  a.equal(poisonSaveBonus(actor({ assassin: 5 })), 2);
  a.equal(poisonSaveBonus(actor({ assassin: 15 })), 4);
  a.equal(poisonSaveBonus(actor({ rogue: 10 })), 0);
  a.equal(trapSenseBonus(actor({ rogue: 9 })), 3);
  a.equal(trapSenseBonus(actor({ barbarian: 4 })), 1);
});

test("第三批·不屈意志与免疫", () => {
  const raging = actor({}, [], { "easy-three-r": { rage: { active: true } } });
  a.equal(indomitableWillBonus(raging, "enchantment"), 4);
  a.equal(indomitableWillBonus(raging, "fear"), 0);
  a.equal(indomitableWillBonus(actor(), "enchantment"), 0);
  a.equal(immunityToDisease(actor({ paladin: 3 })), true);
  a.equal(immunityToDisease(actor({ paladin: 2 })), false);
  a.equal(immunityToPoison(actor({ monk: 5 })), true);
  a.equal(immunityToPoison(actor({ monk: 4 })), false);
});

test("第三批·斗气击、伤害减免、超凡入圣、轻身坠", () => {
  a.equal(kiStrikeTier(actor({ monk: 3 })), 0);
  a.equal(kiStrikeTier(actor({ monk: 4 })), 1);
  a.equal(kiStrikeTier(actor({ monk: 10 })), 2);
  a.equal(kiStrikeTier(actor({ monk: 16 })), 3);
  a.deepEqual(kiStrikeQualities(actor({ monk: 10 })), ["magic", "lawful"]);
  a.deepEqual(kiStrikeQualities(actor({ monk: 16 })), ["magic", "lawful", "adamantine"]);
  a.equal(damageReductionValue(actor({ barbarian: 6 })), 0);
  a.equal(damageReductionValue(actor({ barbarian: 7 })), 1);
  a.equal(damageReductionValue(actor({ barbarian: 19 })), 5);
  a.equal(perfectSelfBenefits(actor({ monk: 19 })), null);
  a.deepEqual(perfectSelfBenefits(actor({ monk: 20 })), { dr: 10, bypass: "magic", creatureType: "outsider" });
  a.equal(slowFallDistance(actor({ monk: 3 })), 0);
  a.equal(slowFallDistance(actor({ monk: 4 })), 20);
  a.equal(slowFallDistance(actor({ monk: 20 })), 100);
});

test("第三批·斗气击自动绕过伤害减免", () => {
  const unarmed = { type: "weapon", name: "徒手打击Unarmed Strike", system: { baseWeaponType: "徒手打击" } };
  const sword = { type: "weapon", name: "长剑Longsword", system: { baseWeaponType: "长剑" } };
  a.equal(isUnarmedStrikeItem(unarmed), true);
  a.equal(isUnarmedStrikeItem(sword), false);
  a.equal(kiStrikeDamageBypass(actor({ monk: 3 }), unarmed), null);
  a.deepEqual(kiStrikeDamageBypass(actor({ monk: 4 }), unarmed), { magic: true, lawful: false, adamantine: false });
  a.deepEqual(kiStrikeDamageBypass(actor({ monk: 16 }), unarmed), { magic: true, lawful: true, adamantine: true });
  a.equal(kiStrikeDamageBypass(actor({ monk: 16 }), sword), null);
  const atTier2 = applyKiStrikeBypass(actor({ monk: 10 }), unarmed, {}, {}, 0);
  a.equal(atTier2.enh, 1);
  a.equal(atTier2.alignment.lawful, true);
  a.equal(atTier2.material.data?.isAdamantineEquivalent, undefined);
  const atTier3 = applyKiStrikeBypass(actor({ monk: 16 }), unarmed, {}, {}, 2);
  a.equal(atTier3.enh, 2);
  a.equal(atTier3.material.data?.isAdamantineEquivalent, true);
  const weapon = applyKiStrikeBypass(actor({ monk: 16 }), sword, { keep: true }, { good: true }, 1);
  a.deepEqual(weapon, { material: { keep: true }, alignment: { good: true }, enh: 1 });
});

test("第三批·宿敌加值、伤害挂接与野蛮人 DR", () => {
  const favored = [
    { type: "feat", name: "宿敌（不死）+4 Favored Enemy", system: {} },
    { type: "feat", name: "宿敌（龙）+2 Favored Enemy", system: {} }
  ];
  const ranger = actor({}, favored);
  a.equal(favoredEnemyBonus(ranger, "不死"), 4);
  a.equal(favoredEnemyBonus(ranger, "undead"), 0);
  a.equal(favoredEnemyBonus(ranger, "龙"), 2);
  const options = { extraParts: [] };
  const token = { actor: { system: { attributes: { creatureType: "龙" } } } };
  globalThis.game = { user: { targets: new Set([token]) } };
  favoredEnemyParts({ actor: ranger }, options);
  a.deepEqual(options.extraParts, [["2", "无类型", "damage-untyped", "宿敌"]]);
  const dr = [];
  barbarianDamageReductionParts(actor({ barbarian: 10 }), dr);
  a.equal(dr.length, 1);
  a.equal(dr[0].value, 2);
  barbarianDamageReductionParts(actor({ barbarian: 10 }), dr);
  a.equal(dr.length, 1);
});
