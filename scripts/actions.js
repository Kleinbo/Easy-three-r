import { MODULE_ID, ACTIONS } from "./state.js";
import { owned, displayName } from "./model.js";
import { applyCommonAction } from "./automation/common-actions.js";
import {
  isAreaAction, prepareAreaSpellCast, armAreaSpellAutoCast, disarmAreaSpellAutoCast
} from "./automation/area-targeting.js";

const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

export async function postHudAction(actor,token,{label,kind=null,detail="",declared=false,context=null}) {
  const cost=ACTIONS.find(action=>action.id===kind)?.name;
  const name=token?.name??actor.name;
  try { return await ChatMessage.create({
    speaker:ChatMessage.getSpeaker({actor,token:token?.document??token}),
    whisper:[],blind:false,
    content:`<section class="trh-chat-action"><header><strong>${escape(name)}</strong><span>${escape(declared?"动作声明":"操作记录")}</span></header><h3>${escape(label)}</h3>${cost?`<p class="trh-chat-cost">${escape(cost)}${kind==="aao"?"攻击":"动作"}</p>`:""}${detail?`<p>${escape(detail)}</p>`:""}</section>`,
    flags:{[MODULE_ID]:{operation:{label,kind,declared,tokenUuid:token?.document?.uuid,
      combatId:context?.combatId??null,round:context?.round??null}}}
  }); }catch(error) {
    console.error(`${MODULE_ID}: 操作聊天记录发送失败`,error);
    ui.notifications.warn(`“${label}”已经处理，但聊天记录发送失败；请告知DM，不要重复执行。`);
    return null;
  }
}

async function attackForWeapon(actor, weapon) {
  let attacks = actor.items.filter(item => item.type === "attack" && item.system.originalWeaponId === weapon.id);
  if (!attacks.length) {
    // Native creation preserves existing attacks. No weapon properties or equipment state are changed.
    await actor.createAttackFromWeapon(weapon, { deleteExistingAttack: false });
    attacks = actor.items.filter(item => item.type === "attack" && item.system.originalWeaponId === weapon.id);
  }
  if (attacks.length === 1) return attacks[0];
  if (!attacks.length) throw new Error("系统未能为这件武器生成攻击，请在角色卡中检查武器数据。");
  const id = await foundry.applications.api.DialogV2.wait({
    window: { title: "选择攻击方式" },
    content: `<p>${escape(weapon.name)}有多个攻击方式，请选择本次使用的方式。</p>`,
    buttons: attacks.map((item, index) => ({ action: `attack-${index}`, label: escape(item.name), callback: () => item.id })),
    rejectClose: false
  });
  return actor.items.get(id) ?? null;
}

