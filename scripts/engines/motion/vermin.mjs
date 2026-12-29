// Life in the dark: rats scurrying along the floor, keeping out of the light and scattering from anyone who comes close,
// and bats flitting high overhead. A few small shapes, moved on the CPU (a dozen at most); nothing drawn where nobody
// looks.

import { orderAim, orderPrep, orderHandles } from './animal-orders.mjs';

const TAU = Math.PI * 2;

// How many of a kind of creature a scene has, and how big they are (pure): the scene's choice (Scene configuration â†’
// Animater) as times the usual. Anything unknown is the usual.
export const CREATURE_AMOUNTS = Object.freeze({ none: 0, few: 0.5, '': 1, more: 2, many: 3 });
// A size is a percent of the usual. Scenes saved before the sliders hold a name.
export const CREATURE_SIZES = Object.freeze({ small: 70, big: 140, huge: 180 });
export const SIZE_RANGE = Object.freeze({ min: 10, max: 300, step: 5 });
// (A number set to 0 is none; any other number is no amount word, so the usual.)
export const creatureAmount = (v) => (String(v ?? '') === '0' ? 0 : CREATURE_AMOUNTS[String(v ?? '')] ?? 1);
export const sizePercent = (v) => { const named = CREATURE_SIZES[String(v ?? '')]; if (named) return named; const n = v === '' || v === null || v === undefined ? NaN : Number(v); return Number.isFinite(n) ? Math.min(SIZE_RANGE.max, Math.max(SIZE_RANGE.min, n)) : 100; };
// How big a creature is, times the usual: its own size and the whole map's, kept to what can still be drawn.
export const creatureSize = (v, all = 100) => Math.min(4, Math.max(0.05, (sizePercent(v) / 100) * (sizePercent(all) / 100)));

// One rat's next step (pure): `rat` { x, y, angle, speed, wait }; `dt` seconds; `grid` pixels a square. `lit(x, y)` says
// how lit a spot is (0 dark – 1 bright); `near` the creatures ([{ x, y }]); `blocked(a, b)` whether a wall stands between
// two points; `random()`. Rats dart and freeze, turn away from light and walls, and flee whoever comes within two squares.
// A wall is costly to ask about, and a rat running straight asks about nearly the same line every frame. Given both
// `ahead(a, b)` (the costly part of `blocked`, and never more lenient than it) and `shut(a, b)` (its cheap part), a rat
// asks `ahead` once for half a square past its snout and runs that far on the answer, asking only `shut` each frame.
// Anything in that stretch and it asks `blocked` about its snout every frame, as it does without them.
export const RAT_CLEAR = 0.5;
// A rat further than RAT_FAR squares outside what this screen shows steps one frame in RAT_FAR_EVERY, by no more than
// RAT_FAR_STEP seconds at a time (pure: `view` { x, y, w, h } in pixels, none when the whole map is taken as seen).
export const RAT_FAR = 3, RAT_FAR_EVERY = 6, RAT_FAR_STEP = 0.25;
export const ratFar = (at, view, grid = 100) => !!view && (at.x < view.x - grid * RAT_FAR || at.y < view.y - grid * RAT_FAR || at.x > view.x + view.w + grid * RAT_FAR || at.y > view.y + view.h + grid * RAT_FAR);
export function ratStep(rat, { dt = 1 / 60, grid = 100, lit = () => 0, near = [], blocked = () => false, ahead = null, shut = null, random = Math.random } = {}) {
  const r = { ...rat };
  r.wait -= dt;
  // Told where to go, or making for a hole in the wall: it goes, and nothing on the way turns it back.
  if ((r.chasing || r.toHole) && Number.isFinite(r.tx)) return ratTold(r, { dt, grid, blocked, random });
  const threat = near.find((c) => Math.hypot(c.x - r.x, c.y - r.y) < grid * 2);
  if (threat) {
    // Its way out is chosen and kept a moment: away if it can, else along the wall, else past whoever scared it. With no way
    // at all it cowers, still. (Choosing afresh each frame shook it on the spot, turned back and forth by the wall.)
    r.flee = (r.flee ?? 0) - dt; r.fleeing = true; r.wait = 0.5;
    if (r.flee <= 0 || !r.speed) {
      r.flee = 0.35; r.speed = 0;
      const away = Math.atan2(r.y - threat.y, r.x - threat.x) + (random() - 0.5) * 0.6, side = random() < 0.5 ? -1 : 1, look = grid * 0.4;
      for (const off of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, 2.8, -2.8]) { const a = away + off * side; if (!blocked({ x: r.x, y: r.y }, { x: r.x + Math.cos(a) * look, y: r.y + Math.sin(a) * look })) { r.angle = a; r.speed = grid * 4; break; } }
    }
  } else if (r.wait <= 0) {
    r.fleeing = false;
    // Dart a little way or stop and sniff, turning as it goes.
    r.speed = r.speed > 0 && random() < 0.55 ? 0 : grid * (1.2 + 1.6 * random());
    r.angle += (random() - 0.5) * 2.2;
    r.wait = r.speed ? 0.25 + random() * 0.8 : 0.4 + random() * 1.6;
  }
  if (r.speed > 0) {
    const nx = r.x + Math.cos(r.angle) * r.speed * dt, ny = r.y + Math.sin(r.angle) * r.speed * dt;
    // Its snout a quarter square ahead of its middle: it turns before its head would go into the wall, not after.
    const snout = { x: nx + Math.cos(r.angle) * grid * 0.25, y: ny + Math.sin(r.angle) * grid * 0.25 };
    // Into the light or a wall: turn back (a fleeing rat runs through light rather than toward what scared it). Only into
    // brighter light: one caught in the light runs out of it, not round and round where it stands.
    const glare = !r.fleeing && lit(nx, ny) > 0.55 && lit(nx, ny) > lit(r.x, r.y);
    // It stops and turns, once, then sets off again in its own time (or, fleeing, chooses again at once).
    const here = { x: r.x, y: r.y }, step = r.speed * dt;
    let stopped;
    if (!ahead || !shut) stopped = blocked(here, snout);
    else if (shut(here, snout)) stopped = true;
    else if (r.clearAngle === r.angle && r.clear >= step) { r.clear -= step; stopped = false; }
    else {
      const reach = grid * RAT_CLEAR, far = { x: snout.x + Math.cos(r.angle) * reach, y: snout.y + Math.sin(r.angle) * reach };
      if (!ahead(here, far)) { r.clearAngle = r.angle; r.clear = reach; stopped = false; }
      else { r.clear = 0; stopped = blocked(here, snout); }
    }
    if (stopped || glare) { r.clear = 0; r.angle += Math.PI * (0.6 + 0.8 * random()); r.speed = 0; if (r.fleeing) r.flee = 0; else r.wait = 0.15 + random() * 0.4; }
    else { r.x = nx; r.y = ny; }
  }
  return r;
}

