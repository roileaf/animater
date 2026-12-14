// Perf audit 2026-12-14, A11 and A17: the painted buildings stop rebuilding for Animater's own quiet scene writes,
// re-cover the roofs only when a creature whose eyes count has moved, and leave the frame alone while painting is off;
// the lens blood's full-window canvases leave the page once there is nothing on them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEPT_NOTE } from '../../scripts/engines/props/quiet-writes.mjs';
import { createLensBloodOverlay } from '../../scripts/engines/camera/lens-blood-draw.mjs';

// ------------------------------------------------------------------------------------------------ painted buildings

// The shell mounted on a bare canvas: hooks kept by name, the ticker's callback kept, painting switched by hand.
async function buildings({ painting = false } = {}) {
  const hooks = {};
  let pointerReads = 0;
  const tokens = [];
  globalThis.Hooks = { on: (n, f) => (hooks[n] ??= []).push(f) };
  globalThis.PIXI = {};
  globalThis.game = { user: { isGM: true } };
  const ticker = { fns: [], add(f) { this.fns.push(f); }, remove() {} };
  globalThis.canvas = {
    scene: { id: 's1', flags: {} }, grid: { size: 100 }, tokens: { placeables: tokens }, walls: { placeables: [] },
    app: { ticker },
    get mousePosition() { pointerReads++; return { x: 10, y: 10 }; },
  };
  const { createPaintedBuildings } = await import('../../scripts/shell/painted-buildings.mjs');
  const sw = { on: painting };
  const b = createPaintedBuildings({ ID: 'animater', floorLayer: () => ({ addChild() {} }), painting: () => sw.on, underground: () => false, sun: () => null, season: () => 'summer', weather: () => ({}), sky: () => ({}) });
  const fire = (name, ...a) => { for (const f of hooks[name] ?? []) f(...a); };
  return { b, fire, sw, tokens, ticker, get pointerReads() { return pointerReads; } };
}

test('A11: an Animater quiet scene write does not rebuild the buildings; a GM\'s edit does', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await buildings();
  const doc = { id: 's1', documentName: 'Scene' };
  p.fire('updateScene', doc, { flags: { animater: { bloodKept: [[1, 2]] } } }, { render: false, ...KEPT_NOTE });
  assert.equal(p.b.state.dirty, false, 'the kept blood saved: quiet');
  p.fire('updateScene', doc, { flags: { animater: { roofs: [] } } }, {});
  assert.equal(p.b.state.dirty, true, 'a real edit of the scene');
});

test('A11: a refresh that does not move a seen creature does not re-cover the roofs', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await buildings();
  let covers = 0;
  p.b.roofs.cover = () => { covers++; };
  const held = { id: 'a', controlled: true, center: { x: 100, y: 100 }, document: { hidden: false } };
  const other = { id: 'b', controlled: false, center: { x: 500, y: 500 }, document: { hidden: false } };
  p.tokens.push(held, other);
  const settle = () => t.mock.timers.tick(100);

  p.fire('refreshToken', held, { refreshPosition: true });
  settle();
  assert.equal(covers, 1, 'first look');
  for (let i = 0; i < 5; i++) p.fire('refreshToken', held, { refreshBorder: true });
  settle();
  assert.equal(covers, 1, 'a border, a bar, a hover: nothing moved');
  held.center = { x: 140, y: 100 };
  p.fire('refreshToken', held, { refreshPosition: true });
  settle();
  assert.equal(covers, 2, 'the held creature moved');
  other.center = { x: 600, y: 500 };
  p.fire('refreshToken', other, { refreshPosition: true });
  settle();
  assert.equal(covers, 2, 'a creature whose eyes do not count moved');
  p.fire('updateToken', { id: 'b' });
  settle();
  assert.equal(covers, 3, 'an update still re-covers as before');
});

test('A11: with painting off the ticker leaves the frame alone, and still sees painting come back on', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = await buildings({ painting: false });
  p.fire('canvasReady');
  const tick = p.ticker.fns[0];
  assert.equal(typeof tick, 'function');
  tick(); // the first frame puts away whatever canvasReady asked for
  const before = p.pointerReads;
  for (let i = 0; i < 10; i++) tick();
  assert.equal(p.pointerReads, before, 'no roof hover asked while painting is off');
  p.sw.on = true;
  tick();
  assert.equal(p.b.state.were, true, 'the switch is seen on the next frame');
  assert.ok(p.pointerReads > before, 'and the frame does its work again');
});

