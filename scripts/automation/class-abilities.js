import { escapeHtml, MODULE_ID, ROUND_SECONDS } from "../constants.js";
import { getCondition, setCondition } from "./conditions.js";
import { actorToken, distance, lineOfEffect } from "./sneak-attack.js";
import { setUserTargets } from "./area-targeting.js";
import { hasFeat } from "./feats.js";

/**
 * Class features that D35E gives up on (or only partially automates).
 * The id is stable and used by tests / API; `kind` is what we dispatch on.
 */
export const CLASS_ABILITY_DEFINITIONS = Object.freeze([
  { id: "smite-evil", names: [/smite\s*evil/i, /破邪斩/] },
  { id: "smite-good", names: [/smite\s*good/i, /破善斩/] },
  { id: "improved-evasion", names: [/improved\s*evasion/i, /精通反射闪避/] },
  { id: "evasion", names: [/evasion/i, /反射闪避/] },
  { id: "rage", names: [/rage/i, /狂暴/] },
  { id: "lay-on-hands", names: [/lay\s*on\s*hands/i, /圣疗/] },
  { id: "wholeness-of-body", names: [/wholeness\s*of\s*body/i, /混元体/] },
  { id: "death-attack", names: [/death\s*attack/i, /夺命攻击/] },
  { id: "quivering-palm", names: [/quivering\s*palm/i, /渗透劲/] },
  { id: "remove-disease", names: [/remove\s*disease/i, /移除疾病/] },
  { id: "wild-empathy", names: [/wild\s*empathy/i, /野性认同/] },
  { id: "bardic-knowledge", names: [/bardic\s*knowledge/i, /逸闻知识/] },
  { id: "dark-knowledge", names: [/dark\s*knowledge/i, /黑暗学识/] },
  // Second batch: class features handed over by D35E with incomplete or
  // purely descriptive automation.
  { id: "bardic-music", ids: ["HwX4aXJJmmLwWQlu"], names: [/bardic\s*music/i, /吟唱/], types: ["attack"] },
  { id: "turn-undead", ids: ["pDaV5tuj1L3Kn9cY"], names: [/turn\s*\/?\s*rebuke\s*undead/i, /驱散.{0,4}呵斥.{0,4}不死/, /驱散.{0,4}不死/], types: ["attack"] },
  { id: "turn-elemental", ids: ["dZ28gX6CwwjBpz4A"], names: [/turn\s+earth|rebuke\s+air/i, /驱散.{0,4}呵斥.{0,4}(土系|气系)/], types: ["attack"] },
  { id: "direct-order", ids: ["gaPKWQLXgVcR79a7"], names: [/direct\s*order/i, /直接命令/], types: ["attack"] },
  { id: "detect-good", ids: ["QHY62jO521wDlicQ"], names: [/detect\s*good/i, /侦测善良/], types: ["attack"] },
  { id: "detect-evil", ids: [], names: [/detect\s*evil/i, /侦测邪恶/], types: ["attack"] },
  { id: "defensive-stance", ids: ["6EXI4FUf6BJHZvgM"], names: [/defensive\s*stance/i, /防御姿态/], types: ["attack"] },
  { id: "surging-euphoria", ids: ["PL8lzT7w478lZJKM"], names: [/surging\s*euphoria/i, /狂野兴奋/], types: ["feat", "attack"] },
  { id: "mind-blade", ids: ["svUQyPGBAvwhQoR1"], names: [/^念刃\s*Mind Blade\b/i, /^念刃$/], types: ["attack"] },
  { id: "psychic-strike", ids: ["OA0bGm4D0Xl8IFAp"], names: [/psychic\s*strike/i, /精神打击/], types: ["attack"] },
  { id: "bladewind", ids: ["Fm4xSrpQVcU6gGJr"], names: [/bladewind/i, /剑刃风暴/], types: ["feat"] },
  { id: "knife-to-soul", ids: ["oSKYs9YVn5WOStan"], names: [/knife\s*to\s*the\s*soul/i, /念刃蚀魂/], types: ["feat"] },
  { id: "battle-command", ids: ["ybEX6sZfOvXE2VO8"], names: [/battle\s*command/i, /战斗号令/], types: ["feat"] },
  { id: "initiative-bonus", ids: ["o6FsguGPVQgDuOSx"], names: [/initiative\s*bonus/i, /先攻加值/], types: ["feat"] },
  // Third batch: descriptive-only passives that D35E leaves to the table.
  { id: "aura-courage", names: [/aura\s*of\s*courage/i, /勇气灵光/], types: ["feat"] },
  { id: "aura-despair", names: [/aura\s*of\s*despair/i, /绝望灵光/], types: ["feat"] },
  { id: "poison-save", names: [/save\s*bonus\s*against\s*poison/i, /对毒素豁免加值/], types: ["feat"] },
  { id: "trap-sense", names: [/trap\s*sense/i, /陷阱感知/], types: ["feat"] },
  { id: "indomitable-will", names: [/indomitable\s*will/i, /不屈意志/], types: ["feat"] },
  { id: "divine-health", names: [/divine\s*health/i, /神佑/], types: ["feat"] },
  { id: "purity-of-body", names: [/purity\s*of\s*body/i, /百病不侵/], types: ["feat"] },
  { id: "diamond-body", names: [/diamond\s*body/i, /金刚体/], types: ["feat"] },
  { id: "ki-strike", names: [/ki\s*strike/i, /斗气击/], types: ["feat"] },
  { id: "damage-reduction", names: [/damage\s*reduction/i, /伤害减免/], types: ["feat"] },
  { id: "perfect-self", names: [/perfect\s*self/i, /超凡入圣/], types: ["feat"] },
  { id: "slow-fall", names: [/slow\s*fall/i, /轻身坠/], types: ["feat"] },
  { id: "favored-enemy", names: [/favored\s*enemy/i, /宿敌/], types: ["feat"] },
  // Fourth batch: shape-changing. These can be class features or spells.
  {
    id: "wild-shape",
    ids: ["T9DoO0NLu23JDwrf", "cGjGSZrIRXY6lcQ4"],
    names: [/^野性变身\s*Wild Shape$/i, /^野性变身$/i, /^Wild Shape$/i],
    types: ["feat", "attack"]
  },
  {
    id: "wild-shape-elemental",
    ids: ["Lh2JpPnPRugQWmoM", "wfgI73wUJXlpmCSZ"],
    names: [/野性变身.{0,6}元素|Wild Shape\s*\(Elemental\)/i],
    types: ["feat", "attack"]
  },
  { id: "wild-shape-plant", ids: ["iB80frLjSMoTcOp7"], names: [/^植物变身|^Plant Wild Shape$/i], types: ["feat"] },
  { id: "wild-shape-vermin", ids: ["EnPLo6lujqETskTC"], names: [/^虫类变身|^Vermin Wild Shape$/i], types: ["feat"] },
  { id: "wild-shape-dragon", ids: ["JlREyxTIdHnCu5BU"], names: [/^龙之变身|^Dragon Wild Shape$/i], types: ["feat"] },
  { id: "wild-shape-magical-beast", ids: ["hKDjJz047K2t22Zd"], names: [/^魔法兽变身|^Magical Beast Wild Shape$/i], types: ["feat"] },
  { id: "wild-shape-elemental-improved", ids: ["vJPpvASBVvN2tU5Z"], names: [/^强化元素变身|^Improved Elemental Wild Shape$/i], types: ["feat"] },
  { id: "wild-shape-diminutive", ids: ["cMPdKvX4aWsd0JDp"], names: [/^微型变身|^Diminutive Wild Shape$/i], types: ["feat"] },
  { id: "wild-shape-fine", ids: ["4982l5kt4fzgBgY7"], names: [/^超微型变身|^Fine Wild Shape$/i], types: ["feat"] },
  { id: "wild-shape-gargantuan", ids: ["e67qdbDiSuEYlIB3"], names: [/^巨型变身|^Gargantuan Wild Shape$/i], types: ["feat"] },
  { id: "wild-shape-colossal", ids: ["fGisTlILTJvEy7nW"], names: [/^超巨型变身|^Colossal Wild Shape$/i], types: ["feat"] },
  { id: "alter-self", ids: ["q1oxGkhKHoXO1uBb"], names: [/变身术|Alter Self/i], types: ["spell"] },
  {
    id: "polymorph",
    ids: ["b6tshkluJWhKRFrY"],
    names: [
      /^变形术\s*[（(]?\s*Polymorph\s*[）)]?$/i,
      /^变形术$/i,
      /^Polymorph$/i
    ],
    types: ["spell"]
  },
  {
    id: "polymorph-any-object",
    ids: ["v5FQGRbPWZkDzbbz"],
    names: [/变形万物|Polymorph Any Object/i],
    types: ["spell"]
  },
  {
    id: "shapechange",
    ids: ["uSof3dZWraRmkyX0"],
    names: [/形体变化|Shapechange/i],
    types: ["spell"]
  },
  {
    id: "draconic-polymorph",
    ids: ["y6054lYVkyUC5LAY"],
    names: [/龙类变形|Draconic Polymorph/i],
    types: ["spell"]
  },
  // Fourth batch, remainder: prestige/companion features that D35E only
  // ships as descriptive feats.
  { id: "arcane-archer-enhance-arrow", ids: ["PrY3HKHY8ewA1JZJ"], names: [/enhance\s*arrow/i, /附魔剑/], types: ["feat"] },
  { id: "arcane-archer-imbue-arrow", ids: ["V88ZrKx6qdY5YKer"], names: [/imbue\s*arrow/i, /灌法箭/], types: ["feat"] },
  { id: "arcane-archer-seeker-arrow", ids: ["rGvF3x4P1ymjwIJU"], names: [/seeker\s*arrow/i, /追踪箭/], types: ["feat"] },
  { id: "arcane-archer-phase-arrow", ids: ["Vs4LkMq2KYoBWKyN"], names: [/phase\s*arrow/i, /相位箭/], types: ["feat"] },
  { id: "arcane-archer-hail-of-arrows", ids: ["ScazhY9k3os9bay0"], names: [/hail\s*of\s*arrows/i, /箭雨/], types: ["feat"] },
  { id: "arcane-archer-arrow-of-death", ids: ["mOOEv996CGhM7Cmk"], names: [/arrow\s*of\s*death/i, /死亡箭/], types: ["feat"] },
  { id: "high-arcana", ids: ["HX14UcNlkpvmPVTl"], names: [/high\s*arcana/i, /高等奥术/], types: ["feat"] },
  { id: "animal-companion", ids: ["UJTmx4KCzMIXViym", "CfN0eApFimkecR1j", "eFXoCSQ39gScFQ2o"], names: [/animal\s*companion/i, /summon\s*familiar/i, /special\s*mount/i, /动物伙伴|召唤魔宠|特殊坐骑/], types: ["feat"] },
  { id: "impromptu-sneak", ids: ["6vzuijA1A1gSdkjs"], names: [/impromptu\s*sneak/i, /强行偷袭/], types: ["feat"] },
  { id: "ranged-legerdemain", ids: ["BherRZC4vNsqy2fq"], names: [/ranged\s*legerdemain/i, /远程手法/], types: ["feat"] },
  { id: "wild-surge", ids: ["KFvTb2e7s8H3oK24"], names: [/wild\s*surge/i, /狂野冲动/], types: ["feat"] },
  { id: "opportunist", ids: ["4jFJmPakUpirnj23"], names: [/opportunist/i, /趁势攻击/], types: ["feat"] },
  { id: "crippling-strike", ids: ["HO0uhLmRMaVlFBSm"], names: [/crippling\s*strike/i, /削弱攻击/], types: ["feat"] },
  { id: "slippery-mind", ids: ["J3qwaJ3R6DfmJvk2"], names: [/slippery\s*mind/i, /心智灵活/], types: ["feat"] },
  { id: "skill-mastery", ids: ["1pRIuJAIDlhYeSyu"], names: [/skill\s*mastery/i, /技能熟稔/], types: ["feat"] },
  { id: "defensive-roll", ids: ["uzguLy6ZnVDpiHt1"], names: [/defensive\s*roll/i, /防御翻滚/], types: ["feat"] },
  { id: "abundant-step", ids: ["eo54DvWKagqrSytH"], names: [/abundant\s*step/i, /遁术/], types: ["feat"] },
  { id: "empty-body", ids: ["5xxroblY4JwTifpc"], names: [/empty\s*body/i, /空灵体/], types: ["feat"] }
]);

function itemLabel(item) {
  return [
    item?.name,
    item?.originalName,
    item?.system?.originalName,
    item?.system?.name
  ].filter(Boolean).join(" ");
}

export function classAbilityKind(item) {
  if (!item || !["feat", "attack", "spell"].includes(item.type)) return null;
  const id = item.id ?? item._id;
  for (const definition of CLASS_ABILITY_DEFINITIONS) {
    if (id && definition.ids?.includes(id)) return definition.id;
  }
  const label = itemLabel(item);
  if (!label) return null;
  for (const definition of CLASS_ABILITY_DEFINITIONS) {
    const allowedTypes = definition.types ?? ["feat", "attack"];
    if (!allowedTypes.includes(item.type)) continue;
    if (definition.names.some(pattern => pattern.test(label))) return definition.id;
  }
  return null;
}

function abilityMod(actor, key) {
  const ability = actor?.system?.abilities?.[key];
  const direct = Number(ability?.mod);
  if (Number.isFinite(direct)) return direct;
  return Math.floor(((Number(ability?.value) || 10) - 10) / 2);
}

export function classLevel(actor, key) {
  const classes = actor?.system?.classes ?? actor?.getRollData?.()?.classes ?? {};
  const entry = classes?.[key];
  if (Number.isFinite(Number(entry))) return Number(entry);
  const level = Number(entry?.level ?? entry?.levels ?? 0);
  return Number.isFinite(level) ? level : 0;
}

function skillRank(actor, key) {
  const skill = actor?.system?.skills?.[key];
  if (Number.isFinite(Number(skill?.rank))) return Number(skill.rank);
  if (Number.isFinite(Number(skill?.value))) return Number(skill.value);
  return 0;
}

function alignmentGoodEvil(actor) {
  const details = actor?.system?.details ?? {};
  const axis = String(details.alignmentAxes?.goodEvil ?? "").toLowerCase();
  if (axis === "e" || axis === "g" || axis === "n") return axis;
  const code = String(details.alignmentCode ?? details.alignment ?? "").toLowerCase();
  if (code) {
    if (code.includes("e")) return "e";
    if (code.includes("g")) return "g";
    if (code === "n" || code === "tn" || code === "ln" || code === "cn") return "n";
  }
  const label = `${details.alignment ?? ""} ${details.alignmentLabel ?? ""}`;
  if (/evil|邪恶/i.test(label)) return "e";
  if (/good|善良/i.test(label)) return "g";
  if (/neutral|中立/i.test(label)) return "n";
  return null;
}