// A rat told where to go (pure, from ratStep): it scurries straight for the mark it was given (`tx`, `ty`, set by
// animal-orders.mjs), and where a wall stands in the way it takes the nearest way round it that is open, as a fleeing rat
// does. The light does not turn it back — it is going somewhere — and it does not stop to sniff on the way.
function ratTold(r, { dt, grid, blocked, random }) {
  const want = Math.atan2(r.ty - r.y, r.tx - r.x), look = grid * 0.4;
  r.fleeing = false; r.round ??= random() < 0.5 ? -1 : 1;
  let angle = null;
  for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.2, -2.2]) { const a = want + off * r.round; if (!blocked({ x: r.x, y: r.y }, { x: r.x + Math.cos(a) * look, y: r.y + Math.sin(a) * look })) { angle = a; break; } }
  // Hemmed in on every side: it stays where it is.
  if (angle === null) { r.speed = 0; return r; }
  r.angle = angle; r.speed = grid * 3; r.wait = 0.5;
  const step = Math.min(Math.hypot(r.tx - r.x, r.ty - r.y), r.speed * dt);
  r.x += Math.cos(angle) * step; r.y += Math.sin(angle) * step;
  return r;
}

// One bat's next moment (pure): `bat` { x, y, angle, turn, speed, wait }. It flits, its turn and pace changing every moment,
// looking a little ahead of itself; `check` false skips the looking (a wall is costly to ask about, and it cannot reach one
// in a few frames), and `blocked(a, b)` turns it away to the first way that is open. It never moves into what blocks it.
export function batStep(bat, { dt = 1 / 60, grid = 100, blocked = () => false, check = true, random = Math.random } = {}) {
  const b = { ...bat }, look = grid * 0.4;
  b.wait -= dt;
  if (b.wait <= 0) { b.wait = 0.25 + random() * 0.7; b.turn = (random() - 0.5) * 5; b.speed = grid * (1.1 + random() * 1.4); }
  // Told where to go (animal-orders.mjs): it flits as it always does, but every turn it makes is toward the mark.
  if (b.chasing && Number.isFinite(b.tx)) {
    const want = Math.atan2(b.ty - b.y, b.tx - b.x), off = Math.atan2(Math.sin(want - b.angle), Math.cos(want - b.angle));
    b.turn = Math.max(-5, Math.min(5, off * 5)); b.speed = grid * 2.2;
  }
  b.angle += b.turn * dt;
  if (check && blocked({ x: b.x, y: b.y }, { x: b.x + Math.cos(b.angle) * look, y: b.y + Math.sin(b.angle) * look })) {
    const side = random() < 0.5 ? -1 : 1;
    for (let i = 1; i <= 7; i++) { const a = b.angle + side * i * 0.9; if (!blocked({ x: b.x, y: b.y }, { x: b.x + Math.cos(a) * look, y: b.y + Math.sin(a) * look })) { b.angle = a; b.turn = -b.turn; return b; } }
    // Hemmed in on every side: it hangs where it is.
    return b;
  }
  b.x += Math.cos(b.angle) * b.speed * dt; b.y += Math.sin(b.angle) * b.speed * dt;
  return b;
}

