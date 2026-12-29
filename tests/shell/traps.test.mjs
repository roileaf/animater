import test from "node:test";
import assert from "node:assert/strict";
import { createTrapShell } from "../../scripts/shell/traps.mjs";

const inBox = (p, area) => { const xs = area.filter((_, i) => i % 2 === 0), ys = area.filter((_, i) => i % 2); return p.x >= Math.min(...xs) && p.x < Math.max(...xs) && p.y >= Math.min(...ys) && p.y < Math.max(...ys); };
const box = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
const stand = ({ gm = true, gmHere = true, acting = gm, on = { traps: true, screen: true }, trap = { kind: "spikes" }, state, regions, now, more = {} } = {}) => {
  const hooks = new Map(), writes = [], timers = [], drawn = [], synced = [], played = [], warned = [], sent = [], paused = [], moved = [];
  const Hooks = { on: (n, f) => hooks.set(n, [...(hooks.get(n) ?? []), f]) };
  const fire = (n, ...a) => (hooks.get(n) ?? []).map((f) => f(...a));
  const scene = { id: "s", grid: { size: 100 }, levels: { get: () => ({ elevation: { base: 0 } }) }, regions: [], async moveTokens(m) { moved.push(m); }, async updateEmbeddedDocuments(type, updates, options) {
    options.parent = this; writes.push({ type, updates, options });
    for (const u of updates) { const doc = this.regions.find((r) => r.id === u._id); for (const [k, v] of Object.entries(u)) if (k !== "_id") doc.flags.animater[k.split(".").at(-1)] = v; fire("updateRegion", doc, u, options); }
  } };
  const region = (id, flags, area = box(200, 0, 200, 200)) => ({ id, uuid: `s.${id}`, parent: scene, levels: new Set(), flags: { animater: flags }, area, testPoint: (p) => inBox(p, area) });
  scene.regions = regions ? regions(region) : [region("r", { ...(trap ? { trap } : {}), ...(state ? { trapState: state } : {}) })];
  const engine = { sync: (l) => synced.push(l), tick() {}, clear() { synced.push("clear"); }, playOnce() {}, holds: () => false, busy: false };
  const shell = createTrapShell({ id: "animater", Hooks, engine, isGM: () => gm, actingGM: () => acting, tableOn: () => on.traps, screenOn: () => on.traps && on.screen, scene: () => scene, regionsHere: () => scene.regions,
    areasOf: (d) => [Object.assign([...d.area], { holes: [] })], pointInPolygon: inBox, marks: { draw: (l) => drawn.push(l), clear() { drawn.push([]); } }, later: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, cancel: (n) => { if (timers[n - 1]) timers[n - 1].off = true; },
    ...(now ? { now } : {}), playRecipe: (...a) => played.push(a), pause: () => paused.push(1), gmHere: () => gmHere, notify: (m) => warned.push(m), emit: (m) => sent.push(m), ...more });
  shell.install(); fire("canvasReady");
  const way = (x, y, more) => ({ x, y, width: 1, height: 1, elevation: 0, action: "walk", ...more });
  const token = (more) => ({ id: "t", parent: scene, width: 1, height: 1, hidden: false, level: "l", hasPlayerOwner: true, ...more });
  const walk = (doc, from, ...ways) => fire("moveToken", doc, { id: "m1", origin: way(...from), passed: { waypoints: ways.map((w) => way(...w)) } });
  return { shell, scene, writes, timers, drawn, synced, played, warned, sent, paused, moved, fire, walk, token, own: () => scene.regions[0].flags.animater, on };
};

