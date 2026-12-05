// The step helpers every welcome tour chapter shares: finding things on screen, pointing the hand at them, changing a
// setting through the tour's settings layer, opening the Animater controls' windows and the workspace.
//
// Nothing here writes a real document or calls game.settings.set: settings go through ctx.set, windows a step opens are
// handed to ctx.track and windows the GM already had open to ctx.borrow (tour-chapter.mjs).
import { ID } from "../core/model.mjs";

export const doc = () => globalThis.document;
export const read = (key) => { try { return globalThis.game?.settings?.get?.(ID, key); } catch { return undefined; } };
export const SETTINGS = ".animater-settings";
export const control = (key) => `${SETTINGS} [data-setting="${key}"]`;

// An element on screen now, else null (a demo still plays without its window).
export const here = (selector) => doc()?.querySelector?.(selector) ?? null;
// Wait for something to appear (a window opening), a tenth of a second at a time; null if it never does.
export async function waitFor(hand, selector, tries = 30) {
  for (let i = 0; i < tries; i++) {
    const el = here(selector);
    if (el) return el;
    await hand.pause(100);
  }
  return null;
}
// The hand goes to an element and presses it, without clicking: the value is set through ctx.set, not the window.
export async function point(hand, selector) {
  const el = here(selector);
  if (!el) return null;
  el.scrollIntoView?.({ block: "nearest" });
  const r = el.getBoundingClientRect?.();
  if (r) await hand.moveTo({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, 700);
  await hand.press();
  return el;
}

// A settings tab, moved to the right so the practice field shows beside it.
export async function settingsAside(ctx, tabId) {
  const app = await ctx.openSettings?.(tabId);
  const w = globalThis.innerWidth ?? 1600, h = globalThis.innerHeight ?? 900;
  try { app?.setPosition?.({ left: Math.max(0, w - 560), top: 60, width: Math.min(540, w), height: Math.max(360, Math.min(680, h - 120)) }); } catch { /* where it is */ }
  return app;
}
// A setting changed through ctx.set, and the window showing it as its own save would (every copy of the control, and
// the row's extras folding with its switch).
export async function quietly(ctx, key, value) {
  await ctx.set(key, value);
  for (const el of doc()?.querySelectorAll?.(control(key)) ?? []) {
    if (el.type === "checkbox") el.checked = value === true;
    else el.value = String(value);
  }
  // The row the control sits in folds by its own switch (the world's for a GM), whichever of its settings changed.
  for (const el of doc()?.querySelectorAll?.(control(key)) ?? []) {
    const row = el.closest?.("[data-fold]"), fold = row && doc().querySelector(control(row.dataset.fold));
    if (fold) row.classList.toggle("an-set-folded", fold.type === "checkbox" ? !fold.checked : false);
  }
}
// The same, with the hand pressing the setting's control first.
export async function setting(hand, ctx, key, value) {
  await point(hand, control(key));
  await quietly(ctx, key, value);
}
// Next, Back or Stop mid-way (Interrupted out of a pause) puts back the value a demo started from, straight through
// the layer: after a Stop ctx.set itself throws, and the layer drops the write anyway.
async function putBack(ctx, key, was) {
  if (was === undefined) return;
  try { await quietly(ctx, key, was); } catch { /* stopped: the layer restores it */ }
}
// Off, a look, then on again (a row's switch).
export async function offAndOn(hand, ctx, key, { off = 1800, on = 2200 } = {}) {
  const was = read(key);
  let done = false;
  try {
    await setting(hand, ctx, key, false);
    await hand.pause(off);
    await setting(hand, ctx, key, true);
    await hand.pause(on);
    done = true;
  } finally { if (!done) await putBack(ctx, key, was); }
}
// Each value in turn with a look at it, then back to what it was.
export async function values(hand, ctx, key, list, ms = 2200) {
  const was = read(key);
  let done = false;
  try {
    for (const value of list) { await setting(hand, ctx, key, value); await hand.pause(ms); }
    if (was !== undefined && was !== list.at(-1)) await setting(hand, ctx, key, was);
    done = true;
  } finally { if (!done) await putBack(ctx, key, was); }
}

// ---- the Animater controls' buttons and the windows they open
export const tool = (name) => `[data-tool="${name}"]`;
// The controls redraw after the click, and on a scene just loaded the first click can be lost to a redraw already under
// way (seen live: the tools never came and the step showed nothing), so the tools are waited for and the click tried twice.
export async function animaterControls(hand, waitTool = "animaterWeather") {
  for (let tries = 0; tries < 2 && here('[data-control="animater"]') && !here(tool(waitTool)); tries++) {
    await hand.click('[data-control="animater"]');
    await waitFor(hand, tool(waitTool), 20);
  }
}
const appById = (id) => globalThis.foundry?.applications?.instances?.get?.(id);
export const closeApp = async (id) => { try { await appById(id)?.close?.(); } catch { /* closed */ } };
// A window opened from the controls: waited for, and handed to the runner so it closes with the tour (left open after a
// Stop, it would act on the GM's own scene or on every scene).
export async function appOpen(hand, ctx, id) {
  const el = await waitFor(hand, `#${id}`);
  if (el) ctx.track?.(appById(id));
  return el;
}
// A document's own sheet, opened on its Animater tab.
export async function sheetTab(hand, sheet) {
  if (!sheet?.render) return null;
  await sheet.render({ force: true });
  const root = `[id="${sheet.id}"]`;
  if (!(await waitFor(hand, `${root} [data-tab="animater"]`))) return null;
  await hand.click(`${root} nav [data-tab="animater"]`);
  return root;
}

// ---- the Animater workspace
export const WORKSPACE = "#animater-workspace";
const borrowedBy = new WeakMap();
// The workspace on one of its pages: its selector, or null if it never came. One the GM already had open is never
// closed and never rendered again as an AnimaterApp (that rebuilds .an-root and loses their unsaved drafts): only its
// workspace is redrawn, once the tour has ended (ctx.borrow). Otherwise it is opened from the Animater button, or from
// the open key when the button is hidden (showControlButton), and closes with the tour.
export async function workspaceAt(hand, ctx, page) {
  const was = appById("animater-workspace");
  if (was?.rendered) {
    // One redraw per workspace per tour (a ctx is one play), however many steps visit it.
    let seen = borrowedBy.get(ctx);
    if (!seen) borrowedBy.set(ctx, seen = new WeakSet());
    if (!seen.has(was)) { seen.add(was); ctx.borrow?.(() => was.workspace?.render?.()); }
  } else {
    await animaterControls(hand, "animater");
    if (here(tool("animater"))) await hand.click(tool("animater"));
    else { try { globalThis.game?.keybindings?.actions?.get?.("animater.open")?.onDown?.({}); } catch { /* not there */ } }
    const came = await waitFor(hand, `${WORKSPACE} .an-root`);
    // Tracked even when it came late, so it still closes with the tour.
    ctx.track?.(appById("animater-workspace"));
    if (!came) return null;
  }
  await hand.click(`${WORKSPACE} [data-action="page"][data-page="${page}"]`);
  return WORKSPACE;
}

// ---- tokens on the practice scene
// A demo on the canvas with the windows over it minimized, the tour's and the GM's alike (minimizing keeps their drafts;
// nothing is re-rendered), all but `keep` (a window the demo points into, the settings beside it). Each comes back as it
// was however the demo ends: Next, Back and Stop throw Interrupted out of its pauses. Seen live: the workspace a step
// before had opened sat over the token, and the hover demo played unseen.
// Only framed windows: the registry also holds Foundry's own frameless interface (sidebar, hotbar, controls). Their
// animations are given a moment, not awaited: seen live, a minimize in a background tab never finished and held the step.
// Interrupted steps overlap: the step before ends (its finally) while the next one's demo has begun, and Foundry's
// minimize and maximize don't guard against each other (seen live: a minimize mid-maximize read the collapsed size as
// the window's own and the window came back 52px tall). So a window minimized here is held by count, one hold per demo
// running, and comes back only when the last lets go; its minimize and maximize run one after another, never at once.
const SETTLE_MS = 1200;
const capped = (p) => Promise.race([Promise.resolve(p).catch(() => {}), new Promise((r) => setTimeout(r, SETTLE_MS))]);
const held = new Map(), busy = new Map();
const queue = (app, fn) => {
  const next = capped(busy.get(app)).then(fn).catch(() => {});
  busy.set(app, next);
  void next.then(() => { if (busy.get(app) === next) busy.delete(app); });
  return capped(next);
};
// Older windows (a system's item sheet, seen live with PF2e's) live in ui.windows and keep the flag as _minimized.
const isMin = (a) => a.minimized ?? a._minimized ?? false;
export async function onCanvas(fn, { keep = [] } = {}) {
  const v2 = [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])]
    .filter((a) => a?.rendered && a.hasFrame !== false && a.options?.window?.minimizable !== false);
  const v1 = Object.values(globalThis.ui?.windows ?? {}).filter((a) => a?.rendered && a.options?.minimizable !== false && a.options?.popOut !== false);
  // A window another demo holds is minimized by this module, not by the GM: held again.
  const apps = [...new Set([...v2, ...v1])].filter((a) => (held.has(a) || !isMin(a)) && typeof a.minimize === "function" && !keep.includes(a));
  for (const a of apps) held.set(a, (held.get(a) ?? 0) + 1);
  try {
    await capped(Promise.all(apps.map((a) => queue(a, () => { if (held.has(a) && !isMin(a)) return a.minimize(); }))));
    return await fn();
  } finally {
    const back = [];
    for (const a of apps) {
      const left = (held.get(a) ?? 1) - 1;
      if (left > 0) { held.set(a, left); continue; }
      held.delete(a);
      back.push(queue(a, () => { if (!held.has(a) && a.rendered && isMin(a)) return a.maximize(); }));
    }
    await capped(Promise.all(back));
  }
}
export const hover =(token, on) => { if (token?.object) globalThis.Hooks?.callAll?.("hoverToken", token.object, on); };
export const toScreen = (p) => globalThis.canvas?.clientCoordinatesFromCanvas?.(p) ?? null;