// Where a few rats start (pure): dark spots near `spots` (candidate points, e.g. walls' ends), `count` at most.
export function ratsAt(spots = [], { count = 8, lit = () => 0, random = Math.random } = {}) {
  const dark = spots.filter((p) => lit(p.x, p.y) < 0.35);
  const out = [];
  for (let i = 0; i < count && dark.length; i++) {
    const p = dark[Math.floor(random() * dark.length)];
    out.push({ x: p.x, y: p.y, angle: random() * TAU, speed: 0, wait: random() * 2 });
  }
  return out;
}

// ---- Rat holes -------------------------------------------------------------------------------------------------------
// A rat turns at every wall, so a rat that starts in a room stays in it for as long as the scene is open. A rat hole is
// a gnawed gap at the foot of a wall: one that has been in the same room a while makes for the nearest one, slips in,
// and comes up out of a hole somewhere else on the map a few seconds later.
// How long a rat goes between errands, in seconds, and how long it is out of sight under the floor.
export const HOLE_EVERY = 12, HOLE_UNDER = [1.5, 5];

// Where the walls are gnawed through (pure): `walls` [{ x1, y1, x2, y2 }], `lit(x, y)` how lit a spot is, `share` how
// many of the long walls have a hole. Which wall, and where along it, is decided from the wall's own ends, so a scene
// has the same holes every time it is opened and nothing has to be saved on it. A hole needs the dark on at least one
// side — a gap in a wall a torch is standing against is a gap everyone would see a rat use.
export function ratHolesAt(walls = [], { grid = 100, count = 5, lit = () => 0, share = 0.4 } = {}) {
  const out = [];
  for (const w of walls ?? []) {
    if (out.length >= count) break;
    const x1 = Number(w?.x1), y1 = Number(w?.y1), x2 = Number(w?.x2), y2 = Number(w?.y2);
    if (![x1, y1, x2, y2].every(Number.isFinite)) continue;
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < grid * 1.5) continue;
    if (hash(x1 + x2, y1 + y2) > share) continue;
    const t = 0.3 + hash(x1 - y2, y1 - x2) * 0.4;
    const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
    const nx = -(y2 - y1) / len, ny = (x2 - x1) / len, off = grid * 0.4;
    if (lit(x + nx * off, y + ny * off) > 0.5 && lit(x - nx * off, y - ny * off) > 0.5) continue;
    // Two holes a step apart are one hole with a bad drawing.
    if (out.some((h) => Math.hypot(h.x - x, h.y - y) < grid * 2)) continue;
    out.push({ id: `${Math.round(x)},${Math.round(y)}`, x, y, angle: Math.atan2(y2 - y1, x2 - x1), nx, ny });
  }
  return out;
}

// The hole a rat makes for (pure): the nearest it could walk to without a wall in the way, within `reach` squares.
// Null where there is none — it carries on in the room it is in, as it always did.
export function holeFor(rat, holes = [], { grid = 100, blocked = () => false, reach = 14 } = {}) {
  let best = null;
  for (const h of holes ?? []) {
    const d = Math.hypot(h.x - rat.x, h.y - rat.y);
    if (d > grid * reach || (best && d >= best.d)) continue;
    if (blocked({ x: rat.x, y: rat.y }, { x: h.x, y: h.y })) continue;
    best = { h, d };
  }
  return best?.h ?? null;
}

// The hole it comes up out of (pure): one of the four furthest from the one it went in by, so it usually surfaces in
// another room instead of popping straight back out where it started. The only hole on the map is its own.
export function holeOut(hole, holes = [], random = Math.random) {
  const others = (holes ?? []).filter((h) => h && h.id !== hole?.id);
  if (!others.length) return hole ?? null;
  const far = others.slice().sort((a, b) => Math.hypot(b.x - hole.x, b.y - hole.y) - Math.hypot(a.x - hole.x, a.y - hole.y));
  const pick = far.slice(0, Math.min(4, far.length));
  return pick[Math.floor(random() * pick.length)] ?? pick[0];
}

// Where a rat stands as it comes out (pure): a step out from the wall on the darker of its two sides, facing away
// from it, so it arrives nose-first into the room rather than sideways along the wall.
export function holeMouth(hole, { grid = 100, lit = () => 0 } = {}) {
  const off = grid * 0.35;
  const a = { x: hole.x + hole.nx * off, y: hole.y + hole.ny * off };
  const b = { x: hole.x - hole.nx * off, y: hole.y - hole.ny * off };
  const at = lit(a.x, a.y) <= lit(b.x, b.y) ? a : b;
  return { x: at.x, y: at.y, angle: Math.atan2(at.y - hole.y, at.x - hole.x) };
}

// ---- Drawing ---------------------------------------------------------------------------------------------------------
// Where a creature's shadow falls from a light (pure): `from` { x, y, strength 0–1 } the light, `at` the creature, `high`
// how far above the floor it is (squares; a rat 0, a bat high in the air). Away from the light: a rat's just beside it,
// a flier's further the higher it flies and the nearer the light, bigger and softer. { x, y, scale, alpha }, or null
// without a light.
export function shadowFrom(from, at, { grid = 100, high = 0 } = {}) {
  if (!from || !(from.strength > 0)) return null;
  const dx = at.x - from.x, dy = at.y - from.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  const reach = high > 0 ? grid * (0.4 + high * 0.5) + (grid * grid * high * 0.25) / (d + grid * 0.5) : grid * 0.06;
  return { x: at.x + ux * reach, y: at.y + uy * reach, scale: high > 0 ? 1 + Math.min(1.2, (grid * high * 0.4) / (d + grid * 0.5)) : 1.08,
    alpha: Math.min(1, from.strength) * (high > 0 ? 0.32 / (1 + high * 0.3) : 0.5) };
}