test("one move heard three times with a growing path sets it off once", () => {
  const s = stand(), t = s.token();
  s.walk(t, [0, 0], [100, 0]); assert.equal(s.writes.length, 0);
  s.walk(t, [0, 0], [100, 0], [200, 0]); s.walk(t, [0, 0], [100, 0], [200, 0], [300, 0]);
  assert.equal(s.writes.length, 1); assert.deepEqual(s.own().trapState, { is: "sprung", n: 1, token: "t" });
  assert.deepEqual(s.writes[0].updates, [{ _id: "r", "flags.animater.trapState": { is: "sprung", n: 1, token: "t" } }]); assert.equal(s.writes[0].options.animater.trap, true);
});
test("a trap that has reset is not set off again by the same step", () => {
  const s = stand({ trap: { kind: "spikes", after: "reset" } }), t = s.token();
  s.walk(t, [0, 0], [200, 0]); s.shell.act(s.scene.regions[0], "reset"); s.walk(t, [0, 0], [200, 0]); assert.equal(s.own().trapState.is, "armed");
});
test("a GM who is not the acting one writes nothing", () => { const s = stand({ acting: false }); s.walk(s.token(), [0, 0], [200, 0]); assert.equal(s.writes.length, 0); });
test("a flier, a hidden creature and one passing beside it set nothing off", () => {
  const s = stand(); s.walk(s.token({ hidden: true }), [0, 0], [200, 0]); s.walk(s.token(), [0, 300], [200, 300]);
  s.walk(s.token({ id: "f" }), [0, 0], [200, 0, { action: "fly" }]); s.walk(s.token({ id: "h" }), [0, 0], [200, 0, { elevation: 10 }]); assert.equal(s.writes.length, 0);
});
test("a big creature sets it off with any of its squares", () => { const s = stand(); s.walk(s.token({ width: 2, height: 2 }), [-100, 0, { width: 2, height: 2 }], [100, 0, { width: 2, height: 2 }]); assert.equal(s.writes.length, 1); });
test("a trap on another storey is not set off", () => { const s = stand(); s.scene.regions[0].levels = new Set(["cellar"]); s.walk(s.token(), [0, 0], [200, 0]); assert.equal(s.writes.length, 0); });
test("a player's screen draws no marker and no ring, and cannot act", () => {
  const s = stand({ gm: false }); s.shell.showing(s.scene.regions[0]); s.shell.refresh(); assert.ok(s.drawn.every((l) => l.length === 0)); assert.equal(s.shell.act(s.scene.regions[0], "setOff"), false); assert.equal(s.writes.length, 0);
});
test("the GM's marker is gold armed and grey otherwise, and the ring shows only with its panel open", () => {
  const s = stand({ trap: { kind: "darts" } }); assert.equal(s.drawn.at(-1)[0].armed, true); assert.equal(s.drawn.at(-1)[0].ring, null);
  s.shell.showing(s.scene.regions[0]); assert.deepEqual(s.drawn.at(-1)[0].ring, { x: 300, y: -60, r: 0.2 }); s.shell.act(s.scene.regions[0], "disarm"); assert.equal(s.drawn.at(-1)[0].armed, false);
  const spikes = stand(); spikes.shell.showing(spikes.scene.regions[0]); assert.equal(spikes.drawn.at(-1)[0].ring, null);
});
test("a sprung trap that should reset does so by itself, and after a reload", () => {
  const s = stand({ trap: { kind: "spikes", after: "reset", rest: 4 }, state: { is: "sprung", n: 2, token: "t" } });
  assert.equal(s.timers.length, 1); assert.equal(s.timers[0].ms, 6000); s.timers[0].fn(); assert.deepEqual(s.own().trapState, { is: "armed", n: 2, token: null });
  const gas = stand({ trap: { kind: "gas", after: "reset", rest: 1, wait: 2 } }); gas.shell.act(gas.scene.regions[0], "setOff"); assert.equal(gas.timers.at(-1).ms, 9000);
  for (const after of ["stays", "once"]) assert.equal(stand({ trap: { kind: "spikes", after }, state: { is: after === "once" ? "spent" : "sprung", n: 1 } }).timers.length, 0);
  assert.equal(stand({ acting: false, trap: { kind: "spikes", after: "reset" }, state: { is: "sprung", n: 1 } }).timers.length, 0);
});
test("an old timer never resets a trap that has gone off again", () => {
  const s = stand({ trap: { kind: "spikes", after: "reset" } }), r = s.scene.regions[0]; s.shell.act(r, "setOff"); const first = s.timers.at(-1); s.shell.act(r, "reset"); s.shell.act(r, "setOff"); first.fn(); assert.equal(s.own().trapState.is, "sprung");
});
test("turned off on this screen it draws nothing, and the GM's still writes the state", () => {
  const s = stand({ on: { traps: true, screen: false } }); assert.deepEqual(s.synced.at(-1), []); s.walk(s.token(), [0, 0], [200, 0]); assert.equal(s.writes.length, 1); assert.deepEqual(s.synced.at(-1), []);
  const off = stand({ on: { traps: false, screen: true } }); off.walk(off.token(), [0, 0], [200, 0]); assert.equal(off.writes.length, 0);
});
test("the engine is told of whole traps only", () => {
  const s = stand({ regions: (r) => [r("a", { trap: { kind: "spikes" } }), r("b", { floor: "lava" }), r("c", { trap: { kind: "teapot" } })] }), list = s.synced.at(-1);
  assert.deepEqual(list.map((t) => t.id), ["a"]); assert.deepEqual(list[0].box, { x: 200, y: 0, w: 200, h: 200 }); assert.equal(list[0].inside(250, 50), true); assert.equal(list[0].inside(50, 50), false);
});
test("a trap's recipe plays once, from the screen that set it off", () => {
  const s = stand({ trap: { kind: "spikes", recipe: "boom" } }); s.walk(s.token(), [0, 0], [200, 0]); s.timers.at(-1).fn(); assert.equal(s.played.length, 1); assert.equal(s.played[0][0], "boom"); assert.equal(s.played[0][1].tokenId, "t");
});
test("the api refuses a player, and a region without a trap", () => {
  assert.equal(stand({ gm: false }).shell.api("r", "setOff"), false); assert.equal(stand({ trap: null }).shell.api("r", "setOff"), false); assert.equal(stand().shell.api("nope", "setOff"), false);
  const s = stand(); assert.equal(s.shell.api("r", "setOff"), true); assert.equal(s.shell.api("r", "setOff"), false); assert.equal(s.shell.api("r", "dance"), false);
});

test("a creature kept in the fire goes on burning, and stops when it is let go", async () => {
  const { createTrapTouch } = await import("../../scripts/shell/traps.mjs"), drawn = [], poses = [];
  const touch = createTrapTouch({ draw: (r) => drawn.push(r), body: () => ({ add: (n, t, k) => poses.push(["add", n, k]), remove: (n) => poses.push(["remove", n]) }), drawnToken: (id) => ({ id }), later: () => {} });
  touch.react("burn", { id: "a", x: 0, y: 0 }, true); touch.tick(3); assert.deepEqual(drawn, ["burn", "burn"]); touch.react("burn", { id: "a" }, false); touch.tick(3); assert.equal(drawn.length, 2); assert.equal(touch.busy, false);
  touch.react("choke", { id: "a" }, true); touch.react("choke", { id: "a" }, false); assert.deepEqual(poses, [["add", "trap:choke:a", "sway"], ["remove", "trap:choke:a"]]);
});
test("a trap's own picture: a video is copied and loops silently, a missing one warns the GM", async () => {
  const { trapArt } = await import("../../scripts/shell/traps.mjs"), said = [], still = { baseTexture: { resource: { source: {} } } };
  assert.equal(await trapArt("a.webp", { load: async () => still }), still);
  const film = () => ({ baseTexture: { resource: { source: { play: async () => {} } } } }), copy = film(), got = await trapArt("a.webm", { load: async () => film(), cloneVideo: async () => copy });
  assert.equal(got, copy); assert.equal(copy.baseTexture.resource.source.loop, true); assert.equal(copy.baseTexture.resource.source.muted, true);
  assert.equal(await trapArt("gone.webp", { load: async () => { throw new Error("404"); }, notify: (m) => said.push(m) }), null); assert.equal(said.length, 1);
});
test("a trap's recipe is told where to play, and is not played on another scene's map", () => {
  const s = stand({ trap: { kind: "spikes", when: "say", recipe: "r1" } }); s.shell.act(s.scene.regions[0], "setOff"); s.timers.filter((t) => !t.off).forEach((t) => t.fn());
  assert.equal(s.played.length, 1); assert.deepEqual(s.played[0][1].at, { x: 300, y: 100 }); assert.ok(s.played[0][1].from.y < 0); assert.equal(s.played[0][1].here, true);
  const away = stand({ trap: { kind: "spikes", when: "say", recipe: "r1" } }), doc = { ...away.scene.regions[0], parent: { ...away.scene, id: "other", async updateEmbeddedDocuments() {} } }; away.shell.act(doc, "setOff"); away.timers.forEach((t) => t.fn()); assert.equal(away.played[0][1].here, false);
});

