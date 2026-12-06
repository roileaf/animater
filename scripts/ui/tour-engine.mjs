// "Show me" tours: a caption and a virtual mouse that demonstrates each step once on the real
// interface, at the user's pace. Next moves on once the step has been shown, Back returns to the
// step before (restoring the snapshot taken before it) and Replay shows this step again. Stop, Esc
// or a real click outside the caption ends the tour; `cleanup` then puts the editor back. An aborted `signal` ends it
// too (the editor closing under it). It resolves "finished" when Next passed the last step, else "stopped".
// Editors add their own primitives through `surface(hand)`: Flash its stage and time slider, the
// studio its timeline, path grid and settings dialog (flash-tour.mjs, finisher-tour.mjs).
import { floated } from "./float-panel.mjs";

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
export class Interrupted extends Error {}

// Whether the hand at `p` (screen pixels) lands on `el`: what is on top there is the element, inside it, round it, or
// beside it in the same row or label (a switch's painted knob sits over its checkbox). Not when another window, a
// module's widget (a calendar over the scene controls) or nothing at all lies there. True where nothing can be asked
// (no elementFromPoint: node tests).
export function reachesPoint(el, p) {
  const d = globalThis.document;
  if (!el || !p || typeof d?.elementFromPoint !== "function") return true;
  let hit = null;
  try { hit = d.elementFromPoint(p.x, p.y); } catch { return true; }
  if (!hit || hit === d.body || hit === d.documentElement) return false;
  if (hit === el || el.contains?.(hit) || hit.contains?.(el)) return true;
  const row = el.closest?.("label, [data-row], [data-setting], .form-group, li") ?? el.parentElement;
  return !!row && (row === hit || !!row.contains?.(hit));
}

// How much a caption box covers of what the hand needs to be seen (pure), 0 when nothing; captionSide picks by it.
// Which edge the caption sits at, "top" or "bottom" (pure): the one whose box (`rects.top`, `rects.bottom`, each
// { left, right, top, bottom }) covers the least of what the hand needs to be seen. The point the hand goes to now
// counts most (it would press the caption, not what lies beneath); then a window's title bar (`bars`: a caption flipped
// to the top sat over them); then the hand's last few points (`recent`), as the points a step presses next mostly lie
// round them. `room` px of margin round each box. A tie keeps `current`, so the caption never jumps for nothing.
export function captionScore(r, { point = null, recent = [], bars = [], room = 24 } = {}) {
  const covers = (p) => !!r && !!p && p.x >= r.left - room && p.x <= r.right + room && p.y >= r.top - room && p.y <= r.bottom + room;
  const overlaps = (b) => !!r && !!b && b.left < r.right + room && b.right > r.left - room && b.top < r.bottom + room && b.bottom > r.top - room;
  return (covers(point) ? 1000 : 0) + bars.filter(overlaps).length * 10 + recent.filter(covers).length;
}
export function captionSide(rects, current, opts = {}) {
  const other = current === "top" ? "bottom" : "top";
  if (!rects?.[other]) return current;
  return captionScore(rects[other], opts) < captionScore(rects[current], opts) ? other : current;
}

