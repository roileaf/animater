// Cutscenes from a journal: @Cutscene[sceneId.cutsceneId]{label} in any journal text shows the GM a 🎬 button that
// plays it to everyone. When the cutscene belongs to another scene, that scene is activated for everyone first, and the
// cutscene plays once the players are there (or after about 8 seconds: a late player joins it where it is, as on any
// present). Players see the label as plain words. A cutscene dragged from the 🎬 list into a journal page writes its
// link; @Cutscene[name] works too (this scene's first, then any scene's).
//
// The pure parts (the link, finding a cutscene, the element, the play order) take their Foundry side as arguments, so
// they run under node; initCutsceneJournal wires them into Foundry.
import { loadCutscenes, presentCutscene } from "./cutscene-present.mjs";
import { QUICK_DRAG_TYPE } from "../ui/cutscene-quick-html.mjs";

export const CUTSCENE_LINK = /@Cutscene\[([^\]\n]+)\](?:\{([^}\n]+)\})?/g;
const ENRICHER_ID = "animater-cutscene";
const WAIT_MAX_MS = 8000, WAIT_STEP_MS = 250;
const clean = (s) => String(s ?? "").replace(/[[\]{}\n]/g, "").trim();

export function cutsceneLink({ sceneId, id, name }, label) {
  const ref = sceneId ? `${sceneId}.${id}` : String(id);
  return `@Cutscene[${ref}]{${clean(label) || clean(name) || "Cutscene"}}`;
}

// `scenes`: [{ id, name, cutscenes: {id: cs} }]. Returns { sceneId, sceneName, cs } or null.
export function findCutscene(ref, scenes, currentId) {
  const key = String(ref ?? "").trim();
  if (!key) return null;
  const list = [...(scenes ?? [])];
  const hit = (s, cs) => (cs ? { sceneId: s.id, sceneName: s.name, cs } : null);
  const ids = /^([A-Za-z0-9]+)\.([A-Za-z0-9]+)$/.exec(key);
  if (ids) {
    const s = list.find((x) => x.id === ids[1]);
    const found = s && hit(s, s.cutscenes?.[ids[2]]);
    if (found) return found;
  }
  for (const s of list) { const found = hit(s, s.cutscenes?.[key]); if (found) return found; }
  const low = key.toLowerCase();
  const byName = (s) => hit(s, Object.values(s.cutscenes ?? {}).find((cs) => String(cs?.name ?? "").trim().toLowerCase() === low));
  const here = list.find((s) => s.id === currentId);
  if (here) { const found = byName(here); if (found) return found; }
  for (const s of list) { if (s === here) continue; const found = byName(s); if (found) return found; }
  return null;
}

// What the journal shows: for the GM a button (or a struck-out one when the cutscene is gone), for players the words.
export function cutsceneLinkElement({ ref, label, found, gm, doc = globalThis.document }) {
  const words = clean(label) || clean(found?.cs?.name) || clean(ref);
  if (!gm) { const span = doc.createElement("span"); span.textContent = words; return span; }
  const a = doc.createElement("a");
  a.classList.add("content-link", "animater-cutscene-link");
  if (!found) a.classList.add("is-missing");
  a.dataset.cutscene = String(ref);
  a.setAttribute("data-tooltip", found ? `Show the cutscene “${found.cs.name}” to everyone${found.sceneName ? ` (scene: ${found.sceneName})` : ""}` : "Cutscene not found: it was deleted, or its scene was.");
  const icon = doc.createElement("i");
  icon.classList.add("fa-solid", "fa-clapperboard");
  a.append(icon, doc.createTextNode(` ${words}`));
  return a;
}

export function playersOn(users, sceneId) {
  const list = (Array.isArray(users) ? users : users?.contents ?? []).filter((u) => u?.active && !u.isGM);
  return { on: list.filter((u) => u.viewedScene === sceneId).length, all: list.length };
}

