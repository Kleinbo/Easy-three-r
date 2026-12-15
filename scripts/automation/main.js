import { MODULE_ID } from "../constants.js";
import { isD35E, CN_PACKS, packCollection } from "./sources.js";
import { applyCommonAction } from "./common-actions.js";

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
  processTime,
  sources: CN_PACKS,
  packCollection
};

Hooks.once("ready", () => {
  if (!isD35E()) return;
  // Skeleton only: keep bootstrap observable without installing world data.
  console.info(`${MODULE_ID}: 3R automation skeleton ready.`);
});
