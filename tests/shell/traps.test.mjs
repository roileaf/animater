import test from "node:test";
import assert from "node:assert/strict";
import { createTrapShell } from "../../scripts/shell/traps.mjs";

const inBox = (p, area) => { const xs = area.filter((_, i) => i % 2 === 0), ys = area.filter((_, i) => i % 2); return p.x >= Math.min(...xs) && p.x < Math.max(...xs) && p.y >= Math.min(...ys) && p.y < Math.max(...ys); };
const box = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
const stand = ({ gm = true, acting = gm, on = { traps: true, screen: true }, trap = { kind: "spikes" }, state, regions } = {}) => {
  const hooks = new Map(), writes = [], timers = [], drawn = [], synced = [], played = [], warned = [], sent = [];
  const Hooks = { on: (n, f) => hooks.set(n, [...(hooks.get(n) ?? []), f]) };
  const fire = (n, ...a) => { for (const f of hooks.get(n) ?? []) f(...a); };
  const scene = { id: "s", grid: { size: 100 }, levels: { get: () => ({ elevation: { base: 0 } }) }, regions: [], async updateEmbeddedDocuments(type, updates, options) {
    options.parent = this; writes.push({ type, updates, options });
    for (const u of updates) { const doc = this.regions.find((r) => r.id === u._id); for (const [k, v] of Object.entries(u)) if (k !== "_id") doc.flags.animater[k.split(".").at(-1)] = v; fire("updateRegion", doc, u, options); }
  } };
  const region = (id, flags, area = box(200, 0, 200, 200)) => ({ id, uuid: `s.${id}`, parent: scene, levels: new Set(), flags: { animater: flags }, area, testPoint: (p) => inBox(p, area) });
  scene.regions = regions ? regions(region) : [region("r", { ...(trap ? { trap } : {}), ...(state ? { trapState: state } : {}) })];
  const engine = { sync: (l) => synced.push(l), tick() {}, clear() { synced.push("clear"); }, playOnce() {}, holds: () => false, busy: false };
  const shell = createTrapShell({ id: "animater", Hooks, engine, isGM: () => gm, actingGM: () => acting, tableOn: () => on.traps, screenOn: () => on.traps && on.screen, scene: () => scene, regionsHere: () => scene.regions,
    areasOf: (d) => [Object.assign([...d.area], { holes: [] })], pointInPolygon: inBox, marks: { draw: (l) => drawn.push(l), clear() { drawn.push([]); } }, later: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, cancel: (n) => { if (timers[n - 1]) timers[n - 1].off = true; },
    playRecipe: (...a) => played.push(a), notify: (m) => warned.push(m), emit: (m) => sent.push(m) });
  shell.install(); fire("canvasReady");
  const way = (x, y, more) => ({ x, y, width: 1, height: 1, elevation: 0, action: "walk", ...more });
  const token = (more) => ({ id: "t", parent: scene, width: 1, height: 1, hidden: false, level: "l", hasPlayerOwner: true, ...more });
  const walk = (doc, from, ...ways) => fire("moveToken", doc, { id: "m1", origin: way(...from), passed: { waypoints: ways.map((w) => way(...w)) } });
  return { shell, scene, writes, timers, drawn, synced, played, warned, sent, fire, walk, token, own: () => scene.regions[0].flags.animater, on };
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
  s.shell.showing(s.scene.regions[0]); assert.deepEqual(s.drawn.at(-1)[0].ring, { x: 300, y: -60 }); s.shell.act(s.scene.regions[0], "disarm"); assert.equal(s.drawn.at(-1)[0].armed, false);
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