// The rat and the bat as pictures, drawn once (several frames each) with shading, fur and shadow, then only moved,
// turned and swapped. A rat faces +x; a bat faces -y. Both lit from the upper left, as the map's own art usually is.
const RAT_W = 96, RAT_H = 48, RAT_FRAMES = 4, BAT_W = 128, BAT_H = 96, BAT_SPANS = [1, 0.86, 0.6, 0.34, 0.6, 0.86];
// The bat's wingbeat and the rat's stride as pictures, one canvas a frame, for door bursts (door-burst.mjs).
export const batWingbeat = () => BAT_SPANS.map((span) => { const c = document.createElement('canvas'); c.width = BAT_W; c.height = BAT_H; drawBat(c.getContext('2d'), span); return c; });
export const ratStride = () => Array.from({ length: RAT_FRAMES }, (_, i) => { const c = document.createElement('canvas'); c.width = RAT_W; c.height = RAT_H; drawRat(c.getContext('2d'), i / RAT_FRAMES); return c; });
// A rat's tail: long, tapering, swinging behind it, quicker as it runs. `t` a Graphics, `n` the rat, `k` its scale.
export function drawRatTail(t, n, k, time, i) {
  const swing = Math.sin(time * (n.speed ? 14 : 2.5) + i) * (n.speed ? 5 : 2.5);
  t.clear(); t.position.set(n.x, n.y); t.rotation = n.angle;
  const pts = []; for (let s = 0; s <= 10; s++) { const f = s / 10; pts.push([(-11 - 22 * f) * k, Math.sin(f * 3 + time * (n.speed ? 14 : 2.5) + i) * swing * f * k * 0.6]); }
  for (let s = 0; s < 10; s++) { t.lineStyle((1.9 - 1.5 * (s / 10)) * k, 0x8a6d66, 0.95); t.moveTo(...pts[s]); t.lineTo(...pts[s + 1]); }
}
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
// A rat hole as a picture, drawn once: a gnawed arch of dark at the foot of the wall, an ink line round it as the
// painted maps have, the plaster broken a shade lighter at its rim, and crumbs of it fallen at the mouth. Drawn along
// +x, as the wall runs, with the arch standing on the wall and the crumbs on the room's side.
const HOLE_W = 64, HOLE_H = 44;
export function drawRatHole(ctx) {
  const cx = HOLE_W / 2, base = HOLE_H * 0.58, w = HOLE_W * 0.34, h = HOLE_H * 0.3;
  ctx.clearRect(0, 0, HOLE_W, HOLE_H);
  // Gnawed, not drilled: the left side bitten wider and lower than the right, and the top flat where it broke through.
  const mouth = () => {
    ctx.beginPath();
    ctx.moveTo(cx - w, base + h * 0.1);
    ctx.quadraticCurveTo(cx - w * 0.98, base - h * 0.8, cx - w * 0.3, base - h);
    ctx.quadraticCurveTo(cx + w * 0.3, base - h * 1.1, cx + w * 0.78, base - h * 0.5);
    ctx.quadraticCurveTo(cx + w * 0.95, base - h * 0.15, cx + w * 0.86, base);
    ctx.closePath();
  };
  mouth();
  ctx.fillStyle = '#17110d';
  ctx.fill();
  ctx.strokeStyle = '#0b0806';
  ctx.lineWidth = 2;
  ctx.stroke();
  // The plaster broken back a shade lighter, over the top left where the light falls, not all the way round.
  ctx.strokeStyle = 'rgba(190,172,142,0.35)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.92, base - h * 0.25);
  ctx.quadraticCurveTo(cx - w * 0.75, base - h * 0.95, cx - w * 0.1, base - h * 0.95);
  ctx.stroke();
  // Crumbs of it fallen at the mouth: small, and close in, the way a drift of plaster lies.
  ctx.fillStyle = 'rgba(176,156,126,0.45)';
  for (const [dx, dy, r] of [[-1.08, 0.04, 0.016], [-0.6, 0.09, 0.011], [0.18, 0.11, 0.014], [0.78, 0.06, 0.01], [1.05, 0.1, 0.012]]) {
    ctx.beginPath();
    ctx.arc(cx + dx * w, base + dy * HOLE_H, r * HOLE_W, 0, TAU);
    ctx.fill();
  }
}

