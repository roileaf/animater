import test from "node:test";
import assert from "node:assert/strict";

// A trap through main.mjs itself, on a stand-in for Foundry: a creature walks in, the region is written, and the api asks for a GM.

// Foundry's own deferred work is not wanted on a canvas this thin: setTimeout is collected and dropped, so none of the
// module's debounced redraws ever runs here (thin-ice-sunk.test.mjs does the same).
const later = [];
globalThis.setTimeout = (fn) => { later.push(fn); return later.length; };
globalThis.clearTimeout = () => {};

const GRID = 100;
const hooks = new Map();
globalThis.Hooks = { on(name, fn) { hooks.set(name, [...(hooks.get(name) ?? []), fn]); }, once(name, fn) { this.on(name, fn); }, callAll() {}, call() {} };
class FakeApp { async render() { return this; } async close() {} }
class ForcedDeletion {}
globalThis.foundry = {
  applications: { api: { ApplicationV2: FakeApp, HandlebarsApplicationMixin: (Base) => class extends Base {}, DialogV2: { confirm: async () => true } } },
  data: { operators: { ForcedDeletion } },
  utils: { escapeHTML: (s) => s },
};
globalThis.window = globalThis;
globalThis.document = { addEventListener() {}, createElement: () => ({ style: {} }), head: { appendChild() {} } };
globalThis.ui = { notifications: { info() {}, warn() {} } };
globalThis.ChatMessage = { create: async () => ({}) };
class Point { constructor(x = 0, y = 0) { this.x = x; this.y = y; } set(x = 0, y = x) { this.x = x; this.y = y; return this; } copyFrom(p) { return this.set(p?.x ?? 0, p?.y ?? 0); } }
class Container {
  constructor() { this.children = []; this.parent = null; this.destroyed = false; this.visible = true; this.alpha = 1; this.tint = 0xffffff; this.position = new Point(); this.scale = new Point(1, 1); this.pivot = new Point(); this.filters = null; this.mask = null; this.zIndex = 0; }
  addChild(child) { child.parent = this; this.children.push(child); return child; }
  removeChild(child) { this.children = this.children.filter((c) => c !== child); return child; }
  removeChildren() { const was = this.children; this.children = []; return was; }
  destroy() { this.destroyed = true; }
  getBounds() { return { x: 0, y: 0, width: 0, height: 0 }; }
  get sortableChildren() { return true; } set sortableChildren(_v) {}
}
class Graphics extends Container {
  clear() { return this; } lineStyle() { return this; } beginFill() { return this; } endFill() { return this; }
  moveTo() { return this; } lineTo() { return this; } closePath() { return this; } drawPolygon() { return this; }
  drawCircle() { return this; } drawEllipse() { return this; } drawRect() { return this; } drawRoundedRect() { return this; }
  arc() { return this; } quadraticCurveTo() { return this; } bezierCurveTo() { return this; } beginHole() { return this; } endHole() { return this; }
}
globalThis.PIXI = { UPDATE_PRIORITY: { NORMAL: 0, LOW: -1 }, Container, Graphics, Point };
const animater = { api: null };
globalThis.game = {
  user: { isGM: true, isActiveGM: true, id: "gm1" },
  users: Object.assign([{ id: "gm1", isGM: true }], { activeGM: { isSelf: true } }),
  settings: { get: () => undefined, set: () => {} },
  time: { serverTime: 0, worldTime: 0 },
  modules: { get: () => animater, keys: () => [] },
  system: { id: "pf2e" },
  scenes: { get: () => scene },
  audio: {},
  socket: { on() {}, emit() {} },
};
globalThis.CONFIG = { Canvas: { polygonBackends: { sound: { create: () => null } } }, Token: { movement: { actions: {} } } };

// A list of documents that answers as Foundry's own collection does.
const collection = (list = []) => Object.assign(list, { get contents() { return [...list]; }, get: (id) => list.find((d) => d.id === id) ?? null });