/**
 * Smite Evil / Smite Good only gets its bonus against a matching-alignment
 * target. Unknown alignment is accepted so automation does not silently drop
 * the bonus on actors whose sheet has not been filled in.
 */
export function smiteTargetEligible(item, targetActor) {
  const kind = classAbilityKind(item);
  if (kind !== "smite-evil" && kind !== "smite-good") return false;
  const alignment = alignmentGoodEvil(targetActor);
  if (alignment === null) return true;
  return kind === "smite-evil" ? alignment === "e" : alignment === "g";
}

export function smiteAttackBonus(actor) {
  return abilityMod(actor, "cha");
}

export function smiteDamageBonus(actor, kind = "smite-evil") {
  return kind === "smite-good" ? classLevel(actor, "blackguard") : classLevel(actor, "paladin");
}

export function smiteLabel(kind) {
  return kind === "smite-good" ? "破善斩" : "破邪斩";
}

export function hasEvasion(actor) {
  if (!actor?.items) return false;
  return actor.items.some(item => {
    const kind = classAbilityKind(item);
    return kind === "evasion" || kind === "improved-evasion";
  });
}

export function hasImprovedEvasion(actor) {
  if (!actor?.items) return false;
  return actor.items.some(item => classAbilityKind(item) === "improved-evasion");
}

export function wearsRestrictiveArmor(actor) {
  if (!actor?.items) return false;
  return actor.items.some(item => {
    if (item.type !== "equipment") return false;
    const type = String(item.system?.equipmentType ?? "").toLowerCase();
    const subtype = [
      item.system?.equipmentSubtype,
      item.system?.armor?.type,
      item.system?.armorType
    ].filter(Boolean).join(" ").toLowerCase();
    if (!/armor|shield|护甲|盾/.test(`${type} ${subtype}`)) return false;
    return /medium|heavy|tower|中甲|重甲|塔盾/.test(`${type} ${subtype}`);
  });
}

/**
 * Apply Evasion / Improved Evasion to an already-computed save outcome.
 * Evasion only changes Reflex saves that reduce damage by half.
 */
export function applyEvasionOutcome(actor, outcome, saveType) {
  const type = String(saveType ?? "").toLowerCase();
  if (!type.startsWith("reflex") || !outcome?.supported) return outcome;
  if (!hasEvasion(actor) || wearsRestrictiveArmor(actor)) return outcome;
  const improved = hasImprovedEvasion(actor);
  if (!type.endsWith("half")) return outcome;
  if (outcome.success) {
    return {
      ...outcome,
      damage: "none",
      applyHalf: false,
      evasion: improved ? "improved" : "evasion",
      note: improved ? "精通反射闪避：豁免成功不受伤害" : "反射闪避：豁免成功不受伤害"
    };
  }
  if (improved) {
    return {
      ...outcome,
      damage: "half",
      applyHalf: true,
      evasion: "improved",
      note: "精通反射闪避：豁免失败仍只受一半伤害"
    };
  }
  return outcome;
}

export function rageDuration(actor) {
  // Rage grants +4 Constitution; the duration uses the post-rage modifier.
  const conMod = abilityMod(actor, "con") + 2;
  return Math.max(1, 3 + conMod);
}

export function healingPool(item, actor = item?.actor) {
  const uses = item?.system?.uses ?? {};
  const value = Number(uses.value);
  const max = Number(uses.max) || evaluateSimpleUsesMax(item, actor);
  if (Number.isFinite(value) && value > 0) return value;
  if (Number.isFinite(max) && max > 0) return max;
  return 0;
}

function evaluateSimpleUsesMax(item, actor) {
  const kind = classAbilityKind(item);
  if (kind === "lay-on-hands") {
    return Math.max(0, classLevel(actor, "paladin") * abilityMod(actor, "cha"));
  }
  if (kind === "wholeness-of-body") return Math.max(0, 2 * classLevel(actor, "monk"));
  return 0;
}

export function wildEmpathyBonus(actor) {
  const level = Math.max(classLevel(actor, "ranger"), classLevel(actor, "druid"));
  const synergy = skillRank(actor, "han") > 4 ? 2 : 0;
  return level + abilityMod(actor, "cha") + synergy;
}

export function bardicKnowledgeBonus(actor) {
  const synergy = skillRank(actor, "khi") >= 5 ? 2 : 0;
  return classLevel(actor, "bard") + abilityMod(actor, "int") + synergy;
}

export function darkKnowledgeBonus(actor) {
  return classLevel(actor, "archivist") + abilityMod(actor, "int");
}

export function deathAttackDc(actor) {
  return 10 + classLevel(actor, "assassin") + abilityMod(actor, "int");
}

export function quiveringPalmDc(actor) {
  // The compendium formula accidentally uses Charisma; the SRD uses Wisdom.
  return 10 + Math.floor(classLevel(actor, "monk") / 2) + abilityMod(actor, "wis");
}

export async function applyHealing(actor, amount) {
  const value = Math.max(0, Math.floor(Number(amount) || 0));
  if (!value || !actor?.update) return 0;
  const hp = actor.system?.attributes?.hp ?? {};
  const before = Number(hp.value) || 0;
  const max = Number.isFinite(Number(hp.max)) ? Number(hp.max) : before;
  const after = Math.min(max, before + value);
  const nonlethal = Math.max(0, (Number(hp.nonlethal) || 0) - value);
  await actor.update({
    "system.attributes.hp.value": after,
    "system.attributes.hp.nonlethal": nonlethal
  });
  return Math.max(0, after - before);
}

function rollDataFor(item, actor) {
  try {
    const itemData = item?.getRollData?.();
    if (itemData && Object.keys(itemData).length) return itemData;
  } catch { /* fall through */ }
  try {
    return actor?.getRollData?.() ?? {};
  } catch {
    return {};
  }
}

export async function evaluateFormula(formula, data = {}) {
  const RollClass = globalThis.Roll ?? globalThis.Roll35e;
  const expression = String(formula ?? "").trim();
  if (!expression) return 0;
  if (!RollClass) return Number(expression) || 0;
  const roll = new RollClass(expression, data);
  if (typeof roll.evaluate === "function") {
    const evaluated = await roll.evaluate();
    return Number(evaluated?.total ?? roll.total) || 0;
  }
  if (typeof roll.evaluateSync === "function") {
    const evaluated = roll.evaluateSync({ strict: false });
    return Number(evaluated?.total ?? roll.total) || 0;
  }
  return Number(expression) || 0;
}

async function rollD20(bonus = 0) {
  const total = await evaluateFormula("1d20", {});
  const natural = Number.isFinite(total) && total > 0 ? total : (Math.floor(Math.random() * 20) + 1);
  return { natural, total: natural + (Number(bonus) || 0), bonus: Number(bonus) || 0 };
}

function selectedTargetToken(actor) {
  const targeted = Array.from(game.user?.targets ?? []);
  if (targeted.length) return targeted[0];
  return actorToken(actor);
}

async function postChat(content) {
  if (typeof ChatMessage?.create !== "function") return null;
  return ChatMessage.create({ content });
}

async function runSavingThrow(actor, saveType, ability, dc, rollMode) {
  // Dynamic import avoids a static cycle with area-damage.js, which imports
  // applyEvasionOutcome from this module.
  const { rollSavingThrowSilent } = await import("./area-damage.js");
  return rollSavingThrowSilent(actor, saveType, ability, dc, rollMode);
}

async function decrementUses(item) {
  const uses = item?.system?.uses;
  if (!uses) return;
  const value = Number(uses.value) || 0;
  const max = Number(uses.max) || 0;
  if (value <= 0 && max <= 0) return;
  const next = value > 0 ? value - 1 : Math.max(0, max - 1);
  await item.update?.({ "system.uses.value": next });
}

function rageAction(item, actor) {
  const actions = item?.system?.specialActions ?? [];
  const level = classLevel(actor, "barbarian");
  const wanted = level >= 20 ? 3 : level >= 11 ? 2 : 1;
  return actions.find(action => new RegExp(`data\\.level\\s+to\\s+${wanted}\\b`).test(action?.action ?? ""))
    ?? actions[0]
    ?? null;
}

async function setActorFlag(actor, key, value) {
  if (typeof actor?.setFlag === "function") return actor.setFlag(MODULE_ID, key, value);
  await actor?.update?.({ [`flags.${MODULE_ID}.${key}`]: value });
}

async function getActorFlag(actor, key) {
  if (typeof actor?.getFlag === "function") return actor.getFlag(MODULE_ID, key);
  return actor?.flags?.[MODULE_ID]?.[key] ?? null;
}

export async function processRageExpiry(actor, now = Number(game.time?.worldTime) || 0) {
  const state = await getActorFlag(actor, "rage");
  if (!state) return false;
  if (state.fatiguedUntil) {
    if (state.fatiguedUntil > now) return false;
    await setCondition(actor, "fatigued", false).catch(() => {});
    await setActorFlag(actor, "rage", null);
    return true;
  }
  if (Number(state.endsAt) > now) return false;
  if (state.buffId) {
    const buff = actor.items?.find(item => item.id === state.buffId);
    if (buff) await actor.deleteEmbeddedDocuments?.("Item", [buff.id]).catch(() => {});
  }
  const fatigueRounds = 5;
  await setCondition(actor, "fatigued", true).catch(() => {});
  await setActorFlag(actor, "rage", {
    endsAt: state.endsAt,
    buffId: null,
    fatiguedUntil: now + fatigueRounds * ROUND_SECONDS
  });
  return true;
}

async function useRage(item, actor) {
  if (getCondition(actor, "fatigued") || getCondition(actor, "exhausted")) {
    ui.notifications?.warn?.("Easy 3R：已处于疲乏或力竭，不能进入狂暴。");
    return;
  }
  const action = rageAction(item, actor);
  if (!action?.action) {
    ui.notifications?.warn?.("Easy 3R：狂暴没有可执行的原生动作。");
    return;
  }
  const rounds = rageDuration(actor);
  await actor.applyActionOnSelf(action.action, actor, null, "self");
  const buff = actor.items?.find(candidate => candidate.type === "buff"
    && /激怒|enraged/i.test(`${candidate.name ?? ""} ${candidate.originalName ?? ""}`));
  const now = Number(game.time?.worldTime) || 0;
  await setActorFlag(actor, "rage", {
    endsAt: now + rounds * ROUND_SECONDS,
    buffId: buff?.id ?? null,
    fatiguedUntil: null
  });
  await decrementUses(item);
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：进入狂暴，持续 ${rounds} 轮；结束后疲乏 5 轮。</p>`);
}

async function useHealing(item, actor, selfOnly = false) {
  const token = selfOnly ? actorToken(actor) : selectedTargetToken(actor);
  const target = token?.actor ?? (selfOnly ? actor : null);
  if (!target) {
    ui.notifications?.warn?.(`Easy 3R：没有可用的${item.name}目标 Token。`);
    return;
  }
  const pool = healingPool(item, actor);
  if (pool <= 0) {
    ui.notifications?.warn?.(`Easy 3R：${item.name}没有剩余治疗量。`);
    return;
  }
  const healed = await applyHealing(target, pool);
  await item.update?.({ "system.uses.value": 0 });
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：为 ${escapeHtml(target.name ?? "目标")} 恢复 ${healed} 点生命值（消耗治疗池 ${pool} 点）。</p>`);
}

async function useRemoveDisease(item, actor) {
  const token = selectedTargetToken(actor);
  const target = token?.actor ?? actor;
  await decrementUses(item);
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：目标 ${escapeHtml(target.name ?? "目标")}。请由 GM 移除目标身上的疾病效果（3R 移除疾病）。</p>`);
}

async function useWildEmpathy(item, actor) {
  const bonus = wildEmpathyBonus(actor);
  const roll = await rollD20(bonus);
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：d20(${roll.natural}) + ${bonus} = <strong>${roll.total}</strong>（野性认同检定）。</p>`);
}

async function useBardicKnowledge(item, actor) {
  const bonus = bardicKnowledgeBonus(actor);
  const roll = await rollD20(bonus);
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：d20(${roll.natural}) + ${bonus} = <strong>${roll.total}</strong>（逸闻知识检定）。</p>`);
}

function tokensWithinRadius(actor, radius, { includeSelf = false, filter = null, disposition = null } = {}) {
  const caster = actorToken(actor);
  if (!caster) return { caster: null, tokens: [], radius };
  const casterDisposition = caster.document?.disposition ?? caster.disposition;
  const tokens = (canvas.tokens?.placeables ?? []).filter(token => {
    if (!token?.actor) return false;
    if (token === caster) return includeSelf;
    if (token.document?.hidden || (!game.user.isGM && !token.isVisible)) return false;
    const tokenDisposition = token.document?.disposition ?? token.disposition;
    if (disposition !== null) {
      if (Number(tokenDisposition) !== Number(disposition)) return false;
    } else if (Number(tokenDisposition) !== Number(casterDisposition)) {
      return false;
    }
    const value = distance(caster, token);
    if (!Number.isFinite(value) || value > radius + 0.01) return false;
    if (!lineOfEffect(caster, token)) return false;
    return filter ? Boolean(filter(token)) : true;
  });
  return { caster, tokens, radius };
}

function alliedTokens(actor, radius, includeSelf = false) {
  return tokensWithinRadius(actor, radius, { includeSelf });
}

function opponentTokens(actor, radius) {
  const caster = actorToken(actor);
  if (!caster) return { caster: null, tokens: [], radius };
  const disposition = Number(caster.document?.disposition ?? caster.disposition);
  return tokensWithinRadius(actor, radius, {
    includeSelf: false,
    disposition: disposition === 1 ? -1 : 1
  });
}

async function useDarkKnowledge(item, actor) {
  const { caster, tokens, radius } = alliedTokens(actor, 60);
  if (!caster) {
    ui.notifications?.warn?.("Easy 3R：找不到黑暗学识使用者的 Token。");
    return;
  }
  const selected = await setUserTargets(tokens);
  const bonus = darkKnowledgeBonus(actor);
  const roll = await rollD20(bonus);
  await decrementUses(item);
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：d20(${roll.natural}) + ${bonus} = <strong>${roll.total}</strong>；` +
    `已选中 ${radius} 尺内 ${selected.length} 名友方（DC 15 或 25，由 GM 对照知识类型裁定）。</p>`);
}

