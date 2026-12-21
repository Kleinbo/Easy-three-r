import { MODULE_ID, HudStore } from "./state.js";
import { TABS, ACTION_ORDER, owned, actorChoices, actorResources, itemCards, spellResources, targetCards, checkCards, defenseCards, reminderView, finite } from "./model.js";
import { useNative, postHudAction, reportError } from "./actions.js";
import { COMMON_ACTIONS } from "./common-actions.js";
import { movementState, startStep, resetMovement } from "./movement.js";
import { THEMES, LAYOUTS, appearanceContext, applyAppearance } from "./appearance.js";
import { HudFrame } from "./frame.js";
import { applyCommonAction } from "./automation/common-actions.js";
import { setCondition } from "./automation/conditions.js";
import { listPresets, applyPreset } from "./automation/presets.js";
import { promptConcentration, rollConcentration } from "./automation/checks.js";
import { startGrapple } from "./automation/grapple.js";
import {
  startTrip, startDisarm, startSunder, startBullRush, startOverrun
} from "./automation/maneuvers.js";
import { isAreaAction } from "./automation/area-targeting.js";

const App = foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2);

function rutzModule() {
  const module = game.modules?.get?.("rutz-diorama");
  return module?.active ? module : null;
}

function rutzApi() {
  return rutzModule()?.api ?? null;
}

function rutzHost() {
  return document.getElementById("rutz-diorama");
}

export class ThreeRCombatHud extends App {
  static DEFAULT_OPTIONS = {
    id: "three-r-combat-hud", classes: ["trh-root"], tag: "div",
    window: { frame: false, positioned: false, resizable: false, minimizable: false },
    position: { width: "auto", height: "auto" }
  };
  static PARTS = { content: { template: `modules/${MODULE_ID}/templates/hud.hbs` } };

  constructor(options = {}) {
    super(options);
    this.store = new HudStore();
    this.frame = new HudFrame(this.store, () => this.refresh());
    this.drawer = null;
    this.tab = "weapons";
    this.utilityTab = "actions";
    this.query = "";
    this.book = "";
    this.level = "";
    this.actionFilter = "";
    this.status = "";
    this.busy = false;
    this.enabled = Boolean(game.settings.get(MODULE_ID, "enabled"));
    this.scroll = 0;
    this.draggedId = null;
    this.refreshTimer = null;
    this.actionDrag = null;
    this.pressTarget = null;
    this.dragPreview = null;
    this.globalDragBound = false;
  }

  selection() {
    const choices = actorChoices();
    return { choice: choices[0] ?? null };
  }

