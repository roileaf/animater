// A small practice world for the creature chapters' tests: the practice scene with Aria and Brute (it makes, updates and
// deletes its walls, regions and tokens), practice actors made through ctx.doc, and a game that fails loudly on anything a tour must never do (a world setting write, a chat message,
// a socket send). One real actor sits in game.actors: a write to it lands in `world`, which a test expects empty.
//
// Globals (game, foundry, canvas, document, ChatMessage) are set by fakeWorld and put back by restore().
const GLOBALS = ['game', 'foundry', 'canvas', 'document', 'ChatMessage'];

// An update with dotted keys applied to a plain object; `a.-=b` (null) deletes b.
export function applyUpdate(target, data) {
  for (const [path, value] of Object.entries(data ?? {})) {
    const parts = path.split('.');
    const last = parts.pop();
    let at = target;
    for (const p of parts) at = at[p] ??= {};
    if (last.startsWith('-=')) delete at[last.slice(2)];
    else if (value && typeof value === 'object' && !Array.isArray(value) && at[last] && typeof at[last] === 'object') applyUpdate(at[last], value);
    else at[last] = value;
  }
  return target;
}

// The HP track a fresh actor of this system starts with (empty: practiceCreature fills it).
function hpTrack(systemId, hp = { value: 0, max: 0 }) {
  if (systemId === 'daggerheart') return { resources: { hitPoints: { ...hp } } };
  if (systemId === 'draw-steel') return { stamina: { ...hp } };
  return { attributes: { hp: { ...hp } } };
}