async function useSaveAbility(item, actor, kind) {
  const token = selectedTargetToken(actor);
  const target = token?.actor;
  if (!target) {
    ui.notifications?.warn?.(`Easy 3R：请先选择一个${item.name}目标。`);
    return;
  }
  const dc = kind === "death-attack" ? deathAttackDc(actor) : quiveringPalmDc(actor);
  const rollMode = game.settings?.get?.("core", "rollMode") ?? "gmroll";
  let roll;
  try {
    roll = await runSavingThrow(target, "fort", "con", dc, rollMode);
  } catch (error) {
    console.error(`${MODULE_ID} ${item.name}豁免失败`, error);
    ui.notifications?.warn?.(`Easy 3R：${item.name}目标豁免失败。`);
    return;
  }
  const total = Number(roll?.total);
  const success = Number.isFinite(total) && total >= dc;
  if (kind === "death-attack") {
    if (!success) await setCondition(target, "paralyzed", true).catch(() => {});
  } else if (!success) {
    await setCondition(target, "dead", true).catch(() => {});
  } else {
    const damage = await evaluateFormula("10d6", {});
    const hp = Number(target.system?.attributes?.hp?.value) || 0;
    await target.update?.({ "system.attributes.hp.value": Math.max(-100, hp - damage) }).catch(() => {});
  }
  await decrementUses(item);
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：目标 ${escapeHtml(target.name ?? "目标")} 强韧豁免 ` +
    `${Number.isFinite(total) ? total : "未完成"} vs DC ${dc} — ${success ? "成功" : "失败"}。` +
    `${kind === "death-attack" ? (success ? "无额外效果" : "陷入麻痹") : (success ? `受到 ${10}d6 伤害` : "死亡")}。</p>`);
}

/* --------------------------------------------------------------------------
 * Second batch: D35E leaves these features to a dice card or to the player.
 * ------------------------------------------------------------------------ */

export const BARD_SONG_DEFINITIONS = Object.freeze([
  { id: "courage", label: "激发勇气", buff: "Inspire Courage", radius: 60, minBard: 1, minPerform: 2 },
  { id: "greatness", label: "提振战力", buff: "Inspire Greatness", radius: 30, minBard: 9, minPerform: 13 },
  { id: "heroics", label: "激发豪情", buff: "Inspire Heroics", radius: 30, minBard: 15, minPerform: 19 }
]);

export function performRanks(actor) {
  const skill = actor?.system?.skills?.prf;
  const sub = skill?.subSkills?.prf1 ?? skill?.subSkills?.perform1 ?? skill?.subSkills?.prf;
  const rank = Number(sub?.rank ?? skill?.rank ?? skill?.value);
  return Number.isFinite(rank) ? rank : 0;
}

export function bardSongOptions(actor) {
  const level = classLevel(actor, "bard");
  const ranks = performRanks(actor);
  return BARD_SONG_DEFINITIONS
    .filter(song => level >= song.minBard && ranks >= song.minPerform)
    .map(song => ({ ...song }));
}

function bardSongAction(item, song) {
  const actions = item?.system?.specialActions ?? [];
  const found = actions.find(action => new RegExp(song.label, "i").test(action?.name ?? ""));
  if (found?.action) return found.action;
  return `Create unique "${song.buff}" from D35E.commonbuffs on target;` +
    `Activate buff "${song.buff}" on target;` +
    ` Set buff "${song.buff}" field data.level to @classes.bard.level on target;`;
}

function ensureDialogClass() {
  return typeof globalThis.Dialog === "function" ? globalThis.Dialog : null;
}

async function chooseOption(title, options, fallback = options[0]?.value) {
  if (!options.length) return undefined;
  const DialogClass = ensureDialogClass();
  if (!DialogClass) return fallback;
  return await new Promise(resolve => {
    const buttons = {};
    for (const option of options) {
      buttons[option.value] = {
        label: option.label,
        callback: () => resolve(option.value)
      };
    }
    const content = `<p>${escapeHtml(title)}</p>`;
    new DialogClass({
      title,
      content,
      buttons,
      default: fallback,
      close: () => resolve(fallback)
    }, { width: 420 }).render(true);
  });
}

async function promptNumber(title, label, value = 1, min = 1, max = 20) {
  const DialogClass = ensureDialogClass();
  if (!DialogClass) return Math.min(max, Math.max(min, Number(value) || min));
  return await new Promise(resolve => {
    const content = `<label>${escapeHtml(label)} <input name="value" type="number" ` +
      `min="${min}" max="${max}" value="${value}" /></label>`;
    new DialogClass({
      title,
      content,
      buttons: {
        ok: {
          label: "确定",
          callback: html => {
            const raw = html?.find?.('[name="value"]')?.value;
            const parsed = Number(raw);
            resolve(Math.min(max, Math.max(min, Number.isFinite(parsed) ? parsed : value)));
          }
        }
      },
      default: "ok",
      close: () => resolve(Math.min(max, Math.max(min, Number(value) || min)))
    }, { width: 420 }).render(true);
  });
}

async function applyActionToTarget(targetActor, action, sourceActor, targetKind = "target") {
  if (!targetActor?.applyActionOnSelf || !action) return false;
  try {
    await targetActor.applyActionOnSelf(action, sourceActor, null, targetKind);
    return true;
  } catch (error) {
    console.warn(`${MODULE_ID}: applyActionOnSelf failed`, error);
    return false;
  }
}

async function useBardicMusic(item, actor) {
  const songs = bardSongOptions(actor);
  if (!songs.length) {
    ui.notifications?.warn?.("Easy 3R：表演技能级数或诗人等级不足，尚未掌握任何吟唱。");
    return;
  }
  const songId = songs.length === 1
    ? songs[0].id
    : await chooseOption("选择吟唱", songs.map(song => ({ value: song.id, label: song.label })), songs[0].id);
  const song = songs.find(candidate => candidate.id === songId) ?? songs[0];
  const { caster, tokens } = tokensWithinRadius(actor, song.radius, { includeSelf: true });
  if (!caster) {
    ui.notifications?.warn?.("Easy 3R：找不到吟唱者的 Token。");
    return;
  }
  await setUserTargets(tokens);
  const action = bardSongAction(item, song);
  let applied = 0;
  for (const token of tokens) {
    if (await applyActionToTarget(token.actor, action, actor, "target")) applied += 1;
  }
  await decrementUses(item);
  const list = tokens.map(token => token.name ?? token.actor?.name ?? "目标").join("、") || "无";
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong> — ${escapeHtml(song.label)}：` +
    `${song.radius} 尺内 ${tokens.length} 个目标（${escapeHtml(list)}），已应用 ${applied} 个。</p>`);
}

export function turnCheckBonus(actor) {
  return abilityMod(actor, "cha") + (skillRank(actor, "kre") > 5 ? 2 : 0);
}

export function turnUndeadLevel(actor) {
  const direct = Number(actor?.system?.attributes?.turnUndeadHdTotal);
  if (Number.isFinite(direct) && direct > 0) return direct;
  return classLevel(actor, "cleric") + classLevel(actor, "paladin");
}

export function turnMaxHd(checkTotal, level) {
  const total = Number(checkTotal);
  const base = Number(level) || 0;
  if (!Number.isFinite(total)) return base - 4;
  if (total > 21) return base + 4;
  if (total > 18) return base + 3;
  if (total > 15) return base + 2;
  if (total > 12) return base + 1;
  if (total > 9) return base;
  if (total > 6) return base - 1;
  if (total > 3) return base - 2;
  if (total > 0) return base - 3;
  return base - 4;
}

export function turnDamagePool(actor, rollTotal) {
  return Math.max(0, Number(rollTotal) || 0) + abilityMod(actor, "cha") + turnUndeadLevel(actor);
}

export function turnTargetMatches(actor, targetActor, kind, element = null) {
  if (!targetActor) return false;
  const type = String(targetActor.system?.attributes?.creatureType ?? "").toLowerCase();
  const name = `${targetActor.name ?? ""} ${targetActor.system?.attributes?.creatureType ?? ""}`;
  if (kind === "turn-undead") return type.includes("undead");
  if (type !== "elemental" && !/elemental/i.test(type)) return false;
  if (element === "earth") return /earth|土|地/i.test(name);
  if (element === "air") return /air|气|风/i.test(name);
  return /earth|土|地|air|气|风/i.test(name);
}

export function actorHitDice(actor) {
  const attributes = actor?.system?.attributes ?? {};
  const hd = Number(attributes.hd?.total ?? attributes.hd?.value ?? attributes.hitDice?.total);
  if (Number.isFinite(hd) && hd > 0) return hd;
  const details = actor?.system?.details ?? {};
  const level = Number(details.totalLevel ?? details.level);
  if (Number.isFinite(level) && level > 0) return level;
  return 1;
}

export function turnRebuke(actor) {
  return alignmentGoodEvil(actor) === "e";
}

async function useTurnAbility(item, actor, kind) {
  const caster = actorToken(actor);
  if (!caster) {
    ui.notifications?.warn?.("Easy 3R：找不到驱散/呵斥能力使用者的 Token。");
    return;
  }
  let element = null;
  if (kind === "turn-elemental") {
    element = await chooseOption("驱散/呵斥对象", [
      { value: "earth", label: "土系" },
      { value: "air", label: "气系" }
    ], "earth");
  }
  const check = await rollD20(turnCheckBonus(actor));
  const level = turnUndeadLevel(actor);
  const maxHd = turnMaxHd(check.total, level);
  const damageRoll = await evaluateFormula("2d6", {});
  let pool = turnDamagePool(actor, damageRoll);
  const candidates = (canvas.tokens?.placeables ?? [])
    .filter(token => token?.actor && token.actor !== actor)
    .filter(token => !token.document?.hidden)
    .filter(token => turnTargetMatches(actor, token.actor, kind, element))
    .map(token => ({ token, distance: distance(caster, token), hd: actorHitDice(token.actor) }))
    .filter(entry => Number.isFinite(entry.distance) && entry.distance <= 60.01 && entry.hd <= maxHd)
    .filter(entry => lineOfEffect(caster, entry.token))
    .sort((left, right) => left.distance - right.distance);
  const affected = [];
  const destroyed = [];
  for (const entry of candidates) {
    if (entry.hd > pool) continue;
    pool -= entry.hd;
    affected.push(entry);
    if (level >= entry.hd * 2) destroyed.push(entry);
  }
  const rebuke = turnRebuke(actor);
  const now = Number(game.time?.worldTime) || 0;
  for (const entry of affected) {
    if (destroyed.includes(entry)) {
      await setCondition(entry.token.actor, "dead", true).catch(() => {});
    } else {
      await setCondition(entry.token.actor, "fear", true).catch(() => {});
      await setFlagSafe(entry.token.actor, "turned", {
        endsAt: now + 10 * ROUND_SECONDS,
        source: actor.name ?? "驱散",
        rebuke
      });
    }
  }
  await setUserTargets(affected.map(entry => entry.token));
  if (item?.system?.uses) await decrementUses(item);
  const attrs = actor.system?.attributes;
  if (Number.isFinite(Number(attrs?.turnUndeadUses)) && Number(attrs.turnUndeadUses) > 0) {
    await actor.update?.({ "system.attributes.turnUndeadUses": Number(attrs.turnUndeadUses) - 1 }).catch(() => {});
  }
  const names = affected.map(entry => `${entry.token.name ?? entry.token.actor?.name}（HD ${entry.hd}）`).join("、") || "无";
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：${rebuke ? "呵斥" : "驱散"}检定 ` +
    `d20(${check.natural}) + ${turnCheckBonus(actor)} = ${check.total}，影响上限 HD ${maxHd}；` +
    `驱散伤害池 2d6(${damageRoll}) + 魅力 + 等级 = ${turnDamagePool(actor, damageRoll)}。` +
    `受影响：${escapeHtml(names)}。${destroyed.length ? `其中 ${destroyed.length} 个被摧毁。` : ""}</p>`);
}

export const DIRECT_ORDER_OPTIONS = Object.freeze([
  { key: "crit", label: "重击确认的攻击检定", pattern: /重击确认/ },
  { key: "charge", label: "冲锋时的攻击检定", pattern: /冲锋/ },
  { key: "caster", label: "施法者等级检定", pattern: /施法者等级/ },
  { key: "disarm", label: "卸除武器的攻击/防御检定", pattern: /卸除武器|卸武/ },
  { key: "fort", label: "强韧豁免", pattern: /强韧豁免/ },
  { key: "reflex", label: "反射豁免", pattern: /反射豁免/ },
  { key: "will", label: "意志豁免", pattern: /意志豁免/ },
  { key: "trip", label: "绊摔尝试的攻击/防御检定", pattern: /绊摔/ },
  { key: "grapple", label: "擒抱检定", pattern: /擒抱/ }
]);

export function directOrderAction(item, key) {
  const actions = item?.system?.specialActions ?? [];
  const option = DIRECT_ORDER_OPTIONS.find(candidate => candidate.key === key) ?? DIRECT_ORDER_OPTIONS[0];
  const found = actions.find(action => option.pattern.test(action?.name ?? ""));
  let action = found?.action ?? "";
  if (key === "trip") {
    // The compendium trips over its own feet: the action creates 绊摔bs but
    // activates/sets 意志豁免yzhm. Repair the reference before execution.
    action = action.replaceAll("意志豁免yzhm", "绊摔bs");
  }
  return action;
}

export function directOrderTargets(actor, radius = 30) {
  const { tokens } = tokensWithinRadius(actor, radius, {
    includeSelf: true,
    filter: token => (Number(token.actor?.system?.abilities?.int?.value) || 10) >= 3
  });
  return tokens;
}

async function useDirectOrder(item, actor) {
  const actions = item?.system?.specialActions ?? [];
  const options = DIRECT_ORDER_OPTIONS.map(option => ({
    value: option.key,
    label: option.label
  }));
  const key = await chooseOption("直接命令：选择本轮的指挥效果", options, "crit");
  const action = directOrderAction(item, key);
  if (!action) {
    ui.notifications?.warn?.(`Easy 3R：${item.name} 没有可执行的原生动作。`);
    return;
  }
  const tokens = directOrderTargets(actor, 30);
  let applied = 0;
  for (const token of tokens) {
    if (await applyActionToTarget(token.actor, action, actor, "target")) applied += 1;
  }
  await setUserTargets(tokens);
  const label = DIRECT_ORDER_OPTIONS.find(option => option.key === key)?.label ?? key;
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：${escapeHtml(label)}，` +
    `已对 30 尺内 ${applied} 名盟友施加（共 ${tokens.length} 名，持续至下回合开始）。` +
    `${actions.length ? "" : "（未找到原生 specialActions，请检查物品数据。）"}</p>`);
}

