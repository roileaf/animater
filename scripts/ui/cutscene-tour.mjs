// "Show me" in the cutscene editor: two guided tours on a made-up scene with made-up tokens (../shell/cutscene-practice-scene.mjs),
// in a practice cutscene that is never saved (id tour-practice).
// The engine is shared with Flash and the Finishers studio (./tour-engine.mjs); this file holds the steps and the
// editor's own hand: scrubbing the timeline, dragging on the map, and dropping library cards onto the map or a timeline
// row the way a real drag would. The editor (../shell/cutscene-editor.mjs startCutsceneTour) makes the scene, opens the practice,
// lends a host, and takes the GM back to their own scene and cutscene when the tour ends.
//
// Each step names the selectors it clicks (`targets`) and the library tab it runs on (`tab`):
// tests/shell/cutscene-tour.test.mjs checks they are on screen in the editor's HTML, so a UI rename breaks a test.
import { runTour, wait, center, Interrupted } from "./tour-engine.mjs";

export const CUT_TOUR_ID = "tour-practice";

export const CUT_TOURS = Object.freeze({
  first: { label: "A first cutscene", detail: "The camera frame, a token walking, an effect and words.", tokens: 1 },
  finish: { label: "A finishing blow", detail: "Dusk, rain, and one token launching another.", tokens: 2 },
});