  refresh() {
    if (!this.enabled) return;
    clearTimeout(this.refreshTimer);
    const choice = this.selection().choice;
    if (this.element && choice?.key !== this.currentChoice?.key) this.element.style.visibility = "hidden";
    if (!choice) {
      this.currentChoice = null;
      this.close().catch(reportError);
      return;
    }
    if (this.frame.active) {
      if (choice.key === this.currentChoice?.key) return;
      this.frame.cancel();
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      if (!this.enabled) return;
      if (this.frame.active) return;
      if (!this.selection().choice) { this.currentChoice = null; this.close().catch(reportError); }
      else this.render({ force: true }).catch(reportError);
    }, 90);
  }

  async toggle() {
    this.enabled = !this.enabled;
    await game.settings.set(MODULE_ID, "enabled", this.enabled);
    if (this.enabled) this.refresh();
    else await this.close();
  }

  async close(options = {}) {
    this.frame.cancel();
    clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    this.listenerAbort?.abort();
    this.clearActionDrag();
    if (this.element) this.element.style.visibility = "hidden";
    // Selection changes should not queue the generic window-closing transition.
    return super.close({ animate: false, ...options });
  }

  async _prepareContext() {
    const focused = document.activeElement;
    this.focusSnapshot = focused?.name === "trh-search" && this.element?.contains(focused)
      ? { start: focused.selectionStart, end: focused.selectionEnd } : null;
    const { choice } = this.selection();
    const actor = choice?.actor;
    this.currentChoice = choice;
    const scale = finite(game.settings.get(MODULE_ID, "scale"), 100) / 100;
    const appearance = appearanceContext();
    const utility = !["weapons", "spells", "abilities", "skills", "items"].includes(this.tab);
    const context = {
      ...appearance, isCommand: appearance.layout === "command", showAppearance: this.drawer === "appearance",
      isUtility: utility,
      mainTabs: [
        {id:"weapons",name:"攻击",icon:"fa-khanda",active:this.tab==="weapons",hero:true},
        {id:"spells",name:"法术",icon:"fa-wand-magic-sparkles",active:this.tab==="spells"},
        {id:"abilities",name:"能力",icon:"fa-bolt",active:this.tab==="abilities"},
        {id:"skills",name:"技能",icon:"fa-person-running",active:this.tab==="skills"},
        {id:"items",name:"物品",icon:"fa-suitcase",active:this.tab==="items"},
        {id:"utility",name:"实用",icon:"fa-dice-d20",active:utility}
      ],
      utilityTabs: TABS.filter(([id])=>!["weapons","spells","abilities","skills","items"].includes(id)).map(([id,name])=>({id,name,active:id===this.tab})),
      opacityPercent: Math.max(10, Math.min(100, finite(game.settings.get(MODULE_ID, "backgroundOpacity"), 45))),
      hasActor: Boolean(actor), selectionKey: choice?.key, collapsed: this.store.data.collapsed, scale, status: this.status,
      opacity: Math.max(0.1, Math.min(1, finite(game.settings.get(MODULE_ID, "backgroundOpacity"), 45) / 100)),
      showSearch: this.drawer === "search", showResources: this.drawer === "resources", showActions: this.drawer === "actions",
      busy: this.busy, tab: this.tab, query: this.query,
      filtered: Boolean(this.query || this.actionFilter || (this.tab === "spells" && (this.book || this.level !== ""))),
      isSpells: this.tab === "spells", isChecks: this.tab === "checks", isEffects: this.tab === "effects",
      isActions: this.tab === "actions",
      isSkills: this.tab === "skills", isCheckPage: ["checks", "skills"].includes(this.tab),
      tabs: TABS.map(([id, name]) => ({ id, name, active: id === this.tab }))
    };
    if (!actor) return context;
    const attributes = actor.system.attributes ?? {};
    const hp = attributes.hp ?? {};
    const max = finite(hp.max);
    const value = finite(hp.value);
    const resources = spellResources(actor);
    const targets = targetCards();
    const reminderContext = this.store.context(actor, choice.token);
    const reminder = reminderView(actor, choice.token, this.store, reminderContext);
    const cards = itemCards(actor, this.store, this.tab, { query: this.query, book: this.book, level: this.level,action:this.actionFilter });
    const commonCards=COMMON_ACTIONS.filter(entry=>!this.actionFilter||entry.kind===this.actionFilter)
      .filter(entry=>!this.query||entry.name.toLocaleLowerCase().includes(this.query.toLocaleLowerCase()))
      .sort((a,b)=>(ACTION_ORDER.indexOf(a.kind)<0?99:ACTION_ORDER.indexOf(a.kind))-(ACTION_ORDER.indexOf(b.kind)<0?99:ACTION_ORDER.indexOf(b.kind)))
      .map(entry=>({...entry,isCommon:true,favorite:this.store.layout(actor).favorites.includes(`common:${entry.id}`),cost:{standard:"标准",move:"移动",full:"全回合",free:"自由",aao:"借机"}[entry.kind]??"无动作"}));
    const sections=[];
    const presetCards = ["effects", "all"].includes(this.tab)
      ? listPresets()
        .filter(preset => !this.query || preset.name.toLocaleLowerCase().includes(this.query.toLocaleLowerCase()))
        .map(preset => ({
          id: preset.id,
          name: preset.name,
          img: preset.img,
          description: preset.description || "",
          duration: preset.seconds == null ? "永久" : `${Math.max(1, Math.round(preset.seconds / 6))}轮`,
          isPreset: true,
          favorite: false
        }))
      : [];
    if (presetCards.length) sections.push({ name: "临时私设", showTitle: true, cards: presetCards });
    if(this.tab==="all")for(const [id,name] of TABS) {
      const entries=id==="actions"?commonCards:cards.filter(card=>card.group===id).map(({item,...entry})=>entry);
      if(entries.length)sections.push({name,showTitle:true,cards:entries});
    }else {
      const entries=this.tab==="actions"?commonCards:this.tab==="favorites"
        ? [...cards.map(({item,...entry})=>entry),...commonCards.filter(entry=>entry.favorite)]
        : cards.map(({item,...entry})=>entry);
      if(entries.length)sections.push({showTitle:false,cards:entries});
    }
    const checks = ["checks", "skills"].includes(this.tab) ? checkCards(actor) : null;
    const quickItems = itemCards(actor, this.store, "favorites", {}).map(({item,...entry})=>entry);
    const quickCommon = COMMON_ACTIONS.filter(entry=>this.store.layout(actor).favorites.includes(`common:${entry.id}`))
      .map(entry=>({...entry,isCommon:true}));
    if (checks && this.query) checks.skills = checks.skills.filter(skill => skill.name.toLocaleLowerCase().includes(this.query.toLocaleLowerCase()));
    return {
      ...context, actorName: choice.token?.name ?? actor.name, actorImage: actor.img || "icons/svg/mystery-man.svg",
      quickFavorites: [...quickItems,...quickCommon].slice(0,6), hasQuickFavorites: quickItems.length + quickCommon.length > 0,
      hp: `${value} / ${max}`, hpPercent: max > 0 ? Math.max(0, Math.min(100, 100 * value / max)) : 0,
      tempHp: finite(hp.temp), ac: attributes.ac?.normal?.total ?? "—", touchAc: attributes.ac?.touch?.total ?? "—",
      flatAc: attributes.ac?.flatFooted?.total ?? "—", speed: attributes.speed?.land?.total ?? attributes.speed?.land?.base ?? "—",
      initiative: attributes.init?.total ?? "—", resources,identityResources:actorResources(actor),sections,hasSections:sections.length>0,
      defenses: defenseCards(actor), saves: checkCards(actor).saves, movement: Object.fromEntries(Object.entries(movementState(choice.token)).map(([key,value])=>[key,typeof value === "number" ? Math.round(value * 100) / 100 : value])),
      stripActions: ACTION_ORDER.map(id=>({...reminder.actions.find(action=>action.id===id),active:this.actionFilter===id})),
      actionFilterName:reminder.actions.find(action=>action.id===this.actionFilter)?.name??"",
      filterBook: this.tab === "spells" ? resources.find(book => book.id === this.book)?.name ?? "" : "",
      filterLevel: this.tab === "spells" && this.level !== "" ? `${this.level}环` : "",
      targets, hasTargets: targets.length > 0,
      cards: cards.map(({ item, ...entry }) => entry), hasCards: Boolean(cards.length), checks,
      reminder, inCombat: Boolean(reminderContext.combatId), round: reminderContext.round,
      canEndTurn: Boolean(choice.token && game.combat?.started && game.user.isGM && game.combat.current?.tokenId === choice.token.id),
      books: [{ id: "", name: "全部职业／法术书", selected: !this.book }, ...resources.map(book => ({ id: book.id, name: book.name, selected: this.book === book.id }))],
      levels: [{ id: "", name: "全部环级", selected: this.level === "" }, ...Array.from({ length: 10 }, (_, level) => ({ id: String(level), name: `${level}环`, selected: this.level === String(level) }))]
    };
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const root = this.element;
    // A selection can change while an asynchronous template render is finishing.
    if (!this.selection().choice || this.selection().choice.key !== context.selectionKey) {
      root.style.visibility = "hidden";
      this.refresh();
      return;
    }
    root.style.visibility = "visible";
    this.frame.cancel();
    this.listenerAbort?.abort();
    this.listenerAbort = new AbortController();
    const listenerOptions = { signal: this.listenerAbort.signal };
    this.bindActionDrag();
    root.style.setProperty("--trh-scale", String(context.scale));
    root.style.setProperty("--trh-opacity", String(context.opacity));
    applyAppearance(root, context);
    root.style.setProperty("--trh-panel-alpha", String(context.layout === "command" && context.solidPanels ? .94 : context.opacity));
    const sidebar = document.getElementById("sidebar");
    const bounds = sidebar?.getBoundingClientRect();
    const clearance = bounds && bounds.right >= window.innerWidth - 5 && bounds.width > 60 ? bounds.width : 0;
    root.style.setProperty("--trh-sidebar-width", `${clearance}px`);
    this.frame.bind(root, listenerOptions);
    const grid = root.querySelector(".trh-grid");
    if (grid) grid.scrollTop = this.scroll;
    grid?.addEventListener("scroll", () => { this.scroll = grid.scrollTop; }, { ...listenerOptions, passive: true });
    root.addEventListener("click", event => {
      const button = event.target.closest("[data-trh-action]");
      if (button) this.handle(button.dataset.trhAction, button.dataset, event).catch(reportError);
    }, listenerOptions);
    root.addEventListener("pointerdown", event => { this.pressTarget = event.target; }, listenerOptions);
    for (const button of root.querySelectorAll('[data-trh-action="use"], [data-trh-action="common"]')) {
      button.draggable = true;
    }
    root.addEventListener("contextmenu", event => {
      const card = event.target.closest("[data-item-id]");
      if (!card) return;
      event.preventDefault();
      this.openDetails(card.dataset.itemId);
    }, listenerOptions);
    root.querySelector("[name='trh-search']")?.addEventListener("input", event => {
      const input = event.currentTarget;
      this.query = input.value;
      this.scroll = 0;
      this.refresh();
    }, listenerOptions);
    for (const filter of ["book", "level"]) root.querySelector(`[name='trh-${filter}']`)?.addEventListener("change", event => {
      this[filter] = event.currentTarget.value;
      this.scroll = 0;
      this.refresh();
    }, listenerOptions);
    for (const [key, choices] of [["theme", THEMES], ["layout", LAYOUTS]]) {
      root.querySelector(`[name='trh-${key}']`)?.addEventListener("change", event => {
        const value = event.currentTarget.value;
        if (Object.hasOwn(choices, value)) game.settings.set(MODULE_ID, key, value).catch(reportError);
      }, listenerOptions);
    }
    root.querySelector("[name='trh-opacity']")?.addEventListener("change", event => {
      const value = Number(event.currentTarget.value);
      if (Number.isFinite(value)) game.settings.set(MODULE_ID, "backgroundOpacity", Math.max(10, Math.min(100, value))).catch(reportError);
    }, listenerOptions);
    root.querySelector("[name='trh-solid-panels']")?.addEventListener("change", event => {
      game.settings.set(MODULE_ID, "stylishSolidPanels", event.currentTarget.checked).catch(reportError);
    }, listenerOptions);
    root.addEventListener("dragstart", event => {
      if (this.selection().choice?.key !== this.currentChoice?.key) { event.preventDefault(); return; }
      const actor = this.currentChoice?.actor;
      if (!actor || !owned(actor)) return;
      const origin = this.pressTarget?.closest?.("[data-trh-action]") ? this.pressTarget : event.target;
      const commonButton = origin.closest?.('[data-trh-action="common"]');
      if (commonButton) {
        const common = commonButton.dataset.common;
        if (!common) return;
        this.draggedId = null;
        this.beginActionDrag({ action: "common", common }, event, commonButton);
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = "copy";
          event.dataTransfer.setData("text/plain", `easy-three-r:common:${common}`);
        }
        return;
      }
      const useButton = origin.closest?.('[data-trh-action="use"]');
      const cell = origin.closest?.(".trh-card[data-item-id]")
        ?? event.target.closest?.(".trh-card[data-item-id]");
      const item = actor.items.get(useButton?.dataset.itemId ?? cell?.dataset.itemId);
      if (!item) return;
      this.draggedId = cell ? item.id : null;
      if (useButton) {
        this.beginActionDrag({
          action: "use", itemId: item.id, common: useButton.dataset.common ?? ""
        }, event, useButton);
      }
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "copyMove";
        event.dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid: item.uuid, trhActor: actor.uuid }));
      }
    }, listenerOptions);
    root.addEventListener("dragend", () => {
      this.draggedId = null;
      this.pressTarget = null;
      this.clearActionDrag();
    }, listenerOptions);
    root.querySelector(".trh-grid")?.addEventListener("dragover", event => { event.preventDefault(); }, listenerOptions);
    root.querySelector(".trh-grid")?.addEventListener("drop", event => { this.drop(event).catch(reportError); }, listenerOptions);
    if (this.focusSnapshot) {
      const input = root.querySelector("[name='trh-search']");
      input?.focus();
      input?.setSelectionRange(this.focusSnapshot.start, this.focusSnapshot.end);
    }
  }

  async drop(event) {
    event.preventDefault();
    if (this.selection().choice?.key !== this.currentChoice?.key) return;
    const actor = this.currentChoice?.actor;
    if (!owned(actor)) return;
    let data;
    try { data = JSON.parse(event.dataTransfer.getData("text/plain")); } catch { return; }
    if (data.type !== "Item" || typeof data.uuid !== "string") return;
    // dragend can clear draggedId while the document is resolving.
    const draggedId = this.draggedId;
    const target = event.target.closest("[data-item-id]")?.dataset.itemId;
    const item = await fromUuid(data.uuid);
    if (this.selection().choice?.key !== this.currentChoice?.key || this.currentChoice?.actor.uuid !== actor.uuid) return;
    if (!item || item.actor?.uuid !== actor.uuid) {
      ui.notifications.warn("请拖入当前角色自己的条目；HUD不会复制其他角色或合集的物品。");
      return;
    }
    if (draggedId === item.id && target) {
      this.store.reorder(actor, item.id, target, itemCards(actor, this.store, this.tab, { query: this.query, book: this.book, level: this.level,action:this.actionFilter }).map(card => card.id));
    } else {
      const layout = this.store.layout(actor);
      if (!layout.favorites.includes(item.id)) this.store.favorite(actor, item.id);
      this.tab = "favorites";
    }
    this.draggedId = null;
    this.refresh();
  }

  bindActionDrag() {
    if (this.globalDragBound) return;
    this.globalDragBound = true;
    document.addEventListener("dragover", event => this.onActionDragOver(event), true);
    document.addEventListener("drop", event => this.onActionDrop(event), true);
    document.addEventListener("dragend", () => this.clearActionDrag(), true);
  }

  canvasView() {
    return canvas?.app?.view ?? document.querySelector("canvas#board");
  }

  isPointOverCanvas(clientX, clientY) {
    const rutz = rutzApi();
    if (rutz?.isOpen) {
      const host = rutzHost();
      if (!host) return false;
      const rect = host.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
      const top = document.elementFromPoint(clientX, clientY);
      if (!top) return false;
      // Rutz's own panels sit inside the view host. Do not treat their
      // controls as map space.
      if (top.closest?.(".rdio-panel, .rdio-help, .rdio-tiledrop, .rdio-settings-window")) return false;
      return top === host || host.contains(top);
    }
    const view = this.canvasView();
    if (!view) return false;
    const rect = view.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
    const top = document.elementFromPoint(clientX, clientY);
    return top === view || view.contains(top) || Boolean(top?.closest?.("#board"));
  }

  canvasPointToWorld(clientX, clientY) {
    const rutz = rutzApi();
    if (rutz?.isOpen) {
      const spot = rutz.groundSpot?.({ clientX, clientY });
      return spot?.exact ?? null;
    }
    const view = this.canvasView();
    const transform = canvas?.stage?.worldTransform;
    if (!view || !transform?.applyInverse) return null;
    const rect = view.getBoundingClientRect();
    return transform.applyInverse({ x: clientX - rect.left, y: clientY - rect.top });
  }

  tokenAtClientPoint(clientX, clientY) {
    const rutz = rutzApi();
    if (rutz?.isOpen) {
      const hit = rutz.view?.pickAt?.(clientX, clientY);
      if (hit?.type !== "token") return null;
      return canvas?.tokens?.get?.(hit.id)
        ?? canvas?.tokens?.placeables?.find?.(token => token.id === hit.id)
        ?? null;
    }
    const world = this.canvasPointToWorld(clientX, clientY);
    if (!world) return null;
    const grid = Number(canvas?.grid?.size) || 100;
    const candidates = [];
    for (const token of canvas?.tokens?.placeables ?? []) {
      const doc = token?.document;
      if (!token?.actor || !doc || doc.hidden || (!game.user.isGM && !token.isVisible)) continue;
      const x = Number(doc.x) || 0;
      const y = Number(doc.y) || 0;
      const width = (Number(doc.width) || 1) * grid;
      const height = (Number(doc.height) || 1) * grid;
      if (world.x < x || world.x > x + width || world.y < y || world.y > y + height) continue;
      const cx = x + width / 2;
      const cy = y + height / 2;
      candidates.push({ token, distance: (world.x - cx) ** 2 + (world.y - cy) ** 2 });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    return candidates[0]?.token ?? null;
  }

  tokenScreenCenter(token) {
    const rutz = rutzApi();
    if (rutz?.isOpen && token?.id) {
      const point = rutz.tokenTipPoint?.(token.id);
      if (point) return point;
    }
    const view = this.canvasView();
    const transform = canvas?.stage?.worldTransform;
    if (!view || !transform?.apply || !token?.center) return null;
    const point = transform.apply(token.center);
    const rect = view.getBoundingClientRect();
    return { x: rect.left + point.x, y: rect.top + point.y };
  }

  beginActionDrag(payload, event, source) {
    this.clearActionDrag();
    const rect = source?.getBoundingClientRect?.();
    const start = rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : { x: Number(event?.clientX) || 0, y: Number(event?.clientY) || 0 };
    this.actionDrag = { payload, start };
    this.hideDragPreview();
  }

  clearActionDrag() {
    this.actionDrag = null;
    if (this.dragPreview) {
      this.dragPreview.svg.remove();
      this.dragPreview.label.remove();
      this.dragPreview = null;
    }
  }

  ensureDragPreview() {
    if (this.dragPreview) return this.dragPreview;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("data-e3r-drag-preview", "");
    Object.assign(svg.style, {
      position: "fixed", inset: "0", width: "100vw", height: "100vh",
      pointerEvents: "none", zIndex: "100000", display: "none"
    });
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("stroke", "#f6c85f");
    line.setAttribute("stroke-width", "3");
    line.setAttribute("stroke-dasharray", "10 7");
    line.setAttribute("stroke-linecap", "round");
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("r", "7");
    dot.setAttribute("fill", "#f6c85f");
    const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    ring.setAttribute("r", "15");
    ring.setAttribute("fill", "rgba(246,200,95,0.16)");
    ring.setAttribute("stroke", "#f6c85f");
    ring.setAttribute("stroke-width", "2");
    svg.append(line, ring, dot);
    document.body.appendChild(svg);
    const label = document.createElement("div");
    Object.assign(label.style, {
      position: "fixed", zIndex: "100001", pointerEvents: "none", display: "none",
      padding: "4px 8px", borderRadius: "6px", background: "rgba(20,20,24,0.92)",
      color: "#fff", border: "1px solid #f6c85f", fontSize: "13px", whiteSpace: "nowrap"
    });
    document.body.appendChild(label);
    this.dragPreview = { svg, line, ring, dot, label };
    return this.dragPreview;
  }

  hideDragPreview() {
    if (!this.dragPreview) return;
    this.dragPreview.svg.style.display = "none";
    this.dragPreview.label.style.display = "none";
  }

  updateDragPreview(clientX, clientY, token) {
    const areaSpell = this.draggedAreaSpell();
    if (!this.actionDrag) return;
    const preview = this.ensureDragPreview();
    const end = token ? this.tokenScreenCenter(token) : null;
    const target = end ?? { x: clientX, y: clientY };
    const start = this.actionDrag.start;
    preview.line.setAttribute("x1", String(start.x));
    preview.line.setAttribute("y1", String(start.y));
    preview.line.setAttribute("x2", String(target.x));
    preview.line.setAttribute("y2", String(target.y));
    preview.dot.setAttribute("cx", String(target.x));
    preview.dot.setAttribute("cy", String(target.y));
    preview.ring.setAttribute("cx", String(target.x));
    preview.ring.setAttribute("cy", String(target.y));
    preview.svg.style.display = "block";
    preview.label.style.display = "block";
    preview.label.textContent = areaSpell
      ? (token ? `松开施法：范围法术覆盖 ${token.name ?? token.actor?.name ?? "目标"}` : "松开施法：范围法术落点")
      : (token
        ? `松开确认：${token.name ?? token.actor?.name ?? "目标"}`
        : "拖到 Token 上");
    preview.label.style.left = `${clientX + 16}px`;
    preview.label.style.top = `${clientY + 16}px`;
  }

  onActionDragOver(event) {
    if (!this.actionDrag) return;
    if (this.element?.contains(event.target)) {
      this.hideDragPreview();
      return;
    }
    if (!this.isPointOverCanvas(event.clientX, event.clientY)) {
      this.hideDragPreview();
      return;
    }
    const areaSpell = this.draggedAreaSpell();
    if (!areaSpell && !this.tokenAtClientPoint(event.clientX, event.clientY)) {
      this.hideDragPreview();
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    this.updateDragPreview(
      event.clientX, event.clientY,
      this.tokenAtClientPoint(event.clientX, event.clientY)
    );
  }

  onActionDrop(event) {
    if (!this.actionDrag) return;
    const payload = this.actionDrag.payload;
    if (this.element?.contains(event.target)
      || !this.isPointOverCanvas(event.clientX, event.clientY)) {
      this.clearActionDrag();
      return;
    }
    const token = this.tokenAtClientPoint(event.clientX, event.clientY);
    if (!token && !this.draggedAreaSpell(payload)) {
      this.clearActionDrag();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    this.clearActionDrag();
    this.dropActionOnToken(payload, token, event).catch(reportError);
  }

  draggedAreaSpell(payload = this.actionDrag?.payload) {
    if (payload?.action !== "use" || !payload.itemId) return null;
    const actor = this.currentChoice?.actor;
    if (!actor || !owned(actor)) return null;
    return isAreaAction(actor.items.get(payload.itemId)) ? actor.items.get(payload.itemId) : null;
  }

  async dropActionOnToken(payload, token, event) {
    const choice = this.selection().choice;
    if (!choice || choice.key !== this.currentChoice?.key || !owned(choice.actor)) {
      ui.notifications.warn("当前角色选择已变化，未执行拖放动作。");
      return;
    }
    if (this.busy) {
      ui.notifications.info("当前操作尚未结束，请先完成或关闭原生窗口。");
      return;
    }
    const item = payload.action === "use" ? choice.actor.items.get(payload.itemId) : null;
    if (payload.action === "use" && !item) {
      ui.notifications.warn("当前角色已没有该条目。");
      return;
    }
    if (isAreaAction(item)) {
      const point = token?.center ?? this.canvasPointToWorld(event.clientX, event.clientY);
      if (!point) {
        ui.notifications.warn("无法确定范围动作的放置位置。");
        return;
      }
      this.status = token
        ? `正在以 ${token.name ?? token.actor?.name ?? "目标"} 为落点放置范围动作…`
        : "正在放置范围动作模板…";
      await this.handle(payload.action, { ...payload, areaPoint: { x: point.x, y: point.y } }, event);
      return;
    }
    if (!token?.actor) {
      ui.notifications.warn("该 Token 没有关联角色。");
      return;
    }
    await token.setTarget(true, {
      user: game.user, releaseOthers: true, groupSelection: false
    });
    this.status = `已选择目标：${token.name ?? token.actor.name}`;
    await this.handle(payload.action, payload, event);
  }

  openDetails(id) {
    if (this.selection().choice?.key !== this.currentChoice?.key) return;
    const item = this.currentChoice?.actor.items.get(id);
    if (item && owned(item.actor)) item.sheet.render(true);
  }

  async handle(action, data, event) {
    if (action === "toggle") return this.toggle();
    const choice = this.selection().choice;
    if (!choice || choice.key !== this.currentChoice?.key || !owned(choice.actor)) { this.refresh(); return; }
    if (action === "collapse") { this.store.data.collapsed = !this.store.data.collapsed; this.store.save(); this.refresh(); return; }
    if (action === "drawer") {
      if (data.drawer === "search" && appearanceContext().layout === "command") {
        this.element?.querySelector(".trh-inline-search input")?.focus(); return;
      }
      this.drawer = this.drawer === data.drawer ? null : data.drawer;
      this.refresh(); return;
    }
    if (action === "reset-frame") { this.frame.reset(); this.refresh(); return; }
    if (action === "clear-filters") { this.query = ""; this.book = ""; this.level = ""; this.actionFilter=""; this.scroll = 0; this.refresh(); return; }
    if (action === "filter-action") {
      if(!ACTION_ORDER.includes(data.kind))return;
      this.actionFilter=this.actionFilter===data.kind?"":data.kind;
      if(["checks","skills","effects"].includes(this.tab))this.actionFilter="";
      this.scroll=0;this.refresh();return;
    }
    if (action === "tab") {
      const next = data.tab === "utility" ? this.utilityTab : data.tab;
      if (!TABS.some(([id])=>id===next)) return;
      this.tab = next;
      if (!["weapons","spells","abilities","skills","items"].includes(next)) this.utilityTab=next;
      if(["checks","skills","effects"].includes(this.tab))this.actionFilter="";
      this.scroll = 0; this.query = ""; this.refresh(); return;
    }
    const { actor, token } = choice;
    const context = this.store.context(actor, token);
    if (action === "sheet") return actor.sheet.render(true);
    if (action === "rest") return actor.promptRest();
    if (action === "reset-movement") { if(!await resetMovement(token)){ui.notifications.info("战斗外不记录移动距离，无需更正。");return;} await postHudAction(actor,token,{label:"更正移动记录",detail:"已清空本轮移动记录。",context}); this.refresh(); return; }
    if (action === "step") {
      if(movementState(token).stepping){ui.notifications.info("本回合已经启用五尺快步。");return;}
      await startStep(token);
      this.store.record(context, "free", "五尺快步", true);
      this.store.record(context, "step", "五尺快步", true);
      await postHudAction(actor,token,{label:"五尺快步",kind:"free",context});
      this.status = "本回合已切换快步；普通移动余量为0，五尺安全距离单独计算。";
      this.refresh(); return;
    }
    if (action === "common") {
      const entry = COMMON_ACTIONS.find(entry => entry.id === data.common);
      if (!entry) return;
      if (entry.id === "movement-correction") return this.handle("reset-movement",data,event);
      if (entry.id === "step") return this.handle("step", data, event);
      if (entry.id === "concentration") {
        if (!owned(actor)) { ui.notifications.warn("你没有操纵这个角色的权限。"); return; }
        const spec = await promptConcentration();
        if (!spec || this.selection().choice?.key !== choice.key || !owned(actor)) return;
        try {
          const result = await rollConcentration(actor, { ...spec, event });
          if (result.success === null) this.status = "已取消专注检定。";
          else this.status = `专注检定${result.success ? "成功" : "失败"}：DC ${result.dc}（${result.scenarioName}）`;
        } catch (error) { reportError(error); }
        this.refresh();
        return;
      }
      const maneuver = {
        grapple: startGrapple, trip: startTrip, disarm: startDisarm, sunder: startSunder,
        "bull-rush": startBullRush, overrun: startOverrun
      }[entry.id];
      if (maneuver) {
        if (!owned(actor)) { ui.notifications.warn("你没有操纵这个角色的权限。"); return; }
        const targets = [...game.user.targets].filter(target => target?.actor && target.id !== token?.id);
        if (targets.length !== 1) {
          ui.notifications.warn(`请先选中一个目标，再使用${entry.name}。`);
          return;
        }
        try {
          const result = await maneuver(actor, targets[0], { attackerToken: token, event });
          if (result.pending) {
            this.status = result.summary;
            ui.notifications.warn(result.summary);
          } else {
            this.store.record(context, entry.kind, entry.name, true);
            await postHudAction(actor, token, {
              label: entry.name, kind: entry.kind,
              detail: result.summary,
              context
            });
            this.status = `${result.summary} 动作已记录。`;
          }
        } catch (error) { reportError(error); }
        this.refresh();
        return;
      }
      if (["charge", "defensive", "aao"].includes(entry.id)) {
        const attacks = actor.items.filter(item => item.type === "attack" && item.system.actionType === "mwak");
        if (!attacks.length) { ui.notifications.warn("请先从武器页生成一个近战攻击方式。"); return; }
        const attack = await foundry.applications.api.DialogV2.wait({
          window: { title: entry.name }, content: `<p>${entry.text}</p>`, rejectClose: false,
          buttons: attacks.map(item => ({ action: item.id, label: String(item.displayName || item.name).replace(/[&<>"']/g, char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]), callback: () => item.id }))
        });
        if (attack && this.selection().choice?.key===choice.key) return this.handle("use", { itemId: attack, common: entry.id }, event);
        return;
      }
      const defenseApplied = entry.id === "defense" && await applyCommonAction(actor, entry.id);
      if (!defenseApplied) {
        const confirmed = await foundry.applications.api.DialogV2.confirm({ window: { title: entry.name }, content: `<p>${entry.text}</p><p>确认执行并记录本次动作？场景交互、触发条件与特殊裁定由玩家和DM完成。</p>` });
        if (!confirmed || this.selection().choice?.key!==choice.key || !owned(actor)) return;
        if (entry.id === "prone") await setCondition(actor, "prone", true);
        if (entry.id === "stand") await setCondition(actor, "prone", false);
      }
      if (entry.id === "double-move") {
        this.store.record(context, "standard", entry.name, false);
        this.store.record(context, "move", entry.name, false);
      } else this.store.record(context, entry.kind, entry.name, false);
      if (entry.id === "withdraw" && game.combat?.started) {
        await actor.setFlag(MODULE_ID, "withdraw", {
          combatId: game.combat.id,
          round: game.combat.round,
          turn: game.combat.turn,
          tokenId: token?.id ?? null
        });
      }
      await postHudAction(actor,token,{label:entry.name,kind:entry.kind,detail:entry.text,
        declared:!defenseApplied && !["prone","stand"].includes(entry.id),context});
      this.status = entry.kind ? `${entry.name}已记录；动作次数仅提醒。` : `${entry.name}不扣动作提醒。`;
      this.refresh(); return;
    }
    if (action === "details") return this.openDetails(data.itemId);
    if (action === "favorite") { this.store.favorite(actor, data.itemId); this.refresh(); return; }
    if (action === "favorite-common") { if(!COMMON_ACTIONS.some(entry=>entry.id===data.common))return; this.store.favorite(actor, `common:${data.common}`); this.refresh(); return; }
    if (action === "count") {
      const used=this.store.counts(context)[data.kind];
      if(typeof used!=="number"||(Number(data.delta)<0&&used===0))return;
      this.store.record(context, data.kind, "手动记录", false, Number(data.delta));
      await postHudAction(actor,token,{label:"更正动作提醒",kind:data.kind,detail:Number(data.delta)<0?"返还一次动作提醒；实际资源不变。":"补记使用一次动作。",context});
      this.refresh(); return;
    }
    if (action === "undo") { if(!this.store.ledger(context).length)return; this.store.undo(context); await postHudAction(actor,token,{label:"撤销最后一条动作提醒",context}); this.refresh(); return; }
    if (action === "reset") { if(!this.store.ledger(context).length)return; this.store.clear(context); await postHudAction(actor,token,{label:"清空本轮动作提醒",context}); this.refresh(); return; }
    if (action === "clear-targets") {
      for (const target of Array.from(game.user.targets)) target.setTarget(false, { user: game.user, releaseOthers: false });
      this.refresh(); return;
    }
    if (action === "initiative") return actor.rollInitiative({ createCombatants: true });
    if (action === "end-turn") {
      // No player-to-GM socket or new authority is introduced by the HUD.
      if (game.user.isGM && token && game.combat?.current?.tokenId === token.id) return game.combat.nextTurn();
      return;
    }
    if (action === "check") {
      if (data.kind === "ability") return actor.rollAbilityTest(data.key, { event });
      if (data.kind === "save") return actor.rollSavingThrow(data.key, undefined, undefined, { event });
      if (data.kind === "skill") return actor.rollSkill(data.key, { event });
    }
    if (action === "preset") {
      const preset = listPresets().find(entry => entry.id === data.preset);
      if (!preset) return;
      if (!owned(actor)) throw new Error("你没有操纵这个角色的权限。");
      try {
        await applyPreset(actor, preset.id);
        await postHudAction(actor, token, { label: `施加临时效果：${preset.name}`, context });
        this.status = `已施加临时效果：${preset.name}`;
      } catch (error) {
        console.error(`${MODULE_ID}: 临时私设效果施加失败`, error);
        ui.notifications.warn(`临时效果“${preset.name}”施加失败，请手动核对。`);
        this.status = `临时效果施加失败：${preset.name}`;
      }
      this.refresh();
      return;
    }
    if (action !== "use") return;
    if (this.busy) { ui.notifications.info("当前操作尚未结束，请先完成或关闭原生窗口。"); return; }
    this.busy = true;
    this.status = "正在进行本次操作…";
    this.refresh();
    try {
      const result = await useNative(
        actor, token, data.itemId, event, context, data.common,
        data.areaPoint ? { areaPoint: data.areaPoint } : undefined
      );
      if(result.state==="performed"&&!result.hasChat)await postHudAction(actor,token,{label:result.label,kind:result.kind,context});
      if(result.state==="toggled")await postHudAction(actor,token,{label:`${result.active?"启用":"停用"}：${result.label}`,context});
      if (result.state === "performed" && this.store.context(actor, token).key !== context.key) {
        this.status = "操作期间回合发生了变化，请在对应回合手动补记动作。";
      } else if (result.state === "performed" && result.kind) {
        this.store.record(context, result.kind, result.label, true);
        this.status = "已记录本次动作；提醒不限制后续操作。";
      } else if (result.state === "cancelled") this.status = "已取消，动作记录未增加。";
      else if (result.state === "details") this.status = "已打开条目详情。";
      else if (result.state === "toggled") this.status = "已切换效果状态。";
      else this.status = "未收到明确的动作完成结果；如已使用，请手动补记。";
    } catch (error) { this.status = "本次操作出现错误，动作记录未增加。"; throw error; }
    finally {
      this.busy = false;
      if (this.selection().choice?.key !== choice.key) this.status = "";
      this.refresh();
    }
  }
}