/** Read native results, never replace rolls, resource checks, or action accounting. */
export async function useNative(actor, token, itemId, event, reminderContext, common = null, options = {}) {
  if (!owned(actor)) throw new Error("你没有操纵这个角色的权限。");
  let item = actor.items.get(itemId);
  if (!item) throw new Error("这个条目已经移除，请重新选择。");
  if (item.type === "weapon") item = await attackForWeapon(actor, item);
  if (!item) return { state: "cancelled" };
  if (["buff", "aura"].includes(item.type)) {
    const active=!item.system.active;
    await item.update({ "system.active": active });
    return { state: "toggled",label:displayName(item),active };
  }
  if (!item.hasAction && !["spell", "consumable", "full-attack"].includes(item.type)) {
    await item.sheet.render(true);
    return { state: "details" };
  }

  const allowedIds = new Set([item.id]);
  if (item.type === "full-attack") {
    for (const value of Object.values(item.system.attacks ?? {})) if (value?.id) allowedIds.add(value.id);
  }
  let actualCard = false;
  let hasChat = false;
  let multipleAttacks = false;
  let fullSelection = null;
  let charging = false;
  let defensiveFighting = false;
  const dialogListeners = new AbortController();
  const dialogHookId = Hooks.on("renderDialog", (app, html) => {
    const root = html?.nodeType === 1 ? html : html?.[0];
    if (!root?.querySelector("form.attack-form")) return;
    const matches = Array.from(allowedIds).some(id =>
      app.title === `${game.i18n.localize("D35E.Use")}: ${actor.items.get(id)?.name} - ${actor.name}`);
    if (!matches || item.type === "spell") return;
    const preset = common === "charge" ? "charge" : common === "defensive" ? "defensive" : null;
    if (preset) { const box = root.querySelector(`[name='${preset}']`); if (box) box.checked = true; }
    charging = Boolean(root.querySelector("[name='charge']")?.checked);
    defensiveFighting = Boolean(root.querySelector("[name='defensive']")?.checked);
    root.addEventListener("change", event => {
      if (event.target.name === "charge") charging = event.target.checked;
      if (event.target.name === "defensive") defensiveFighting = event.target.checked;
    }, { signal: dialogListeners.signal });
    // Read the actual native choice; multiple projectiles alone do not imply a full-round action.
    fullSelection = app.data?.default === "multi";
    root.addEventListener("click", event => {
      const button = event.target.closest("button[data-button]");
      if (button) {
        charging = Boolean(root.querySelector("[name='charge']")?.checked);
        defensiveFighting = Boolean(root.querySelector("[name='defensive']")?.checked);
      }
      if (button?.dataset.button === "multi") fullSelection = true;
      else if (button?.dataset.button === "normal") fullSelection = false;
    }, { capture: true, signal: dialogListeners.signal });
  });
  // The description-only full-attack card cannot count as executing an attack.
  const hookId = Hooks.on("createChatMessage", message => {
    const data = message.flags?.D35E?.chatTemplateData;
    const template = message.flags?.D35E?.template ?? "";
    if ((message.author?.id ?? message.user?.id ?? message.user) !== game.user.id) return;
    if (data?.actor?.id !== actor.id || !allowedIds.has(data?.item?.id)) return;
    const tokenId = data.tokenId?.split(".").at(-1) ?? message.speaker?.token;
    if (token && tokenId && tokenId !== token.id) return;
    hasChat = true;
    if (!/\/attack-roll\.html$|\/spell-failure-card\.html$/.test(template)) return;
    actualCard = true;
    if (data.attacks?.length > 1) multipleAttacks = true;
  });
  const before = Number(item.charges);
  let result;
  let rolled;
  let autoCastHandle = null;
  let areaHook;
  let castEvent = event;
  try {
    if (options.areaPoint && isAreaAction(item)) {
      const { doc } = await prepareAreaSpellCast(actor, item, options.areaPoint);
      // The native dialog leaves measureId empty when the HUD already placed the template.
      areaHook = Hooks.on("preCreateChatMessage", message => {
        const flags = message.flags?.D35E;
        const data = flags?.chatTemplateData;
        if (!flags?.template?.endsWith("attack-roll.html") ||
            data?.actor?.id !== actor.id || data?.item?.id !== item.id) return;
        if (token && data.tokenId && data.tokenId.split(".").at(-1) !== token.id) return;
        message.updateSource({ [`flags.${MODULE_ID}.areaTemplateId`]: doc.id });
      });
      autoCastHandle = armAreaSpellAutoCast(actor, item);
      // A synthesised left click prevents Shift/right-button fast-forwarding
      // from skipping the dialog and its native target extraction.
      castEvent = { button: 0, shiftKey: false, preventDefault() {} };
    }
    result = await item.use({ ev: castEvent, skipDialog: false });
    if (result?.roll) rolled = await result.roll;
  } finally {
    if (areaHook != null) Hooks.off("preCreateChatMessage", areaHook);
    if (autoCastHandle) disarmAreaSpellAutoCast(autoCastHandle);
    Hooks.off("createChatMessage", hookId);
    Hooks.off("renderDialog", dialogHookId);
    dialogListeners.abort();
  }
  const after = Number(actor.items.get(item.id)?.charges);
  const resourceUsed = Number.isFinite(before) && Number.isFinite(after) && after < before;
  const performed = actualCard || rolled?.rolled === true || result === true || result?.documentName === "ChatMessage" || resourceUsed;
  if (!performed) return { state: result?.wasRolled === false || result?.roll === false ? "cancelled" : "unknown" };

  const effectsApplied = [];
  if (charging || defensiveFighting) {
    try {
      if (charging && await applyCommonAction(actor, "charge")) effectsApplied.push("charge");
      if (defensiveFighting && await applyCommonAction(actor, "defensive")) effectsApplied.push("defensive");
    } catch (error) {
      console.warn(`${MODULE_ID}: 攻击已结算，但自动施加 AC 效果失败`, error);
      ui.notifications.warn("本次攻击已结算，但防御式战斗/冲锋的 AC 效果未自动施加，请手动核对。");
    }
  }

  let kind = item.type === "full-attack" || fullSelection === true ? "full" : item.system.activation?.type;
  if (charging) kind = "full";
  if (common === "aao") kind = "aao";
  if (multipleAttacks && fullSelection === null && item.type !== "spell" && item.type !== "full-attack") kind = null;
  if (kind === "attack") kind = reminderContext.offTurn ? "aao" : "standard";
  if (kind === "round") kind = "full";
  if (!["standard", "move", "swift", "immediate", "full", "free", "aao"].includes(kind)) kind = null;
  return { state: "performed", kind, label: displayName(item), hasChat, effectsApplied };
}

export function reportError(error) {
  console.error(`${MODULE_ID}: HUD操作失败`, error);
  ui.notifications.error(`HUD操作失败：${error.message}`);
}
