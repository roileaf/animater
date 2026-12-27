import { heroicChoiceOf, heroicChoices } from "../systems/hero-points.mjs";
import { tokenFxEditorHTML, applyTokenFxEdit, tokenFxAction } from "./token-fx-editor.mjs";
import { layersOf } from "../engines/tokenshade/layers.mjs";
import { AURA_MOTIFS } from "../engines/tokenshade/aura-field.mjs";
import { uuid } from "../core/uuid.mjs";
import { lookName } from "./token-looks.mjs";
import { openWelcomeTour } from "./welcome-tour.mjs";
import { FLAGGED_PAGE, flaggedPageHTML, handleFlaggedAction } from "./flagged-page.mjs";
import { TOKENSHADE_PAGE, TokenshadeStudio } from "./tokenshade-studio.mjs";
import { recipesToExport, planRecipeImport } from "../core/presets.mjs";
import { encodeShareCode, shareMacro, mergeImported, copyPlainText } from "../core/recipe-share.mjs";
import { strikeFromDrag } from "../engines/finishers/strike-finishers.mjs";
import { OPTIONAL_FX_KINDS, fxAvailability } from '../engines/playback/optional-fx.mjs';
import {
  EVENTS,
  STRIKE_SCOPES,
  isWideScope,
  weaponClassOf,
  wideScopeName,
  KINDS,
  clone,
  validateRecipe,
  resolveAsset,
  catalogIndex,
  MOTIONS,
  MAX_STAGES,
  normalizeFinisher,
} from "../core/model.mjs";
import { finishersPageHTML, finisherSettingsHTML } from "./finisher-ui.mjs";
import { presetFinisher } from "../engines/finishers/finisher-presets.mjs";
import { keepPickedAsset } from "../catalogs/shared/element-choice.mjs";
import { linkFinisher, addFinisherName, removeFinisherName, linkFinisherItem, unlinkFinisherItem } from "../engines/finishers/finisher-model.mjs";
import { runFinisherTour, TOUR_PRACTICE_ID } from "./finisher-tour.mjs";
import { motionPose, motionDirection, poseTransform } from "../engines/motion/motion.mjs";
import { isPathMotion } from "../engines/motion/motion-path.mjs";
import { fragmentsControlsHTML, fragmentsPreviewSVG, resetPiecesOnPattern } from "./fragments-ui.mjs";
import { keyframesOf, keyframeDiamondsHTML, pathCanvasHTML, keyframeInspectorHTML } from "./keyframe-ui.mjs";
import { normalizeKeyframes, insertKeyframe, moveKeyframeTime, deleteKeyframe, flipKeyframes, resetKeyframes, smoothKeyframes, presetKeyframes } from "../engines/motion/keyframe-path.mjs";
import { catalogSoundOptions, previewRecipeSounds } from "../engines/sound/spell-sounds.mjs";
import { starterRecipes } from "../core/presets.mjs";
import { reorderStages, recipeDuration, RecipeClock, linkStartModes, moveRow, snapStart, timelineLayout, packLanes } from "../engines/playback/choreography.mjs";
import { RecipePreview } from "../engines/preview/recipe-preview.mjs";
import { trackOf, STUDIO_TRACKS, studioHTML, studioAfterRender, studioAction, studioFrame, studioInput, studioKey, studioPointer, studioWheel, studioContextMenu } from "./studio.mjs";
import { previewMediaFailed, markPreviewMediaFailure, clearPreviewMediaFailure } from "../engines/media/preview-media-status.mjs";
import { chainPreview, hasChain } from "../engines/preview/chain-preview.mjs";
import { patchDOM } from "./dom-patch.mjs";
import { withRenderMemo, renderMemo } from "../core/render-memo.mjs";
import { MediaLibrary } from './media-library.mjs';
import { mediaForReference, mediaType } from '../engines/media/media-library-model.mjs';
import {
  catalogSpell,
  spellRecipe,
  PF2E_SPELLS,
  normalizeCatalogState,
  useCatalogSpell,
} from "../catalogs/pf2e/spells/spell-catalog.mjs";
import { spellCatalogHTML, motionSyncNoticeHTML } from "./spell-catalog-ui.mjs";
import {
  PF2E_FEATS,
} from "../catalogs/pf2e/feats/feat-catalog.mjs";
import { featCatalogHTML, ABILITY_PAGE_PROFILES, abilityProfileForPage, abilityProfileForKey, defaultAbilityFilters, abilityMatches } from "./feat-catalog-ui.mjs";
import { NPC_PAGE, npcAbilityCatalogHTML, npcAbilityPageRecipe, npcAbilityAction, npcAbilitySearch } from "./npc-ability-ui.mjs";
import {CreatureShowcaseUI,SHOWCASE_PAGE} from './creature-showcase-ui.mjs';
import {DamageShowcaseUI,DAMAGE_SHOWCASE_PAGE} from './damage-showcase-ui.mjs';
import { cleanOrigin, originKey, elapsedLabel, setOriginExcluded, assetLabel, groupNowPlaying } from "./activity-actions.mjs";
import { catalogResetPlan, catalogBackup, catalogBackupFileName, catalogBackupOf, catalogRestorePlan, recipeEdited, catalogResetDialogHTML, catalogRestoreDialogHTML } from "../catalogs/shared/catalog-reset.mjs";
import { PF2E_WEAPONS, catalogWeapon, weaponRecipe, normalizeWeaponCatalogState, useCatalogWeapon, weaponCustomizationKey } from "../catalogs/pf2e/weapons/weapon-catalog.mjs";
import { weaponCatalogHTML } from "./weapon-catalog-ui.mjs";
import { openCatalogDetails } from "../catalogs/shared/catalog-details.mjs";
import { nextConditionLookMode } from "../catalogs/shared/condition-look-choice.mjs";
import { ACTIVITY_FILTERS, ACTIVITY_STATUSES, activityShown, explainEntry, catalogPageFor } from "./activity-explain.mjs";
import { LASTING_CHOICES } from "../catalogs/shared/lasting-choice.mjs";
import { PF2E_CONDITIONS, PF2E_EFFECTS, catalogStateEntry, stateRecipe, normalizeStateCatalogState, useStateEntry } from "../catalogs/pf2e/state-catalog.mjs";
import { stateCatalogHTML } from "./state-catalog-ui.mjs";
import { FlashEditor } from "./flash-editor.mjs";
import { recipeConflicts, unlinked } from "../core/recipe-conflicts.mjs";
import { handleStateCatalogAction } from "../catalogs/pf2e/state-catalog-actions.mjs";
import { setPlayerLibrary, previewRowHTML, stageListHTML } from '../catalogs/shared/catalog-terms.mjs';
import {catalogListText,catalogNavigation,catalogPageAllowed,catalogPageTitle,worldCatalogSystem,BORROWED_PAGES,borrowedNavigation,borrowedSystem,pf2eCatalogPage,pf2eCatalogsLive} from '../catalogs/shared/catalog-system.mjs';
import {DndCatalogWorkspace} from './dnd5e-catalog-ui.mjs';
import {sfCatalogProfile} from '../catalogs/sf2e/sf2e-catalog.mjs';
import {dhCatalogProfile} from '../catalogs/daggerheart/daggerheart-catalog.mjs';
import {dsCatalogProfile} from '../catalogs/draw-steel/draw-steel-catalog.mjs';
import { ORB_ELEMENTS, orbRecipe } from "../catalogs/shared/orb-builder.mjs";
import { sampleRecipe, timedStages, variantMembers, previewVariants } from "../engines/playback/composition.mjs";
import {
  OPTION_GROUPS,
  normalizeOptions,
  EASES,
  TRACK_PROPERTIES,
  cropAreaArt,
  AFTERIMAGES,
  showsAfterimages,
} from "../core/stage-options.mjs";
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icons = {
  Fire: "✦",
  Ice: "❄",
  Lightning: "ϟ",
  Arcane: "◇",
  Healing: "✧",
  Weapons: "⚔",
  Custom: "◎",
  Motion: "↝",
};
// The stage that draws a saved aura's reach, or -1.
const reachStageOf = (r) => (r?.stages ?? []).findIndex((s) => s.kind === "aura" && s.auraRadius > 0);
const options = (items, value) =>
  Object.entries(items)
    .map(
      ([k, v]) =>
        `<option value="${esc(k)}" ${k === value ? "selected" : ""}>${esc(v)}</option>`,
    )
    .join("");
