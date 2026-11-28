// How a boss arrives follows how it moves: each mode its own entrance, its energy colouring the lights. Pure timelines
// ported from the approved mock (tools/fx-gallery/boss-presence-mock.html arrival()); everything they touch comes in on ctx.
// arrivalTimeline(mode, ctx) -> { dur, reveal, events: [[at, fn]] sorted by at, tick(t, dt) }; the runtime fires the events.
import { arrivalLight, walkPlan } from './boss-presence-model.mjs';
import { flyoverCall, flyoverPlace, flyoverLandsAt } from '../motion/flyover.mjs';
import { WARM, ADD, lerp, seg, sm, mix, noise, unit, rnd, chance, lightAt, look, glints, alive, createDips, placeShadow } from './boss-timeline-util.mjs';

// The beat of its energy as it is revealed.
function energyBeat(ctx) {
  const { fx, R, energy: en } = ctx, { x, y } = ctx.at, r = rnd(ctx);
  if (en === 'fire') fx.plume(x, y, R * 0.8, { tint: 0x3a2c24, alpha: 0.35, n: 12, life: 3, rise: 6 });
  if (en === 'cold') fx.plume(x, y, R * 0.8, { tint: 0xe8f2ff, alpha: 0.22, n: 14, life: 3, spread: 0.3 });
  if (en === 'electricity') ctx.react('shock', 2);
  if (en === 'void') fx.plume(x, y, R, { tint: 0x0d0812, alpha: 0.5, n: 18, life: 2.6, spread: 0.4 });
  if (en === 'acid') fx.plume(x, y, R * 0.8, { tint: 0xb6cf6a, alpha: 0.24, n: 14, life: 3, rise: 7, spread: 0.3 });
  if (en === 'poison') fx.plume(x, y, R, { tint: 0x6e8a3a, alpha: 0.3, n: 18, life: 3.6, spread: 0.45 });
  if (en === 'radiant') glints(ctx, Array.from({ length: 14 }, () => { const a = r() * 6.283, d = R * (0.6 + r() * 0.5); return { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: Math.cos(a) * 20, vy: -20 - r() * 25, life: 1 + r(), color: 0xfff0c0, size: 1.3 }; }));
  if (en === 'force') { fx.ripple(x, y, R * 0.5, R * 2.4, 0.8, 0.4, 0xd8d4ff, 4); ctx.flinch(6); }
  if (en === 'sonic') { [0, 0.25, 0.5].forEach((d) => fx.ripple(x, y, R * 0.4, R * 2, 0.7, 0.3, 0xeef2ff, 3, d)); ctx.flinch(5); }
  if (en === 'psychic') ctx.react('tremble', 2);
}

