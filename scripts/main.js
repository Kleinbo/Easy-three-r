import { MODULE_ID, MODULE_VERSION } from "./constants.js";
import { hudApi } from "./hud-main.js";
import { timelineApi } from "./timeline-main.js";
import { automationApi } from "./automation/main.js";

Hooks.once("init", () => {
  // One public API for the merged module. HUD, timeline and automation all
  // resolve MODULE_ID to easy-three-r and call each other through this API
  // or direct imports.
  game.modules.get(MODULE_ID).api = {
    ...hudApi,
    ...timelineApi,
    ...automationApi
  };
  console.info(`${MODULE_ID}: ${MODULE_VERSION} loaded (HUD + timeline + 3R automation skeleton).`);
});