// Foundry's own write, as far as this feature is concerned: the update is applied to the document, the hook runs with the
// changes and the options, and — exactly as createEmbeddedDocuments sets options.parent — a property is written ONTO the
// options object it was handed. A frozen or shared constant passed as the options would throw here.
const applyUpdate = (doc, update) => {
  for (const [path, value] of Object.entries(update)) {
    if (path === "_id") continue;
    const parts = path.split(".");
    let at = doc;
    for (const part of parts.slice(0, -1)) at = at[part] ??= {};
    const last = parts[parts.length - 1];
    if (value instanceof ForcedDeletion || value === null) delete at[last];
    else at[last] = value;
  }
};
const makeScene = () => {
  const s = {
    id: "scene1", name: "Frozen lake", flags: {}, writes: [],
    regions: collection([]), tiles: collection([]), walls: collection([]), lights: collection([]), tokens: collection([]), drawings: collection([]), templates: collection([]),
    grid: { size: GRID, type: 1 },
    async updateEmbeddedDocuments(type, updates, options = {}) {
      options.parent = this; // Foundry's own scratch space: it must be a fresh, extensible object
      this.writes.push({ type, updates, options });
      if (type === "Region") for (const u of updates) { const doc = this.regions.get(u._id); if (doc) { applyUpdate(doc, u); for (const fn of hooks.get("updateRegion") ?? []) { try { fn(doc, { ...u, _id: undefined }, options); } catch { /* another listener's business */ } } } }
      return updates;
    },
    async deleteEmbeddedDocuments(type, ids, options = {}) {
      options.parent = this; this.writes.push({ type, deletes: ids, options });
      if (type === "Region") for (const id of ids) { const at = this.regions.findIndex((d) => d.id === id); if (at >= 0) { const doc = this.regions[at]; this.regions = collection(this.regions.filter((d) => d !== doc)); for (const fn of hooks.get("deleteRegion") ?? []) { try { fn(doc, options); } catch { /* another listener's business */ } } } }
      return ids;
    },
    // A region made as Foundry makes one, as far as this feature reads it: its shapes as polygons, and a testPoint.
    async createEmbeddedDocuments(type, datas, options = {}) {
      options.parent = this; this.writes.push({ type, creates: datas, options });
      if (type !== "Region") return [];
      return datas.map((data, n) => {
        const inRing = (x, y, pts) => { let yes = false; for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) if (pts[i + 1] > y !== pts[j + 1] > y && x < ((pts[j] - pts[i]) * (y - pts[i + 1])) / (pts[j + 1] - pts[i + 1]) + pts[i]) yes = !yes; return yes; };
        // Its shapes are read as they are now, so a hole written into it later is a hole.
        const doc = { ...structuredClone(data), id: `made${this.writes.length}_${n}`, parent: this, behaviors: [],
          get polygonTree() { const cuts = this.shapes.filter((sh) => sh.hole).map((sh) => ({ isHole: true, points: sh.points, children: [] })); return { children: this.shapes.filter((sh) => !sh.hole).map((sh) => ({ isHole: false, points: sh.points, children: cuts })) }; },
          testPoint({ x, y }) { return this.shapes.some((sh) => !sh.hole && inRing(x, y, sh.points)) && !this.shapes.some((sh) => sh.hole && inRing(x, y, sh.points)); } };
        this.regions = collection([...this.regions, doc]); // (its contents are a copy taken as it is made)
        for (const fn of hooks.get("createRegion") ?? []) { try { fn(doc, options); } catch { /* another listener's business */ } }
        return doc;
      });
    },
    async update() { return this; },
  };
  return s;
};
const scene = makeScene();
globalThis.canvas = {
  ready: true, scene,
  grid: { size: GRID },
  level: { id: "level0", elevation: { base: 0 } },
  dimensions: { sceneRect: { x: 0, y: 0, width: 1000, height: 1000 }, rect: { x: 0, y: 0, width: 1000, height: 1000 }, distance: 5 },
  tokens: { placeables: [], controlled: [], get: () => null },
  walls: { placeables: [] }, tiles: { placeables: [], get: () => null }, primary: new Container(), stage: { pivot: new Point(), scale: new Point(1, 1) },
  app: { ticker: { add: () => {} }, renderer: {} },
};

await import("../../scripts/main.mjs");
for (const name of ["ready", "canvasReady"]) for (const fn of hooks.get(name) ?? []) { try { fn(); } catch { /* an init step this canvas cannot serve */ } }
const api = animater.api;


const region = (flags) => ({ id: "r", uuid: "Scene.s.Region.r", parent: scene, levels: new Set(), flags: { animater: flags }, shapes: [], behaviors: [], elevation: {}, polygons: [{ points: [200, 0, 400, 0, 400, 200, 200, 200] }], testPoint: ({ x, y }) => x >= 200 && x < 400 && y >= 0 && y < 200 });
const setUp = (flags) => { const doc = region(flags); scene.regions = collection([doc]); scene.writes.length = 0; return doc; };
const way = (x, y) => ({ x, y, width: 1, height: 1, elevation: 0, action: "walk" });
const walk = (...ways) => { const doc = { id: "t", parent: scene, width: 1, height: 1, hidden: false, elevation: 0, actor: null }; for (const fn of hooks.get("moveToken") ?? []) fn(doc, { id: "m", origin: way(0, 0), passed: { waypoints: ways.map((w) => way(...w)) } }); };
const trapWrites = () => scene.writes.filter((w) => w.updates?.some((u) => "flags.animater.trapState" in u));