// `stayOpen` (the welcome tour): only Stop ends it, so the GM can click around and try things beside it; Esc and
// clicks outside the caption go to Foundry as usual.
// `dock()` (the welcome tour: tour-kit captionStrip) may give the caption a place across: { x, width }, its middle and
// widest on screen (inside the open map beside a settings window), else null for the middle of the screen.
export async function runTour({ root, steps, snapshot, restore, cleanup = () => {}, surface = () => ({}), lead = 700, signal = null, stayOpen = false, dock = null }) {
  const cursor = document.createElement("div"), caption = document.createElement("div");
  cursor.className = "an-tour-cursor";
  cursor.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 11-6.5 1.2 3.8 6.8-2.6 1.4-3.8-6.9L5 20z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
  caption.className = "an-tour-caption";
  floated(cursor, "point"); floated(caption, "point");

  let run = 0, ended = false, finish, how = "stopped";
  const done = new Promise((r) => { finish = r; });
  // Pauses under way, woken when the run changes (Next, Back, Replay, Stop): a cut step throws Interrupted at once, so
  // its finally runs while the tour is still on, not seconds after Stop.
  const sleepers = new Set();
  const bump = () => { run++; for (const wake of [...sleepers]) wake(); return run; };
  // Only Next on the last step passes "finished"; everything else (Stop, Esc, a click outside, an abort event) stops.
  const end = (result) => { if (ended) return; ended = true; how = result === "finished" ? "finished" : "stopped"; bump(); finish(); };
  const onPointer = (e) => { if (e.isTrusted && !caption.contains(e.target)) end(); };
  // Foundry's KeyboardManager listens on window in the bubble phase, and its "dismiss" binding
  // closes the window. This capture listener on window runs before it, so Esc only ends the tour.
  const onKey = (e) => { if (e.key !== "Escape") return; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation?.(); end(); };
  if (!stayOpen) {
    window.addEventListener("pointerdown", onPointer, { capture: true });
    window.addEventListener("keydown", onKey, { capture: true });
  }
  if (signal?.aborted) end(); else signal?.addEventListener?.("abort", end, { once: true });

  // ---- the virtual hand (each demonstration has a run number; Back/Next/Replay/Stop interrupt it)
  let pos = { x: innerWidth / 2, y: innerHeight / 2 };
  // The caption out of the hand's way: a point under it (or just round it) sends it to the other edge of the screen,
  // top or bottom, unless it would cover the point there too. Otherwise the hand would press the caption, not what lies
  // beneath it (seen: a token or a spot on the map near the bottom middle). Between two edges that both leave the point
  // clear it takes the one over fewer window title bars and fewer of the hand's last points (captionSide); the other
  // edge is measured only when the one it is at covers any of that.
  const ROOM = 24;
  const recent = [];
  const boxOf = () => { const r = caption.getBoundingClientRect?.(); return r && (r.width > 0 || r.height > 0) ? r : null; };
  const side = () => (caption.classList.contains("is-top") ? "top" : "bottom");
  const setSide = (s) => { if (s === "top") caption.classList.add("is-top"); else caption.classList.remove("is-top"); };
  // Title bars of the windows on screen (a window hidden for a demo has none to cover), measured at most every 400 ms.
  let bars = [], barsAt = -Infinity;
  const titleBars = () => {
    const now = Date.now();
    if (now - barsAt < 400) return bars;
    barsAt = now;
    const found = globalThis.document?.querySelectorAll?.(".application .window-header, .app .window-header") ?? [];
    bars = [...found].filter((h) => h.closest?.(".application, .app")?.style?.visibility !== "hidden").map((h) => h.getBoundingClientRect?.()).filter((r) => r && r.width > 0 && r.height > 0);
    return bars;
  };
  // The caption's place across from `dock`, asked at most every 400 ms (it reads the screen).
  let dockedAt = -Infinity;
  const docked = (force = false) => {
    if (!dock) return;
    const now = Date.now();
    if (!force && now - dockedAt < 400) return;
    dockedAt = now;
    let d = null;
    try { d = dock() ?? null; } catch { d = null; }
    const ok = d && Number.isFinite(d.x) && Number.isFinite(d.width);
    caption.style.left = ok ? `${Math.round(d.x)}px` : "";
    caption.style.maxWidth = ok ? `${Math.round(d.width)}px` : "";
    // Raised above something drawn along the bottom of the screen (`bottom`, px): a CSS variable, so the caption moved
    // to the top for the hand (is-top) is not held down by it.
    const up = ok && Number.isFinite(d.bottom) ? `${Math.round(d.bottom)}px` : "";
    if (up) caption.style.setProperty?.("--an-tour-bottom", up); else caption.style.removeProperty?.("--an-tour-bottom");
  };
  const dodge = (p) => {
    const here = boxOf();
    if (!here) return;
    const now = side(), opts = { point: p, recent, bars: titleBars(), room: ROOM };
    // Nothing covered where it is: it stays.
    if (captionScore(here, opts) === 0) return;
    setSide(now === "top" ? "bottom" : "top");
    const there = boxOf();
    setSide(captionSide({ [now]: here, [side()]: there }, now, opts));
  };
  const place = (p, ms) => {
    docked(); dodge(p); cursor.style.transition = `transform ${ms}ms cubic-bezier(.4,.1,.2,1)`; cursor.style.transform = `translate(${p.x}px, ${p.y}px)`; pos = p; };
  place(pos, 0);
  // A step may bring its own surface (the welcome tour plays the finisher, flash and cutscene editors' steps in one
  // tour): the hand's find then reveals through that one.
  const make = (id, step = null) => {
    let extra = {};
    const check = () => { if (id !== run) throw new Interrupted(); };
    const setDown = (on) => { if (on) cursor.classList.add("is-down"); else cursor.classList.remove("is-down"); };
    const pause = async (ms) => {
      check();
      await new Promise((resolve) => {
        const wake = () => { clearTimeout(timer); sleepers.delete(wake); resolve(); };
        const timer = setTimeout(wake, ms);
        sleepers.add(wake);
      });
      check();
    };
    const moveTo = async (p, ms = 1100) => {
      check(); place(p, ms);
      recent.push(p); if (recent.length > 6) recent.shift();
      await pause(ms + 120);
    };
    const press = async () => { setDown(true); await pause(220); setDown(false); };
    // The hand on an element it is about to press, as tour-kit's point() brings it there: measured again once the hand
    // has arrived, and found again by its selector when a redraw replaced it meanwhile (a panel drawn again by its own
    // innerHTML while the hand travelled: seen live, the cutscene editor's World tab clicked as a detached copy, so the
    // tab never opened and the next steps found none of its cards). Nudged when it moved by more than 8 px. Then what is
    // on top there is asked (reachesPoint): something else over it (a calendar widget over the scene controls) is
    // scrolled past once; when it still covers the element the hand does not press on the cover. The element (the one
    // on screen now), and whether the hand reached it.
    const arrive = async (el, selector, ms) => {
      let at = center(el);
      await moveTo(at, ms);
      if (!el.isConnected && selector) el = root.querySelector(selector) ?? el;
      const now = center(el);
      if (Math.hypot(now.x - at.x, now.y - at.y) > 8) { at = now; await moveTo(at, 250); }
      if (reachesPoint(el, at)) return { el, reached: true };
      el.scrollIntoView?.({ block: "center", inline: "nearest" }); await pause(150);
      if (!el.isConnected && selector) el = root.querySelector(selector) ?? el;
      at = center(el); await moveTo(at, 300);
      return { el, reached: reachesPoint(el, at) };
    };
    // The press still reaches a covered element (the step after it needs what it opens), only without the hand pressing
    // on the widget over it.
    const click = async (selector) => {
      const found = root.querySelector(selector); if (!found) throw new Interrupted();
      // Out of a folded group first (a closed <details> round it), then into the middle of its window.
      for (let p = found.parentElement; p; p = p.parentElement) if (p.tagName === "DETAILS" && !p.open) p.open = true;
      found.scrollIntoView({ block: "center", inline: "nearest" }); await pause(150);
      const { el, reached } = await arrive(found, selector);
      if (reached) await press();
      el.click(); await pause(500);
    };
    // `receiver` gets the moves and the release: window (Flash), or the dragged element itself
    // when the editor listens on it (the studio's keyframe dots). `cancel` is the event an
    // interrupted drag ends with: "pointercancel" tells the editor to commit nothing, because the
    // editor has already been put back by then.
    const drag = async (target, to, ms = 1600, { receiver = window, cancel = "pointerup" } = {}) => {
      if (!target) throw new Interrupted();
      const from = center(target);
      await moveTo(from);
      setDown(true);
      target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: from.x, clientY: from.y, button: 0, pointerId: 1 }));
      const steps = 30;
      let finished = false;
      try {
        for (let i = 1; i <= steps; i++) {
          check();
          const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
          place(p, ms / steps); await wait(ms / steps);
          receiver.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: p.x, clientY: p.y, button: 0, pointerId: 1 }));
        }
        finished = true;
      } finally {
        receiver.dispatchEvent(new PointerEvent(finished ? "pointerup" : cancel, { bubbles: true, clientX: pos.x, clientY: pos.y, button: 0, pointerId: 1 }));
        setDown(false);
      }
      await pause(500);
    };
    // An element that is not on screen yet: the surface's finder may reveal it (a tab, a dialog).
    const find = async (selector) => {
      let el = root.querySelector(selector);
      if (!el && extra.find) el = await extra.find(selector);
      if (!el) throw new Interrupted();
      return el;
    };
    const reach = async (selector) => {
      const found = await find(selector);
      found.scrollIntoView({ block: "nearest" }); await pause(150);
      const { el, reached } = await arrive(found, selector);
      if (reached) await press();
      return el;
    };
    const choose = async (selector, value) => {
      const el = await reach(selector);
      el.value = value; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); await pause(600);
    };
    const tick = async (selector) => { const el = await reach(selector); el.click(); await pause(600); };
    const type = async (selector, words) => {
      const el = await reach(selector);
      el.value = "";
      for (const ch of words) { el.value += ch; el.dispatchEvent(new Event("input", { bubbles: true })); await pause(150); }
      el.dispatchEvent(new Event("change", { bubbles: true })); await pause(450);
    };
    // Drag a number field's label sideways, the way a hand scrubs a value.
    const scrubLabel = async (selector, dx) => {
      const input = await find(selector), label = input?.closest("label"); if (!label) throw new Interrupted();
      label.scrollIntoView({ block: "nearest" }); await pause(150);
      const r = label.getBoundingClientRect(), from = { x: r.left + 12, y: r.top + 6 };
      await moveTo(from); setDown(true);
      label.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: from.x, clientY: from.y, button: 0, pointerId: 1 }));
      try {
        for (let i = 1; i <= 24; i++) { check(); const p = { x: from.x + (dx * i) / 24, y: from.y }; place(p, 45); await wait(45); window.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: p.x, clientY: p.y, button: 0, pointerId: 1 })); }
      } finally { window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: pos.x, clientY: pos.y, button: 0, pointerId: 1 })); setDown(false); }
      await pause(500);
    };
    const hand = { check, place, setDown, pause, moveTo, press, click, drag, find, choose, tick, type, scrubLabel };
    extra = (step?.surface ?? surface)(hand) ?? {};
    return { ...hand, ...extra, find };
  };

  const snapshots = [];
  let index = 0;
  const go = async (i, { replay = false } = {}) => {
    const id = bump();
    index = i;
    if (replay || snapshots[i]) restore(snapshots[i]); else snapshots[i] = snapshot();
    caption.innerHTML = `<span class="an-tour-step">Step ${i + 1} of ${steps.length}</span><span class="an-tour-text">${steps[i].say}</span><span class="an-tour-nav"><button type="button" data-tour="back" ${i === 0 ? "disabled" : ""}>‹ Back</button><button type="button" data-tour="replay" title="Show this step again">↺</button><button type="button" data-tour="next" class="is-primary" disabled title="Available once this step has been shown">${i === steps.length - 1 ? "Finish" : "Next ›"}</button><button type="button" data-tour="stop" title="Stop the guide">✕</button></span>`;
    caption.querySelector('[data-tour="back"]').onclick = () => void go(index - 1, { replay: true });
    caption.querySelector('[data-tour="replay"]').onclick = () => void go(index, { replay: true });
    caption.querySelector('[data-tour="next"]').onclick = () => { if (index === steps.length - 1) return end("finished"); void go(index + 1); };
    caption.querySelector('[data-tour="stop"]').onclick = end;
    docked(true);
    // Next waits until the step has been shown, so a step is never left half done.
    try { await wait(lead); if (id === run) await steps[i].show(make(id, steps[i])); } catch (error) { if (!(error instanceof Interrupted)) { console.warn(`Animater | tour: step ${i + 1} failed, the guide stops`, error); end(); } }
    if (id === run) { const next = caption.querySelector('[data-tour="next"]'); if (next) { next.disabled = false; next.removeAttribute("title"); } }
  };
  void go(0);
  await done;

  window.removeEventListener("pointerdown", onPointer, { capture: true });
  window.removeEventListener("keydown", onKey, { capture: true });
  cursor.remove(); caption.remove();
  await cleanup();
  return how;
}