export function detectAuraStrength(targetActor, alignment = "e") {
  if (!targetActor) return null;
  if (alignmentGoodEvil(targetActor) !== alignment) return null;
  const type = String(targetActor.system?.attributes?.creatureType ?? "").toLowerCase();
  const hd = actorHitDice(targetActor);
  if (type === "undead") {
    if (hd <= 2) return "faint";
    if (hd <= 8) return "moderate";
    if (hd <= 20) return "strong";
    return "overwhelming";
  }
  if (type === "outsider") {
    if (hd <= 1) return "faint";
    if (hd <= 4) return "moderate";
    if (hd <= 10) return "strong";
    return "overwhelming";
  }
  if (hd <= 10) return "faint";
  if (hd <= 25) return "moderate";
  if (hd <= 50) return "strong";
  return "overwhelming";
}

export function detectAlignmentTargets(actor, alignment, radius = 60) {
  const caster = actorToken(actor);
  if (!caster) return [];
  return (canvas.tokens?.placeables ?? [])
    .filter(token => token?.actor && token.actor !== actor)
    .filter(token => !token.document?.hidden)
    .filter(token => {
      const value = distance(caster, token);
      return Number.isFinite(value) && value <= radius + 0.01 && lineOfEffect(caster, token);
    })
    .map(token => ({ token, strength: detectAuraStrength(token.actor, alignment), distance: distance(caster, token) }))
    .filter(entry => entry.strength);
}

const AURA_LABELS = Object.freeze({
  faint: "昏暗", moderate: "中等", strong: "强烈", overwhelming: "刺目"
});

async function useDetectAlignment(item, actor, kind) {
  const alignment = kind === "detect-good" ? "g" : "e";
  const matches = detectAlignmentTargets(actor, alignment, 60)
    .sort((left, right) => left.distance - right.distance);
  await setUserTargets(matches.map(entry => entry.token));
  const lines = matches.map(entry => {
    const label = AURA_LABELS[entry.strength] ?? entry.strength;
    const who = entry.token.name ?? entry.token.actor?.name ?? "目标";
    return `${escapeHtml(who)}（${label}，${Math.round(entry.distance)} 尺）`;
  });
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：60 尺内发现 ${matches.length} 个` +
    `${alignment === "g" ? "善良" : "邪恶"}灵光${lines.length ? ` — ${lines.join("、")}` : ""}。` +
    `若最强者为刺目且 HD 达到施法者等级两倍，请由 GM 按规则处理震慑。</p>`);
}

export function defensiveStanceDuration(actor) {
  return Math.max(1, 3 + abilityMod(actor, "con") + 2);
}

export function initiativeBonusLevel(actor) {
  return Math.max(1, Math.floor((classLevel(actor, "Commander") - 2) / 4) + 1);
}

function findBuff(actor, pattern) {
  return actor?.items?.find(item => item?.type === "buff" && pattern.test(`${item.name ?? ""} ${item.originalName ?? ""}`));
}

async function applySelfAction(item, actor, fallbackAction) {
  const action = (item?.system?.specialActions ?? []).find(candidate => candidate?.action)?.action ?? fallbackAction;
  const applied = await applyActionToTarget(actor, action, actor, "self");
  return { action, applied };
}

async function useDefensiveStance(item, actor) {
  const { applied } = await applySelfAction(item, actor,
    'Create unique "Defensive Stance" from D35E.commonbuffs on self;Activate buff "Defensive Stance" on self;');
  if (!applied) {
    ui.notifications?.warn?.(`Easy 3R：${item.name} 无法应用防御姿态增益。`);
    return;
  }
  const rounds = defensiveStanceDuration(actor);
  const buff = findBuff(actor, /defensive\s*stance/i);
  const now = Number(game.time?.worldTime) || 0;
  await setActorFlag(actor, "defensive-stance", {
    endsAt: now + rounds * ROUND_SECONDS,
    buffId: buff?.id ?? null
  });
  await decrementUses(item);
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：进入防御姿态，持续 ${rounds} 轮；` +
    `结束后获得“防御姿态力竭”减益（-2 力量）直到遭遇结束。</p>`);
}

async function setFlagSafe(actor, key, value) {
  try {
    await setActorFlag(actor, key, value);
    return true;
  } catch (error) {
    console.warn(`${MODULE_ID}: set flag ${key} failed`, error);
    return false;
  }
}

async function useSurgingEuphoria(item, actor) {
  const rounds = await promptNumber("狂野兴奋", "狂野冲动增加的显能者等级（持续轮数）", 1, 1, 10);
  const { applied } = await applySelfAction(item, actor,
    'Create unique "狂野兴奋Surging Euhporia" from D35E.commonbuffs on self;' +
    'Activate buff "狂野兴奋Surging Euhporia" on self;');
  if (!applied) {
    ui.notifications?.warn?.(`Easy 3R：${item.name} 无法应用狂野兴奋增益。`);
    return;
  }
  const buff = findBuff(actor, /surging\s*euphoria|狂野兴奋/i);
  const now = Number(game.time?.worldTime) || 0;
  await setActorFlag(actor, "surging-euphoria", {
    endsAt: now + rounds * ROUND_SECONDS,
    buffId: buff?.id ?? null
  });
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：狂野兴奋持续 ${rounds} 轮` +
    `（攻击、伤害、豁免士气加值；若被精神虚弱压倒则不获得加成）。</p>`);
}

export const MIND_BLADE_FORMS = Object.freeze([
  { id: "short", label: "短剑", minLevel: 1, pattern: /短剑|sword/i, damage: "1d6" },
  { id: "long", label: "长剑", minLevel: 5, pattern: /长剑|longsword/i, damage: "1d8" },
  { id: "bastard", label: "重剑", minLevel: 5, pattern: /重剑|bastard/i, damage: "1d10" }
]);

export function mindBladeFormOptions(actor, item) {
  const level = classLevel(actor, "soulknife");
  const actions = item?.system?.specialActions ?? [];
  return MIND_BLADE_FORMS
    .filter(form => level >= form.minLevel)
    .filter(form => !actions.length || actions.some(action => form.pattern.test(action?.name ?? "")
      || form.pattern.test(action?.action ?? "")))
    .map(form => ({ ...form }));
}

export function mindBladeAction(item, formId) {
  const form = MIND_BLADE_FORMS.find(candidate => candidate.id === formId);
  if (!form) return "";
  const action = (item?.system?.specialActions ?? [])
    .find(candidate => form.pattern.test(candidate?.name ?? "") || form.pattern.test(candidate?.action ?? ""));
  if (action?.action) return action.action;
  for (const buff of item?.system?.specialActions ?? []) {
    if (form.pattern.test(buff?.action ?? "")) return buff.action;
  }
  return "";
}

async function useMindBlade(item, actor) {
  const forms = mindBladeFormOptions(actor, item);
  if (!forms.length) {
    ui.notifications?.warn?.("Easy 3R：当前魂刃者等级或物品数据不足以塑造念刃。");
    return;
  }
  const formId = forms.length === 1
    ? forms[0].id
    : await chooseOption("塑造念刃", forms.map(form => ({ value: form.id, label: `${form.label}（${form.damage}）` })), forms[0].id);
  const form = forms.find(candidate => candidate.id === formId) ?? forms[0];
  const action = mindBladeAction(item, form.id);
  if (!action) {
    ui.notifications?.warn?.(`Easy 3R：${item.name} 没有可塑造的${form.label}动作。`);
    return;
  }
  const oldBlades = (actor.items ?? []).filter(candidate => candidate !== item && candidate.id !== item.id &&
    /mind\s*blade\s*\(|念刃.*(短剑|长剑|重剑)/i.test(`${candidate.name ?? ""} ${candidate.originalName ?? ""}`) &&
    candidate.type === "attack");
  if (oldBlades.length && actor.deleteEmbeddedDocuments) {
    await actor.deleteEmbeddedDocuments("Item", oldBlades.map(blade => blade.id)).catch(() => {});
  }
  const applied = await applyActionToTarget(actor, action, actor, "self");
  if (!applied) {
    ui.notifications?.warn?.(`Easy 3R：${item.name} 无法塑造${form.label}。`);
    return;
  }
  await setActorFlag(actor, "mind-blade", { form: form.id });
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：塑造${form.label}念刃（${form.damage}）。</p>`);
}

export function psychicStrikeDice(actor) {
  const level = classLevel(actor, "soulknife");
  return Math.max(1, 1 + Math.floor((level - 3) / 4));
}

function hasKnifeToSoul(actor) {
  return (actor?.items ?? []).some(item => classAbilityKind(item) === "knife-to-soul");
}

export function psychicStrikeFormula(actor) {
  return `${psychicStrikeDice(actor)}d8`;
}

async function usePsychicStrike(item, actor) {
  const state = await getActorFlag(actor, "psychic-strike");
  if (state?.active) {
    ui.notifications?.warn?.("Easy 3R：精神打击已经灌注，等待下一次念刃命中。");
    return;
  }
  const options = [
    { value: "extra", label: `额外伤害 ${psychicStrikeFormula(actor)}` },
    ...(hasKnifeToSoul(actor) ? [
      { value: "int", label: `念刃蚀魂：${psychicStrikeDice(actor)} 点智力伤害` },
      { value: "wis", label: `念刃蚀魂：${psychicStrikeDice(actor)} 点感知伤害` },
      { value: "cha", label: `念刃蚀魂：${psychicStrikeDice(actor)} 点魅力伤害` }
    ] : [])
  ];
  const mode = await chooseOption("精神打击", options, "extra");
  await setActorFlag(actor, "psychic-strike", {
    active: true,
    dice: psychicStrikeDice(actor),
    mode,
    chargedAt: Number(game.time?.worldTime) || 0
  });
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：已为念刃灌注精神打击（${psychicStrikeFormula(actor)}）。</p>`);
}

export function psychicStrikeParts(chat, options) {
  const actor = chat?.item?.actor ?? chat.actor;
  const state = actor?.flags?.[MODULE_ID]?.["psychic-strike"];
  if (!state?.active) return options;
  const actionType = String(chat?.item?.system?.actionType ?? "").toLowerCase();
  const isWeaponAttack = chat?.item?.type === "weapon" || actionType === "mwak" || actionType === "rwak";
  if (!isWeaponAttack) return options;
  if (state.mode === "extra" || !state.mode) {
    const extra = [...(options?.extraParts ?? [])];
    extra.push([`${Number(state.dice) || 1}d8`, "无类型", "damage-untyped", "精神打击"]);
    if (options) options.extraParts = extra;
  }
  Promise.resolve(actor?.unsetFlag?.(MODULE_ID, "psychic-strike") ?? actor?.update?.({
    [`flags.${MODULE_ID}.psychic-strike`]: null
  })).catch(() => {});
  if (state.mode && state.mode !== "extra") {
    // Ability damage is not a native damage roll on the attack card; tell the
    // GM which ability and how many points to deduct.
    const labels = { int: "智力", wis: "感知", cha: "魅力" };
    Promise.resolve(postChat(`<p><strong>念刃蚀魂</strong>：本次命中改为造成 ` +
      `${Number(state.dice) || 1} 点${labels[state.mode] ?? state.mode}伤害。</p>`)).catch(() => {});
  }
  return options;
}

async function useBladewind(item, actor) {
  const { caster, tokens } = opponentTokens(actor, 5);
  if (!caster) {
    ui.notifications?.warn?.("Easy 3R：找不到剑刃风暴使用者的 Token。");
    return;
  }
  if (!tokens.length) {
    ui.notifications?.warn?.("Easy 3R：触及范围内没有敌人。");
    return;
  }
  await setUserTargets(tokens);
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：已选中触及范围内 ${tokens.length} 个敌人。` +
    `请以最高基本攻击加值依次对它们进行念刃攻击（每个目标只攻击一次）。</p>`);
}

export function battleCommandBonus(actor) {
  return Math.max(0, abilityMod(actor, "cha"));
}

function hasAbilityItem(actor, kind) {
  if (!actor?.items) return false;
  const items = actor.items.contents ?? Array.from(actor.items);
  return items.some(item => classAbilityKind(item) === kind);
}

export function hasAuraOfCourage(actor) {
  return classLevel(actor, "barbarian") >= 14 ||
    classLevel(actor, "paladin") >= 3 ||
    hasAbilityItem(actor, "aura-courage");
}

export function hasAuraOfDespair(actor) {
  return classLevel(actor, "blackguard") >= 3 || hasAbilityItem(actor, "aura-despair");
}

/** Bonus to saving throws for a specific threat category. */
export function auraSaveBonus(actor, context = "fear") {
  if (!/fear|恐惧/i.test(String(context))) return 0;
  return hasAuraOfCourage(actor) ? 4 : 0;
}

/** Penalty imposed by an enemy's Aura of Despair (applied to the enemy, not self). */
export function auraDespairPenalty(actor) {
  return hasAuraOfDespair(actor) ? -2 : 0;
}

export function poisonSaveBonus(actor) {
  const level = classLevel(actor, "assassin");
  if (level >= 1) return 1 + Math.floor(level / 5);
  return 0;
}

export function trapSenseBonus(actor) {
  return Math.max(
    Math.floor(classLevel(actor, "rogue") / 3),
    Math.floor(classLevel(actor, "barbarian") / 3)
  );
}

export function indomitableWillBonus(actor, context = "enchantment") {
  const raging = actor?.flags?.[MODULE_ID]?.rage?.active === true;
  if (!raging || !/enchant|惑控/i.test(String(context))) return 0;
  return 4;
}

export function immunityToDisease(actor) {
  return classLevel(actor, "paladin") >= 3 || hasAbilityItem(actor, "divine-health");
}

export function immunityToPoison(actor) {
  return classLevel(actor, "monk") >= 5 ||
    hasAbilityItem(actor, "purity-of-body") ||
    hasAbilityItem(actor, "diamond-body");
}

export function kiStrikeTier(actor) {
  const level = classLevel(actor, "monk");
  if (level >= 16) return 3;
  if (level >= 10) return 2;
  if (level >= 4) return 1;
  return 0;
}

export function kiStrikeQualities(actor) {
  const tier = kiStrikeTier(actor);
  const qualities = [];
  if (tier >= 1) qualities.push("magic");
  if (tier >= 2) qualities.push("lawful");
  if (tier >= 3) qualities.push("adamantine");
  return qualities;
}

export function isUnarmedStrikeItem(item) {
  if (!item) return false;
  const label = [
    item.name,
    item.system?.identifiedName,
    item.system?.baseWeaponType
  ].filter(Boolean).join(" ");
  return /unarmed\s*strike|徒手打击/i.test(label);
}

export function kiStrikeDamageBypass(actor, item) {
  if (!isUnarmedStrikeItem(item)) return null;
  const tier = kiStrikeTier(actor);
  if (tier <= 0) return null;
  return {
    magic: true,
    lawful: tier >= 2,
    adamantine: tier >= 3
  };
}

