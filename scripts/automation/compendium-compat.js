import { MODULE_ID } from "../constants.js";
import { CN_MODULE_ID, CN_PACKS, packCollection } from "./sources.js";

const ENGLISH_COMMON_BUFFS = "D35E.commonbuffs";
const CHINESE_COMMON_BUFFS = packCollection(CN_PACKS.commonBuffs);

/**
 * Names written by the translated item actions that do not exactly match the
 * real entry name. The imported buff is renamed back to the requested name so
 * the following Set/Activate actions (which match by item name) still find it.
 */
export const COMMON_BUFF_ALIASES = Object.freeze({
  "Fly buff": "Fly",
  "狂野兴奋Surging Euhporia": "Surging Euhporia"
});

/**
 * Upstream D35E data references these buffs but does not ship them in either
 * the English or Chinese commonbuffs pack. They are cloned from an existing
 * buff so every prepared system field is present.
 */
export const SYNTHETIC_COMMON_BUFFS = Object.freeze({
  "Foresight - Self": Object.freeze({
    baseName: "Foresight - Another",
    clearEffects: false,
    description: "<p><strong>预警术（自身）</strong>：施法者获得+2洞察加值到AC与反射豁免，且不会措手不及或被突袭；该加值在失去敏捷加值时同时失去。此效果为可选项，由DM核对。</p>"
  }),
  "Forcecage": Object.freeze({
    baseName: "Foresight - Another",
    clearEffects: true,
    description: "<p><strong>力场监牢</strong>：持续效果追踪。监牢形态、困住生物与逃脱方式由DM处理。</p>"
  })
});

function findPack(collection) {
  const packs = game.packs;
  if (!packs) return null;
  const direct = packs.get?.(collection);
  if (direct) return direct;
  return packs.find?.(pack => pack?.metadata?.id === collection) ?? null;
}

function findChineseCommonBuffPack() {
  const direct = findPack(CHINESE_COMMON_BUFFS)
    ?? findPack(`${CN_MODULE_ID}.${CN_PACKS.commonBuffs}`);
  if (direct) return direct;
  return game.packs?.find?.(pack => {
    const metadata = pack?.metadata ?? {};
    const id = String(metadata.id ?? "");
    return metadata.name === CN_PACKS.commonBuffs && (
      metadata.package === CN_MODULE_ID
      || metadata.module === CN_MODULE_ID
      || id === `${CN_MODULE_ID}.${CN_PACKS.commonBuffs}`
    );
  }) ?? null;
}

async function findEntry(pack, name, getOriginalNameIfExists) {
  if (!pack) return null;
  await pack.getIndex();
  return pack.index.find(entry => getOriginalNameIfExists(entry) === name) ?? null;
}

async function loadEntryData(pack, entry) {
  const entryId = entry?.id ?? entry?._id;
  if (!entryId) return null;
  const document = await pack.getDocument(entryId);
  if (!document) return null;
  const data = document.toObject();
  delete data._id;
  return data;
}

function applySyntheticOverrides(data, spec, name) {
  data.name = name;
  if (spec.description) {
    data.system = {
      ...(data.system ?? {}),
      description: {
        ...(data.system?.description ?? {}),
        value: spec.description
      }
    };
  }
  if (spec.clearEffects) {
    data.system = {
      ...(data.system ?? {}),
      changes: [],
      combatChanges: [],
      contextNotes: []
    };
  }
  return data;
}

/**
 * Resolve a missing commonbuff entry without touching any third-party pack.
 * Returns `{ handled: false }` when the normal D35E lookup should run (entry
 * exists, or the name is genuinely unknown and should surface the usual error).
 *
 * @returns {Promise<{handled: boolean, data?: object}>}
 */
export async function findCommonBuffFallback({
  actor,
  collection,
  name,
  unique = false,
  getOriginalNameIfExists,
  getPack = findPack,
  getChinesePack = findChineseCommonBuffPack
}) {
  if (![ENGLISH_COMMON_BUFFS, CHINESE_COMMON_BUFFS].includes(collection)) {
    return { handled: false };
  }

  const requestedPack = getPack(collection);
  if (await findEntry(requestedPack, name, getOriginalNameIfExists)) {
    return { handled: false };
  }

  const chinesePack = getChinesePack();
  const englishPack = getPack(ENGLISH_COMMON_BUFFS);
  const packs = [chinesePack, englishPack].filter(Boolean);

  let sourcePack = null;
  let sourceEntry = null;
  let shouldRename = false;

  for (const pack of packs) {
    const entry = await findEntry(pack, name, getOriginalNameIfExists);
    if (entry) {
      sourcePack = pack;
      sourceEntry = entry;
      break;
    }
  }

  if (!sourceEntry) {
    const alias = COMMON_BUFF_ALIASES[name];
    if (alias) {
      for (const pack of packs) {
        const entry = await findEntry(pack, alias, getOriginalNameIfExists);
        if (entry) {
          sourcePack = pack;
          sourceEntry = entry;
          shouldRename = true;
          break;
        }
      }
    }
  }

  let data = null;
  if (sourceEntry) {
    data = await loadEntryData(sourcePack, sourceEntry);
    if (data && shouldRename) data.name = name;
  } else {
    const spec = SYNTHETIC_COMMON_BUFFS[name];
    if (spec) {
      for (const pack of packs) {
        const baseEntry = await findEntry(pack, spec.baseName, getOriginalNameIfExists);
        if (!baseEntry) continue;
        data = await loadEntryData(pack, baseEntry);
        if (data) {
          data = applySyntheticOverrides(data, spec, name);
          break;
        }
      }
    }
  }

  if (!data) return { handled: false };

  if (unique) {
    const existing = actor?.items?.filter?.(
      item => item.type === data.type && getOriginalNameIfExists(item) === name
    ) ?? [];
    if (existing.length > 0) {
      return { handled: true, data: undefined };
    }
  }
  return { handled: true, data };
}

let installed = false;

/**
 * D35E actions look up common buffs in the English system pack, while the
 * Chinese compendium ships translated buff entries in its own pack. Patch the
 * single actor import method so missing English entries resolve to the
 * Chinese pack (or a small compatibility alias/synthetic fallback) at runtime.
 */
export async function installCommonBuffCompatibility() {
  if (installed) return;
  const [{ ActorPF }, { getOriginalNameIfExists }] = await Promise.all([
    import("../../../../systems/D35E/module/actor/entity.js"),
    import("../../../../systems/D35E/module/lib.js")
  ]);
  const originalImport = ActorPF?.prototype?.importItemFromCollectionByName;
  if (typeof originalImport !== "function") {
    console.warn(`${MODULE_ID}: D35E importItemFromCollectionByName not found; common buff compatibility skipped.`);
    return;
  }

  ActorPF.prototype.importItemFromCollectionByName = async function(collection, name, unique = false) {
    try {
      const fallback = await findCommonBuffFallback({
        actor: this,
        collection,
        name,
        unique,
        getOriginalNameIfExists
      });
      if (fallback.handled) return fallback.data;
    } catch (error) {
      console.error(`${MODULE_ID}: common buff compatibility failed for "${name}"`, error);
    }
    return originalImport.call(this, collection, name, unique);
  };
  installed = true;
}