// A time field shown in seconds and stored in ms (data-scale). `off` shows 0 as "Off".
function secondsField(key, label, ms, index, { min = 0, max = 30000, step = 50, track, off = false } = {}) {
  const value = Number.isFinite(Number(ms)) ? Math.round(Number(ms)) / 1000 : 0;
  return `<label>${esc(label)}<span class="an-unit"><input type="number" data-field="${key}" data-index="${index}"${track === undefined ? "" : ` data-track="${track}"`} data-scale="1000" min="${min / 1000}" max="${max / 1000}" step="${Math.max(1, step) / 1000}" value="${off && !value ? "" : value}" ${off ? `placeholder="${esc(off === true ? "Off" : off)}"` : ""}><span>s</span></span></label>`;
}
// One option field. Times show in seconds; a number where 0 means "off" or "all" (the label's
// "(0 = …)") shows that word for 0 instead of a bare 0.
function optionInputHTML([key, label, fallback, min, max, step], value, index, track, attrs) {
  const zero = /\s*\((?:ms, )?0 = ([^)]+)\)/.exec(label), word = zero ? zero[1].charAt(0).toUpperCase() + zero[1].slice(1) : null;
  const name = zero ? label.replace(zero[0], "") : label;
  if (typeof fallback === "number" && (/\(ms\b/.test(label) || /\(ms, /.test(label)))
    return secondsField(key, name.replace(/\s*\(ms\)$/, "").replace(/\(ms\b/, "(s"), value, index, { min, max, step, track, off: word ?? (fallback === 0 && min === 0) });
  if (min && typeof min === "object") return `<label>${esc(name)}<select ${attrs}>${options(min, value)}</select></label>`;
  if (typeof fallback !== "number") return `<label>${esc(name)}<input ${attrs} type="color" value="${esc(value)}"></label>`;
  return `<label>${esc(name)}<input ${attrs} type="number" min="${min}" max="${max}" step="${step ?? 1}" value="${word && !Number(value) ? "" : esc(value)}" ${word ? `placeholder="${esc(word)}"` : ""}></label>`;
}
// Stage size as a percentage of the artwork's own size (stored as a multiplier).
function sizeField(scale, index) {
  return `<label>Size<span class="an-unit"><input type="number" data-field="scale" data-index="${index}" data-scale="0.01" min="10" max="500" step="5" value="${Math.round(Number(scale ?? 1) * 100)}"><span>%</span></span></label>`;
}
// "jb2a.fire_bolt.orange" → "Fire bolt · orange".
// The recipe with each random-variant group fixed to one stage: the edited one where it has a
// group (others stay, hidden and silent, so links to them still hold).
export function editedVariantOnly(recipe, index) {
  const shown = previewVariants(recipe, index);
  return shown === recipe ? recipe : { ...shown, stages: shown.stages.map(({ variantGroup, ...s }) => s) };
}
// Sidebar names without their system prefix, capitalized: "PF2e spells" → "Spells".
// A player's read-only list of the GM's recipes, to copy from.
export const GM_RECIPES_PAGE = "gm-recipes";
const shortNav = ([page, icon, name]) => [page, icon, String(name).replace(/^(PF2e|SF2e|D&D 5e) /, "").replace(/^./, (c) => c.toUpperCase())];
// A PF2e catalog page's kind, for its reset's backup name.
const PF2E_PAGE_KINDS = { spells: "spell", feats: "feat", actions: "action", features: "feature", weapons: "weapon", conditions: "condition", effects: "effect" };
const systemCaption = (env) => { const id = worldCatalogSystem(env); return id ? ` · ${({ pf2e: "PF2E", sf2e: "SF2E", dnd5e: "D&D 5E", daggerheart: "DAGGERHEART", "draw-steel": "DRAW STEEL" })[id]}` : ""; };
// How long typing in a search box pauses before the page redraws (ms).
export const SEARCH_RENDER_DELAY = 150;
// +0.25 s / −0.10 s for a timing offset.
const signedSeconds = (ms) => `${ms < 0 ? "−" : "+"}${(Math.abs(ms) / 1000).toFixed(2)} s`;
function assetName(key) {
  const parts = String(key ?? "").replace(/^jb2a\./, "").split(".").map((p) => p.replace(/_/g, " ").trim()).filter(Boolean);
  if (!parts.length) return "";
  const [head, ...rest] = parts;
  return [head.charAt(0).toUpperCase() + head.slice(1), ...rest].join(" · ");
}
// The stage panel's tabs and the option keys each one holds (for its changed dot and Reset).
const INSPECTOR_TABS = Object.freeze([{ id: "look", label: "Look" }, { id: "motion", label: "Motion" }, { id: "place", label: "Placement" }, { id: "time", label: "Timing" }]);
const TAB_GROUPS = { look: ["Color & filters"], motion: ["Entrance & exit"], place: ["Placement & attachment"], time: ["Timing & repetition", "Media playback"] };
const TAB_SKIP = new Set(["fadeIn", "fadeOut", "requiresHit"]);
const tabFields = (id) => (TAB_GROUPS[id] ?? []).flatMap((g) => OPTION_GROUPS[g]).filter(([key]) => !TAB_SKIP.has(key));
function inspectorTabChanged(id, stage) {
  const o = normalizeOptions(stage);
  if (tabFields(id).some(([key, , fallback]) => o[key] !== undefined && o[key] !== fallback)) return true;
  if (id === "look") return (stage.opacity ?? 1) !== 1 || stage.below === true;
  if (id === "motion") return (stage.tracks?.length ?? 0) > 0;
  if (id === "place") return Boolean(stage.landingGroup) || Number(stage.scatter ?? 0) !== 0;
  return false;
}
// Reset a tab: its option fields back to their defaults (timing links are left alone).
export function resetInspectorTab(id, stage) {
  for (const [key] of tabFields(id)) delete stage[key];
  if (id === "look") { stage.opacity = 1; stage.below = false; }
  if (id === "motion") stage.tracks = [];
  if (id === "place") { delete stage.landingGroup; stage.scatter = 0; }
  return stage;
}
import { teleportPlan, teleportVisuals, teleportStyle, TELEPORT_STYLES, TELEPORT_WHO } from "../engines/motion/teleport.mjs";
import { MAX_MOVE, MOVE_ASK, MOVE_MOTIONS, moveOptions } from "../engines/motion/move-targets.mjs";
// A GM whose table plays nothing automatically yet starts on Setup, where the catalogs are turned on.
// How a window message reads: "error" (something failed), "warn" (something to do first) or "ok".
// Errors and warnings stay until dismissed; "ok" messages fade after a few seconds.
const TODO = /^(Select|Choose|Only a|Only the|Nothing to|Nothing copied|That field|Those stages|Move the playhead|A keyframe is|Type the|Lasting animations take|Open a scene|Save your customization|Configure)/;
export function messageTone(message, error) {
  if (error && message === error) return "error";
  return TODO.test(String(message ?? "")) ? "warn" : "ok";
}
export function firstPage(host) {
  try { return !host.playerMode && host.acceptsEvents?.() === false ? "setup" : "recipes"; } catch { return "recipes"; }
}
import { JB2A_MISSING } from "./environment-message.mjs";
export { JB2A_MISSING };
// A push or pull's reach in the composition preview: the wedge where the target may be placed (or, with nobody
// picking, the straight line it slides along), drawn around the target in real pixels, the grid key's squares.
function moveConeHTML(chain) {
  const c = chain.moveCone;
  if (!c) return "";
  const size = 2 * c.r + 12, mid = size / 2;
  const at = (a) => [mid + Math.cos(a) * c.r, mid + Math.sin(a) * c.r].map((v) => v.toFixed(1)).join(" ");
  const shape = c.half > 0
    ? `<path d="M ${mid} ${mid} L ${at(c.angle - c.half)} A ${c.r.toFixed(1)} ${c.r.toFixed(1)} 0 ${c.half > Math.PI / 2 ? 1 : 0} 1 ${at(c.angle + c.half)} Z" />`
    : `<line x1="${mid}" y1="${mid}" x2="${at(c.angle).split(" ")[0]}" y2="${at(c.angle).split(" ")[1]}" marker-end="url(#an-move-arrow)" />`;
  return `<svg class="an-move-cone ${c.half > 0 ? "is-wedge" : "is-line"}" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="left:${c.left - mid}px;top:calc(50% - ${mid}px)" aria-hidden="true"><defs><marker id="an-move-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" /></marker></defs>${shape}</svg>`;
}
const REROLL_TAGS = {
  "hero-point": { label: "Hero Point", icon: "fa-circle-h", tip: "A reroll paid with a Hero Point: it played with the new result." },
  "mythic-point": { label: "Mythic Point", icon: "fa-circle-m", tip: "A reroll paid with a Mythic Point: it played with the new result." },
  reroll: { label: "Reroll", icon: "fa-dice", tip: "A rerolled check (a fortune effect or the reroll menu): it played with the new result." },
};
export class Workspace {
  // Open the animation for something: a saved recipe in the Studio, or a catalog page
  // searched to a name (its first match is shown). Returns false for an unknown page.
  reveal({ recipeId, page, name = "", id } = {}) {
    const fresh = (filters) => ({ ...Object.fromEntries(Object.keys(filters ?? {}).map((k) => [k, "all"])), search: name });
    if (recipeId) { this.page = this.host?.recipes?.().find((r) => r.id === recipeId)?.finisher ? "finishers" : "recipes"; this.selected = recipeId; this.studio = true; this.studioTime = 0; this.stageIndex = 0; this.search = ""; this.category = "All"; return true; }
    const pages = ["spells", "feats", "actions", "features", "weapons", "items", "conditions", "effects", NPC_PAGE];
    if (!pages.includes(page)) return false;
    this.page = page; this.studio = false; this.message = "";
    if (page === NPC_PAGE) { this.npcFilters = {search:name,offset:0}; this.selectedNpcAbility = id; this.stageIndex = 0; return true; }
    if (this.dndCatalog?.isCatalogPage()) {
      const kind = this.dndCatalog.kind;
      this.dndCatalog.filters[kind] = { search: name, edition: "all", level: "all", theme: "all" };
      this.dndCatalog.selected[kind] = id; this.dndCatalog.pages[kind] = 0;
      return true;
    }
    const profile = abilityProfileForPage(page);
    if (page === "spells") { this.spellFilters = fresh(this.spellFilters); this.selectedSpell = id; this.spellPage = 0; }
    else if (profile) { this[profile.filtersKey] = fresh(this[profile.filtersKey]); this[profile.selectedKey] = id; this[profile.pageKey] = 0; }
    else if (page === "weapons") { this.weaponFilters = fresh(this.weaponFilters); this.selectedWeapon = id; this.weaponPage = 0; }
    else if (page === "conditions" || page === "effects") { const kind = page === "conditions" ? "condition" : "effect"; this.stateFilters[kind] = fresh(this.stateFilters[kind]); this.selectedState[kind] = id; this.statePages[kind] = 0; }
    else return false;
    return true;
  }
  // A new action animation already bound to one item (a player's item-sheet button on an item no catalog covers).
  newForItem({ name = "", uuid: itemUuid = "", systemId } = {}) {
    const base = validateRecipe({ id: uuid(), name: name || "Untitled recipe", description: "", trigger: "use", match: name, itemUuid,...(systemId ? { systemId } : {}),
      category: "Custom", color: "#9e8aff", stages: [{ kind: "cast", assets: ["jb2a.cast_generic"], delay: 0, duration: 1000, scale: 1 }] });
    base.stages[0].assets = [];
    this.drafts.set(base.id, base);
    this.dirty.add(base.id);
    Object.assign(this, { selected: base.id, page: "recipes", studio: true, studioTime: 0, builder: null, previewMode: "recipe", category: "All", search: "", stageIndex: 0, studioSettings: false });
    this.message = `Bound to ${name}. Choose an asset or token motion, then add stages. Save when ready.`;
    this.render();
  }
  // An unsaved recipe opened in the editor (a built-in copied by Edit / Customize); nothing changes until Save.
  openDraft(recipe, message) {
    this.drafts.set(recipe.id, recipe);
    this.dirty.add(recipe.id);
    Object.assign(this, { selected: recipe.id, page: "recipes", studio: true, studioTime: 0, builder: null, previewMode: "recipe", category: "All", search: "", stageIndex: 0, studioSettings: false });
    this.message = message;
    this.render();
  }
  constructor(root, host) {
    this.root = root;
    this.host = host;
    const catalogSystem = worldCatalogSystem(host.environment?.() ?? {});
    // A PF2e world shows the SF2e catalogs it borrows (crossover) on their own sf2e-* pages.
    this.dndCatalog = ['dnd5e','sf2e','daggerheart','draw-steel'].includes(catalogSystem) ? new DndCatalogWorkspace(this, catalogSystem === 'sf2e' ? sfCatalogProfile : catalogSystem === 'daggerheart' ? dhCatalogProfile : catalogSystem === 'draw-steel' ? dsCatalogProfile : {})
      : catalogSystem === 'pf2e' ? new DndCatalogWorkspace(this, { ...sfCatalogProfile, kinds: BORROWED_PAGES, borrowed: true, intro: "Borrowed from Starfinder 2e for items this world's own catalogs do not cover; passive feats excluded." }) : null;
    this.page = firstPage(host);
    this.search = "";
    this.category = "All";
    this.spellFilters = {
      search: "",
      rank: "all",
      kind: "all",
      tradition: "all",
      edition: "all",
      theme: "all",
      quality: "all",
    };
    this.selectedSpell = PF2E_SPELLS.find(
      (s) => s.name === "Fireball" && s.edition === "remaster",
    )?.id;
    this.spellPage = 0;
    this.featFilters = {
      search: "",
      level: "all",
      activity: "all",
      category: "all",
      classTrait: "all",
      theme: "all",
      quality: "all",
    };
    this.selectedFeat = PF2E_FEATS.find((f) => f.slug === "sudden-charge")?.id;
    this.featPage = 0;
    // Actions and Features pages share the feat page UI (see ABILITY_PAGE_PROFILES).
    for (const profile of [ABILITY_PAGE_PROFILES.actions, ABILITY_PAGE_PROFILES.features]) {
      this[profile.filtersKey] = defaultAbilityFilters();
      this[profile.selectedKey] = profile.catalog.entries.find((f) => f.slug === profile.defaultSlug)?.id;
      this[profile.pageKey] = 0;
    }
    this.weaponFilters = { search: "", group: "all", mode: "all", category: "all", edition: "all" };
    this.weaponPage = 0;
    this.selectedWeapon = PF2E_WEAPONS.find(w => w.slug === "dagger")?.id;
    this.weaponMode = "melee";
    this.stateFilters = Object.fromEntries(["condition", "effect"].map(k => [k, {search:"",group:"all",theme:"all",quality:"all"}]));
    this.statePages = {condition:0,effect:0};
    this.stateDamageType = "bleed";
    this.stateAuraVariant = "default";
    this.selectedState = {condition:PF2E_CONDITIONS.find(e => e.slug === "frightened")?.id, effect:PF2E_EFFECTS.find(e => e.name === "Spell Effect: Bless")?.id};
    this.selected = host.recipes()[0]?.id;
    this.drafts = new Map();
    this.dirty = new Set();
    // Activity page exclusions this session, by origin, so a row can offer Undo.
    this.activityExcluded = new Map();
    this.stageIndex = 0;
    this.assetSearch = "";
    this.selectedAssetKey = null;
    this.message = "";
    this.busy = false;
    this.previewMode = "recipe";
    this.previewRun = null;
    this.previewSerial = 0;
    this.stageDrag = null;
    this.pendingImport = null;
    this.abort = new AbortController();
    root.addEventListener("click", (e) => this.onClick(e), {
      signal: this.abort.signal,
    });
    root.addEventListener("input", (e) => this.onInput(e), {
      signal: this.abort.signal,
    });
    root.addEventListener("change", (e) => this.onChange(e), {
      signal: this.abort.signal,
    });
    root.addEventListener(
      "play",
      (e) => {
        if (e.target.tagName !== "AUDIO" || !e.target.hasAttribute("controls"))
          return;
        // Audition one cue at a time, separate from full recipe playback.
        this.previewRun?.stop();
        const button = e.target
          .closest(".an-sound-cue")
          ?.querySelector('[data-action="audition-sound"]');
        if (button) button.textContent = "■ Stop sound";
        this.root.querySelectorAll("audio").forEach((a) => {
          if (a !== e.target) a.pause();
        });
      },
      { capture: true, signal: this.abort.signal },
    );
    root.addEventListener(
      "pause",
      (e) => {
        if (e.target.tagName !== "AUDIO") return;
        const button = e.target
          .closest(".an-sound-cue")
          ?.querySelector('[data-action="audition-sound"]');
        if (button) button.textContent = "▶ Listen";
      },
      { capture: true, signal: this.abort.signal },
    );
    root.addEventListener(
      "error",
      (event) => {
        const video = event.target;
        const mediaPreview = video.closest?.('.an-media-preview');
        if (mediaPreview) { mediaPreview.querySelector('.an-media-preview-error').hidden = false; return; }
        if (video.tagName !== "VIDEO" || !previewMediaFailed(video)) return;
        const layer = video.closest(".an-recipe-layer");
        if (layer) {
          markPreviewMediaFailure(video);
          return;
        }
        const thumb = video.closest(".an-asset-thumb");
        if (thumb) {
          thumb.querySelector("span").textContent = "No preview";
          return;
        }
        const preview = video.closest(".an-preview");
        if (preview && !preview.querySelector(".an-media-error")) {
          const message = document.createElement("div");
          message.className = "an-media-error";
          message.textContent =
            "Video unavailable. Check JB2A files, then refresh library.";
          preview.append(message);
        }
      },
      { capture: true, signal: this.abort.signal },
    );
    root.addEventListener("loadeddata", (event) => {
      const video = event.target;
      if (video.tagName !== "VIDEO") return;
      clearPreviewMediaFailure(video);
      video.closest(".an-preview")?.querySelector(".an-media-error")?.remove();
    }, { capture: true, signal: this.abort.signal });
    root.addEventListener('loadedmetadata', event => {
      const box=event.target.closest?.('.an-media-preview');
      if(box)box.querySelector('.an-media-preview-error').hidden=true;
      const video=event.target;
      if(video.tagName==='VIDEO'&&video.closest('.an-asset-thumb, .an-now-thumb')&&Number.isFinite(video.duration)&&video.duration>0)video.currentTime=Math.min(2,video.duration*.35);
    }, {capture:true,signal:this.abort.signal});
    root.addEventListener('load',event=>{
      if(event.target.tagName==='IMG')event.target.closest?.('.an-media-preview')?.querySelector('.an-media-preview-error')?.setAttribute('hidden','');
    }, {capture:true,signal:this.abort.signal});
    // Now playing thumbnails play while their row is hovered or focused, and pause after.
    const nowClip = (event, on) => {
      const row = event.target.closest?.('.an-now-row');
      if (!row || (!on && row.contains(event.relatedTarget))) return;
      const video = row.querySelector('.an-now-thumb video');
      if (on) void video?.play?.()?.catch?.(() => {}); else video?.pause?.();
    };
    for (const [type, on] of [['pointerover', true], ['pointerout', false], ['focusin', true], ['focusout', false]])
      root.addEventListener(type, (event) => nowClip(event, on), { signal: this.abort.signal });
    root.addEventListener('pointerover', event => {
      const video=event.target.closest?.('.an-asset-thumb')?.querySelector('video');
      if(video)void video.play().catch(()=>{});
    }, {signal:this.abort.signal});
    root.addEventListener('pointerout', event => {
      const thumb=event.target.closest?.('.an-asset-thumb');
      if(thumb&&!thumb.contains(event.relatedTarget))thumb.querySelector('video')?.pause();
    }, {signal:this.abort.signal});
    root.addEventListener(
      "keydown",
      (e) => {
        const dialog = this.root.querySelector('[role="dialog"]');
        if (dialog) {
          if (e.key === "Escape") {
            e.preventDefault();
            this.pendingImport = null;
            this.newChooser = false;
            this.render();
            return;
          }
          if (e.key === "Tab") {
            const controls = [
              ...dialog.querySelectorAll("button:not(:disabled),textarea"),
            ];
            const first = controls[0],
              last = controls.at(-1);
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        } else if (
          e.key === "/" &&
          !e.target.matches("input,textarea,select")
        ) {
          e.preventDefault();
          this.root.querySelector("[data-search]")?.focus();
        }
      },
      { signal: this.abort.signal },
    );
    root.addEventListener("drop", (e) => this.onDrop(e), {
      signal: this.abort.signal,
    });
    root.addEventListener("pointerdown", (e) => { if (this.page === "flash" && this.flashEditor?.pointer(e)) return; if (studioPointer(this, e)) return; this.onSplitterPointer(e); this.onTimelinePointer(e); }, { signal: this.abort.signal });
    root.addEventListener("wheel", (e) => { if (this.mediaLibrary?.wheel?.(e)) return; studioWheel(this, e); }, { passive: false, signal: this.abort.signal });
    root.addEventListener("contextmenu", (e) => studioContextMenu(this, e), { signal: this.abort.signal });
    root.addEventListener("dblclick", (e) => {
      const pathBar = e.target.closest?.("[data-tl-bar]");
      const pathStage = pathBar && this.isStudio() ? this.recipe()?.stages[Number(pathBar.dataset.tlBar)] : null;
      if (pathStage?.motion === "path" && !e.target.closest("[data-kf-diamond]")) {
        const rect = pathBar.getBoundingClientRect(), barIndex = Number(pathBar.dataset.tlBar);
        const kfs = normalizeKeyframes(pathStage.keyframes), at = (e.clientX - rect.left) / Math.max(1, rect.width), next = insertKeyframe(kfs, at);
        if (next !== kfs) { this.edit().stages[barIndex].keyframes = next; this.stageIndex = Number(pathBar.dataset.tlBar); this.keyframeIndex = next.findIndex((k) => Math.abs(k.at - Math.min(0.99, Math.max(0.01, at))) < 0.006); this.keyframeFocus = true; this.message = "Keyframe added. Save to apply."; this.render(); }
        return;
      }
      const h = e.target.closest?.("[data-splitter]"); if (h) this.setInspectorWidth(380, h.closest(".an-work, .an-studio"));
      if (e.target.closest?.("[data-st-hsplit]")) { this.studioTimelineHeight = 280; try { globalThis.localStorage?.removeItem("animater.timelineHeight"); } catch {} this.render(); }
      if (e.target.closest?.("[data-flash-hsplit]")) this.flashEditor?.resetStageHeight();
    }, { signal: this.abort.signal });
    root.addEventListener("keydown", (e) => {
      if (this.isStudio() && studioKey(this, e)) return;
      if (e.key === "Enter" && e.target.hasAttribute?.("data-finisher-add")) { e.preventDefault(); this.onChange(e); return; }
      const bar = e.target.closest?.("[data-tl-bar]"); if (bar) { this.nudgeTimeline(bar, e); return; }
      const split = e.target.closest?.("[data-splitter]");
      if (split && ["ArrowLeft", "ArrowRight"].includes(e.key)) { e.preventDefault(); this.setInspectorWidth(this.inspectorWidth() + (e.key === "ArrowLeft" ? 20 : -20), split.closest(".an-work, .an-studio")); }
    }, { signal: this.abort.signal });
    root.addEventListener(
      "dragstart",
      (e) => {
        const stage = e.target.closest("[data-stage-drag]");
        if (!stage || this.busy || ["builder", "spells", "feats", "actions", "features", "weapons", "items", "conditions", "effects", NPC_PAGE].includes(this.page))
          return;
        this.stopEditorPreview();
        this.stageDrag = Number(stage.dataset.stageDrag);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData(
          "application/x-animater-stage",
          String(this.stageDrag),
        );
        stage.classList.add("is-dragging");
      },
      { signal: this.abort.signal },
    );
    root.addEventListener("dragend", () => this.clearStageDrag(), {
      signal: this.abort.signal,
    });
    root.addEventListener(
      "dragover",
      (e) => {
        const stage = e.target.closest("[data-stage-drag]");
        if (stage && this.stageDrag !== null && !this.busy) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          this.root
            .querySelectorAll(".is-drop-target")
            .forEach((el) => el.classList.remove("is-drop-target"));
          stage.classList.add("is-drop-target");
        }
        if (e.target.closest(".an-binding")) e.preventDefault();
      },
      { signal: this.abort.signal },
    );
    this.render();
  }
  destroy() {
    this.creatureShowcase?.destroy();
    this.damageShowcase?.destroy();
    clearInterval(this.activityTimer);
    clearTimeout(this.searchRender);
    void this.mediaLibrary?.stopTokenPreview();
    this.stopEditorPreview();
    this.tokenshadeStudio?.stop();
    this.flashEditor?.stop();
    this.abort.abort();
    cancelAnimationFrame(this.motionFrame);
    this.thumbnails?.disconnect();
    this.releaseMedia();
  }
  releaseMedia() {
    this.root.querySelectorAll("video,audio").forEach((v) => {
      v.pause();
      v.removeAttribute("src");
      v.load();
    });
  }
  recipe() {
    if (this.page === GM_RECIPES_PAGE) return this.gmRecipe();
    if(this.dndCatalog?.isCatalogPage())return this.dndCatalog.recipe();
    if (this.page === NPC_PAGE) return npcAbilityPageRecipe(this);
    if (["conditions", "effects"].includes(this.page)) {
      const entry = catalogStateEntry(this.selectedState[this.page === "conditions" ? "condition" : "effect"]);
      return entry && stateRecipe(entry, {damageType:this.stateDamageType,auraVariant:this.stateAuraVariant,catalog:this.host.catalog?.()});
    }
    if (this.pf2ePage() === "weapons") {
      const weapon = catalogWeapon(this.selectedWeapon), state = normalizeWeaponCatalogState(this.host.weaponCatalogState?.());
      const mode = weapon?.modes.some(m => m.mode === this.weaponMode) ? this.weaponMode : weapon?.modes[0]?.mode;
      return weapon && weaponRecipe(weapon, mode, { motion: state.motion, soundCatalog: state.sound ? this.host.soundCatalog?.() : null, soundVolume: state.soundVolume });
    }
    if (abilityProfileForPage(this.pf2ePage())) {
      const profile = abilityProfileForPage(this.pf2ePage()), feat = profile.catalog.entry(this[profile.selectedKey]);
      const state = profile.catalog.normalizeState(this.host[profile.stateKey]?.());
      return feat && profile.catalog.recipe(feat, state, this.host.soundCatalog?.());
    }
    if (this.pf2ePage() === "spells") {
      const spell = catalogSpell(this.selectedSpell);
      return (
        spell && spellRecipe(spell, undefined, catalogSoundOptions(this.host))
      );
    }
    if (this.page === "builder" && this.builder)
      return {
        ...orbRecipe(this.builder, "orb-preview", this.host.catalog()),
        previewDistance: this.builder.previewDistance ?? 3,
      };
    return this.drafts.get(this.selected) ?? this.savedRecipe();
  }
  savedRecipe() {
    const saved = this.host.recipes().find((r) => r.id === this.selected);
    return saved && validateRecipe(saved);
  }
  listedRecipes() {
    const saved = this.host.recipes();
    return [
      ...saved.map((r) => this.drafts.get(r.id) ?? r),
      ...[...this.drafts.values()].filter(
        (r) => !saved.some((old) => old.id === r.id),
      ),
    ];
  }
  edit() {
    const r = this.recipe();
    if (!r) return null;
    if (!this.drafts.has(r.id)) this.drafts.set(r.id, clone(r));
    this.remember(r.id);
    this.dirty.add(r.id);
    return this.drafts.get(r.id);
  }
  // Undo history, per recipe: a snapshot before each edit; edits within 600 ms count as one step.
  // Recipes with edits not saved yet (for the close prompt).
  unsavedNames() { return [...this.dirty].filter((id) => this.reallyChanged(id)).map((id) => this.drafts.get(id)?.name).filter(Boolean); }
  // A draft that differs from its saved recipe (opening a recipe makes a draft without changing it).
  reallyChanged(id) {
    const draft = this.drafts.get(id);
    if (!draft) return false;
    const saved = this.host.recipes?.().find((x) => x.id === id);
    if (!saved) return true;
    try { return JSON.stringify(validateRecipe(saved)) !== JSON.stringify(validateRecipe(draft)); } catch { return true; }
  }
  remember(id) {
    this.histories ??= new Map();
    const h = this.histories.get(id) ?? { undo: [], redo: [], at: 0 }, now = Date.now();
    this.histories.set(id, h);
    const snap = JSON.stringify(this.drafts.get(id));
    if (snap !== h.undo.at(-1) && now - h.at > 600) { h.undo.push(snap); if (h.undo.length > 80) h.undo.shift(); h.redo = []; }
    h.at = now;
  }
  canUndo(dir = "undo", r = this.recipe()) {
    const h = r && this.histories?.get(r.id);
    if (!h) return false;
    const now = JSON.stringify(this.drafts.get(r.id) ?? r);
    return (dir === "undo" ? h.undo : h.redo).some((snap) => snap !== now);
  }
  // Steps the edited recipe back (undo) or forward (redo) one edit.
  history(dir) {
    const r = this.recipe(), h = r && this.histories?.get(r.id);
    const from = dir === "undo" ? h?.undo : h?.redo, to = dir === "undo" ? h?.redo : h?.undo;
    const now = r && JSON.stringify(this.drafts.get(r.id) ?? r);
    // A snapshot taken by an edit that changed nothing is skipped.
    while (from?.length && from.at(-1) === now) from.pop();
    if (!from?.length) { this.message = dir === "undo" ? "Nothing to undo." : "Nothing to redo."; return false; }
    this.stopEditorPreview();
    to.push(now);
    const next = JSON.parse(from.pop());
    this.drafts.set(r.id, next);
    h.at = 0;
    if (this.reallyChanged(r.id)) this.dirty.add(r.id); else this.dirty.delete(r.id);
    this.stageIndex = Math.max(0, Math.min(this.stageIndex, next.stages.length - 1));
    this.message = dir === "undo" ? "Undone." : "Redone.";
    return true;
  }
  motionBlocked(recipe) {
    const env = this.host.environment();
    return (
      !env.demo &&
      env.motionReady === false &&
      recipe.stages.some((s) => s.kind === "motion" || s.kind === "tokenfx" && !s.catalogFx && this.host.fxCatalog?.().tokenReady)
    );
  }
  status(recipe) {
    if (this.motionBlocked(recipe)) return "Token motion channel unavailable";
    if (
      recipe.stages.some(
        (s) =>
          !["motion", "sprite", "sound", "teleport"].includes(s.kind) && !OPTIONAL_FX_KINDS.has(s.kind) && !s.assets.length,
      )
    )
      return "Choose an asset";
    for(const stage of recipe.stages.filter(s=>OPTIONAL_FX_KINDS.has(s.kind))) {
      const issue=fxAvailability(stage,this.host.fxCatalog?.());
      if(issue&&!stage.catalogFx)return issue;
    }
    if (recipe.stages.some((s) => s.kind === "sound" && !s.soundFile?.trim()))
      return "Choose an audio file";
    // Every recipe card checks its stages: index the catalog once per render.
    const catalog = renderMemo(this.host, "catalogIndex", () => catalogIndex(this.host.catalog()), () => this.host.catalog());
    const missing = recipe.stages.filter(
      (s) =>
        !["motion", "sprite", "sound", "teleport"].includes(s.kind) && !OPTIONAL_FX_KINDS.has(s.kind) &&
        !resolveAsset(s, catalog),
    );
    return missing.length
      ? `${missing.length} missing asset${missing.length > 1 ? "s" : ""}`
      : "Ready to play";
  }
  // Picked-only catalogs: a card's ✓ adds or removes just that entry. `normalize()`: the catalog's registered default.
  catalogStore() {
    const host = this.host, profile = abilityProfileForPage(this.pf2ePage());
    if (this.pf2ePage() === "spells") return { get: () => normalizeCatalogState(host.catalogState()), set: (c) => host.setCatalogState(c), use: useCatalogSpell, normalize: normalizeCatalogState };
    if (profile) return { get: () => profile.catalog.normalizeState(host[profile.stateKey]()), set: (c) => host[profile.setStateKey](c), use: profile.catalog.use, normalize: profile.catalog.normalizeState };
    if (this.pf2ePage() === "weapons") return { get: () => normalizeWeaponCatalogState(host.weaponCatalogState?.()), set: (c) => host.setWeaponCatalogState(c), use: useCatalogWeapon, normalize: normalizeWeaponCatalogState };
    if (["conditions", "effects"].includes(this.page)) {
      const kind = this.page === "conditions" ? "condition" : "effect";
      return { get: () => normalizeStateCatalogState(host.stateCatalogState?.(kind)), set: (c) => host.setStateCatalogState(kind, c), use: useStateEntry, normalize: normalizeStateCatalogState };
    }
    return null;
  }
  // The catalog on this page, for Reset catalog…: its name, { system, kind }, its slot for a kept reset, state
  // (through the host's own setters, which redraw lasting looks) and registered default. Null off a catalog page.
  catalogResetTarget() {
    const host = this.host, name = catalogPageTitle(this.page, host.environment?.() ?? {}) ?? "catalog", d = this.dndCatalog;
    const target = (system, kind, get, set, defaults) => ({ name, catalog: { system, kind }, slot: `${system}-${kind}`, get, set, defaults });
    if (d?.isCatalogPage()) {
      const { api } = d, kind = d.kind;
      return target(api.systemId, kind, () => api.normalize(host[api.stateKey]?.(kind)), (c) => host[api.setStateKey](kind, c), api.normalize());
    }
    const store = this.catalogStore(), kind = PF2E_PAGE_KINDS[this.pf2ePage() ?? this.page];
    return store && kind ? target("pf2e", kind, store.get, store.set, store.normalize()) : null;
  }
  // The reset kept in the world for this page's catalog, else null.
  keptCatalogReset(target = this.catalogResetTarget()) { return target ? catalogBackupOf(this.host.catalogResetBackup?.(target.slot)) : null; }
  catalogResetHTML() {
    const target = this.catalogResetTarget();
    if (this.host.isGM?.() !== true || !target) return "";
    const off = this.host.environment().demo || this.busy ? "disabled" : "";
    const kept = this.keptCatalogReset(target), restore = kept ? `<button data-action="catalog-state-restore" class="an-quiet" data-tooltip="Put this catalog back as it was before its last reset: its state then, and the ${kept.recipes.length} customised recipe${kept.recipes.length === 1 ? "" : "s"} it deleted (asks first)" ${off}>↶ Restore last reset…</button>` : "";
    return `${restore}<button data-action="catalog-state-reset" class="an-quiet" data-tooltip="Back to the stock catalog: clears its picks, left-out entries and look choices and deletes its customised recipes (asks first)" ${off}>↺ Reset catalog…</button>`;
  }
  // The catalog's own recipe for a Customize copy, as Customize makes it now (its sounds left out, as the comparison
  // leaves sound stages out), to tell edited copies apart; null when it cannot be told.
  stockRecipe(recipe, target) {
    try {
      const host = this.host, d = this.dndCatalog, { kind } = target.catalog, state = target.get();
      if (d?.isCatalogPage()) {
        const { api } = d, entry = recipe.catalogEntry ? api.entry(recipe.catalogEntry) : null, variant = entry?.variants?.find((v) => v.recipe?.id === recipe.id);
        return entry && variant ? api.recipe(entry, variant.id, { motion: state.motion, sounds: null, soundVolume: state.soundVolume }) : null;
      }
      if (kind === "spell") { const spell = catalogSpell(recipe.id); return spell ? spellRecipe(spell, undefined, { ...catalogSoundOptions(host), sounds: null }) : null; }
      if (kind === "weapon") { const weapon = catalogWeapon(recipe.id); return weapon ? weaponRecipe(weapon, recipe.weaponMode, { motion: state.motion, soundCatalog: null, soundVolume: state.soundVolume }) : null; }
      if (["condition", "effect"].includes(kind)) { const entry = catalogStateEntry(recipe.stateEntry); return entry ? stateRecipe(entry, { damageType: recipe.stateDamageType, auraVariant: recipe.stateAuraVariant, catalog: host.catalog?.() }) : null; }
      const profile = abilityProfileForPage(this.pf2ePage()), entry = profile?.catalog.entry(recipe.id);
      return entry ? profile.catalog.recipe(entry, { ...state, sound: false }, null) : null;
    } catch { return null; }
  }
  // Reset catalog… (GM): asks first, naming the customised recipes it deletes, keeps one backup (the catalog's state
  // and those recipes) in the world's slot for this catalog and downloads the same, then saves the recipes and the
  // state through the host, as the pages do. The kept copy comes first: a download the browser blocks cannot say so.
  async resetCatalog() {
    const target = this.catalogResetTarget(), host = this.host, notes = globalThis.ui?.notifications;
    if (!target || host.isGM?.() !== true) return;
    // Reviewing a player, host.recipes() and host.save() are that player's: a catalog reset never touches them.
    if (host.reviewing?.()) throw Error(`Close ${host.reviewing().userName}'s animations first: a catalog reset changes only the world's recipes.`);
    const state = target.get(), recipes = host.recipes(), plan = (keepEnabled) => catalogResetPlan({ state, defaults: target.defaults, recipes, catalog: target.catalog, keepEnabled });
    const kept = plan(true);
    if (!kept.changed && !plan(false).changed) { notes?.info(`Animater: the ${target.name} is already the stock catalog.`); return; }
    const edited = new Set(kept.deleted.filter((r) => recipeEdited(r, this.stockRecipe(r, target))).map((r) => r.id));
    const choice = await globalThis.foundry?.applications?.api?.DialogV2?.confirm({
      window: { title: `Reset the ${target.name}` }, rejectClose: false, no: { default: true },
      content: catalogResetDialogHTML(target.name, { deleted: kept.deleted, edited, pickedOnly: state.enabled && state.scope === "selected", replaces: this.keptCatalogReset(target) }),
      yes: { label: "Reset", icon: "fa-solid fa-rotate-left", callback: (_event, button) => ({ full: !!button.form?.elements.full?.checked }) },
    });
    if (!choice) return;
    const done = choice.full ? plan(false) : kept;
    if (!done.changed) { notes?.info(`Animater: the ${target.name} is already the stock catalog.`); return; }
    const date = new Date(), backup = catalogBackup(state, done.deleted, { catalog: target.slot, date });
    if (host.setCatalogResetBackup) await host.setCatalogResetBackup(target.slot, backup);
    await globalThis.foundry?.utils?.saveDataToFile?.(JSON.stringify(backup, null, 2), "application/json", catalogBackupFileName(target.slot, { date }));
    if (done.deleted.length) {
      await host.save(done.recipes);
      for (const r of done.deleted) { this.drafts?.delete(r.id); this.dirty?.delete(r.id); }
      if (done.deleted.some((r) => r.id === this.selected)) { this.selected = host.recipes()[0]?.id; this.studio = false; this.stageIndex = 0; }
    }
    if (done.state) await target.set(done.state);
    this.leftOutView = null;
    const n = done.deleted.length;
    this.message = `${target.name} reset to the stock catalog${n ? `; ${n} customised recipe${n === 1 ? "" : "s"} deleted` : ""}. A backup is kept in this world (Restore last reset…) and downloaded.`;
    notes?.info(`Animater: ${this.message}`);
    this.render();
  }
  // Restore last reset… (GM): the catalog as it was before its last reset, from the copy kept in the world: its
  // recipes back among the world's and its state then, through the same paths as the reset. Then the slot is cleared.
  async restoreCatalog() {
    const target = this.catalogResetTarget(), host = this.host, notes = globalThis.ui?.notifications, kept = this.keptCatalogReset(target);
    if (!target || host.isGM?.() !== true || !kept) return;
    if (host.reviewing?.()) throw Error(`Close ${host.reviewing().userName}'s animations first: a catalog restore changes only the world's recipes.`);
    const plan = catalogRestorePlan(kept, host.recipes());
    const yes = await globalThis.foundry?.applications?.api?.DialogV2?.confirm({
      window: { title: `Restore the ${target.name}` }, content: catalogRestoreDialogHTML(target.name, kept, { replaced: plan.replaced }), rejectClose: false, no: { default: true },
      yes: { label: "Restore", icon: "fa-solid fa-rotate-left", callback: () => true },
    });
    if (!yes) return;
    if (plan.restored.length) {
      await host.save(plan.recipes);
      for (const r of plan.restored) { this.drafts?.delete(r.id); this.dirty?.delete(r.id); }
    }
    await target.set(plan.state);
    await host.setCatalogResetBackup?.(target.slot, null);
    this.leftOutView = null;
    const n = plan.restored.length;
    this.message = `${target.name} restored as it was before its last reset${n ? `; ${n} customised recipe${n === 1 ? "" : "s"} back` : ""}.`;
    notes?.info(`Animater: ${this.message}`);
    this.render();
  }
  async toggleCardInclude(id) {
    const env = this.host.environment(), store = this.catalogStore();
    if (!store || !id) return;
    if (env.demo || !pf2eCatalogsLive(env) || !env.ready) throw Error("Choose plug & play animations inside a PF2e world with Sequencer and JB2A active.");
    const state = store.get(), included = state.enabled && state.selected.includes(id);
    await store.set(included ? { selected: state.selected.filter((v) => v !== id) } : store.use(state, id));
    this.message = included ? "Removed from plug & play." : "Added to plug & play. It plays automatically; other entries stay manual.";
    this.render();
  }
  // Setup problems shown on every page: Sequencer first, then missing JB2A artwork.
  envBannerHTML(env) {
    const message = !env.ready ? env.problem : env.jb2a === false ? JB2A_MISSING : "";
    return message ? `<div class="an-warning" role="alert">${esc(message)} <button data-action="page" data-page="setup">Open setup →</button></div>` : "";
  }
  isStudio() { return ["recipes", "finishers"].includes(this.page) && !!this.studio && !!this.recipe(); }
  // A player in their own Studio (not the GM reviewing one), who browses the library read-only.
  playerLibrary() { return !!this.host.playerMode && !this.host.reviewing?.(); }
  // The GM's recipes, for a player to look at without copying them: a list, and the chosen one read-only beside it,
  // its preview played on stand-in tokens (nothing needed on the canvas). Copy to mine is the only thing that copies.
  // A player: "it is very inconvenient for players to view DM recipes ... without instantly creating a copy".
  gmRecipe() {
    const r = (this.host.gmRecipes?.() ?? []).find((x) => x.id === this.selectedGmRecipe);
    return r ? validateRecipe(r) : null;
  }
  gmRecipesHTML() {
    const all = this.host.gmRecipes?.() ?? [];
    const approval = this.host.playerAccess?.() === "free" ? "" : " Your copy plays once your GM approves it.";
    if (!all.length) return `<div class="an-library"><div class="an-info">Your GM's animations<p>Animations your GM made, to watch and to copy from.</p></div><div class="an-empty">Your GM has no animations of their own yet. The catalogs under Library have plenty to start from.</div></div>`;
    if (!all.some((r) => r.id === this.selectedGmRecipe)) this.selectedGmRecipe = all[0].id;
    const query = String(this.gmSearch ?? "").trim().toLowerCase();
    const list = query ? all.filter((r) => `${r.name} ${r.match ?? ""} ${r.category ?? ""}`.toLowerCase().includes(query)) : all;
    const chosen = this.gmRecipe();
    const meta = (r) => `${EVENTS[r.trigger] ?? r.trigger}${r.match ? ` · ${r.match}` : ""} · ${r.stages.length} stage${r.stages.length === 1 ? "" : "s"}`;
    const cards = list.map((r) => `<div class="an-card-slot"><button class="an-spell-card ${r.id === chosen?.id ? "is-selected" : ""}" data-action="select-gm-recipe" data-id="${esc(r.id)}" aria-pressed="${r.id === chosen?.id}"><div><b>${esc(r.name)}</b><small>${esc(meta(r))}</small></div></button></div>`).join("");
    return `<div class="an-work an-spell-work an-feat-work"><section class="an-library an-spell-library an-feat-library">
    <div class="an-catalog-intro"><div><span class="an-eyebrow">YOUR GM'S ANIMATIONS</span><h2>${all.length} animation${all.length === 1 ? "" : "s"} to look at.</h2><p>Open one to watch it on stand-in tokens and read its stages. Nothing is copied until you press Copy to mine.</p></div></div>
    <div class="an-search"><span>⌕</span><input data-search="${GM_RECIPES_PAGE}" aria-label="Search the GM's animations" placeholder="Name, item or category…" value="${esc(this.gmSearch ?? "")}"></div>
    <div class="an-section-title"><span>${list.length} result${list.length === 1 ? "" : "s"}</span></div>
    <div class="an-spell-grid">${cards || `<div class="an-empty">None of your GM's animations match.<small>Try another name.</small></div>`}</div>
  </section><aside class="an-inspector an-spell-detail">${chosen ? this.gmRecipeDetailHTML(chosen, meta(chosen), approval) : `<div class="an-empty">Choose one of your GM's animations.</div>`}</aside></div>`;
  }
  gmRecipeDetailHTML(r, meta, approval) {
    const env = this.host.environment?.() ?? {};
    const stages = sampleRecipe(r).stages.map((st) => ({ ...st, label: st.label || KINDS[st.kind] || st.kind }));
    return `<div class="an-eyebrow">GM'S ANIMATION · VIEW ONLY</div>
    <div class="an-spell-detail-title"><div><h2>${esc(r.name)}</h2><small>${esc(meta)}</small></div></div>
    <div class="an-preview an-full-preview" style="--effect:${esc(r.color)}">${this.recipePreviewHTML(r)}</div>
    ${previewRowHTML({ duration: this.previewDuration(r), busy: this.busy, canvasDisabled: env.demo || !env.ready || this.busy, progressLabel: "Recipe playback progress" })}
    <div class="an-entry-status is-off" role="status"><div><b><span aria-hidden="true">○</span> Not in your animations</b><small>Want to change it? Make your own copy in My animations.${esc(approval)}</small></div><div class="an-entry-actions"><button type="button" class="an-primary" data-action="gm-copy" data-id="${esc(r.id)}">Copy to mine</button></div></div>
    <div class="an-section-title"><span>Stages</span></div>${stageListHTML(stages)}`;
  }
  // A copy of one of the GM's recipes in this player's animations (a new id, so the two stay apart), open in the Studio.
  async copyGmRecipe(id) {
    const source = (this.host.gmRecipes?.() ?? []).find((r) => r.id === id);
    if (!source) return;
    const copy = validateRecipe({ ...structuredClone(source), id: uuid(), name: `${source.name} (mine)`, category: "Custom", enabled: true });
    await this.host.save([...this.host.recipes(), copy]);
    Object.assign(this, { selected: copy.id, page: "recipes", studio: true, studioTime: 0, stageIndex: 0, search: "", category: "All" });
    this.message = `Copied "${source.name}" into My animations.`;
    this.render();
  }
  navItemsHTML(env) {
    const count = (n) => (n > 0 ? `<small>${n}</small>` : "");
    const flash = this.host.flashScreens;
    const listed = this.listedRecipes();
    const counts = {
      recipes: listed.filter((r) => !r.finisher).length,
      finishers: listed.filter((r) => r.finisher).length,
      waiting: this.host.playerMode ? 0 : (this.host.playerSubmissions?.() ?? []).filter((row) => row.state === "pending").length,
      flash: typeof flash === "function" && Array.isArray(flash.call(this.host)) ? flash.call(this.host).length : 0,
      [FLAGGED_PAGE]: Object.keys(this.host.flaggedLooks?.() ?? {}).length,
      [GM_RECIPES_PAGE]: this.playerLibrary() ? (this.host.gmRecipes?.() ?? []).length : 0,
    };
    const item = ([page, icon, name]) =>
      `<button class="an-nav-item ${this.page === page ? "is-active" : ""}" data-action="page" data-page="${page}"><span>${icon}</span><b>${name}</b>${count(counts[page] || 0)}${page === "recipes" && counts.waiting ? `<small class="an-nav-waiting" data-tooltip="Player animations waiting for your approval (bottom of Recipes)">${counts.waiting} waiting</small>` : ""}</button>`;
    // A player's own Studio plus the whole library to start from (the GM's recipes and every catalog page,
    // read-only); the GM reviewing a player sees only that player's animations.
    if (this.playerLibrary()) {
      const group = (caption, items) => `<div class="an-nav-caption">${caption}</div>${items.map(item).join("")}`;
      const pages = catalogNavigation(env).filter(([page]) => page !== NPC_PAGE).map(shortNav), borrowed = borrowedNavigation(env).map(shortNav);
      return [
        group("CREATE", [["recipes", "✦", "My animations"], [GM_RECIPES_PAGE, "♛", "GM's animations"]]),
        group(`LIBRARY${systemCaption(env)}`, [...pages, ["assets", "▦", "Assets"]]),
        ...(borrowed.length ? [group(`BORROWED FROM ${borrowedSystem(env).toUpperCase()}`, borrowed)] : []),
        group("TOOLS", [["activity", "◷", "Activity"]]),
      ].join("");
    }
    if (this.host.playerMode) {
      return [["recipes", "✦", this.host.reviewing?.() ? `${esc(this.host.reviewing().userName)}'s animations` : "My animations"], ["assets", "▦", "Assets"], ...(this.host.reviewing?.() ? [] : [["activity", "◷", "Activity"]])].map(item).join("");
    }
    const group = (caption, items) => `<div class="an-nav-caption">${caption}</div>${items.map(item).join("")}`;
    return [
      group("CREATE", [["recipes", "✦", "Recipes"], ["finishers", "✸", "Finishers"], ...(flash ? [["flash", "⚡", "Flash screens"]] : [])]),
      // The caption names the system, so the items need not repeat it ("Spells", not "PF2e spells").
      group(`LIBRARY${systemCaption(env)}`, [...catalogNavigation(env).map(shortNav), ["assets", "▦", "Assets"]]),
      ...(borrowedNavigation(env).length ? [group(`BORROWED FROM ${borrowedSystem(env).toUpperCase()}`, borrowedNavigation(env).map(shortNav))] : []),
      group("TOOLS", [...(this.host.creatureShowcase?[[SHOWCASE_PAGE,'☠','Creature showcase']]:[]),...(this.host.damageShowcase&&!this.host.playerMode?[[DAMAGE_SHOWCASE_PAGE,'♥','Damage showcase']]:[]),...(this.host.flaggedLooks && pf2eCatalogsLive(env) ? [[FLAGGED_PAGE, "⚑", "Flagged"]] : []), ...(this.host.fxCatalog && !this.host.playerMode ? [[TOKENSHADE_PAGE, "✦", "Tokenshade"]] : []), ["activity", "◷", "Activity"], ["setup", "⚙", "Setup"]]),
    ].join("");
  }
  // The PF2e catalog page on screen: the page itself in a PF2e world, a borrowed pf2e-* page in an SF2e one.
  pf2ePage() { return pf2eCatalogPage(this.page, this.host.environment?.() ?? {}); }
  render() { clearTimeout(this.searchRender); this.searchRender = null; const out = withRenderMemo(this, () => this.renderPage()); this.scheduleMessageFade(); return out; }
  // Typing in a search box redraws once the typing pauses, not on every key: the box keeps what was typed meanwhile.
  scheduleSearchRender() {
    clearTimeout(this.searchRender);
    this.searchRender = setTimeout(() => { this.searchRender = null; this.render(); }, SEARCH_RENDER_DELAY);
  }
  // An "ok" message fades after a few seconds; errors and warnings wait to be dismissed.
  scheduleMessageFade() {
    clearTimeout(this.messageFade);
    const shown = this.message;
    if (!shown || messageTone(shown, this.messageError) !== "ok") return;
    this.messageFade = setTimeout(() => {
      if (this.message !== shown) return;
      this.message = "";
      const toast = this.root?.querySelector?.(".an-toast");
      if (toast) { toast.classList.remove("is-visible", "is-ok"); toast.textContent = ""; }
    }, 4500);
    this.messageFade?.unref?.();
  }
  renderPage() {
    this.creatureShowcase?.suspend();
    if(this.page===SHOWCASE_PAGE&&(!this.host.creatureShowcase||this.host.playerMode))this.page='recipes';
    this.damageShowcase?.suspend();
    if(this.page===DAMAGE_SHOWCASE_PAGE&&(!this.host.damageShowcase||this.host.playerMode))this.page='recipes';
    if(this.page!=='assets'||this.mediaLibrary?.fxScene)void this.mediaLibrary?.stopTokenPreview();
    if(!catalogPageAllowed(this.page,this.host.environment()))this.page='recipes';
    if(this.page===GM_RECIPES_PAGE&&!this.playerLibrary())this.page='recipes';
    // Catalog pages read-only for a player (catalog-terms.mjs words their entries for copying).
    setPlayerLibrary(this.playerLibrary());
    if (abilityProfileForPage(this.pf2ePage())&&!this.dndCatalog?.isCatalogPage()) {
      const profile = abilityProfileForPage(this.pf2ePage()), matches = abilityMatches(this, profile, this[profile.filtersKey] ?? defaultAbilityFilters());
      if (!matches.some((feat) => feat.id === this[profile.selectedKey]))
        this[profile.selectedKey] = matches[0]?.id;
    }
    const openGroups = [
      ...this.root.querySelectorAll("details[data-options-group][open]"),
    ].map((e) => e.dataset.optionsGroup);
    this.stopEditorPreview();
    this.stageDrag = null;
    cancelAnimationFrame(this.motionFrame);
    this.thumbnails?.disconnect();
    const scrollKeys = {
      ".an-inspector": `${this.page}:${this.dndCatalog?.isCatalogPage()?this.dndCatalog.entry()?.id:this.pf2ePage() === "spells" ? this.selectedSpell : abilityProfileForPage(this.pf2ePage()) ? this[abilityProfileForPage(this.pf2ePage()).selectedKey] : this.selected}`,
      ".an-library": `${this.page}:${this.search}:${this.category}`,
      ".an-asset-list": `${this.page}:${JSON.stringify(this.mediaLibrary?.filters)}:${this.mediaLibrary?.page}`,
      ".an-media-detail-body": `${this.page}:${this.mediaLibrary?.selectedId}`,
      ".an-builder": this.page,
      ".an-spell-library": this.dndCatalog?.isCatalogPage()?`${this.page}:${JSON.stringify(this.dndCatalog.filters)}:${this.dndCatalog.pages[this.dndCatalog.kind]}`:`${this.page}:${JSON.stringify(this.spellFilters)}:${this.spellPage}`,
      ".an-feat-library": `${this.page}:${JSON.stringify(this[abilityProfileForPage(this.pf2ePage())?.filtersKey])}:${this[abilityProfileForPage(this.pf2ePage())?.pageKey]}`,
    };
    const scroll = Object.fromEntries(
      Object.entries(scrollKeys).map(([selector, key]) => [
        selector,
        this.renderedScrollKeys?.[selector] === key
          ? (this.root.querySelector(selector)?.scrollTop ?? 0)
          : 0,
      ]),
    );
    const active = document.activeElement;
    const focus =
      active &&
      this.root.contains(active) &&
      (active.dataset.field || active.dataset.search || active.dataset.builder)
        ? {
            field: active.dataset.field,
            builder: active.dataset.builder,
            search: active.dataset.search,
            index: active.dataset.index,
            track: active.dataset.track,
            start: active.selectionStart,
            end: active.selectionEnd,
          }
        : null;
    const recipe = this.recipe();
    const env = this.host.environment();
    patchDOM(
      this.root,
      `<div class="an-shell${this.isStudio() || (this.page === "flash" && this.flashEditor?.editing) ? " is-studio" : ""}${this.playerLibrary() ? " is-player-library" : ""}">
      <aside class="an-nav"><div class="an-brand"><span class="an-logo">A</span><div>Animater<small>MAKE EVERY MOMENT FELT</small></div></div>
        ${this.navItemsHTML(env)}
        <div class="an-nav-bottom"><div class="an-pack"><span class="an-dot ${env.ready && env.jb2aRegistered !== false ? "is-ready" : ""}" ${env.jb2aRegistered === false ? `data-tooltip="${esc(env.pack)} is active, but Sequencer has no JB2A animations. See Setup."` : ""}></span><div>${esc(env.pack)}<small>${this.host.catalog().length.toLocaleString()} asset variants</small></div></div><button data-action="stop" class="an-stop">■ Stop my effects</button><small class="an-version">${env.version ? `v${esc(env.version)} · ` : ""}${esc(env.system)}${env.demo ? " · PREVIEW" : ""}</small></div>
      </aside>
      <main class="an-main">${this.isStudio() || (this.page === "flash" && (this.flashEditor?.editing || !this.host.flashScreens)) ? "" : `<header class="an-header"><div><div class="an-eyebrow">${this.page === "recipes" ? "YOUR EFFECTS, YOUR STYLE" : this.page === "finishers" ? "FINISHING BLOWS, YOUR WAY" : this.page === "flash" ? "TITLE CARDS FOR EVERY FIGHT" : "ANIMATER WORKSPACE"}</div><h1>${esc(catalogPageTitle(this.page,env))}</h1></div><div class="an-header-actions">${this.page === "recipes" ? `<button data-action="export" class="an-quiet">↗ Export</button><button data-action="import" class="an-quiet">↙ Import</button><button data-action="new" class="an-primary">+ New recipe</button>` : this.page === "finishers" ? `<button data-action="export" class="an-quiet">↗ Export</button><button data-action="import" class="an-quiet">↙ Import</button><button data-action="new-finisher" class="an-primary">+ New finisher</button>` : this.page === "builder" ? `<button data-action="cancel-builder">Back to recipes</button>` : this.page === "flash" ? this.flashEditor?.showGallery ? "" : `<button data-action="flash-export" class="an-quiet" ${this.host.flashScreens().length ? "" : "disabled"}>↗ Export</button><button data-action="flash-import" class="an-quiet">↙ Import</button><button data-action="flash-new" class="an-primary">+ New flash screen</button>` : this.catalogResetHTML()}</div></header>`}
        <div role="status" aria-live="polite" class="an-toast ${this.message ? `is-visible is-${messageTone(this.message, this.messageError)}` : ""}">${esc(this.message)}${this.message ? `<button type="button" class="an-toast-close" data-action="dismiss-message" aria-label="Dismiss message">✕</button>` : ""}</div>
        ${this.reviewBannerHTML()}
        ${env.demo ? `<div class="an-demo">DESIGN PREVIEW <span>Real installed JB2A videos. Canvas playback and game triggers require Foundry.</span></div>` : ""}
        ${this.envBannerHTML(env)}
        ${this.page === "flash" && this.host.flashScreens ? (this.flashEditor ??= new FlashEditor(this)).html() : this.dndCatalog?.isCatalogPage()?this.dndCatalog.html():this.page === SHOWCASE_PAGE ? (this.creatureShowcase ??= new CreatureShowcaseUI(this)).html() : this.page === DAMAGE_SHOWCASE_PAGE ? (this.damageShowcase ??= new DamageShowcaseUI(this)).html() :this.page === "builder" ? this.builderHTML() : this.page === NPC_PAGE ? npcAbilityCatalogHTML(this) : this.pf2ePage() === "spells" ? spellCatalogHTML(this) : abilityProfileForPage(this.pf2ePage()) ? featCatalogHTML(this, abilityProfileForPage(this.pf2ePage())) : this.pf2ePage() === "weapons" ? weaponCatalogHTML(this) : ["conditions", "effects"].includes(this.page) ? stateCatalogHTML(this) : this.page === "finishers" ? finishersPageHTML(this, recipe) : this.page === "recipes" ? this.recipesHTML(recipe) : this.page === "assets" ? this.assetsHTML(recipe) : this.page === "activity" ? this.activityHTML() : this.page === GM_RECIPES_PAGE ? this.gmRecipesHTML() : this.page === FLAGGED_PAGE ? flaggedPageHTML(this) : this.page === TOKENSHADE_PAGE ? (this.tokenshadeStudio ??= new TokenshadeStudio(this)).html() : this.setupHTML(env)}
      </main>${this.pendingImport !== null ? this.importHTML() : ""}${this.newChooser ? this.newChooserHTML() : ""}</div>`,
    );
    this.root.querySelectorAll("details[data-options-group]").forEach((e) => {
      e.open = openGroups.includes(e.dataset.optionsGroup);
    });
    // The flash stage is drawn after the page, at the editor's current time.
    this.watchActivity();
    if (this.page === TOKENSHADE_PAGE) this.tokenshadeStudio?.mount(); else this.tokenshadeStudio?.stop();
    if (this.page === "flash") this.flashEditor?.mount(); else this.flashEditor?.stop();
    this.root.querySelectorAll("audio[data-cue-volume]").forEach((audio) => {
      audio.volume = Number(audio.dataset.cueVolume);
    });
    if (focus) {
      const el = [...this.root.querySelectorAll("input,select,textarea")].find(
        (e) =>
          focus.builder
            ? e.dataset.builder === focus.builder
            : focus.search
              ? e.dataset.search === focus.search
              : e.dataset.field === focus.field &&
                e.dataset.index === focus.index &&
                e.dataset.track === focus.track,
      );
      if (el) {
        el.focus({ preventScroll: true });
        if (
          typeof focus.start === "number" &&
          el.setSelectionRange &&
          !["number", "color", "checkbox"].includes(el.type)
        )
          el.setSelectionRange(focus.start, focus.end);
      }
    }
    if (this.previewMode === "stage") this.startMotionPreview(recipe);
    for (const [selector, top] of Object.entries(scroll)) {
      const element = this.root.querySelector(selector);
      if (element) element.scrollTop = top;
    }
    this.renderedScrollKeys = scrollKeys;
    if (this.busy)
      this.root
        .querySelectorAll(
          ".an-inspector input,.an-inspector textarea,.an-inspector select,.an-builder input,.an-builder-controls button",
        )
        .forEach((el) => {
          el.disabled = true;
        });
    this.observeThumbnails();
    if (this.isStudio()) studioAfterRender(this);
    if(this.page==='assets') { this.mediaLibrary?.syncPreview(); void this.mediaLibrary?.load(); }
  }
  observeThumbnails() {
    this.thumbnails?.disconnect();
    const videos = this.root.querySelectorAll(".an-asset-thumb video");
    if (videos.length) {
      this.thumbnails = new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            if (entry.isIntersecting) {
              const video = entry.target;
              video.preload = "metadata";
              this.loadedThumbnails ??= new WeakSet();
              if(!this.loadedThumbnails.has(video)){video.load();this.loadedThumbnails.add(video);}
              this.thumbnails.unobserve(video);
            }
        },
        { root: this.root.querySelector(".an-asset-list") },
      );
      videos.forEach((v) => this.thumbnails.observe(v));
    }
  }
  stageLabel(stage) {
    if (stage.label) return stage.label;
    return stage.kind === "motion"
      ? `${stage.subject === "targets" ? "Target" : "Source"} · ${{ lunge: "Lunge", recoil: "Recoil", shake: "Shake", spin: "Spin", levitate: "Rise", pulse: "Pulse", rush: "Rush", leap: "Leap", roll: "Roll", dodge: "Dodge" }[stage.motion] ?? "Motion"}`
      : KINDS[stage.kind];
  }
  updateInspector() { return withRenderMemo(this, () => this.patchInspector()); }
  patchInspector() {
    if (this.isStudio()) return this.render();
    const inspector = this.root.querySelector(".an-inspector");
    if (!inspector) return this.render();
    this.stopEditorPreview();
    cancelAnimationFrame(this.motionFrame);
    const top = inspector.scrollTop;
    const groups = [...inspector.querySelectorAll("details[open]")].map(
      (e) => e.dataset.optionsGroup,
    );
    patchDOM(inspector, this.inspectorHTML(this.recipe()));
    for (const details of inspector.querySelectorAll("details"))
      details.open = groups.includes(details.dataset.optionsGroup);
    inspector.scrollTop = top;
    if (this.previewMode === "stage") this.startMotionPreview(this.recipe());
  }
  inspectorWidth() {
    if (this.panelWidth === undefined) {
      let stored = NaN;
      try { stored = Number(globalThis.localStorage?.getItem("animater.inspectorWidth")); } catch {}
      this.panelWidth = Number.isFinite(stored) && stored >= 300 ? stored : 380;
    }
    // A width saved in a bigger window is shown no wider than this one leaves room for
    // (62px nav, 8px splitter, 320px for the stage and timeline); the saved width is kept.
    const width = this.root?.getBoundingClientRect?.().width;
    return width ? Math.min(this.panelWidth, Math.max(300, Math.round(width - 390))) : this.panelWidth;
  }
  setInspectorWidth(px, work) {
    const max = Math.max(320, (work?.getBoundingClientRect().width ?? 1200) - 260);
    this.panelWidth = Math.round(Math.min(max, Math.max(300, px)));
    work?.style.setProperty("--an-inspector-width", `${this.panelWidth}px`);
    try { globalThis.localStorage?.setItem("animater.inspectorWidth", String(this.panelWidth)); } catch {}
  }
  onSplitterPointer(e) {
    const handle = e.target.closest?.("[data-splitter]");
    if (!handle || e.button !== 0) return;
    e.preventDefault();
    const work = handle.closest(".an-work, .an-studio"), right = work.getBoundingClientRect().right;
    handle.setPointerCapture?.(e.pointerId);
    handle.classList.add("is-active");
    const move = ev => this.setInspectorWidth(right - ev.clientX, work);
    const up = () => { handle.classList.remove("is-active"); handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", up); handle.removeEventListener("pointercancel", up); };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  }
  timelineWhen(s, r) {
    if (s.startMode) {
      const ref = r.stages.find(o => o.stageId === s.afterStage);
      const name = ref ? this.stageLabel(ref) : "previous stage";
      return s.startMode === "with" ? `with ${name}` : `after ${name}${s.startOffset > 0 ? ` +${(s.startOffset / 1000).toFixed(2)}s` : ""}`;
    }
    return s.afterStage ? "linked" : `at ${(s.delay / 1000).toFixed(2)}s`;
  }
  timelineBarHTML(r, row, index, total) {
    const pct = ms => ((ms / total) * 100).toFixed(3);
    const i = row.index, s = r.stages[i], name = this.stageLabel(s), when = this.timelineWhen(s, r), length = ((row.end - row.start) / 1000).toFixed(2);
    // A random-variant group is one stacked clip with numbered tabs on top: click one to edit it, + adds another.
    const members = variantMembers(r.stages, s.variantGroup), deck = members.length > 1;
    const tabs = deck ? `<div class="an-tl-variant-tabs" style="left:${pct(row.start)}%;width:${pct(row.end - row.start)}%" role="tablist" aria-label="Random variants">${members.map((m, n) => { const at = r.stages.indexOf(m); return `<button role="tab" data-action="variant-pick" data-variant-pick="${at}" class="${m === s ? "is-on" : ""}" aria-selected="${m === s}" data-tooltip="Variant ${n + 1}: ${esc(this.stageLabel(m))}">${n + 1}</button>`; }).join("")}<button data-action="variant-add" data-variant-add="timeline" data-variant-pick="${i}" data-tooltip="Add a random variant" aria-label="Add a random variant">+</button></div>` : "";
    return `${tabs}<div class="an-tl-bar kind-${esc(s.kind)}${deck ? " is-deck" : ""}${deck && members.includes(r.stages[index]) || i === index ? " is-selected" : ""}" data-tl-bar="${i}" data-stage-drag="${i}" tabindex="0" role="slider" aria-label="${esc(name)}: start time" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${row.start}" aria-valuetext="${esc(when)}, ${length} seconds" data-tooltip="${esc(name)} · ${esc(when)} · ${length}s" style="left:${pct(row.start)}%;width:${pct(row.end - row.start)}%"><span class="an-tl-bar-label">${deck ? `🎲 ${esc(name.replace(/ · variant \d+$/, ""))}` : esc(name)}</span><small class="an-tl-bar-when">${esc(when)}</small>${s.kind === "motion" && s.motion === "path" ? keyframeDiamondsHTML(s, i, i === index ? this.selectedKeyframe(s) : -1) : ""}<span class="an-tl-resize" data-tl-resize="${i}" data-tooltip="Drag to change length"></span></div>`;
  }
  // The selected keyframe of a path stage, kept inside its keyframe list.
  selectedKeyframe(s) { return Math.max(0, Math.min(keyframesOf(s).length - 1, this.keyframeIndex ?? 0)); }
  // Diamonds: click selects a keyframe, dragging an inner one retimes it inside its neighbours.
  dragKeyframeTime(diamond, e) {
    e.preventDefault(); e.stopPropagation();
    const stageIndex = Number(diamond.dataset.kfStage), index = Number(diamond.dataset.kfDiamond), bar = diamond.closest("[data-tl-bar]");
    this.stageIndex = stageIndex; this.keyframeIndex = index; this.keyframeFocus = true;
    const kfs = keyframesOf(this.recipe()?.stages[stageIndex]);
    if (index === 0 || index === kfs.length - 1 || !bar) { this.render(); return; }
    const rect = bar.getBoundingClientRect(), span = Number(diamond.parentElement?.dataset.kfSpan) || 1;
    let at = kfs[index].at, moved = false;
    const move = (ev) => { moved = true; at = Math.min(1, Math.max(0, (ev.clientX - rect.left) / Math.max(1, rect.width) / span)); diamond.style.left = `${(at * span * 100).toFixed(2)}%`; };
    const up = () => {
      diamond.removeEventListener("pointermove", move); diamond.removeEventListener("pointerup", up); diamond.removeEventListener("pointercancel", up);
      const s = moved ? this.edit()?.stages[stageIndex] : null;
      if (s) { s.keyframes = moveKeyframeTime(normalizeKeyframes(s.keyframes), index, at); this.message = "Keyframe retimed. Save to apply."; }
      this.render();
    };
    diamond.setPointerCapture?.(e.pointerId);
    diamond.addEventListener("pointermove", move); diamond.addEventListener("pointerup", up); diamond.addEventListener("pointercancel", up);
  }
  timelineX(total, ms) { return `calc(var(--tl-label) + (100% - var(--tl-label)) * ${Math.max(0, Math.min(1, ms / total))})`; }
  onTimelinePointer(e) {
    if (e.target.closest?.(".an-tl-variant-tabs")) return;
    const diamond = e.target.closest?.("[data-kf-diamond]");
    if (diamond && !this.busy && e.button === 0) { this.dragKeyframeTime(diamond, e); return; }
    const bar = e.target.closest?.("[data-tl-bar]");
    if (!bar || this.busy || e.button !== 0) return;
    e.preventDefault();
    const i = Number(bar.dataset.tlBar), resize = !!e.target.closest("[data-tl-resize]");
    const r = this.recipe(), tl = bar.closest(".an-tl"), total = Number(tl.dataset.tlTotal);
    const msPerPx = total / Math.max(1, bar.parentElement.getBoundingClientRect().width);
    const layout = timelineLayout(r), row = layout.rows[i];
    const others = layout.rows.filter(o => o.index !== i).map(o => ({ stageId: o.stageId, start: o.start, end: o.end, name: this.stageLabel(r.stages[o.index]) }));
    if (this.isStudio()) others.push({ stageId: "__playhead", start: this.studioTime ?? 0, end: this.studioTime ?? 0, name: "playhead" });
    const playheadSnap = (ms) => this.isStudio() && Math.abs(ms - (this.studioTime ?? 0)) <= 10 * msPerPx ? this.studioTime ?? 0 : null;
    const guide = tl.querySelector("[data-tl-guide]"), x0 = e.clientX;
    const linkRef = r.stages[i].startRef ?? r.stages[i].afterStage, linkedTo = linkRef ? this.stageLabel(r.stages.find(o => o.stageId === linkRef) ?? {}) : "";
    let result = null;
    bar.setPointerCapture?.(e.pointerId);
    bar.classList.add("is-moving");
    const show = (ms, text) => { guide.hidden = false; guide.style.left = this.timelineX(total, ms); guide.querySelector("span").textContent = text; };
    const move = ev => {
      const dms = (ev.clientX - x0) * msPerPx;
      if (Math.abs(ev.clientX - x0) < 3 && !result) return;
      if (resize) {
        // The clip draws repeats and per-target timing too; only the stage's own length changes.
        const extra = Math.max(0, row.end - row.start - (r.stages[i].duration ?? 0));
        const end = ev.altKey ? null : playheadSnap(row.end + dms);
        const duration = Math.max(100, end !== null && end - extra > row.start ? end - row.start - extra : Math.round((row.end - row.start - extra + dms) / 50) * 50);
        bar.style.width = `${((duration + extra) / total) * 100}%`;
        result = { duration };
        show(row.start + duration + extra, `${(duration / 1000).toFixed(2)}s long${extra ? " each" : ""}`);
        return;
      }
      let ms = Math.max(0, row.start + dms);
      let snap = ev.altKey ? null : snapStart(ms, others, 10 * msPerPx);
      ms = snap ? snap.at : Math.round(ms / 50) * 50;
      const onPlayhead = snap?.ref === "__playhead";
      if (onPlayhead) snap = null;
      bar.style.left = `${(ms / total) * 100}%`;
      result = { ms, snap, unlink: ev.altKey };
      const ref = snap && others.find(o => o.stageId === snap.ref);
      // A linked clip keeps its link and only shifts its offset; Alt unlinks it.
      const keeps = !snap && !ev.altKey && linkedTo;
      show(ms, snap ? `${snap.mode === "with" ? "Starts with" : "Starts after"} ${ref.name}` : keeps ? `Still linked to ${linkedTo} · ${signedSeconds(ms - row.start)} (Alt unlinks)` : onPlayhead ? `Starts at playhead ${(ms / 1000).toFixed(2)}s` : `Starts at ${(ms / 1000).toFixed(2)}s`);
    };
    const up = ev => {
      bar.releasePointerCapture?.(ev.pointerId);
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", up);
      bar.removeEventListener("pointercancel", up);
      guide.hidden = true;
      if (this.stageIndex !== i) { this.keyframeIndex = 0; this.keyframeFocus = false; }
      this.stageIndex = i;
      if (result && ev.type === "pointerup") this.applyTimelineEdit(i, result);
      else this.render();
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up);
    bar.addEventListener("pointercancel", up);
  }
  applyTimelineEdit(i, result) {
    this.stopEditorPreview();
    const r = this.edit();
    if (!r) return;
    const s = r.stages[i], snapshot = clone(r.stages), was = timelineLayout(r).rows[i]?.start ?? 0;
    if (result.duration) s.duration = result.duration;
    else if (result.snap) { s.startMode = result.snap.mode; s.startRef = result.snap.ref; s.startOffset = 0; }
    else if (!result.unlink && (s.startMode || s.afterStage)) {
      // Moved but still linked: shift the link's offset by how far it moved. "After" with a gap of
      // 0 or more stays "After"; anything else becomes a custom link with a signed offset.
      const offset = Math.round((Number(s.startOffset) || 0) + result.ms - was), ref = s.startRef ?? s.afterStage;
      if (s.startMode === "after" && offset >= 0) s.startOffset = offset;
      else {
        const anchor = s.startMode === "with" ? "start" : s.startMode === "after" ? "end" : s.timingAnchor ?? "end";
        delete s.startMode; delete s.startRef;
        Object.assign(s, { afterStage: ref, timingAnchor: anchor, startOffset: offset });
      }
    }
    else { delete s.startMode; delete s.startRef; s.afterStage = ""; s.delay = Math.round(result.ms); }
    linkStartModes(r.stages);
    try { timedStages(r, 0); this.message = "Timeline updated. Save recipe to apply."; }
    catch { r.stages = snapshot; this.message = "Those stages would wait on each other. Choose a stage that starts earlier."; }
    this.render();
  }
  nudgeTimeline(bar, e) {
    if ((e.key === "Enter" || e.key === " ") && !this.busy) { e.preventDefault(); this.stageIndex = Number(bar.dataset.tlBar); this.keyframeIndex = 0; this.keyframeFocus = false; this.render(); this.root.querySelector(`[data-tl-bar="${this.stageIndex}"]`)?.focus(); return true; }
    if (!["ArrowLeft", "ArrowRight"].includes(e.key) || this.busy) return false;
    e.preventDefault();
    const i = Number(bar.dataset.tlBar), row = timelineLayout(this.recipe()).rows[i];
    const step = (e.shiftKey ? 500 : 50) * (e.key === "ArrowLeft" ? -1 : 1);
    if (e.altKey) this.applyTimelineEdit(i, { duration: Math.max(100, (this.recipe().stages[i].duration ?? row.end - row.start) + step) });
    else this.applyTimelineEdit(i, { ms: Math.max(0, row.start + step) });
    this.root.querySelector(`[data-tl-bar="${i}"]`)?.focus();
    return true;
  }
  stageStartLabel(stage, recipe) {
    if (stage.startMode) {
      const ref = stage.startRef ? recipe.stages.findIndex(o => o.stageId === stage.startRef) + 1 : 0;
      const target = ref ? String(ref) : "↑";
      const gap = stage.startMode === "after" && stage.startOffset > 0 ? ` +${stage.startOffset}ms` : "";
      return `${stage.startMode} ${target}${gap}`;
    }
    if (!stage.afterStage) return `${stage.delay}ms`;
    const resolved = sampleRecipe(recipe).stages.find(
      (s) => s.stageId === stage.stageId,
    );
    return `↳ ${resolved.delay}ms`;
  }
  syncPreviewTokens({ clear = false } = {}) {
    if (this.busy || !["recipes", "finishers", "builder", "spells", "feats", "actions", "features", "weapons", "items", "conditions", "effects", NPC_PAGE].includes(this.page))
      return;
    const scene = this.root.querySelector("[data-recipe-scene]");
    if (!scene) return;
    const tokens = clear ? {} : (this.host.previewTokens?.() ?? {});
    if (scene.dataset.previewTokens === JSON.stringify(tokens)) return;
    const recipe = this.recipe();
    if (!recipe) return;
    this.stopEditorPreview();
    patchDOM(scene.parentElement, this.recipePreviewHTML(recipe, tokens));
    const progress = this.root.querySelector("[data-recipe-progress]");
    if (progress) progress.value = 0;
    const time = this.root.querySelector("[data-preview-time]");
    if (time)
      time.textContent = `0.0 / ${(this.previewDuration(recipe) / 1000).toFixed(1)}s`;
    const status = this.root.querySelector("[data-preview-status]");
    if (status) status.textContent = "Ready · canvas tokens updated";
  }
  recipePreviewHTML(recipe, tokens = this.host.previewTokens?.() ?? {}) {
    recipe = previewRecipeSounds(previewVariants(recipe, this.stageIndex), this.host.soundCatalog?.());
    if (
      recipe.stages.every(
        (s) =>
          !["motion", "sprite", "sound", "teleport"].includes(s.kind) && !OPTIONAL_FX_KINDS.has(s.kind) && !s.assets.length,
      )
    )
      return `<div class="an-preview-empty" data-recipe-scene data-preview-tokens="${esc(JSON.stringify(tokens))}" data-preview-grid-distance="${Number(tokens.gridDistance) || 5}" aria-label="Unconfigured recipe preview">◇<small>Choose an asset or token motion to begin</small></div>`;
    const chain = chainPreview(recipe, tokens);
    if (chain) return this.chainPreviewHTML(chain, tokens);
    const filterPrefix = `an-tint-${uuid()}`;
    const tokenHTML = (subject, fallback, icon) => {
      const token = tokens[subject];
      return this.previewActorHTML({ subject, token, name: fallback, icon });
    };
    const catalog = this.host.catalog();
    return `<div class="an-recipe-scene ${recipe.lifecycle === "document" ? "is-state-preview" : ""}" data-recipe-scene data-preview-tokens="${esc(JSON.stringify(tokens))}" data-preview-grid-distance="${Number(tokens.gridDistance) || 5}" aria-label="Full recipe composition preview"><span class="an-grid-key" aria-hidden="true">1 square · ${Number(tokens.gridDistance) || 5} ft</span>${recipe.stages
      .map((s, index) => {
        s = { ...s, ...normalizeOptions(s) };
        const filterId = `${filterPrefix}-${index}`;
        const rgb = [1, 3, 5].map(
          (offset) => parseInt(s.tint.slice(offset, offset + 2), 16) / 255,
        );
        const tintFilter = s.tintEnabled
          ? `<svg class="an-tint-filter" aria-hidden="true"><defs><filter id="${filterId}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${rgb[0]} 0 0 0 0 0 ${rgb[1]} 0 0 0 0 0 ${rgb[2]} 0 0 0 0 0 1 0"/></filter></defs></svg>`
          : "";
        if (s.kind === "motion") return "";
        // A reach drawn by Tokenshade is a shader on the canvas: never its unused clip here.
        if (s.kind === "aura" && s.auraRadius > 0 && recipe.stages[reachStageOf(recipe)]?.areaLook === "tokenshade") return "";
        // A teleport has no art of its own: while it plays, the mover's portrait is gone (styles: an-teleport-layer).
        if (s.kind === "teleport") return `<div hidden class="an-recipe-layer an-teleport-layer" data-layer-stage="${index}" data-teleport="${teleportPlan(recipe)?.who === "target" ? "targets" : "source"}"></div>`;
        if(OPTIONAL_FX_KINDS.has(s.kind))return this.optionalFxPreviewHTML(s, s.index ?? index);
        if (s.kind === "sound")
          return s.skipSound
            ? ""
            : `<audio preload="auto" src="${esc(this.host.mediaURL?.(s.soundFile) ?? s.soundFile)}" data-preview-stage="${index}"></audio>`;
        const key = resolveAsset(s, catalog);
        const media = mediaForReference(catalog, key);
        const file = media?.file;
        const placement =
          s.kind === "travel"
            ? "travel"
            : s.kind === "impact" ||
                s.kind === "template" ||
                s.subject === "targets"
              ? "targets"
              : s.kind === "overlay"
                ? "overlay"
                : "source";
        if (s.kind === "sprite") {
          const token = tokens[s.subject ?? "source"];
          return Array.from(
            { length: s.copies ?? 1 },
            (_, copy) =>
              `<div hidden class="an-recipe-layer an-copy-layer is-${placement}" data-layer-stage="${index}" data-copy="${copy}" data-tint-filter="${filterId}">${copy === 0 ? tintFilter : ""}<div class="an-copy-art">${token?.img ? `<img src="${esc(token.img)}" alt="Token copy">` : "✦"}</div></div>`,
          ).join("");
        }
        return `<div hidden class="an-recipe-layer is-${placement} ${file ? "" : "is-unavailable"}" data-layer-stage="${index}" data-tint-filter="${filterId}" data-preview-template="${esc(JSON.stringify(media?.template ?? null))}" data-media-width="${media?.width ?? 0}" data-media-height="${media?.height ?? 0}" style="--stage-scale:${s.kind === "travel" ? 1 : s.scale};opacity:${s.opacity};z-index:${s.below ? 1 : 3}" ${file ? "" : 'aria-label="Missing asset"'}>${tintFilter}${file ? this.visualMediaHTML(file,`data-preview-stage="${index}" aria-label="Stage ${index + 1}: ${esc(this.stageLabel(s))}"`) : "Missing asset"}</div>`;
      })
      .join(
        "",
      )}${tokenHTML("source", recipe.lifecycle === "document" ? "Affected token" : "Source", "✦")}${recipe.lifecycle === "document" ? "" : tokenHTML("targets", "Target", "◇")}<span class="an-preview-label">${recipe.lifecycle === "document" ? "SUSTAINED LOOP · SAMPLE" : "FULL RECIPE · COMPOSITION"}</span><span class="an-preview-idle" data-preview-idle>${recipe.lifecycle === "document" ? "Preview on affected token" : "Play every stage together"}</span></div>`;
  }
  previewDuration(recipe) {
    recipe = previewRecipeSounds(recipe, this.host.soundCatalog?.());
    return recipeDuration(
      chainPreview(recipe, this.host.previewTokens?.() ?? {})?.recipe ?? recipe,
    );
  }
  // Small looping thumbnail of the chosen visual asset (paused off-screen by the browser).
  assetThumbHTML(file) {
    if (!file) return '<span class="an-asset-thumb-mini is-empty" aria-hidden="true">◇</span>';
    return `<span class="an-asset-thumb-mini" aria-hidden="true">${this.visualMediaHTML(file, 'autoplay preload="metadata" data-asset-thumb')}</span>`;
  }
  visualMediaHTML(file, attributes='') {
    const url=esc(this.host.mediaURL?.(file)??file);
    return mediaType(file)==='image'?`<img src="${url}" alt="Effect artwork" ${attributes}>`:`<video muted playsinline loop preload="auto" src="${url}" ${attributes}></video>`;
  }
  // `left` (a CSS length) places it exactly instead of `x` (a percentage of the scene's width).
  previewActorHTML({ subject, token, name, icon, x, y, id, targetIndex, left }) {
    const dimension = (value, fallback = 1) =>
      Number.isFinite(Number(value)) && Number(value) > 0
        ? Number(value)
        : fallback;
    const width = dimension(token?.width) * 55;
    const height = dimension(token?.height) * 55;
    const spriteWidth = dimension(token?.spriteWidth, width / 55) * 55;
    const spriteHeight = dimension(token?.spriteHeight, height / 55) * 55;
    const sx = token?.textureScaleX < 0 ? -1 : 1;
    const sy = token?.textureScaleY < 0 ? -1 : 1;
    const rotation = Number(token?.rotation) || 0;
    const top =
      y === undefined
        ? `calc(45% + 27px - ${height / 2}px)`
        : `calc(${y}% - ${height / 2}px)`;
    const style = `width:${width}px;margin-left:${-width / 2}px;top:${top}${left ? `;left:${left}` : x === undefined ? "" : `;left:${x}%`}`;
    const art = token?.img
      ? `<img src="${esc(token.img)}" alt="${esc(token.name ?? name)}" style="position:absolute;left:50%;top:50%;width:${spriteWidth}px;height:${spriteHeight}px;max-width:none;max-height:none;transform:translate(-50%,-50%) rotate(${rotation}deg) scale(${sx},${sy})">`
      : icon;
    return `<div class="an-recipe-actor is-${subject}" style="${style}"><div class="an-recipe-token" style="position:relative;width:${width}px;height:${height}px" data-preview-token="${subject}" ${id ? `data-preview-actor="${esc(id)}"` : ""} ${targetIndex === undefined ? "" : `data-target-index="${targetIndex}"`}><span class="an-preview-token-art">${art}</span></div><small>${esc(token?.name ?? name)}</small></div>`;
  }
  chainPreviewHTML(chain, tokens) {
    const catalog = this.host.catalog();
    const filterPrefix = `an-chain-${Math.random().toString(36).slice(2, 9)}`;
    const actors = chain.actors
      .map((a) =>
        this.previewActorHTML({
          ...a,
          icon: a.subject === "source" ? "✦" : "◇",
        }),
      )
      .join("");
    const layers = chain.recipe.playbackPlan
      .map((s, planIndex) => {
        s = { ...s, ...normalizeOptions(s) };
        if (s.kind === "motion") return "";
        if (s.kind === "teleport") return `<div hidden class="an-recipe-layer an-teleport-layer" data-layer-stage="${s.index}" data-preview-plan="${planIndex}" data-teleport="${teleportPlan(chain.recipe)?.who === "target" ? "targets" : "source"}"></div>`;
        if(OPTIONAL_FX_KINDS.has(s.kind))return this.optionalFxPreviewHTML(s, s.index);
        if (s.kind === "sound")
          return s.skipSound
            ? ""
            : `<audio preload="auto" src="${esc(this.host.mediaURL?.(s.soundFile) ?? s.soundFile)}" data-preview-stage="${s.index}" data-preview-plan="${planIndex}"></audio>`;
        const key = resolveAsset(s, catalog),
          media = mediaForReference(catalog,key),
          file = media?.file;
        const destination =
          chain.actors.find((a) => a.id === s.destination?.id) ??
          chain.actors[s.kind === "template" ? 1 : 0];
        const from = ["travel", "projectile"].includes(s.kind)
            ? s.origin.id
            : "source",
          to = ["travel", "projectile"].includes(s.kind)
            ? s.endpoint.id
            : destination.id;
        const filterId = `${filterPrefix}-${planIndex}`;
        const rgb = [1, 3, 5].map(
          (offset) => parseInt(s.tint.slice(offset, offset + 2), 16) / 255,
        );
        const tintFilter = s.tintEnabled
          ? `<svg class="an-tint-filter" aria-hidden="true"><defs><filter id="${filterId}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${rgb[0]} 0 0 0 0 0 ${rgb[1]} 0 0 0 0 0 ${rgb[2]} 0 0 0 0 0 1 0"/></filter></defs></svg>`
          : "";
        return `<div hidden class="an-recipe-layer ${s.kind === "travel" ? "is-travel" : ""} ${s.kind === "sprite" ? "an-copy-layer" : ""} ${file || s.kind === "sprite" ? "" : "is-unavailable"}" data-layer-stage="${s.index}" data-preview-plan="${planIndex}" data-target-index="${s.targetIndex}" data-preview-from="${from}" data-preview-to="${to}" data-copy="0" data-tint-filter="${filterId}" data-preview-template="${esc(JSON.stringify(media?.template ?? null))}" data-media-width="${media?.width ?? 0}" data-media-height="${media?.height ?? 0}" style="left:${destination.left ?? `${destination.x}%`};top:${destination.y}%">${tintFilter}${s.kind === "sprite" ? `<div class="an-copy-art">${destination.token?.img ? `<img src="${esc(destination.token.img)}" alt="Token copy">` : "✦"}</div>` : file ? this.visualMediaHTML(file,`data-preview-stage="${s.index}" data-preview-plan="${planIndex}" aria-label="Stage ${s.index + 1}: ${esc(s.label || this.stageLabel(s))}, target ${s.targetIndex + 1}"`) : "Missing asset"}</div>`;
      })
      .join("");
    return `<div class="an-recipe-scene an-chain-scene" style="--an-grid:${Number(chain.grid) || 55}px" data-recipe-scene data-chain-preview data-preview-width="${chain.width}" data-preview-height="${chain.height}" data-preview-tokens="${esc(JSON.stringify(tokens))}" data-preview-grid-distance="${Number(tokens.gridDistance) || 5}" aria-label="Full recipe composition preview"><span class="an-grid-key" aria-hidden="true">1 square · ${Number(tokens.gridDistance) || 5} ft</span>${moveConeHTML(chain)}${layers}${actors}<span class="an-preview-label">FULL RECIPE · ${hasChain(chain.recipe) ? "CHAIN" : chain.recipe.previewArea?.type === "line" ? "LINE" : chain.recipe.previewArea?.type === "cone" ? "CONE" : chain.recipe.stages.some(isPathMotion) ? "MOTION" : chain.moveCone ? (chain.moveCone.pull ? "PULL" : "PUSH") : "VOLLEY"}</span><span class="an-preview-idle" data-preview-idle>${esc(chain.note)}</span></div>`;
  }
  updatePlayback(frame) {
    if (this.isStudio()) studioFrame(this, frame);
    const stages = this.root.querySelector("[data-stage-drag]") ? this.recipe()?.stages ?? [] : [];
    this.root.querySelectorAll("[data-stage-drag]").forEach((el) => {
      const state = frame.stages[Number(el.dataset.stageDrag)].state;
      el.classList.toggle("is-playing", state === "playing");
      el.classList.toggle("is-done", state === "done");
      el.dataset.playback = state;
      const button = el.querySelector('[data-action="stage"]');
      button?.setAttribute(
        "aria-label",
        `Stage ${Number(el.dataset.stageDrag) + 1}: ${this.stageLabel(stages[Number(el.dataset.stageDrag)])}, ${state}`,
      );
    });
    const progress = this.root.querySelector("[data-recipe-progress]");
    if (progress) {
      progress.max = frame.duration || 1;
      progress.value = frame.time;
    }
    const head = this.root.querySelector("[data-tl-playhead]"), tl = this.root.querySelector(".an-tl");
    if (head && tl) { head.hidden = false; head.style.left = this.timelineX(Number(tl.dataset.tlTotal), frame.time); }
    const time = this.root.querySelector("[data-preview-time]");
    if (time)
      time.textContent = `${(frame.time / 1000).toFixed(1)} / ${(frame.duration / 1000).toFixed(1)}s`;
    const active = frame.stages
      .filter((s) => s.state === "playing")
      .map((s) => s.index + 1);
    const signature = active.join(",");
    if (signature !== this.playingStages) {
      this.playingStages = signature;
      const timeline = this.root.querySelector(".an-timeline");
      const step = this.root.querySelector(
        `[data-stage-drag="${active.at(-1) - 1}"]`,
      );
      if (timeline && step) {
        const bounds = timeline.getBoundingClientRect();
        const rect = step.getBoundingClientRect();
        if (rect.right > bounds.right)
          timeline.scrollLeft += rect.right - bounds.right;
        else if (rect.left < bounds.left)
          timeline.scrollLeft -= bounds.left - rect.left;
      }
    }
    let label = this.isStudio() && !this.studioPlaying
      ? active.length
        ? `At playhead: stage${active.length > 1 ? "s" : ""} ${active.join(" + ")}`
        : "Nothing plays at the playhead"
      : frame.complete
      ? "Recipe complete"
      : active.length
        ? `Playing stage${active.length > 1 ? "s" : ""} ${active.join(" + ")}`
        : "Waiting for next stage";
    if (this.root.querySelector("[data-recipe-scene]")?.dataset.mediaError)
      label += " · media unavailable";
    if(this.root.querySelector('[data-recipe-scene]')?.dataset.fxError)label+=' · token filter preview unavailable; use Local preview';
    const status = this.root.querySelector("[data-preview-status]");
    if (status && status.textContent !== label) status.textContent = label;
    this.root.querySelectorAll("[data-layer-stage]").forEach((el) => {
      // Per-target layers belong to RecipePreview's native instance clock.
      if (el.dataset.previewPlan !== undefined) return;
      el.hidden =
        frame.stages[Number(el.dataset.layerStage)].state !== "playing";
    });
  }
  stopEditorPreview() {
    this.root.querySelectorAll("audio").forEach((audio) => audio.pause());
    this.previewSerial++;
    this.playingStages = "";
    this.previewRun?.stop();
    this.previewRun = null;
    const button = this.root.querySelector('[data-action="recipe-preview"]');
    if (button) button.textContent = "▶ Preview recipe";
    const idle = this.root.querySelector("[data-preview-idle]");
    if (idle) idle.hidden = false;
    this.root.querySelectorAll("[data-stage-drag]").forEach((el) => {
      el.classList.remove("is-playing", "is-done");
      delete el.dataset.playback;
      el.querySelector('[data-action="stage"]')?.removeAttribute("aria-label");
    });
    this.studioPlaying = false;
    const play = this.root.querySelector('[data-action="studio-play"]');
    if (play) { play.textContent = "▶"; play.classList.remove("is-active"); play.setAttribute("aria-label", "Play"); }
    const head = this.root.querySelector("[data-tl-playhead]");
    if (head && !this.isStudio()) head.hidden = true;
  }
  async playEditorPreview() {
    if (this.previewRun) {
      this.stopEditorPreview();
      const status = this.root.querySelector("[data-preview-status]");
      if (status) status.textContent = "Preview stopped";
      return;
    }
    const recipe = previewRecipeSounds(
      {
        ...validateRecipe(this.recipe()),
        previewDistance:
          this.page === "builder" ? (this.builder.previewDistance ?? 3) : 3,
      },
      this.host.soundCatalog?.(),
    );
    this.previewMode = "recipe";
    this.render();
    const serial = this.previewSerial;
    const button = this.root.querySelector('[data-action="recipe-preview"]');
    button.textContent = "■ Stop preview";
    this.root.querySelector("[data-preview-idle]").hidden = true;
    this.root.querySelector("[data-preview-status]").textContent =
      "Loading recipe assets…";
    const run = new RecipePreview(
      this.root.querySelector("[data-recipe-scene]"),
      previewVariants(recipe, this.stageIndex),
      (frame) => this.updatePlayback(frame),
      {tokenFx:this.host.createTokenFxPreview,sceneFx:this.host.createSceneFxPreview},
    );
    this.previewRun = run;
    const complete = await run.play();
    if (serial !== this.previewSerial) return;
    this.previewRun = null;
    run.stop();
    button.textContent = "↻ Replay recipe";
    if (!complete)
      this.root.querySelector("[data-preview-status]").textContent =
        "Preview stopped";
  }
  clearStageDrag() {
    this.stageDrag = null;
    this.root
      .querySelectorAll(".is-dragging,.is-drop-target")
      .forEach((el) => el.classList.remove("is-dragging", "is-drop-target"));
  }
  moveStage(from, to) {
    const current = this.recipe();
    if (from === to || from < 0 || to < 0 || to >= current.stages.length)
      return;
    const r = this.edit();
    r.stages = moveRow(r.stages, from, to);
    this.stageIndex = to;
    this.message =
      "Stage moved in the list. Timing is unchanged. Save recipe to apply.";
    this.clearStageDrag();
    this.render();
    this.root
      .querySelector(`[data-action="stage"][data-index="${to}"]`)
      ?.focus();
  }
  startMotionPreview(recipe) {
    const demo = this.root.querySelector("[data-motion-demo]");
    if (
      !demo ||
      !recipe ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const stage =
      recipe.stages[Math.min(this.stageIndex, recipe.stages.length - 1)];
    const target = this.root.querySelector(".an-demo-target");
    demo.style.transform = "";
    const a = demo.getBoundingClientRect(), b = target.getBoundingClientRect();
    const source = { center: { x: a.x + a.width / 2, y: a.y + a.height / 2 }, w: a.width, h: a.height };
    const foe = { center: { x: b.x + b.width / 2, y: b.y + b.height / 2 }, w: b.width, h: b.height };
    const direction = motionDirection(source, source, foe, stage.motion, 55);
    const previewStage = isPathMotion(stage) && stage.motionRange === "distance" ? { ...stage, distance: Math.min(stage.distance, 1.2) } : stage;
    const start = performance.now();
    const tick = (time) => {
      if (!demo.isConnected) return;
      const pose = motionPose(
        previewStage,
        ((time - start) % (stage.duration + 650)) / stage.duration,
        direction,
        isPathMotion(stage) ? 55 : 85,
      );
      demo.style.transform = poseTransform(pose);
      demo.style.opacity = pose.alpha ?? "";
      this.motionFrame = requestAnimationFrame(tick);
    };
    this.motionFrame = requestAnimationFrame(tick);
  }
  recipesHTML(recipe) {
    const all = this.listedRecipes().filter((r) => !r.finisher);
    const categories = ["All", ...new Set(all.map((r) => r.category))];
    const filtered = all.filter(
      (r) =>
        (this.category === "All" || r.category === this.category) &&
        `${r.name} ${r.match} ${r.category}`
          .toLowerCase()
          .includes(this.search.toLowerCase()),
    );
    if (this.studio && recipe) return studioHTML(this, recipe);
    return `<div class="an-work is-library"><section class="an-library"><div class="an-search"><span>⌕</span><input aria-label="Search recipes" data-search="recipes" placeholder="Search spells, weapons, or recipes…" value="${esc(this.search)}"><kbd>/</kbd></div>
      <div class="an-chips" role="group" aria-label="Recipe categories">${categories.map((c) => `<button data-action="category" data-category="${esc(c)}" class="${c === this.category ? "is-active" : ""}">${esc(c)}</button>`).join("")}</div>
      <div class="an-section-title"><span>${filtered.length} recipe${filtered.length === 1 ? "" : "s"}</span><small>Open a recipe to edit it in the studio</small></div>
      <div class="an-grid">${
        filtered
          .map(
            (
              r,
            ) => `<button data-action="select" data-id="${esc(r.id)}" class="an-card ${r.id === this.selected ? "is-selected" : ""}" style="--effect:${esc(r.color)}" aria-pressed="${r.id === this.selected}">
        <div class="an-art"><div class="an-orbit"></div><span>${icons[r.category] ?? "◎"}</span><small>${esc(r.category)}</small></div><div class="an-card-body"><h2>${esc(r.name)}${this.dirty.has(r.id) ? " <sup>•</sup>" : ""}</h2><p>${esc(r.description)}</p><div class="an-card-meta"><span>${r.stages.length} stage${r.stages.length === 1 ? "" : "s"}</span><span>${r.enabled ? esc(EVENTS[r.trigger]) : "Disabled"}</span></div>${this.lastingLabel(r) ? `<div class="an-lasting-badge" data-tooltip="Plays for as long as the ${esc(this.lastingLabel(r).toLowerCase())} is on a token">◷ ${esc(this.lastingLabel(r))} · stays while on token</div>` : ""}${this.linkNote(r)?.warn ? `<div class="an-readiness is-missing"><span>⚠</span> Won't play: ${esc(this.linkNote(r).short.toLowerCase())}</div>` : `<div class="an-readiness ${this.status(r) !== "Ready to play" ? "is-missing" : ""}"><span>●</span> ${this.status(r)}</div>`}${this.linkNoteHTML(r)}${this.approvalBadgeHTML(r)}</div></button>`,
          )
          .join("") ||
        `<div class="an-empty">No recipes found.<small>Try another search or create your own.</small></div>`
      }</div>
      ${this.playerReviewHTML()}
      <div class="an-tip"><span>✧</span><div><b>A little choreography goes a long way.</b><p>Start with a source cue. Add travel. Finish with impact.</p></div></div></section>
      </div>`;
  }
  // Condition and effect recipes last while their condition is on a token; they are named as such everywhere.
  lastingLabel(r) {
    if (r?.lifecycle !== "document") return "";
    const kind = catalogStateEntry(r.stateEntry)?.kind;
    return kind === "condition" ? "Condition" : kind === "effect" ? "Effect" : "Condition / effect";
  }
  // Teleport: who moves to the spot the one who cast clicks, how far, or next to the caster.
  teleportAssetHTML(r, field, label) {
    const catalog = this.host.catalog?.() ?? [];
    const fallback = field === 'teleportOut' ? TELEPORT_STYLES.blue.out : TELEPORT_STYLES.blue.in;
    const reference = r[field] || fallback;
    const key = reference === 'none' ? null : resolveAsset({ kind: 'cast', assets: [reference] }, catalog);
    const file = key ? mediaForReference(catalog, key)?.file : null;
    return `<div class="an-teleport-asset"><label>${label}<button class="an-asset-picker" data-action="browse-teleport" data-field="${field}" aria-label="Choose ${label.toLowerCase()}">${this.assetThumbHTML(file)}<span class="an-asset-picker-text">${esc(reference === 'none' ? 'No effect' : key ?? reference)}<span>${reference !== 'none' && !file ? 'Preview unavailable · ' : ''}Browse ↗</span></span></button></label><div class="an-teleport-asset-actions"><button class="an-quiet" data-action="teleport-asset-default" data-field="${field}" ${r[field] ? '' : 'disabled'}>Default blue mist</button><button class="an-quiet" data-action="teleport-asset-none" data-field="${field}" ${reference === 'none' ? 'disabled' : ''}>No effect</button></div></div>`;
  }
  teleportHTML(r) {
    const plan = teleportPlan(r), mode = r.teleport ?? plan?.who ?? "none";
    const known = r.teleport === undefined && plan ? " (on for this spell)" : "";
    const catalog = this.host.catalog?.() ?? [], style = teleportStyle(r);
    const styleOptions = Object.entries(TELEPORT_STYLES).map(([key, value]) => {
      const visual = teleportVisuals({ teleportOut: value.out, teleportIn: value.in }, catalog);
      const available = key === 'blue' || key === 'none' || visual.out && visual.in;
      return `<option value="${key}" ${style === key ? 'selected' : ''} ${available ? '' : 'disabled'}>${value.label}${available ? '' : ' (not installed)'}</option>`;
    }).join('');
    const look = `<label>Teleport look<select data-field="teleportStyle">${styleOptions}${style === 'custom' ? '<option value="custom" selected disabled>Custom effects (choose below)</option>' : ''}</select></label>${this.teleportAssetHTML(r, 'teleportOut', 'Departure effect')}${this.teleportAssetHTML(r, 'teleportIn', 'Arrival effect')}<p class="an-hint">Browse to preview and choose each effect from Assets, or use your own media file. These cues play at the departure and arrival spots, in addition to the recipe's stages.</p><div class="an-field-row"><label>Effect size (× token width)<input type="number" min="0.1" max="5" step="0.1" data-field="teleportScale" value="${r.teleportScale ?? 1.8}"></label><label>Effect tint (optional)<input data-field="teleportTint" placeholder="#aa88ff" value="${esc(r.teleportTint ?? '')}" pattern="#[0-9a-fA-F]{6}"></label><label class="an-check" title="Both effects play under the tokens, so the creature shows over its departure and arrival."><input type="checkbox" data-field="teleportBelow" ${r.teleportBelow === true ? 'checked' : ''}> Below tokens</label></div>`;
    return `<label>Teleport${known}<select data-field="teleport">${Object.entries(TELEPORT_WHO).map(([k, v]) => `<option value="${k}" ${k === mode ? "selected" : ""}>${k === "none" ? v : `${v}, to a spot you click`}</option>`).join("")}</select></label>${mode === "none" ? "" : `<div class="an-field-row"><label>Range in feet (0 = the spell's range)<input type="number" min="0" max="5280" step="5" data-field="teleportRange" value="${r.teleportRange ?? 0}"></label><label class="an-check"><input type="checkbox" data-field="teleportAdjacent" ${plan?.adjacent ? "checked" : ""}> Next to the caster</label></div>${look}`}<p class="an-hint">When it plays, the one who cast clicks where to go (a ring shows the range, Esc cancels). The token vanishes and reappears there: with finishers, the only Animater settings that really move a token.</p>`;
  }
  // The catalog Finisher dropdown edits the finisher's applies-to list (one finisher per entry);
  // `uuid`, the entry's item when known, shows as that name's Applies-to card.
  async linkFinisherTo(entryName, finisherId, uuid) {
    try {
      await this.host.save(linkFinisher(this.host.recipes(), entryName, finisherId, uuid));
      this.message = finisherId ? `${entryName} now plays this finisher.` : `${entryName} no longer plays a finisher.`;
    } catch (error) { this.message = error.message; }
    this.render();
  }
  // A flash screen that plays for everyone right before this animation.
  flashLinkHTML(r) {
    const screens = this.host.flashScreens(), fits = screens.filter((s) => s.event === "action"), others = screens.filter((s) => s.event !== "action");
    const opt = (s) => `<option value="${esc(s.id)}" ${r.flash === s.id ? "selected" : ""}>${esc(s.name)}</option>`;
    return `<label>Flash screen first<select data-field="flash"><option value="">None</option>${fits.length ? `<optgroup label="Before an animation">${fits.map(opt).join("")}</optgroup>` : ""}${others.length ? `<optgroup label="Other screens">${others.map(opt).join("")}</optgroup>` : ""}</select></label><p class="an-hint">Shows to everyone right before this animation, which starts as the screen fades. Text can use {action} (this attack, spell or ability) and {name} (who used it). Make screens on the Flash screens page.</p>`;
  }
  // Random variants: copies of a stage, each with its own asset, size and timing; one plays each time.
  randomVariantHTML(r, s) {
    const members = variantMembers(r.stages, s.variantGroup), full = r.stages.length >= MAX_STAGES || this.busy;
    if (members.length < 2)
      return `<div class="an-variant is-empty"><button class="an-quiet" data-action="variant-add" data-variant-add="inspector" ${full ? "disabled" : ""}>🎲 Add a random variant</button><small>A copy of this stage you can give different art, size or timing. Each play picks one of them.</small></div>`;
    return `<div class="an-variant"><b>🎲 Random variant ${members.indexOf(s) + 1} of ${members.length}</b><small>Each play picks one of these ${members.length} stages. Give each its own asset, size and timing; the others are hidden in the preview while you edit this one.</small><div class="an-variant-actions"><button class="an-quiet" data-action="variant-add" data-variant-add="inspector" ${full ? "disabled" : ""}>+ Add variant</button><button class="an-quiet" data-action="variant-leave">Make it a normal stage</button><button class="an-quiet is-danger" data-action="remove-stage" ${this.busy ? "disabled" : ""}>Remove this variant</button></div></div>`;
  }
  // Whether a recipe can play: linked to nothing yet, or sharing its link with another recipe.
  linkNote(r) {
    const thing = r.lifecycle === "document" ? "condition or effect" : "item";
    if (unlinked(r)) return { warn: true, short: "Not linked yet", text: `Not linked to anything yet: name the ${thing} in Recipe settings.` };
    // A GM's own recipe plays at the table only with this world setting on (it is off in a new world): the preview works
    // either way, so say so instead of "Ready to play".
    if (r.enabled && r.trigger !== "manual" && !r.finisher && globalThis.game?.user?.isGM !== false && this.host.enabled && !this.host.enabled())
      return { warn: true, short: "Own recipes are off", text: "Won't play at the table yet: “Play my own recipes automatically” is off. Turn it on in Animater's module settings (or on the Setup page), and your recipes play when their item, effect or condition happens." };
    const entryName = (id) => catalogStateEntry(id)?.name;
    // One conflicts pass per render, not one per recipe card.
    const note = (this.host.recipes ? renderMemo(this.host, "recipeConflicts", () => recipeConflicts(this.listedRecipes(), { entryName })) : recipeConflicts([r], { entryName })).get(r.id);
    if (!note) return null;
    const what = [...note.what].map((w) => w.startsWith("item:") ? `“${this.host.itemSummary?.(w.slice(5))?.name ?? "the same item"}”` : `“${w}”`).join(", ");
    if (!note.plays) return { warn: true, short: `Not playing: “${note.winner.name}” plays instead`, text: `Not playing: “${note.winner.name}” is also linked to ${what} and plays instead. Disable one, or link this one to something else.` };
    const others = [...note.others].map((o) => `“${o.name}”`).join(", ");
    return { warn: false, short: "", text: `Plays instead of ${others}, which ${note.others.size > 1 ? "are" : "is"} also linked to ${what}.` };
  }
  linkNoteHTML(r) {
    const note = this.linkNote(r);
    return note ? `<div class="an-link-note ${note.warn ? "is-warn" : ""}">${note.warn ? "⚠" : "ⓘ"} ${esc(note.text)}</div>` : "";
  }
  // Player recipes show where they stand with the GM.
  approvalBadgeHTML(r) {
    const state = this.host.approvalState?.(r);
    if (!state) return "";
    const label = { pending: "Waiting for GM approval", approved: "Approved by the GM", declined: "Declined by the GM", playing: "Plays for your characters", blocked: "Turned off by the GM" }[state];
    const look = { playing: "approved", blocked: "declined" }[state] ?? state;
    return `<div class="an-approval is-${look}">${esc(label)}</div>`;
  }
  // The GM has a player's animations open: edits save to that player, and the saved version is approved here.
  reviewBannerHTML() {
    const review = this.host.reviewing?.();
    if (!review) return "";
    const saved = this.savedRecipe(), state = saved && this.host.approvalState?.(saved), unsaved = saved && this.dirty.has(saved.id);
    // No approval needed: nothing to approve here; Turn off is in the list under Recipes.
    if (state === "playing" || state === "blocked" || (!saved && this.host.playerAccess?.() === "free")) return `<div class="an-review-banner"><div><b>Viewing ${esc(review.userName)}'s animations</b><small>${saved ? `"${esc(saved.name)}" · ${state === "playing" ? "Playing" : "Turned off"}. ` : ""}Saved edits go back to ${esc(review.userName)}.</small></div><div class="an-review-actions"><button data-action="review-done">Done</button></div></div>`;
    const status = state === "approved" ? "Approved" : state === "declined" ? "Declined" : "Waiting";
    return `<div class="an-review-banner"><div><b>Reviewing ${esc(review.userName)}'s animations</b><small>${saved ? `“${esc(saved.name)}” · ${status}${unsaved ? " · save your edits before approving" : ""}. ` : ""}Saved edits go back to ${esc(review.userName)} and need approving again.</small></div><div class="an-review-actions">${saved && state !== "approved" ? `<button class="an-primary" data-action="review-approve" ${unsaved ? "disabled" : ""}>Approve</button>` : ""}${saved && state !== "declined" ? `<button class="an-quiet" data-action="review-decline" ${unsaved ? "disabled" : ""}>${state === "approved" ? "Revoke" : "Decline"}</button>` : ""}<button data-action="review-done">Done reviewing</button></div></div>`;
  }
  // No approval needed: the same list, each row Playing or Turned off, with Turn off / Turn on.
  playerFreeListHTML(rows) {
    const button = (action, label, primary, userId, id) => `<button class="${primary ? "an-primary" : "an-quiet"}" data-action="${action}" data-user="${esc(userId)}" data-id="${esc(id)}">${label}</button>`;
    return `<div class="an-section-title"><span>Player animations</span><small>They play for each player's own characters without your approval</small></div>
      <div class="an-player-review" data-player-review>${rows.map(({ userId, userName, recipe, state }) => `<div class="an-review-row is-${state === "blocked" ? "declined" : "approved"}" data-review-row="${esc(userId)}:${esc(recipe.id)}"><div><b>${esc(recipe.name)}</b><small>${esc(userName)} · ${esc(EVENTS[recipe.trigger] ?? recipe.trigger)} · ${recipe.stages.length} stage${recipe.stages.length === 1 ? "" : "s"}</small></div><span class="an-approval is-${state === "blocked" ? "declined" : "approved"}">${state === "blocked" ? "Turned off" : "Playing"}</span><div class="an-review-actions">${button("player-open", "✎ Open in Studio", false, userId, recipe.id)}${button("player-preview", "▷ Preview", false, userId, recipe.id)}${state === "blocked" ? button("player-unblock", "Turn on", true, userId, recipe.id) : button("player-block", "Turn off", false, userId, recipe.id)}</div></div>`).join("")}</div>`;
  }
  // The GM's review of player-made recipes: each version is approved or declined once.
  playerReviewHTML() {
    if (this.host.reviewing?.()) return "";
    const rows = this.host.playerSubmissions?.() ?? [];
    if (!rows.length) return "";
    if (this.host.playerAccess?.() === "free") return this.playerFreeListHTML(rows);
    const pending = rows.filter((r) => r.state === "pending").length;
    return `<div class="an-section-title"><span>Player animations${pending ? ` · ${pending} waiting` : ""}</span><small>Approved animations play for that player's own characters</small></div>
      <div class="an-player-review" data-player-review>${rows.map(({ userId, userName, recipe, state }) => `<div class="an-review-row is-${state}" data-review-row="${esc(userId)}:${esc(recipe.id)}"><div><b>${esc(recipe.name)}</b><small>${esc(userName)} · ${esc(EVENTS[recipe.trigger] ?? recipe.trigger)} · ${recipe.stages.length} stage${recipe.stages.length === 1 ? "" : "s"}</small></div><span class="an-approval is-${state}">${state === "pending" ? "Waiting" : state === "approved" ? "Approved" : "Declined"}</span><div class="an-review-actions"><button class="an-quiet" data-action="player-open" data-user="${esc(userId)}" data-id="${esc(recipe.id)}">✎ Open in Studio</button><button class="an-quiet" data-action="player-preview" data-user="${esc(userId)}" data-id="${esc(recipe.id)}">▷ Preview</button>${state !== "approved" ? `<button class="an-primary" data-action="player-approve" data-user="${esc(userId)}" data-id="${esc(recipe.id)}">Approve</button>` : ""}${state !== "declined" ? `<button class="an-quiet" data-action="player-decline" data-user="${esc(userId)}" data-id="${esc(recipe.id)}">${state === "approved" ? "Revoke" : "Decline"}</button>` : ""}</div></div>`).join("")}</div>`;
  }
  optionalFxPreviewHTML(stage,index) {
    if(stage.kind==='tokenfx')return '';
    return `<div hidden class="an-provider-cue" data-layer-stage="${index}"><b>${esc(KINDS[stage.kind])}</b><small>${esc(stage.fxPreset || stage.fxType || 'Choose effect')}</small><small>${stage.kind==='scenefx'?((stage.fxCategory??'particle')==='filter'?'Scene filter · at the table only':'Scene particles · previews and table'):'Local canvas preview · token filter'}</small></div>`;
  }
  // The library preset a token FX stage starts from (null for a stage built from scratch).
  tokenFxPreset(stage) { return this.host.tokenFxPreset?.(stage.fxLibrary ?? 'tokenshade', stage.fxPreset) ?? null; }
  optionalFxControlsHTML(stage,index) {
    const catalog=this.host.fxCatalog?.() ?? {presets:[],effects:[]};
    const attrs=field=>`data-field="${field}" data-index="${index}"`;
    if(stage.kind==='tokenfx') {
      const presets=catalog.presets.filter(p=>p.library===(stage.fxLibrary ?? 'tokenshade'));
      return `<label>Preset library<select ${attrs('fxLibrary')}>${options({'tokenshade':'Token presets','tokenshade-region':'Region presets','tokenshade-custom':'My presets'},stage.fxLibrary ?? 'tokenshade')}</select></label><label>Tokenshade preset<select ${attrs('fxPreset')} ${catalog.tokenReady?'':'disabled'}>${options({'':'Choose preset',...Object.fromEntries(presets.map(p=>[p.name,p.name]))},stage.fxPreset ?? '')}</select></label><button data-action="browse-tokenfx">Browse token filters</button><label class="an-check"><input type="checkbox" ${attrs('fxTint')} ${stage.fxTint?'checked':''}>Override preset color</label><label>Filter color<input type="color" ${attrs('fxTint')} value="${esc(stage.fxTint||'#ffffff')}" ${stage.fxTint?'':'disabled'}></label><label>Strength<input type="number" ${attrs('fxStrength')} min="0.1" max="1" step="0.05" value="${esc(stage.fxStrength??1)}"></label><p class="an-hint">Fades glows, auras, bevels, fog and image overlays. Some filters have nothing to fade and stay at full strength: outlines, smoke and fumes overlays, and distortions (blur, ripples, twist).</p><p class="an-hint">${catalog.tokenReady?stage.persist?'Filter stays while the condition or effect is on the token.':'Temporary token filter. Removed when this stage ends.':'Token filters are turned off in Animater settings.'}</p>${catalog.tokenReady?tokenFxEditorHTML(stage,index,this.tokenFxPreset(stage),{canSave:this.host.isGM?.()===true}):''}`;
    }
    const category=stage.fxCategory ?? 'particle';
    const effects=catalog.effects.filter(e=>e.category===category);
    const effect=effects.find(e=>e.type===stage.fxType);
    const fields=(effect?.fields ?? []).map(field=>{
      const value=stage.fxOptions?.[field.key] ?? field.value;
      const attr=`${attrs('fxOptions')} data-fx-option="${esc(field.key)}"`;
      if(field.type==='checkbox')return `<label class="an-check"><input type="checkbox" ${attr} ${value?'checked':''}>${esc(field.label)}</label>`;
      if(field.type==='color')return `<div><label>${esc(field.label)}<input type="color" ${attr} data-fx-color-part="value" value="${esc(value.value)}"></label><label class="an-check"><input type="checkbox" ${attr} data-fx-color-part="apply" ${value.apply?'checked':''}>Apply color</label></div>`;
      if(field.type==='select')return `<label>${esc(field.label)}<select ${attr}>${options(field.choices,value)}</select></label>`;
      return `<label>${esc(field.label)}<input type="number" ${attr} min="${field.min}" max="${field.max}" step="${field.step}" value="${esc(value)}"></label>`;
    }).join('');
    return `<label>FXMaster category<select ${attrs('fxCategory')}>${options({particle:'Scene particles',filter:'Scene filter'},category)}</select></label><label>FXMaster effect<select ${attrs('fxType')} ${catalog.sceneReady?'':'disabled'}>${options({'':'Choose effect',...Object.fromEntries(effects.map(e=>[e.type,e.label]))},stage.fxType ?? '')}</select></label><p class="an-hint">${catalog.sceneReady?(category==='filter'?'Whole scene · GM playback. Scene filters play only at the table, not in previews.':'Whole scene · GM playback. Particles also show in the studio monitor and in Local preview.'):'Enable FXMaster with Effects API support.'}</p>${fields?`<div class="an-options-grid">${fields}</div>`:''}`;
  }
  boundItemHTML(uuid) {
    const info = this.host.itemSummary?.(uuid);
    const name = info?.name ?? "Unavailable item";
    const meta = info ? [info.type && info.type[0].toUpperCase() + info.type.slice(1), info.source].filter(Boolean).join(" · ") : "Item not found";
    return `<div class="an-bound"><button type="button" class="an-bound-item" data-action="open-bound" data-tooltip="Open ${esc(name)}<br><small>${esc(uuid)}</small>" ${info ? "" : "disabled"}><img src="${esc(info?.img || "icons/svg/item-bag.svg")}" alt=""><span><b>${esc(name)}</b><small>Bound · ${esc(meta)}</small></span></button><button type="button" class="an-bound-unbind" data-action="unbind" data-tooltip="Unbind this item">Unbind</button></div>`;
  }
  monitorHTML(r) {
    const canvasUnavailable = Boolean(this.host.environment().demo);
    const linked = r.lifecycle === "document";
    const motionBlocked = this.motionBlocked(r);
    const unconfigured = this.status(r) === "Choose an asset";
    const index = Math.min(this.stageIndex, r.stages.length - 1);
    const s = r.stages[index];
    if (this.isStudio() && s?.kind === "motion" && s.motion === "path") {
      // The full preview keeps playing beside the path, so the transport and scrub still work.
      return `<div class="an-kf-split"><div class="an-preview an-full-preview" style="--effect:${esc(r.color)}">${this.recipePreviewHTML(r)}</div>${pathCanvasHTML(s, { selected: this.selectedKeyframe(s), finisher: r.finisher ?? null })}</div>`;
    }
    const audioPreview = previewRecipeSounds(r, this.host.soundCatalog?.())
      .stages[index];
    const key = resolveAsset(s, this.host.catalog());
    const file = mediaForReference(this.host.catalog(),key)?.file;
    const assetFree = ["motion", "sprite", "sound", "teleport"].includes(s.kind) || OPTIONAL_FX_KINDS.has(s.kind);
    return `<div class="an-preview ${this.previewMode === "recipe" ? "an-full-preview" : ""}" style="--effect:${esc(r.color)}">${this.previewMode === "recipe" ? this.recipePreviewHTML(r) : `${OPTIONAL_FX_KINDS.has(s.kind) ? `<div class="an-preview-empty"><b>${esc(KINDS[s.kind])}</b><small>${s.kind==='scenefx'?((s.fxCategory??'particle')==='filter'?'Scene filter · at the table only':'Scene particles · previews and table'):'Local canvas preview · token filter'}</small></div>` : s.kind === "motion" ? `<div class="an-motion-scene" aria-label="Token motion schematic preview"><div class="an-demo-token" data-motion-demo>✦</div><div class="an-demo-target">◇</div><small>Token motion · schematic</small></div>` : s.kind === "sound" ? (audioPreview.skipSound ? `<div class="an-preview-empty"><small>Optional sound pack unavailable. Visual stages still play.</small></div>` : `<audio controls src="${esc(this.host.mediaURL?.(audioPreview.soundFile) ?? audioPreview.soundFile)}" aria-label="Selected sound preview" data-cue-volume="${audioPreview.volume}"></audio>`) : s.kind === "sprite" ? `<div class="an-preview-empty">✦<small>Token copies appear in Full recipe preview</small></div>` : file ? this.visualMediaHTML(file,'controls autoplay aria-label="Selected stage asset preview"') : `<div class="an-preview-empty">◇<small>Choose an installed asset</small></div>`}<span class="an-preview-label">STAGE ${index + 1} · ${s.kind === "motion" ? "TOKEN MOTION" : "ASSET PREVIEW"}</span>`}</div>`;
  }
  motionSyncNoticeHTML() { return motionSyncNoticeHTML(this.host.environment()); }
  // A lasting recipe's own Lasting animation choice, or its catalog's.
  lastingChoiceHTML(r) {
    // A persistent damage customization covers one damage type; the others keep the catalog's.
    const types = Object.keys(catalogStateEntry(r.stateEntry)?.damageVariants ?? {}), title = (v) => v[0].toUpperCase() + v.slice(1);
    const only = types.length ? `<label>Damage type<select data-field="stateDamageType">${options({ "": "Every damage type", ...Object.fromEntries(types.map((t) => [t, title(t)])) }, r.stateDamageType ?? "")}</select></label><p class="an-hint">${r.stateDamageType ? `Plays only for persistent ${esc(r.stateDamageType)} damage. Other damage types keep the catalog version.` : "Plays for every persistent damage type you have not customized on its own."} Changing it keeps this animation's look.</p>` : "";
    return `${only}<label>Lasting animation<select data-field="lasting">${options({ "": "Follow the catalog setting", ...LASTING_CHOICES }, r.lasting ?? "")}</select></label><p class="an-hint">Just this animation: stay on the token, play once when applied, or also replay briefly at the creature's turn start. Each player's own Lasting condition animations setting still applies on their screen.</p>`;
  }
  // A wide scope's name in the system's own words (the studio's trigger chip).
  scopeLabel(scope) {
    for (const group of this.host.weaponCategories?.() ?? []) if (Object.hasOwn(group.entries, scope ?? '')) return `All ${group.entries[scope]}`;
    return '';
  }
  recipeSettingsHTML(r) {
    if (r.finisher) return finisherSettingsHTML(r, { itemSummary: (uuid) => this.host.itemSummary?.(uuid), players: this.host.players?.() ?? [], playerPicks: this.host.playerPicks?.() === true });
    const linked = r.lifecycle === "document";
    const scope = isWideScope(r.matchScope) ? r.matchScope : null, weaponClass = weaponClassOf(scope);
    // The system's own weapon categories, each list under its name; one saved in another system's terms stays listed, not lost.
    const classes = this.host.weaponCategories?.() ?? [], known = classes.some((g) => Object.hasOwn(g.entries, r.matchScope ?? ''));
    const classOptions = classes.map((g) => `<optgroup label="${esc(g.label)}">${options(g.entries, r.matchScope ?? '')}</optgroup>`).join('') + (weaponClass && !known ? options({ [scope]: wideScopeName(scope) }, scope) : '');
    const binding = !linked && ['attack', 'damage'].includes(r.trigger) ? `<label>Applies to<select data-field="matchScope">${options({ '': 'Item names / slugs', ...STRIKE_SCOPES }, r.matchScope ?? '')}${classOptions}</select></label>` : '';
    const scopeHint = weaponClass?.field === 'keyword' ? 'every ability with this keyword' : weaponClass ? 'every weapon of this kind, whichever way it is used' : scope === 'melee' ? 'every melee weapon, unarmed or NPC strike' : 'every ranged weapon or NPC ranged strike';
    const otherUses = weaponClass ? 'Other weapons and spell attacks' : scope === 'melee' ? 'Ranged, thrown and spell attacks' : 'Melee, thrown and spell attacks';
    return `<div class="an-editor-section an-binding" data-binding-drop><div class="an-section-title"><b>When it plays</b><label class="an-check"><input type="checkbox" data-field="enabled" ${r.enabled ? "checked" : ""}>Enabled</label></div><label>Description<textarea aria-label="Description" data-field="description" rows="2" class="an-description">${esc(r.description)}</textarea></label>${linked ? "" : `<label>Trigger<select data-field="trigger">${options(EVENTS, r.trigger)}</select></label>`}${!linked && r.trigger === "heroic" ? `<label>Plays when<select data-field="heroic">${options(heroicChoices(globalThis.game?.system?.id), heroicChoiceOf(r, globalThis.game?.system?.id) ?? "")}</select></label><p class="an-hint">On the character's tokens, in place of its usual glow. The Source is the token. Nobody is targeted.</p>` : ""}${binding}${r.trigger === "heroic" ? "" : scope ? `<p class="an-hint">Uses this recipe for ${scopeHint}, overriding built-in weapon animations. No weapon names needed. ${otherUses} keep their own animations. Specific saved bindings take priority.</p>` : `<label>${linked ? "Condition or effect names" : "Item names / slugs"}<input data-field="match" placeholder="${linked ? "frightened, spell effect: shield" : "fire bolt, ignition"}" value="${esc(r.match)}"></label><p class="an-hint">${linked ? "Plays while any of these is on a token. Exact names; commas separate alternatives. Drop a condition or effect here to bind only that one." : "Exact matches. Commas separate alternatives. Drop an item here to bind only that item."}</p>${r.itemUuid ? this.boundItemHTML(r.itemUuid) : ""}`}${linked ? this.lastingChoiceHTML(r) : ""}${this.host.flashScreens ? this.flashLinkHTML(r) : ""}${this.teleportHTML(r)}
      ${weaponClass || (!scope && (r.weaponMode || r.category === "Weapons")) ? `<label>Weapon use<select data-field="weaponMode">${options({ "": "Any usage", melee: "Melee Strike", ranged: "Ranged Strike", thrown: "Thrown Strike" }, r.weaponMode ?? "")}</select></label><p class="an-hint">The rolled usage selects this customization. Other uses keep their own animation.</p>` : ""}<div class="an-field-row"><label>Category<input data-field="category" value="${esc(r.category)}"></label><label>Accent<input type="color" aria-label="Recipe accent color" data-field="color" value="${esc(r.color)}"></label></div></div>`;
  }
  inspectorHTML(r) {
    const linked = r.lifecycle === "document";
    const index = Math.min(this.stageIndex, r.stages.length - 1);
    const s = r.stages[index];
    const audioPreview = previewRecipeSounds(r, this.host.soundCatalog?.()).stages[index];
    const key = resolveAsset(s, this.host.catalog());
    const file = mediaForReference(this.host.catalog(), key)?.file;
    const members = linked ? [] : variantMembers(r.stages, s.variantGroup);
    return `${this.stageCardHTML(r, s, index, file, key, linked)}${members.length > 1 ? this.randomVariantHTML(r, s) : ""}
      <div class="an-editor-section an-stage-fields">
        ${this.stageEssentialsHTML(r, s, index, key, linked, audioPreview)}
        ${this.stageTypeHTML(r, s, index, linked, audioPreview)}
        ${this.stageTabsHTML(r, s, index, linked)}
      </div>
`;
  }
  // Header card: what the stage is (art, readable name, type, track) and its stage actions.
  stageCardHTML(r, s, index, file, key, linked) {
    const track = STUDIO_TRACKS.find((t) => t.id === trackOf(s));
    const visual = !["motion", "sound", "sprite", "teleport"].includes(s.kind) && !OPTIONAL_FX_KINDS.has(s.kind);
    // A reach drawn by Tokenshade says so, and not the clip it no longer plays.
    const shader = reachStageOf(r) === index && r.lifecycle === "document" && s.areaLook === "tokenshade";
    const thumb = shader ? `<span aria-hidden="true">✦</span>` : visual && file ? this.assetThumbHTML(file) : `<span aria-hidden="true">${esc(track?.icon ?? "◇")}</span>`;
    const studio = this.isStudio();
    const full = r.stages.length >= MAX_STAGES || this.busy, only = r.stages.length === 1;
    // A teleport has no variants: the token vanishes once.
    const variant = !linked && s.kind !== "teleport" && variantMembers(r.stages, s.variantGroup).length < 2 ? `<button class="an-icon" data-action="variant-add" data-variant-add="inspector" aria-label="Add a random variant" data-tooltip="Add a random variant: a copy with different art, size or timing; each play picks one" ${full ? "disabled" : ""}>🎲</button>` : "";
    const dup = studio ? `<button class="an-icon" data-action="studio-dup-stage" data-index="${index}" aria-label="Duplicate this stage" data-tooltip="Duplicate after it (Ctrl+D)" ${full ? "disabled" : ""}>⧉</button>` : "";
    const del = `<button class="an-icon is-danger an-stage-remove" data-action="${studio ? "studio-del-stage" : "remove-stage"}" data-index="${index}" aria-label="Remove this stage" data-tooltip="${only ? "A recipe needs at least one stage" : "Remove this stage (Del)"}" ${only || this.busy ? "disabled" : ""}><i class="fas fa-trash" aria-hidden="true"></i></button>`;
    return `<div class="an-inspector-head an-stage-card kind-${esc(s.kind)}"><div class="an-stage-thumb">${thumb}</div><div class="an-stage-id"><input class="an-stage-name" data-field="label" data-index="${index}" value="${esc(s.label ?? "")}" placeholder="${esc(KINDS[s.kind])}" aria-label="Stage name"><div class="an-stage-chips"><span class="an-st-kind kind-${esc(s.kind)}">${esc(KINDS[s.kind])}</span><span class="an-stage-chip">${esc(track?.name ?? "")} · ${index + 1} of ${r.stages.length}</span>${shader ? `<span class="an-stage-chip is-asset">Tokenshade${s.areaMotif && s.areaMotif !== "auto" ? ` · ${esc(s.areaMotif[0].toUpperCase() + s.areaMotif.slice(1))}` : ""}</span>` : visual && (key || s.assets?.[0]) ? `<span class="an-stage-chip is-asset" title="${esc(key ?? s.assets[0])}">${esc(assetName(key ?? s.assets[0]))}</span>` : ""}</div></div><div class="an-stage-actions">${variant}${dup}${del}</div></div>`;
  }
  // The same few settings, in the same order, for every kind of stage.
  stageEssentialsHTML(r, s, index, key, linked, audioPreview) {
    const visual = !["motion", "sound", "sprite", "teleport"].includes(s.kind) && !OPTIONAL_FX_KINDS.has(s.kind);
    const reach = linked && s.kind === "aura" && reachStageOf(r) === index ? this.auraReachHTML(s, index, linked) : "";
    const asset = reach && s.areaLook === "tokenshade" ? reach : reach + (s.kind === "sound"
      ? `<label>Sound<span class="an-asset-row"><input data-field="soundFile" data-index="${index}" placeholder="sounds/spell.ogg" value="${esc(s.soundFile)}">${this.host.soundCatalog || this.host.pickMedia ? `<button data-action="browse-sound">Browse</button>` : ""}</span></label>`
      : visual ? `<label>Art<button class="an-asset-picker" data-action="browse"><span class="an-asset-picker-text">${esc(key || s.assets[0] ? assetName(key ?? s.assets[0]) : "Choose an asset")}<span>Change ↗</span></span></button></label>${key && key !== s.assets[0] ? `<p class="an-hint">Using an installed fallback variant.</p>` : ""}` : "");
    const subject = ["sprite", "aura", "tokenfx"].includes(s.kind) && !linked ? `<label>Plays on<select data-field="subject" data-index="${index}">${options({ source: "Source token", targets: "Target tokens" }, s.subject ?? "source")}</select></label>` : "";
    const fades = !["motion", "sprite", "teleport"].includes(s.kind) && !OPTIONAL_FX_KINDS.has(s.kind);
    const o = normalizeOptions({ ...s, kind: s.kind === "sound" ? "cast" : s.kind });
    const lengthLabel = linked ? "Preview length" : s.kind === "teleport" ? "Gone for" : s.kind === "projectile" || isPathMotion(s) && s.motionRange === "target" ? "Base length" : "Length";
    const size = ["motion", "sound", "teleport"].includes(s.kind) || OPTIONAL_FX_KINDS.has(s.kind) ? "" : sizeField(s.scale, index);
    return `<div data-block="essentials" class="an-stage-block an-essentials"><div class="an-stage-block-title">Essentials</div>${this.stageVariantHTML(s, index, linked) || subject ? `<div class="an-field-row">${this.stageVariantHTML(s, index, linked)}${subject}</div>` : ""}${asset}
      ${this.whenHTML(r, s, index, linked)}
      <div class="an-field-row an-essential-row">${secondsField("duration", lengthLabel, s.duration, index, { min: s.kind === "teleport" ? 0 : 100, max: 30000, step: s.kind === "teleport" ? 50 : 100 })}${size}${fades ? secondsField("fadeIn", "Fade in", o.fadeIn, index, { off: true }) + secondsField("fadeOut", "Fade out", o.fadeOut, index, { off: true }) : ""}</div>
      ${linked && ["aura", "tokenfx"].includes(s.kind) ? `<p class="an-hint">Stays on the token while the condition or effect is on it. Length only sets the preview.</p>` : ""}</div>`;
  }
  // One control for when the stage starts: at a time, with or after another stage. A custom link
  // (an anchor or a negative offset) shows as a sentence; it is edited on the Timing tab.
  whenHTML(r, s, index, linked) {
    const at = sampleRecipe(r).stages[index]?.delay ?? s.delay ?? 0;
    const sec = (ms) => `${(Math.round(ms) / 1000).toFixed(2)} s`;
    if (r.stages.length < 2 || linked) return `<div class="an-when">${secondsField("delay", "Starts at", s.delay, index, { max: 30000 })}</div>`;
    const custom = s.afterStage && !s.startMode;
    const mode = s.startMode ?? (custom ? "link" : "time");
    const others = Object.fromEntries(r.stages.filter((o, j) => j !== index).map((o) => [o.stageId, this.stageLabel(o)]));
    const ref = r.stages.find((o) => o.stageId === (s.startRef ?? s.afterStage));
    const name = ref ? this.stageLabel(ref) : "another stage";
    const sentence = mode === "time" ? `Starts at ${sec(at)}` : mode === "with" ? `Starts with ${name} (at ${sec(at)})` : mode === "after" ? `Starts when ${name} ends${s.startOffset ? `, +${sec(s.startOffset)}` : ""} (at ${sec(at)})` : `Linked to ${name}: ${s.timingAnchor === "start" ? "its start" : s.timingAnchor === "arrival" ? "its arrival" : "its end"}${s.startOffset ? `, ${s.startOffset > 0 ? "+" : "−"}${sec(Math.abs(s.startOffset))}` : ""} (at ${sec(at)}). Edit on the Timing tab.`;
    return `<div class="an-when"><div class="an-field-row"><label>When<select data-field="startMode" data-index="${index}">${options({ time: "At a set time", with: "With", after: "After", ...(custom ? { link: "Linked (custom)" } : {}) }, mode)}</select></label>${mode === "with" || mode === "after" ? `<label>Stage<select data-field="startRef" data-index="${index}">${options(others, s.startRef ?? s.afterStage)}</select></label>` : ""}${mode === "after" ? secondsField("startOffset", "Gap", s.startOffset ?? 0, index, { max: 30000 }) : mode === "time" ? secondsField("delay", "At", s.delay, index, { max: 30000 }) : ""}</div><p class="an-when-line">${esc(sentence)}</p></div>`;
  }
  // The settings only this kind of stage has.
  stageTypeHTML(r, s, index, linked, audioPreview) {
    let body = "";
    if (OPTIONAL_FX_KINDS.has(s.kind)) body = this.optionalFxControlsHTML(s, index);
    else if (s.kind === "motion") body = this.motionControlsHTML(s, index, r);
    else if (s.kind === "sound") body = `${this.soundVolumeHTML(s, index, audioPreview)}<p class="an-hint">Plays with the recipe; Stop ends it too.</p>`;
    else if (s.kind === "sprite") body = `${this.optionFieldsHTML(s, index, linked, ["Token copies"])}<p class="an-hint">Copies token artwork into Sequencer.</p>`;
    else if (["travel", "projectile"].includes(s.kind)) body = this.flightFieldsHTML(s, index);
    else if (s.kind === "teleport") body = `<p class="an-hint">${teleportPlan(r)?.fetch ? "Each target slides to the caster as this stage starts (its own copy, on its own hit), taking this stage's length; its square follows the spell's rules." : teleportPlan(r) ? "The token vanishes as this stage starts (the departure effect plays) and reappears at the picked spot when it ends (the arrival effect). Change who moves and the two effects in Recipe settings › Teleport." : "This recipe does not teleport anyone: turn Teleport on in Recipe settings, or remove this stage."}</p>`;
    // An aura has one reach to draw: the first stage that has one decides (its Area look leads Essentials), and with Tokenshade the others stand down.
    if (s.kind === "aura" && s.auraRadius > 0 && r.lifecycle === "document" && reachStageOf(r) !== index && r.stages[reachStageOf(r)]?.areaLook === "tokenshade") body += `<p class="an-hint">Not shown: the first reach stage draws this aura with Tokenshade.</p>`;
    if (s.kind === "aura" && !linked) body += `<label class="an-check an-stay"><input type="checkbox" data-field="persist" data-index="${index}" ${s.persist ? "checked" : ""}> Stay until the effect ends</label><p class="an-hint">${s.persist ? "Loops on the token until the spell's effect is removed, the spell ends or you press Stop. Length only sets the preview." : "Tick to keep a looping asset on the token for as long as the spell's effect lasts."}</p>`;
    // An area may be asked to stay: the engine already keeps a persistent template stage alive for as long as its
    // placed template (playback/runtime.mjs), and only spells whose own text reads as standing ground were ever
    // marked for it (playback/lasting-area.mjs). A feat that covers the ground in a drift could not say so until now.
    if (s.kind === "template" && !linked) body += `<label class="an-check an-stay"><input type="checkbox" data-field="persist" data-index="${index}" ${s.persist ? "checked" : ""}> Stay while placed</label><p class="an-hint">${s.persist ? "Stays on the map for as long as its measured template does; Length only sets the preview. Give it a looping clip, or the Tokenshade area look, so it does not hold its last frame." : "Tick to keep this area on the map for as long as its template stands: difficult terrain, a drift, a cloud, a wall."}</p>`;
    if (["travel", "projectile", "impact"].includes(s.kind)) body += this.optionFieldsHTML(s, index, linked, ["Timing & repetition"], ["requiresHit"]);
    if (!body.trim()) return "";
    return `<div data-block="kind" class="an-stage-block an-type-block"><div class="an-stage-block-title">${esc(KINDS[s.kind])}</div>${body}</div>`;
  }
  // How a saved aura draws its reach: its footage, or Tokenshade's ground field with its own pattern and colour.
  auraReachHTML(s, index, linked) {
    const tokenshade = s.areaLook === "tokenshade";
    const motifs = { auto: "Automatic (from the aura)", ...Object.fromEntries(Object.keys(AURA_MOTIFS).filter((m) => m !== "swarm").map((m) => [m, m[0].toUpperCase() + m.slice(1)])) };
    return `<label>Area look<select data-field="areaLook" data-index="${index}">${options({ jb2a: "JB2A animation", tokenshade: "Tokenshade ground" }, tokenshade ? "tokenshade" : "jb2a")}</select></label>${tokenshade ? `<label>Tokenshade pattern<select data-field="areaMotif" data-index="${index}">${options(motifs, s.areaMotif ?? "auto")}</select></label>${this.optionFieldsHTML(s, index, linked, ["Color & filters"], ["tintEnabled", "tint"])}<p class="an-hint">Tokenshade draws this reach on the ground, in place of a clip. Use Local preview to see it on the token; the window here leaves it out.</p>` : ""}`;
  }
  // Flight path, destination and pacing of a projectile or travel stage.
  flightFieldsHTML(stage, index) {
    const o = normalizeOptions(stage);
    let html = `<label>Travel path<select data-field="travelOrigin" data-index="${index}">${options(stage.kind === "projectile" ? { source: "Source → each target", target: "Target → source (return)" } : { source: "Source → each target", previousTarget: "Chain through targets", firstTarget: "First target → selected endpoints", target: "Target → source (return)" }, stage.travelOrigin ?? "source")}</select></label>`;
    html += `<label>Lands on<select data-field="travelDestination" data-index="${index}">${options({ targets: "Selected creatures", area: "Selected area center" }, stage.travelDestination ?? "targets")}</select></label>`;
    if (stage.travelDestination === "area")
      html += `<label>Area flight layout<select data-field="areaLayout" data-index="${index}">${options({ fit: "One flight to area center", fan: "Spread through cone" }, o.areaLayout)}</select></label>${o.areaLayout === "fan" ? `<label>Flights in fan<input type="number" min="3" max="9" step="1" data-field="fanCount" data-index="${index}" value="${o.fanCount}"></label>` : ""}`;
    if (stage.kind === "projectile")
      html += `<div class="an-field-row">${secondsField("perSquare", "Extra per square", stage.perSquare ?? 0, index, { max: 2000, off: true })}${secondsField("moveDelay", "Launch pause", stage.moveDelay ?? 0, index, { max: 10000, off: true })}<label>Flight easing<select data-field="moveEase" data-index="${index}">${options(EASES, stage.moveEase ?? "linear")}</select></label></div>`;
    return html;
  }
  // Look / Motion / Placement / Timing: everything else, one tab open at a time. A dot marks a tab
  // whose settings differ from the defaults; Reset puts that tab back.
  stageTabsHTML(r, s, index, linked) {
    const tabs = INSPECTOR_TABS.map((t) => ({ ...t, html: this.inspectorTabHTML(t.id, r, s, index, linked) })).filter((t) => t.html.trim());
    if (!tabs.length) return "";
    const open = tabs.find((t) => t.id === this.inspectorTab) ?? tabs[0];
    const changed = (id) => inspectorTabChanged(id, s);
    return `<div class="an-stage-tabs" role="tablist" aria-label="More stage settings">${tabs.map((t) => `<button role="tab" class="an-stage-tab${changed(t.id) ? " has-changes" : ""}" data-action="inspector-tab" data-tab="${t.id}" aria-selected="${t === open}" ${changed(t.id) ? `data-tooltip="Changed from the default"` : ""}>${t.label}</button>`).join("")}</div><div class="an-stage-tabpane" role="tabpanel" aria-label="${open.label}">${changed(open.id) ? `<button class="an-text-button an-tab-reset" data-action="inspector-tab-reset" data-tab="${open.id}">Reset ${open.label.toLowerCase()}</button>` : ""}${open.html}</div>`;
  }
  inspectorTabHTML(id, r, s, index, linked) {
    const visual = !["motion", "sound"].includes(s.kind) && !OPTIONAL_FX_KINDS.has(s.kind);
    // A teleport has only its start and length (and a custom link, when it has one).
    if (s.kind === "teleport") return id === "time" && s.afterStage && !s.startMode ? this.customLinkHTML(r, s, index) : "";
    if (id === "look") {
      const extra = visual ? `<div class="an-options-grid"><label>Opacity<input type="number" min="0.1" max="1" step="0.1" data-field="opacity" data-index="${index}" value="${s.opacity}"></label><label class="an-check"><input type="checkbox" data-field="below" data-index="${index}" ${s.below ? "checked" : ""}> Below tokens</label></div>${s.kind === "sprite" ? "" : `<label>Fallback assets (comma separated)<textarea rows="2" data-field="assets" data-index="${index}">${esc(s.assets.join(","))}</textarea></label>`}` : "";
      const colour = this.optionFieldsHTML(s, index, linked, ["Color & filters"]);
      return colour || extra ? `${colour}${extra}` : "";
    }
    // A sound has nothing to move: its fade easing sits on the Timing tab instead.
    if (id === "motion" && s.kind === "sound") return "";
    if (id === "motion") return this.optionFieldsHTML(s, index, linked, ["Entrance & exit"], null, ["fadeIn", "fadeOut"]) + (["motion", "sound"].includes(s.kind) || OPTIONAL_FX_KINDS.has(s.kind) ? "" : this.propertyTracksHTML(s, index));
    if (id === "place") {
      const landing = ["projectile", "impact"].includes(s.kind) ? `<div class="an-options-grid"><label>Shared landing group<input data-field="landingGroup" data-index="${index}" value="${esc(s.landingGroup ?? "")}" placeholder="e.g. orb-hit"></label><label>Landing scatter (squares)<input type="number" min="0" max="2" step="0.05" data-field="scatter" data-index="${index}" value="${s.scatter ?? 0}"></label></div>` : "";
      return this.optionFieldsHTML(s, index, linked, ["Placement & attachment"]) + landing;
    }
    if (id === "time") {
      const link = s.afterStage && !s.startMode ? this.customLinkHTML(r, s, index) : "";
      const ease = s.kind === "sound" ? this.optionFieldsHTML(s, index, linked, ["Entrance & exit"], ["ease"]).replace("Transition easing", "Fade easing") : "";
      return link + this.optionFieldsHTML(s, index, linked, ["Timing & repetition", "Media playback"], null, ["requiresHit"]) + ease;
    }
    return "";
  }
  // A custom link (anchor and signed offset), kept for recipes that use one.
  customLinkHTML(recipe, stage, index) {
    const refs = Object.fromEntries(recipe.stages.filter((o) => o.stageId !== stage.stageId).map((o) => [o.stageId, o.label || KINDS[o.kind]]));
    return `<div class="an-options-grid"><label>Linked to<select data-field="afterStage" data-index="${index}">${options({ "": "Nothing (set time)", ...refs }, stage.afterStage ?? "")}</select></label><label>Anchor<select data-field="timingAnchor" data-index="${index}">${options({ start: "Stage starts", ...(isPathMotion(recipe.stages.find((o) => o.stageId === stage.afterStage)) ? { arrival: "Destination reached" } : ["travel", "projectile"].includes(recipe.stages.find((o) => o.stageId === stage.afterStage)?.kind) ? { arrival: "Reaches its target" } : {}), end: "Stage finishes" }, stage.timingAnchor ?? "end")}</select></label>${secondsField("startOffset", "Offset", stage.startOffset ?? 0, index, { min: -30000, max: 30000 })}</div>`;
  }
  builderHTML() {
    const r = {
        ...orbRecipe(this.builder, "orb-preview", this.host.catalog()),
        previewDistance: this.builder.previewDistance ?? 3,
      },
      timed = sampleRecipe(r);
    const config = this.builder;
    const field = (key, title, value, min, max, step = 50) =>
      `<label>${title}<input type="number" data-builder="${key}" value="${config[key] ?? value}" min="${min}" max="${max}" step="${step}"></label>`;
    return `<section class="an-builder"><div class="an-builder-showcase"><span class="an-eyebrow">CINEMATIC STARTER</span><h2>Chromatic orb</h2><p>Charge → release → layered flight → elemental impact.</p><div class="an-preview an-full-preview" style="--effect:${r.color}">${this.recipePreviewHTML(r)}</div><div class="an-preview-transport"><button class="an-primary" data-action="recipe-preview">▶ Preview recipe</button><span data-preview-time>0.0 / ${(recipeDuration(r) / 1000).toFixed(1)}s</span></div><progress data-recipe-progress aria-label="Recipe playback progress" max="${recipeDuration(r)}" value="0"></progress><small data-preview-status role="status" class="an-preview-status">Ready · sample distance: ${config.previewDistance ?? 3} squares</small><div class="an-builder-layers">${r.stages.map((s, i) => `<div class="an-stage" data-stage-drag="${i}"><span class="an-layer-number">${i + 1}</span><div><b>${esc(s.label)}</b><small>${s.kind === "projectile" ? "Moves with orb" : s.afterStage ? "100ms before orb finishes" : `${timed.stages[i].delay}ms · ${s.kind === "cast" ? "Source" : "Target"}`}</small></div></div>`).join("")}</div><p class="an-hint">Six editable layers. Free and Patreon assets resolve automatically. Final burst uses JB2A artwork; sample preview centers the landing point.</p></div><div class="an-builder-controls"><span class="an-eyebrow">MAKE IT YOURS</span><h3>Choose its element</h3><div class="an-element-grid" role="group" aria-label="Orb element">${Object.entries(
      ORB_ELEMENTS,
    )
      .map(
        ([key, name]) =>
          `<button data-action="orb-element" data-element="${key}" aria-pressed="${(config.element ?? "fire") === key}" class="${(config.element ?? "fire") === key ? "is-active" : ""}">${name}</button>`,
      )
      .join(
        "",
      )}</div><p class="an-hint">Updates shell color, hue, release flash and impact together.</p><label>Recipe name<input data-builder="name" value="${esc(config.name ?? r.name)}"></label><div class="an-options-grid">${field("charge", "Charge up (ms)", 1500, 500, 5000)}${field("pause", "Pause before flight (ms)", 500, 0, 4000)}${field("flight", "Base flight duration (ms)", 800, 600, 5000)}${field("perSquare", "Extra flight time / square (ms)", 100, 0, 1000)}${field("scatter", "Landing scatter (squares)", 0.25, 0, 1, 0.05)}${field("previewDistance", "Sample distance for timing (squares)", 3, 1, 20, 1)}</div><p class="an-hint">Flight = base + distance × extra time. Both orb layers share one landing point per target; impact follows that target’s arrival. Launch pause is capped below base duration.</p><div class="an-builder-summary"><b>${this.status(r)}</b><span>Manual trigger · safe to customize before automation</span></div><button data-action="preview" ${this.host.environment().demo || this.busy ? "disabled" : ""}>▷ Local canvas preview</button><button data-action="create-orb" class="an-primary" ${this.status(r) !== "Ready to play" ? "disabled" : ""}>Create editable recipe</button><button data-action="new-basic" class="an-quiet">Start a blank recipe instead</button></div></section>`;
  }
  // `recipe`: the recipe being edited; only a finisher offers Hold (its travel really lands).
  motionControlsHTML(s, index, recipe = null) {
    const finisher = Boolean(recipe?.finisher);
    const path = isPathMotion(s), target = path && s.motionRange !== "distance" && s.motion !== "dodge";
    const toward = (s.motionHeading ?? "toward") === "toward";
    const field = (key, label, value, min, max, step = 1) => `<label>${label}<input type="number" min="${min}" max="${max}" step="${step}" data-field="${key}" data-index="${index}" value="${s[key] ?? value}"></label>`;
    const select = (key, label, values, value) => `<label>${label}<select data-field="${key}" data-index="${index}">${options(values, s[key] ?? value)}</select></label>`;
    // Ground-covering motions leave afterimage ghosts behind (Auto: fast moves of a square or more).
    const trail = showsAfterimages(s) ? select("afterimages", "Afterimages", AFTERIMAGES, "auto") : "";
    if (MOVE_MOTIONS.has(s.motion)) {
      const m = moveOptions(s), pull = s.motion === "pull";
      return `${select("motion", "Motion", MOTIONS, "lunge")}${select("targetSelection", "Move which targets", { all: "All selected targets", first: "First selected target", second: "Second selected target", last: "Last selected target" }, "all")}<div class="an-field-row">${field("squares", "Squares", m.squares, 1, MAX_MOVE)}<label class="an-check"><input type="checkbox" data-field="requiresHit" data-index="${index}" ${s.requiresHit ? "checked" : ""}> Only on a hit</label></div>${select("moveAsk", "Who picks the square", MOVE_ASK, "none")}${m.moveAsk === "none" ? "" : `<div class="an-field-row">${field("moveCone", "Direction cone (°)", m.moveCone, 10, 180, 5)}</div>`}${trail}<p class="an-hint">When this stage starts, each target is ${pull ? "pulled toward" : "pushed away from"} whoever acted, up to ${m.squares} square${m.squares === 1 ? "" : "s"}${pull ? ", stopping beside them" : ""}. ${m.moveAsk === "none" ? "It goes straight along the line between them, and walls stop it." : `The one picking clicks a square inside a ${m.moveCone}° wedge pointing ${pull ? "toward" : "away from"} whoever acted (the picker shades it), with no wall in between; Esc, or no pick within a minute, leaves it in place.`} The token really moves. Only on a hit: an attack that misses moves no one; a use with no attack roll moves every target. A local preview only shows a ${pull ? "lunge" : "recoil"}.</p>`;
    }
    return `${select("motion", "Motion", MOTIONS, "lunge")}${select("subject", "Animate", { source: "Source token", targets: "Target tokens" }, "source")}
      ${path && s.motion !== "dodge" ? select("motionRange", "Path", { target: toward ? s.subject === "targets" ? "Approach source" : "Approach selected target" : "Use token separation for distance", distance: "Fixed-distance gesture" }, "target") : ""}
      ${path ? select("motionHeading", "Path heading", { toward: "Toward selected token", away: "Away from selected token", up: "Upward on map", down: "Downward on map", left: "Leftward on map", right: "Rightward on map" }, "toward") : ""}
      ${finisher && ((path && s.motion !== "dodge") || ["path", "fade", "fragments"].includes(s.motion)) ? select("motionEnd", "End", { return: "Return to start", hold: "Hold at the end (finishers move the token there)" }, "return") : ""}
      ${target && s.subject !== "targets" ? select("targetSelection", "Approach which target", { first: "First selected target", second: "Second selected target", last: "Last selected target" }, "first") : ""}
      ${s.subject === "targets" ? select("targetSelection", "Animate which targets", { all: "All selected targets", first: "First selected target", second: "Second selected target", last: "Last selected target" }, "all") : ""}
      ${target && toward ? select("motionEndpoint", "Finish beside", { near: "Near side of target", past: "Far side — pass through" }, "near") : ""}
      ${s.motion === "fragments" ? "" : `<div class="an-field-row">${field("distance", target ? "Maximum path (squares)" : "Distance (grid squares)", path ? 8 : .35, .05, path ? 20 : 2, .05)}${field("intensity", "Flourish intensity", 1, .1, 3, .1)}</div>`}
      ${trail}
      ${path ? `<details class="an-advanced an-options" data-options-group="motion-path"><summary>Path &amp; pacing</summary><div class="an-options-grid">${field("motionArrival", "Reach destination (% of duration)", 45, 15, 70)}${field("motionHold", "Hold at destination (%)", 25, 5, 90 - (s.motionArrival ?? 45))}${target ? field("perSquare", "Extra duration / square (ms)", 0, 0, 2000, 50) + field("stopGap", "Gap beside target (squares)", .1, 0, 2, .05) : ""}${s.motion === "leap" ? field("jumpHeight", "Arc height (squares)", .8, 0, 3, .05) + field("arrivalLift", "Height at Strike (squares)", 0, 0, 2, .05) : ""}</div>${["roll", "dodge"].includes(s.motion) ? select("motionSide", s.motion === "dodge" ? "Dodge direction" : "Roll direction", { 1: "Right / clockwise", "-1": "Left / counterclockwise" }, 1) : ""}<p class="an-hint">Approach → hold → return. Link a Strike or cue to “Destination reached” to keep contact synchronized. Total includes distance pacing; remaining time restores the pose.</p></details>` : ""}
      <p class="an-hint">${finisher ? "Moves token artwork, then restores its pose; a held travel lands, and the finisher moves the token there." : "Moves token artwork, then restores its pose. Game position and rotation stay unchanged."}</p>
      ${s.motion === "path" ? keyframeInspectorHTML(s, index, this.selectedKeyframe(s)) : ""}${s.motion === "fragments" ? fragmentsControlsHTML(s, index, this.fragmentsPreviewAt ?? 0.6, { finisher, looks: (this?.host?.fxCatalog?.()?.presets ?? []).filter((p) => ["tokenshade", "tokenshade-custom"].includes(p.library)).map((p) => p.name) }) : ""}`;
  }
  // The track decides what a stage is; only same-track variants are offered.
  stageVariantHTML(s, index, linked) {
    const pool = linked ? { aura: "Sustained attached layer", tokenfx: "Tokenshade" } : KINDS;
    const track = trackOf(s);
    const variants = Object.fromEntries(Object.entries(pool).filter(([kind]) => trackOf({ ...s, kind }) === track));
    if (Object.keys(variants).length < 2) return "";
    return `<label>Type<select data-field="kind" data-index="${index}">${options(variants, s.kind)}</select></label>`;
  }
  soundVolumeHTML(s, index, audioPreview) {
    const volume = Math.min(1, Math.max(0, Number(s.volume ?? 0.5)));
    const listen = s.soundFile && !audioPreview?.skipSound ? `<audio class="an-sound-listen" controls preload="none" src="${esc(this.host.mediaURL?.(audioPreview.soundFile) ?? audioPreview.soundFile)}" aria-label="Listen to this sound" data-cue-volume="${volume}"></audio>` : "";
    return `<label class="an-volume-field">Volume <span data-volume-readout>${Math.round(volume * 100)}%</span><input type="range" min="0" max="1" step="0.05" data-field="volume" data-index="${index}" value="${volume}" aria-label="Sound volume"></label>${listen}`;
  }
  // The option fields of the chosen groups, filtered the way each stage kind needs; `only` keeps just
  // those keys, `without` drops them. Times show in seconds.
  optionFieldsHTML(stage, index, linked = false, groups = [], only = null, without = []) {
    if(OPTIONAL_FX_KINDS.has(stage.kind))return '';
    // Sound path can remain blank while drafting; validation occurs on save/play.
    const s = {
      ...stage,
      ...normalizeOptions({
        ...stage,
        kind: stage.kind === "sound" ? "cast" : stage.kind,
      }),
    };
    const input = ([key, label, fallback, min, max, step], track) => {
      const value = track === undefined ? s[key] : s.tracks[track][key];
      const attrs = `data-field="${key}" data-index="${index}" ${track === undefined ? "" : `data-track="${track}"`}`;
      // Unset, it shows the area's own default: ticked for a cone, unticked for a circle or line.
      if (key === "maskArea")
        return `<label class="an-check" data-tooltip="Crop the art to the area's outline. Cones crop unless unticked; circles and lines only when ticked."><input type="checkbox" ${attrs} ${cropAreaArt(s, this.recipe()?.previewArea?.type ?? "cone") ? "checked" : ""}>${esc(label)}</label>`;
      if (typeof fallback === "boolean")
        return `<label class="an-check"><input type="checkbox" ${attrs} ${value ? "checked" : ""}>${esc(label)}</label>`;
      return optionInputHTML([key, label, fallback, min, max, step], value, index, track, attrs);
    };
    let html = "";
    // Target options only matter on stages that play on or toward targets.
    const targeted = ["travel", "projectile", "impact"].includes(s.kind) || s.subject === "targets";
    for (const [group, all] of Object.entries(OPTION_GROUPS)) {
      if (!groups.includes(group)) continue;
      const fields = all.filter(([key]) => (!only || only.includes(key)) && !without.includes(key));
      if (
        (group === "Token copies" && s.kind !== "sprite") ||
        group === "Sound"
      )
        continue;
      if (group === "Media playback" && s.kind === "sprite") continue;
      if (
        ["motion", "sound"].includes(s.kind) &&
        ![
          "Timing & repetition",
          "Sound",
          ...(s.kind === "sound" ? ["Entrance & exit", "Media playback"] : []),
        ].includes(group)
      )
        continue;
      const visible = fields.filter(
        ([key]) =>
          !(!targeted && ["optionalTargets", "targetSelection", "targetLimit", "targetStagger", "repeatScope"].includes(key)) &&
          !(!s.customAnchor && ["anchorX", "anchorY"].includes(key)) &&
          !(!s.tintEnabled && ["tint", "colorize"].includes(key)) &&
          !(linked &&["repeats", "repeatGap", "repeatMode", "stagger", "oneShot", "targetPick", "attach", "bindAlpha"].includes(key)) &&
          !(["areaLayout", "maskArea", "areaReach", "areaLook", "areaMotif"].includes(key) && s.kind !== "template") &&
          !(key === "areaMotif" && s.areaLook !== "tokenshade") &&
          !(
            key === "playbackRate" &&
            ["motion", "sound", "sprite", "teleport"].includes(s.kind)
          ) &&
          !(
            s.kind === "sound" &&
            ![
              "repeats",
              "repeatGap",
              "ease",
              "fadeIn",
              "fadeOut",
              "volume",
              "clipStart",
              "clipEnd",
            ].includes(key)
          ) &&
          !(key === "overlayFit" && s.kind !== "overlay") &&
          !(
            ["travel", "projectile", "template", "overlay"].includes(s.kind) &&
            ["attach", "bindRotation", "bindAlpha", "maskToken"].includes(key)
          ),
      );
      if (!visible.length) continue;
      // The anchor toggle reads first; its X/Y fields appear under it once ticked.
      const toggle = visible.findIndex(([key]) => key === "customAnchor"), anchor = visible.findIndex(([key]) => key === "anchorX");
      if (toggle > anchor && anchor >= 0) visible.splice(anchor, 0, ...visible.splice(toggle, 1));
      html += `<div class="an-options-grid" data-options-group="${esc(group)}">${visible.map((f) => input(f)).join("")}</div>`;
    }
    return html;
  }
  propertyTracksHTML(stage, index) {
    // Sound path can remain blank while drafting; validation occurs on save/play.
    const s = {
      ...stage,
      ...normalizeOptions({
        ...stage,
        kind: stage.kind === "sound" ? "cast" : stage.kind,
      }),
    };
    const input = ([key, label, fallback, min, max, step], track) => {
      const value = track === undefined ? s[key] : s.tracks[track][key];
      const attrs = `data-field="${key}" data-index="${index}" ${track === undefined ? "" : `data-track="${track}"`}`;
      if (typeof fallback === "boolean")
        return `<label class="an-check"><input type="checkbox" ${attrs} ${value ? "checked" : ""}>${esc(label)}</label>`;
      return optionInputHTML([key, label, fallback, min, max, step], value, index, track, attrs);
    };
    return `<div class="an-tracks" data-options-group="tracks"><div class="an-stage-block-title">Property tracks <small>${s.tracks.length}/6</small></div><p class="an-hint">Animate artwork position, rotation, size or opacity. Tracks stay inside this stage. Positions use grid squares.</p>${s.tracks
        .map(
          (t, i) =>
            `<div class="an-track"><div class="an-section-title"><b>Track ${i + 1}</b><button data-action="remove-track" data-track="${i}" aria-label="Remove track ${i + 1}">Remove</button></div><div class="an-options-grid">${[
              ["property", "Property", "position.x", TRACK_PROPERTIES],
              [
                "from",
                "From",
                0,
                t.property === "alpha"
                  ? 0
                  : t.property.startsWith("scale")
                    ? 0.01
                    : t.property.startsWith("position") ||
                        ["width", "height"].includes(t.property)
                      ? -10
                      : -720,
                t.property === "alpha"
                  ? 1
                  : t.property.startsWith("scale")
                    ? 5
                    : t.property.startsWith("position") ||
                        ["width", "height"].includes(t.property)
                      ? 10
                      : 720,
                0.1,
              ],
              [
                "to",
                "To",
                1,
                t.property === "alpha"
                  ? 0
                  : t.property.startsWith("scale")
                    ? 0.01
                    : t.property.startsWith("position") ||
                        ["width", "height"].includes(t.property)
                      ? -10
                      : -720,
                t.property === "alpha"
                  ? 1
                  : t.property.startsWith("scale")
                    ? 5
                    : t.property.startsWith("position") ||
                        ["width", "height"].includes(t.property)
                      ? 10
                      : 720,
                0.1,
              ],
              ["duration", "Track duration (ms)", 1000, 100, s.duration, 50],
              [
                "delay",
                t.fromEnd
                  ? "End offset (ms; negative = earlier)"
                  : "Track delay (ms)",
                0,
                t.fromEnd ? -s.duration : 0,
                t.fromEnd ? 0 : s.duration,
                50,
              ],
              ["ease", "Track easing", "linear", EASES],
              ["loop", "Loop track", false],
              ["pingPong", "Ping-pong loop", false],
              ...(t.loop ? [] : [["fromEnd", "Time from stage end", false]]),
            ]
              .map((f) => input(f, i))
              .join("")}</div></div>`,
        )
        .join(
          "",
        )}<button data-action="add-track" ${s.tracks.length >= 6 ? "disabled" : ""}>+ Property track</button></div>`;
  }
  assetsHTML(recipe) {
    this.mediaLibrary ??= new MediaLibrary(this);
    return this.mediaLibrary.html(recipe);
  }
  // The asset browser opened to choose for something outside a recipe (see MediaLibrary.openFor).
  chooseMedia(options) {
    this.mediaLibrary ??= new MediaLibrary(this);
    this.mediaLibrary.openFor(options);
  }
  // The Activity page follows new entries while it is open: a cheap check each second redraws
  // only when the log changed (each entry also asks for a redraw as it is logged).
  watchActivity() {
    if (this.page !== "activity") { clearInterval(this.activityTimer); this.activityTimer = null; return; }
    // Now playing changes (a start, an end, a removed template) redraw too; otherwise only the running times tick.
    const mark = () => { const l = this.host.logs?.() ?? []; return `${l.length}:${l[0]?.time}:${l[0]?.detail}|${this.nowPlaying().map((r) => r.id).join(",")}`; };
    this.activitySeen = mark();
    if (this.activityTimer) return;
    this.activityTimer = setInterval(() => {
      if (this.page !== "activity" || !this.root?.isConnected) { clearInterval(this.activityTimer); this.activityTimer = null; return; }
      const now = mark();
      if (now !== this.activitySeen) { this.activitySeen = now; this.render(); return; }
      for (const t of this.root.querySelectorAll?.("[data-started]") ?? []) t.textContent = elapsedLabel(Date.now() - Number(t.dataset.started));
    }, 1000);
  }
  nowPlaying() {
    try { return this.host.nowPlaying?.() ?? []; } catch { return []; }
  }
  // The row's picture: its main footage (a paused clip that plays on hover or focus), else the
  // item/condition icon, else a generic mark.
  nowThumbHTML(r) {
    const file = r.asset ? mediaForReference(this.host.catalog?.() ?? [], r.asset)?.file : null;
    if (file) {
      const url = esc(this.host.mediaURL?.(file) ?? file);
      return `<span class="an-now-thumb">${mediaType(file) === "image" ? `<img src="${url}" alt="" loading="lazy">` : `<video muted playsinline preload="metadata" src="${url}" aria-hidden="true"></video>`}</span>`;
    }
    if (r.icon) return `<span class="an-now-thumb is-icon"><img src="${esc(r.icon)}" alt="" loading="lazy"></span>`;
    return `<span class="an-now-thumb is-generic" aria-hidden="true">✦</span>`;
  }
  activityGM() {
    return this.host.isGM ? this.host.isGM() === true : !this.host.playerMode;
  }
  // Exclude ⊘ / Excluded · Undo for one row (GM only); attr is data-index="…" or data-entry="…".
  activityExcludeHTML(origin, name, attr) {
    if (!this.activityGM() || !cleanOrigin(origin)) return "";
    if ((this.activityExcluded ??= new Map()).has(originKey(origin)))
      return `<span class="an-activity-excluded">Excluded · <button type="button" class="an-activity-undo" data-action="activity-undo" ${attr} aria-label="Undo excluding ${esc(name)}" data-tooltip="Play it automatically again">Undo</button></span>`;
    const what = cleanOrigin(origin).type === "recipe" ? "Exclude: disable this recipe (saved now)" : "Exclude: leave this entry out of its catalog";
    return `<button type="button" class="an-activity-btn" data-action="activity-exclude" ${attr} aria-label="Exclude ${esc(name)} from automatic playback" data-tooltip="${what}">⊘</button>`;
  }
  activityHTML() {
    const logs = this.host.logs?.() ?? [], playing = this.nowPlaying(), now = Date.now();
    // One line per animation: its picture, name and how long it has played; stop and leave-out
    // on the right. The asset's name sits in the tooltip.
    const nowChip = (r) => {
      const attr = `data-entry="${esc(r.id)}"`, started = Number(r.startedAt) || now;
      const tip = r.kind === "state" ? "Stop: the condition or effect stays, and animates again when reapplied" : "Stop this animation";
      return `<div class="an-now-row an-now-chip"${r.asset ? ` data-tooltip="${esc(assetLabel(r.asset))}"` : ""}>${this.nowThumbHTML(r)}<b title="${esc(r.name)}">${esc(lookName(r.name))}</b><time data-started="${started}">${esc(elapsedLabel(now - started))}</time><span class="an-now-chip-actions"><button type="button" class="an-activity-btn" data-action="activity-stop" ${attr} aria-label="Stop ${esc(r.name)}" data-tooltip="${tip}">■</button>${this.activityExcludeHTML(r.origin, r.name, attr)}</span></div>`;
    };
    // A small card per token (portrait, name, stop all), side by side in a grid.
    const cards = groupNowPlaying(playing).map((g) => {
      const face = g.portrait ? `<img class="an-now-token" src="${esc(g.portrait)}" alt="" loading="lazy">` : `<span class="an-now-token is-scene" aria-hidden="true">◎</span>`;
      const stopAll = g.rows.length > 1 ? `<button type="button" class="an-activity-btn an-now-stopall" data-action="activity-stop-group" data-entries="${esc(g.rows.map((r) => r.id).join(" "))}" aria-label="Stop all on ${esc(g.name)}" data-tooltip="Stop all ${g.rows.length} on ${esc(g.name)}">■ All</button>` : "";
      return `<div class="an-now-card"><div class="an-now-card-head">${face}<b>${esc(g.name)}</b>${stopAll}</div><div class="an-now-chips">${g.rows.map(nowChip).join("")}</div></div>`;
    }).join("");
    const nowRows = cards ? `<div class="an-now-grid">${cards}</div>` : `<div class="an-empty">Nothing playing right now.</div>`;
    // Only automatic plays that played can be excluded; previews, skips and blocks get no buttons.
    const actionable = (l) => l?.automatic === true && !l.preview && ["Played", "Persistent"].includes(l.status);
    const filter = ACTIVITY_FILTERS[this.activityFilter] ? this.activityFilter : "all";
    // A rerolled check: what paid for it (a Hero Point, a Mythic Point, or a plain reroll).
    const rerollTag = (kind) => { const tag = REROLL_TAGS[kind]; return tag ? `<span class="an-log-tag is-${kind}" data-tooltip="${esc(tag.tip)}"><i class="fa-solid ${tag.icon}"></i> ${esc(tag.label)}</span>` : ""; };
    const fixButton = (f) => (f ? `<button type="button" class="an-activity-fix" data-action="activity-fix"${f.page ? ` data-page="${esc(f.page)}"` : ""}${f.catalog ? ` data-catalog="${esc(f.catalog)}"` : ""}${f.action ? ` data-fix-action="${esc(f.action)}"` : ""}>${esc(f.label)}</button>` : "");
    const history = logs.map((l, i) => [l, i]).filter(([l]) => activityShown(l, filter)).map(([l, i]) => {
      const actions = actionable(l) ? this.activityExcludeHTML(l.origin, l.recipe, `data-index="${i}"`) : "";
      const e = explainEntry(l), fixes = fixButton(e.fix) + fixButton(e.also);
      const badge = l.status === "Blocked" ? "is-missing" : l.status === "Skipped" ? "is-skipped" : "";
      return `<div class="an-log"><time>${esc(l.time)}</time><span class="an-badge ${badge}" data-tooltip="${esc(ACTIVITY_STATUSES[l.status] ?? "")}">${esc(l.status)}</span><div><b>${esc(e.title)}</b>${rerollTag(l.reroll)}<p>${esc(e.text)}</p>${fixes ? `<div class="an-activity-fixes">${fixes}</div>` : ""}</div>${actions ? `<div class="an-activity-actions">${actions}</div>` : ""}</div>`;
    }).join("") || (logs.length ? `<div class="an-empty">Nothing ${esc(ACTIVITY_FILTERS[filter].label.toLowerCase())} yet.</div>` : `<div class="an-empty">No activity yet.<small>Cast a spell or use an item on the canvas, or preview a recipe.</small></div>`);
    const chip = ([id, f]) => `<button type="button" data-action="activity-filter" data-filter="${id}" aria-pressed="${id === filter}" class="${id === filter ? "is-active" : ""}">${f.label}${id === "all" ? "" : ` <small>${logs.filter((l) => activityShown(l, id)).length}</small>`}</button>`;
    const chips = `<div class="an-activity-filters" role="group" aria-label="Show">${Object.entries(ACTIVITY_FILTERS).map(chip).join("")}</div>`;
    // Nothing plays automatically: the page says so, instead of just staying empty.
    // (GM only: a player's catalog animations are played by the GM's client.)
    const off = !this.host.playerMode && this.host.acceptsEvents && !this.host.acceptsEvents() ? `<div class="an-activity-banner" role="status"><b>Nothing plays automatically right now.</b><span>Turn on a catalog's Plug &amp; play, or turn on Play my own recipes automatically in Setup.</span><button type="button" data-action="page" data-page="setup">Open Setup</button></div>` : "";
    return `<div class="an-activity">${off}<div class="an-info">Why did it play, or not?<p>Every automatic event on this screen is listed here as it happens: what played, or why nothing did and what to do about it. Each player sees their own casts on their own Activity page. The list keeps the last 40 events, even after a reload.</p></div><section class="an-activity-section" data-activity="now"><div class="an-activity-head"><h3>Now playing</h3></div>${nowRows}</section><section class="an-activity-section" data-activity="history"><div class="an-activity-head"><h3>History</h3>${chips}</div>${history}</section></div>`;
  }
  // The Activity row a button acts on: a Now playing entry (data-entry) or a History entry (data-index).
  activityRow(b) {
    if (b.dataset.entry) return this.nowPlaying().find((r) => r.id === b.dataset.entry) ?? null;
    const l = (this.host.logs?.() ?? [])[Number(b.dataset.index)];
    return l ? { ...l, name: l.recipe } : null;
  }
  async activityAction(action, b) {
    if (action === "activity-stop-group") {
      const rows = String(b.dataset.entries ?? "").split(" ").map((id) => this.nowPlaying().find((r) => r.id === id)).filter(Boolean);
      for (const row of rows) await this.host.stopAnimation?.(row);
      this.message = `${rows.length} animation${rows.length === 1 ? "" : "s"} stopped.`;
      this.render();
      return true;
    }
    if (!["activity-stop", "activity-exclude", "activity-undo"].includes(action)) return false;
    const row = this.activityRow(b);
    if (!row) { this.render(); return true; }
    if (action === "activity-stop") {
      await this.host.stopAnimation?.(row);
      this.message = `${row.name || "Animation"} stopped.`;
      this.render();
      return true;
    }
    if (!this.activityGM()) return true;
    const key = originKey(row.origin), excluded = (this.activityExcluded ??= new Map());
    if (!key) return true;
    const options = { abilityProfile: abilityProfileForKey, drafts: this.drafts };
    if (action === "activity-exclude") {
      const changed = await setOriginExcluded(this.host, row.origin, true, options);
      excluded.set(key, { changed });
      this.message = cleanOrigin(row.origin).type === "recipe" ? `${row.name || "Recipe"} disabled and saved.` : `${row.name || "Entry"} excluded from its catalog.`;
    } else {
      // Undo reverts only what Exclude changed: an entry that was already excluded stays so.
      if (excluded.get(key)?.changed !== false) await setOriginExcluded(this.host, row.origin, false, options);
      excluded.delete(key);
      this.message = `${row.name || "Entry"} plays automatically again.`;
    }
    this.render();
    return true;
  }
  // One click for every built-in catalog of this system.
  everyCatalogHTML(env) {
    const state = this.host.catalogsOn?.();
    if (!state?.total) return "";
    const all = state.on === state.total;
    return `<section class="an-settings-card"><div><h3>Every catalog</h3><p>${all ? `All ${state.total} catalogs are on: ${esc(catalogListText(env))} animate when used.` : `${state.on} of ${state.total} catalogs are on. Turn them all on in one click: everything animates when used. Exclusions and your own versions stay.`}</p></div><button data-action="use-every-catalog" class="${all ? "an-quiet" : "an-primary"}" ${env.demo || !env.ready || all ? "disabled" : ""}>${all ? "All on ✓" : "Turn every catalog on"}</button></section>`;
  }
  setupHTML(env) {
    const deps = env.dependencies.map((d) => `<div class="an-dependency"><span class="${d.ok ? "an-ok" : "an-missing"}">${d.ok ? "✓" : "!"}</span><div><h3>${esc(d.name)}</h3><p>${esc(d.detail)}</p></div></div>`).join("");
    const ownRecipes = `<section class="an-settings-card"><div><h3>Play my own recipes automatically</h3><p>${env.conflicts.length ? `Other animation modules are on: ${esc(env.conflicts.join(", "))}. Things they animate may play twice.` : "Your saved recipes play when their spell, attack, damage or area happens. The catalogs play on their own."}</p></div><button data-action="automation" class="an-toggle ${this.host.enabled() ? "is-on" : ""}" role="switch" aria-checked="${this.host.enabled()}" ${env.demo || !env.ready ? "disabled" : ""}>${this.host.enabled() ? "On" : "Off"}</button></section>`;
    const guide = `<div class="an-guide"><h3>Get started</h3><ol><li><b>Turn on the catalogs.</b> Use <i>Turn every catalog on</i> above, or open one catalog and switch on its Plug &amp; play.</li><li><b>Try one.</b> Select a token on the canvas (and target another), open any catalog entry and press <i>On canvas</i>.</li><li><b>Make it yours.</b> Press <i>Customize</i> on any entry, or start a <i>New recipe</i> from a template.</li></ol><p>Area spells place a temporary area for previews and remove it afterward. Rerolls and private PF2e messages never animate, and D&amp;D 5e hits and misses are not guessed from armor class.</p><button data-action="restore-starters">Add missing starter recipes</button></div>`;
    return `<div class="an-setup"><section class="an-setup-hero"><span>✧</span><h2>From dice roll to spectacle.</h2><p>Turn on the catalogs and every spell, strike and condition animates. Change any of them later.</p></section>${this.host.openSettings ? `<section class="an-settings-card"><div><h3>Animater settings</h3><p>Every switch in one window: light, motion, the world's life and sound, combat drama and more.</p></div><button type="button" data-action="open-settings"><i class="fa-solid fa-sliders" inert></i> Open settings</button></section>` : ""}${this.activityGM() ? `<section class="an-settings-card"><div><h3>Take the tour</h3><p>Short guided chapters on a practice scene: what each feature does and where you set it. Nothing in your world changes.</p></div><button type="button" data-action="open-tours"><i class="fa-solid fa-graduation-cap" inert></i> Take the tour</button></section>` : ""}<div class="an-setup-grid" data-setup="dependencies">${deps}</div>${this.everyCatalogHTML(env)}${guide}<h3 class="an-setup-subtitle">Fine-tuning</h3>${this.catalogFxControlsHTML(env)}${ownRecipes}</div>`;
  }
  catalogFxControlsHTML(env) {
    const state=this.host.catalogFxSettings?.()??{token:true,scene:true},fx=this.host.fxCatalog?.()??{};
    // FXMaster's card only where FXMaster is active: without it the switch could do nothing (the settings window hides
    // an absent module's rows the same way). Roi: "we removed fxmaster no?" for a card reading "Provider unavailable".
    return [['token','catalogTokenFx','Tokenshade filters','Shader effects on the token',fx.tokenReady],...(fx.sceneReady?[['scene','catalogSceneFx','FXMaster scene effects','Scene effects · GM playback',true]]:[])].map(([kind,key,name,detail,ready])=>`<section class="an-settings-card"><div><h3>${name} in catalog animations</h3><p>${detail} · ${ready?'Available':'Provider unavailable'}</p></div><button data-action="catalog-fx-toggle" data-setting="${key}" data-fx-kind="${kind}" class="an-toggle ${state[kind]?'is-on':''}" role="switch" aria-label="Catalog: ${name}" aria-checked="${state[kind]}" ${env.demo||!this.host.setCatalogFxSetting?'disabled':''}>${state[kind]?'On':'Off'}</button></section>`).join('');
  }
  // New recipe: the two kinds behave differently, so the author picks one up front.
  lastingRecipesAvailable() {
    return !this.host.playerMode && ["pf2e", "sf2e", "dnd5e", "daggerheart", "draw-steel"].includes(this.host.environment?.()?.systemId);
  }
  newChooserHTML() {
    const choice = (action, icon, title, text, example) => `<button class="an-new-choice" data-action="${action}"><span class="an-new-icon">${icon}</span><b>${title}</b><small>${text}</small><small class="an-new-example">${example}</small></button>`;
    return `<div class="an-modal-scrim"><section class="an-modal an-new-chooser" data-modal="new" role="dialog" aria-modal="true" aria-label="New recipe"><h2>What kind of animation?</h2><div class="an-new-choices">${choice("new-action", "✦", "Blank action animation", "Plays once when something happens: a spell is cast, an attack or damage is rolled, an area is placed.", "e.g. Fireball, a sword Strike")}${this.lastingRecipesAvailable() ? choice("new-lasting", "◷", "Blank lasting animation", "Stays on a token while a condition or effect is on it, and stops when it is removed.", "e.g. Frightened, Spell Effect: Shield") : ""}</div><h3 class="an-new-subtitle">Or start from a template</h3><p class="an-hint">Already timed: pick one, change its art, then name what it plays for.</p><div class="an-new-templates">${starterRecipes().map((t) => `<button class="an-new-template" data-action="new-template" data-template="${esc(t.id)}" style="--effect:${esc(t.color)}"><b>${esc(t.name)}</b><small>${esc(t.description)}</small><small class="an-new-example">${t.stages.length} stage${t.stages.length === 1 ? "" : "s"} · ${esc(EVENTS[t.trigger] ?? t.trigger)}</small></button>`).join("")}</div><p class="an-hint">For a particular spell, feat or weapon, open it in its catalog and press <b>Customize</b>: you start from its finished animation.</p><footer><button data-action="new-cancel">Cancel</button></footer></section></div>`;
  }
  importHTML() {
    return `<div class="an-modal-scrim"><section class="an-modal" data-modal="import" role="dialog" aria-modal="true" aria-label="Import Animater ${this.page === "finishers" ? "finishers" : "recipes"}"><h2>Import ${this.page === "finishers" ? "finishers" : "recipes"}</h2><p>Paste an Animater export. Existing IDs are replaced only after review.</p><textarea aria-label="Recipe import JSON" data-import rows="10" placeholder='{"schema":1,"recipes":[…]}'></textarea><div data-import-review role="status"></div><footer><button data-action="cancel-import">Cancel</button><button data-action="review-import">Review import</button><button data-action="confirm-import" class="an-primary" disabled>Import reviewed recipes</button></footer></section></div>`;
  }
  onInput(e) {
    const t = e.target;
    if (studioInput(this, t)) return;
    if (this.tokenshadeStudio?.input(t)) return;
    if(this.mediaLibrary?.input(t))return;
    if(this.dndCatalog?.input(t))return;
    if(this.flashEditor?.input(t))return;
    if (t.hasAttribute?.("data-fragments-scrub")) {
      this.fragmentsPreviewAt = Number(t.value);
      const s = this.recipe()?.stages[Number(t.dataset.index)], svg = t.closest(".an-fragments")?.querySelector(".an-fragments-preview");
      if (s && svg) svg.outerHTML = fragmentsPreviewSVG(s, this.fragmentsPreviewAt);
      return;
    }
    if (t.dataset.builder) {
      this.stopEditorPreview();
      this.builder[t.dataset.builder] =
        t.type === "number" ? Number(t.value) : t.value;
      return;
    }
    if (t.dataset.search) {
      if (t.dataset.search === "recipes") this.search = t.value;
      else if (t.dataset.search === GM_RECIPES_PAGE) this.gmSearch = t.value;
      else if (t.dataset.search === NPC_PAGE) npcAbilitySearch(this, t.value);
      else if (t.dataset.search === "spells") {
        this.spellFilters.search = t.value;
        this.spellPage = 0;
      } else if (abilityProfileForPage(t.dataset.search)) {
        const profile = abilityProfileForPage(t.dataset.search);
        this[profile.filtersKey].search = t.value;
        this[profile.pageKey] = 0;
      } else if (t.dataset.search === "weapons") {
        this.weaponFilters.search = t.value;
        this.weaponPage = 0;
      } else if (["conditions", "effects"].includes(t.dataset.search)) {
        const kind = t.dataset.search === "conditions" ? "condition" : "effect";
        this.stateFilters[kind].search = t.value; this.statePages[kind] = 0;
      } else this.assetSearch = t.value;
      this.scheduleSearchRender();
      return;
    }
    if (t.matches("[data-import]")) {
      this.pendingImport = [];
      this.root.querySelector('[data-action="confirm-import"]').disabled = true;
      this.root.querySelector("[data-import-review]").textContent = "";
      return;
    }
    if (t.dataset.field === "fxLayer" && !["range", "color", "number", "text"].includes(t.type)) return;
    if (t.dataset.field) this.updateField(t);
  }
  onChange(e) {
    if(this.creatureShowcase?.change(e.target))return;
    if(this.damageShowcase?.change(e.target))return;
    if(this.mediaLibrary?.change(e.target))return;
    if(this.flashEditor?.change(e.target))return;
    if(this.tokenshadeStudio?.change(e.target))return;
    // The guided tour's practice finisher (listed while a tour runs) is never stored as the default
    // or linked to an entry: keyboard users can reach these pickers mid-tour.
    if ((e.target.hasAttribute("data-finisher-link") || e.target.hasAttribute("data-finisher-default")) && e.target.value === TOUR_PRACTICE_ID) { this.render(); return; }
    if (e.target.hasAttribute("data-finisher-link")) { void this.linkFinisherTo(e.target.dataset.finisherLink, e.target.value, e.target.dataset.finisherUuid); return; }
    if (e.target.hasAttribute("data-finisher-add")) { const name = e.target.value; e.target.value = ""; if (name.trim()) this.addFinisherName(name); return; }
    if (e.target.hasAttribute("data-finisher-player")) { this.togglePlayer(e.target.dataset.finisherPlayer, e.target.checked); return; }
    if (e.target.hasAttribute("data-finisher-default-ending")) { void this.host.setDefaultFinisherEnding?.(e.target.value).then(() => this.render(), (error) => { this.message = error.message; this.render(); }); return; }
    if (e.target.hasAttribute("data-finisher-default")) { void this.host.setDefaultFinisher(e.target.value).then(() => this.render(), (error) => { this.message = error.message; this.render(); }); return; }
    if(e.target.hasAttribute('data-dnd-variant')||e.target.dataset.dndFilter||e.target.dataset.dndOption){void this.dndCatalog?.change(e.target).catch(error=>{this.message=error.message;this.render();});return;}
    if (e.target.hasAttribute("data-state-damage")) { this.stateDamageType = e.target.value; this.render(); return; }
    if (e.target.hasAttribute("data-state-aura-variant")) { this.stateAuraVariant = e.target.value; this.render(); return; }
    if (e.target.dataset.stateFilter) {
      const kind = this.page === "conditions" ? "condition" : "effect";
      this.stateFilters[kind][e.target.dataset.stateFilter] = e.target.value; this.statePages[kind] = 0; this.render(); return;
    }
    if (e.target.dataset.weaponFilter) {
      this.weaponFilters[e.target.dataset.weaponFilter] = e.target.value;
      this.weaponPage = 0;
      if (e.target.dataset.weaponFilter === "mode" && e.target.value !== "all") this.weaponMode = e.target.value;
      this.render(); return;
    }
    if (e.target.dataset.abilityVolume) {
      this.stopEditorPreview();
      const profile = abilityProfileForKey(e.target.dataset.abilityVolume), set = profile ? this.host[profile.setStateKey] : this.host.setWeaponCatalogState;
      void set({ soundVolume: Math.max(0, Math.min(1, Number(e.target.value) / 100)) }).then(() => this.render()).catch(error => { this.message = error.message; this.render(); });
      return;
    }
    const abilityFilter = ["feat", "action", "feature"].map((key) => [abilityProfileForKey(key), e.target.dataset[key + "Filter"]]).find(([, field]) => field);
    if (abilityFilter) {
      const [profile, field] = abilityFilter;
      this[profile.filtersKey][field] = e.target.value;
      this[profile.pageKey] = 0;
      this.render();
      return;
    }
    if (e.target.hasAttribute("data-catalog-volume")) {
      this.stopEditorPreview();
      void this.host
        .setCatalogState({
          soundVolume: Math.max(0, Math.min(1, Number(e.target.value) / 100)),
        })
        .then(() => this.render())
        .catch((error) => {
          this.message = error.message;
          this.render();
        });
      return;
    }
    if (e.target.dataset.catalogFilter) {
      this.spellFilters[e.target.dataset.catalogFilter] = e.target.value;
      this.spellPage = 0;
      this.render();
      return;
    }
    if (e.target.dataset.builder) {
      this.builder[e.target.dataset.builder] =
        e.target.type === "number" ? Number(e.target.value) : e.target.value;
      this.render();
      return;
    }
    if (e.target.dataset.field) {
      this.updateField(e.target, true);
      this.render();
    }
  }
  // `final`: the value is done (a change event); while typing, an unfinished number waits.
  updateField(t, final = false) {
    if (this.busy) return;
    this.stopEditorPreview();
    const r = this.edit();
    if (!r) return;
    let s =
      t.dataset.index !== undefined ? r.stages[Number(t.dataset.index)] : r;
    if (t.dataset.track !== undefined) s = s.tracks[Number(t.dataset.track)];
    const key = t.dataset.field,
      previous = s[key];
    const before = { ...s };
    if (key === "fxLayer") {
      applyTokenFxEdit(s, this.tokenFxPreset(s), t.dataset, t);
      const out = t.type === "range" ? t.nextElementSibling : null;
      if (out?.tagName === "OUTPUT") out.textContent = t.value;
      return;
    }
    if (key === "fxSpeed" && t.type === "range") {
      const out = t.nextElementSibling;
      if (out?.tagName === "OUTPUT") out.textContent = `${t.value}×`;
    }
    if (key === "keyframe") {
      const stage = r.stages[Number(t.dataset.index)], i = Number(t.dataset.kfIndex), field = t.dataset.kfField, kfs = normalizeKeyframes(stage.keyframes);
      const value = field === "sharp" ? t.checked : field === "ease" ? t.value : Number(t.value);
      stage.keyframes = field === "at" ? moveKeyframeTime(kfs, i, value / stage.duration) : normalizeKeyframes(kfs.map((k, j) => (j === i ? { ...k, [field]: value } : k)));
      return;
    }
    if (key.startsWith("finisher.")) {
      r.finisher = normalizeFinisher({ ...r.finisher, [key.slice(9)]: t.type === "number" ? Number(t.value) : t.value });
      return;
    }
    if (key === 'teleportStyle') {
      const style = TELEPORT_STYLES[t.value];
      if (style) { s.teleportOut = style.out; s.teleportIn = style.in; }
      return;
    }
    if ((key === "startMode" || key === "startRef") && t.dataset.index !== undefined) {
      const i = Number(t.dataset.index);
      const snapshot = clone(r.stages);
      if (key === "startRef") {
        s.startRef = t.value;
      } else if (t.value === "after" || t.value === "with") {
        s.startMode = t.value;
        // Always name the stage it follows, so moving rows never changes timing.
        if (!s.startRef) s.startRef = (i > 0 ? r.stages[i - 1] : r.stages[1])?.stageId;
      } else if (t.value === "time") {
        // Freeze the current resolved start as a plain time.
        const at = sampleRecipe(r).stages[i]?.delay ?? s.delay ?? 0;
        delete s.startMode; delete s.startRef; s.afterStage = ""; s.delay = Math.round(at);
      }
      linkStartModes(r.stages);
      try { timedStages(r, 0); this.message = "Start updated. Save recipe to apply."; }
      catch {
        r.stages = snapshot;
        this.message = "Those stages would wait on each other. Choose a stage that starts earlier.";
      }
      return;
    }
    // Numbers are checked as they are typed: a blank "Off" field means 0, another blank keeps
    // the old value, and anything out of range is pulled back to the nearest limit, with a note.
    if (t.type === "number") {
      const bound = (v, none) => (v === "" || v === undefined || v === null ? none : Number(v));
      const lo = bound(t.min, -Infinity), hi = bound(t.max, Infinity);
      if (!final && (t.value === "" || !(Number(t.value) >= lo && Number(t.value) <= hi))) return;
      if (t.value === "") {
        if (t.placeholder !== "Off") { this.message = "That field needs a number; the previous value is kept."; return; }
        t.value = "0";
      }
      const v = Number(t.value), min = lo, max = hi;
      if (!Number.isFinite(v)) { this.message = "That field needs a number; the previous value is kept."; return; }
      if (v < min || v > max) {
        const fixed = Math.min(max, Math.max(min, v)), label = t.closest("label")?.firstChild?.textContent?.trim() || "That value";
        t.value = String(fixed);
        this.message = `${label} goes from ${min} to ${max}; set to ${fixed}.`;
      }
    }
    // A typed sound path: once the file's length is known, the stage runs that long (so the
    // sound is not cut off at the table, where it plays for exactly the stage's length).
    if (key === "soundFile" && final && t.value && typeof globalThis.Audio === "function") {
      const id = r.id, stageId = s.stageId, audio = new globalThis.Audio();
      audio.preload = "metadata";
      audio.addEventListener("loadedmetadata", () => {
        const ms = Math.round(audio.duration * 1000), stage = this.drafts.get(id)?.stages.find((x) => x.stageId === stageId);
        if (!stage || stage.soundFile !== t.value || !Number.isFinite(ms) || ms <= 0) return;
        stage.duration = Math.min(30000, Math.max(100, ms));
        this.message = `Sound is ${(ms / 1000).toFixed(2)} s long; the stage now lasts that long.`;
        this.render();
      }, { once: true });
      audio.src = this.host.mediaURL?.(t.value) ?? t.value;
    }
    resetPiecesOnPattern(s, key);
    s[key] =
      t.type === "checkbox"
        ? t.checked
        : t.type === "number" || t.type === "range" ||
            [
              "delay",
              "duration",
              "scale",
              "opacity",
              "distance",
              "intensity",
              "fxStrength",
              "fxSpeed",
            ].includes(key)
          ? (t.dataset.scale ? (Number(t.dataset.scale) >= 1 ? Math.round(Number(t.value) * Number(t.dataset.scale)) : Number(t.value) * Number(t.dataset.scale)) : Number(t.value))
          : key === "assets"
            ? t.value
                .split(",")
                .map((v) => v.trim())
                .filter(Boolean)
            : t.value;
    if (key === "assets") keepPickedAsset(s);
    if (key === 'matchScope') {
      if (isWideScope(s.matchScope)) {
        s.itemUuid = '';
        // All melee or all ranged is its own weapon use; a category leaves it free.
        if (Object.hasOwn(STRIKE_SCOPES, s.matchScope)) s.weaponMode = s.matchScope;
        else if (Object.hasOwn(STRIKE_SCOPES, previous ?? '')) delete s.weaponMode;
        delete s.activityId;
        delete s.catalogEntry;
      } else {
        delete s.matchScope;
        if (Object.hasOwn(STRIKE_SCOPES, previous ?? '')) delete s.weaponMode;
      }
    }
    if (key === 'trigger' && isWideScope(s.matchScope) && !['attack', 'damage'].includes(s.trigger)) {
      if (Object.hasOwn(STRIKE_SCOPES, s.matchScope)) delete s.weaponMode;
      delete s.matchScope;
    }
    if (key === "volume" && t.type === "range") {
      const field = t.closest(".an-volume-field");
      const readout = field?.querySelector("[data-volume-readout]");
      if (readout) readout.textContent = `${Math.round(Number(t.value) * 100)}%`;
      const audio = field?.parentElement?.querySelector(".an-sound-listen");
      if (audio) { audio.volume = Number(t.value); audio.dataset.cueVolume = t.value; }
    }
    if (t.dataset.fxOption) {
      const option=t.dataset.fxOption;
      s.fxOptions={...(before.fxOptions ?? {})};
      if(t.dataset.fxColorPart) {
        const current=s.fxOptions[option] ?? this.host.fxCatalog?.().effects.find(e=>e.category===s.fxCategory && e.type===s.fxType)?.fields.find(f=>f.key===option)?.value ?? {value:'#ffffff',apply:false};
        s.fxOptions[option]={...current,[t.dataset.fxColorPart]:t.type==='checkbox'?t.checked:t.value};
      } else s.fxOptions[option]=t.type==='checkbox'?t.checked:t.type==='number'?Number(t.value):t.value;
    }
    if(key==='fxTint'&&t.type==='checkbox') {
      s.fxTint=t.checked?before.fxTint||'#ffffff':'';
      const color=this.root.querySelector(`input[type="color"][data-field="fxTint"][data-index="${t.dataset.index}"]`);
      if(color){color.disabled=!t.checked;color.value=s.fxTint||'#ffffff';}
    }
    if(key==='fxCategory'){s.fxType='';s.fxOptions={};}
    if(key==='fxType')s.fxOptions={};
    if(key==='fxLibrary')s.fxPreset='';
    // A new preset starts the stage over from that preset's own layers.
    if(key==='fxLibrary'||key==='fxPreset')delete s.fxLayers;
    if(key==='kind' && OPTIONAL_FX_KINDS.has(s.kind)) {
      s.assets=[];
      if(s.kind==='tokenfx'){s.subject='source';s.fxLibrary??='tokenshade';s.fxPreset??='';}
      else {s.fxCategory??='particle';s.fxType??='';s.fxOptions??={};}
    }
    if (key === "kind" && s.kind === "motion") {
      s.motion ??= "lunge";
      s.subject ??= "source";
      s.distance ??= 0.35;
      s.intensity ??= 1;
    }
    // A push or pull moves the targets: 2 squares, only on a hit, unless changed.
    if (key === "motion" && MOVE_MOTIONS.has(s.motion) && !MOVE_MOTIONS.has(previous)) {
      s.subject = "targets";
      s.targetSelection ??= "all";
      s.squares ??= 2;
      s.requiresHit ??= true;
      s.duration = Math.max(400, Math.min(Number(s.duration) || 600, 1200));
    }
    if (key === "motion" && isPathMotion(s)) {
      if (!isPathMotion({ ...s, motion: previous })) {
        s.distance = s.motion === "dodge" ? .55 : 8;
        s.duration = Math.max(s.duration, s.motion === "dodge" ? 1600 : 2200);
        s.intensity = .6;
        s.motionArrival = 45;
        s.motionHold = 25;
        s.motionEndpoint = "near";
        s.motionHeading = "toward";
        s.jumpHeight = .8;
        s.arrivalLift = 0;
        s.stopGap = .1;
      }
      s.motionRange = s.motion === "dodge" ? "distance" : s.motionRange ?? "target";
    }
    // A keyframed path always carries its keyframes, so a held finisher path can show its length at once.
    if (key === "motion" && s.motion === "path" && !Array.isArray(s.keyframes)) s.keyframes = normalizeKeyframes(s.keyframes);
    if (key === "motionArrival") s.motionHold = Math.min(s.motionHold ?? 25, 90 - s.motionArrival);
    if (key === "motionRange" && previous !== s.motionRange) {
      s.distance = s.motionRange === "distance" ? Math.min(s.distance ?? 1.4, 1.4) : s.distance <= 2 ? 8 : s.distance ?? 8;
    }
    if (
      [
        "afterStage",
        "timingAnchor",
        "startOffset",
        "moveDelay",
        "duration",
        "motion",
        "kind",
      ].includes(key)
    ) {
      try {
        timedStages(r, 0);
      } catch (error) {
        Object.assign(s, before);
        this.message = error.message;
        return;
      }
    }
    if (key === "soundFile") delete s.optionalSound;
    if (
      key === "kind" &&
      !["motion", "sprite", "aura", "sound", "tokenfx"].includes(s.kind)
    )
      delete s.subject;
    if (["anchorX", "anchorY"].includes(key)) s.customAnchor = true;
    if (t.dataset.track !== undefined) {
      if (key === "loop" && s.loop) s.fromEnd = false;
      if (key === "fromEnd") s.delay = 0;
      if (key === "property") {
        s.from = ["alpha", "scale.x", "scale.y"].includes(s.property) ? 1 : 0;
        s.to =
          s.property === "alpha"
            ? 0
            : s.property.startsWith("scale")
              ? 1.2
              : s.property === "rotation"
                ? 90
                : -0.5;
      }
    }
    if (["delay", "duration"].includes(key)) {
      const duration = recipeDuration(r);
      const time = this.root.querySelector("[data-preview-time]");
      if (time) time.textContent = `0.0 / ${(duration / 1000).toFixed(1)}s`;
      const progress = this.root.querySelector("[data-recipe-progress]");
      if (progress) {
        progress.max = duration || 1;
        progress.value = 0;
      }
    }
    const status = this.root.querySelector("[data-preview-status]");
    if (status) status.textContent = "Ready · preview current draft";
    const save = this.root.querySelector('[data-action="save"]');
    if (save) {
      save.disabled = false;
      save.textContent = r.finisher ? "Save finisher" : "Save recipe";
    }
  }
  async onDrop(e) {
    const stage = e.target.closest("[data-stage-drag]");
    if (this.stageDrag !== null && stage) {
      e.preventDefault();
      if (!this.busy)
        this.moveStage(this.stageDrag, Number(stage.dataset.stageDrag));
      return;
    }
    if (this.busy) return;
    if (!e.target.closest(".an-binding")) return;
    e.preventDefault();
    try {
      const data = JSON.parse(e.dataTransfer.getData("text/plain"));
      // A PF2e sheet's Attacks entry (a basic unarmed or other synthetic strike has no Item to link):
      // a finisher adds the strike's name, unlinked.
      const strike = this.recipe()?.finisher ? strikeFromDrag(data, (uuid) => this.host.resolveActor?.(uuid) ?? globalThis.fromUuidSync?.(uuid, { strict: false }) ?? null) : null;
      if (strike) { this.addFinisherName(strike.name); return; }
      // An effect recipe also binds an Active Effect (a spell's effect from its sheet or compendium).
      const effect = data.type === "ActiveEffect" && this.recipe()?.trigger === "effect";
      if ((data.type !== "Item" && !effect) || !data.uuid)
        throw Error(data.type === "ActiveEffect" ? "Drop an effect on a Condition / effect recipe." : "Drop a Foundry item here.");
      const item = await this.host.resolveItem(data.uuid);
      if (!item) throw Error(`${effect ? "Effect" : "Item"} could not be resolved.`);
      // A finisher applies to many names: the drop adds one card (linked to the item), never a single bound item.
      if (this.recipe()?.finisher) { this.addFinisherName(item.name, item.uuid); return; }
      const r = this.edit();
      r.itemUuid = item.uuid;
      delete r.matchScope;
      if (r.lifecycle === "document") r.stateEntry = "";
      r.match = item.name;
      this.message = `Bound to ${item.name}. Save recipe to apply.`;
      this.render();
    } catch (error) {
      this.message = error.message;
      this.render();
    }
  }
  // A finisher's Applies-to card list, edited in the draft (unsaved until Save). `uuid`: the dropped
  // item, remembered for that name's card; a typed name has none.
  togglePlayer(id, on) {
    const r = this.edit();
    if (!r?.finisher) return;
    const had = r.finisher.players ?? [];
    const next = id === "*" ? (on ? ["*"] : []) : on ? [...had.filter((x) => x !== "*"), id] : had.filter((x) => x !== id);
    r.finisher = normalizeFinisher({ ...r.finisher, players: [...new Set(next)] });
    this.render();
  }
  addFinisherName(name, uuid) {
    const current = this.recipe(), was = String(current?.match ?? ""), next = addFinisherName(was, name), added = String(name ?? "").trim();
    const finisher = current?.finisher, linked = uuid ? linkFinisherItem(finisher, added, uuid) : finisher;
    // A name already there (and already linked to this item) leaves the recipe untouched (not marked unsaved).
    if (next === addFinisherName(was, "") && linked === finisher) this.message = added ? `${added} is already in Applies to.` : this.message;
    // Finishers match by name; an older drop's hidden itemUuid goes with any edit.
    else { const r = this.edit(); r.match = next; r.itemUuid = ""; r.finisher = linkFinisherItem(r.finisher, added, uuid); this.message = next === was ? `Linked ${added} to its item. Save to apply.` : `Added ${added}. Save to apply.`; }
    this.render();
  }
  // Feats, Actions and Features pages: data-action "<key>-auto", "select-<key>"…
  async abilityAction(action, b) {
    const match = /^(?:(select|use|copy)-(feat|action|feature)|(feat|action|feature)-(sound|page|reset|auto|exclude|motion|pause))$/.exec(action);
    if (!match) return false;
    const profile = abilityProfileForKey(match[2] ?? match[3]), verb = match[1] ?? match[4], catalog = profile.catalog, noun = profile.noun;
    const getState = () => catalog.normalizeState(this.host[profile.stateKey]?.()), setState = (change) => this.host[profile.setStateKey](change);
    const selected = this[profile.selectedKey];
    if (verb === "sound") { await setState({ sound: !getState().sound }); this.render(); return true; }
    if (verb === "select") {
      if (selected === b.dataset.id) return true;
      this[profile.selectedKey] = b.dataset.id; this.stageIndex = 0; this.render(); return true;
    }
    if (verb === "page") { this[profile.pageKey] = Math.max(0, Number(b.dataset.index)); this.render(); return true; }
    if (verb === "reset") {
      for (const field of Object.keys(this[profile.filtersKey])) this[profile.filtersKey][field] = field === "search" ? "" : "all";
      this[profile.pageKey] = 0; this.render(); return true;
    }
    if (["auto", "exclude", "motion"].includes(verb)) {
      const env = this.host.environment();
      if (env.demo || !pf2eCatalogsLive(env) || !env.ready)
        throw Error(`Configure ${noun} animations inside a PF2e world with Sequencer and JB2A active.`);
      const state = catalog.normalizeState(this.host[profile.stateKey]());
      if (verb === "auto") {
        const enabled = !(state.enabled && state.scope === "all" && (state.independent || this.host.enabled()));
        await setState({ enabled, scope: "all", independent: true, preferCatalog: true });
        this.message = enabled
          ? `Active ${noun} catalog enabled. Send an active ${noun} to chat to play; manual entries stay manual.`
          : `${profile.label} catalog paused. Spell settings preserved.`;
      } else await setState(verb === "motion"
        ? { motion: state.motion === false }
        : { excluded: state.excluded.includes(b.dataset.id ?? selected) ? state.excluded.filter((id) => id !== (b.dataset.id ?? selected)) : [...state.excluded, b.dataset.id ?? selected] });
      this.render(); return true;
    }
    if (verb === "use") {
      const env = this.host.environment();
      if (env.demo || !pf2eCatalogsLive(env) || !env.ready)
        throw Error(`Use ${noun} animations inside a PF2e world with Sequencer and JB2A active.`);
      const feat = catalog.entry(selected);
      if (!feat || feat.trigger === "manual") throw Error(`This ${noun} uses manual playback.`);
      await setState(catalog.use(this.host[profile.stateKey](), feat.id));
      this.message = feat.rider ? `${feat.name} uses its catalog animation. Roll Strike damage that includes it to play.` : `${feat.name} uses its catalog animation. Send the ${noun} to chat to play.`;
      this.render(); return true;
    }
    if (verb === "pause") {
      await setState({ enabled: false });
      this.message = `${profile.label} catalog paused. Spell settings preserved.`;
      this.render(); return true;
    }
    if (verb === "copy") {
      const recipe = this.recipe();
      const saved = this.host.recipes().find((r) => r.id === recipe.id || r.itemUuid === recipe.itemUuid);
      if (!saved) await this.host.save([...this.host.recipes(), recipe]);
      const state = this.host[profile.stateKey]?.();
      if (state) await setState({
        selected: (state.selected ?? []).filter((id) => id !== selected),
        customized: [...new Set([...(state.customized ?? []), selected])],
      });
      this.selected = saved?.id ?? recipe.id; this.page = "recipes"; this.studio = true; this.studioTime = 0; this.stageIndex = 0; this.search = ""; this.category = "All";
      this.render(); return true;
    }
    return false;
  }
  // Tucks the window away for a canvas preview or table playback. The answer restores it once;
  // Stop (this.untuck) and a time limit also restore it, so a playback that never settles
  // cannot leave the window minimized for good.
  async tuckForPlayback(limitMs = 30000) {
    const restore = await this.host.tuckWindow?.().catch(() => null);
    if (!restore) return null;
    let timer = null;
    const once = async () => {
      if (this.untuck !== once) return;
      this.untuck = null;
      clearTimeout(timer);
      await restore().catch(() => {});
    };
    this.untuck = once;
    timer = setTimeout(() => void once(), limitMs);
    return once;
  }
  async onClick(e) {
    const b = e.target.closest("[data-action]");
    if (!b || b.disabled) return;
    e.preventDefault();
    let action = b.dataset.action;
    if (this.busy && action !== "stop") return;
    // A flash tile's right-click menu closes once used.
    if (action.startsWith("flash-") && b.closest(".an-st-menu")) this.root.querySelector(".an-st-menu")?.remove();
    // A recipe card's right-click menu acts on that recipe as if it were open.
    if (action.startsWith("recipe-menu-")) {
      this.root.querySelector(".an-st-menu")?.remove();
      if (this.selected !== b.dataset.id) { this.stageIndex = 0; this.studioTime = 0; }
      this.selected = b.dataset.id;
      if (action === "recipe-menu-open") { this.studio = true; this.render(); return; }
      action = { "recipe-menu-duplicate": "duplicate", "recipe-menu-share": "copy-share-code", "recipe-menu-macro": "copy-macro" }[action] ?? "delete";
    }
    try {
      // The guided tour's practice finisher is never saved, copied or deleted (Ctrl+S clicks Save too).
      if (["save", "duplicate", "delete", "copy-share-code", "copy-macro"].includes(action) && this.recipe()?.id === TOUR_PRACTICE_ID) return;
      if (action === "finisher-tours") { this.showFinisherTours = !this.showFinisherTours; this.render(); return; }
      if (action === "finisher-tour") {
        this.showFinisherTours = false;
        runFinisherTour(this, b.dataset.finisherTour).catch((error) => { this.message = error.message; this.render(); });
        return;
      }
      if(await this.mediaLibrary?.action(action,b))return;
      if(await this.dndCatalog?.action(action,b))return;
      if(await this.flashEditor?.action(action,b))return;
      if (await this.activityAction(action, b)) return;
      if (await handleStateCatalogAction(this, action, b)) return;
      if (await handleFlaggedAction(this, action, b)) return;
      if (await this.tokenshadeStudio?.action(action, b)) return;
      if (action === "item-details") {
        await openCatalogDetails(this, b.dataset.kind, b.dataset.id);
        return;
      }
      if (action === "select-weapon") {
        if (this.selectedWeapon === b.dataset.id) return;
        this.selectedWeapon = b.dataset.id;
        const weapon = catalogWeapon(this.selectedWeapon);
        this.weaponMode = weapon.modes.find(m => m.mode === this.weaponFilters.mode)?.mode ?? weapon.modes[0].mode;
        this.stageIndex = 0; this.render(); return;
      }
      if (action === "weapon-mode") { if (this.weaponMode === b.dataset.mode) return; this.weaponMode = b.dataset.mode; this.stageIndex = 0; this.render(); return; }
      if (action === "weapon-page") { this.weaponPage = Math.max(0, Number(b.dataset.index)); this.render(); return; }
      if (action === "weapon-reset") { for (const key of Object.keys(this.weaponFilters)) this.weaponFilters[key] = key === "search" ? "" : "all"; this.weaponPage = 0; this.render(); return; }
      if (action === "weapon-surface" && this.host.setSurfaceSounds) { await this.host.setSurfaceSounds(!this.host.surfaceSounds()); this.message = "Weapon catalog settings updated."; this.render(); return; }
      if (["weapon-auto", "weapon-pause", "weapon-exclude", "weapon-motion", "weapon-sound", "weapon-surface", "use-weapon"].includes(action)) {
        const env = this.host.environment(), state = normalizeWeaponCatalogState(this.host.weaponCatalogState?.());
        if (!["weapon-sound", "weapon-surface", "weapon-motion"].includes(action) && (env.demo || !pf2eCatalogsLive(env) || !env.ready)) throw Error("Configure automatic weapon animations inside a PF2e world.");
        const change = action === "weapon-auto" ? { enabled: !(state.enabled && state.scope === "all" && (state.independent || this.host.enabled())), independent: true, scope: "all", preferCatalog: true }
          : action === "weapon-pause" ? { enabled: false }
          : action === "weapon-motion" ? { motion: !state.motion }
          : action === "weapon-sound" ? { sound: !state.sound }
          : action === "weapon-surface" ? { surfaceSound: !state.surfaceSound }
          : action === "use-weapon" ? useCatalogWeapon(state, this.selectedWeapon)
          : { excluded: state.excluded.includes(b.dataset.id ?? this.selectedWeapon) ? state.excluded.filter(id => id !== (b.dataset.id ?? this.selectedWeapon)) : [...state.excluded, b.dataset.id ?? this.selectedWeapon] };
        await this.host.setWeaponCatalogState(change);
        this.message = action === "use-weapon" ? "Weapon enabled. The rolled usage selects melee, ranged or thrown automatically." : "Weapon catalog settings updated.";
        this.render(); return;
      }
      if (action === "copy-weapon") {
        const recipe = this.recipe(), saved = this.host.recipes().find(r => r.id === recipe.id || r.itemUuid === recipe.itemUuid && r.weaponMode === recipe.weaponMode);
        if (!saved) await this.host.save([...this.host.recipes(), recipe]);
        const state = normalizeWeaponCatalogState(this.host.weaponCatalogState?.()), key = weaponCustomizationKey(this.selectedWeapon, recipe.weaponMode);
        await this.host.setWeaponCatalogState({ customized: [...new Set([...state.customized, key])] });
        this.selected = saved?.id ?? recipe.id; this.page = "recipes"; this.studio = true; this.studioTime = 0; this.search = ""; this.category = "All"; this.stageIndex = 0;
        this.render(); return;
      }
      if (await this.abilityAction(action, b)) return;
      if (this.page===SHOWCASE_PAGE && await this.creatureShowcase?.action(action,b)) return;
      if (this.page===DAMAGE_SHOWCASE_PAGE && await (this.damageShowcase ??= new DamageShowcaseUI(this)).action(action,b)) return;
      if (await npcAbilityAction(this, action, b)) return;
      if (action === "select-spell") {
        if (this.selectedSpell === b.dataset.id) return;
        this.selectedSpell = b.dataset.id;
        this.stageIndex = 0;
        this.render();
        return;
      }
      if (action === "catalog-page") {
        this.spellPage = Math.max(0, Number(b.dataset.index));
        this.render();
        return;
      }
      if (action === "catalog-reset") {
        for (const field of Object.keys(this.spellFilters))
          this.spellFilters[field] = field === "search" ? "" : "all";
        this.spellPage = 0;
        this.render();
        return;
      }
      if (action === "audition-sound") {
        const audio = b.closest(".an-sound-cue")?.querySelector("audio");
        if (!audio) return;
        if (!audio.paused) {
          audio.pause();
          return;
        }
        this.stopEditorPreview();
        audio.volume = Number(audio.dataset.cueVolume);
        audio.currentTime = 0;
        await audio.play();
        return;
      }
      if (
        [
          "catalog-auto",
          "catalog-exclude",
          "catalog-motion",
          "catalog-sound",
        ].includes(action)
      ) {
        const state = normalizeCatalogState(this.host.catalogState());
        if (action === "catalog-auto") {
          const enabled = !(
            state.enabled &&
            state.scope === "all" &&
            (state.independent || this.host.enabled())
          );
          await this.host.setCatalogState({
            enabled,
            scope: "all",
            independent: true,
            preferCatalog: true,
          });
          this.message = enabled
            ? "Entire catalog enabled. Cast normally; use Customize for your own versions."
            : "Catalog paused. Custom recipe automation stays available.";
          this.render();
          return;
        }
        await this.host.setCatalogState(
          action === "catalog-motion"
            ? { motion: state.motion === false }
            : action === "catalog-sound"
              ? { sound: state.sound === false }
              : {
                  excluded: state.excluded.includes(b.dataset.id ?? this.selectedSpell)
                    ? state.excluded.filter((id) => id !== (b.dataset.id ?? this.selectedSpell))
                    : [...state.excluded, b.dataset.id ?? this.selectedSpell],
                },
        );
        this.render();
        return;
      }
      if (action === "use-spell") {
        const env = this.host.environment();
        if (env.demo || !pf2eCatalogsLive(env) || !env.ready)
          throw Error(
            "Use catalog animations inside a PF2e world with Sequencer and JB2A active.",
          );
        const spell = catalogSpell(this.selectedSpell);
        if (!spell || spell.trigger === "manual")
          throw Error("This animation uses manual playback.");
        await this.host.setCatalogState(
          useCatalogSpell(this.host.catalogState(), spell.id),
        );
        this.message = `${spell.name} uses the catalog animation. Cast normally; no recipe configuration needed.`;
        this.render();
        return;
      }
      if (action === "catalog-pause") {
        await this.host.setCatalogState({ enabled: false });
        this.message = "Catalog paused. Saved recipes keep their settings.";
        this.render();
        return;
      }
      if (action === "copy-spell") {
        const recipe = this.recipe();
        const saved = this.host
          .recipes()
          .find((r) => r.id === recipe.id || r.itemUuid === recipe.itemUuid);
        if(!saved && !recipe.stages[0].assets.length){
          this.drafts.set(recipe.id,recipe);
          this.dirty.add(recipe.id);
        }else if (!saved) await this.host.save([...this.host.recipes(), recipe]);
        const state = this.host.catalogState?.();
        if (state)
          await this.host.setCatalogState({
            selected: (state.selected ?? []).filter(
              (id) => id !== this.selectedSpell,
            ),
            customized: [
              ...new Set([...(state.customized ?? []), this.selectedSpell]),
            ],
          });
        this.selected = saved?.id ?? recipe.id;
        this.page = "recipes";
        this.studio = true;
        this.studioTime = 0;
        this.stageIndex = 0;
        this.search = "";
        this.category = "All";
        this.render();
        return;
      }
      if (action === "recipe-preview") {
        await this.playEditorPreview();
        return;
      }
      if (["fx-layers-reset", "fx-layer-remove", "fx-layer-move", "fx-preset-save", "fx-preset-delete"].includes(action)) {
        const r = this.edit(), s = r?.stages[Number(b.dataset.index)];
        if (!s || s.kind !== "tokenfx") return;
        this.stopEditorPreview();
        if (action === "fx-preset-save") {
          const name = this.root.querySelector(`[data-fx-preset-name="${b.dataset.index}"]`)?.value ?? "";
          await this.host.saveTokenFxPreset(name, layersOf(s, this.tokenFxPreset(s)));
          s.fxLibrary = "tokenshade-custom"; s.fxPreset = name.trim().slice(0, 80); delete s.fxLayers;
          this.message = `Saved “${s.fxPreset}” to My presets.`;
        } else if (action === "fx-preset-delete") {
          if (!(await this.host.confirm?.(`Delete the preset “${s.fxPreset}” for every recipe in this world? This stage keeps its effect.`))) return;
          // The stage keeps the effect as its own copy, so nothing that used it goes blank.
          const layers = layersOf(s, this.tokenFxPreset(s)), name = s.fxPreset;
          await this.host.deleteTokenFxPreset(name);
          Object.assign(s, { fxLibrary: "tokenshade", fxPreset: "", fxLayers: layers });
          this.message = `Deleted “${name}” from My presets.`;
        } else tokenFxAction(action, s, this.tokenFxPreset(s), b.dataset);
        this.render();
        return;
      }
      if (action === "browse-sound" || action === "browse-tokenfx") {
        this.mediaLibrary ??= new MediaLibrary(this);
        this.mediaLibrary.open(action==='browse-sound'?'audio':'tokenfx');
        return;
      }
      if (action === "add-track" || action === "remove-track") {
        const s = this.edit().stages[this.stageIndex];
        s.tracks ??= [];
        if (action === "remove-track")
          s.tracks.splice(Number(b.dataset.track), 1);
        else if (s.tracks.length < 6)
          s.tracks.push({
            property: "position.y",
            from: 0,
            to: -0.5,
            duration: Math.min(1000, s.duration),
            delay: 0,
            ease: "easeInOutQuad",
            loop: false,
            pingPong: false,
            fromEnd: false,
          });
        this.render();
        this.root.querySelector('[data-options-group="tracks"]').open = true;
        return;
      }
      if (action === "preview-mode") {
        if (this.previewMode === b.dataset.mode) return;
        this.previewMode = b.dataset.mode;
        this.render();
        return;
      }
      if (action === "page") {
        if(!catalogPageAllowed(b.dataset.page,this.host.environment()))return;
        if (this.page === b.dataset.page) {
          if (this.page === 'assets' && this.mediaLibrary?.target) { this.mediaLibrary.target = null; this.render(); }
          if (["recipes", "finishers"].includes(this.page) && this.studio) { this.studio = false; this.render(); }
          // The Flash screens menu item returns from the editor to the library.
          if (this.page === "flash" && this.flashEditor?.editing) { this.flashEditor.editing = false; this.flashEditor.playing = false; this.render(); }
          return;
        }
        this.page = b.dataset.page;
        if (this.mediaLibrary) this.mediaLibrary.target = null;
        this.message = "";
        this.render();
        return;
      }
      if (action === "category") {
        if (this.category === b.dataset.category) return;
        this.category = b.dataset.category;
        this.render();
        return;
      }
      if (await studioAction(this, action, b)) return;
      // Open a player's animation in the Studio; the GM's own drafts wait until they are done reviewing.
      if (action === "player-open" || action === "review-done") {
        if ([...this.dirty].some((id) => this.drafts.has(id))) { this.message = "Save or revert your changes first."; this.render(); return; }
        if (action === "player-open") {
          this.reviewStash ??= { selected: this.selected, drafts: this.drafts, dirty: this.dirty };
          this.host.review(b.dataset.user);
          this.selected = b.dataset.id;
          this.studio = true;
        } else {
          this.host.review(null);
          this.selected = this.reviewStash?.selected ?? this.host.recipes()[0]?.id;
          this.studio = false;
        }
        this.drafts = action === "review-done" ? this.reviewStash?.drafts ?? new Map() : new Map();
        this.dirty = action === "review-done" ? this.reviewStash?.dirty ?? new Set() : new Set();
        if (action === "review-done") this.reviewStash = null;
        this.page = "recipes"; this.stageIndex = 0; this.studioTime = 0;
        this.render();
        return;
      }
      if (action === "review-approve" || action === "review-decline") {
        const review = this.host.reviewing?.(), saved = this.savedRecipe();
        if (!review || !saved || this.dirty.has(saved.id)) return;
        const was = this.host.approvalState?.(saved), status = action === "review-approve" ? "approved" : "declined";
        await this.host.decidePlayerRecipe(review.userId, saved, status);
        this.message = `${review.userName}'s “${saved.name}” ${status === "approved" ? "approved: it now plays for their characters" : was === "approved" ? "revoked" : "declined"}.`;
        this.render();
        return;
      }
      // The GM's review of a player's recipe: preview it locally, then approve or decline that version.
      if (action === "gm-copy") { await this.copyGmRecipe(b.dataset.id); return; }
      if (action === "select-gm-recipe") { this.stopEditorPreview(); this.selectedGmRecipe = b.dataset.id; this.stageIndex = 0; this.render(); return; }
      if (["player-preview", "player-approve", "player-decline", "player-block", "player-unblock"].includes(action)) {
        const row = (this.host.playerSubmissions?.() ?? []).find((r) => r.userId === b.dataset.user && r.recipe.id === b.dataset.id);
        if (!row) return;
        // No approval needed: Turn off holds for the recipe whatever the player changes; Turn on lifts it.
        if (action === "player-block" || action === "player-unblock") {
          await this.host.decidePlayerRecipe(row.userId, row.recipe, action === "player-block" ? "blocked" : null);
          this.message = `${row.userName}'s "${row.recipe.name}" ${action === "player-block" ? "turned off: it no longer plays, even if they edit it" : "turned back on"}.`;
          this.render();
          return;
        }
        if (action === "player-preview") {
          await this.host.play(validateRecipe(row.recipe), true);
          this.message = `Previewed ${row.userName}'s “${row.recipe.name}”.`;
        } else {
          const status = action === "player-approve" ? "approved" : "declined";
          await this.host.decidePlayerRecipe(row.userId, row.recipe, status);
          this.message = `${row.userName}'s “${row.recipe.name}” ${status === "approved" ? "approved: it now plays for their characters" : row.state === "approved" ? "revoked" : "declined"}.`;
        }
        this.render();
        return;
      }
      if (action === "card-include") { await this.toggleCardInclude(b.dataset.id); return; }
      if (action === "select") {
        if (this.selected === b.dataset.id && this.studio) return;
        if (this.selected !== b.dataset.id) { this.stageIndex = 0; this.studioTime = 0; }
        this.selected = b.dataset.id;
        this.studio = true;
        this.render();
        this.root.querySelector(".an-studio")?.focus({ preventScroll: true });
        return;
      }
      if (action === "stage") {
        if (this.stageIndex === Number(b.dataset.index)) return;
        this.stageIndex = Number(b.dataset.index); this.keyframeIndex = 0; this.keyframeFocus = false;
        this.updateInspector();
        return;
      }
      if (action === "variant-pick") {
        this.stageIndex = Number(b.dataset.variantPick); this.keyframeIndex = 0; this.keyframeFocus = false;
        this.render();
        return;
      }
      // A Tokenshade image layer's path: Foundry's file picker fills the field beside the button.
      if (action === "fx-image-browse") {
        const input = b.previousElementSibling;
        if (!input || !this.host.pickMedia) { this.message = "Type the image path; the file picker opens inside Foundry."; this.render(); return; }
        this.host.pickMedia("image", input.value, (path) => { input.value = path; input.dispatchEvent(new Event("change", { bubbles: true })); });
        return;
      }
      if (action === "catalog-state-reset") { await this.resetCatalog(); return; }
      if (action === "catalog-state-restore") { await this.restoreCatalog(); return; }
      if (action === "catalog-left-out") { this.leftOutView = this.leftOutView === this.page ? null : this.page; this.render(); return; }
      if (action === "dismiss-message") { this.message = ""; this.messageError = null; this.render(); return; }
      if (action === "open-settings") { this.host.openSettings?.(); return; }
      if (action === "open-tours") { openWelcomeTour(); return; }
      if (action === "activity-filter") { this.activityFilter = b.dataset.filter; this.render(); return; }
      if (action === "activity-fix") {
        if (b.dataset.fixAction === "new") { this.page = "recipes"; this.newChooser = true; this.render(); return; }
        this.page = b.dataset.catalog ? catalogPageFor(b.dataset.catalog, catalogNavigation(this.host.environment())) : b.dataset.page || "setup";
        this.render(); return;
      }
      if (action === "inspector-tab") { this.inspectorTab = b.dataset.tab; this.render(); return; }
      if (action === "inspector-tab-reset") {
        const r = this.edit(), i = Math.min(this.stageIndex, r.stages.length - 1);
        resetInspectorTab(b.dataset.tab, r.stages[i]);
        this.message = "Reset to the defaults. Save recipe to apply.";
        this.render(); return;
      }
      if (action === "variant-add" || action === "variant-leave") {
        if (b.dataset.variantPick) this.stageIndex = Number(b.dataset.variantPick);
        const r = this.edit(), i = Math.min(this.stageIndex, r.stages.length - 1), s = r.stages[i];
        if (action === "variant-add") {
          if (r.stages.length >= MAX_STAGES) throw Error(`Recipes support up to ${MAX_STAGES} stages.`);
          s.variantGroup ??= uuid().slice(0, 8);
          const n = variantMembers(r.stages, s.variantGroup).length + 1;
          const copy = { ...clone(s), stageId: uuid(), label: `${(s.label || KINDS[s.kind]).replace(/ · variant \d+$/, "")} · variant ${n}` };
          const last = r.stages.lastIndexOf(variantMembers(r.stages, s.variantGroup).at(-1));
          r.stages.splice(last + 1, 0, copy);
          this.stageIndex = last + 1;
          this.message = "Variant added at the same time. Change its asset, size or timing; each play picks one of them.";
        } else {
          const group = s.variantGroup;
          delete s.variantGroup;
          const rest = variantMembers(r.stages, group);
          if (rest.length === 1) delete rest[0].variantGroup;
          this.message = "It now plays every time.";
        }
        this.render();
        return;
      }
      if (action === 'teleport-asset-default' || action === 'teleport-asset-none') {
        if (!['teleportOut', 'teleportIn'].includes(b.dataset.field)) return;
        this.stopEditorPreview();
        const r = this.edit();
        if (action === 'teleport-asset-none') r[b.dataset.field] = 'none';
        else delete r[b.dataset.field];
        this.render();
        return;
      }
      if (action === "browse" || action === 'browse-teleport') {
        if (action === 'browse-teleport' && !['teleportOut', 'teleportIn'].includes(b.dataset.field)) return;
        this.mediaLibrary ??= new MediaLibrary(this);
        this.mediaLibrary.open('animation', action === 'browse-teleport' ? b.dataset.field : null);
        return;
      }
      if (action === "inspect-asset") {
        this.selectedAssetKey = b.dataset.key;
        this.render();
        return;
      }
      if (action === "choose-asset") {
        const r = this.edit();
        const picked = keepPickedAsset(r.stages[Math.min(this.stageIndex, r.stages.length - 1)]);
        picked.assets = [b.dataset.key];
        this.page = "recipes";
        this.render();
        return;
      }
      if (action === "orb-builder") {
        this.builder = { element: "fire" };
        this.page = "builder";
        this.message = "";
        this.render();
        return;
      }
      if (action === "cancel-builder") {
        this.builder = null;
        this.page = "recipes";
        this.render();
        return;
      }
      if (action === "orb-element") {
        this.builder.element = b.dataset.element;
        this.render();
        return;
      }
      if (action === "create-orb") {
        const base = orbRecipe(
          this.builder,
          uuid(),
          this.host.catalog(),
        );
        base.name = this.builder.name?.trim() || base.name;
        await this.host.save([...this.host.recipes(), validateRecipe(base)]);
        this.selected = base.id;
        this.page = "recipes";
        this.studio = true;
        this.studioTime = 0;
        this.builder = null;
        this.stageIndex = 0;
        this.category = "All";
        this.search = "";
        this.message =
          "Chromatic orb created. Every layer is editable; choose a trigger when ready.";
        this.render();
        return;
      }
      if (action === "new") { this.newChooser = true; this.render(); return; }
      if (action === "new-template") {
        const template = starterRecipes().find((t) => t.id === b.dataset.template);
        if (!template) return;
        // A copy to make your own: new ids, not linked to anything yet.
        const ids = new Map(template.stages.map((st) => [st.stageId, uuid()]));
        const copy = { ...clone(template), id: uuid(), name: template.name + " (copy)", match: "", category: template.category, stages: template.stages.map((st) => ({ ...clone(st), stageId: ids.get(st.stageId), ...(st.afterStage ? { afterStage: ids.get(st.afterStage) ?? "" } : {}), ...(st.startRef ? { startRef: ids.get(st.startRef) } : {}) })) };
        this.newChooser = false;
        this.drafts.set(copy.id, copy); this.dirty.add(copy.id);
        Object.assign(this, { selected: copy.id, page: "recipes", studio: true, studioTime: 0, builder: null, previewMode: "recipe", category: "All", search: "", stageIndex: 0, studioSettings: false });
        this.message = `Copied “${template.name}”. Change its art, then name what it plays for in Recipe settings (⚙). Save when ready.`;
        this.render(); return;
      }
      if (action === "new-cancel") { this.newChooser = false; this.render(); return; }
      if (action === "new" || action === "new-basic" || action === "new-action" || action === "new-lasting") {
        const lasting = action === "new-lasting";
        this.newChooser = false;
        // Normalize neutral stage defaults, then leave asset selection to author.
        // Incomplete drafts stay local; Save uses strict recipe validation.
        const base = validateRecipe({
          id: uuid(),
          name: lasting ? "Untitled lasting animation" : "Untitled recipe",
          description: "",
          trigger: lasting ? "effect" : "manual",
          ...(lasting ? { lifecycle: "document", systemId: this.host.environment().systemId } : {}),
          category: "Custom",
          color: "#9e8aff",
          stages: [
            {
              kind: lasting ? "aura" : "cast",
              assets: ["jb2a.cast_generic"],
              delay: 0,
              duration: lasting ? 3000 : 1000,
              scale: 1,
              ...(lasting ? { subject: "source", persist: true } : {}),
            },
          ],
        });
        base.stages[0].assets = [];
        this.drafts.set(base.id, base);
        this.dirty.add(base.id);
        this.selected = base.id;
        this.page = "recipes";
        this.studio = true;
        this.studioTime = 0;
        this.builder = null;
        this.previewMode = "recipe";
        this.category = "All";
        this.search = "";
        this.stageIndex = 0;
        this.studioSettings = lasting;
        this.message = lasting
          ? "Type the condition or effect it is for, then choose an asset. Save when ready."
          : "Choose an asset or token motion, then add stages. Save when ready.";
        this.render();
        return;
      }
      if (["kf-select", "kf-add", "kf-delete", "kf-flip", "kf-reset", "kf-smooth", "kf-preset", "kf-playhead"].includes(action)) {
        if (action === "kf-select") {
          // Selecting is view state: it never creates a draft.
          if (this.recipe()?.stages[this.stageIndex]?.motion !== "path") return;
          this.keyframeIndex = Number(b.dataset.kf); this.keyframeFocus = true; this.render();
          return;
        }
        const cur = this.recipe()?.stages[this.stageIndex];
        if (!cur || cur.motion !== "path") return;
        const kfs0 = normalizeKeyframes(cur.keyframes), i = this.selectedKeyframe(cur);
        let changed = true, s = null, kfs = kfs0;
        if (action === "kf-preset") { s = this.edit().stages[this.stageIndex]; s.keyframes = presetKeyframes(b.dataset.preset); this.keyframeIndex = 1; }
        else if (action === "kf-playhead") {
          // Where the playhead sits inside this stage, as a fraction of its length.
          const start = sampleRecipe(this.recipe()).stages[this.stageIndex]?.delay ?? 0, t = ((this.studioTime ?? 0) - start) / Math.max(1, cur.duration);
          const next = t > 0 && t < 1 ? insertKeyframe(kfs0, t) : kfs0;
          if (next === kfs0) { changed = false; this.message = t > 0 && t < 1 ? "A keyframe is already there, or the path is full." : "Move the playhead inside this stage first."; }
          else { s = this.edit().stages[this.stageIndex]; s.keyframes = next; this.keyframeIndex = next.findIndex((k) => Math.abs(k.at - t) < 0.006); }
        }
        else if (action === "kf-add") {
          const next = insertKeyframe(kfs0, (kfs0[i].at + kfs0[Math.min(kfs0.length - 1, i + 1)].at) / 2);
          if (next === kfs0) changed = false;
          else { s = this.edit().stages[this.stageIndex]; s.keyframes = next; this.keyframeIndex = i + 1; }
        } else if (action === "kf-smooth") {
          // Only edits (and so only makes a draft) when some keyframe was not linear yet.
          const next = smoothKeyframes(kfs0);
          if (next === kfs0) changed = false;
          else { s = this.edit().stages[this.stageIndex]; s.keyframes = next; }
        } else s = this.edit().stages[this.stageIndex];
        if (!s) { this.render(); return; }
        if (action === "kf-delete") { s.keyframes = deleteKeyframe(kfs, i); this.keyframeIndex = Math.max(0, i - 1); }
        if (action === "kf-flip") s.keyframes = flipKeyframes(kfs);
        if (action === "kf-reset") { s.keyframes = resetKeyframes(); this.keyframeIndex = 1; }
        if (changed) this.message = action === "kf-smooth" ? "Path smoothed: one continuous motion. Save to apply." : "Path updated. Save to apply.";
        this.render();
        return;
      }
      if (action === "new-finisher") {
        const id = uuid(), preset = b.dataset.preset;
        const base = preset ? presetFinisher(preset, id) : validateRecipe({ id, name: "Untitled finisher", trigger: "manual", color: "#c0392b", finisher: {},
          stages: [{ stageId: "fly", kind: "motion", motion: "leap", subject: "targets", motionRange: "distance", motionHeading: "away", motionEnd: "hold", distance: 2, duration: 1100, assets: [] }] });
        this.drafts.set(base.id, base);
        this.dirty.add(base.id);
        Object.assign(this, { selected: base.id, page: "finishers", studio: true, studioTime: 0, stageIndex: 0, previewMode: "recipe" });
        this.message = "Set what it applies to, then Save. Copied presets are yours to change.";
        this.render();
        return;
      }
      if (action === "duplicate") {
        const base = clone(this.recipe());
        base.id = uuid();
        base.name = `${base.name} copy`;
        // A lasting copy stays lasting, just no longer tied to a catalog entry.
        if (base.lifecycle === "document") base.stateEntry = "";
        else base.trigger = "manual";
        base.itemUuid = "";
        base.match = "";
        base.category = "Custom";
        await this.host.save([...this.host.recipes(), validateRecipe(base)]);
        this.selected = base.id;
        this.page = base.finisher ? "finishers" : "recipes";
        this.studio = true;
        this.studioTime = 0;
        this.category = "All";
        this.search = "";
        this.stageIndex = 0;
        this.render();
        return;
      }
      if (action === "revert") {
        const name = this.recipe()?.name ?? "this recipe";
        if (this.reallyChanged(this.selected) && this.host.confirm && !(await this.host.confirm(`Discard your unsaved changes to “${name}”? Undo can bring them back while the window stays open.`))) return;
        const unsaved = !this.host
          .recipes()
          .some((r) => r.id === this.selected);
        this.drafts.delete(this.selected);
        this.dirty.delete(this.selected);
        if (unsaved) { this.selected = this.listedRecipes()[0]?.id; this.studio = false; }
        this.message = "";
        this.render();
        return;
      }
      if (action === "save") {
        const r = validateRecipe(this.recipe());
        const saved = this.host.recipes();
        // A player changing an approved animation sends it back to the GM: say so first.
        const before = saved.find((old) => old.id === r.id);
        if (this.host.playerMode && !this.host.reviewing?.() && before && this.host.approvalState?.(before) === "approved" && this.reallyChanged(r.id)
          && this.host.confirm && !(await this.host.confirm(`“${r.name}” is approved. Saving this change sends it back to your GM, and it stops playing until they approve it again. Save anyway?`))) return;
        await this.host.save(
          saved.some((old) => old.id === r.id)
            ? saved.map((old) => (old.id === r.id ? r : old))
            : [...saved, r],
        );
        this.drafts.delete(r.id);
        this.dirty.delete(r.id);
        this.message = !this.host.playerMode || this.host.reviewing?.() ? "Recipe saved." : this.host.playerAccess?.() === "free" ? "Saved. It plays for your characters now." : "Saved. It plays once your GM approves it (GMs online are told).";
      }
      if (action === "add-motion" && this.recipe()?.lifecycle !== "document") {
        const r = this.edit();
        if (r.stages.length < MAX_STAGES) {
          r.stages.push({
            stageId: uuid(),
            kind: "motion",
            startMode: "with",
            startRef: r.stages.at(-1)?.stageId,
            motion: "lunge",
            subject: "source",
            assets: [],
            delay: 0,
            duration: 800,
            distance: 0.35,
            intensity: 1,
            scale: 1,
            opacity: 1,
            below: false,
            persist: false,
          });
          linkStartModes(r.stages);
          this.stageIndex = r.stages.length - 1;
        }
      }
      if (action === "add-stage") {
        const r = this.edit();
        if (r.stages.length < MAX_STAGES) {
          r.stages.push({
            ...clone(r.stages.at(-1)),
            stageId: uuid(),
            label: "",
            afterStage: "",
            ...(r.lifecycle === "document" ? {} : { startMode: "after", startRef: r.stages.at(-1).stageId, startOffset: 0 }),
            kind: r.lifecycle === "document" ? "aura" : "impact",
            assets: r.lifecycle === "document" ? [...r.stages.at(-1).assets] : ["jb2a.impact"],
            subject: r.lifecycle === "document" ? "source" : r.stages.at(-1).subject,
            persist: r.lifecycle === "document",
            delay: r.lifecycle === "document" ? 0 : Math.min(30000, r.stages.at(-1).delay + 800),
          });
          linkStartModes(r.stages);
          this.stageIndex = r.stages.length - 1;
        }
      }
      if (action === "remove-stage") {
        const r = this.edit();
        if (r.stages.length > 1) {
          const resolved = sampleRecipe(r).stages;
          const removedId = r.stages[this.stageIndex].stageId;
          r.stages.forEach((stage, i) => {
            if (stage.afterStage === removedId && !stage.startMode) {
              stage.delay = resolved[i].delay;
              stage.afterStage = "";
            }
          });
          r.stages.splice(this.stageIndex, 1);
          linkStartModes(r.stages);
          this.stageIndex = Math.max(0, this.stageIndex - 1);
        }
      }
      if (action === "move-stage") {
        this.moveStage(
          this.stageIndex,
          this.stageIndex + Number(b.dataset.dir),
        );
        return;
      }
      if (action === "open-bound") {
        // A finisher's Applies-to card names its own item; a recipe opens its bound item.
        const item = await this.host.resolveItem?.(b.dataset.uuid || this.recipe().itemUuid);
        if (!item?.sheet) throw Error("The bound item is unavailable.");
        await item.sheet.render({ force: true });
        return;
      }
      if (action === "finisher-unlink") {
        // Finishers match by name: removing a card also drops its link and a hidden itemUuid from an older drop.
        const current = this.recipe(), match = String(current?.match ?? ""), next = removeFinisherName(match, b.dataset.name);
        if (next !== addFinisherName(match, "") || current?.itemUuid || unlinkFinisherItem(current?.finisher, b.dataset.name) !== current?.finisher) {
          const r = this.edit();
          r.match = next;
          r.itemUuid = "";
          r.finisher = unlinkFinisherItem(r.finisher, b.dataset.name);
          this.message = `Removed ${b.dataset.name}. Save to apply.`;
        }
      }
      if (action === "unbind") {
        this.edit().itemUuid = "";
        if (this.edit().lifecycle === "document") this.edit().stateEntry = "";
      }
      if (action === "preview" || action === "play") {
        // Check selection before the window tucks away, so the reason stays visible.
        const tokens = this.host.previewTokens?.() ?? {};
        const needsCaster = this.recipe()?.stages.some((s) => !["template", "sound", "overlay", "scenefx"].includes(s.kind));
        if ("source" in tokens && !tokens.source && needsCaster) {
          this.message = "Select your source token on the canvas first (and target any creatures), then try again.";
          globalThis.ui?.notifications?.warn(`Animater: ${this.message}`);
          this.render();
          return;
        }
        this.busy = true;
        this.message = "Preparing animation…";
        this.render();
        let restore = null;
        try {
          restore = await this.tuckForPlayback();
          // Local preview shows the random variant being edited, as the monitor does; the table
          // still picks one at random.
          const playing = action === "preview" ? editedVariantOnly(validateRecipe(this.recipe()), this.stageIndex) : validateRecipe(this.recipe());
          const result = await this.host.play(
            playing,
            action === "preview",
            {
              onStart: (compiled) => {
                const clock = new RecipeClock();
                const scene = this.root.querySelector("[data-recipe-scene]");
                const recipe = compiled ?? {
                  ...validateRecipe(this.recipe()),
                  targetCount: this.host.previewTokens?.().targetCount ?? 1,
                };
                // While the window is tucked away nobody sees its mirror of the
                // animation; building one (an extra WebGL renderer and its shaders)
                // only stalls the canvas just as the animation starts.
                const visual = scene && !restore
                  ? new RecipePreview(scene, previewVariants(recipe, this.stageIndex), (frame) =>
                    this.updatePlayback(frame),
                  {tokenFx:this.host.createTokenFxPreview,sceneFx:this.host.createSceneFxPreview})
                  : null;
                void visual?.prepareTokenFx();
                this.previewRun = {
                  stop: () => {
                    clock.stop();
                    visual?.stop();
                  },
                };
                const idle = this.root.querySelector("[data-preview-idle]");
                if (idle) idle.hidden = true;
                void clock.play(recipe, (frame) =>
                  visual ? visual.draw(frame) : this.updatePlayback(frame),
                );
              },
            },
          );
          this.message =
            result === null
              ? "Animation stopped."
              : action === "preview"
                ? "Local preview complete."
                : "Animation played at table.";
        } finally {
          this.stopEditorPreview();
          this.busy = false;
          await restore?.().catch(() => {});
        }
      }
      if (action === "stop") {
        this.stopEditorPreview();
        await this.host.stop();
        await this.untuck?.();
        this.busy = false;
        this.message = "Your Animater effects stopped.";
      }
      if (action === "refresh") {
        this.host.refreshCatalog();
        this.message = "Asset library refreshed.";
      }
      if (action === "use-every-catalog") {
        const { on, total } = await this.host.useEveryCatalog();
        this.message = `${on} of ${total} catalogs are on. Everything animates when used.`;
      }
      if (action === "automation") {
        await this.host.setEnabled(!this.host.enabled());
        this.message = `Automatic playback ${this.host.enabled() ? "enabled" : "disabled"}.`;
      }
      if(action==='condition-looks') {
        const mode=nextConditionLookMode(this.host.catalogFxSettings?.()?.looks);
        await this.host.setConditionLooks?.(mode);
        this.message=mode==='jb2a'?'Conditions now play their JB2A animations, with no Tokenshade.':'Conditions now show quietly on the creature with Tokenshade.';
        this.render();return;
      }
      if(action==='catalog-fx-toggle') {
        if(!['catalogTokenFx','catalogSceneFx'].includes(b.dataset.setting))return;
        const state=this.host.catalogFxSettings?.()??{token:true,scene:true};
        await this.host.setCatalogFxSetting?.(b.dataset.setting,!state[b.dataset.fxKind]);
        this.render();return;
      }
      // Right-click a recipe: its saved version (a never-saved draft as it stands) as a share code or a macro.
      if (action === "copy-share-code" || action === "copy-macro") {
        const r = this.host.recipes().find((old) => old.id === this.selected) ?? validateRecipe(this.recipe());
        const text = action === "copy-macro" ? shareMacro([r]) : encodeShareCode([r]);
        await (this.host.copyText ? this.host.copyText(text) : copyPlainText(text));
        this.message = action === "copy-macro"
          ? `Macro for “${r.name}” copied. Paste it into a script macro in another world and run it as a GM.`
          : `Share code for “${r.name}” copied. Paste it into Import in another world.`;
        globalThis.ui?.notifications?.info(`Animater: ${action === "copy-macro" ? "macro" : "share code"} copied.`);
      }
      if (action === "export") {
        await this.host.export(
          JSON.stringify({ schema: 1, recipes: recipesToExport(this.host.recipes(), { finishers: this.page === "finishers" }) }, null, 2),
        );
        this.message = `Your own and changed ${this.page === "finishers" ? "finishers" : "recipes"} exported. Unsaved edits excluded.`;
      }
      if (action === "import") {
        this.pendingImport = [];
        this.render();
        this.root.querySelector("[data-import]").focus();
        return;
      }
      if (action === "cancel-import") {
        this.pendingImport = null;
        this.message = "";
      }
      if (action === "review-import") {
        // Untouched starters in an older export are skipped: they would undo a starter you changed.
        // The box takes export JSON or share codes (one or several).
        const plan = planRecipeImport(this.root.querySelector("[data-import]").value, this.host.recipes());
        this.pendingImport = plan.incoming;
        const { replaced, skipped } = plan, finishers = this.pendingImport.filter((r) => r.finisher).length;
        // Either page takes either file; the review says what is in it.
        const kinds = finishers ? ` (${finishers} finisher${finishers === 1 ? "" : "s"})` : "";
        this.root.querySelector("[data-import-review]").textContent =
          `${this.pendingImport.length} recipes${kinds}: ${this.pendingImport.length - replaced} new, ${replaced} existing replaced${skipped ? `, ${skipped} unchanged starter${skipped === 1 ? "" : "s"} skipped` : ""}.`;
        this.root.querySelector('[data-action="confirm-import"]').disabled =
          !this.pendingImport.length;
        return;
      }
      if (action === "confirm-import") {
        const merged = mergeImported(this.host.recipes(), this.pendingImport).recipes;
        await this.host.save(merged);
        this.pendingImport = null;
        this.drafts.clear();
        this.dirty.clear();
        this.selected = merged[0]?.id;
        this.message =
          "Recipes imported. Automatic playback setting unchanged.";
      }
      if (action === "delete") {
        const r = this.recipe();
        if (!this.host.recipes().some((old) => old.id === r.id)) {
          this.drafts.delete(r.id);
          this.dirty.delete(r.id);
          this.selected = this.listedRecipes()[0]?.id;
          this.studio = false;
          this.stageIndex = 0;
          this.message = "Draft discarded.";
          this.render();
          return;
        }
        if (
          !(await this.host.confirm(
            `Delete “${r.name}”? Export recipes first if you want a backup.`,
          ))
        )
          return;
        await this.host.save(
          this.host.recipes().filter((old) => old.id !== r.id),
        );
        this.drafts.delete(r.id);
        this.dirty.delete(r.id);
        this.selected = this.host.recipes()[0]?.id;
        this.studio = false;
        this.stageIndex = 0;
      }
      if (action === "restore-starters") {
        const old = this.host.recipes();
        const added = starterRecipes().filter(
          (r) => !old.some((o) => o.id === r.id),
        );
        await this.host.save([...old, ...added]);
        this.message = `Added ${added.length} starter recipes. Existing edits preserved.`;
      }
      this.render();
    } catch (error) {
      this.busy = false;
      this.message = error.message;
      this.messageError = error.message;
      // The window may have been tucked away for playback: say why nothing played.
      if (action === "play" || action === "preview") globalThis.ui?.notifications?.warn(`Animater: ${error.message}`);
      if (action === "review-import") {
        this.root.querySelector("[data-import-review]").textContent =
          error.message;
        this.root.querySelector('[data-action="confirm-import"]').disabled =
          true;
      } else this.render();
    }
  }
}