/**
 * Apply Ki Strike to the same fields D35E's damage calculator already reads
 * (enhancement for magic, alignment for lawful, material for adamantine).
 */
export function applyKiStrikeBypass(actor, item, material, alignment, enh) {
  const bypass = kiStrikeDamageBypass(actor, item);
  if (!bypass) return { material, alignment, enh };
  let nextEnh = Number(enh) || 0;
  if (bypass.magic) nextEnh = Math.max(nextEnh, 1);
  const nextAlignment = { ...(alignment ?? {}) };
  if (bypass.lawful) nextAlignment.lawful = true;
  const nextMaterial = { ...(material ?? {}) };
  if (bypass.adamantine) {
    const materialData = {
      ...((nextMaterial.system ?? nextMaterial.data) ?? {}),
      isAdamantineEquivalent: true
    };
    if (nextMaterial.system) nextMaterial.system = materialData;
    else nextMaterial.data = materialData;
  }
  return { material: nextMaterial, alignment: nextAlignment, enh: nextEnh };
}

export function arcaneArcherLevel(actor) {
  return classLevel(actor, "arcaneArcher");
}

export function enhanceArrowBonus(actor) {
  const level = arcaneArcherLevel(actor);
  if (level < 1) return 0;
  return Math.min(5, Math.floor((level + 1) / 2));
}

export function isRangedWeaponItem(item) {
  if (!item) return false;
  const type = String(item.system?.actionType ?? "").toLowerCase();
  const label = `${item.name ?? ""} ${item.system?.identifiedName ?? ""}`;
  return type === "rwak" || /bow|crossbow|弓|弩/i.test(label);
}

export function applyArcaneArcherEnhancement(actor, item, enh) {
  const bonus = enhanceArrowBonus(actor);
  if (bonus <= 0 || !isRangedWeaponItem(item)) return Number(enh) || 0;
  return Math.max(Number(enh) || 0, bonus);
}

export function hailOfArrowsTargets(actor) {
  const max = arcaneArcherLevel(actor);
  if (max < 1) return [];
  return tokensWithinRadius(actor, 300, { includeSelf: false })
    .tokens
    .map(token => ({ token, distance: distance(actorToken(actor), token) }))
    .sort((left, right) => left.distance - right.distance)
    .slice(0, max)
    .map(entry => entry.token);
}

export const HIGH_ARCANA_OPTIONS = Object.freeze([
  "奥火 Arcane Fire",
  "奥术之手 Arcane Reach",
  "反制法术掌握 Mastery of Counterspelling",
  "元素掌握 Mastery of Elements",
  "塑形掌握 Mastery of Shaping",
  "法术之力 Spell Power",
  "类法术能力 Spell-Like Ability"
]);

export function impromptuSneakUses(actor) {
  const level = classLevel(actor, "arcaneTrickster");
  if (level < 3) return 0;
  return level >= 7 ? 2 : 1;
}

export function rangedLegerdemainUses(actor) {
  const level = classLevel(actor, "arcaneTrickster");
  if (level < 1) return 0;
  return Math.min(3, 1 + Math.floor((level - 1) / 4));
}

export function wildSurgeBonus() {
  return 1;
}

export function abundantStepCasterLevel(actor) {
  return Math.floor(classLevel(actor, "monk") / 2);
}

export function abundantStepRange(actor) {
  return 400 + 40 * abundantStepCasterLevel(actor);
}

export function emptyBodyRounds(actor) {
  return classLevel(actor, "monk") >= 19 ? classLevel(actor, "monk") : 0;
}

export function skillMasteryCount(actor) {
  const level = classLevel(actor, "rogue");
  if (level < 10) return 0;
  return Math.max(1, 3 + abilityMod(actor, "int"));
}

export function defensiveRollAvailable(actor) {
  return classLevel(actor, "rogue") >= 10;
}

function currentDayKey() {
  return Math.floor((Number(game.time?.worldTime) || 0) / 86400);
}

async function consumeDailyFlag(actor, key, max) {
  let state = actor?.flags?.[MODULE_ID]?.[key] ?? actor?.getFlag?.(MODULE_ID, key);
  const day = currentDayKey();
  if (Number(state?.day) !== day) state = { day, used: 0 };
  if (Number(state.used) >= max) return false;
  await setFlagSafe(actor, key, { day, used: Number(state.used) + 1 });
  return true;
}

async function useArcaneArcherArrow(item, actor, kind) {
  if (kind === "arcane-archer-enhance-arrow") {
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：被动生效，弓/弩攻击自动获得 +` +
      `${enhanceArrowBonus(actor)} 增强加值（视为魔法武器）。</p>`);
    return;
  }
  if (kind === "arcane-archer-hail-of-arrows") {
    const targets = hailOfArrowsTargets(actor);
    if (!targets.length) {
      ui.notifications?.warn?.("Easy 3R：300 尺内没有可射击的目标。");
      return;
    }
    await setUserTargets(targets);
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：已选中 ${targets.length} 个目标，` +
      `请为每个目标分别以主要攻击加值射击一次（每个目标仅一箭）。</p>`);
    return;
  }
  if (kind === "arcane-archer-imbue-arrow") {
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：请选择箭着点并手动施放一个区域法术，` +
      `以箭着点作为法术区域中心；施法与射箭须在同一轮完成。</p>`);
    return;
  }
  if (kind === "arcane-archer-arrow-of-death") {
    const token = selectedTargetToken(actor);
    const target = token?.actor;
    if (!target) {
      ui.notifications?.warn?.("Easy 3R：请先选择死亡箭目标。");
      return;
    }
    const rollMode = game.settings?.get?.("core", "rollMode") ?? "gmroll";
    const roll = await runSavingThrow(target, "fort", "con", 20, rollMode);
    const total = Number(roll?.total);
    const success = Number.isFinite(total) && total >= 20;
    if (!success) await setCondition(target, "dead", true).catch(() => {});
    await decrementUses(item);
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：目标 ${escapeHtml(target.name ?? "目标")} ` +
      `强韧豁免 ${Number.isFinite(total) ? total : "未完成"} vs DC 20 — ${success ? "成功" : "失败，立即死亡"}。</p>`);
    return;
  }
  if (!(await consumeDailyFlag(actor, `arcane-arrow-${kind}`, 1))) {
    ui.notifications?.warn?.(`Easy 3R：${item.name} 今日次数已用尽。`);
    return;
  }
  await setFlagSafe(actor, "arcane-arrow-next", { kind, day: currentDayKey() });
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：已准备下一支特殊箭。` +
    `${kind === "arcane-archer-seeker-arrow" ? "追踪箭可绕过弯角，无视掩蔽与隐蔽；" : "相位箭可穿过非魔法障壁，无视掩蔽、隐蔽与护甲；"}` +
    `请进行下一次弓/弩攻击。</p>`);
}

async function useTricksterAbility(item, actor, kind) {
  if (kind === "impromptu-sneak") {
    const max = impromptuSneakUses(actor);
    if (!max || !(await consumeDailyFlag(actor, "impromptu-sneak", max))) {
      ui.notifications?.warn?.("Easy 3R：强行偷袭今日次数已用尽或尚未获得。");
      return;
    }
    await setFlagSafe(actor, "impromptu-sneak-next", { day: currentDayKey() });
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：下一次近战或远程攻击视为偷袭` +
      `（远程须在 30 尺内），目标本次防御失去敏捷加值；免疫偷袭的生物仍不受伤，但同样失去敏捷加值。</p>`);
    return;
  }
  if (kind === "ranged-legerdemain") {
    const max = rangedLegerdemainUses(actor);
    if (!max || !(await consumeDailyFlag(actor, "ranged-legerdemain", max))) {
      ui.notifications?.warn?.("Easy 3R：远程手法今日次数已用尽或尚未获得。");
      return;
    }
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：30 尺内可远程进行解除装置、开锁或手上功夫；` +
      `技能 DC +5，不能取 10，目标重量须不超过 5 磅。今日剩余次数已记录。</p>`);
  }
}

async function useRemainingClassAbility(item, actor, kind) {
  if (kind === "wild-surge") {
    await setFlagSafe(actor, "wild-surge-next", { day: currentDayKey() });
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：下一次显能获得 +1 显能者等级，` +
      `并可免费增幅 1 点灵能点；显能后请按狂野冲动规则由 GM 处理精神虚弱。</p>`);
    return;
  }
  if (kind === "abundant-step") {
    const range = abundantStepRange(actor);
    if (!(await consumeDailyFlag(actor, "abundant-step", 1))) {
      ui.notifications?.warn?.("Easy 3R：遁术今日次数已用尽。");
      return;
    }
    const caster = actorToken(actor);
    const destination = selectedTargetToken(actor);
    if (caster && destination) {
      const grid = Number(canvas.grid?.size) || 100;
      const x = Number(destination.document?.x) + grid;
      const y = Number(destination.document?.y);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        await caster.document?.update?.({ x, y }).catch(() => {});
      }
    }
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：如同次元门传送，距离上限 ${range} 尺，` +
      `施法者等级 ${abundantStepCasterLevel(actor)}；已移动施法者 Token 至选定目标附近（无目标时请手动移动）。</p>`);
    return;
  }
  if (kind === "empty-body") {
    const rounds = emptyBodyRounds(actor);
    if (!rounds) {
      ui.notifications?.warn?.("Easy 3R：武僧 19 级起才能获得空灵体。");
      return;
    }
    const { applied } = await applySelfAction(item, actor,
      'Create unique "Ethereal Jaunt" from D35E.commonbuffs on self;Activate buff "Ethereal Jaunt" on self;');
    const now = Number(game.time?.worldTime) || 0;
    await setFlagSafe(actor, "empty-body", { endsAt: now + rounds * ROUND_SECONDS, rounds });
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：进入灵体状态，每日总持续轮数为 ${rounds} 轮；` +
      `${applied ? "已尝试激活 Ethereal Jaunt 增益。" : "D35E 没有对应原生状态，请 GM 按同游灵界处理。"}</p>`);
    return;
  }
  if (kind === "high-arcana") {
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：可选高等奥术 — ${HIGH_ARCANA_OPTIONS.join("、")}。` +
      `每项须永久消耗一个对应等级奥术法术位。</p>`);
    return;
  }
  if (kind === "animal-companion") {
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：请从伙伴列表选择生物，并由 GM 在角色表中创建/关联伙伴。` +
      `共享法术、传递接触法术、情感链接等需按职业规则手动处理。</p>`);
    return;
  }
  if (kind === "opportunist") {
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：每轮一次，可对刚被他人近战伤害的敌人进行一次借机攻击；` +
      `该攻击计入每轮借机攻击次数。</p>`);
    return;
  }
  if (kind === "crippling-strike") {
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：每次偷袭额外造成 2 点力量伤害（每天恢复 1 点）；` +
      `请由 GM 在目标属性中扣减力量。</p>`);
    return;
  }
  if (kind === "slippery-mind") {
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：受到惑控系法术或效果影响且豁免失败时，` +
      `1 轮后可以以相同 DC 再尝试一次豁免（仅一次额外机会）。</p>`);
    return;
  }
  if (kind === "skill-mastery") {
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：可选择 ${skillMasteryCount(actor)} 种技能，` +
      `在压力下对这些技能检定取 10。请记录所选技能。</p>`);
    return;
  }
  if (kind === "defensive-roll") {
    await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：每日一次，当武器伤害会使生命值降到 0 或以下时，` +
      `可作 DC=伤害值的反射豁免；成功只受一半伤害。失去敏捷加值时不能使用。</p>`);
  }
}

export function damageReductionValue(actor) {
  const level = classLevel(actor, "barbarian");
  if (level >= 19) return 5;
  if (level >= 16) return 4;
  if (level >= 13) return 3;
  if (level >= 10) return 2;
  if (level >= 7) return 1;
  return 0;
}

export function perfectSelfBenefits(actor) {
  if (classLevel(actor, "monk") < 20) return null;
  return { dr: 10, bypass: "magic", creatureType: "outsider" };
}

export function slowFallDistance(actor) {
  const level = classLevel(actor, "monk");
  if (level < 4) return 0;
  return Math.min(100, 20 + Math.floor((level - 4) / 2) * 10);
}

/**
 * Favored Enemy is stored as text-only feat items, e.g. "宿敌（不死）+2".
 * Match the target type against the item label and read the bonus.
 */
export function favoredEnemyBonus(actor, targetType) {
  if (!actor?.items || !targetType) return 0;
  const needle = String(targetType).toLowerCase();
  const items = actor.items.contents ?? Array.from(actor.items);
  let best = 0;
  for (const item of items) {
    if (classAbilityKind(item) !== "favored-enemy") continue;
    const label = itemLabel(item).toLowerCase();
    if (!label.includes(needle)) continue;
    const match = label.match(/\+\s*(\d+)/) || label.match(/(\d+)\s*点/);
    const bonus = match ? Number(match[1]) : 2;
    if (Number.isFinite(bonus) && bonus > best) best = bonus;
  }
  return best;
}

export function favoredEnemySkillBonus(actor, targetType) {
  return favoredEnemyBonus(actor, targetType);
}

function selectedTargetActors() {
  return Array.from(game.user?.targets ?? [])
    .map(token => token?.actor)
    .filter(Boolean);
}

export function favoredEnemyParts(chat, options) {
  const actor = chat?.item?.actor ?? chat?.actor;
  if (!actor) return;
  let best = 0;
  for (const target of selectedTargetActors()) {
    const type = target?.system?.attributes?.creatureType ??
      target?.system?.details?.race ??
      target?.system?.details?.type ??
      target?.name;
    best = Math.max(best, favoredEnemyBonus(actor, type));
  }
  if (!best) return;
  options.extraParts = [
    ...(options.extraParts ?? []),
    [String(best), "无类型", "damage-untyped", "宿敌"]
  ];
}

export function barbarianDamageReductionParts(actor, dr) {
  const value = damageReductionValue(actor);
  if (!value || !Array.isArray(dr)) return;
  if (dr.some(entry => entry?.uid === "easy3r-dr")) return;
  dr.push({ uid: "easy3r-dr", name: "伤害减免", value, lethal: false });
}

async function useBattleCommand(item, actor) {
  const token = selectedTargetToken(actor);
  const target = token?.actor;
  if (!target) {
    ui.notifications?.warn?.(`Easy 3R：请先选择一个${item.name}目标。`);
    return;
  }
  const bonus = battleCommandBonus(actor);
  await setFlagSafe(target, "battle-command", {
    bonus,
    source: actor.name,
    grantedAt: Number(game.time?.worldTime) || 0
  });
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：目标 ${escapeHtml(target.name ?? "目标")} ` +
    `获得一次对抗恐惧的额外豁免机会（加值 +${bonus}）。成功后该加值保留至下一次恐惧豁免。</p>`);
}

