import test from "node:test";
import assert from "node:assert/strict";
import { createTrapWalls } from "../../scripts/shell/trap-walls.mjs";

const inBox = (p, a) => p.x >= a[0] && p.x < a[2] && p.y >= a[1] && p.y < a[5];
const stand = ({ trap = { kind: "cage" }, state, acting = true, on = true, arrived = () => true, slow = false } = {}) => {
  const timers = [], writes = []; let count = 0, table = on;
  const wait = () => (slow ? new Promise((r) => setTimeout(r, 2)) : Promise.resolve());
  const scene = { id: "s", grid: { size: 100 }, walls: [], regions: [],
    async createEmbeddedDocuments(type, list) { writes.push(["make", type, list.length]); await wait(); for (const d of list) this.walls.push({ ...d, id: `w${++count}` }); },
    async deleteEmbeddedDocuments(type, ids) { writes.push(["take", type, ids.length]); await wait(); if (ids.some((i) => !this.walls.some((w) => w.id === i))) throw new Error("no such wall"); this.walls = this.walls.filter((w) => !ids.includes(w.id)); } };
  const region = { id: "r", uuid: "s.r", parent: scene, flags: { animater: { trap, ...(state ? { trapState: state } : {}) } } }; scene.regions = [region];
  const walls = createTrapWalls({ id: "animater", actingGM: () => acting, tableOn: () => table, areasOf: () => [Object.assign([0, 0, 400, 0, 400, 200, 0, 200], { holes: [] })], pointInPolygon: inBox, arrived,
    wallData: ({ c, solid }, r) => ({ c, flags: { animater: { trapOf: r.id, solid } } }), later: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, cancel: (n) => { timers[n - 1].off = true; } });
  const now = (is, n) => { region.flags.animater.trapState = { is, n, token: is === "sprung" ? "t" : null }; }, pass = () => { for (const t of timers.filter((q) => !q.off && !q.ran)) { t.ran = true; t.fn(); } };
  const rest = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 1)); };
  return { walls, scene, region, timers, writes, now, pass, rest, table: (v) => { table = v; } };
};
const up = (s) => s.scene.walls.filter((w) => w.flags.animater?.trapOf === "r").length;