// The tokens the tour uses: the practice scene's made-up ones, by name (A, then B).
export function tourCast(live, need = 1) {
  const list = [...(live ?? [])].filter((t) => t?.id).sort((x, y) => String(x.name ?? "").localeCompare(String(y.name ?? "")));
  if (list.length < need || !list.length) return null;
  const pick = (t) => (t ? { id: t.id, name: String(t.name ?? "Token") } : null);
  return { a: pick(list[0]), b: pick(list[1]) };
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const SEL = {
  play: '[data-act="play"]', stop: '[data-act="stop"]', playerView: '[data-act="view"][data-val="pl"]', directorView: '[data-act="view"][data-val="dir"]', present: '[data-act="present"]',
  keep: '[data-field="keepEnd"]', fxTab: '[data-act="lib-tab"][data-val="fx"]', textTab: '[data-act="lib-tab"][data-val="text"]',
  worldTab: '[data-act="lib-tab"][data-val="frag"]', title: '[data-drag="text:title"]', dusk: '[data-act="sun-add"][data-val="18"]',
  rain: '[data-drag="wx:rain"]', wxRow: '.lane[data-row="wx"]', launch: '[data-drag="fin:launch"]',
  byToken: '[data-act="fin-by"][data-val="token"]', from: '[data-field="fin-from"]',
};

// Play from the start and wait for the end (or 12 s).
const playAll = async (h) => { await h.click(SEL.stop); await h.click(SEL.play); await h.waitPlayed(12000); };

function first({ a }) {
  const A = `<b>${esc(a.name)}</b>`;
  return [
    { say: `Let's make a short cutscene: the camera frames ${A}, ${A} walks, an effect plays and words appear. We'll practise on a cutscene that is never saved. Press <b>Next</b> when you're ready.`, targets: [], show: async () => {} },
    { say: "Drag a box on the empty map: that is the <b>camera frame</b>, what the players will see.", targets: [],
      show: async (h) => { const c = h.tokenCentre(a.id), g = h.grid(); await h.boardDrag({ x: c.x - 6 * g, y: c.y - 3.5 * g }, { x: c.x + 6 * g, y: c.y + 3.5 * g }); } },
    { say: `Press on ${A} and let go: that pins where it starts. Then click the timeline at <b>2 s</b> to move the playhead, and drag ${A} to where it walks to.`, targets: [],
      show: async (h) => {
        const c = h.tokenCentre(a.id), g = h.grid();
        await h.boardDrag(c, { x: c.x + 0.15 * g, y: c.y }, 500);
        await h.scrubTo(2);
        const now = h.tokenCentre(a.id);
        await h.boardDrag(now, { x: now.x + 3 * g, y: now.y });
      } },
    { say: `Open <b>✦ Effects</b> and drag an effect onto ${A}. It plays on ${A} at the playhead.`, tab: "fx", targets: [SEL.fxTab],
      show: async (h) => { await h.click(SEL.fxTab); await h.dropCard(".ce-lib .item[data-drag^=\"fx:\"]", h.tokenCentre(a.id)); } },
    { say: "Open <b>T Text</b>, drag <b>Title</b> onto the map and type the words. Enter keeps them.", tab: "text", targets: [SEL.textTab, SEL.title],
      show: async (h) => { await h.click(SEL.textTab); const c = h.tokenCentre(a.id), g = h.grid(); await h.dropCard(SEL.title, { x: c.x, y: c.y - 2 * g }); await h.typeWords("The ambush"); } },
    { say: "Click the timeline at <b>3 s</b>, then drag the camera frame by its edge: the camera glides there.", targets: [],
      show: async (h) => { await h.scrubTo(3); const f = h.frame(); if (!f) throw new Interrupted(); const g = h.grid(); const edge = { x: f.x + f.w / 2, y: f.y }; await h.boardDrag(edge, { x: edge.x + 4 * g, y: edge.y + g }); } },
    { say: "Press <b>▶ Play</b> (or Space) to watch it. <b>■</b> takes it back to the start.", targets: [SEL.stop, SEL.play], show: playAll },
    // Player view is pressed, so the step shows what the caption says (pointed at only, nothing changed: seen live), then
    // Director view is pressed again for the steps after it. Present to players is only pointed at: it plays to everyone.
    { say: "<b>👁 Player view</b> shows exactly what the players will see. <b>Present to players</b> plays it on every screen.", targets: [SEL.playerView, SEL.directorView, SEL.present],
      show: async (h) => { await h.click(SEL.playerView); await h.pause(2200); await h.click(SEL.directorView); await h.pointAt(SEL.present); } },
    { say: "That's it! Use <b>＋</b> for a new cutscene of your own. Press <b>Finish</b> and the practice cutscene goes away; yours comes back as it was.", targets: [], show: async () => {} },
  ];
}

function finish({ a, b }) {
  const A = `<b>${esc(a.name)}</b>`, B = `<b>${esc(b.name)}</b>`;
  return [
    { say: `Let's have ${A} finish ${B}, at dusk, in the rain. We'll practise on a cutscene that is never saved. Press <b>Next</b> when you're ready.`, targets: [], show: async () => {} },
    { say: "Open <b>🌍 World</b> and click <b>🌇 Dusk</b>: a sun key at the playhead. The light turns to evening.", tab: "frag", targets: [SEL.worldTab, SEL.dusk],
      show: async (h) => { await h.click(SEL.worldTab); await h.click(SEL.dusk); } },
    { say: "Drag <b>🌧 Rain</b> onto the timeline: the rain starts there.", tab: "frag", targets: [SEL.rain, SEL.wxRow],
      show: async (h) => { await h.dropOnTimeline(SEL.rain, SEL.wxRow, 0.5); } },
    { say: `Click the timeline at <b>1 s</b>, then drag <b>🚀 Launch</b> onto ${B}.`, tab: "frag", targets: [SEL.launch],
      show: async (h) => { await h.scrubTo(1); await h.dropCard(SEL.launch, h.tokenCentre(b.id)); } },
    { say: `In the inspector, <b>Struck from</b> → <b>A token</b>, and pick ${A}: ${B} flies away from ${A}.`, tab: "frag", targets: [SEL.byToken, SEL.from],
      show: async (h) => { await h.click(SEL.byToken); await h.choose(SEL.from, a.id); } },
    { say: `Tick <b>Tokens stay where it ends</b>: when the cutscene is over, ${B} stays where it landed.`, tab: "frag", targets: [SEL.keep],
      show: async (h) => { await h.tick(SEL.keep); } },
    { say: "Press <b>▶ Play</b> (or Space) to watch it from the start.", tab: "frag", targets: [SEL.stop, SEL.play], show: playAll },
    { say: "Done! Every finisher is under <b>🌍 World → Finish a token</b>. Press <b>Finish</b> and the practice cutscene goes away; yours comes back as it was.", tab: "frag", targets: [], show: async () => {} },
  ];
}

export const cutTourSteps = (tour, cast) => (tour === "finish" ? finish(cast) : first(cast));

// The editor's own hand, on top of the engine's. `host` (from the editor): root, board(), toClient(p), grid(),
// tokenBox(id), frame(), laneX(t), playing(). Map points are in scene pixels; the hand turns them into screen points.
export function cutSurface(host, hand) {
  const need = (el) => { if (!el) throw new Interrupted(); return el; };
  const q = (selector) => host.root?.querySelector?.(selector) ?? null;
  const grid = () => host.grid?.() || 100;
  const tokenCentre = (id) => { const b = need(host.tokenBox?.(id)); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; };
  const frame = () => host.frame?.() ?? null;
  const ptr = (type, p, extra = {}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 0, buttons: 1, pointerId: 1, isPrimary: true, ...extra });

  // A press and drag on the map, the way the map editing reads it: down on the board, moves and the release on the window.
  const boardDrag = async (fromMap, toMap, ms = 1300) => {
    const board = need(host.board?.());
    const from = host.toClient(fromMap), to = host.toClient(toMap);
    await hand.moveTo(from); hand.setDown(true);
    board.dispatchEvent(ptr("pointerdown", from));
    const steps = 26;
    let last = from, finished = false;
    try {
      for (let i = 1; i <= steps; i++) {
        hand.check();
        last = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
        hand.place(last, ms / steps); await wait(ms / steps);
        window.dispatchEvent(ptr("pointermove", last));
      }
      finished = true;
    } finally {
      window.dispatchEvent(ptr(finished ? "pointerup" : "pointercancel", last, { buttons: 0 }));
      hand.setDown(false);
    }
    await hand.pause(450);
  };

  // Click the timeline's ruler at time t and slide along it, the way a hand scrubs.
  const scrubTo = async (t) => {
    const ruler = need(q('.lane.ruler[data-row="ruler"]'));
    ruler.scrollIntoView?.({ block: "nearest", inline: "nearest" }); await hand.pause(150);
    const y = ruler.getBoundingClientRect().top + 6, at = (s) => ({ x: host.laneX(s), y });
    const from = host.t?.() ?? 0, steps = 16;
    await hand.moveTo(at(from)); hand.setDown(true);
    ruler.dispatchEvent(ptr("pointerdown", at(from)));
    let last = at(from), finished = false;
    try {
      for (let i = 1; i <= steps; i++) {
        hand.check();
        last = at(from + ((t - from) * i) / steps);
        hand.place(last, 50); await wait(50);
        window.dispatchEvent(ptr("pointermove", last));
      }
      finished = true;
    } finally {
      window.dispatchEvent(ptr(finished ? "pointerup" : "pointercancel", last, { buttons: 0 }));
      hand.setDown(false);
    }
    await hand.pause(350);
  };

  // A library card carried to a screen point and dropped on `target` there, as the browser's drag and drop would.
  const carry = async (selector, to, target) => {
    const card = need(q(selector));
    card.scrollIntoView?.({ block: "nearest" }); await hand.pause(150);
    await hand.moveTo(center(card)); hand.setDown(true); await hand.pause(200);
    const data = new DataTransfer();
    data.setData("text/plain", card.dataset.drag);
    data.effectAllowed = "copy";
    try {
      await hand.moveTo(to, 1200);
      const ev = (type) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: to.x, clientY: to.y, dataTransfer: data });
      target.dispatchEvent(ev("dragover"));
      target.dispatchEvent(ev("drop"));
    } finally { hand.setDown(false); }
    await hand.pause(500);
  };
  const dropCard = async (selector, toMap) => carry(selector, host.toClient(toMap), need(host.board?.()));
  const dropOnTimeline = async (selector, rowSelector, t) => {
    const row = need(q(rowSelector));
    row.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    const r = row.getBoundingClientRect();
    await carry(selector, { x: host.laneX(t), y: r.top + Math.min(14, r.height / 2) }, row);
  };

  // New words open for typing on the map (an input over the board, outside the panels): type there, then Enter.
  const typeWords = async (words) => {
    let input = null;
    for (let i = 0; i < 20 && !input; i++) { input = document.querySelector(".animater-cutscene-word-edit"); if (!input) await hand.pause(50); }
    need(input);
    await hand.moveTo(center(input)); await hand.press();
    input.value = "";
    for (const ch of words) { input.value += ch; input.dispatchEvent(new Event("input", { bubbles: true })); await hand.pause(110); }
    await hand.pause(300);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await hand.pause(400);
  };

  const pointAt = async (selector) => {
    const el = need(q(selector));
    await hand.moveTo(center(el)); await hand.pause(900);
  };
  const waitPlayed = async (ms) => {
    const until = Date.now() + ms;
    await hand.pause(200);
    while (host.playing?.() && Date.now() < until) await hand.pause(120);
  };
  return { grid, tokenCentre, frame, boardDrag, scrubTo, dropCard, dropOnTimeline, typeWords, pointAt, waitPlayed };
}

// The tour itself: the editor's host lends the practice's snapshot, restore and put-back.
export function runCutsceneTour(host, tour, cast) {
  return runTour({
    root: host.root, steps: cutTourSteps(tour, cast), signal: host.signal,
    snapshot: host.snapshot, restore: host.restore, cleanup: () => {},
    surface: (hand) => cutSurface(host, hand),
  });
}