async function useInitiativeBonus(item, actor) {
  const action = (item?.system?.specialActions ?? []).find(candidate => candidate?.action)?.action;
  if (!action) {
    ui.notifications?.warn?.(`Easy 3R：${item.name} 没有可执行的原生动作。`);
    return;
  }
  const { tokens } = alliedTokens(actor, 60, true);
  let applied = 0;
  for (const token of tokens) {
    if (await applyActionToTarget(token.actor, action, actor, "target")) applied += 1;
  }
  await setUserTargets(tokens);
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：已为 60 尺内 ${applied} 名盟友施加先攻加值` +
    `（当前等级 +${initiativeBonusLevel(actor)}）。</p>`);
}

/* --------------------------------------------------------------------------
 * Fourth batch: shape-changing. D35E can build the polymorph buff from a
 * compendium actor, but leaves picking the form, the HD/type/size limits and
 * the duration to the player.
 * ------------------------------------------------------------------------ */

export const POLYMORPH_KINDS = Object.freeze([
  "wild-shape",
  "wild-shape-elemental",
  "wild-shape-plant",
  "wild-shape-vermin",
  "wild-shape-dragon",
  "wild-shape-magical-beast",
  "wild-shape-elemental-improved",
  "wild-shape-diminutive",
  "wild-shape-fine",
  "wild-shape-gargantuan",
  "wild-shape-colossal",
  "alter-self",
  "polymorph",
  "draconic-polymorph",
  "polymorph-any-object",
  "shapechange"
]);

const SIZE_ORDER = ["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"];
const SIZE_LABELS = {
  fine: "超微型", dim: "微型", tiny: "超小型", sm: "小型", med: "中型",
  lg: "大型", huge: "超大型", grg: "巨型", col: "超巨型"
};
const CREATURE_TYPE_LABELS = {
  aberration: "异怪", animal: "动物", construct: "构装体", dragon: "龙类",
  elemental: "元素", fey: "精类", giant: "巨人", humanoid: "类人生物",
  magicalBeast: "魔法兽", monstrousHumanoid: "人形怪物", ooze: "泥怪",
  outsider: "异界生物", plant: "植物", undead: "不死生物", vermin: "虫类"
};
const POLYMORPH_EXCLUDED_TYPES = Object.freeze(["construct", "elemental", "outsider", "undead"]);

function normalizeSize(size) {
  const value = String(size ?? "").toLowerCase().trim();
  const aliases = {
    "超微型": "fine", "微型": "dim", "超小型": "tiny", "小型": "sm", "中型": "med",
    "大型": "lg", "超大型": "huge", "巨型": "grg", "超巨型": "col",
    diminutive: "dim", small: "sm", medium: "med", large: "lg",
    gargantuan: "grg", colossal: "col"
  };
  return aliases[value] ?? (SIZE_ORDER.includes(value) ? value : "med");
}

function sizeIndex(size) {
  return SIZE_ORDER.indexOf(normalizeSize(size));
}

function creatureType(actor) {
  const system = actor?.system ?? {};
  const type = system.attributes?.creatureType ?? system.details?.creatureType ??
    system.details?.type ?? system.details?.race ?? "";
  const raw = String(type).toLowerCase();
  const aliases = {
    "魔法兽": "magicalBeast", "人形怪物": "monstrousHumanoid", "异界生物": "outsider",
    "构装体": "construct", "龙类": "dragon", "类人生物": "humanoid", "泥怪": "ooze",
    "动物": "animal", "元素": "elemental", "精类": "fey", "巨人": "giant",
    "异怪": "aberration", "植物": "plant", "不死生物": "undead", "虫类": "vermin",
    magicalbeast: "magicalBeast", monstroushumanoid: "monstrousHumanoid"
  };
  if (aliases[type]) return aliases[type];
  if (aliases[raw]) return aliases[raw];
  const match = Object.keys(aliases).find(key => raw.includes(String(key).toLowerCase()));
  return match ? aliases[match] : raw;
}

function actorTotalLevel(actor) {
  const details = actor?.system?.details ?? {};
  const direct = Number(details.totalLevel ?? details.level);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const classes = actor?.system?.classes ?? {};
  let total = 0;
  for (const entry of Object.values(classes)) {
    const value = Number(typeof entry === "number" ? entry : entry?.level ?? entry?.levels);
    if (Number.isFinite(value) && value > 0) total += value;
  }
  return total || actorHitDice(actor);
}

function spellCasterLevel(actor, item) {
  const key = item?.system?.spellbook;
  const book = key ? actor?.system?.attributes?.spells?.spellbooks?.[key] : null;
  const level = Number(book?.cl?.total ?? book?.cl ?? book?.casterLevel);
  if (Number.isFinite(level) && level > 0) return level;
  return actorTotalLevel(actor);
}

function alterSelfMaxHd(casterLevel) {
  return Math.max(1, Math.min(5, Math.floor(casterLevel)));
}

function polymorphAnyObjectDuration(actor, form, casterLevel) {
  const actorType = creatureType(actor);
  const formType = creatureType(form);
  const kingdom = type => {
    if (["plant"].includes(type)) return "vegetable";
    if (["construct"].includes(type)) return "mineral";
    if (["outsider", "elemental", "fey", "undead"].includes(type)) return type;
    return "animal";
  };
  let points = 0;
  if (actorType && formType && kingdom(actorType) === kingdom(formType)) points += 5;
  if (actorType && formType && actorType === formType) points += 2;
  if (normalizeSize(actor?.system?.traits?.size) === normalizeSize(form?.system?.traits?.size)) points += 2;
  if (points >= 9) return { permanent: true, rounds: 0, points };
  return { permanent: false, rounds: Math.max(0, Math.floor(casterLevel)) * 200, points };
}

const WILD_SHAPE_TYPE_FEATS = Object.freeze({
  plant: [/^植物变身/, /^plant\s+wild\s+shape$/i],
  vermin: [/^虫类变身/, /^vermin\s+wild\s+shape$/i],
  dragon: [/^龙之变身/, /^dragon\s+wild\s+shape$/i],
  magicalBeast: [/^魔法兽变身/, /^magical\s+beast\s+wild\s+shape$/i],
  improvedElemental: [/^强化元素变身/, /^improved\s+elemental\s+wild\s+shape$/i],
  diminutive: [/^微型变身/, /^diminutive\s+wild\s+shape$/i],
  fine: [/^超微型变身/, /^fine\s+wild\s+shape$/i],
  gargantuan: [/^巨型变身/, /^gargantuan\s+wild\s+shape$/i],
  colossal: [/^超巨型变身/, /^colossal\s+wild\s+shape$/i]
});

const WILD_SHAPE_TYPE_KINDS = Object.freeze({
  "wild-shape-plant": "plant",
  "wild-shape-vermin": "vermin",
  "wild-shape-dragon": "dragon",
  "wild-shape-magical-beast": "magicalBeast"
});

function wildShapeFeatCapabilities(actor) {
  const caps = {};
  for (const [key, patterns] of Object.entries(WILD_SHAPE_TYPE_FEATS)) {
    caps[key] = hasFeat(actor, patterns);
  }
  return caps;
}

function wildShapeSizeLimits(druidLevel, caps) {
  let minSize = druidLevel >= 11 ? "tiny" : "sm";
  let maxSize = druidLevel >= 15 ? "huge" : druidLevel >= 8 ? "lg" : "med";
  if (caps.fine) minSize = "fine";
  else if (caps.diminutive) minSize = "dim";
  if (caps.colossal) maxSize = "col";
  else if (caps.gargantuan) maxSize = "grg";
  return { minSize, maxSize };
}

/**
 * Rule data for the shape-changing spells/features. All durations are in
 * D35E timeline rounds (one round = six seconds).
 */
export function polymorphRules(actor, item) {
  const kind = classAbilityKind(item);
  if (!POLYMORPH_KINDS.includes(kind)) return null;
  const casterSize = normalizeSize(actor?.system?.traits?.size);
  const casterLevel = Math.max(1, spellCasterLevel(actor, item));
  const actorHd = actorHitDice(actor);
  const base = {
    kind,
    casterLevel,
    casterSize,
    available: true,
    minSize: "fine",
    maxSize: "col",
    sizeDelta: null,
    allowedTypes: null,
    maxHd: casterLevel,
    rounds: 0,
    permanent: false,
    buffType: "polymorph",
    label: item?.name ?? "变形"
  };

  if (kind.startsWith("wild-shape-") || kind === "wild-shape") {
    const druidLevel = Math.max(classLevel(actor, "druid") || actorTotalLevel(actor), 1);
    const caps = wildShapeFeatCapabilities(actor);
    const animalSizes = wildShapeSizeLimits(druidLevel, caps);
    const elemental = kind === "wild-shape-elemental"
      || kind === "wild-shape-elemental-improved";
    if (elemental) {
      const improved = kind === "wild-shape-elemental-improved" || caps.improvedElemental;
      const sizes = improved
        ? animalSizes
        : { minSize: "sm", maxSize: druidLevel >= 20 ? "huge" : "lg" };
      return {
        ...base,
        available: druidLevel >= 16,
        maxHd: druidLevel,
        allowedTypes: ["elemental"],
        ...sizes,
        rounds: druidLevel * 600,
        buffType: "wildshape",
        label: kind === "wild-shape-elemental"
          ? `${item?.name ?? "野性变身"}（元素）`
          : (item?.name ?? "强化元素变身")
      };
    }
    const fixedType = WILD_SHAPE_TYPE_KINDS[kind];
    let allowedTypes;
    if (fixedType) {
      allowedTypes = [fixedType];
    } else {
      allowedTypes = ["animal"];
      if (druidLevel >= 12 || caps.plant) allowedTypes.push("plant");
      if (caps.vermin) allowedTypes.push("vermin");
      if (caps.magicalBeast) allowedTypes.push("magicalBeast");
      if (caps.dragon) allowedTypes.push("dragon");
    }
    let { minSize, maxSize } = animalSizes;
    if (kind === "wild-shape-diminutive") minSize = "dim";
    if (kind === "wild-shape-fine") minSize = "fine";
    if (kind === "wild-shape-gargantuan") maxSize = "grg";
    if (kind === "wild-shape-colossal") maxSize = "col";
    return {
      ...base,
      available: druidLevel >= 5,
      maxHd: druidLevel,
      allowedTypes,
      minSize,
      maxSize,
      rounds: druidLevel * 600,
      buffType: "wildshape",
      label: item?.name ?? "野性变身"
    };
  }

  if (kind === "alter-self") {
    const ownType = creatureType(actor) || "humanoid";
    return {
      ...base,
      allowedTypes: [ownType],
      maxHd: alterSelfMaxHd(casterLevel),
      sizeDelta: 1,
      rounds: casterLevel * 10,
      buffType: "alter-self",
      label: item?.name ?? "变身术"
    };
  }

  if (kind === "polymorph" || kind === "polymorph-any-object") {
    const limit = Math.min(casterLevel, 15);
    return {
      ...base,
      allowedTypes: null,
      excludedTypes: [...POLYMORPH_EXCLUDED_TYPES],
      maxHd: limit,
      rounds: kind === "polymorph" ? casterLevel * 10 : casterLevel * 200,
      buffType: "polymorph",
      label: item?.name ?? "变形术"
    };
  }

  if (kind === "draconic-polymorph") {
    return {
      ...base,
      allowedTypes: null,
      excludedTypes: [...POLYMORPH_EXCLUDED_TYPES],
      maxHd: Math.min(actorHd, 20),
      rounds: casterLevel * 10,
      buffType: "polymorph",
      label: item?.name ?? "龙类变形"
    };
  }

  // Shapechange: any non-unique creature, max 25 HD, 10 minutes per level.
  return {
    ...base,
    maxHd: Math.min(casterLevel, 25),
    rounds: casterLevel * 100,
    buffType: "polymorph",
    label: item?.name ?? "形体变化"
  };
}

export function polymorphFormEligible(form, rules, casterSize = rules?.casterSize) {
  if (!form || form.type !== "npc" || !rules) return false;
  const formType = creatureType(form);
  if (rules.allowedTypes && !rules.allowedTypes.includes(formType)) return false;
  if (rules.excludedTypes?.includes(formType)) return false;
  const hd = actorHitDice(form);
  if (hd > rules.maxHd) return false;
  const formSize = normalizeSize(form?.system?.traits?.size);
  const min = sizeIndex(rules.minSize);
  const max = sizeIndex(rules.maxSize);
  const index = sizeIndex(formSize);
  if (index < min || index > max) return false;
  if (rules.sizeDelta != null && Math.abs(index - sizeIndex(casterSize)) > rules.sizeDelta) return false;
  return true;
}

export function polymorphFormLabel(form) {
  const type = creatureType(form) || "未知类型";
  const typeLabel = CREATURE_TYPE_LABELS[type] ?? type;
  const size = normalizeSize(form?.system?.traits?.size);
  return `${form?.name ?? "未命名"} [${typeLabel}，${SIZE_LABELS[size] ?? size}，${actorHitDice(form)} HD]`;
}

function bestiaryPacks() {
  const packs = globalThis.game?.packs;
  if (!packs) return [];
  if (Array.isArray(packs)) return packs;
  if (packs.contents) return Array.from(packs.contents);
  if (typeof packs.values === "function") return Array.from(packs.values());
  return Array.from(packs);
}

const BESTIARY_INDEX_FIELDS = [
  "type",
  "system.traits.size",
  "system.attributes.creatureType",
  "system.attributes.hd.total",
  "system.details.creatureType",
  "system.details.type",
  "system.details.race",
  "system.details.totalLevel",
  "system.details.level"
];

function bestiaryIndexForm(entry, pack) {
  const system = entry?.system ?? {};
  return {
    id: entry?._id ?? entry?.id,
    name: entry?.name,
    type: entry?.type ?? "npc",
    img: entry?.img,
    uuid: entry?.uuid,
    system: {
      traits: system.traits ?? {},
      attributes: system.attributes ?? {},
      details: system.details ?? {}
    },
    indexed: true,
    pack,
    packId: pack?.collection ?? pack?.metadata?.id ?? pack?.metadata?.name ?? null
  };
}

/**
 * Only reads the lightweight compendium index for each Actor pack. Full Actor
 * documents are fetched lazily after the player chooses a form.
 */
async function loadBestiaryIndex() {
  const packs = bestiaryPacks().filter(pack => {
    const documentName = pack?.documentName ?? pack?.metadata?.type ?? pack?.metadata?.entity;
    return !documentName || documentName === "Actor";
  });
  const groups = await Promise.all(packs.map(async pack => {
    try {
      if (typeof pack?.getIndex === "function") {
        const index = await pack.getIndex({ fields: BESTIARY_INDEX_FIELDS });
        const entries = Array.isArray(index)
          ? index
          : typeof index?.values === "function"
            ? Array.from(index.values())
            : Array.from(index ?? []);
        return entries
          .filter(entry => !entry.type || entry.type === "npc")
          .map(entry => bestiaryIndexForm(entry, pack));
      }
      const entries = typeof pack?.getDocuments === "function" ? await pack.getDocuments() : [];
      return (entries ?? []).filter(actor => actor?.type === "npc");
    } catch (error) {
      console.warn(`${MODULE_ID}: 读取怪物图鉴索引失败`, error);
      return [];
    }
  }));
  return groups.flat();
}

let bestiaryCache = null;
let bestiaryCacheAt = 0;
const BESTIARY_CACHE_MS = 60_000;

export function clearPolymorphFormCache() {
  bestiaryCache = null;
  bestiaryCacheAt = 0;
}

/**
 * Returns eligible bestiary forms sorted by HD then name. Tests can pass
 * `forms` to avoid touching game.packs.
 */
export async function polymorphFormOptions(actor, item, { forms = null, ignoreLevel = false } = {}) {
  const rules = polymorphRules(actor, item);
  if (!rules) return [];
  if (!rules.available && !ignoreLevel) return [];
  let docs = forms;
  if (!docs) {
    const now = Date.now();
    if (!bestiaryCache || now - bestiaryCacheAt > BESTIARY_CACHE_MS) {
      bestiaryCache = await loadBestiaryIndex();
      bestiaryCacheAt = now;
    }
    docs = bestiaryCache;
  }
  const options = [];
  for (const form of docs) {
    if (!form || form.type !== "npc") continue;
    if (form.id && actor?.id && form.id === actor.id) continue;
    if (!polymorphFormEligible(form, rules, rules.casterSize)) continue;
    options.push({
      id: form.id ?? form._id ?? form.name,
      name: form.name ?? "未命名",
      label: polymorphFormLabel(form),
      actor: form,
      hd: actorHitDice(form),
      type: creatureType(form),
      size: normalizeSize(form?.system?.traits?.size)
    });
  }
  options.sort((left, right) =>
    left.hd - right.hd || String(left.name).localeCompare(String(right.name), "zh-Hans-CN"));
  return options;
}

function dialogRoot(html) {
  return html?.nodeType === 1 ? html : html?.[0] ?? html;
}

async function choosePolymorphForm(title, options) {
  if (!options.length) return null;
  const DialogClass = ensureDialogClass();
  if (!DialogClass) return options[0];
  const optionHtml = options.map(option =>
    `<option value="${escapeHtml(option.id)}">${escapeHtml(option.label)}</option>`
  ).join("");
  const content = `<div class="easy3r-polymorph-picker">` +
    `<label>筛选：<input type="text" name="form-search" placeholder="输入名称、类型或 HD" autocomplete="off" /></label>` +
    `<select name="form" size="14" style="width:100%">${optionHtml}</select>` +
    `<p class="notes">共 ${options.length} 个符合规则的目标形态。</p></div>`;
  return await new Promise(resolve => {
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    new DialogClass({
      title,
      content,
      buttons: {
        ok: {
          label: "确定",
          callback: html => {
            const root = dialogRoot(html);
            const id = root?.querySelector?.('[name="form"]')?.value;
            finish(options.find(option => String(option.id) === String(id)) ?? options[0]);
          }
        },
        cancel: { label: "取消", callback: () => finish(null) }
      },
      default: "ok",
      close: () => finish(null),
      render: html => {
        const root = dialogRoot(html);
        const search = root?.querySelector?.('[name="form-search"]');
        const select = root?.querySelector?.('[name="form"]');
        if (!search || !select) return;
        const filter = () => {
          const needle = String(search.value ?? "").trim().toLowerCase();
          let first = null;
          for (const option of Array.from(select.options ?? [])) {
            const match = !needle || String(option.textContent ?? "").toLowerCase().includes(needle);
            option.hidden = !match;
            option.disabled = !match;
            if (match && !first) first = option;
          }
          const selected = select.selectedOptions?.[0];
          if (first && (!selected || selected.hidden || selected.disabled)) select.value = first.value;
        };
        search.addEventListener("input", filter);
      }
    }, { width: 640 }).render(true);
  });
}

function shapechangeSource(form) {
  if (typeof form?.toObject === "function") return form.toObject(false);
  if (typeof form?.toJSON === "function") return form.toJSON();
  return form;
}

const IMAGE_EXTENSION = /\.(?:png|jpe?g|webp|gif|svg|avif|bmp|tiff?|ico)(?:[?#].*)?$/i;

function validTokenImage(src) {
  const value = String(src ?? "").trim();
  return value && IMAGE_EXTENSION.test(value) ? value : "";
}

function absoluteImageUrl(src) {
  const value = String(src ?? "").trim();
  if (!value) return "";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) || value.startsWith("data:")) return value;
  try {
    const route = globalThis.foundry?.utils?.getRoute?.(value) ?? value;
    const origin = globalThis.window?.location?.origin;
    if (origin) return new URL(route, `${origin}/`).href;
    const base = globalThis.document?.baseURI;
    if (base) return new URL(value, base).href;
  } catch { /* Non-browser environments keep the relative path. */ }
  return value;
}

function polymorphTokenImage(form) {
  return validTokenImage(form?.system?.tokenImg) ||
    validTokenImage(form?.prototypeToken?.texture?.src) ||
    validTokenImage(form?.img) ||
    "icons/svg/mystery-man.svg";
}

/**
 * D35E writes `origData.system.tokenImg` into shape-change activate actions.
 * Besides invalid or missing images, D35E treats any value containing "/" as a
 * rollable formula, so image paths must be absolute URLs when the action is
 * executed. Both problems are repaired before the buff is created.
 */
function sanitizeShapechangeImages(data, form) {
  const safe = polymorphTokenImage(form);
  const safeAction = absoluteImageUrl(safe);
  const source = shapechangeSource(form);
  for (const key of ["activateActions", "deactivateActions"]) {
    for (const action of data?.system?.[key] ?? []) {
      if (typeof action?.action !== "string") continue;
      action.action = action.action.replace(
        /Update set data\.shapechangeImg to (.*?) on self/g,
        (match, image) => {
          const valid = validTokenImage(image);
          return `Update set data.shapechangeImg to ${absoluteImageUrl(valid || safeAction)} on self`;
        }
      );
    }
  }
  if (data?.system?.shapechange) {
    const storedSource = data.system.shapechange.source ?? source;
    if (storedSource?.system && !validTokenImage(storedSource.system.tokenImg)) {
      storedSource.system.tokenImg = safe;
    }
    if (!data.system.shapechange.source) data.system.shapechange.source = storedSource;
  }
  return data;
}

function actorShapechangeImage(actor) {
  return [
    actor?.system?.shapechangeImg,
    actor?.system?.tokenImg,
    actor?.prototypeToken?.texture?.src,
    actor?.img
  ].map(validTokenImage).find(Boolean) || "icons/svg/mystery-man.svg";
}

function shapechangeImageRepairs(actor) {
  const updates = {};
  if (!actor?.system) return updates;
  const safe = actorShapechangeImage(actor);
  if (!validTokenImage(actor.system.shapechangeImg)) updates["system.shapechangeImg"] = safe;
  if (!validTokenImage(actor.system.tokenImg)) updates["system.tokenImg"] = safe;
  return updates;
}

async function repairActorShapechangeImages(actor) {
  const updates = shapechangeImageRepairs(actor);
  if (!Object.keys(updates).length || typeof actor?.update !== "function") return;
  await actor.update(updates);
}

async function resolvePolymorphForm(form) {
  if (!form) return null;
  if (typeof form.toObject === "function") return form;
  if (form.pack && typeof form.pack.getDocument === "function" && form.id != null) {
    const doc = await form.pack.getDocument(form.id);
    if (doc) return doc;
  }
  return form;
}

const ALTER_SELF_SPEED_KEYS = ["land", "climb", "swim", "burrow", "fly"];

function alterSelfNumeric(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/**
 * D35E only copies speeds and natural armor for polymorph/wildshape buffs.
 * Alter Self keeps the caster's ability scores but should still gain the
 * new form's physical qualities, so add those changes ourselves.
 */
function addAlterSelfPhysicalChanges(data, form) {
  if (!data?.system) return data;
  if (!Array.isArray(data.system.changes)) data.system.changes = [];
  const speeds = form?.system?.attributes?.speed ?? {};
  for (const key of ALTER_SELF_SPEED_KEYS) {
    const total = alterSelfNumeric(speeds?.[key]?.total);
    data.system.changes.push([String(total), "speed", `${key}Speed`, "replace", total]);
  }
  const natural = alterSelfNumeric(
    form?.system?.attributes?.naturalACTotal ?? form?.system?.attributes?.naturalAC
  );
  if (natural > 0) {
    const value = Math.min(5, Math.floor(natural));
    data.system.changes.push([String(value), "ac", "nac", "base", value]);
  }
  return data;
}

/**
 * Draconic Polymorph is polymorph with a 20 HD ceiling and stronger physical
 * scores: Strength is the form's average +8 and Constitution +2.
 */
function addDraconicPolymorphChanges(data, form) {
  if (!Array.isArray(data?.system?.changes)) return data;
  const boosts = { str: 8, con: 2 };
  for (const change of data.system.changes) {
    if (!Array.isArray(change) || change[1] !== "ability" || change[3] !== "replace") continue;
    const key = change[2];
    const boost = boosts[key];
    if (!boost) continue;
    const raw = Number(change[4] ?? form?.system?.abilities?.[key]?.total ?? 0);
    const value = (Number.isFinite(raw) ? raw : 0) + boost;
    change[0] = String(value);
    change[4] = value;
  }
  return data;
}

export function polymorphBuffTimelineData(rounds, permanent = false) {
  if (permanent || !(Number(rounds) > 0)) {
    return { enabled: false, total: 0, elapsed: 0, formula: "", deleteOnExpiry: true, tickOnEnd: true };
  }
  return {
    enabled: true,
    total: Math.floor(Number(rounds)),
    elapsed: 0,
    formula: "",
    deleteOnExpiry: true,
    tickOnEnd: true
  };
}

export async function buildPolymorphBuffData(actor, item, form, options = {}) {
  const rules = options.rules ?? polymorphRules(actor, item);
  if (!rules) return null;
  form = await resolvePolymorphForm(form);
  if (!form) return null;
  let toPolymorphBuff = options.toPolymorphBuff;
  if (typeof toPolymorphBuff !== "function") {
    if (typeof form.toObject !== "function") {
      throw new Error("变身形态必须是完整的 Actor 文档");
    }
    const { Item35E } = await import("../../../../systems/D35E/module/item/entity.js");
    if (typeof Item35E?.toPolymorphBuff !== "function") {
      throw new Error("D35E Item35E.toPolymorphBuff is unavailable");
    }
    toPolymorphBuff = (source, type) => Item35E.toPolymorphBuff(source, type);
  }
  const data = await toPolymorphBuff(form, rules.buffType);
  if (rules.buffType === "alter-self") addAlterSelfPhysicalChanges(data, form);
  if (rules.kind === "draconic-polymorph") addDraconicPolymorphChanges(data, form);
  delete data._id;
  const pao = rules.kind === "polymorph-any-object"
    ? polymorphAnyObjectDuration(actor, form, rules.casterLevel)
    : null;
  const permanent = options.permanent ?? pao?.permanent ?? rules.permanent;
  const rounds = options.rounds ?? pao?.rounds ?? rules.rounds;
  const source = shapechangeSource(form);
  data.system = {
    ...(data.system ?? {}),
    active: false,
    shapechange: {
      ...(data.system?.shapechange ?? {}),
      source,
      type: rules.buffType,
      sourceActorName: actor?.name ?? "",
      sourceSpell: item?.name ?? rules.label
    },
    timeline: polymorphBuffTimelineData(rounds, permanent)
  };
  sanitizeShapechangeImages(data, form);
  return { data, rules, permanent, rounds };
}

export async function applyPolymorphForm(actor, item, form, options = {}) {
  // Repair persisted invalid portrait data before any actor/item update can
  // make D35E sync that value into the TokenDocument texture.
  await repairActorShapechangeImages(actor);
  const built = await buildPolymorphBuffData(actor, item, form, options);
  if (!built) return null;
  const existing = (actor?.items?.contents ?? Array.from(actor?.items ?? []))
    .filter(candidate => candidate?.system?.buffType === "shapechange");
  if (existing.length && typeof actor.deleteEmbeddedDocuments === "function") {
    await actor.deleteEmbeddedDocuments("Item", existing.map(candidate => candidate.id));
  }
  if (typeof actor?.createEmbeddedDocuments !== "function") {
    throw new Error("Actor cannot create embedded items");
  }
  const created = await actor.createEmbeddedDocuments("Item", [built.data]);
  const buff = Array.isArray(created) ? created[0] : created;
  if (!buff) return null;
  if (typeof buff.update === "function") {
    await buff.update({ "system.active": true });
  } else if (typeof actor.updateEmbeddedDocuments === "function" && buff.id) {
    await actor.updateEmbeddedDocuments("Item", [{ _id: buff.id, "system.active": true }]);
  }
  return { buff, rules: built.rules, permanent: built.permanent, rounds: built.rounds };
}

async function consumePolymorphUse(item, actor) {
  if (item?.type === "spell") {
    const { ItemCharges } = await import("../../../../systems/D35E/module/item/extensions/charges.js");
    const charges = new ItemCharges(item);
    if (Number(charges.getCharges()) <= 0) {
      ui.notifications?.warn?.(`Easy 3R：${item.name}已没有可用的法术位。`);
      return false;
    }
    await charges.addCharges(-1);
    return true;
  }
  await decrementUses(item);
  return true;
}

async function usePolymorph(item, actor) {
  const rules = polymorphRules(actor, item);
  if (!rules) return;
  if (!rules.available) {
    ui.notifications?.warn?.(`Easy 3R：${item.name}尚未达到可用等级。`);
    return;
  }
  const options = await polymorphFormOptions(actor, item);
  if (!options.length) {
    ui.notifications?.warn?.(`Easy 3R：怪物图鉴中没有符合 ${rules.label} 规则的目标形态。`);
    return;
  }
  const chosen = await choosePolymorphForm(`${rules.label}：选择形态`, options);
  if (!chosen) return;
  let result;
  try {
    result = await applyPolymorphForm(actor, item, chosen.actor, { rules });
  } catch (error) {
    console.error(`${MODULE_ID}: ${item.name} 变形失败`, error);
    ui.notifications?.error?.(`Easy 3R：${item.name}变形失败。`);
    return;
  }
  if (!result) return;
  const consumed = await consumePolymorphUse(item, actor);
  if (!consumed) {
    if (result.buff?.id && typeof actor.deleteEmbeddedDocuments === "function") {
      await actor.deleteEmbeddedDocuments("Item", [result.buff.id]).catch(() => {});
    }
    return;
  }
  const duration = result.permanent
    ? "永久"
    : `${result.rounds} 轮（约 ${Math.max(1, Math.round(result.rounds / 10))} 分钟）`;
  await postChat(`<p><strong>${escapeHtml(item.name)}</strong>：${escapeHtml(actor.name ?? "施法者")} ` +
    `变形为 <strong>${escapeHtml(chosen.name)}</strong>（${escapeHtml(polymorphFormLabel(chosen.actor))}），` +
    `持续 ${duration}。</p>`);
}

export async function processTimedAbilityExpiry(actor, now = Number(game.time?.worldTime) || 0) {
  let changed = false;
  const stance = await getActorFlag(actor, "defensive-stance");
  if (stance && Number(stance.endsAt) <= now) {
    const buff = stance.buffId
      ? actor.items?.find(item => item.id === stance.buffId)
      : findBuff(actor, /defensive\s*stance/i);
    if (buff && actor.deleteEmbeddedDocuments) {
      await actor.deleteEmbeddedDocuments("Item", [buff.id]).catch(() => {});
    }
    await applyActionToTarget(actor,
      'Create unique "Defensive Stance Winded" from D35E.commonbuffs on self;' +
      'Activate buff "Defensive Stance Winded" on self;', actor, "self");
    await setActorFlag(actor, "defensive-stance", null);
    changed = true;
  }
  const euphoria = await getActorFlag(actor, "surging-euphoria");
  if (euphoria && Number(euphoria.endsAt) <= now) {
    const buff = euphoria.buffId
      ? actor.items?.find(item => item.id === euphoria.buffId)
      : findBuff(actor, /surging\s*euphoria|狂野兴奋/i);
    if (buff && actor.deleteEmbeddedDocuments) {
      await actor.deleteEmbeddedDocuments("Item", [buff.id]).catch(() => {});
    }
    await setActorFlag(actor, "surging-euphoria", null);
    changed = true;
  }
  const turned = await getActorFlag(actor, "turned");
  if (turned && Number(turned.endsAt) <= now) {
    await setCondition(actor, "fear", false).catch(() => {});
    await setActorFlag(actor, "turned", null);
    changed = true;
  }
  return changed;
}

const CUSTOM_USE = new Set([
  "rage", "lay-on-hands", "wholeness-of-body", "remove-disease",
  "wild-empathy", "bardic-knowledge", "dark-knowledge",
  "death-attack", "quivering-palm",
  "bardic-music", "turn-undead", "turn-elemental", "direct-order",
  "detect-good", "detect-evil", "defensive-stance", "surging-euphoria",
  "mind-blade", "psychic-strike", "bladewind", "battle-command", "initiative-bonus",
  "wild-shape", "wild-shape-elemental", "wild-shape-plant", "wild-shape-vermin",
  "wild-shape-dragon", "wild-shape-magical-beast", "wild-shape-elemental-improved",
  "wild-shape-diminutive", "wild-shape-fine", "wild-shape-gargantuan", "wild-shape-colossal",
  "alter-self", "polymorph", "draconic-polymorph",
  "polymorph-any-object", "shapechange",
  "arcane-archer-enhance-arrow", "arcane-archer-imbue-arrow", "arcane-archer-seeker-arrow",
  "arcane-archer-phase-arrow", "arcane-archer-hail-of-arrows", "arcane-archer-arrow-of-death",
  "high-arcana", "animal-companion", "impromptu-sneak", "ranged-legerdemain", "wild-surge",
  "opportunist", "crippling-strike", "slippery-mind", "skill-mastery", "defensive-roll",
  "abundant-step", "empty-body"
]);

async function handleCustomUse(kind, item, actor) {
  if (kind === "rage") return useRage(item, actor);
  if (kind === "lay-on-hands") return useHealing(item, actor, false);
  if (kind === "wholeness-of-body") return useHealing(item, actor, true);
  if (kind === "remove-disease") return useRemoveDisease(item, actor);
  if (kind === "wild-empathy") return useWildEmpathy(item, actor);
  if (kind === "bardic-knowledge") return useBardicKnowledge(item, actor);
  if (kind === "dark-knowledge") return useDarkKnowledge(item, actor);
  if (kind === "death-attack" || kind === "quivering-palm") return useSaveAbility(item, actor, kind);
  if (kind === "bardic-music") return useBardicMusic(item, actor);
  if (kind === "turn-undead" || kind === "turn-elemental") return useTurnAbility(item, actor, kind);
  if (kind === "direct-order") return useDirectOrder(item, actor);
  if (kind === "detect-good" || kind === "detect-evil") return useDetectAlignment(item, actor, kind);
  if (kind === "defensive-stance") return useDefensiveStance(item, actor);
  if (kind === "surging-euphoria") return useSurgingEuphoria(item, actor);
  if (kind === "mind-blade") return useMindBlade(item, actor);
  if (kind === "psychic-strike") return usePsychicStrike(item, actor);
  if (kind === "bladewind") return useBladewind(item, actor);
  if (kind === "battle-command") return useBattleCommand(item, actor);
  if (kind === "initiative-bonus") return useInitiativeBonus(item, actor);
  if (POLYMORPH_KINDS.includes(kind)) return usePolymorph(item, actor);
  if (kind.startsWith("arcane-archer-")) return useArcaneArcherArrow(item, actor, kind);
  if (kind === "impromptu-sneak" || kind === "ranged-legerdemain") return useTricksterAbility(item, actor, kind);
  return useRemainingClassAbility(item, actor, kind);
}

export function smiteRollContext(item, actor, form) {
  const kind = classAbilityKind(item);
  if (kind !== "smite-evil" && kind !== "smite-good") return null;
  const root = form?.nodeType === 1 ? form : form?.[0] ?? form;
  const rawIds = root?.querySelector?.('[name="target-ids"]')?.value ?? "";
  let tokens = [];
  if (rawIds.trim()) {
    const ids = rawIds.split(";").filter(Boolean);
    tokens = ids.map(id => canvas.tokens?.get?.(id)).filter(Boolean);
  } else {
    tokens = Array.from(game.user?.targets ?? []);
  }
  if (tokens.length && !tokens.some(token => smiteTargetEligible(item, token.actor))) {
    return { active: false, reason: "当前目标不符合破邪/破善斩阵营条件" };
  }
  return {
    active: tokens.length > 0,
    source: smiteLabel(kind),
    kind
  };
}

export function smiteAttackParts(chat, options) {
  const context = chat?.rollData?.threeRSmite;
  if (!context?.active) return options;
  const actor = chat.item?.actor ?? chat.actor;
  const bonus = smiteAttackBonus(actor);
  if (!bonus) return options;
  const extra = [...(options.extraParts ?? [])];
  extra.push({ part: String(bonus), value: bonus, source: context.source ?? "破邪斩" });
  return { ...options, extraParts: extra };
}

export function smiteDamageParts(chat, options) {
  const context = chat?.rollData?.threeRSmite;
  if (!context?.active) return;
  const actor = chat.item?.actor ?? chat.actor;
  const bonus = smiteDamageBonus(actor, context.kind ?? classAbilityKind(chat.item));
  if (!bonus) return;
  options.extraParts = [
    ...(options.extraParts ?? []),
    [String(bonus), "无类型", "damage-untyped", context.source ?? "破邪斩"]
  ];
}

function installUseHook() {
  Hooks.on("D35E.ItemUse.preUseItem", (item, actor, hookValues) => {
    const kind = classAbilityKind(item);
    if (!kind || !CUSTOM_USE.has(kind)) return;
    hookValues.customUse = true;
    Promise.resolve(handleCustomUse(kind, item, actor ?? item?.actor))
      .catch(error => {
        console.error(`${MODULE_ID}: ${item?.name ?? kind} automation failed`, error);
        ui.notifications?.error?.(`Easy 3R：${item?.name ?? kind} 自动结算失败。`);
      });
  });
}

let installed = false;

export async function installClassAbilities() {
  if (installed) return;
  installed = true;
  try {
    const [{ ItemUse }, { ChatAttack }, { ActorDamageHelper }] = await Promise.all([
      import("../../../../systems/D35E/module/item/extensions/use.js"),
      import("../../../../systems/D35E/module/item/chat/chatAttack.js"),
      import("../../../../systems/D35E/module/actor/helpers/actorDamageHelper.js")
    ]);
    if (globalThis.Hooks?.on) installUseHook();

    const rollAttack = ItemUse.prototype.rollAttack;
    ItemUse.prototype.rollAttack = function(fullAttack, form, temporaryItem, actor, data, ...rest) {
      const copy = foundry.utils?.deepClone ? foundry.utils.deepClone(data) : { ...(data ?? {}) };
      try {
        const context = smiteRollContext(this.item, actor ?? this.item?.actor, form);
        if (context) copy.threeRSmite = context;
      } catch (error) {
        console.warn(`${MODULE_ID}: 破邪/破善斩判定失败`, error);
      }
      return rollAttack.call(this, fullAttack, form, temporaryItem, actor, copy, ...rest);
    };

    const addAttack = ChatAttack.prototype.addAttack;
    ChatAttack.prototype.addAttack = async function(options = {}) {
      const prepared = smiteAttackParts(this, options);
      return addAttack.call(this, prepared);
    };

    Hooks.on("D35E.ChatAttack.preAddDamage", (chatAttack, options) => {
      try { smiteDamageParts(chatAttack, options); } catch (error) { console.warn(MODULE_ID, error); }
      try { psychicStrikeParts(chatAttack, options); } catch (error) { console.warn(MODULE_ID, error); }
      try { favoredEnemyParts(chatAttack, options); } catch (error) { console.warn(MODULE_ID, error); }
    });
    Hooks.on("D35E.DamageRoll.preCalculateDamage", (actor, hookValues) => {
      try { barbarianDamageReductionParts(actor, hookValues?.dr); } catch (error) { console.warn(MODULE_ID, error); }
    });

    const applyDamage = ActorDamageHelper.applyDamage;
    ActorDamageHelper.applyDamage = function(
      ev, roll, critroll, natural20, natural20Crit, fubmle, fumble20Crit,
      damage, normalDamage, material, alignment, enh, nonLethalDamage, simpleDamage,
      actor, attackerId, attackerTokenId, ammoId, incorporeal, touch
    ) {
      try {
        const attacker = game.actors?.get?.(attackerId);
        const card = ev?.target?.closest?.(".chat-card") ?? ev?.currentTarget?.closest?.(".chat-card");
        const itemId = card?.dataset?.itemId;
        const item = itemId ? attacker?.items?.get?.(itemId) : null;
        const updated = applyKiStrikeBypass(attacker, item, material, alignment, enh);
        material = updated.material;
        alignment = updated.alignment;
        enh = applyArcaneArcherEnhancement(attacker, item, updated.enh);
      } catch (error) {
        console.warn(`${MODULE_ID}: 斗气击伤害处理失败`, error);
      }
      return applyDamage.call(
        this, ev, roll, critroll, natural20, natural20Crit, fubmle, fumble20Crit,
        damage, normalDamage, material, alignment, enh, nonLethalDamage, simpleDamage,
        actor, attackerId, attackerTokenId, ammoId, incorporeal, touch
      );
    };

    const processAllRage = async () => {
      const actors = game.actors?.contents ?? Array.from(game.actors ?? []);
      for (const actor of actors) {
        try {
          if (actor?.flags?.[MODULE_ID]?.rage) await processRageExpiry(actor);
          if (actor?.flags?.[MODULE_ID]?.["defensive-stance"] ||
              actor?.flags?.[MODULE_ID]?.["surging-euphoria"] ||
              actor?.flags?.[MODULE_ID]?.turned) {
            await processTimedAbilityExpiry(actor);
          }
        } catch (error) {
          console.warn(`${MODULE_ID}: 职业能力到期处理失败`, error);
        }
      }
    };
    Hooks.on("updateWorldTime", () => { processAllRage().catch(error => console.warn(MODULE_ID, error)); });
    Hooks.on("updateCombat", () => { processAllRage().catch(error => console.warn(MODULE_ID, error)); });
  } catch (error) {
    installed = false;
    throw error;
  }
}

export const classAbilityHelpers = {
  kind: classAbilityKind,
  definitions: CLASS_ABILITY_DEFINITIONS,
  smiteTargetEligible,
  smiteAttackBonus,
  smiteDamageBonus,
  hasEvasion,
  hasImprovedEvasion,
  wearsRestrictiveArmor,
  applyEvasionOutcome,
  rageDuration,
  healingPool,
  wildEmpathyBonus,
  bardicKnowledgeBonus,
  darkKnowledgeBonus,
  deathAttackDc,
  quiveringPalmDc,
  applyHealing,
  evaluateFormula,
  processRageExpiry,
  processTimedAbilityExpiry,
  smiteRollContext,
  smiteAttackParts,
  smiteDamageParts,
  performRanks,
  bardSongOptions,
  BARD_SONG_DEFINITIONS,
  turnCheckBonus,
  turnUndeadLevel,
  turnMaxHd,
  turnDamagePool,
  turnTargetMatches,
  actorHitDice,
  turnRebuke,
  DIRECT_ORDER_OPTIONS,
  directOrderAction,
  directOrderTargets,
  detectAuraStrength,
  detectAlignmentTargets,
  defensiveStanceDuration,
  initiativeBonusLevel,
  MIND_BLADE_FORMS,
  mindBladeFormOptions,
  mindBladeAction,
  psychicStrikeDice,
  psychicStrikeFormula,
  psychicStrikeParts,
  battleCommandBonus,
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
  arcaneArcherLevel,
  enhanceArrowBonus,
  isRangedWeaponItem,
  applyArcaneArcherEnhancement,
  hailOfArrowsTargets,
  HIGH_ARCANA_OPTIONS,
  impromptuSneakUses,
  rangedLegerdemainUses,
  wildSurgeBonus,
  abundantStepCasterLevel,
  abundantStepRange,
  emptyBodyRounds,
  skillMasteryCount,
  defensiveRollAvailable,
  damageReductionValue,
  perfectSelfBenefits,
  slowFallDistance,
  favoredEnemyBonus,
  favoredEnemySkillBonus,
  favoredEnemyParts,
  barbarianDamageReductionParts,
  POLYMORPH_KINDS,
  polymorphRules,
  polymorphFormEligible,
  polymorphFormOptions,
  polymorphFormLabel,
  polymorphBuffTimelineData,
  buildPolymorphBuffData,
  applyPolymorphForm,
  clearPolymorphFormCache
};