// `io`: current() scene id, activate(sceneId) → bool, users(), wait(ms), load(sceneId, id) → the cutscene as saved now,
// present(cs) → bool.
export async function playCutscene(found, io) {
  if (!found?.cs) return false;
  if (io.current() !== found.sceneId) {
    if (!(await io.activate(found.sceneId))) return false;
    for (let waited = 0; waited < WAIT_MAX_MS; waited += WAIT_STEP_MS) {
      const p = playersOn(io.users(), found.sceneId);
      if (p.on >= p.all) break;
      await io.wait(WAIT_STEP_MS);
    }
  }
  const cs = io.load(found.sceneId, found.cs.id) ?? found.cs;
  return !!io.present(cs);
}

// A drop into a journal's editor: our drag's link, or null for Foundry to handle.
export function cutsceneContentLink(data, options = {}) {
  if (data?.type !== QUICK_DRAG_TYPE || !data.id) return null;
  return cutsceneLink({ sceneId: data.sceneId, id: data.id, name: data.name }, options.label);
}

// ---- Foundry ----
// `scene` (an id or a name) keeps the search to that scene.
const sceneList = (scene) => (globalThis.game?.scenes?.contents ?? [])
  .filter((s) => !scene || s.id === scene || String(s.name ?? "").trim().toLowerCase() === String(scene).trim().toLowerCase())
  .map((s) => ({ id: s.id, name: s.name, cutscenes: loadCutscenes(s) }));
export const findAnyCutscene = (ref, scene) => findCutscene(ref, sceneList(scene), globalThis.canvas?.scene?.id ?? null);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const foundryIo = {
  current: () => (globalThis.canvas?.ready ? globalThis.canvas.scene?.id ?? null : null),
  activate: async (sceneId) => {
    const scene = globalThis.game?.scenes?.get?.(sceneId);
    if (!scene) return false;
    await scene.activate();
    for (let i = 0; i < 200 && !(globalThis.canvas?.ready && globalThis.canvas.scene?.id === sceneId); i++) await wait(50);
    return globalThis.canvas?.scene?.id === sceneId;
  },
  users: () => globalThis.game?.users,
  wait,
  load: (sceneId, id) => loadCutscenes(globalThis.game?.scenes?.get?.(sceneId))[id] ?? null,
  present: (cs) => presentCutscene(cs),
};

// One at a time: a second click while a scene is still loading does nothing.
let playing = false;
export async function playFound(found) {
  if (!globalThis.game?.user?.isGM || playing || !found) return false;
  playing = true;
  try { return await playCutscene(found, foundryIo); } finally { playing = false; }
}
export async function playCutsceneRef(ref, scene) {
  if (!globalThis.game?.user?.isGM) return false;
  const found = findAnyCutscene(ref, scene);
  if (!found) { globalThis.ui?.notifications?.warn?.(`No cutscene named "${clean(ref)}"${scene ? ` on ${clean(scene)}` : ""}.`); return false; }
  return playFound(found);
}

export function initCutsceneJournal() {
  const CONFIG = globalThis.CONFIG;
  if (!CONFIG?.TextEditor?.enrichers || CONFIG.TextEditor.enrichers.some((e) => e.id === ENRICHER_ID)) return;
  CONFIG.TextEditor.enrichers.push({
    id: ENRICHER_ID,
    pattern: CUTSCENE_LINK,
    enricher: async (match) => cutsceneLinkElement({ ref: match[1], label: match[2], found: findAnyCutscene(match[1]), gm: !!globalThis.game?.user?.isGM }),
    onRender: (el, { signal } = {}) => {
      el.querySelector?.("a.animater-cutscene-link")?.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        void playCutsceneRef(event.currentTarget.dataset.cutscene);
      }, { signal });
    },
  });
  // A drop of a cutscene from the 🎬 list into a journal's editor writes its link (Foundry asks for a content link and
  // knows no document type by our drag's name).
  const TE = globalThis.foundry?.applications?.ux?.TextEditor?.implementation;
  if (TE?.getContentLink && !TE.getContentLink.animaterCutscene) {
    const base = TE.getContentLink;
    const wrapped = async function getContentLink(data, options) { return cutsceneContentLink(data, options) ?? base.call(this, data, options); };
    wrapped.animaterCutscene = true;
    TE.getContentLink = wrapped;
  }
}
