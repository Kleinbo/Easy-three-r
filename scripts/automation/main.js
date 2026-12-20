import { MODULE_ID } from "../constants.js";
import { isD35E, CN_PACKS, packCollection } from "./sources.js";
import { applyCommonAction, isAutomatedCommonAction, AUTOMATED_COMMON_ACTIONS } from "./common-actions.js";
import { BONUS_TYPES, normalizeBonusType, stackBonusRows } from "./bonus-types.js";
import {
  timedBuffData, replaceTimedBuff, applyTimedBuff, removeTimedEffects,
  effectDeadline, effectIsActive, effectKey
} from "./effects.js";
import { satisfiesRequirement } from "./predicates.js";
import {
  buildContentIndex, findContent, searchContent, clearContentIndex, extractAliases
} from "./content-index.js";
import { CONDITION_KEYS, getCondition, setCondition, isSystemHandledCondition } from "./conditions.js";
import {
  PRESETS_SETTING, normalizePreset, normalizePresetId,
  listPresets, getPreset, savePreset, deletePreset, applyPreset
} from "./presets.js";
import { installWeaponFinesseRules } from "./weapon-finesse.js";
import {
  installSneakRules, prepareSneakAttack, sneakDamage, finishSneakAttack,
  sneakRuleHelpers
} from "./sneak-attack.js";
import {
  installTacticalRules, prepareTacticalAttack, finishTacticalAttack, tacticalConditions
} from "./combat-conditions.js";
import {
  installMovementOpportunities, opportunityState, hasCombatReflexes
} from "./movement-opportunities.js";
import {
  installSpellAutomation, SPELL_EFFECTS, findSpellEffect, spellCasterLevel,
  spellChanges, spellDuration, spellEffectSpec, applySpellEffect
} from "./spells.js";
import { installCommonBuffCompatibility } from "./compendium-compat.js";
import {
  CONCENTRATION_SCENARIOS, concentrationDc, concentrationCheckSpec,
  rollConcentration, promptConcentration
} from "./checks.js";
import {
  grappleDcFromActor, grappleModifier, rollGrappleAction, startGrapple,
  hasImprovedGrapple, installGrappleAutomation
} from "./grapple.js";
import {
  startTrip, startDisarm, startSunder, startBullRush, startOverrun,
  installManeuverAutomation, maneuverRuleHelpers
} from "./maneuvers.js";
import {
  installPointBlankShot, pointBlankShotHelpers
} from "./point-blank-shot.js";
import {
  installAreaDamageAutomation, areaDamageHelpers
} from "./area-damage.js";
import {
  installAreaTargeting, AREA_TEMPLATE_AUTO_REMOVE_SETTING
} from "./area-targeting.js";
import { installFormulaCompatibility } from "./formula-compat.js";
import {
  installVisibilityAutomation, visibilityRuleHelpers, VISIBILITY_SPELLS
} from "./visibility.js";
import {
  installBardAutomation, isBardicMusic, bardicMusicTargets,
  selectBardicMusicTargets, BARDIC_MUSIC_RADIUS
} from "./bard.js";
import {
  installClassAbilities, classAbilityHelpers
} from "./class-abilities.js";
import {
  installFeatAutomation, featRuleHelpers
} from "./feats.js";

/**
 * Entry point for the 3R rule automation skeleton.
 * Rule handlers are registered here and share the merged module's flags,
 * timer helpers and API instead of talking to another module.
 */
export async function processTime() {
  // Timed effects created by automation carry the same MODULE_ID timer flag
  // that the timeline expiry queue already processes. Rule-specific expiry
  // hooks can be added here later.
  return 0;
}