// Each mode: { reveal, dur?, ev, frame(t, dt, near) -> look, light?(t, i, at) }. `near` collects moving points that dip the lights they pass.
const MODES = {
  // Walks in: it comes out of the dark a few body-lengths off and walks to its own square, a footfall under it each step
  // (dust kicked up; for the big ones a ring and the ground shaking), then plants itself. It is unhidden as it steps out,
  // so a hidden boss is seen walking; its energy's beat comes when it stops.
  walk(ctx, dips) {
    const { fx, R } = ctx, { x, y } = ctx.at, g = unit(ctx), r = rnd(ctx), p = walkPlan(ctx.weight), ev = [];
    // From where the runtime says (walkFrom: on the map, clear of walls), else the mock's line up-left.
    const from = ctx.walkFrom, run = from ? Math.hypot(from.x - x, from.y - y) : 0;
    const dist = from ? run : Math.max(R * 6, 260 * g), dir = from ? (run > 0 ? { x: (from.x - x) / run, y: (from.y - y) / run } : { x: 0, y: 0 }) : { x: -0.867, y: -0.499 };
    const side = run > 0 || !from ? { x: -dir.y, y: dir.x } : { x: 1, y: 0 };
    const away = (t) => 1 - seg(t, p.start, p.arrive), at = (t) => ({ x: x + dir.x * dist * away(t), y: y + dir.y * dist * away(t) });
    p.at.forEach((t, i) => {
      ev.push([t, () => {
        const b = at(t), s = i % 2 ? 1 : -1, fx0 = b.x + side.x * R * 0.4 * s, fy0 = b.y + side.y * R * 0.4 * s;
        if (p.heavy) { fx.dustRing(fx0, fy0, R * 0.9, p.huge ? 1.2 : 0.9); ctx.kick(p.huge ? 6 : 3.5, 0.35); ctx.flinch(p.huge ? 7 : 4); dips.all(0.18); }
        // A lighter one's dust, darker and stronger than the mock's so it reads on a painted floor, and a faint footprint.
        else { for (let k = 0; k < 3; k++) { const a = r() * 6.283; fx.puff({ x: fx0, y: fy0, vx: Math.cos(a) * R * 0.6, vy: Math.sin(a) * R * 0.6, size: R * 0.4, grow: 2, life: 1.1, alpha: 0.55, tint: 0x8a7a60, drag: 2.2, layer: 'dust' }); } fx.stain(fx0, fy0, R * 0.3, 0.25, 0x2a2016); }
      }]);
    });
    ev.push([p.arrive, () => { fx.dustRing(x, y, R * 1.1, p.huge ? 1.5 : p.heavy ? 1.1 : 0.7); if (p.heavy) { ctx.kick(p.huge ? 9 : 5, 0.45); ctx.flinch(p.huge ? 10 : 6); } else ctx.flinch(3); }]);
    return { reveal: p.arrive, unhide: p.start, dur: p.arrive + 2.6, ev, frame: (t) => {
      const b = at(t), phase = (t - p.start) / p.gap, walking = t > p.start && t < p.arrive, out = sm(seg(t, p.start, p.start + 0.7));
      return { alpha: out, dx: b.x - x, dy: b.y - y, scale: walking ? 1 + 0.035 * Math.abs(Math.sin(Math.PI * phase)) : 1, rotation: walking ? Math.sin(Math.PI * phase) * 0.03 : 0,
        bright: lerp(0.6, 1, sm(seg(t, p.start, p.arrive))), sat: lerp(0.4, 1, sm(seg(t, p.start, p.arrive))) };
    } };
  },
  // The flyover engine draws its shadow, its gust and its wings; this adds the dust it drags low and the downdraft as it lands.
  fly(ctx, dips) {
    const { fx, R } = ctx, { x, y } = ctx.at, r = rnd(ctx), grid = Number(ctx.grid) > 0 ? ctx.grid : null;
    const ask = { pass: 'land', x, y, squares: grid ? (R * 2) / grid : 3 }, call = flyoverCall(ask);
    const opts = { grid: grid ?? 100, reach: Number(ctx.reach) > 0 ? ctx.reach : 2000 }, reveal = flyoverLandsAt(call, opts);
    let nextPuff = 0;
    const ev = [[0, () => ctx.flyover(ask)], [reveal, () => { fx.dustRing(x, y, R * 1.5, 1.7); ctx.kick(6, 0.4); ctx.flinch(11); dips.all(0.18); }]];
    return { reveal, unhide: Math.max(0, reveal - 0.3), ev, frame(t, dt, near) {
      if (t < reveal) {
        const p = flyoverPlace(call, t, opts); near.push({ x: p.x, y: p.y, r: R * 1.8 });
        if (p.down > 0 && t >= nextPuff) { nextPuff = t + 1 / 30; fx.puff({ x: p.x + (r() * 2 - 1) * R, y: p.y + (r() * 2 - 1) * R * 0.6, vx: Math.cos(p.heading) * R * 3.2, vy: Math.sin(p.heading) * R * 3.2, size: R * 0.55, grow: 2, life: 1.4, alpha: 0.18, tint: 0x9c8d76, drag: 1.5, layer: 'dust' }); }
      }
      const rv = sm(seg(t, reveal - 0.3, reveal + 0.1)); return { alpha: rv, scale: lerp(1.2, 1, rv) };
    } };
  },
  burrow(ctx) {
    const { fx, R } = ctx, { x, y } = ctx.at, r = rnd(ctx), g = unit(ctx), from = { x: x - 100 * g, y: y + 275 * g };
    let nextPuff = 0, nextRumble = 0;
    const ev = [[3.0, () => { fx.plume(x, y, R * 1.1, { tint: 0x6b5a45, alpha: 0.55, n: 32, life: 3, spread: 0.9 }); fx.dustRing(x, y, R * 1.2, 1.6); ctx.kick(9, 0.5); ctx.flinch(10); fx.stain(x, y, R * 2.6, 0.6, 0x0c0806); }]];
    return { reveal: 3.1, unhide: 3.0, ev, frame(t, dt, near) {
      if (t >= 0.7 && t < 3.0) {
        const k = sm(seg(t, 0.7, 3.0)), px = lerp(from.x, x, k) + Math.sin(k * 9) * 14 * g, py = lerp(from.y, y, k);
        if (t >= nextPuff) { nextPuff = t + 0.08; const a = r() * 6.283; fx.puff({ x: px, y: py, vx: Math.cos(a) * R * 0.5, vy: Math.sin(a) * R * 0.5, size: R * 0.5, grow: 2.2, life: 2, alpha: 0.62, tint: 0xb3a185, drag: 2.4, layer: 'dust' }); fx.stain(px, py, R * 0.7, 0.4, 0x140d08); }
        near.push({ x: px, y: py, r: R * 1.6 });
        if (t >= nextRumble) { nextRumble = t + 0.16; ctx.kick(1.6 + 2 * k, 0.2); }
      }
      const rv = sm(seg(t, 3.0, 3.8)); return { alpha: rv, scale: lerp(0.6, 1, rv), bright: lerp(0.5, 1, rv), sat: lerp(0.5, 1, rv) };
    } };
  },
  // Surfaces from the water, then wades out to its own square.
  swim(ctx) {
    const { fx, R } = ctx, { x, y } = ctx.at, r = rnd(ctx), W = ctx.water ?? ctx.at, sh = fx.shadow(ctx.texture);
    let nextRing = 0.6, nextDrip = 0;
    const ev = [
      // A thin blue-grey spray, not a white cloud: with the brightness boost it washed the creature out (live run 3).
      [3.0, () => { fx.plume(W.x, W.y, R * 0.9, { tint: 0xcfe0ec, alpha: 0.3, n: 26, life: 2, spread: 0.9 }); fx.ripple(W.x, W.y, R * 0.5, R * 2.4, 1.8, 0.5, 0xffffff, 3); ctx.kick(4, 0.3); ctx.flinch(4); }],
      [5.3, () => { fx.dustRing(x, y, R * 0.8, 0.8); ctx.kick(3, 0.25); }],
    ];
    return { reveal: 3.0, dur: 6.8, ev, frame(t) {
      if (t >= nextRing && t < 3) { nextRing = t + 0.32; fx.ripple(W.x + (r() * 2 - 1) * R * 0.3, W.y + (r() * 2 - 1) * R * 0.2, R * 0.15, R * lerp(0.9, 1.8, seg(t, 0.6, 3))); }
      placeShadow(sh, { x: W.x, y: W.y, rotation: 0.3, size: R * 2 * 1.1, blur: 7, alpha: 0.6 * sm(seg(t, 0.6, 2.6)) * (1 - seg(t, 2.9, 3.2)) });
      const up = sm(seg(t, 3.0, 3.4)), go = sm(seg(t, 3.8, 5.3)), dx = lerp(W.x - x, 0, go), dy = lerp(W.y - y, 0, go);
      if (t > 3.8 && t < 5.3 && t >= nextDrip) { nextDrip = t + 0.14; const bx = x + dx, by = y + dy; fx.puff({ x: bx + (r() * 2 - 1) * R * 0.5, y: by + (r() * 2 - 1) * R * 0.5, size: R * 0.35, grow: 1.6, life: 1.2, alpha: 0.25, tint: 0xcfe4f2, drag: 2 }); fx.stain(bx, by, R * 0.6, 0.12, 0x1a2630); }
      return { alpha: up, dx, dy, bright: lerp(1.08, 1, seg(t, 3.2, 5.5)), sat: 1, tint: [0.75, 0.85, 0.95], amount: 0.2 * (1 - seg(t, 3.2, 5.5)) };
    } };
  },
  // Drops from above: its shadow wanders and tightens, then it lands.
  climb(ctx, dips) {
    const { fx, R } = ctx, { x, y } = ctx.at, r = rnd(ctx), sh = fx.shadow(ctx.texture);
    let nextSift = 0.3;
    const ev = [[2.95, () => { fx.dustRing(x, y, R * 1.2, 1.5); ctx.kick(8, 0.45); ctx.flinch(9); dips.all(0.18); }]];
    return { reveal: 2.95, unhide: 2.6, ev, frame(t) {
      if (t >= nextSift && t < 2.7) { nextSift = t + 0.16; const a = r() * 6.283, d = R * 1.8 * Math.sqrt(r()); fx.puff({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, size: R * 0.5, grow: 1.7, life: 1.6, alpha: 0.28, tint: 0xb8aa92, drag: 1, layer: 'dust' }); }
      const k = sm(seg(t, 0.4, 2.6)), wan = 1 - k;
      // Darker, larger at first and sharper than the mock's, so it reads on a dark, hushed map (live run 3).
      placeShadow(sh, { x: x + Math.sin(t * 1.7) * R * 0.9 * wan, y: y + Math.cos(t * 1.3) * R * 0.6 * wan, rotation: t * 0.4 * wan, size: R * 2 * lerp(2.3, 1.15, k) * (t > 2.6 ? lerp(1.15, 1, seg(t, 2.6, 2.95)) / 1.15 : 1), blur: lerp(10, 2, k), alpha: lerp(0.5, 0.9, k) * sm(seg(t, 0, 0.4)) * (1 - seg(t, 2.9, 3.1)) });
      const f = seg(t, 2.6, 2.95); return { alpha: f > 0 ? 1 : 0, scale: lerp(1.35, 1, f * f) };
    } };
  },
  // Seeps through a wall: the lights fail outward from the wall, it glides in pale and translucent, then turns solid.
  incorporeal(ctx) {
    // Its wall (ctx.wall: the nearest real wall near it); with none it drifts in from about four squares off, and the
    // lights fail around it instead of outward from a wall.
    const { fx, R } = ctx, { x, y } = ctx.at, r = rnd(ctx), g = unit(ctx), W = ctx.wall ?? { x: x - 370 * g, y: y - 38 * g }, from = ctx.wall ?? ctx.at;
    const run = Math.hypot(x - W.x, y - W.y) || 1, drift = { x: ((x - W.x) / run) * 30 * g, y: ((y - W.y) / run) * 30 * g };
    let nextMist = 0.3, glow = null, glowMade = false;
    return { reveal: 3.4, unhide: 1.0, dur: 6, ev: [],
      light(t, i, p) { const at = 0.3 + (Math.hypot(p.x - from.x, p.y - from.y) / (700 * g)) * 1.6, out = sm(seg(t, at, at + 0.5)) * (1 - sm(seg(t, 3.6, 5.4))); return { mul: 1 - 0.88 * out, color: mix(WARM, [170, 190, 220], out), out: false }; },
      frame(t) {
        if (t >= nextMist && t < 3.6) { nextMist = t + 0.12; const k = seg(t, 0.3, 3.4), mx = lerp(W.x, x, k * 0.9), my = lerp(W.y, y, k * 0.9); fx.puff({ x: mx + (r() * 2 - 1) * R * 0.4, y: my + (r() * 2 - 1) * R * 0.4, vx: drift.x, vy: drift.y, size: R * 0.7, grow: 2, life: 2.4, alpha: 0.22, tint: 0x4a5a6c, drag: 0.6 }); }
        const gl = sm(seg(t, 1.0, 3.4)), solid = sm(seg(t, 3.4, 4.4)), dx = lerp(W.x - x, 0, gl), dy = lerp(W.y - y, 0, gl);
        if (!glowMade) { glowMade = true; glow = fx.stain(x + dx, y + dy, R * 4, 0, 0x9fc4ff); if (glow) glow.blendMode = ADD; }
        if (alive(glow)) { glow.position?.set?.(x + dx, y + dy); glow.width = glow.height = R * 4; glow.alpha = (t < 1 ? 0 : 0.3 * seg(t, 1, 1.6)) * (1 - 0.7 * solid) * (1 + 0.15 * noise(t * 2, 3)); }
        return { alpha: t < 1 ? 0 : lerp(0.42, 1, solid) * (t < 1.4 ? seg(t, 1, 1.4) : 1), dx, dy, rotation: Math.sin(t * 2.3) * 0.06 * (1 - solid), bright: lerp(1.35, 1, solid), sat: lerp(0.15, 1, solid), tint: [0.75, 0.85, 1], amount: 0.45 * (1 - solid) };
      } };
  },
  // Blinks in: the lights stutter, cut out for a beat, and when they come back it is simply there.
  teleport(ctx) {
    const { fx, R } = ctx, { x, y } = ctx.at;
    const ev = [[1.6, () => { fx.dustRing(x, y, R * 0.8, 0.7); fx.ripple(x, y, R * 0.6, R * 2.2, 1.1, 0.25, 0xfff2dc, 3); ctx.kick(2.5, 0.25); ctx.flinch(5); }]];
    return { reveal: 1.6, dur: 4.2, ev,
      light(t, i) {
        const cut = t >= 1.2 && t < 1.6; let m = 1;
        if (t < 1.2) { const k = seg(t, 0.2, 1.2); m = Math.sin(t * (18 + 12 * k) + i * 2.1) > 0.55 - 0.9 * k ? 1 : lerp(1, 0.15, k); }
        if (cut) m = 0;
        // They come back with a gentle glow, gone within a second (x1.35 washed the boss's art pale: live run 3).
        if (t >= 1.6) m = 1 + 0.15 * (1 - seg(t, 1.6, 2.6));
        return { mul: m, color: WARM, out: cut };
      },
      frame: (t) => ({ alpha: t >= 1.6 ? 1 : 0 }) };
  },
  // Awakens: it was part of the room all along, grey and still; dust sheds off it and colour floods back.
  dormant(ctx) {
    const { fx, R } = ctx, { x, y } = ctx.at, r = rnd(ctx);
    let nextShed = 0.4, nextTremor = 0.4, rot = 0;
    const ev = [[2.4, () => { fx.dustRing(x, y, R, 1.1); ctx.kick(4, 0.35); ctx.flinch(5); }]];
    return { reveal: 2.6, unhide: 0, dur: 5, ev, frame(t) {
      const wake = sm(seg(t, 2.2, 3.1));
      if (t >= nextTremor && t < 2.3) { nextTremor = t + lerp(0.6, 0.18, seg(t, 0.4, 2.3)); ctx.kick(0.8 + 2 * seg(t, 0.4, 2.3), 0.15); rot = (r() * 2 - 1) * 0.012; }
      if (t >= nextShed && t < 3) { nextShed = t + lerp(0.3, 0.07, seg(t, 0.4, 2.4)); const a = r() * 6.283; fx.puff({ x: x + Math.cos(a) * R * 0.75, y: y + Math.sin(a) * R * 0.75, vx: Math.cos(a) * R * 0.25, vy: Math.sin(a) * R * 0.25, size: R * 0.35, grow: 2, life: 1.5, alpha: 0.35, tint: 0xb8b2a6, drag: 1.5, layer: 'dust' }); }
      if (t > 3.1) rot = 0;
      return { alpha: 1, rotation: rot, bright: lerp(0.72, 1, wake) + 0.08 * Math.sin(seg(t, 2.2, 3.1) * Math.PI), sat: wake, tint: [0.62, 0.6, 0.56], amount: 0.5 * (1 - wake) };
    } };
  },
  // Seeps up: a wet stain spreads from a crack in the floor and heaps up into it.
  amorphous(ctx) {
    const { fx, R } = ctx, { x, y } = ctx.at, r = rnd(ctx);
    let pool = null, rim = null, sheen = null, gloss = [], made = false;
    const glowing = (tint, shape) => { const s = fx.stain(x, y, 1, 0, tint, shape); if (s) s.blendMode = ADD; return s; };
    return { reveal: 2.6, unhide: 2.0, dur: 5.2, ev: [], frame(t, dt) {
      // The pool is a puddle with a defined edge and a thin glossy rim (a soft stain read as a vignette: live run 3).
      if (!made) { made = true; pool = fx.stain(x, y, 1, 0, 0x0b0907, 'pool'); rim = glowing(0xd8e0c8, 'rim'); sheen = glowing(0xffb070); gloss = [0, 1, 2].map((i) => glowing(i ? 0xffc890 : 0xd8e0c8)); }
      const sp = sm(seg(t, 0.3, 2.4)), fade = 1 - 0.35 * seg(t, 3.2, 5);
      if (alive(pool)) { pool.width = pool.height = R * 3.4 * sp + 1; pool.alpha = 0.92 * seg(t, 0.3, 0.8) * fade; }
      if (alive(rim)) { rim.width = rim.height = R * 3.4 * sp + 1; rim.alpha = 0.28 * seg(t, 0.3, 0.8) * fade; }
      if (alive(sheen)) { sheen.position?.set?.(x + Math.sin(t * 1.3) * R * 0.3, y + Math.cos(t * 1.1) * R * 0.25); sheen.width = sheen.height = R * 2 * sp; sheen.alpha = 0.22 * sp * (1 + 0.3 * Math.sin(t * 3)); }
      gloss.forEach((s, i) => { if (!alive(s)) return; s.position?.set?.(x + Math.cos(t * 0.7 + i * 2.1) * R * 0.7 * sp, y + Math.sin(t * 0.9 + i * 2.1) * R * 0.5 * sp); s.width = R * 0.9 * sp; s.height = R * 0.35 * sp; s.rotation = t * 0.3 + i; s.alpha = 0.45 * sp; });
      if (t > 0.6 && t < 2.6 && chance(ctx, 0.25, dt)) { const a = r() * 6.283, d = R * 1.2 * sp * r(); fx.ripple(x + Math.cos(a) * d, y + Math.sin(a) * d, 2, R * 0.25, 0.6, 0.35, 0xa9b894, 1.5); }
      const up = sm(seg(t, 2.0, 3.2)), wob = Math.sin(t * 9) * 0.06 * (1 - seg(t, 3, 3.8));
      return { alpha: up, scaleX: lerp(0.5, 1, up) * (1 + wob), scaleY: lerp(0.35, 1, up) * (1 - wob), bright: lerp(0.45, 1, up), sat: lerp(0.5, 1, up) };
    } };
  },
  // Gathers: dark streams pour in from the edges and pull together into one mass.
  swarm(ctx) {
    const { fx, R } = ctx, { x, y } = ctx.at, r = rnd(ctx), g = unit(ctx);
    const edges = Array.isArray(ctx.edges) && ctx.edges.length >= 4 ? ctx.edges.slice(0, 4) : [[-460, -180], [620, -210], [600, 340], [-280, 360]].map(([ox, oy]) => ({ x: x + ox * g, y: y + oy * g }));
    const ctrl = edges.map((s) => ({ x: lerp(s.x, x, 0.5) + (r() * 2 - 1) * 160 * g, y: lerp(s.y, y, 0.5) + (r() * 2 - 1) * 120 * g }));
    let nextEmit = 0.3;
    return { reveal: 3.1, unhide: 2.9, dur: 5.6, ev: [], frame(t, dt, near) {
      // Denser (two puffs a stream each beat, whatever the frame rate), larger, darker and stronger than the mock's
      // streams, so they read on a darkened map (live run 3); a shorter life keeps them under the kit's puff cap.
      if (t >= nextEmit && t < 3.0) {
        nextEmit = t + 0.05;
        edges.forEach((s, i) => {
          const k = sm(seg(t, 0.3 + i * 0.15, 2.8 + i * 0.05)); if (k <= 0 || k >= 1) return;
          const u = 1 - k, px = u * u * s.x + 2 * u * k * ctrl[i].x + k * k * x, py = u * u * s.y + 2 * u * k * ctrl[i].y + k * k * y;
          // A dark core that lives long enough to hold its strength (a puff fades from a third of its life), and a faint
          // lighter dust fringe around it: dark smoke alone has no edge on a dark map (live run 4).
          const jx = (r() * 2 - 1) * R * 0.3, jy = (r() * 2 - 1) * R * 0.3;
          fx.puff({ x: px + jx, y: py + jy, vx: (x - px) * 0.3, vy: (y - py) * 0.3, size: R * 1.15, grow: 1.5, life: 1.7, alpha: 0.78, tint: 0x2e2822, drag: 1.2 });
          fx.puff({ x: px - jx, y: py - jy, vx: (x - px) * 0.3, vy: (y - py) * 0.3, size: R * 1.5, grow: 1.7, life: 1.4, alpha: 0.22, tint: 0x9a8b76, drag: 1.2, layer: 'dust' });
          near.push({ x: px, y: py, r: R * 1.4 });
        });
      }
      if (t >= 2.3 && t < 3.4 && chance(ctx, 0.6, dt)) { const a = r() * 6.283, d = R * (0.5 + r() * 0.5); fx.puff({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: -Math.sin(a) * R * 1.4, vy: Math.cos(a) * R * 1.4, size: R * 0.65, grow: 1.4, life: 0.9, alpha: 0.4, tint: 0x5e544a, drag: 2 }); }
      const rv = sm(seg(t, 2.9, 3.6)); return { alpha: rv, rotation: (1 - rv) * 1.2 };
    } };
  },
};