// ---- "Keeps going when nobody's in it" turned off: it stops, armed again, once the last creature has left.
const left = (over = {}) => { let now = 0; const s = stand({ trap: { kind: "jet", empty: false }, now: () => now, ...over }); s.scene.tokens = []; const put = (more) => { const t = s.token({ x: 0, y: 0, elevation: 0, ...more }); t._source = { x: t.x, y: t.y, elevation: t.elevation }; s.scene.tokens.push(t); return t; };
  // (As in Foundry: while a token glides, its document says where it is seen, and only its source where it has gone.)
  const go = (t, x, y = 0, more = {}) => { const from = [t._source.x, t._source.y]; Object.assign(t._source, { x, y, ...more }); s.fire("moveToken", t, { id: `m${(s.moves = (s.moves ?? 0) + 1)}`, origin: { x: from[0], y: from[1], width: 1, height: 1, elevation: 0, action: "walk" }, passed: { waypoints: [{ x, y, width: 1, height: 1, elevation: 0, action: "walk" }] } }); Object.assign(t, t._source); };
  return Object.assign(s, { put, go, waiting: () => s.timers.filter((t) => !t.off && !t.ran), pass: (seconds) => { now += seconds * 1000; for (const t of s.timers.filter((q) => !q.off && !q.ran)) { t.ran = true; t.fn(); } } }); };
test("a trap told to stop when empty does so when the last creature leaves, and can go off again", () => {
  const s = left(), a = s.put(), b = s.put({ id: "u" }); s.go(a, 200); s.go(b, 300); assert.equal(s.own().trapState.is, "sprung"); assert.equal(s.waiting().length, 0);
  s.go(a, 0); assert.equal(s.waiting().length, 0, "someone is still in it"); s.go(b, 0); assert.equal(s.waiting().length, 1); s.pass(5); assert.equal(s.own().trapState.is, "armed");
  s.go(a, 200); assert.deepEqual(s.own().trapState, { is: "sprung", n: 2, token: "t" });
});
test("coming back in time keeps it going; one that runs through is seen to be caught first", () => {
  const s = left(), a = s.put(); s.go(a, 200); s.go(a, 0); assert.equal(s.waiting().length, 1); s.go(a, 300); assert.equal(s.waiting().length, 0); assert.equal(s.own().trapState.is, "sprung");
  const run = left(), c = run.put(); run.go(c, 600); assert.equal(run.own().trapState.is, "sprung"); assert.ok(run.waiting()[0].ms >= 3000); run.pass(5); assert.equal(run.own().trapState.is, "armed");
});
test("a creature taken off the map, hidden or lifted into the air is no longer in it; a hazard's own token never was", () => {
  for (const change of [{ hidden: true }, { elevation: 20 }]) { const s = left(), a = s.put(); s.go(a, 200); Object.assign(a, change); if ("elevation" in change) a._source.elevation = change.elevation; s.fire("updateToken", a, change); assert.equal(s.waiting().length, 1, JSON.stringify(change)); }
  const s = left(), a = s.put(); s.put({ id: "h", x: 200, actor: { type: "hazard" } }); s.go(a, 200); s.scene.tokens = s.scene.tokens.filter((t) => t !== a); s.fire("deleteToken", a); assert.equal(s.waiting().length, 1);
});
test("one the GM set off with nobody in it goes on until somebody has been in and left", () => {
  const s = left({ trap: { kind: "jet", when: "say", empty: false } }), a = s.put(); s.shell.act(s.scene.regions[0], "setOff"); s.go(a, 0, 100); assert.equal(s.waiting().length, 0);
  s.go(a, 200); s.go(a, 0); assert.equal(s.waiting().length, 1);
});
test("otherwise it goes on empty, and only the acting GM's screen stops one", () => {
  for (const over of [{ trap: { kind: "jet" } }, { trap: { kind: "jet", after: "once", empty: false } }, { trap: { kind: "jet", when: "always", empty: false } }, { acting: false, state: { is: "sprung", n: 1, token: "t" } }]) { const s = left(over), a = s.put(); s.go(a, 200); s.go(a, 0); assert.equal(s.waiting().length, 0, JSON.stringify(over)); }
});
test("one left empty before a reload stops after it", () => { const s = left({ state: { is: "sprung", n: 3, token: "t" } }); s.fire("canvasReady"); assert.equal(s.waiting().length, 1); s.pass(5); assert.equal(s.own().trapState.is, "armed"); });
test("the ring is drawn as big as the circle is", () => { const s = stand({ trap: { kind: "flood", mouth: 3 } }); s.shell.showing(s.scene.regions[0]); assert.equal(s.drawn.at(-1)[0].ring.r, 1.5); });
test("a trap told to pauses the game once as it goes off, however it is set off, and never otherwise", () => {
  const s = stand({ trap: { kind: "spikes", pause: true } }), r = s.scene.regions[0];
  s.walk(s.token(), [0, 0], [200, 0], [300, 0]); assert.equal(s.paused.length, 1);
  s.shell.act(r, "setOff"); s.shell.act(r, "reset"); s.shell.act(r, "disarm"); s.shell.act(r, "arm"); assert.equal(s.paused.length, 1);
  s.shell.act(r, "setOff"); assert.equal(s.paused.length, 2);
  const plain = stand(); plain.walk(plain.token(), [0, 0], [200, 0]); assert.equal(plain.writes.length, 1); assert.equal(plain.paused.length, 0);
  for (const over of [{ gm: false }, { acting: false }]) { const o = stand({ ...over, trap: { kind: "spikes", pause: true } }); o.walk(o.token(), [0, 0], [200, 0]); assert.equal(o.paused.length, 0); }
});