export const automationApi = {
  commonAction: applyCommonAction,
  isAutomatedCommonAction,
  automatedCommonActions: AUTOMATED_COMMON_ACTIONS,
  processTime,
  sources: CN_PACKS,
  packCollection,
  bonusTypes: BONUS_TYPES,
  normalizeBonusType,
  stackBonusRows,
  requirement: satisfiesRequirement,
  conditions: {
    keys: CONDITION_KEYS,
    get: getCondition,
    set: setCondition,
    isSystemHandled: isSystemHandledCondition
  },
  presets: {
    setting: PRESETS_SETTING,
    normalize: normalizePreset,
    normalizeId: normalizePresetId,
    list: listPresets,
    get: getPreset,
    save: savePreset,
    remove: deletePreset,
    apply: applyPreset
  },
  effects: {
    key: effectKey,
    timedBuffData,
    replaceTimedBuff,
    applyTimedBuff,
    removeTimedEffects,
    deadline: effectDeadline,
    isActive: effectIsActive
  },
  content: {
    aliases: extractAliases,
    build: buildContentIndex,
    find: findContent,
    search: searchContent,
    clear: clearContentIndex
  },
  sneak: {
    evaluate: sneakRuleHelpers.evaluateSneak,
    flank: sneakRuleHelpers.flank,
    threatens: sneakRuleHelpers.threatens,
    distance: sneakRuleHelpers.distance,
    reach: sneakRuleHelpers.reach,
    armed: sneakRuleHelpers.armed,
    dice: sneakRuleHelpers.dice,
    prepareAttack: prepareSneakAttack,
    damage: sneakDamage,
    finishAttack: finishSneakAttack
  },
  tactical: {
    supported: tacticalConditions.supported,
    context: tacticalConditions.context,
    prepareAttack: prepareTacticalAttack,
    finishAttack: finishTacticalAttack,
    adjustDefense: tacticalConditions.adjustDefense
  },
  spells: {
    list: SPELL_EFFECTS,
    find: findSpellEffect,
    casterLevel: spellCasterLevel,
    changes: spellChanges,
    duration: spellDuration,
    spec: spellEffectSpec,
    apply: applySpellEffect
  },
  visibility: {
    list: VISIBILITY_SPELLS,
    find: visibilityRuleHelpers.findSpell,
    duration: visibilityRuleHelpers.duration,
    apply: visibilityRuleHelpers.applyEffect,
    hasDetection: visibilityRuleHelpers.hasDetection,
    isOutlined: visibilityRuleHelpers.isOutlined,
    sightObstruction: visibilityRuleHelpers.sightObstruction,
    removeInvisibility: visibilityRuleHelpers.removeInvisibility,
    activeAreas: visibilityRuleHelpers.activeAreas,
    cleanupExpiredAreas: visibilityRuleHelpers.cleanupExpiredAreas
  },
  concentration: {
    scenarios: CONCENTRATION_SCENARIOS,
    dc: concentrationDc,
    spec: concentrationCheckSpec,
    roll: rollConcentration,
    prompt: promptConcentration
  },
  grapple: {
    dc: grappleDcFromActor,
    modifier: grappleModifier,
    roll: rollGrappleAction,
    start: startGrapple,
    hasImprovedGrapple
  },
  maneuvers: {
    trip: startTrip,
    disarm: startDisarm,
    sunder: startSunder,
    bullRush: startBullRush,
    overrun: startOverrun,
    hasImprovedTrip: maneuverRuleHelpers.hasImprovedTrip,
    hasImprovedDisarm: maneuverRuleHelpers.hasImprovedDisarm,
    hasImprovedSunder: maneuverRuleHelpers.hasImprovedSunder,
    hasImprovedBullRush: maneuverRuleHelpers.hasImprovedBullRush,
    hasImprovedOverrun: maneuverRuleHelpers.hasImprovedOverrun
  },
  pointBlankShot: pointBlankShotHelpers,
  areaDamage: areaDamageHelpers,
  movement: {
    opportunityState,
    hasCombatReflexes
  },
  bard: {
    isBardicMusic,
    targets: bardicMusicTargets,
    select: selectBardicMusicTargets,
    radius: BARDIC_MUSIC_RADIUS
  },
  classAbilities: classAbilityHelpers,
  feats: featRuleHelpers
};

Hooks.once("init", () => {
  if (!game.settings?.register) return;
  game.settings.register(MODULE_ID, PRESETS_SETTING, {
    name: "Easy 3R 临时私设效果",
    hint: "由 GM 宏或 API 写入的临时效果预设，不属于任何角色专用规则。",
    scope: "world",
    config: false,
    type: Object,
    default: {}
  });
  game.settings.register(MODULE_ID, AREA_TEMPLATE_AUTO_REMOVE_SETTING, {
    name: "范围法术模板自动移除",
    hint: "Easy 3R 放置范围法术模板并收集目标后，自动移除该模板；关闭后模板会保留，需手动清理。",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
});

Hooks.once("ready", () => {
  if (!isD35E()) return;
  installWeaponFinesseRules().catch(error => console.error(`${MODULE_ID}: weapon finesse install failed`, error));
  installSneakRules().catch(error => console.error(`${MODULE_ID}: sneak attack install failed`, error));
  installTacticalRules().catch(error => console.error(`${MODULE_ID}: tactical conditions install failed`, error));
  installMovementOpportunities();
  installSpellAutomation()
    .catch(error => console.error(`${MODULE_ID}: spell automation install failed`, error))
    .then(() => installVisibilityAutomation())
    .catch(error => console.error(`${MODULE_ID}: visibility automation install failed`, error));
  installCommonBuffCompatibility().catch(error => console.error(`${MODULE_ID}: common buff compatibility install failed`, error));
  installPointBlankShot().catch(error => console.error(`${MODULE_ID}: point blank shot install failed`, error));
  installFormulaCompatibility().catch(error => console.error(`${MODULE_ID}: formula compatibility install failed`, error));
  installGrappleAutomation();
  installManeuverAutomation();
  installAreaDamageAutomation();
  installAreaTargeting().catch(error => console.error(`${MODULE_ID}: area targeting install failed`, error));
  installBardAutomation().catch(error => console.error(`${MODULE_ID}: bard automation install failed`, error));
  installClassAbilities().catch(error => console.error(`${MODULE_ID}: class abilities install failed`, error));
  installFeatAutomation().catch(error => console.error(`${MODULE_ID}: feat automation install failed`, error));
  // Skeleton only: keep bootstrap observable without installing world data.
  console.info(`${MODULE_ID}: 3R automation skeleton ready.`);
});
