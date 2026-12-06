import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runTour, Interrupted } from "../../scripts/ui/tour-engine.mjs";
import { FLASH_TOURS, runFlashTour } from "../../scripts/ui/flash-tour.mjs";
import { installFakeDOM } from "../helpers/fake-dom.mjs";

const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
// Starts a tour on a fake DOM. `state.value` stands for the editor: snapshot/restore read and write it.
function start(steps, extra = {}) {
  const dom = installFakeDOM();
  const state = { value: "original" }, restored = [], cleaned = [];
  const done = runTour({
    root: { querySelector: () => null }, steps, lead: 0,
    snapshot: () => ({ value: state.value }),
    restore: (s) => { restored.push(s); state.value = s.value; },
    cleanup: () => { cleaned.push(state.value); state.value = "original"; },
    ...extra,
  });
  const button = (name) => dom.caption()?.querySelector(`[data-tour="${name}"]`) ?? null;
  return { dom, state, restored, cleaned, done, button };
}

test("Next stays disabled until the step has been shown", async () => {
  const gate = deferred();
  const t = start([{ say: "One", show: async () => { await gate.promise; } }, { say: "Two", show: async () => {} }]);
  try {
    await settle();
    assert.match(t.dom.caption().innerHTML, /Step 1 of 2/);
    assert.equal(t.button("next").disabled, true, "not shown yet");
    assert.equal(t.button("back").disabled, true, "no step before the first");
    gate.resolve(); await settle();
    assert.equal(t.button("next").disabled, false);
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
});

test("Back restores the snapshot taken before the previous step; Replay restores this step's", async () => {
  const shown = [];
  const t = start([
    { say: "One", show: async () => { shown.push(1); t.state.value = "after one"; } },
    { say: "Two", show: async () => { shown.push(2); t.state.value = "after two"; } },
  ]);
  try {
    await settle(); t.button("next").click(); await settle();
    assert.equal(t.state.value, "after two");
    t.button("replay").click(); await settle();
    assert.deepEqual(t.restored.at(-1), { value: "after one" }, "Replay: the state before step two");
    t.button("back").click(); await settle();
    assert.deepEqual(t.restored.at(-1), { value: "original" }, "Back: the state before step one");
    assert.deepEqual(shown, [1, 2, 2, 1]);
    assert.match(t.dom.caption().innerHTML, /Step 1 of 2/);
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
});

test("the caption moves to the top while the hand goes under it, and back when the hand goes under it there", async () => {
  const where = [];
  const t = start([{ say: "One", show: async (hand) => {
    const cap = t.dom.caption();
    // Bottom middle (the usual place), or top middle with is-top: 600 wide, 50 tall, on a 1200 x 800 screen.
    cap.getBoundingClientRect = () => (cap.classList.contains("is-top") ? { left: 300, right: 900, top: 28, bottom: 78, width: 600, height: 50 } : { left: 300, right: 900, top: 722, bottom: 772, width: 600, height: 50 });
    await hand.moveTo({ x: 100, y: 300 }, 0); where.push(cap.classList.contains("is-top"));
    await hand.moveTo({ x: 600, y: 740 }, 0); where.push(cap.classList.contains("is-top"));
    await hand.moveTo({ x: 600, y: 400 }, 0); where.push(cap.classList.contains("is-top"));
    await hand.moveTo({ x: 650, y: 60 }, 0); where.push(cap.classList.contains("is-top"));
  } }]);
  try {
    await settle(900);
    assert.deepEqual(where, [false, true, true, false], "away from the hand only when it would cover the point");
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
});

test("dock gives the caption its place across (inside the open map beside the settings window), else the middle", async () => {
  let strip = { x: 520.4, width: 700 };
  const seen = [];
  const t = start([{ say: "One", show: async (hand) => {
    const cap = t.dom.caption();
    seen.push([cap.style.left, cap.style.maxWidth]);
    strip = null;
    await new Promise((r) => setTimeout(r, 450));
    await hand.moveTo({ x: 10, y: 10 }, 0);
    seen.push([cap.style.left, cap.style.maxWidth]);
  } }], { dock: () => strip });
  try {
    await settle(900);
    assert.deepEqual(seen, [["520px", "700px"], ["", ""]]);
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
});

test("a caption at the top over a window's title bar goes back down when the bottom covers nothing", async () => {
  const where = [];
  const bar = { left: 1000, right: 1180, top: 40, bottom: 70, width: 180, height: 30 };
  const t = start([{ say: "One", show: async (hand) => {
    const cap = t.dom.caption();
    cap.getBoundingClientRect = () => (cap.classList.contains("is-top") ? { left: 300, right: 1100, top: 28, bottom: 78, width: 800, height: 50 } : { left: 300, right: 1100, top: 722, bottom: 772, width: 800, height: 50 });
    // The hand at the bottom middle sends it up.
    await hand.moveTo({ x: 600, y: 740 }, 0); where.push(cap.classList.contains("is-top"));
    // A window opens with its title bar under the top caption: away from the point, it goes back down.
    globalThis.document.querySelectorAll = () => [{ closest: () => ({ style: {} }), getBoundingClientRect: () => bar }];
    await new Promise((r) => setTimeout(r, 450));
    await hand.moveTo({ x: 600, y: 400 }, 0); where.push(cap.classList.contains("is-top"));
  } }]);
  try {
    await settle(1200);
    assert.deepEqual(where, [true, false]);
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
});

test("Stop ends the tour: cleanup once, cursor, caption and listeners gone", async () => {
  const t = start([{ say: "One", show: async () => { t.state.value = "changed"; } }]);
  try {
    await settle();
    assert.equal(t.dom.listeners.length, 2, "pointerdown and keydown");
    t.button("stop").click();
    assert.equal(await t.done, "stopped", "Stop on the last step is not a finish");
    assert.deepEqual(t.cleaned, ["changed"]);
    assert.equal(t.state.value, "original");
    assert.equal(t.dom.caption(), null);
    assert.equal(t.dom.cursor(), null);
    assert.equal(t.dom.listeners.length, 0);
  } finally { t.dom.restore(); }
});

test("Esc or a real click outside the caption ends it; other keys and synthetic clicks do not", async () => {
  const t = start([{ say: "One", show: async () => {} }]);
  try {
    await settle();
    t.dom.fire("keydown", { key: "a" });
    t.dom.fire("pointerdown", { isTrusted: false, target: {} });
    t.dom.fire("pointerdown", { isTrusted: true, target: t.button("replay") });
    await settle();
    assert.equal(t.cleaned.length, 0, "still running");
    t.dom.fire("keydown", { key: "Escape" }); await t.done;
    assert.equal(t.cleaned.length, 1);
  } finally { t.dom.restore(); }
  const u = start([{ say: "One", show: async () => {} }]);
  try {
    await settle();
    u.dom.fire("pointerdown", { isTrusted: true, target: {} }); await u.done;
    assert.equal(u.cleaned.length, 1);
  } finally { u.dom.restore(); }
});

test("stayOpen: Esc and real clicks outside the caption leave it running; only Stop ends it", async () => {
  const t = start([{ say: "One", show: async () => {} }], { stayOpen: true });
  try {
    await settle();
    assert.equal(t.dom.listeners.length, 0, "no outside-click or Esc listener");
    t.dom.fire("keydown", { key: "Escape" });
    t.dom.fire("pointerdown", { isTrusted: true, target: {} });
    await settle();
    assert.equal(t.cleaned.length, 0, "still running");
    t.button("stop").click();
    assert.equal(await t.done, "stopped");
    assert.equal(t.cleaned.length, 1);
  } finally { t.dom.restore(); }
});

// Foundry's KeyboardManager listens for keydown on window in the bubble phase; its core
// "dismiss" binding would close the Animater window (and the restored drafts with it). The tour's
// listener is a window capture listener, so it runs first, and it swallows the Esc.
test("Esc is swallowed: prevented and stopped in the window capture phase before Foundry sees it", async () => {
  const t = start([{ say: "One", show: async () => {} }]);
  try {
    await settle();
    const key = t.dom.listeners.find((l) => l.type === "keydown");
    assert.equal(key.options?.capture, true, "registered for the capture phase");
    const event = (k) => ({ key: k, calls: [], preventDefault() { this.calls.push("prevent"); }, stopPropagation() { this.calls.push("stop"); }, stopImmediatePropagation() { this.calls.push("immediate"); } });
    const other = event("a");
    t.dom.fire("keydown", other);
    assert.deepEqual(other.calls, [], "other keys reach the page untouched");
    const esc = event("Escape");
    t.dom.fire("keydown", esc); await t.done;
    assert.deepEqual(esc.calls.sort(), ["immediate", "prevent", "stop"]);
    assert.equal(t.cleaned.length, 1);
  } finally { t.dom.restore(); }
});

test("the last step's Next says Finish and ends the tour", async () => {
  const t = start([{ say: "One", show: async () => {} }, { say: "Two", show: async () => {} }]);
  try {
    await settle();
    assert.match(t.dom.caption().innerHTML, /Next ›/);
    t.button("next").click(); await settle();
    assert.match(t.dom.caption().innerHTML, />Finish</);
    t.button("next").click();
    assert.equal(await t.done, "finished", "Next past the last step finishes the tour");
    assert.equal(t.cleaned.length, 1);
  } finally { t.dom.restore(); }
});

test("a missing element stops the step quietly; any other error ends the tour", async () => {
  const t = start([{ say: "One", show: async () => { throw new Interrupted(); } }]);
  try {
    await settle();
    assert.ok(t.dom.caption(), "the caption stays for Replay, Back or Stop");
    assert.equal(t.button("next").disabled, false);
    assert.equal(t.cleaned.length, 0);
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
  const u = start([{ say: "One", show: async () => { throw new TypeError("boom"); } }]);
  try {
    await u.done;
    assert.equal(u.cleaned.length, 1);
    assert.equal(u.dom.caption(), null);
  } finally { u.dom.restore(); }
});

test("surface helpers reach the steps, and find falls back to the surface's finder", async () => {
  const got = [];
  const t = start([{ say: "One", show: async (h) => {
    got.push(h.extra, await h.find("#only-in-surface"));
    try { await h.find("#nowhere"); } catch (error) { got.push(error instanceof Interrupted); }
  } }], { surface: (hand) => ({ extra: typeof hand.click, find: async (selector) => (selector === "#only-in-surface" ? { found: selector } : null) }) });
  try {
    await settle();
    assert.deepEqual(got, ["function", { found: "#only-in-surface" }, true]);
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
});

test("a step's own surface reaches the hand and its find reveals for choose", async () => {
  const el = { value: "", scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), dispatchEvent: () => true };
  const got = [];
  const t = start([{ say: "One", surface: (hand) => ({ own: typeof hand.click, find: async (selector) => (selector === "#revealed" ? el : null) }), show: async (h) => {
    got.push(h.own);
    await h.choose("#revealed", "picked");
  } }], { surface: () => ({ own: "the tour's", find: async () => null }) });
  try {
    await settle(2600);
    assert.deepEqual(got, ["function"], "the step's surface, not the tour's");
    assert.equal(el.value, "picked", "the step's find revealed the element for choose");
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
});

test("an interrupted drag still releases the pointer", async () => {
  const events = [];
  const target = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), dispatchEvent: (e) => { events.push(["target", e.type]); return true; } };
  const receiver = { dispatchEvent: (e) => { events.push(["receiver", e.type]); return true; } };
  const t = start([{ say: "Drag", show: async (h) => { await h.drag(target, { x: 300, y: 300 }, 3000, { receiver }); } }]);
  try {
    await settle(1500);
    const cursor = t.dom.cursor();
    assert.ok(cursor.classList.contains("is-down"), "mid-drag");
    t.button("stop").click(); await t.done; await settle(150);
    assert.deepEqual(events[0], ["target", "pointerdown"]);
    assert.ok(events.some(([to, type]) => to === "receiver" && type === "pointermove"));
    assert.deepEqual(events.at(-1), ["receiver", "pointerup"]);
    assert.equal(cursor.classList.contains("is-down"), false);
    assert.deepEqual(t.dom.windowEvents, [], "a receiver keeps the moves off window");
  } finally { t.dom.restore(); }
});

test("an interrupted drag can be cancelled instead of released, so the editor commits nothing", async () => {
  const events = [];
  const target = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), dispatchEvent: (e) => { events.push(e.type); return true; } };
  const t = start([{ say: "Drag", show: async (h) => { await h.drag(target, { x: 300, y: 300 }, 3000, { receiver: target, cancel: "pointercancel" }); } }]);
  try {
    await settle(1500);
    t.button("stop").click(); await t.done; await settle(150);
    assert.equal(events[0], "pointerdown");
    assert.equal(events.at(-1), "pointercancel");
    assert.ok(!events.includes("pointerup"), "no release reaches the editor");
  } finally { t.dom.restore(); }
});

test("Flash keeps its tours and its API, and hands the machinery to the shared engine", async () => {
  assert.ok(Object.isFrozen(FLASH_TOURS));
  assert.deepEqual({ ...FLASH_TOURS }, {
    slide: { label: "A sliding title", detail: "Keyframes: move text across the screen." },
    signature: { label: "A signature move", detail: "An attack's big moment: background, band, letters, impact, linked to a recipe." },
  });
  const src = readFileSync(new URL("../../scripts/ui/flash-tour.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/tour-engine\.mjs"/);
  assert.doesNotMatch(src, /createElement|addEventListener|an-tour-cursor/, "no cursor, caption or listeners of its own");
  const engine = readFileSync(new URL("../../scripts/ui/tour-engine.mjs", import.meta.url), "utf8");
  for (const cls of ["an-tour-cursor", "an-tour-caption", "an-tour-step", "an-tour-text", "an-tour-nav"]) assert.match(engine, new RegExp(cls));
  assert.equal(await runFlashTour({ touring: true, w: null }, "slide"), undefined, "a running tour is never started twice");
});

test("Esc ends a Flash tour and puts the Flash editor back exactly", async () => {
  const dom = installFakeDOM();
  try {
    let renders = 0;
    const draft = { id: "mine", name: "Mine" }, undo = ["u1"], redo = [];
    const editor = { w: { root: { querySelector: () => null }, render: () => { renders++; } }, touring: false, editing: false, selectedId: "mine", draft, dirty: true, layerIndex: 2, time: 900, undoStack: undo, redoStack: redo, preview: null, playing: false };
    const running = runFlashTour(editor, "slide");
    assert.equal(editor.touring, true);
    assert.equal(editor.selectedId, "tour-practice");
    assert.equal(editor.draft.name, "Practice: a sliding title");
    await settle();
    dom.fire("keydown", { key: "Escape" });
    await running;
    assert.equal(editor.touring, false);
    assert.equal(editor.draft, draft);
    assert.deepEqual([editor.editing, editor.selectedId, editor.dirty, editor.layerIndex, editor.time], [false, "mine", true, 2, 900]);
    assert.equal(editor.undoStack, undo);
    assert.equal(editor.redoStack, redo);
    assert.ok(renders >= 2);
  } finally { dom.restore(); }
});

test("an aborted signal ends the tour and runs cleanup (the editor closing under it)", async () => {
  const stop = new AbortController();
  const t = start([{ say: "One", show: async () => {} }, { say: "Two", show: async () => {} }], { signal: stop.signal });
  try {
    await settle();
    stop.abort();
    assert.equal(await t.done, "stopped", "the abort event is not taken for a finish");
    assert.deepEqual(t.cleaned, ["original"]);
    assert.equal(t.dom.caption(), null, "caption gone");
    const late = start([{ say: "One", show: async () => {} }], { signal: stop.signal });
    await late.done;
    assert.equal(late.cleaned.length, 1, "already aborted: ends at once");
  } finally { t.dom.restore(); }
});

test("Next and Stop wake a pause under way: the cut step's finally runs at once, not when its pause would end", async () => {
  const order = [];
  const t = start([
    { say: "One", show: async (hand) => { try { await hand.pause(60000); } finally { order.push("one cut"); } } },
    { say: "Two", show: async (hand) => { try { await hand.pause(60000); } finally { order.push("two cut"); } } },
  ], { cleanup: () => { order.push("cleanup"); } });
  try {
    await settle();
    t.button("next").disabled = false; t.button("next").click(); await settle();
    assert.deepEqual(order, ["one cut"], "Next woke step one's pause");
    const at = Date.now();
    t.button("stop").click(); await t.done; await settle();
    assert.ok(Date.now() - at < 1000, "Stop did not wait for the pause");
    assert.deepEqual(order.slice().sort(), ["cleanup", "one cut", "two cut"]);
  } finally { t.dom.restore(); }
});

test("a pause asked for after the step was cut throws at once", async () => {
  let thrown = null;
  const t = start([{ say: "One", show: async (hand) => {
    try { await hand.pause(60000); } finally {
      const at = Date.now();
      try { await hand.pause(60000); } catch (e) { thrown = [e instanceof Interrupted, Date.now() - at < 1000]; }
    }
  } }]);
  try {
    await settle();
    t.button("stop").click(); await t.done; await settle();
    assert.deepEqual(thrown, [true, true]);
  } finally { t.dom.restore(); }
});

// A pressable element of the fake page: where it is drawn, and its clicks counted.
const pressable = (name, clicks, extra = {}) => ({
  name, isConnected: true, parentElement: null, scrollIntoView() {}, click() { clicks.push(name); },
  getBoundingClientRect: () => ({ left: 100, top: 100, width: 40, height: 20 }), contains: () => false, ...extra,
});

test("click presses the element drawn again while the hand travelled (found again by its selector), not the detached copy", async () => {
  const clicks = [];
  const stale = pressable("stale", clicks), fresh = pressable("fresh", clicks);
  let drawn = stale;
  const root = { querySelector: (sel) => (sel === "#tab" ? drawn : null) };
  const t = start([{ say: "One", show: async (h) => {
    // The panel redraws its innerHTML once the hand is on its way.
    setTimeout(() => { stale.isConnected = false; drawn = fresh; }, 300);
    await h.click("#tab");
  } }], { root });
  try {
    await settle(2600);
    assert.deepEqual(clicks, ["fresh"]);
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
});

test("click and tick do not press on a widget covering the target, and still click the target", async () => {
  const clicks = [], downs = [];
  const target = pressable("target", clicks);
  const root = { querySelector: (sel) => (sel === "#row" ? target : null) };
  const t = start([{ say: "One", show: async (h) => {
    const cursor = t.dom.cursor(), add = cursor.classList.add;
    cursor.classList.add = (c) => { if (c === "is-down") downs.push(c); return add(c); };
    globalThis.document.elementFromPoint = () => ({ id: "calendar-widget", contains: () => false });
    await h.click("#row");
    await h.tick("#row");
    globalThis.document.elementFromPoint = () => target;
    await h.click("#row");
  } }], { root });
  try {
    await settle(7500);
    assert.deepEqual(clicks, ["target", "target", "target"], "every press still reaches the target");
    assert.equal(downs.length, 1, "the hand pressed only when nothing covered it");
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
});

test("dock's bottom raises the caption through --an-tour-bottom, and lets it down again", async () => {
  let strip = { x: 500, width: 700, bottom: 412.4 };
  const seen = [];
  const t = start([{ say: "One", show: async (hand) => {
    const cap = t.dom.caption(), vars = new Map();
    cap.style.setProperty = (k, v) => vars.set(k, v);
    cap.style.removeProperty = (k) => vars.delete(k);
    await new Promise((r) => setTimeout(r, 450));
    await hand.moveTo({ x: 10, y: 10 }, 0);
    seen.push(vars.get("--an-tour-bottom") ?? null);
    strip = { x: 500, width: 700 };
    await new Promise((r) => setTimeout(r, 450));
    await hand.moveTo({ x: 20, y: 10 }, 0);
    seen.push(vars.get("--an-tour-bottom") ?? null);
  } }], { dock: () => strip });
  try {
    await settle(1400);
    assert.deepEqual(seen, ["412px", null]);
    t.button("stop").click(); await t.done;
  } finally { t.dom.restore(); }
});