// ---- A trap that pauses the game stops whoever sets it off: their own screen cuts the walk short before it is saved.
const heads = (s, doc, ways, { pending = [], ...more } = {}) => { const way = ([x, y, w]) => ({ x, y, width: 1, height: 1, elevation: 0, action: "walk", ...w });
  const allowed = !s.fire("preMoveToken", doc, { method: "dragging", autoRotate: true, origin: way([0, 0]), passed: { waypoints: ways.map(way) }, pending: { waypoints: pending.map(way) }, ...more }, {}).includes(false);
  if (!allowed) s.timers.at(-1).fn(); return { allowed, to: s.moved.at(-1)?.[doc.id]?.waypoints.map((w) => [w.x, w.y]) }; };
const ACROSS = [[100, 0, { intermediate: true }], [200, 0, { intermediate: true }], [300, 0, { intermediate: true }], [500, 0]];
test("a walk across a pausing trap ends on the square that sets it off, on a player's screen too", () => {
  for (const over of [{}, { gm: false }]) { const s = stand({ ...over, trap: { kind: "spikes", pause: true } }), t = s.token(), got = heads(s, t, ACROSS); assert.equal(got.allowed, false); assert.deepEqual(got.to, [[200, 0]]); assert.equal(s.moved[0].t.method, "dragging"); assert.equal(s.moved[0].t.autoRotate, true); assert.equal(s.moved[0].t.waypoints[0].checkpoint, true); }
  const s = stand({ trap: { kind: "spikes", pause: true } }); assert.deepEqual(heads(s, s.token(), [[0, 100], [200, 100], [500, 100]]).to, [[0, 100], [200, 100]], "the corners the walker chose are kept");
});
test("with no squares between, it ends just inside; the rest of a planned walk is dropped", () => {
  const s = stand({ trap: { kind: "spikes", pause: true } }), [[x, y]] = heads(s, s.token(), [[600, 0]]).to; assert.ok(x > 100 && x < 250, String(x)); assert.equal(y, 0);
  const more = stand({ trap: { kind: "spikes", pause: true } }); assert.deepEqual(heads(more, more.token(), [[200, 0]], { pending: [[500, 0]] }).to, [[200, 0]]);
});
test("a walk that ends on the trap, or that sets off nothing that pauses, is left alone", () => {
  const free = (over, more, ways = ACROSS, rest) => { const s = stand({ trap: { kind: "spikes", pause: true }, ...over }); assert.equal(heads(s, s.token(more), ways, rest).allowed, true, JSON.stringify([over, more])); assert.equal(s.moved.length, 0); };
  free({}, {}, [[100, 0], [200, 0]]); free({ trap: { kind: "spikes" } }); free({ trap: { kind: "spikes", pause: true, when: "say" } }); free({ trap: { kind: "spikes", pause: true, by: "pc" } }, { hasPlayerOwner: false }); free({ state: { is: "off", n: 0 } }); free({ state: { is: "sprung", n: 1 } });
  free({}, { hidden: true }); free({}, {}, [[500, 0, { action: "fly" }]]); free({ gmHere: false }); free({ on: { traps: false, screen: true } }); free({}, {}, ACROSS, { method: "undo" }); free({}, {}, [[0, 500]]);
});
test("a cage stops whoever sets it off without being told to; a wall that only divides does not", () => {
  const s = stand({ trap: { kind: "cage" } }), got = heads(s, s.token(), ACROSS); assert.equal(got.allowed, false); assert.deepEqual(got.to, [[200, 0]]);
  const wall = stand({ trap: { kind: "divider" } }); assert.equal(heads(wall, wall.token(), ACROSS).allowed, true); wall.walk(wall.token(), [0, 0], [200, 0]); assert.equal(wall.own().trapState.is, "sprung");
});
test("a big creature sets off a cage, and stops, only once its middle is well inside", () => {
  const s = stand({ trap: { kind: "cage" } }), big = s.token({ width: 2, height: 2 }), size = { width: 2, height: 2 }; s.walk(big, [-100, 0, size], [100, 0, size]); assert.equal(s.writes.length, 0, "half in: a bar would fall across it");
  s.walk({ ...big, id: "b" }, [-100, 0, size], [200, 0, size]); assert.equal(s.writes.length, 1);
  const c = stand({ trap: { kind: "cage" } }); assert.deepEqual(heads(c, c.token(size), [[100, 0, { ...size, intermediate: true }], [200, 0, { ...size, intermediate: true }], [500, 0, size]]).to, [[200, 0]]);
  const three = stand({ trap: { kind: "cage" } }); three.walk(three.token({ width: 3, height: 3 }), [-300, 0, { width: 3, height: 3 }], [100, 0, { width: 3, height: 3 }]); assert.equal(three.writes.length, 1);
});
test("each region is told of to what keeps the real walls, and whether it has only now gone off", () => {
  const said = [], walls = { match: (d, o) => said.push([d.id, o.off]), matchAll: () => said.push("all"), drop: (d) => said.push(["drop", d.id]) }, s = stand({ trap: { kind: "cage" }, more: { walls } }), r = s.scene.regions[0]; assert.deepEqual(said, ["all"]);
  s.shell.act(r, "setOff"); assert.deepEqual(said.at(-1), ["r", true]); s.fire("updateRegion", r, { shapes: [] }, {}); assert.deepEqual(said.at(-1), ["r", false]); s.fire("createRegion", r, {}, "u"); assert.deepEqual(said.at(-1), ["r", false]); s.fire("deleteRegion", r, {}, "u"); assert.deepEqual(said.at(-1), ["drop", "r"]); s.fire("updateSetting", { key: "animater.trapsHazards" }); assert.equal(said.at(-1), "all");
});
test("an end of a dividing wall is dragged on the grid, off it with Shift, and saved from the region's corner", () => {
  const heard = {}, was = globalThis.window, view = {}, saved = []; globalThis.window = { addEventListener: (n, f) => { heard[n] = f; } };
  try {
    const s = stand({ trap: { kind: "divider" }, more: { saveTrap: (_d, t) => saved.push(t), pointer: { view: () => view, at: (e) => ({ x: e.x, y: e.y }) } } }), e = (x, y, m) => ({ button: 0, target: view, x, y, preventDefault() {}, stopImmediatePropagation() { this.taken = true; }, ...m });
    const drag = (a, b, m) => { const d = e(...a); heard.pointerdown(d); heard.pointermove(e(...b, m)); heard.pointerup(e(...b)); return !!d.taken; };
    assert.equal(drag([300, 0], [400, 60]), false, "its panel is not open"); s.shell.showing(s.scene.regions[0]); assert.deepEqual(s.drawn.at(-1)[0].ends, [{ x: 300, y: 0 }, { x: 300, y: 200 }]); assert.equal(s.drawn.at(-1)[0].ring, null);
    assert.equal(drag([300, 100], [400, 60]), false, "the middle of it is no end"); assert.equal(drag([305, 195], [412, 166]), true); assert.deepEqual(saved[0].ends, [{ x: 100, y: 0 }, { x: 200, y: 150 }]);
    drag([300, 0], [233, 7], { shiftKey: true }); assert.deepEqual(saved[1].ends, [{ x: 33, y: 7 }, { x: 100, y: 200 }]); drag([300, 0], [300, 200]); assert.equal(saved.length, 2, "a wall without a length is not saved");
    heard.pointerdown(e(300, 0)); heard.pointerup(e(300, 0)); assert.equal(saved.length, 2, "a click moves nothing");
  } finally { globalThis.window = was; }
});
// ---- Until its walls have landed, a cage holds by refusing the step out.
const step = (s, doc, from, to, more = {}) => { const way = ([x, y, w]) => ({ x, y, width: 1, height: 1, elevation: 0, action: "walk", ...w }); return !s.fire("preMoveToken", doc, { method: "keyboard", origin: way(from), passed: { waypoints: [way(to)] }, pending: { waypoints: [] }, ...more }, {}).includes(false); };
test("a creature that keeps stepping cannot leave a cage before its walls land", () => {
  for (const gm of [true, false]) {
    let up = false; const s = stand({ gm, acting: true, trap: { kind: "cage" }, more: { walls: { match() {}, matchAll() {}, drop() {}, up: () => up } } }), t = s.token(), r = s.scene.regions[0];
    assert.equal(step(s, t, [100, 0], [200, 0]), true, "in"); assert.equal(step(s, t, [200, 0], [100, 0]), false, "out again before the GM's screen has said it went off");
    r.flags.animater.trapState = { is: "sprung", n: 1, token: "t" }; s.fire("updateRegion", r, { flags: { animater: { trapState: { n: 1 } } } }, {});
    assert.equal(step(s, t, [200, 0], [300, 0]), true, "about inside it"); assert.equal(step(s, t, [300, 0], [400, 0]), false, "out the far side"); assert.equal(s.moved.length, 0);
    assert.equal(step(s, s.token({ id: "o" }), [0, 0], [100, 0]), true, "one outside it walks on"); assert.equal(step(s, t, [300, 0], [400, 0, { action: "displace" }]), true, "one that is lifted out"); assert.equal(step(s, t, [300, 0], [400, 0], { constrainOptions: { ignoreWalls: true } }), true, "a GM who moves through walls"); assert.equal(step(s, t, [300, 0], [400, 0], { method: "undo" }), true);
    up = true; assert.equal(step(s, t, [300, 0], [400, 0]), true, "from now on the walls hold it"); up = false;
    r.flags.animater.trapState = { is: "armed", n: 1, token: null }; s.fire("updateRegion", r, { flags: { animater: { trapState: { is: "armed" } } } }, {}); assert.equal(step(s, t, [300, 0], [400, 0]), true, "let out");
  }
});
test("a step into a cage that nobody answers holds for three seconds at the most", () => {
  let at = 0; const s = stand({ acting: false, trap: { kind: "cage" }, now: () => at, more: { walls: { match() {}, matchAll() {}, drop() {}, up: () => false } } }), t = s.token();
  assert.equal(step(s, t, [100, 0], [200, 0]), true); at = 2900; assert.equal(step(s, t, [200, 0], [100, 0]), false); at = 3100; assert.equal(step(s, t, [200, 0], [100, 0]), true);
});
test("a cage put back does not shut again on whoever is still in it, only on one who comes in", () => {
  const s = stand({ trap: { kind: "cage" } }), t = s.token(); s.walk(t, [100, 0], [200, 0]); s.shell.act(s.scene.regions[0], "reset"); assert.equal(s.own().trapState.is, "armed");
  s.fire("moveToken", t, { id: "m2", origin: { x: 200, y: 0, width: 1, height: 1, elevation: 0 }, passed: { waypoints: [{ x: 300, y: 0, width: 1, height: 1, elevation: 0, action: "walk" }] } }); assert.equal(s.own().trapState.is, "armed"); assert.equal(step(s, t, [300, 0], [400, 0]), true);
  s.fire("moveToken", t, { id: "m3", origin: { x: 400, y: 0, width: 1, height: 1, elevation: 0 }, passed: { waypoints: [{ x: 300, y: 0, width: 1, height: 1, elevation: 0, action: "walk" }] } }); assert.equal(s.own().trapState.is, "sprung");
});

