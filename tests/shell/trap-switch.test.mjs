import test from "node:test";
import assert from "node:assert/strict";
import { createTrapSwitch } from "../../scripts/shell/trap-switch.mjs";

const put = (doc, up) => { for (const [k, v] of Object.entries(up)) { if (k === "_id") continue; const path = k.split("."), last = path.pop(); let o = doc; for (const p of path) o = o[p] ??= {}; if (last.startsWith("-=")) delete o[last.slice(2)]; else o[last] = v; } };
const stand = ({ changes = [{ wall: "a", does: "slide" }], trap = {}, state, acting = true, arrived = () => true, slow = false } = {}) => {
  const timers = [], writes = [], broke = []; let table = true;
  const wall = (id, over = {}) => ({ id, c: [0, 0, 400, 0], door: 0, ds: 0, move: 20, sight: 20, light: 20, sound: 20, levels: [], flags: {}, ...over });
  const walls = [wall("a"), wall("d", { door: 1, ds: 2 })]; walls.get = (id) => walls.find((w) => w.id === id);
  const scene = { id: "s", walls, regions: [], async updateEmbeddedDocuments(type, ups, options) { writes.push({ ups, options }); if (slow) await new Promise((r) => setTimeout(r, 2)); for (const u of ups) put(walls.get(u._id), u); } };
  const region = { id: "r", uuid: "s.r", parent: scene, flags: { animater: { trap: { kind: "plate", changes, ...trap }, ...(state ? { trapState: state } : {}) } } }; scene.regions = [region];
  const sw = createTrapSwitch({ id: "animater", actingGM: () => acting, tableOn: () => table, arrived, view: (w) => w, breakWall: async (r, w, change, tokenId) => { broke.push([w.id, change.at, tokenId]); }, later: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, cancel: (n) => { if (timers[n - 1]) timers[n - 1].off = true; } });
  const now = (is, n) => { region.flags.animater.trapState = { is, n, token: is === "sprung" ? "t" : null }; }, pass = () => { for (const t of timers.filter((q) => !q.off && !q.ran)) { t.ran = true; t.fn(); } };
  const rest = async () => { for (let i = 0; i < 25; i++) await new Promise((r) => setTimeout(r, 1)); };
  const go = async (n = 1) => { now("sprung", n); sw.match(region, { off: true }); pass(); await rest(); }, back = async (is = "armed", n = 1) => { now(is, n); sw.match(region); await rest(); };
  return { sw, scene, region, walls, timers, writes, broke, now, pass, rest, go, back, a: walls[0], d: walls[1], table: (v) => { table = v; } };
};

test("it slides when the trap lands, after its wait, and back on reset", async () => {
  const s = stand({ trap: { wait: 1 } }); s.now("sprung", 1); s.sw.match(s.region, { off: true }); await s.rest(); assert.equal(s.a.move, 20); assert.ok(s.timers.at(-1).ms >= 1000);
  s.pass(); await s.rest(); assert.equal(s.a.move, 0); await s.back(); assert.equal(s.a.move, 20); assert.equal(s.a.flags.animater.trapMoved, undefined);
});
test("it waits until whoever set it off is seen there", async () => {
  let here = false; const s = stand({ arrived: () => here }); s.now("sprung", 1); s.sw.match(s.region, { off: true }); s.pass(); s.pass(); await s.rest(); assert.equal(s.a.move, 20); here = true; s.pass(); s.pass(); await s.rest(); assert.equal(s.a.move, 0);
});
test("reset before it lands, nothing happens", async () => { const s = stand(); s.now("sprung", 1); s.sw.match(s.region, { off: true }); s.now("armed", 1); s.sw.match(s.region); s.pass(); await s.rest(); assert.equal(s.a.move, 20); assert.equal(s.writes.length, 0); });
test("reset while it is still writing, it still goes back", async () => { const s = stand({ slow: true }); s.now("sprung", 1); s.sw.match(s.region, { off: true }); s.pass(); s.now("armed", 1); s.sw.match(s.region); await s.rest(); await s.rest(); assert.equal(s.a.move, 20); assert.equal(s.a.flags.animater?.trapMoved, undefined); });
test("a door opens, and is locked again on reset", async () => { const s = stand({ changes: [{ wall: "d", does: "open" }] }); await s.go(); assert.equal(s.d.ds, 1); await s.back(); assert.equal(s.d.ds, 2); });
test("a wall breaks once each time it goes off, where it was picked, and a reset or reload never touches it", async () => {
  const s = stand({ changes: [{ wall: "a", does: "break", at: { x: 5, y: 0 } }] }); await s.go(); assert.deepEqual(s.broke, [["a", { x: 5, y: 0 }, "t"]]); s.sw.matchAll(s.scene); await s.rest(); await s.back(); assert.equal(s.broke.length, 1); assert.equal(s.writes.length, 0);
});
test("a reload while it is sprung leaves a slid wall open and does not break anything again", async () => {
  const s = stand({ changes: [{ wall: "a", does: "slide" }, { wall: "d", does: "break" }] }); await s.go(); s.broke.length = s.writes.length = 0; s.sw.matchAll(s.scene); await s.rest(); assert.equal(s.a.move, 0); assert.equal(s.broke.length + s.writes.length, 0);
});
test("one that is spent keeps it open; disarmed, picked off, the trap or the region gone, or traps turned off, it goes back", async () => {
  const s = stand({ trap: { after: "once" } }); s.now("spent", 1); s.sw.match(s.region, { off: true }); s.pass(); await s.rest(); assert.equal(s.a.move, 0);
  const ways = [(q) => q.back("off"), async (q) => { q.region.flags.animater.trap.changes = []; q.sw.match(q.region); }, async (q) => { delete q.region.flags.animater.trap; q.sw.match(q.region); }, async (q) => { q.scene.regions = []; q.sw.drop(q.region); }, async (q) => { q.scene.regions = []; q.sw.matchAll(q.scene); }, async (q) => { q.table(false); q.sw.matchAll(q.scene); }];
  for (const way of ways) { const q = stand(); await q.go(); assert.equal(q.a.move, 0); await way(q); await q.rest(); assert.equal(q.a.move, 20, String(way)); }
});
test("one wall gone takes nothing from the others; another GM's screen writes nothing", async () => {
  const s = stand({ changes: [{ wall: "gone", does: "slide" }, { wall: "a", does: "slide" }] }); await s.go(); assert.equal(s.a.move, 0);
  const o = stand({ acting: false }); await o.go(); assert.equal(o.a.move, 20);
});
test("its writes stay out of the GM's undo", async () => { const s = stand(); await s.go(); await s.back(); assert.equal(s.writes.length, 2); assert.ok(s.writes.every((w) => w.options.isUndo === true)); });
