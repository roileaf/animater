// Snakes from straight above, on the floor of a pit or dropped on whoever set them off. A snake's body goes exactly where its head
// went, so it slithers and never slides.
import { clamp, mix, seeded, tex, sprite, dust } from './trap-paint.mjs';

const TAU = Math.PI * 2, LONG = 150, THICK = 15, JOINTS = 48;
// [dark, mid, light, its marks]
const COATS = [['#2b3216', '#66702f', '#a3a75c', '#20260f'], ['#3a2616', '#8a6238', '#c79c62', '#2a1a0e'], ['#101113', '#33363a', '#6c7278', '#08090a'], ['#4a3a1c', '#a68a4c', '#dcc78c', '#4c3216']];
// The skin laid out straight, its head at the left.
const skin = (c, n) => tex(c, `snakeskin${n}`, LONG, THICK, (g, w, h) => {
  const [dark, mid, light, mark] = COATS[n], rng = seeded(90 + n), m = h / 2, half = (x) => { const k = x / w; return x < 8 ? m * 0.86 * Math.sqrt(Math.max(0, 1 - ((8 - x) / 8) ** 2.2)) : k < 0.12 ? m * mix(0.86, 0.56, 0.5 - 0.5 * Math.cos((x - 8) / (w * 0.12 - 8) * Math.PI)) : m * (0.56 + 0.26 * Math.sin(clamp((k - 0.12) / 0.5) * Math.PI / 2)) * (1 - clamp((k - 0.55) / 0.45) ** 1.7 * 0.94); };
  g.beginPath(); g.moveTo(0, m); for (let x = 0; x <= w; x += 1) g.lineTo(x, m - half(x)); for (let x = w; x >= 0; x -= 1) g.lineTo(x, m + half(x)); g.closePath(); g.fillStyle = mid; g.fill(); g.save(); g.clip();
  for (let x = 17, i = 0; x < w * 0.95; x += 7.4, i++) { const s = half(x); g.fillStyle = mark; g.globalAlpha = 0.85; g.beginPath(); if (n === 2) g.ellipse(x, m, 1, s * 0.5, 0, 0, TAU); else { g.moveTo(x - 3.4, m); g.lineTo(x, m - s * 0.62); g.lineTo(x + 3.4, m); g.lineTo(x, m + s * 0.62); } g.fill(); g.globalAlpha = 0.5; for (const y of [-1, 1]) { g.beginPath(); g.ellipse(x + 3.7, m + y * s * 0.82, 1.7, 1.3, 0, 0, TAU); g.fill(); } } g.globalAlpha = 1;
  for (let x = 1; x < w; x += 1.5) for (let y = (x / 1.5) % 2 ? 0 : 0.75; y < h; y += 1.5) { g.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,.16)' : 'rgba(255,250,220,.1)'; g.beginPath(); g.arc(x, y, 0.5, 0, TAU); g.fill(); }
  // Round: dark down both sides, a wet light along the back.
  const l = g.createLinearGradient(0, 0, 0, h); for (const [at, col] of [[0.06, 'rgba(6,5,3,.85)'], [0.3, 'rgba(6,5,3,.1)'], [0.42, 'rgba(255,250,225,.2)'], [0.55, 'rgba(0,0,0,0)'], [0.94, 'rgba(6,5,3,.85)']]) l.addColorStop(at, col); g.fillStyle = l; g.fillRect(0, 0, w, h); g.strokeStyle = light; g.globalAlpha = 0.45; g.lineWidth = 0.7; g.beginPath(); g.moveTo(5, m - 0.9); g.lineTo(w * 0.8, m - 0.7); g.stroke(); g.globalAlpha = 1; g.restore();
  for (const y of [-1, 1]) { g.fillStyle = '#0a0806'; g.beginPath(); g.arc(6.6, m + y * 3.6, 1.25, 0, TAU); g.fill(); g.fillStyle = '#f0d27a'; g.beginPath(); g.arc(6.4, m + y * 3.5, 0.6, 0, TAU); g.fill(); }
  g.strokeStyle = dark; g.lineWidth = 0.7; g.beginPath(); g.moveTo(9, m - 2); g.lineTo(13, m); g.lineTo(9, m + 2); g.stroke();
});
/** One snake. `way(u)` is the path of its middle line, u in units of length; pose(u, wave) lays its body back along the way from there. */
function snake(c, { way, coat, size, into, shadeInto, dim = null }) {
  const { PIXI } = c, points = Array.from({ length: JOINTS }, () => new PIXI.Point()), shadow = Array.from({ length: JOINTS }, () => new PIXI.Point()), body = new PIXI.SimpleRope(skin(c, coat), points), shade = new PIXI.SimpleRope(skin(c, coat), shadow); shade.tint = 0; if (dim) body.tint = dim; shadeInto.addChild(shade); into.addChild(body);
  // (The strip is as thick as it was painted: a smaller snake is a smaller container.)
  const joint = LONG / (JOINTS - 1), at = (u) => { const [x, y] = way(u), [p, q] = way(u + 2), a = Math.atan2(q - y, p - x), s = Math.sin(u / 17) * 6.5; return [x - Math.sin(a) * s, y + Math.cos(a) * s]; };
  return { body, shade, pose(u, { high = 0, alpha = 1, curl = 0 } = {}) {
    let v = u, [x, y] = at(v); const cx = x, cy = y; for (let i = 0; i < JOINTS; i++) { let px = x, py = y; if (i) for (let k = 0, left = joint; k < 24; k++) { const [nx, ny] = at(v - 2.2), d = Math.hypot(nx - x, ny - y) || 1, step = Math.min(1.6, left / d); v -= 2.2 * step; [x, y] = at(v); left -= d * step; if (left <= 0.2) break; } px = x; py = y; const w = curl * Math.sin(i / JOINTS * 11 + u * 0.12) * 9; points[i].set((px - cx) * size + cx, (py - cy) * size + cy + w); shadow[i].set(points[i].x + 3 + high * 26, points[i].y + 4 + high * 34); }
    body.scale.set(1 + high * 0.9); body.position.set(-cx * high * 0.9, -cy * high * 0.9 - high * 44); body.alpha = alpha; shade.alpha = alpha * (0.42 - high * 0.26); body.visible = shade.visible = alpha > 0;
  } };
}
// Endless roaming inside an ellipse, never the same way twice; and round and round a spot, for one that has found a creature.
// (A closed way, measured out by the distance along it, so the waves of a body never bunch where the way is slow.)
// `calm` 0 to 1: how near it is to going plainly round.
const loop = (rng, x, y, w, h, calm = 0) => {
  const k = mix(0.55, 0.8, calm) + rng() * mix(0.45, 0.2, calm), wild = 0.22 * (1 - calm), ox = x + (rng() - 0.5) * 2 * w * (1 - k), oy = y + (rng() - 0.5) * 2 * h * (1 - k), W = w * k, H = h * k, [a, b, d] = [rng() * TAU, rng() * TAU, rng() * TAU], turn = rng() < 0.5 ? 1 : -1, n = 2 + Math.floor(rng() * 2), m = 2 + Math.floor(rng() * 2), at = (q) => [ox + W * ((1 - wild) * Math.cos(q * turn + a) + wild * Math.sin(q * n + b)), oy + H * ((1 - wild) * Math.sin(q * turn + a) + wild * Math.cos(q * m + d))];
  const fine = Array.from({ length: 721 }, (_, i) => at(i / 720 * TAU)), run = [0]; for (let i = 1; i < 721; i++) run.push(run[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const long = run[720], count = Math.max(24, Math.round(long / 4)), even = []; for (let i = 0, j = 0; i < count; i++) { const want = i / count * long; while (run[j + 1] < want) j++; const f = (want - run[j]) / (run[j + 1] - run[j] || 1); even.push([mix(fine[j][0], fine[j + 1][0], f), mix(fine[j][1], fine[j + 1][1], f)]); }
  let least = Infinity; for (let i = 0; i < count; i++) { const p = even[i], q = even[(i + 2) % count], s = even[(i + 4) % count], bend = Math.abs(Math.atan2((q[0] - p[0]) * (s[1] - q[1]) - (q[1] - p[1]) * (s[0] - q[0]), (q[0] - p[0]) * (s[0] - q[0]) + (q[1] - p[1]) * (s[1] - q[1]))); least = Math.min(least, long / count * 2 / (bend || 1e-6)); }
  return { least, way: (u) => { const v = ((u / long) % 1 + 1) % 1 * count, i = Math.floor(v) % count, p = even[i], q = even[(i + 1) % count], f = v - Math.floor(v); return [mix(p[0], q[0], f), mix(p[1], q[1], f)]; } };
};
// A snake bends, it does not fold: the first way about whose tightest turn is wide enough, each try calmer than the last.
const EASY = 26;
const roam = (rng, ...where) => { let best = null; for (let i = 0; i < 12 && !(best?.least > EASY); i++) { const q = loop(rng, ...where, clamp((i - 3) / 8)); if (!best || q.least > best.least) best = q; } return best.way; };
// About a region that is no plain box: a small way round some spot of it, kept only where no part of it leaves the region.
const TRIES = 40;
function roamIn(c, rng) {
  const { r } = c; if (c.boxed) return roam(rng, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.42, r.h * 0.42);
  let best = null;
  for (let i = 0; i < TRIES; i++) {
    const x = r.x + rng() * r.w, y = r.y + rng() * r.h, k = mix(0.34, 0.1, i / TRIES); if (!c.inside(x, y)) continue;
    const { way, least } = loop(rng, x, y, r.w * k, r.h * k, i / TRIES); let out = 0; for (let u = 0; u < 4000; u += 40) { const [a, b] = way(u); if (!c.inside(a, b)) out++; }
    if (!best || out < best.out || (out === best.out && least > best.least)) best = { way, least, out }; if (!out && least > 18) break;
  }
  return best?.way ?? roam(rng, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.2, r.h * 0.2);
}
// Where the creature that set it off is drawn now, while it stands in the trap; the middle until one is there.
export function follows(c) { const { r } = c, at = { x: r.x + r.w / 2, y: r.y + r.h / 2 }; return () => { const who = c.who?.(); if (who) { const x = who.x / c.s, y = who.y / c.s; if (c.inside(x, y)) { at.x = x; at.y = y; at.w = who.w / c.s; } } return at; }; }
const coil = (rng, x, y, r) => { const a = rng() * TAU, turn = rng() < 0.5 ? 1 : -1, tilt = rng() * 0.8; return (u) => { const k = u / r * turn + a, q = r * (1 + 0.22 * Math.sin(u / 61 + tilt * 9)); return [x + Math.cos(k) * q, y + Math.sin(k) * q * (0.72 + tilt * 0.3)]; }; };

/** The snakes of a pit: on its floor, under the shadow of its mouth, and a few climbing whoever fell in. Gives what draws them. */
export function pitSnakes(c, box) {
  const { PIXI, r, layers } = c, rng = seeded(c.seed), W = r.w, H = r.h, d = Math.min(W, H) * 0.2, floor = new PIXI.Container(), shades = new PIXI.Container(), bodies = new PIXI.Container(), mask = new PIXI.Graphics().beginFill(0xffffff).drawRect(d, d, W - d * 2, H - d * 2).endFill(), climb = new PIXI.Container(), where = follows(c);
  const dark = sprite(PIXI, tex(c, `snakeshade${W}x${H}`, W, H, (g) => { const l = g.createLinearGradient(0, 0, W * 0.75, H * 0.75); l.addColorStop(0, 'rgba(0,0,0,.7)'); l.addColorStop(0.5, 'rgba(0,0,0,.12)'); l.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = l; g.fillRect(0, 0, W, H); }), 0, 0);
  floor.addChild(shades, bodies); floor.mask = mask; box.addChild(mask, floor, dark); layers.mid.addChild(climb);
  const n = Math.round(clamp(W * H / 2600, 8, 34)), list = Array.from({ length: n }, (_, i) => ({ speed: 26 + rng() * 34, from: rng() * 900, s: snake(c, { way: roam(rng, W / 2, H / 2, W / 2 - d * 1.15, H / 2 - d * 1.15), coat: Math.floor(rng() * 4), size: 0.62 + rng() * 0.2, into: bodies, shadeInto: shades, dim: i < n / 2 ? 0x8d857a : 0xc9c0b2 }) }));
  const over = Array.from({ length: 3 }, (_, i) => ({ speed: 20 + i * 9, late: 0.7 + i * 0.5, from: rng() * 300, s: snake(c, { way: coil(rng, 0, 0, 13 + i * 6), coat: [0, 1, 3][i], size: 0.62, into: climb, shadeInto: climb, dim: 0xd8d0c4 }) }));
  return (t, back, now) => {
    const on = t > 0, at = where(); floor.visible = dark.visible = on; climb.position.set(at.x, at.y); if (on) for (const q of list) q.s.pose(q.from + now * q.speed);
    for (const q of over) q.s.pose(q.from + now * q.speed, { alpha: on ? clamp((t - q.late) / 0.5) * (1 - clamp(back * 2)) : 0 });
  };
}

const STAY = 5;
export const SNAKE_LOOKS = {
  // They drop from above: the first few on whoever set it off, and wind about them; the rest go about the floor. Then away, or not.
  snakes(c) {
    const { PIXI, r, layers, cfg } = c, rng = seeded(c.seed), area = clamp(r.w * r.h / 40000, 0.7, 3), n = Math.min(36, Math.round([5, 9, 15][cfg.amount - 1] * area)), stays = !cfg.leaves, where = follows(c), held = new PIXI.Container(), start = { ...where() }, wide = clamp((start.w ?? 100) / 100, 0.6, 4); layers.high.addChild(held); held.position.set(start.x, start.y);
    const ways = c.boxed ? null : Array.from({ length: Math.min(8, n) }, () => roamIn(c, rng)), list = Array.from({ length: n }, (_, i) => { const on = i < Math.min(3, Math.ceil(n / 3)); return { on, home: on ? coil(rng, 0, 0, (24 + i * 9) * wide) : ways ? ways[i % ways.length] : roamIn(c, rng), speed: on ? 30 : 42 + rng() * 34, from: rng() * 600, late: i * 0.07 + rng() * 0.12, size: 0.72 + rng() * 0.3, coat: i % 4 }; });
    // (Away it goes from where it was, turning little by little to face outward.)
    for (const q of list) {
      const end = q.from + (STAY - q.late) * q.speed, [ex, ey] = q.home(end), [fx, fy] = q.home(end + 1), off = [[ex, ey]], out = Math.atan2(ey - (q.on ? 0 : start.y) + (rng() - 0.5) * 40, ex - (q.on ? 0 : start.x) + (rng() - 0.5) * 40);
      if (!stays) for (let i = 0, a = Math.atan2(fy - ey, fx - ex); i < 160; i++) { a += clamp(Math.atan2(Math.sin(out - a), Math.cos(out - a)), -0.11, 0.11); const [x, y] = off[i]; off.push([x + Math.cos(a) * 4, y + Math.sin(a) * 4]); }
      const way = (u) => { if (stays || u <= end) return q.home(u); const v = Math.min((u - end) / 4, off.length - 1.001), i = Math.floor(v); return [mix(off[i][0], off[i + 1][0], v - i), mix(off[i][1], off[i + 1][1], v - i)]; };
      q.s = snake(c, { way, coat: q.coat, size: q.size, into: q.on ? held : layers.low, shadeInto: q.on ? held : layers.low });
    }
    const puffs = dust(c, layers.mid, list.filter((_, i) => !(i % 2)).map((q) => { const [x, y] = q.home(q.from), o = q.on ? start : { x: 0, y: 0 }; return [x + o.x, y + o.y, q.late + 0.36, 3]; }), { size: 0.5 });
    return { settles: Infinity, lasts: stays ? Infinity : STAY + 1.6, hit: 0.36, touch: 'jolt', shake: 0.15, grit: ['#b7b2a6', '#8f897c', '#6b6458'], marks: list.slice(0, 9).map((q) => { const [x, y] = q.home(q.from), o = q.on ? start : { x: 0, y: 0 }; return { x: x + o.x, y: y + o.y, w: 60, h: 46 }; }), set(t, back) {
      puffs(t); if (t > 0 && (stays || t < STAY)) { const at = where(); held.position.set(at.x, at.y); }
      for (const q of list) {
        const k = (t - q.late) / 0.36, landed = Math.max(0, t - q.late - 0.36), gone = stays ? 0 : Math.max(0, t - STAY), hop = Math.exp(-landed * 9) * Math.abs(Math.sin(landed * 15)) * 0.1; if (k <= 0 || t <= 0) { q.s.pose(q.from, { alpha: 0 }); continue; }
        q.s.pose(q.from + landed * q.speed + gone * 90, { high: 1 - clamp(k) ** 2 + hop, alpha: clamp(k * 4) * (1 - clamp((gone - 0.8) / 0.8)) * (1 - back), curl: 1 - clamp(landed / 0.35) });
      }
    } };
  },
};