// ---- Picking a wall on the map
const picker = (over = {}) => {
  const listeners = {}, saved = [], had = globalThis.window; globalThis.window = { addEventListener: (n, f) => (listeners[n] ??= []).push(f) }; const view = {}, told = [];
  const walls = [{ id: "a", c: [500, 0, 500, 400], door: 0, levels: [], flags: {} }];
  const s = stand({ more: { pointer: { view: () => view, at: (e) => e.at }, saveTrap: (doc, trap) => saved.push(trap), wallsHere: () => walls, picked: () => told.push(1), ...over } }); globalThis.window = had;
  const send = (n, at, more = {}) => { let stopped = false; const e = { target: view, button: 0, at, preventDefault() {}, stopImmediatePropagation() { stopped = true; }, ...more }; for (const f of listeners[n] ?? []) f(e); return stopped; };
  return { ...s, saved, send, told, region: s.scene.regions[0] };
};
test("a click on a wall picks it where it was clicked, and the picking is over", () => {
  const s = picker(); s.shell.showing(s.region); s.shell.pickWall(s.region); assert.equal(s.shell.picking, true); s.send("pointermove", { x: 490, y: 120 }); assert.equal(s.drawn.at(-1)[0].pick.hover.wall.id, "a"); assert.deepEqual(s.drawn.at(-1)[0].pick.hover.gap, [500, 0, 500, 400]);
  assert.equal(s.send("pointerdown", { x: 490, y: 120 }), true); assert.deepEqual(s.saved, [{ kind: "spikes", changes: [{ wall: "a", does: "break", at: { x: 500, y: 120 }, hole: "whole" }] }]); assert.equal(s.shell.picking, false);
});
test("a click beside every wall keeps picking; Escape or the right button ends it, and nothing is saved", () => {
  const s = picker(); s.shell.showing(s.region); s.shell.pickWall(s.region); s.send("pointerdown", { x: 50, y: 50 }); assert.equal(s.shell.picking, true); assert.equal(s.send("keydown", null, { key: "Escape" }), true); assert.equal(s.shell.picking, false);
  s.shell.pickWall(s.region); s.send("pointerdown", { x: 490, y: 9 }, { button: 2 }); assert.equal(s.shell.picking, false); assert.deepEqual(s.saved, []); assert.equal(s.send("keydown", null, { key: "Escape" }), false);
});
test("a click in the panel is left to it; the panel closed ends the picking", () => { const s = picker(); s.shell.showing(s.region); s.shell.pickWall(s.region); assert.equal(s.send("pointerdown", { x: 490, y: 9 }, { target: {} }), false); assert.equal(s.shell.picking, true); s.shell.showing(null); assert.equal(s.shell.picking, false); });
test("a wall picked before is only moved to the new place, with what it did kept", () => {
  const s = picker(); s.region.flags.animater.trap = { kind: "spikes", changes: [{ wall: "a", does: "slide", at: { x: 500, y: 1 } }] }; s.shell.showing(s.region); s.shell.pickWall(s.region); s.send("pointerdown", { x: 500, y: 300 }); assert.deepEqual(s.saved[0].changes, [{ wall: "a", does: "slide", at: { x: 500, y: 300 } }]);
});
test("the picked walls are marked only while that trap's panel is open", () => {
  const s = picker(); s.region.flags.animater.trap = { kind: "spikes", changes: [{ wall: "a", does: "break", at: { x: 500, y: 100 } }, { wall: "gone", does: "slide" }] }; s.shell.refresh(); assert.equal(s.drawn.at(-1)[0].changes, null);
  s.shell.showing(s.region); const [m] = s.drawn.at(-1)[0].changes; assert.equal(s.drawn.at(-1)[0].changes.length, 1); assert.deepEqual([m.n, m.c, m.at, m.gap], [1, [500, 0, 500, 400], { x: 500, y: 100 }, [500, 50, 500, 150]]);
});
test("the walls it changes are told of every change of the region", () => {
  const said = [], s = stand({ more: { switches: { match: (d, o) => said.push(["match", o.off]), matchAll: () => said.push(["all"]), drop: () => said.push(["drop"]) } } }); assert.deepEqual(said, [["all"]]);
  s.shell.act(s.scene.regions[0], "setOff"); assert.deepEqual(said.at(-1), ["match", true]); s.fire("updateRegion", s.scene.regions[0], { name: "x" }); assert.deepEqual(said.at(-1), ["match", false]); s.fire("deleteRegion", s.scene.regions[0]); assert.deepEqual(said.at(-1), ["drop"]);
});
test("a door's number stands beside it, on the trap's side, where Foundry's own door button does not cover it", () => {
  const door = { id: "d", c: [500, 0, 500, 100], door: 1, levels: [], flags: {} }, s = picker({ wallsHere: () => [door] }); s.region.flags.animater.trap = { kind: "spikes", changes: [{ wall: "d", does: "open" }] }; s.shell.showing(s.region);
  assert.deepEqual(s.drawn.at(-1)[0].changes[0].at, { x: 445, y: 50 });
});
test("a wall already broken is numbered at its hole, and no new one is marked", () => {
  const broken = { seed: 1, cutAngle: 0, from: { x: 0, y: 0 }, kind: "wall", material: "stone", mark: "dust", gap: [500, 100, 500, 200] }, wall = { id: "a", c: [500, 0, 500, 100], door: 0, levels: [], flags: { animater: { breakWall: { broken } } } };
  const s = picker({ wallsHere: () => [wall] }); s.region.flags.animater.trap = { kind: "spikes", changes: [{ wall: "a", does: "break", at: { x: 500, y: 150 } }] }; s.shell.showing(s.region);
  const [m] = s.drawn.at(-1)[0].changes; assert.deepEqual([m.at, m.gap], [{ x: 500, y: 150 }, null]);
});