export function arrivalTimeline(mode, ctx) {
  const dips = createDips(), m = (MODES[mode] ?? MODES.walk)(ctx, dips), en = ctx.energy ?? 'none';
  const reveal = m.reveal, dur = m.dur || reveal + 3.2, unhide = m.unhide ?? reveal;
  // Stable sort: the boss is unhidden first, then the mode's beat, then its energy's. It is unhidden (`unhide`) the moment
  // any of it shows, often before the reveal (a walker stepping out, a ghost gliding in, a statue that was there all along),
  // so a hidden boss is seen arriving whole.
  const events = [[unhide, () => ctx.unhide()], ...m.ev, [reveal, () => energyBeat(ctx)]].sort((a, b) => a[0] - b[0]);
  return { dur, reveal, unhide, events, tick(t, dt = 0) {
    const near = [], state = m.frame(t, dt, near);
    // The room hushes as it comes and breathes out after.
    const hush = sm(seg(t, 0, 1.2)) * (1 - sm(seg(t, reveal + 0.4, reveal + 2.6)));
    ctx.lightsFor((i, s) => {
      const p = lightAt(s);
      if (m.light) return m.light(t, i, p);
      for (const n of near) if (Math.hypot(p.x - n.x, p.y - n.y) < n.r) dips.near(i, 0.18);
      let { mul, color } = arrivalLight(en, t, hush, i, reveal); const d = dips.get(i);
      if (d > 0) mul *= lerp(1, 0.45, d / 0.18);
      return { mul: Math.max(0, mul), color, out: false };
    });
    look(ctx, state);
    dips.step(dt);
  } };
}