test("a creature walking onto a trap sets it off, once, through main.mjs", () => {
  const doc = setUp({ trap: { kind: "spikes" } });
  walk([100, 0]); walk([100, 0], [200, 0]); walk([100, 0], [200, 0], [300, 0]);
  assert.equal(trapWrites().length, 1); assert.equal(trapWrites()[0].options.animater.trap, true); assert.equal(doc.flags.animater.trapState.is, "sprung");
});
test("the api sets off and disarms for a GM, and refuses a player", () => {
  setUp({ trap: { kind: "pit" } }); assert.equal(api.trap("r", "setOff"), true); assert.equal(api.trap("r", "disarm"), true);
  game.user.isGM = false; try { assert.equal(api.trap("r", "arm"), false); } finally { game.user.isGM = true; }
  setUp({ floor: "lava" }); assert.equal(api.trap("r", "setOff"), false);
});

test("breathing and the other body poses leave a creature down a pit to the pit, and the pit leaves one a motion has", async () => {
  const main = (await import("node:fs")).readFileSync(new URL("../../scripts/main.mjs", import.meta.url), "utf8");
  const body = main.slice(main.indexOf("conditionBody = new ConditionBody("), main.indexOf("idleLife = new IdleLife("));
  assert.match(body, /busy: \(token\) => [^\n]*traps\.holds\(token\.id\)/);
  const made = main.slice(main.indexOf("const traps = createTraps("), main.indexOf("const trapShell ="));
  assert.match(made, /moving: \(id\) =>[^\n]*motions\?\.active/); assert.match(made, /before: \(id\) =>[^\n]*conditionBody\?\.restore/);
});
test("a hazard's look is asked for before anything else plays, whatever is set to play by itself, and its message is heard", async () => {
  const main = (await import("node:fs")).readFileSync(new URL("../../scripts/main.mjs", import.meta.url), "utf8");
  const go = main.slice(main.indexOf("async function dispatchNow(event)"), main.indexOf("export class AnimaterApp"));
  const at = go.indexOf("hazardPlay.hazard({ ...event, item })"); assert.ok(at > go.indexOf("floatingText.attack") && at < go.indexOf("acceptsEvents()"));
  assert.match(main, /data\?\.type === TRAP_PLAY\) \{ hazardPlay\.heard\(data, senderId\)/);
});
test("a hazard's placed area is heard with nothing set to play by itself, and no other creature's is", async () => {
  const main = (await import("node:fs")).readFileSync(new URL("../../scripts/main.mjs", import.meta.url), "utf8");
  const at = main.indexOf('for (const hook of ["createMeasuredTemplate", "createRegion"])'), area = main.slice(at, main.indexOf('Hooks.on("sequencer.ready"', at));
  assert.match(area, /if \(item && \(accepts \|\| offersHazard\(actor \?\? item\.actor, game\.user\.isGM\)\)\)\s+await dispatch\(/);
  assert.match(area, /if \(accepts \|\| \(game\.user\.isGM && \["pf2e", "sf2e"\]\.includes\(game\.system\.id\)\)\)\s+void run\(\)/);
});
test("an open panel knows of what was dragged on the map: its next change would put the old place back", async () => {
  const main = (await import("node:fs")).readFileSync(new URL("../../scripts/main.mjs", import.meta.url), "utf8");
  assert.match(main, /saveTrap: \(doc, trap\) => void doc\.update\([^\n]*?\.then\(\(\) => \{ if \(regionPanel\.doc === doc\) regionPanel\.redraw\(\); \}\)/);
});
test("a region that goes off as a cage makes real walls through main.mjs, on the region's levels, and takes them away again", async () => {
  const doc = setUp({ trap: { kind: "cage" }, trapState: { is: "sprung", n: 3, token: null } }); doc.levels = new Set(["level0"]); globalThis.CONST = { ...globalThis.CONST, WALL_MOVEMENT_TYPES: { NORMAL: 20 }, EDGE_SENSE_TYPES: { NONE: 0, NORMAL: 20 } };
  for (const fn of hooks.get("updateRegion")) { try { fn(doc, { shapes: [] }, {}, "gm1"); } catch { /* another listener's business */ } } await new Promise((r) => setImmediate(r));
  const made = scene.writes.find((w) => w.type === "Wall")?.creates; assert.ok(made, "walls are made"); assert.equal(made.length, 4); assert.ok(made.every((w) => w.move === 20 && w.sight === 0 && w.light === 0 && w.sound === 0 && w.levels[0] === "level0" && w.flags.animater.trapOf === "r"));
});
test("the panel is told of the traps one sets off, by name, and the acting screen waits for whoever stepped there", async () => {
  const main = (await import("node:fs")).readFileSync(new URL("../../scripts/main.mjs", import.meta.url), "utf8");
  assert.match(main, /import \{[^}]*\bcleanTrap\b[^}]*\btrapKind\b[^}]*\} from "\.\/engines\/traps\/trap-model\.mjs"/);
  assert.match(main, /traps: \{ find: [^\n]*trapShell\.pickTrap\(regionPanel\.doc\)[^\n]*trapShell\.light\(regionId\)/); assert.match(main, /arrived: \(region, tokenId\) => trapWalls\.arrived\(region, tokenId\), picked:/); assert.match(main, /changes: \[\], sets: \[\] \}/);
});