// ---- Traps that set off others
const chain = (traps, over = {}) => {
  const s = stand({ regions: (r) => Object.entries(traps).map(([id, trap], i) => r(id, typeof trap.kind === "string" ? { trap } : trap, box(i * 300, 0, 200, 200))), ...over }), settle = () => new Promise((r) => setImmediate(r));
  const is = () => Object.fromEntries(s.scene.regions.map((r) => [r.id, r.flags.animater.trapState?.is ?? "armed"]));
  // Runs the timers in order until `ms`, as a clock would.
  let at = 0, seen = 0; const due = [], take = () => { while (seen < s.timers.length) { const t = s.timers[seen++]; due.push({ t, at: at + t.ms }); } };
  const until = async (ms) => { for (;;) { await settle(); take(); due.sort((a, b) => a.at - b.at); const i = due.findIndex((d) => d.at <= ms && !d.t.off); if (i < 0) break; const [d] = due.splice(i, 1); at = d.at; d.t.fn(); } at = ms; };
  return { ...s, is, until, off: (id) => s.shell.act(s.scene.regions.find((r) => r.id === id), "setOff") };
};
test("a plate stepped on sets off the traps picked for it, and no others", async () => {
  const s = chain({ plate: { kind: "plate", sets: ["blade", "gone"] }, blade: { kind: "blade", when: "say" }, pit: { kind: "pit" } }); s.walk(s.token(), [-100, 0], [0, 0]); assert.deepEqual(s.is(), { plate: "sprung", blade: "armed", pit: "armed" });
  await s.until(3000); assert.deepEqual(s.is(), { plate: "sprung", blade: "sprung", pit: "armed" }); assert.equal(s.scene.regions[1].flags.animater.trapState.token, null, "nobody stepped on the blade");
});
test("each waits first, so a row of them goes off one after another", async () => {
  const s = chain({ a: { kind: "plate", sets: ["b"], wait: 1 }, b: { kind: "spikes", sets: ["c"], wait: 2 }, c: { kind: "spikes" } }); s.off("a"); await s.until(900); assert.equal(s.is().b, "armed"); await s.until(1500); assert.deepEqual([s.is().b, s.is().c], ["sprung", "armed"]); await s.until(3000); assert.equal(s.is().c, "armed"); await s.until(4000); assert.equal(s.is().c, "sprung");
});
test("traps that set off each other go off once each, even those that reset by themselves", async () => {
  const s = chain({ a: { kind: "spikes", sets: ["b"], after: "reset", rest: 1 }, b: { kind: "spikes", sets: ["a", "b"], wait: 3, after: "reset", rest: 1 } }); s.off("a"); await s.until(60000);
  assert.deepEqual(s.scene.regions.map((r) => r.flags.animater.trapState.n), [1, 1]);
});
test("one disarmed, spent or always on is not set off by another", async () => {
  const s = chain({ a: { kind: "plate", sets: ["b", "c", "d"] }, b: { trap: { kind: "spikes" }, trapState: { is: "off", n: 2 } }, c: { trap: { kind: "spikes", after: "once" }, trapState: { is: "spent", n: 1 } }, d: { kind: "gas", when: "always" } }); const was = s.writes.length; s.off("a"); await s.until(3000); assert.equal(s.writes.length, was + 1);
});
test("reset while it still waits, it sets nothing off; reset later, the others stay as they are", async () => {
  const s = chain({ a: { kind: "plate", sets: ["b"], wait: 2 }, b: { kind: "blade" } }); s.off("a"); await s.until(1000); s.shell.act(s.scene.regions[0], "reset"); await s.until(5000); assert.equal(s.is().b, "armed");
  s.off("a"); await s.until(9000); s.shell.act(s.scene.regions[0], "reset"); await s.until(12000); assert.deepEqual(s.is(), { a: "armed", b: "sprung" });
});
test("the others wait for the creature to be seen on the plate, two seconds at most", async () => {
  let there = false; const s = chain({ a: { kind: "plate", sets: ["b"] }, b: { kind: "blade" } }, { more: { arrived: () => there } }); s.walk(s.token(), [-100, 0], [0, 0]); await s.until(1500); assert.equal(s.is().b, "armed"); there = true; await s.until(2100); assert.equal(s.is().b, "sprung");
  const never = chain({ a: { kind: "plate", sets: ["b"] }, b: { kind: "blade" } }, { more: { arrived: () => false } }); never.walk(never.token(), [-100, 0], [0, 0]); await never.until(2700); assert.equal(never.is().b, "sprung");
});
const trapPicker = (sets) => { const s = picker(); s.scene.regions.push({ ...s.region, id: "b", uuid: "s.b", name: "Blades", area: box(600, 0, 200, 200), flags: { animater: { trap: { kind: "blade" } } } }, { ...s.region, id: "g", uuid: "s.g", area: box(900, 0, 100, 100), flags: { animater: { floor: "grass" } } }); if (sets) s.region.flags.animater.trap = { kind: "spikes", sets }; s.shell.showing(s.region); return s; };
test("a click on another trap picks it, and one on itself, on plain ground or beside them all does not", () => {
  const s = trapPicker(); s.shell.pickTrap(s.region); assert.equal(s.shell.pickingTrap, true); assert.equal(s.shell.picking, false); assert.equal(s.drawn.at(-1)[0].pickTraps.length, 1);
  for (const at of [{ x: 250, y: 50 }, { x: 950, y: 50 }, { x: 1500, y: 50 }]) { s.send("pointerdown", at); assert.equal(s.shell.pickingTrap, true); } assert.deepEqual(s.saved, []);
  s.send("pointermove", { x: 650, y: 50 }); assert.equal(s.drawn.at(-1)[0].sets.at(-1).lit, true); s.send("pointerdown", { x: 650, y: 50 }); assert.deepEqual(s.saved, [{ kind: "spikes", sets: ["b"] }]); assert.equal(s.shell.pickingTrap, false);
});
test("a trap picked already is not picked twice, and Escape ends the picking", () => { const s = trapPicker(["b"]); s.shell.pickTrap(s.region); s.send("pointerdown", { x: 650, y: 50 }); assert.deepEqual(s.saved, []); assert.equal(s.shell.pickingTrap, false); s.shell.pickTrap(s.region); s.send("keydown", null, { key: "Escape" }); assert.equal(s.shell.pickingTrap, false); });
test("the traps it sets off are marked with letters while its panel is open", () => {
  const s = trapPicker(["gone", "b"]), [m, ...rest] = s.drawn.at(-1)[0].sets; assert.equal(rest.length, 0); assert.deepEqual([m.n, m.at, m.lit], ["B", { x: 700, y: 100 }, false]); s.shell.light("b"); assert.equal(s.drawn.at(-1)[0].sets[0].lit, true); s.shell.showing(null); assert.equal(s.drawn.at(-1)[0].sets, null);
});
// ---- The way a boulder rolls, drawn on the map.
const path = (trap = {}) => {
  const heard = {}, was = globalThis.window, view = {}, saved = []; globalThis.window = { addEventListener: (n, f) => { heard[n] = f; } };
  const s = stand({ trap: { kind: "roll", ...trap }, more: { saveTrap: (_d, t) => saved.push(t), pointer: { view: () => view, at: (e) => ({ x: e.x, y: e.y }) } } }); globalThis.window = was; s.shell.showing(s.scene.regions[0]);
  const e = (x, y, m) => ({ button: 0, target: view, x, y, preventDefault() {}, stopImmediatePropagation() { this.taken = true; }, ...m }), drag = (a, b, m) => { const d = e(...a); heard.pointerdown(d); heard.pointermove(e(...b, m)); const during = s.drawn.at(-1)[0]; heard.pointerup(e(...b)); return { taken: !!d.taken, during }; };
  return { ...s, saved, drag, mark: () => s.drawn.at(-1)[0] };
};
test("the panel of a rolling boulder shows its way, and nothing of a ring or a wall", () => {
  const s = path({ way: [{ x: 0, y: 0 }, { x: 400, y: 0 }] }), m = s.mark(); assert.equal(m.ring, null); assert.equal(m.ends, null); assert.deepEqual(m.path.points, [{ x: 200, y: 0 }, { x: 600, y: 0 }]); assert.deepEqual(m.path.mids, [{ x: 400, y: 0 }]); assert.ok(m.path.line.length > 10);
  s.shell.showing(null); assert.equal(s.mark().path, null);
});
test("a point of its way is dragged on the grid, off it with Shift; between two points a bend is pulled out", () => {
  const s = path({ way: [{ x: 0, y: 0 }, { x: 400, y: 0 }] });
  assert.equal(s.drag([600, 0], [712, 96]).taken, true); assert.deepEqual(s.saved[0].way, [{ x: 0, y: 0 }, { x: 500, y: 100 }]); s.drag([600, 0], [633, 7], { shiftKey: true }); assert.deepEqual(s.saved[1].way[1], { x: 433, y: 7 });
  const { during } = s.drag([400, 0], [400, 200]); assert.equal(during.path.points.length, 3); assert.deepEqual(s.saved[2].way, [{ x: 0, y: 0 }, { x: 200, y: 200 }, { x: 400, y: 0 }]); assert.equal(s.drag([500, 0], [500, 50]).taken, false);
});
test("a point dropped on another is taken out, but two are always left; a full way takes no more", () => {
  const s = path({ way: [{ x: 0, y: 0 }, { x: 200, y: 200 }, { x: 400, y: 0 }] }); s.drag([400, 200], [605, 6]); assert.deepEqual(s.saved[0].way, [{ x: 0, y: 0 }, { x: 400, y: 0 }]);
  const two = path({ way: [{ x: 0, y: 0 }, { x: 400, y: 0 }] }); two.drag([600, 0], [200, 0]); assert.equal(two.saved.length, 0);
  const full = path({ way: Array.from({ length: 12 }, (_, i) => ({ x: i * 100, y: 0 })) }); assert.deepEqual(full.mark().path.mids, []); assert.equal(full.drag([250, 0], [250, 100]).taken, false);
});
test("a boulder nobody has drawn a way for can be dragged at once", () => { const s = path(), p = s.mark().path.points; assert.equal(p.length, 2); s.drag([p[1].x, p[1].y], [900, 300]); assert.deepEqual(s.saved[0].way[1], { x: 700, y: 300 }); });
test("a boulder that resets waits until it has stopped, however long its way", () => { const of = (x) => { const s = stand({ trap: { kind: "roll", after: "reset", rest: 1, way: [{ x: 0, y: 0 }, { x, y: 0 }] }, state: { is: "sprung", n: 1, token: null } }); return s.timers.at(-1).ms; }; assert.ok(of(4300) > of(430) + 7000); });
// ---- Whom it catches, for its rolls
test("whom a trap is seen to catch is told of by the acting GM's screen; on a scene not on view, whoever stands in it is", () => {
  const trap = { kind: "spikes", rolls: { system: "pf2e", asks: "save" } }, list = [], caught = (r, t, k) => list.push([r.id, t.kind, k.id]);
  const tokens = Object.assign([{ id: "in", x: 200, y: 0, width: 1, height: 1, actor: { type: "npc" } }, { id: "out", x: 900, y: 0, width: 1, height: 1, actor: { type: "npc" } }], { get(id) { return this.find((t) => t.id === id); } });
  const seen = stand({ trap, more: { caught } }); seen.scene.tokens = tokens; seen.shell.sawCaught("r", "in"); assert.deepEqual(list, [["r", "spikes", "in"]]); seen.shell.sawCaught("r", "gone"); assert.equal(list.length, 1);
  const other = stand({ trap, acting: false, more: { caught } }); other.scene.tokens = tokens; other.shell.sawCaught("r", "in"); assert.equal(list.length, 1);
  for (const t of tokens) t.parent = seen.scene; list.length = 0; seen.shell.act(seen.scene.regions[0], "setOff"); for (const t of seen.timers) if (!t.off) t.fn(); assert.deepEqual(list, [], "seen here, so it waits to be seen to catch");
  const off = stand({ trap, on: { traps: true, screen: false }, more: { caught } }); off.scene.tokens = tokens; for (const t of tokens) t.parent = off.scene; off.shell.act(off.scene.regions[0], "setOff"); for (const t of off.timers) if (!t.off) t.fn(); assert.deepEqual(list, [["r", "spikes", "in"]]);
});