// One rat frame: its four feet at `step` (0–1 of a stride), then its body over them.
// `coat` its fur from the lit side to the dark; without its `shade` for one that is in the air.
export const RAT_COAT = ['#6b5a4f', '#4a3d35', '#2b231e'];
export function drawRat(ctx, step, { coat = RAT_COAT, shade = true } = {}) {
  const cx = RAT_W / 2, cy = RAT_H / 2;
  ctx.save(); ctx.translate(cx, cy);
  // A soft shadow under it, away from the light.
  if (shade) { ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(3, 3, 22, 9, 0, 0, Math.PI * 2); ctx.fill(); }
  // The feet, diagonal pairs moving together.
  const swing = Math.sin(step * Math.PI * 2) * 3.2;
  ctx.fillStyle = '#9a7e74';
  for (const [x, y, s] of [[13, -8.5, 1], [13, 8.5, -1], [-10, -9, -1], [-10, 9, 1]]) { ctx.beginPath(); ctx.ellipse(x + swing * s, y, 2.6, 1.7, 0, 0, Math.PI * 2); ctx.fill(); }
  // The body: a rounded rump, narrowing to the shoulders, a tapering head and snout.
  const body = new Path2D();
  body.moveTo(31, 0);
  body.bezierCurveTo(27, -4.5, 20, -6.5, 14, -6.8);
  body.bezierCurveTo(6, -9, -6, -11.5, -14, -10);
  body.bezierCurveTo(-23, -8, -24, 8, -14, 10);
  body.bezierCurveTo(-6, 11.5, 6, 9, 14, 6.8);
  body.bezierCurveTo(20, 6.5, 27, 4.5, 31, 0);
  const grad = ctx.createLinearGradient(-8, -12, 4, 12);
  grad.addColorStop(0, coat[0]); grad.addColorStop(0.45, coat[1]); grad.addColorStop(1, coat[2]);
  ctx.fillStyle = grad; ctx.fill(body);
  // Fur: short strokes along the body, lighter on the lit side.
  ctx.save(); ctx.clip(body);
  for (let i = 0; i < 260; i++) {
    const x = -24 + hash(i, 1) * 54, y = -11 + hash(i, 2) * 22, len = 2 + hash(i, 3) * 3, light = y < 0 ? 0.18 : 0.06;
    ctx.strokeStyle = hash(i, 4) < 0.5 ? `rgba(160,140,120,${light})` : 'rgba(20,14,10,0.22)'; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len, y + (hash(i, 5) - 0.5) * 1.2); ctx.stroke();
  }
  // The darker line of the back.
  ctx.strokeStyle = 'rgba(25,18,14,0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-20, 0); ctx.quadraticCurveTo(0, -1, 22, 0); ctx.stroke();
  ctx.restore();
  // Ears, pink inside; eyes with a glint; whiskers.
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#5a4840'; ctx.beginPath(); ctx.ellipse(15, s * 6.2, 3.2, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a07e78'; ctx.beginPath(); ctx.ellipse(15.4, s * 6.3, 1.9, 1.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0c0a09'; ctx.beginPath(); ctx.arc(22.5, s * 3.2, 1.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(22.1, s * 3.2 - 0.7, 0.6, 0.6);
    ctx.strokeStyle = 'rgba(220,210,200,0.35)'; ctx.lineWidth = 0.4;
    for (let w = 0; w < 3; w++) { ctx.beginPath(); ctx.moveTo(29, s * 1.2); ctx.quadraticCurveTo(33, s * (3 + w * 2), 37, s * (2 + w * 3.5)); ctx.stroke(); }
  }
  ctx.fillStyle = '#c0958c'; ctx.beginPath(); ctx.arc(31, 0, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// One bat frame, its wings at `span` (1 spread wide – small: raised or folded in the stroke).
function drawBat(ctx, span) {
  const cx = BAT_W / 2, cy = BAT_H / 2;
  ctx.save(); ctx.translate(cx, cy);
  for (const s of [-1, 1]) {
    // The arm and the three long fingers, the membrane stretched between them, its edge scalloped between the tips.
    const sh = [s * 5, -3], wrist = [s * (14 + 10 * span), -10 + 4 * (1 - span)];
    const tips = [[s * (24 + 34 * span), -12 + 6 * (1 - span)], [s * (22 + 36 * span), 2], [s * (16 + 26 * span), 14], [s * 7, 14]];
    const wing = new Path2D();
    wing.moveTo(...sh); wing.lineTo(...wrist); wing.lineTo(...tips[0]);
    for (let i = 1; i < tips.length; i++) { const a = tips[i - 1], b = tips[i], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, ix = (wrist[0] + sh[0]) / 2 - mx, iy = (wrist[1] + sh[1]) / 2 - my; wing.quadraticCurveTo(mx + ix * 0.22, my + iy * 0.22, ...b); }
    wing.closePath();
    const g = ctx.createLinearGradient(0, -14, s * 40, 16);
    g.addColorStop(0, 'rgba(58,44,40,0.95)'); g.addColorStop(1, 'rgba(34,26,24,0.88)');
    ctx.fillStyle = g; ctx.fill(wing);
    // The light through the thin membrane near its edge, and its bones.
    ctx.save(); ctx.clip(wing); ctx.strokeStyle = 'rgba(120,96,86,0.25)'; ctx.lineWidth = 3; ctx.stroke(wing); ctx.restore();
    ctx.strokeStyle = 'rgba(22,16,14,0.95)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(...sh); ctx.lineTo(...wrist); ctx.stroke();
    ctx.lineWidth = 0.8; for (const t of tips.slice(0, 3)) { ctx.beginPath(); ctx.moveTo(...wrist); ctx.lineTo(...t); ctx.stroke(); }
    ctx.fillStyle = 'rgba(30,22,20,1)'; ctx.beginPath(); ctx.arc(wrist[0] + s * 1.5, wrist[1] - 1.5, 1.2, 0, Math.PI * 2); ctx.fill();
  }
  // The furry body and head, ears pricked forward.
  const bg = ctx.createRadialGradient(-2, -2, 1, 0, 2, 11); bg.addColorStop(0, '#5c4a40'); bg.addColorStop(1, '#2a201c');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.ellipse(0, 3, 5.5, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2d27'; ctx.beginPath(); ctx.arc(0, -7, 4.2, 0, Math.PI * 2); ctx.fill();
  for (const s of [-1, 1]) { ctx.fillStyle = '#2e2420'; ctx.beginPath(); ctx.moveTo(s * 1.5, -9); ctx.lineTo(s * 4.5, -15); ctx.lineTo(s * 4.5, -8.5); ctx.closePath(); ctx.fill(); }
  ctx.strokeStyle = 'rgba(140,118,100,0.25)'; ctx.lineWidth = 0.6;
  for (let i = 0; i < 40; i++) { const x = (hash(i, 7) - 0.5) * 9, y = -4 + hash(i, 8) * 14; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (hash(i, 9) - 0.5) * 1.5, y + 2); ctx.stroke(); }
  ctx.restore();
}

/**
 * The layer: populate({ spots, count, lit, grid, size, batSize }) places the rats (sizes: times their usual); tick(seconds, { near, lit, blocked, view }) moves and
 * draws them (only those in `view`), and the bats when `bats` is on, their shadows passing over the floor; clear().
 * It also answers the animal HUD (animal-orders.mjs): a rat or a bat put down by hand (add/removeAdded), and either one
 * told where to go, who to follow or who to circle (orders).
 */
export function createVermin({ PIXI, root, batsRoot = root, restyle = null }) {
  let rats = [], bats = [], grid = 100, size = 1, batSize = 1, time = 0, frame = 0, ratTex = null, batTex = null;
  let holes = [], holeTex = null, holeArt = [];
  const frames = (w, h, n, paint) => Array.from({ length: n }, (_, i) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), i); return PIXI.Texture.from(c); });
  // in the painted look where it has been baked (animal-art.mjs `restyle`, given by main), else as drawn here
  const styled = (set, prefix) => (restyle ? restyle('vermin', set, prefix) : set);
  // The painted rat carries its own tail, so the drawn one is not laid over it (one rat, one tail).
  let ratPainted = false;
  const ratFrames = () => (ratTex ??= (() => { const own = frames(RAT_W, RAT_H, RAT_FRAMES, (ctx, i) => drawRat(ctx, i / RAT_FRAMES)), out = styled(own, 'rat'); ratPainted = out?.[0] !== own[0]; return out; })());
  const batFrames = () => (batTex ??= styled(frames(BAT_W, BAT_H, BAT_SPANS.length, (ctx, i) => drawBat(ctx, BAT_SPANS[i])), 'bat'));
  const sprite = (tex, parent) => { const sp = new PIXI.Sprite(tex); sp.anchor.set(0.5); sp.eventMode = 'none'; parent.addChild(sp); return sp; };
  // Each one carries its own pictures, so the animal HUD knows it by them (animal-orders.mjs).
  const gone = (o) => { for (const s of [o.body, o.tail, o.shadow]) { try { s?.destroy(); } catch { /* gone */ } } };
  const holeFrames = () => (holeTex ??= styled(frames(HOLE_W, HOLE_H, 1, (ctx) => drawRatHole(ctx)), 'ratHole'));
  // The holes are laid down before the rats, so a rat crossing one runs over it rather than under it.
  const layHoles = (list, lit = () => 0) => {
    for (const sp of holeArt) { try { sp.destroy(); } catch { /* gone */ } }
    holes = list ?? []; holeArt = [];
    if (!holes.length) return;
    const tex = holeFrames()[0], off = grid * 0.4;
    for (const h of holes) {
      const sp = sprite(tex, root());
      // The arch is drawn opening away from the wall's own side; it is turned to open on the darker of the two, which
      // is the room a rat would come out into rather than the rock behind it.
      const flip = lit(h.x + h.nx * off, h.y + h.ny * off) <= lit(h.x - h.nx * off, h.y - h.ny * off);
      sp.position.set(h.x, h.y); sp.rotation = h.angle + (flip ? Math.PI : 0); sp.scale.set((grid / 100) * 0.55);
      holeArt.push(sp);
    }
  };
  const drop = () => { for (const o of [...rats, ...bats]) gone(o); rats = []; bats = []; layHoles([]); };
  // One rat, its own: a little bigger or smaller, a little browner or greyer. The tail first, then the body over its root.
  const newRat = (at, random = Math.random, placed) => {
    const shadow = sprite(ratFrames()[0], root()); shadow.tint = 0x000000;
    const tail = new PIXI.Graphics(); tail.eventMode = 'none'; root().addChild(tail);
    return { x: at.x, y: at.y, angle: random() * TAU, speed: 0, wait: random() * 2, stride: random(), big: 0.85 + random() * 0.3,
      shade: [0xffffff, 0xf2ebe2, 0xe6ddd2, 0xeeeeee][Math.floor(random() * 4)], ...(placed === undefined ? {} : { placed }), shadow, tail, body: sprite(ratFrames()[0], root()) };
  };
  // A bat flies high: its shadow on the floor (with the rats), the bat over everything.
  const newBat = (at, random = Math.random, placed) => {
    const shadow = sprite(batFrames()[0], root()); shadow.tint = 0x000000; shadow.alpha = 0;
    return { x: at.x, y: at.y, angle: random() * TAU, turn: 0, speed: grid, wait: 0, p: random() * TAU, ...(placed === undefined ? {} : { placed }), body: sprite(batFrames()[0], batsRoot()), shadow };
  };
  const handles = orderHandles(() => [['rat', rats], ['bat', bats]], { remove: gone });
  return {
    ...handles.api,
    // One put down by hand: `kind` 'rat' or 'bat', `id` to take it away by. False for any other kind.
    add(kind, { x, y, id }, random = Math.random) {
      if (kind === 'rat') { rats.push(newRat({ x, y }, random, id)); return true; }
      if (kind === 'bat') { bats.push(newBat({ x, y }, random, id)); return true; }
      return false;
    },
    removeAdded(id) {
      const leave = (o) => { if (o.placed !== id) return true; gone(o); return false; };
      rats = rats.filter(leave); bats = bats.filter(leave);
    },
    // The map's squares, for ones put down by hand on a scene with none of their own (no populate here).
    sized(g) { if (Number(g) > 0) grid = Number(g); },
    populate({ spots = [], count = 8, lit = () => 0, grid: g = 100, bats: batCount = 0, area = null, blocked = () => false, allowed = () => true, size: big = 1, batSize: wide = 1, holes: holeList = [] } = {}) {
      drop(); grid = g; size = Number(big) > 0 ? Number(big) : 1; batSize = Number(wide) > 0 ? Number(wide) : 1;
      layHoles(holeList, lit);
      rats = ratsAt(spots, { count, lit }).map((r) => Object.assign(newRat(r), r, { restless: Math.random() * HOLE_EVERY }));
      // Each bat starts out in a room near one of the spots (inside the walls), not over the rock; without spots, anywhere
      // in `area` it may be.
      const home = () => spots.length ? spots[Math.floor(Math.random() * spots.length)] : area && { x: area.x + area.w * (0.2 + 0.6 * Math.random()), y: area.y + area.h * (0.2 + 0.6 * Math.random()) };
      if (batCount > 0 && (spots.length || area)) bats = Array.from({ length: batCount }, () => {
        let at = null;
        for (let k = 0; k < 10 && !at; k++) { const h = home(), c = { x: h.x + (Math.random() - 0.5) * grid * 3, y: h.y + (Math.random() - 0.5) * grid * 3 }; if (allowed(c) && !blocked(h, c)) at = c; else if (k === 9 && allowed(h)) at = { x: h.x, y: h.y }; }
        return at && newBat(at);
      }).filter(Boolean);
    },
    tick(seconds, { near = [], lit = () => 0, blocked = () => false, ahead = null, shut = null, batBlocked = blocked, view = null, light = () => null, sound = () => {}, tokenAt = () => null } = {}) {
      time += seconds;
      const dt = Math.min(0.05, seconds), seen = (x, y) => !view || (x > view.x - grid && y > view.y - grid && x < view.x + view.w + grid && y < view.y + view.h + grid);
      const k = (grid / 100) * size, kb = (grid / 100) * batSize, rt = ratFrames(), bt = batFrames();
      // One told where to go (animal-orders.mjs) is set on its way first, and nobody frightens it off it.
      const told = (kind, o) => (o.order ? orderPrep(kind, o, orderAim(o.order, { tokenAt, grid, time, phase: o.orderPhase ?? 0, from: o }), { grid }) : o);
      const frameDt = dt;
      rats = rats.map((was, i) => {
        // Its HUD open: it stays put.
        if (handles.held(was)) return was;
        // Well out of sight and on no errand, it wanders on in coarser steps: one frame in RAT_FAR_EVERY, each in its
        // turn, with the time it is owed. Nobody is looking, and a rat asks about walls and lights every step it takes.
        let dt = frameDt;
        if (view && !(was.under > 0) && !was.order && !was.chasing && !was.toHole && ratFar(was, view, grid)) {
          const owed = (was.owed ?? 0) + frameDt;
          if ((frame + i) % RAT_FAR_EVERY) { was.owed = owed; return was; }
          dt = Math.min(RAT_FAR_STEP, owed); was.owed = 0;
        }
        // Down a hole: out of sight under the floor until it comes up out of another one, somewhere else on the map.
        if (was.under > 0) {
          const u = { ...was, under: was.under - dt };
          if (u.under > 0) { u.body.visible = false; u.tail.visible = false; u.shadow.visible = false; return u; }
          const mouth = holeMouth(u.outHole ?? holes[0] ?? { x: u.x, y: u.y, nx: 1, ny: 0 }, { grid, lit });
          sound('ratSkitter', mouth, false);
          return { ...u, under: 0, outHole: null, toHole: null, tx: undefined, ty: undefined, round: null,
            x: mouth.x, y: mouth.y, angle: mouth.angle, speed: grid * 2, wait: 0.3, restless: 0 };
        }
        const r = told('rat', was);
        // Told where to go by a GM: that comes before any errand of its own.
        if (r.chasing) { r.toHole = null; r.restless = 0; }
        else if (holes.length && !r.toHole) {
          r.restless = (r.restless ?? 0) + dt;
          if (r.restless > HOLE_EVERY) {
            const h = holeFor(r, holes, { grid, blocked });
            // Nothing it could walk to: it carries on in this room and asks again in a while, not every frame.
            r.restless = h ? 0 : HOLE_EVERY * 0.5;
            if (h) { r.toHole = h.id; r.tx = h.x; r.ty = h.y; r.round = null; }
          }
        }
        const n = ratStep(r, { dt, grid, lit, near: r.chasing || r.toHole ? [] : near, blocked, ahead, shut });
        // At the hole: in it goes, and it comes up out of one of the furthest from it.
        if (n.toHole && Math.hypot(n.tx - n.x, n.ty - n.y) < grid * 0.2) {
          const went = holes.find((h) => h.id === n.toHole) ?? null;
          n.under = HOLE_UNDER[0] + Math.random() * (HOLE_UNDER[1] - HOLE_UNDER[0]);
          n.outHole = went ? holeOut(went, holes) : null;
          n.toHole = null; n.speed = 0;
          if (went) sound('ratSqueak', went, false);
          n.body.visible = false; n.tail.visible = false; n.shadow.visible = false;
          n.stride = r.stride ?? 0; n.big = r.big ?? 1; n.shade = r.shade ?? 0xffffff;
          return n;
        }
        // Its feet step with how far it runs.
        n.stride = ((r.stride ?? 0) + (n.speed * dt) / (grid * 0.22)) % 1; n.big = r.big ?? 1; n.shade = r.shade ?? 0xffffff;
        const { body, tail: t, shadow } = n, show = seen(n.x, n.y);
        body.visible = show; t.visible = show && !ratPainted;
        const cast = show ? shadowFrom(light(n.x, n.y), n, { grid }) : null;
        shadow.visible = !!cast;
        if (show) {
          // What it might be heard doing (the caller decides whether anyone hears): bolting, running, a squeak now and then.
          if (n.fleeing && !r.fleeing) sound('ratSqueak', n, true);
          else if (Math.random() < dt * 0.05) sound('ratSqueak', n, false);
          if (n.speed > 0) sound('ratSkitter', n, false);
          body.texture = rt[Math.floor(n.stride * RAT_FRAMES) % RAT_FRAMES];
          body.position.set(n.x, n.y); body.rotation = n.angle; body.scale.set(k * 0.5 * n.big); body.tint = n.shade;
          // Its shadow on the floor, away from the nearest light.
          if (cast) { shadow.texture = body.texture; shadow.position.set(cast.x, cast.y); shadow.rotation = n.angle; shadow.scale.set(k * 0.5 * n.big * cast.scale); shadow.alpha = cast.alpha; }
          if (!ratPainted) drawRatTail(t, n, k, time, i);
        }
        return n;
      });
      frame++;
      bats = bats.map((old, i) => {
        if (handles.held(old)) return old;
        // Asked about the walls every third frame, in turn (one on its way looks every frame: it is going somewhere).
        const was = told('bat', old);
        const b = batStep(was, { dt, grid, blocked: batBlocked, check: was.chasing || (frame + i) % 3 === 0 }), p = { x: b.x, y: b.y };
        const s = b, show = seen(p.x, p.y);
        const cast = show ? shadowFrom(light(p.x, p.y), p, { grid, high: 2 }) : null;
        s.body.visible = show; s.shadow.visible = !!cast;
        if (!show) return b;
        sound('batWing', p, false);
        if (Math.random() < dt * 0.08) sound('batChirp', p, false);
        const shape = bt[Math.floor((time * 11 + b.p * 3) % BAT_SPANS.length)], heading = b.angle + Math.PI / 2;
        for (const sp of [s.body, s.shadow]) { sp.texture = shape; sp.rotation = heading; sp.scale.set(kb * 0.42); }
        s.body.position.set(p.x, p.y);
        // Its shadow flitting over the floor, thrown away from the nearest light: bigger and fainter the nearer the light.
        if (cast) { s.shadow.position.set(cast.x, cast.y); s.shadow.scale.set(kb * 0.42 * cast.scale); s.shadow.alpha = cast.alpha; }
        return b;
      });
    },
    clear: drop,
    get count() { return rats.length + bats.length; },
    // What the rats are up to: how many holes this scene has, and for each rat where it is and whether it is under the
    // floor between two of them. For the scene audit (Animater's debug dump) and the tests.
    get state() { return { holes: holes.length, rats: rats.map((r) => ({ x: r.x, y: r.y, under: r.under ?? 0, shown: r.body?.visible !== false })) }; },
  };
}
