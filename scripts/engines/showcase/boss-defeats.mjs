// A boss's death follows the killing blow: each energy its own blast and room light, the three physical kinds their own
// fall, with blood for slashing and piercing. Pure timelines ported from the approved mock
// (tools/fx-gallery/boss-presence-mock.html defeat()); everything they touch comes in on ctx.
// defeatTimeline(kind, ctx) -> { dur, events: [[at, fn]] sorted by at, tick(t, dt) }; the runtime fires the events.
import { defeatLight, KILL_KINDS } from './boss-presence-model.mjs';
import { WARM, LOOK, lerp, seg, sm, unit, rnd, chance, lightAt, look, glints, createDips, alive } from './boss-timeline-util.mjs';

const PHYSICAL = new Set(['slashing', 'piercing', 'bludgeoning']);
// Kinds whose own fall already turns or slumps the body; the rest topple a little when heavy.
const OWN_FALL = new Set(['force', 'poison', 'psychic', 'slashing', 'piercing', 'bludgeoning', 'acid', 'radiant']);
const DUR = 6;

export function defeatTimeline(kind, ctx) {
  const k = KILL_KINDS.includes(kind) ? kind : 'bludgeoning', { fx, R } = ctx, { x, y } = ctx.at, r = rnd(ctx), g = unit(ctx);
  const w = Number(ctx.weight) || 1, heavy = w >= 4, phys = PHYSICAL.has(k), blood = ctx.blood ?? 0x5a0606, dips = createDips(), popped = new Set();
  let pool = null, grow = null;
  const burst = (n, make) => glints(ctx, Array.from({ length: n }, make));
  const bloodPool = (size, at) => { pool = fx.stain(x, y, 1, 0, blood); grow = { size, at }; };
  // A spray of blood: elongated splashes along a path (an arc for a cut, a line behind it for a thrust).
  const spray = (points) => points.forEach(([px, py, rot, len]) => { const s = fx.stain(px, py, 1, 0, blood); if (!alive(s)) return; s.width = R * len; s.height = R * len * 0.32; s.rotation = rot; s.alpha = 0.85; });
  const ev = [[0, () => { ctx.kick(phys ? 4 : 3, 0.25); if (phys) dips.all(0.18); }]];
  if (!phys) ev.push([0, () => ctx.blast(k, R * 1.5)]);
  if (k === 'fire') ev.push([0.1, () => ctx.react('burn', 4)], [2.4, () => fx.plume(x, y, R * 0.9, { tint: 0x4a4540, alpha: 0.35, n: 24, life: 3.6, rise: 10, spread: 0.25 })]);
  if (k === 'cold') ev.push([1.8, () => {
    ctx.kick(5, 0.35);
    burst(28, () => { const a = r() * 6.283, v = 40 + r() * 120; return { x: x + Math.cos(a) * R * 0.4, y: y + Math.sin(a) * R * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3 + r() * 0.5, color: 0xe2f0ff, size: 0.7 + r() * 0.9 }; });
    fx.plume(x, y, R * 0.8, { tint: 0xf0f6ff, alpha: 0.25, n: 16, life: 2.4, spread: 0.6 });
  }]);
  if (k === 'electricity') ev.push([0.05, () => ctx.react('shock', 2.6)], [2.3, () => fx.plume(x, y, R * 0.8, { tint: 0x55524d, alpha: 0.35, n: 20, life: 3.4, rise: 9, spread: 0.25 })]);
  if (k === 'void') ev.push([0.1, () => ctx.react('tremble', 3)], [0.3, () => fx.plume(x, y, R, { tint: 0x0d0812, alpha: 0.55, n: 26, life: 3, spread: 0.5 })]);
  // acid: it melts down into a hissing, pitted stain
  if (k === 'acid') ev.push([0.4, () => { pool = fx.stain(x, y, 1, 0, 0x1a2408); }], [0.6, () => fx.plume(x, y, R * 0.8, { tint: 0xb6cf6a, alpha: 0.28, n: 22, life: 3.2, rise: 8, spread: 0.3 })], [2.2, () => fx.plume(x, y, R * 0.7, { tint: 0x9ab858, alpha: 0.22, n: 16, life: 3, rise: 8, spread: 0.3 })]);
  // poison: it sways, chokes and collapses in a low green haze that lingers
  if (k === 'poison') ev.push([0.3, () => fx.plume(x, y, R * 1.1, { tint: 0x6e8a3a, alpha: 0.34, n: 26, life: 4.5, spread: 0.5 })], [2.2, () => { fx.dustRing(x, y, R * 0.7, 0.6); ctx.kick(3, 0.25); }]);
  // radiant: it burns away into light that rises
  if (k === 'radiant') ev.push([1.2, () => burst(22, () => { const a = r() * 6.283, d = r() * R * 0.6; return { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: (r() * 2 - 1) * 12, vy: -30 - r() * 40, life: 1.2 + r(), color: 0xfff0c0, size: 1.2 + r() }; })]);
  // force: one blow that throws it back and drops it
  if (k === 'force') ev.push([0, () => { fx.ripple(x, y, R * 0.3, R * 2.6, 0.7, 0.4, 0xd8d4ff, 4); ctx.kick(9, 0.45); ctx.flinch(9); fx.dustRing(x, y, R * 1.2, 1.4); }]);
  // sonic: it shakes apart in pulses, the room shuddering with it
  if (k === 'sonic') { [0, 0.35, 0.7, 1.05, 1.4].forEach((at) => ev.push([at, () => { fx.ripple(x, y, R * 0.4, R * 2.2, 0.8, 0.32, 0xeef2ff, 3); ctx.kick(3.5, 0.2); ctx.flinch(4); }])); ev.push([1.6, () => fx.dustRing(x, y, R, 1)]); }
  // psychic: the mind goes first; the body is left, limp
  if (k === 'psychic') ev.push([0.1, () => ctx.react('tremble', 2.4)]);
  if (k === 'slashing') ev.push([0.05, () => { ctx.kick(4, 0.2); spray(Array.from({ length: 7 }, (_, i) => { const a = -0.9 + i * 0.3, d = R * (1.0 + 0.12 * i); return [x + Math.cos(a) * d, y + Math.sin(a) * d, a + Math.PI / 2, 0.5 - 0.04 * i]; })); }], [0.5, () => bloodPool(R * 3.2, 0.5)], [1.0, () => fx.dustRing(x, y, R * 0.8, 0.6)]);
  if (k === 'piercing') ev.push([0.05, () => { ctx.kick(3, 0.2); spray(Array.from({ length: 5 }, (_, i) => [x - R * (0.95 + 0.28 * i), y + R * 0.05 * (i % 2 ? 1 : -1), 0, 0.42 - 0.05 * i])); }], [0.9, () => bloodPool(R * 2.6, 0.9)], [1.4, () => fx.dustRing(x, y, R * 0.7, 0.5)]);
  if (k === 'bludgeoning') ev.push([0.05, () => { ctx.kick(7, 0.35); ctx.flinch(6); fx.dustRing(x, y, R * 0.9, 1); }], [1.0, () => { fx.dustRing(x, y, R * 1.1, 1.2); ctx.kick(5, 0.3); }]);
  if (heavy) ev.push([1.25, () => { fx.dustRing(x, y, R * 1.2, 1.5); ctx.kick(w >= 5 ? 10 : 7, 0.5); ctx.flinch(w >= 5 ? 9 : 6); }]);
  const events = ev.sort((a, b) => a[0] - b[0]);

  function lights(t) {
    ctx.lightsFor((i, s) => {
      const p = lightAt(s);
      if (phys) return { mul: dips.get(i) > 0 ? 0.6 : 1, color: WARM, out: false };
      // The void wave was timed in the mock's pixels; distances go in at that scale.
      const L = defeatLight(k, t, i, Math.hypot(p.x - x, p.y - y) / g);
      // A light that pops throws a few sparks, once.
      if (L.out && !popped.has(i)) { popped.add(i); burst(6, () => { const a = r() * 6.283, v = 30 + r() * 90; return { x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.25 + r() * 0.4, color: 0xdfe8ff, size: 1.2 }; }); }
      return L;
    });
  }
  function grows(t, dt) {
    if (!alive(pool)) return;
    if (grow) { const p = sm(seg(t, grow.at, grow.at + 2.5)); pool.width = pool.height = grow.size * p + 1; pool.alpha = 0.75 * Math.min(1, p * 3); return; }
    const p = sm(seg(t, 0.4, 3)); pool.width = pool.height = R * 2.6 * p + 1; pool.alpha = 0.7 * Math.min(1, p * 3);
    if (t > 0.6 && t < 4 && chance(ctx, 0.3, dt)) { const a = r() * 6.283, d = R * 1.1 * p * r(); fx.ripple(x + Math.cos(a) * d, y + Math.sin(a) * d, 2, R * 0.2, 0.5, 0.4, 0xd6f08a, 1.5); }
  }
  function body(t, dt) {
    const s = {}, jitter = (on, a) => { s.dx = on ? (r() * 2 - 1) * a * g : 0; s.dy = on ? (r() * 2 - 1) * a * g : 0; };
    if (k === 'fire') { const h = sm(seg(t, 0, 1.4)), c = sm(seg(t, 1.4, 3.4)); Object.assign(s, { bright: lerp(1 + 0.4 * h, 0.2, c), sat: lerp(1 + 0.6 * h, 0, c), tint: [1, 0.5, 0.15], amount: 0.35 * h * (1 - c), alpha: 1 - sm(seg(t, 3, 4.6)) }); }
    if (k === 'cold') { const f = sm(seg(t, 0, 1.5)); Object.assign(s, { bright: 1 + 0.25 * f, sat: 1 - 0.8 * f, tint: [0.8, 0.9, 1], amount: 0.45 * f, alpha: t < 1.8 ? 1 : 1 - seg(t, 1.8, 1.95) }); }
    if (k === 'electricity') { const on = t > 0.05 && t < 2.4, d = sm(seg(t, 1, 2.6)); jitter(on, 3); Object.assign(s, { bright: on && r() < 0.2 ? 1.8 : lerp(1, 0.42, d), sat: 1 - 0.75 * d }); }
    if (k === 'void') { const d = sm(seg(t, 0.2, 2.4)); Object.assign(s, { bright: lerp(1, 0.2, d), sat: 1 - d, alpha: 1 - sm(seg(t, 1.2, 3.4)) }); }
    if (k === 'acid') { const m = sm(seg(t, 0.3, 3.6)); Object.assign(s, { bright: lerp(1, 0.45, m), sat: 1 - 0.5 * m, tint: [0.55, 0.75, 0.2], amount: 0.4 * sm(seg(t, 0, 1)) * (1 - 0.5 * m), scaleX: 1 + 0.08 * m, scaleY: 1 - 0.45 * m, alpha: 1 - sm(seg(t, 2.8, 4.4)) }); }
    if (k === 'poison') { const d = sm(seg(t, 0.4, 2.2)); Object.assign(s, { rotation: t < 2.2 ? Math.sin(t * 3.2) * 0.08 * seg(t, 0.3, 1) : 0.16 * sm(seg(t, 2.0, 2.4)), bright: lerp(1, 0.6, d), sat: 1 - 0.55 * d, tint: [0.5, 0.65, 0.35], amount: 0.3 * d }); }
    if (k === 'radiant') { const gl = sm(seg(t, 0, 1.4)), u = sm(seg(t, 1.4, 3.6)); Object.assign(s, { bright: 1 + 1.1 * gl, sat: 1 - 0.6 * gl, tint: [1, 0.95, 0.8], amount: 0.5 * gl, alpha: 1 - u, dy: -R * 0.25 * u }); }
    if (k === 'force') {
      const p = sm(seg(t, 0, 0.45)), q = sm(seg(t, 0.5, 2));
      Object.assign(s, { dx: R * 0.7 * p, dy: -R * 0.2 * p, rotation: 0.25 * sm(seg(t, 0.3, 0.9)), bright: lerp(1, 0.6, q), sat: 1 - 0.5 * q });
      // It scuffs the floor as it is thrown.
      if (t < 0.5 && chance(ctx, 0.6, dt)) fx.stain(x + s.dx, y + s.dy, R * 0.9, 0.25, 0x1a120c);
    }
    if (k === 'sonic') { const d = sm(seg(t, 1, 2.4)); jitter(t < 1.6, 4); Object.assign(s, { rotation: 0.14 * sm(seg(t, 1.5, 2)), bright: lerp(1, 0.55, d), sat: 1 - 0.5 * d }); }
    if (k === 'psychic') { const d = sm(seg(t, 1.8, 3)); Object.assign(s, { rotation: 0.1 * d, bright: lerp(1, 0.6, d), sat: 1 - 0.7 * d, tint: [0.85, 0.6, 0.9], amount: 0.25 * (1 - d) * seg(t, 0, 0.5) }); }
    if (k === 'slashing') { const d = sm(seg(t, 0.3, 1.6)); Object.assign(s, { rotation: 0.18 * sm(seg(t, 0.2, 0.8)), bright: lerp(1, 0.55, d), sat: 1 - 0.55 * d }); }
    if (k === 'piercing') { const s1 = sm(seg(t, 0, 0.3)) * (1 - sm(seg(t, 0.3, 0.9))), d = sm(seg(t, 0.6, 1.8)); Object.assign(s, { dx: -R * 0.08 * s1, scale: 1 - 0.05 * d, rotation: -0.1 * sm(seg(t, 0.7, 1.3)), bright: lerp(1, 0.55, d), sat: 1 - 0.55 * d }); }
    if (k === 'bludgeoning') { const q = sm(seg(t, 0, 0.2)) * (1 - sm(seg(t, 0.2, 0.6))), d = sm(seg(t, 0.6, 2)); Object.assign(s, { scaleX: 1 + 0.08 * q, scaleY: 1 - 0.1 * q, rotation: 0.15 * sm(seg(t, 0.6, 1.0)), bright: lerp(1, 0.55, d), sat: 1 - 0.55 * d }); }
    if (heavy && !OWN_FALL.has(k)) s.rotation = 0.12 * sm(seg(t, 0.6, 1.25));
    return s;
  }

  // The body stays as the blow left it (burned away, shattered, thrown, slumped) until it is healed or gone: the runtime
  // keeps this look on the token after the moment. Taken at the end, where nothing random is left to roll.
  const hold = { ...LOOK, ...body(DUR, 0) };
  return { dur: DUR, hold, events, tick(t, dt = 0) {
    lights(t);
    grows(t, dt);
    if (k === 'fire') fx.embers(t >= DUR ? 0 : sm(seg(t, 2.2, 3.2)) * lerp(1, 0.4, sm(seg(t, 3.5, 6))), { x, y, R });
    look(ctx, body(t, dt));
    dips.step(dt);
  } };
}