// ---- dialogs and the map
// The ApplicationV2 window an element sits in, else null.
export function appOf(el) {
  const frame = el?.closest?.(".application");
  if (!frame) return null;
  return [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].find((a) => a?.element === frame) ?? null;
}
// A dialog some step opened: waited for and handed to the runner so it closes with the tour. Null if it never came.
export async function trackDialog(hand, ctx, selector, tries = 30) {
  const el = await waitFor(hand, selector, tries);
  if (!el) return null;
  const app = appOf(el);
  if (app) ctx.track?.(app);
  return el;
}

// A synthetic pointer or wheel event: the real constructor when there is one, else a plain Event with the fields
// assigned (node tests). Untrusted, so the tour's click-outside guard ignores it.
function mapEvent(type, fields) {
  const Ctor = type === "wheel" ? globalThis.WheelEvent : globalThis.PointerEvent;
  if (Ctor) return new Ctor(type, { bubbles: true, cancelable: true, ...fields });
  const e = new Event(type, { bubbles: true, cancelable: true });
  return Object.assign(e, fields);
}
const viewOf = () => globalThis.canvas?.app?.view;
const atPoint = (p) => { const s = toScreen(p); return s ? { clientX: s.x, clientY: s.y } : null; };
// The hand presses on the map and the press reaches the module's own pointer handlers (aimOnMap listens on window in the
// capture phase and checks the target is the canvas view).
export async function clickOnMap(hand, p) {
  const s = toScreen(p);
  if (!s) return;
  await hand.moveTo(s, 700);
  await hand.press();
  const at = { clientX: s.x, clientY: s.y, button: 0 };
  viewOf()?.dispatchEvent?.(mapEvent("pointermove", at));
  viewOf()?.dispatchEvent?.(mapEvent("pointerdown", at));
  globalThis.window?.dispatchEvent?.(mapEvent("pointerup", at));
}
// A press at `from`, a drag to `to` in 20 moves over `ms`, then the release on window (the flyover's aim lifts there).
export async function dragOnMap(hand, from, to, ms = 1200) {
  const a = toScreen(from), b = toScreen(to);
  if (!a || !b) return;
  await hand.moveTo(a, 500);
  await hand.press();
  viewOf()?.dispatchEvent?.(mapEvent("pointerdown", { clientX: a.x, clientY: a.y, button: 0 }));
  const steps = 20;
  // The hand follows the drag, held down; Next, Back or Stop mid-drag (Interrupted out of a pause) still lets go where
  // it got to, so no aim is left hanging on the pointer.
  let at = a;
  hand.setDown?.(true);
  try {
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      at = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      hand.place?.(at, ms / steps);
      globalThis.window?.dispatchEvent?.(mapEvent("pointermove", { clientX: at.x, clientY: at.y, button: 0 }));
      await hand.pause(ms / steps);
    }
  } finally {
    hand.setDown?.(false);
    globalThis.window?.dispatchEvent?.(mapEvent("pointerup", { clientX: at.x, clientY: at.y, button: 0 }));
  }
}
// A wheel turn over the map (the aim ring's size).
export function scrollOnMap(p, deltaY) {
  const at = atPoint(p);
  if (at) viewOf()?.dispatchEvent?.(mapEvent("wheel", { ...at, deltaY }));
}