// ------------------------------------------------------------------------------------------------------- lens blood

// A page whose canvases know whether they are in it: remove() takes one out, after()/append() put one in.
function lensPage() {
  const made = [];
  let frames = [], t = 1000;
  const el = () => {
    const c = { width: 1, height: 1, style: {}, dataset: {}, isConnected: false };
    const ctx = new Proxy({ canvas: c }, {
      get(target, key) {
        if (key in target) return target[key];
        if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => ({ addColorStop() {} });
        if (key === 'getTransform') return () => ({ a: 1, b: 0 });
        return () => {};
      },
      set(target, key, value) { target[key] = value; return true; },
    });
    c.getContext = () => ctx;
    c.after = (...n) => { for (const x of n) x.isConnected = true; };
    c.remove = () => { c.isConnected = false; };
    return c;
  };
  const board = { after: (...n) => { for (const x of n) x.isConnected = true; } };
  const doc = {
    createElement: () => { const c = el(); made.push(c); return c; },
    getElementById: (id) => (id === 'board' ? board : null),
    body: { append: (...n) => { for (const x of n) x.isConnected = true; } },
  };
  const win = { innerWidth: 1600, innerHeight: 900, devicePixelRatio: 1,
    requestAnimationFrame: (cb) => { frames.push(cb); return frames.length; }, cancelAnimationFrame: () => { frames = []; } };
  const overlay = createLensBloodOverlay({ doc, win, now: () => t, worker: false, board: () => {}, area: () => ({ x: 0, y: 0, w: 1200, h: 900 }) });
  const byId = (id) => made.filter((c) => c.id === id);
  const shown = () => made.filter((c) => c.isConnected && /^animater-lens-(blood|blood-glint|stains)$/.test(c.id)).map((c) => c.id).sort();
  return { overlay, byId, shown, frame(ms = 16) { t += ms; const run = frames; frames = []; for (const f of run) f(); }, get running() { return frames.length > 0; } };
}
const SPLASH = { kind: 'self', strength: 0.99, amount: 'heavy', tunnel: 0 };

test('A17: clear() takes the lens canvases off the page, and the next hit lays them down again', () => {
  const p = lensPage();
  p.overlay.splash(SPLASH, { seed: 'a' });
  p.frame();
  p.overlay.stains([{ splat: { x: 1, y: 1, r: 4, seed: 1 }, bornAt: 0, fadeAt: Infinity }]);
  assert.deepEqual(p.shown(), ['animater-lens-blood', 'animater-lens-blood-glint', 'animater-lens-stains']);
  p.overlay.clear();
  assert.deepEqual(p.shown(), [], 'nothing left over the board for the browser to composite');
  p.overlay.splash(SPLASH, { seed: 'b' });
  assert.deepEqual(p.shown(), ['animater-lens-blood', 'animater-lens-blood-glint'], 'back for the next hit');
  p.frame();
  assert.ok(p.running, 'and drawing');
});

test('A17: the lens canvases go once the last splat has dried away, but stay while the tunnel lingers', () => {
  const p = lensPage();
  p.overlay.splash(SPLASH, { seed: 'c' });
  p.overlay.linger(0.4);
  for (let i = 0; i < 2000 && (p.running || i === 0); i++) p.frame(100);
  assert.equal(p.overlay.alive, 0, 'the splats are gone');
  assert.deepEqual(p.shown(), ['animater-lens-blood', 'animater-lens-blood-glint'], 'the lingering tunnel is still drawn on them');
  p.overlay.linger(0);
  assert.deepEqual(p.shown(), [], 'nothing left to show');
});

test('A17: no stains left, no stain canvas', () => {
  const p = lensPage();
  p.overlay.stains([{ splat: { x: 1, y: 1, r: 4, seed: 1 }, bornAt: 0, fadeAt: Infinity }]);
  assert.deepEqual(p.shown(), ['animater-lens-stains']);
  p.overlay.stains([]);
  assert.deepEqual(p.shown(), []);
  p.overlay.stains([{ splat: { x: 2, y: 2, r: 4, seed: 2 }, bornAt: 0, fadeAt: Infinity }]);
  assert.deepEqual(p.shown(), ['animater-lens-stains'], 'a new stain lays one down again');
});