test("no walls while it is armed; four once it has gone off, waited and landed", async () => {
  const s = stand({ trap: { kind: "cage", wait: 1, speed: 2 } }); s.walls.matchAll(s.scene); await s.rest(); assert.equal(up(s), 0);
  s.now("sprung", 1); s.walls.match(s.region, { off: true }); await s.rest(); assert.equal(up(s), 0); assert.equal(Math.round(s.timers.at(-1).ms), 1170);
  s.pass(); await s.rest(); assert.equal(up(s), 4);
});
test("it is waited for until whoever set it off is seen to be there, two seconds at the most", async () => {
  let here = false; const s = stand({ arrived: () => here }); s.now("sprung", 1); s.walls.match(s.region, { off: true }); s.pass(); s.pass(); await s.rest(); assert.equal(up(s), 0); here = true; s.pass(); s.pass(); await s.rest(); assert.equal(up(s), 4);
  const never = stand({ arrived: () => false }); never.now("sprung", 1); never.walls.match(never.region, { off: true }); for (let i = 0; i < 21; i++) never.pass(); await never.rest(); assert.equal(up(never), 4);
});
test("reset, disarmed or taken off before it lands, it makes none; after, they go", async () => {
  for (const change of [(s) => s.now("armed", 1), (s) => s.now("off", 1), (s) => { delete s.region.flags.animater.trap; }, (s) => { s.region.flags.animater.trap = { kind: "spikes" }; }]) {
    const early = stand(); early.now("sprung", 1); early.walls.match(early.region, { off: true }); change(early); early.walls.match(early.region); early.pass(); await early.rest(); assert.equal(up(early), 0);
    const late = stand({ state: { is: "sprung", n: 1 } }); late.walls.match(late.region); await late.rest(); assert.equal(up(late), 4); change(late); late.walls.match(late.region); await late.rest(); assert.equal(up(late), 0);
  }
});
test("one that is spent keeps its walls; the region deleted takes them, and those of a region long gone", async () => {
  const s = stand({ state: { is: "spent", n: 1 } }); s.walls.matchAll(s.scene); await s.rest(); assert.equal(up(s), 4);
  s.scene.regions = []; s.walls.drop(s.region); await s.rest(); assert.equal(up(s), 0);
  s.scene.walls.push({ id: "old", c: [0, 0, 1, 1], flags: { animater: { trapOf: "gone" } } }, { id: "mine", c: [0, 0, 1, 1], flags: {} }); s.walls.matchAll(s.scene); await s.rest(); assert.deepEqual(s.scene.walls.map((w) => w.id), ["mine"]);
});
test("after a reload only what is missing is made, and a wall moved by hand is put back", async () => {
  const s = stand({ state: { is: "sprung", n: 1 } }); s.walls.matchAll(s.scene); await s.rest(); s.writes.length = 0; s.walls.matchAll(s.scene); await s.rest(); assert.deepEqual(s.writes, []);
  s.scene.walls.pop(); s.walls.matchAll(s.scene); await s.rest(); assert.deepEqual(s.writes, [["make", "Wall", 1]]); assert.equal(up(s), 4);
});
test("asked again and again while it is still writing, it never makes them twice", async () => {
  const s = stand({ state: { is: "sprung", n: 1 }, slow: true }); for (let i = 0; i < 6; i++) s.walls.match(s.region); await s.rest(); assert.equal(up(s), 4);
  s.now("armed", 1); s.walls.match(s.region); s.now("sprung", 2); s.walls.match(s.region); s.now("armed", 2); s.walls.match(s.region); await s.rest(); assert.equal(up(s), 0);
});
test("another GM's screen writes nothing; traps turned off for the table take them away", async () => {
  const other = stand({ acting: false, state: { is: "sprung", n: 1 } }); other.walls.matchAll(other.scene); other.walls.match(other.region, { off: true }); await other.rest(); assert.deepEqual(other.writes, []);
  const s = stand({ state: { is: "sprung", n: 1 } }); s.walls.matchAll(s.scene); await s.rest(); s.table(false); s.walls.matchAll(s.scene); await s.rest(); assert.equal(up(s), 0);
});
test("a wall whose form changes is made anew", async () => {
  const s = stand({ trap: { kind: "divider" }, state: { is: "sprung", n: 1 } }); s.walls.match(s.region); await s.rest(); assert.equal(s.scene.walls[0].flags.animater.solid, true);
  s.region.flags.animater.trap = { kind: "divider", form: "portcullis" }; s.walls.match(s.region); await s.rest(); assert.equal(up(s), 1); assert.equal(s.scene.walls[0].flags.animater.solid, false);
});
test("its writes stay out of the GM's undo: Ctrl+Z on the Walls layer never brings a cage back, or takes it", async () => {
  const s = stand({ state: { is: "sprung", n: 1 } }), said = [], { createEmbeddedDocuments: make, deleteEmbeddedDocuments: take } = s.scene;
  s.scene.createEmbeddedDocuments = function (t, l, o) { said.push(["make", o?.isUndo]); return make.call(this, t, l); }; s.scene.deleteEmbeddedDocuments = function (t, l, o) { said.push(["take", o?.isUndo]); return take.call(this, t, l); };
  s.walls.match(s.region); await s.rest(); s.now("armed", 1); s.walls.match(s.region); await s.rest(); s.scene.walls.push({ id: "old", c: [0, 0, 1, 1], flags: { animater: { trapOf: "gone" } } }); s.walls.matchAll(s.scene); await s.rest();
  assert.deepEqual(said, [["make", true], ["take", true], ["take", true]]);
});
test("a trap moved to another level takes its walls along", async () => {
  const s = stand({ state: { is: "sprung", n: 1 } }); s.region.levels = new Set(["a"]); const make = s.scene.createEmbeddedDocuments; s.scene.createEmbeddedDocuments = function (t, l) { return make.call(this, t, l.map((w) => ({ ...w, levels: new Set(s.region.levels) }))); };
  s.walls.match(s.region); await s.rest(); s.writes.length = 0; s.walls.match(s.region); await s.rest(); assert.deepEqual(s.writes, []);
  s.region.levels = new Set(["b"]); s.walls.match(s.region); await s.rest(); assert.equal(up(s), 4); assert.ok(s.scene.walls.every((w) => w.levels.has("b")));
});
test("a dividing wall that slides or rises is only real once it has got there", async () => {
  const ms = (comes) => { const s = stand({ trap: { kind: "divider", comes, speed: 2 } }); s.now("sprung", 1); s.walls.match(s.region, { off: true }); return s.timers.at(-1).ms; };
  assert.equal(Math.round(ms("above")), 170); assert.equal(Math.round(ms("below")), 350); for (const comes of ["start", "end", "both"]) assert.equal(Math.round(ms(comes)), 450, comes);
});
