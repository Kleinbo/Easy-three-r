import { MODULE_ID } from "../constants.js";

const effectKey = item => item?.flags?.[MODULE_ID]?.key;

function hasActiveEffect(actor, key) {
  return Boolean(actor?.items?.some(item => ["buff", "aura"].includes(item.type)
    && effectKey(item) === key
    && item.system?.active));
}

/**
 * Evaluate a rule requirement against an actor.
 *
 * Supported shapes:
 *   true / null / undefined
 *   [requirement, ...]                  all
 *   { all: [...] } / { any: [...] } / { not: requirement }
 *   { condition: "prone", value: true }  D35E condition flag
 *   { skill: "tmb", min: 5 }             skill rank
 *   { effect: "key" }                    active automation effect
 *   { itemKey: "key" }                   any owned item carrying automation key
 *   { predicate: (actor) => boolean }
 */
export function satisfiesRequirement(actor, requirement) {
  if (requirement == null || requirement === true) return true;
  if (requirement === false) return false;
  if (Array.isArray(requirement)) return requirement.every(entry => satisfiesRequirement(actor, entry));

  if (Array.isArray(requirement.all)) {
    if (!requirement.all.every(entry => satisfiesRequirement(actor, entry))) return false;
  }
  if (Array.isArray(requirement.any) && requirement.any.length
    && !requirement.any.some(entry => satisfiesRequirement(actor, entry))) return false;
  if ("not" in requirement && satisfiesRequirement(actor, requirement.not)) return false;

  if ("condition" in requirement) {
    const actual = Boolean(actor?.system?.attributes?.conditions?.[requirement.condition]);
    if (actual !== Boolean(requirement.value ?? true)) return false;
  }
  if ("skill" in requirement) {
    const rank = Number(actor?.system?.skills?.[requirement.skill]?.rank ?? 0);
    if (!Number.isFinite(rank) || rank < Number(requirement.min ?? 0)) return false;
  }
  if ("effect" in requirement && !hasActiveEffect(actor, requirement.effect)) return false;
  if ("itemKey" in requirement && !actor?.items?.some(item => effectKey(item) === requirement.itemKey)) return false;
  if (typeof requirement.predicate === "function" && !requirement.predicate(actor)) return false;
  return true;
}