export function fakeWorld({ systemId = 'pf2e', modules = [], values = {} } = {}) {
  const saved = Object.fromEntries(GLOBALS.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const sets = [], made = [], plays = [], clicks = [], world = [], tracked = [], clocks = [], deleted = [];
  const user = { id: 'gm1', isGM: true, targets: new Set() };
  let next = 0;
  const id = (p) => `${p}${++next}`;

  // ---- actors
  const actors = [];
  const actorOf = (data, { practice }) => {
    const a = {
      id: id('actor'), name: data.name, type: data.type, img: data.img, flags: structuredClone(data.flags ?? {}),
      system: hpTrack(systemId), statuses: new Set(),
      async update(change) { if (!practice) { world.push(['Actor', a.id, change]); return a; } applyUpdate(a, change); return a; },
      async toggleStatusEffect(status, { active } = {}) { if (!practice) { world.push(['status', a.id, status]); return; } if (active ?? !a.statuses.has(status)) a.statuses.add(status); else a.statuses.delete(status); },
    };
    return a;
  };
  actors.push(actorOf({ name: 'The GM\'s own hero', type: systemId === 'daggerheart' ? 'adversary' : 'npc' }, { practice: false }));
  const collection = {
    get: (i) => actors.find((a) => a.id === i),
    find: (fn) => actors.find(fn),
    filter: (fn) => actors.filter(fn),
    get contents() { return [...actors]; },
    [Symbol.iterator]: () => actors[Symbol.iterator](),
  };

  // ---- the practice scene and its two tokens
  const tokenOf = (name, x, y) => {
    const t = {
      id: id('token'), name, x, y, width: 1, height: 1, hidden: false, movementAction: 'walk', light: { dim: 0, bright: 0 },
      actorId: null, actorLink: false, flags: {},
      get actor() { return t.actorId ? collection.get(t.actorId) ?? null : null; },
      updates: [],
      async update(change) { t.updates.push(change); applyUpdate(t, change); return t; },
      async setFlag(scope, key, value) { return t.update({ [`flags.${scope}.${key}`]: value }); },
      async unsetFlag(scope, key) { return t.update({ [`flags.${scope}.-=${key}`]: null }); },
      object: {
        controlled: false, targeted: false,
        control() { t.object.controlled = true; return true; },
        release() { t.object.controlled = false; return true; },
        setTarget(on) { t.object.targeted = on; if (on) user.targets.add(t.object); else user.targets.delete(t.object); },
        get center() { return { x: t.x + 50, y: t.y + 50 }; },
      },
      sheet: {
        id: `sheet-${name.toLowerCase()}`, rendered: false,
        async render() { t.sheet.rendered = true; return t.sheet; },
        async close() { t.sheet.rendered = false; },
      },
    };
    return t;
  };
  const aria = tokenOf('Aria', 1000, 800), brute = tokenOf('Brute', 1500, 800);
  const scene = {
    id: 'practice', name: 'Animater practice (temporary)', flags: {}, tokens: [aria, brute], regions: [], walls: [], embedded: [],
    async update(change) { applyUpdate(scene, change); return scene; },
    async createEmbeddedDocuments(type, data) {
      const docs = data.map((d) => ({ id: id(type.toLowerCase()), ...structuredClone(d), async update(c) { applyUpdate(this, c); return this; } }));
      made.push(...docs.map((d) => [type, d]));
      ({ Region: scene.regions, Wall: scene.walls, Token: scene.tokens })[type]?.push(...docs);
      return docs;
    },
    // A stage taking a piece away: the deletions, in order ([type, ids]), in `deleted`.
    async deleteEmbeddedDocuments(type, ids) {
      deleted.push([type, ids]);
      const list = ({ Region: scene.regions, Wall: scene.walls, Token: scene.tokens, Tile: scene.tiles, AmbientLight: scene.lights })[type];
      for (const i of ids) { const at = list?.findIndex((d) => d.id === i) ?? -1; if (at >= 0) list.splice(at, 1); }
      return ids;
    },
    async updateEmbeddedDocuments(type, updates) {
      scene.embedded.push([type, updates]);
      const list = type === 'Token' ? scene.tokens : type === 'Wall' ? scene.walls : scene.regions;
      for (const { _id, ...change } of updates) { const d = list.find((x) => x.id === _id); if (d) applyUpdate(d, change); }
      return updates;
    },
  };

  // ---- the page: an open sheet's root and the token HUD answer any selector under them; clicks are recorded
  let hudOn = false;
  const element = (sel) => ({ click() { clicks.push(sel); }, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {} });
  const open = (sel) => scene.tokens.some((t) => t.sheet?.rendered && sel.startsWith(`[id="${t.sheet.id}"]`)) || (hudOn && sel.startsWith('#token-hud'));
  const document = { querySelector: (sel) => (open(sel) ? element(sel) : null), querySelectorAll: () => [] };

  // ---- game
  const api = { play: async (recipe, context) => { plays.push([recipe, context, { ...values }]); } };
  const mods = new Map([['animater', { id: 'animater', active: true, api }], ...modules.map((m) => [m, { id: m, active: true }])]);
  const game = {
    system: { id: systemId }, user, users: [user], world: { id: 'w' },
    modules: mods, actors: collection,
    settings: {
      get: (ns, key) => values[key],
      set: () => { throw new Error('a tour never writes a world setting'); },
    },
    socket: { emit: () => { throw new Error('a tour never sends on the socket'); } },
  };
  const ChatMessage = { create: () => { throw new Error('a tour never makes a chat message'); } };
  const canvas = {
    scene, ready: true,
    tokens: {
      get controlled() { return scene.tokens.filter((t) => t.object?.controlled).map((t) => t.object); },
      releaseAll() { for (const t of scene.tokens) if (t.object) t.object.controlled = false; },
      hud: { object: null, bind(o) { canvas.tokens.hud.object = o; hudOn = true; }, close() { canvas.tokens.hud.object = null; hudOn = false; } },
    },
  };
  const foundry = { applications: { instances: new Map() } };

  // ---- the tour context: settings and the clock through the tour, documents made practice
  const ctx = {
    scene,
    set: async (key, value) => { sets.push([key, value]); values[key] = value; return value; },
    clock: (state) => { clocks.push(state); },
    doc: async (type, data) => {
      made.push([type, data]);
      const flags = { ...data?.flags, animater: { ...data?.flags?.animater, practice: true, practiceOwner: user.id } };
      if (type !== 'Actor') return { id: id(type.toLowerCase()), ...data, flags };
      const a = actorOf({ ...data, flags }, { practice: true });
      actors.push(a);
      return a;
    },
    openSettings: async () => null,
    track: (app) => { tracked.push(app); return app; },
    borrow: () => {},
    hold: () => {},
    env: { isGM: true, systemId, modules: new Set(modules), jb2a: false, sequencer: false },
  };

  for (const [k, v] of Object.entries({ game, foundry, canvas, document, ChatMessage })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  const restore = () => { for (const k of GLOBALS) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; } };
  return { game, ctx, scene, aria, brute, sets, made, plays, clicks, world, tracked, clocks, values, deleted, restore };
}

// Every step's show run twice, as Back or Replay would run it again.
export async function runTwice(steps, hand, ctx) {
  for (const step of steps) for (let i = 0; i < 2; i++) await step.show?.(hand, ctx);
}
