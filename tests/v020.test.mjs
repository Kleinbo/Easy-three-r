import { test } from "node:test";
import a from "node:assert/strict";
import {
  classAbilityKind,
  arcaneArcherLevel,
  enhanceArrowBonus,
  isRangedWeaponItem,
  applyArcaneArcherEnhancement,
  impromptuSneakUses,
  rangedLegerdemainUses,
  wildSurgeBonus,
  abundantStepCasterLevel,
  abundantStepRange,
  emptyBodyRounds,
  skillMasteryCount,
  defensiveRollAvailable,
  HIGH_ARCANA_OPTIONS
} from "../scripts/automation/class-abilities.js";

function actor(classes = {}, abilities = {}) {
  return {
    name: "测试者",
    system: {
      abilities,
      classes: Object.fromEntries(
        Object.entries(classes).map(([key, level]) => [key, { level }])
      )
    },
    items: []
  };
}

function feat(name, id = "x") {
  return { id, name, type: "feat", system: {} };
}

test("第四批余项·识别魔射手、诡术师、狂念者、武僧等职业能力", () => {
  a.equal(classAbilityKind(feat("附魔剑Enhance Arrow", "PrY3HKHY8ewA1JZJ")), "arcane-archer-enhance-arrow");
  a.equal(classAbilityKind(feat("灌法箭Imbue Arrow", "V88ZrKx6qdY5YKer")), "arcane-archer-imbue-arrow");
  a.equal(classAbilityKind(feat("追踪箭Seeker Arrow", "rGvF3x4P1ymjwIJU")), "arcane-archer-seeker-arrow");
  a.equal(classAbilityKind(feat("相位箭Phase Arrow", "Vs4LkMq2KYoBWKyN")), "arcane-archer-phase-arrow");
  a.equal(classAbilityKind(feat("箭雨Hail of Arrows", "ScazhY9k3os9bay0")), "arcane-archer-hail-of-arrows");
  a.equal(classAbilityKind(feat("死亡箭Arrow of Death", "mOOEv996CGhM7Cmk")), "arcane-archer-arrow-of-death");
  a.equal(classAbilityKind(feat("高等奥术High Arcana", "HX14UcNlkpvmPVTl")), "high-arcana");
  a.equal(classAbilityKind(feat("动物伙伴Animal Companion", "UJTmx4KCzMIXViym")), "animal-companion");
  a.equal(classAbilityKind(feat("强行偷袭Impromptu Sneak Attack", "6vzuijA1A1gSdkjs")), "impromptu-sneak");
  a.equal(classAbilityKind(feat("远程手法Ranged Legerdemain", "BherRZC4vNsqy2fq")), "ranged-legerdemain");
  a.equal(classAbilityKind(feat("狂野冲动Wild Surge", "KFvTb2e7s8H3oK24")), "wild-surge");
  a.equal(classAbilityKind(feat("趁势攻击Opportunist", "4jFJmPakUpirnj23")), "opportunist");
  a.equal(classAbilityKind(feat("削弱攻击Crippling Strike", "HO0uhLmRMaVlFBSm")), "crippling-strike");
  a.equal(classAbilityKind(feat("心智灵活Slippery Mind", "J3qwaJ3R6DfmJvk2")), "slippery-mind");
  a.equal(classAbilityKind(feat("技能熟稔Skill Mastery", "1pRIuJAIDlhYeSyu")), "skill-mastery");
  a.equal(classAbilityKind(feat("防御翻滚Defensive Roll", "uzguLy6ZnVDpiHt1")), "defensive-roll");
  a.equal(classAbilityKind(feat("遁术Abundant Step", "eo54DvWKagqrSytH")), "abundant-step");
  a.equal(classAbilityKind(feat("空灵体Empty Body", "5xxroblY4JwTifpc")), "empty-body");
  a.equal(HIGH_ARCANA_OPTIONS.length, 7);
});

test("第四批余项·魔射手附魔箭与远程武器判断", () => {
  a.equal(arcaneArcherLevel(actor({ arcaneArcher: 5 })), 5);
  a.equal(enhanceArrowBonus(actor({ arcaneArcher: 0 })), 0);
  a.equal(enhanceArrowBonus(actor({ arcaneArcher: 1 })), 1);
  a.equal(enhanceArrowBonus(actor({ arcaneArcher: 2 })), 1);
  a.equal(enhanceArrowBonus(actor({ arcaneArcher: 3 })), 2);
  a.equal(enhanceArrowBonus(actor({ arcaneArcher: 5 })), 3);
  a.equal(enhanceArrowBonus(actor({ arcaneArcher: 9 })), 5);
  a.equal(enhanceArrowBonus(actor({ arcaneArcher: 12 })), 5);
  const bow = { name: "长弓", system: { actionType: "rwak" } };
  const sword = { name: "长剑", system: { actionType: "mwak" } };
  a.equal(isRangedWeaponItem(bow), true);
  a.equal(isRangedWeaponItem(sword), false);
  a.equal(applyArcaneArcherEnhancement(actor({ arcaneArcher: 5 }), bow, 1), 3);
  a.equal(applyArcaneArcherEnhancement(actor({ arcaneArcher: 5 }), sword, 1), 1);
  a.equal(applyArcaneArcherEnhancement(actor({ arcaneArcher: 0 }), bow, 1), 1);
});

test("第四批余项·诡术师、狂念者、武僧与游荡者数值", () => {
  a.equal(impromptuSneakUses(actor({ arcaneTrickster: 2 })), 0);
  a.equal(impromptuSneakUses(actor({ arcaneTrickster: 3 })), 1);
  a.equal(impromptuSneakUses(actor({ arcaneTrickster: 7 })), 2);
  a.equal(rangedLegerdemainUses(actor({ arcaneTrickster: 1 })), 1);
  a.equal(rangedLegerdemainUses(actor({ arcaneTrickster: 4 })), 1);
  a.equal(rangedLegerdemainUses(actor({ arcaneTrickster: 5 })), 2);
  a.equal(rangedLegerdemainUses(actor({ arcaneTrickster: 9 })), 3);
  a.equal(wildSurgeBonus(), 1);
  a.equal(abundantStepCasterLevel(actor({ monk: 12 })), 6);
  a.equal(abundantStepRange(actor({ monk: 12 })), 640);
  a.equal(emptyBodyRounds(actor({ monk: 18 })), 0);
  a.equal(emptyBodyRounds(actor({ monk: 19 })), 19);
  a.equal(skillMasteryCount(actor({ rogue: 9 }, { int: { mod: 2 } })), 0);
  a.equal(skillMasteryCount(actor({ rogue: 10 }, { int: { mod: 2 } })), 5);
  a.equal(skillMasteryCount(actor({ rogue: 10 }, { int: { mod: -3 } })), 1);
  a.equal(defensiveRollAvailable(actor({ rogue: 9 })), false);
  a.equal(defensiveRollAvailable(actor({ rogue: 10 })), true);
});
