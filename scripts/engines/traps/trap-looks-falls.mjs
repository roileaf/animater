// Things that fall on whoever set them off, seen from straight above: spiders on their threads, a log, a lit chandelier, icicles, sand
// and bones. Each is a function of the seconds since it was let go, as every look is; `marks` and `grit` tell its signs (trap-signs.mjs)
// where it will land and what crumbles off it first.
import { G, clamp, mix, out3, seeded, tex, sprite, softDisc, dust } from './trap-paint.mjs';
import { follows } from './trap-looks-snakes.mjs';
import { SPIDERS, STEPS, spiderArt, bark, trunkEdge, CUPS, WHEEL, RIM, wheelArt, wheelShade, cupArt, waxTop, waxSide, waxBlot, glowArt, flameArt, chainArt, CONE, coneArt, capArt, shardArt, rime, HEAP, heapArt, lapArt, grains, slipArt, BONES, boneArt } from './trap-falls-art.mjs';

const TAU = Math.PI * 2, STAY = 5, HEAPS = 7;
/** Where something `z` above the floor is seen: high things lean up and to the left on the map, however the trap is turned. */
export const lifter = (c) => { const p = c.cast(-22, -62); return (z) => [p.x * z, p.y * z]; };
/** How far off a shadow lies, as the map sees it. */
export const caster = (c) => { const a = c.cast(1, 0), b = c.cast(0, 1); return (x, y) => [a.x * x + b.x * y, a.y * x + b.y * y]; };
export const near = (z) => 1 + z * 0.72;
/** The little hops of something that has landed, `later` seconds after. */
export const settle = (later, rate = 8, beat = 14) => Math.exp(-later * rate) * Math.abs(Math.sin(later * beat));
export const shadowOf = (c, into) => { const s = sprite(c.PIXI, softDisc(c)); into.addChild(s); return s; };
export const lay = (s, x, y, w, h, alpha, turn = 0) => { s.position.set(x, y); s.scale.set(w / 50, h / 50); s.rotation = turn; s.alpha = alpha; s.visible = alpha > 0.004; };
const middle = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
// Whether something this far across from its middle lies inside the region there; how far the region goes on from a spot, one way.
const fits = (c, x, y, far) => { if (!c.inside(x, y)) return false; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; if (!c.inside(x + Math.cos(a) * far, y + Math.sin(a) * far) || !c.inside(x + Math.cos(a) * far * 0.5, y + Math.sin(a) * far * 0.5)) return false; } return true; };
const reach = (c, p, dx, dy) => { let d = 0; while (d < 600 && c.inside(p.x + dx * (d + 10), p.y + dy * (d + 10))) d += 10; return d; };
// The widest round place there is over whoever set it off: { x, y, size }.
function roomFor(c, who) {
  const { r } = c, spots = [who, middle(r)]; for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) spots.push({ x: r.x + (i + 0.5) / 9 * r.w, y: r.y + (j + 0.5) / 9 * r.h });
  const far = (p) => Math.hypot(p.x - who.x, p.y - who.y); spots.sort((a, b) => far(a) - far(b));
  for (let R = clamp(Math.min(r.w, r.h) / 2, 45, 190); R > 45; R -= 12) { const p = spots.find((q) => far(q) < R * 0.6 && fits(c, q.x, q.y, R * 0.94)); if (p) return { x: p.x, y: p.y, size: R * 1.96 }; }
  return { x: who.x, y: who.y, size: 90 };
}

// A way about the floor that comes back to its start, measured by the distance along it.
const about = (rng, x, y, w, h) => {
  const k = Math.min(0.5, 70 / Math.max(w, h)) + rng() * 0.4, ox = x + (rng() - 0.5) * 2 * w * (1 - k), oy = y + (rng() - 0.5) * 2 * h * (1 - k), [a, b, d] = [rng() * TAU, rng() * TAU, rng() * TAU], turn = rng() < 0.5 ? 1 : -1, n = 2 + Math.floor(rng() * 2), at = (q) => [ox + w * k * (0.72 * Math.cos(q * turn + a) + 0.28 * Math.sin(q * n + b)), oy + h * k * (0.72 * Math.sin(q * turn + a) + 0.28 * Math.cos(q * n + d))];
  const pts = Array.from({ length: 361 }, (_, i) => at(i / 360 * TAU)), run = [0]; for (let i = 1; i < 361; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const long = run[360];
  return (u) => { const v = ((u % long) + long) % long; let lo = 0, hi = 360; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (run[m] <= v) lo = m; else hi = m; } const f = (v - run[lo]) / (run[hi] - run[lo] || 1); return [mix(pts[lo][0], pts[hi][0], f), mix(pts[lo][1], pts[hi][1], f)]; };
};
// On a creature they go round and over it, now nearer its middle, now nearer its edge.
const overHim = (rng, i, wide) => { const a = rng() * TAU, turn = i % 2 ? 1 : -1; return (u) => { const k = u / 30 / wide * turn + a, q = (24 + 13 * Math.sin(u / 47 + i * 2)) * wide; return [Math.cos(k) * q, Math.sin(k) * q * 0.92]; }; };

function spiders(c) {
  const { PIXI, r, layers, cfg } = c, rng = seeded(c.seed), lift = lifter(c), cast = caster(c), where = follows(c), m = { ...where() }, wide = clamp((m.w ?? G) / G, 0.6, 4), area = clamp(r.w * r.h / 40000, 0.7, 3), n = Math.min(44, Math.round([7, 13, 22][cfg.amount - 1] * area)), stays = !cfg.leaves, threads = new PIXI.Graphics(); layers.high.addChild(threads);
  const starts = [], list = Array.from({ length: n }, (_, i) => {
    const on = i < Math.min(4, Math.ceil(n / 4)); let way = null; for (let go = 0; go < 30 && !way; go++) { const w = on ? overHim(rng, i, wide) : c.boxed ? about(rng, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.46, r.h * 0.46) : about(rng, r.x + rng() * r.w, r.y + rng() * r.h, r.w * mix(0.3, 0.12, go / 30), r.h * mix(0.3, 0.12, go / 30)); let good = true; if (!on && !c.boxed) for (let u = 0; u < 900; u += 25) if (!c.inside(...w(u))) { good = false; break; } if (good || go === 29) way = w; }
    const coat = [0, 1, 2, 0, 2][i % 5], shade = shadowOf(c, on ? layers.mid : layers.low), s = sprite(PIXI, spiderArt(c, coat, 0)); (on ? layers.mid : layers.low).addChild(s);
    // (Each lets itself down where there is most room left between the others.)
    let from = rng() * 800; if (!on) { let best = -1; for (let go = 0; go < 12; go++) { const u = rng() * 800, [x, y] = way(u), d = Math.min(1e6, ...starts.map(([a, b]) => Math.hypot(a - x, b - y))); if (d > best) { best = d; from = u; } } starts.push(way(from)); }
    return { on, way, coat, s, shade, size: SPIDERS[coat].big * (on ? 0.4 : 0.36 + rng() ** 2 * 0.3), late: i * 0.055 + rng() * 0.16, from, fast: (on ? 34 : 62 + rng() * 50), beat: 2.2 + rng() * 2.2, phase: rng() * TAU, out: rng() * 0.7 - 0.35, legs: Math.floor(rng() * STEPS) };
  });
  // They run and stop, run and stop: never the even glide of a snake.
  const gone = (q, u) => q.from + q.fast * (u + 0.93 / q.beat * Math.sin(u * q.beat + q.phase));
  const puffs = dust(c, layers.low, list.filter((q, i) => !q.on && !(i % 3)).map((q) => { const [x, y] = q.way(gone(q, 0)); return [x, y, q.late + 0.7, 2]; }), { size: 0.34 });
  const DOWN = 0.72, set = (t, back) => {
    puffs(t, back); threads.clear(); if (t > 0 && (stays || t < STAY)) { const at = where(); m.x = at.x; m.y = at.y; }
    for (const q of list) {
      const k = clamp((t - q.late) / DOWN), later = Math.max(0, t - q.late - DOWN), run = stays ? 0 : Math.max(0, t - STAY - q.late * 0.4), u = gone(q, Math.min(later, run > 0 ? STAY + q.late * 0.4 - q.late - DOWN : Infinity));
      if (k <= 0 || t <= 0) { q.s.visible = q.shade.visible = false; continue; }
      let [x, y] = q.way(u); const [px, py] = q.way(u + 1.5); let turn = Math.atan2(py - y, px - x); if (q.on) { x += m.x; y += m.y; } let walked = u;
      if (run > 0) { const a = Math.atan2(y - m.y, x - m.x) + q.out, far = run * 190; x += Math.cos(a) * far; y += Math.sin(a) * far; turn = a; walked += far; }
      // Down on a thread: quickly, a check, then the last of the way.
      const z = (1 - out3(k)) * 1.7 + (k < 1 ? 0 : settle(later, 12, 16) * 0.05), [lx, ly] = lift(z), alpha = clamp(k * 6) * (1 - clamp((run - 0.5) / 0.45)) * (1 - back), size = q.size * near(z * 0.6), wag = k < 1 ? Math.sin(t * 13 + q.phase) * 0.35 * (1 - k) : 0;
      q.s.visible = alpha > 0; q.s.texture = spiderArt(c, q.coat, k < 1 ? (Math.floor(t * 16) + q.legs) % STEPS : Math.floor(walked / 4.2 + q.legs) % STEPS); q.s.position.set(x + lx, y + ly); q.s.scale.set(size); q.s.rotation = turn + wag; q.s.alpha = alpha;
      const [sx, sy] = cast(3 + z * 9, 4 + z * 11); lay(q.shade, x + sx, y + sy, 62 * q.size * (1 + z * 0.4), 52 * q.size * (1 + z * 0.4), alpha * mix(0.5, 0.16, clamp(z)), turn);
      const silk = (1 - clamp(later / 0.5)) * alpha; if (silk > 0.02) { const [tx, ty] = lift(1.95); threads.lineStyle(1.5, 0x1b1916, silk * 0.25).moveTo(x + lx + 1, y + ly + 1).lineTo(x + tx + 1, y + ty + 1).lineStyle(0.9, 0xf0ede4, silk * 0.75).moveTo(x + lx, y + ly).lineTo(x + tx, y + ty); }
    }
  };
  return { hit: 0.7, touch: 'jolt', shake: 0.1, settles: Infinity, lasts: stays ? Infinity : STAY + 2, grit: ['#b7b2a6', '#8f897c'], marks: list.slice(0, 16).map((q) => { const [x, y] = q.way(gone(q, 0)); return { x: x + (q.on ? m.x : 0), y: y + (q.on ? m.y : 0), w: 26, h: 26 }; }), set };
}

function trunk(c, L, D, seed) {
  const { PIXI } = c, box = new PIXI.Container(), edge = trunkEdge(L, D, seed), skin = new PIXI.TilingSprite(bark(c), L, D), mask = new PIXI.Graphics().beginFill(0xffffff).drawPolygon(edge.flat()).endFill(); skin.position.set(-L / 2, -D / 2); skin.mask = mask; skin.tilePosition.x = seed * 37;
  const over = sprite(PIXI, tex(c, `falltrunk${Math.round(L)}x${Math.round(D)}-${seed}`, L + 24, D + 24, (g, w, h) => {
    g.translate(w / 2, h / 2); const path = () => { g.beginPath(); edge.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }; g.save(); path(); g.clip();
    const l = g.createLinearGradient(0, -D / 2, 0, D / 2); for (const [k, col] of [[0, 'rgba(14,8,4,.6)'], [0.14, 'rgba(255,226,176,.1)'], [0.3, 'rgba(255,230,184,.3)'], [0.48, 'rgba(0,0,0,0)'], [0.78, 'rgba(16,9,4,.45)'], [1, 'rgba(8,4,2,.86)']]) l.addColorStop(k, col); g.fillStyle = l; g.fillRect(-w / 2, -h / 2, w, h);
    // Sawn ends: a sliver of the pale wood, seen edge on.
    for (const s of [-1, 1]) { const x = s * L / 2; g.fillStyle = '#c69f68'; g.fillRect(x - (s > 0 ? 5 : 0), -D / 2, 5, D); g.fillStyle = 'rgba(40,22,8,.75)'; g.fillRect(x - s * 5.6 - 0.5, -D / 2, 1.1, D); g.strokeStyle = 'rgba(92,60,28,.7)'; g.lineWidth = 0.5; for (let y = -D / 2; y < D / 2; y += 3.4) { g.beginPath(); g.moveTo(x - s * 5, y); g.lineTo(x, y + 1); g.stroke(); } const e = g.createLinearGradient(0, -D / 2, 0, D / 2); e.addColorStop(0, 'rgba(0,0,0,.4)'); e.addColorStop(0.3, 'rgba(255,240,200,.25)'); e.addColorStop(1, 'rgba(0,0,0,.72)'); g.fillStyle = e; g.fillRect(x - (s > 0 ? 5 : 0), -D / 2, 5, D); }
    g.restore();
    // The ropes it hung by, wound three times about it.
    for (const at of [-0.3, 0.3]) for (let k = -1; k <= 1; k++) { const x = at * L + k * 5.4, bow = 1.8; for (const [lw, col] of [[6.2, '#20150a'], [4.7, '#a98a56'], [1.5, 'rgba(242,222,172,.7)']]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(x - (lw < 2 ? 0.9 : 0), -D / 2 - 0.6); g.quadraticCurveTo(x + bow, 0, x - (lw < 2 ? 0.9 : 0), D / 2 + 0.6); g.stroke(); } g.strokeStyle = 'rgba(66,44,18,.75)'; g.lineWidth = 0.7; for (let y = -D / 2; y < D / 2; y += 3.3) { g.beginPath(); g.moveTo(x - 2, y + 1.8); g.lineTo(x + 3, y); g.stroke(); } const e = g.createLinearGradient(0, -D / 2, 0, D / 2); e.addColorStop(0, 'rgba(0,0,0,.35)'); e.addColorStop(0.35, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(8,4,0,.72)'); g.fillStyle = e; g.fillRect(x - 3, -D / 2 - 1, 6.4, D + 2); }
    path(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(20,11,5,.92)'; g.stroke();
  })); box.addChild(mask, skin, over); return { box, skin };
}
function log(c) {
  const { PIXI, r, layers, cfg } = c, rng = seeded(c.seed), lift = lifter(c), cast = caster(c), who = follows(c)(), n = cfg.amount, HIT = 0.5;
  // It lies the way there is most room for it, over whoever set it off, and rolls no farther than the region goes.
  const [one, two] = [[1, 0], [0, 1]].map(([x, y]) => [reach(c, who, -x, -y), reach(c, who, x, y)]), wide = one[0] + one[1] >= two[0] + two[1], [back0, on0] = wide ? one : two, across = Math.min(...(wide ? two : one)) * 2, room = back0 + on0, L = clamp(room * 0.96, Math.min(150, room * 1.4), 460), base = wide ? 0 : Math.PI / 2, along = room > L ? clamp(0, L / 2 - back0, on0 - L / 2) : (on0 - back0) / 2, m = { x: who.x + (wide ? along : 0), y: who.y + (wide ? 0 : along) }, aside = clamp((who.w ?? G) / 2, 30, 200) - 4;
  const list = Array.from({ length: n }, (_, i) => { const D = clamp(Math.min(r.w, r.h) * 0.2, 22, 62) * (1 - i * 0.07), long = L * (1 - (n > 1 ? rng() * 0.14 : 0)), k = trunk(c, long, D, 3 + i), shade = sprite(PIXI, tex(c, `falllogshade${Math.round(long)}x${Math.round(D)}`, long + 60, D + 60, (g, w, h) => { g.filter = 'blur(26px)'; g.fillStyle = '#000'; g.beginPath(); g.roundRect(34, 32, w - 68, h - 64, 8); g.fill(); g.filter = 'none'; })); layers.low.addChild(shade); layers.high.addChild(k.box); return { ...k, shade, D, at: i * 0.21, side: i === 1 ? -1 : 1, rolls: Math.min(n === 1 ? aside : i === 2 ? D * 0.2 : aside + 8 + D * 0.12, Math.max(8, across / 2 - D * 0.4)), turn: (rng() - 0.5) * 0.16 + (i === 2 ? 0.34 : 0), tip: (rng() < 0.5 ? -1 : 1) * 0.24, top: i === 2 }; });
  const dent = sprite(PIXI, tex(c, `fallogdent${Math.round(L)}`, L, 70, (g, w, h) => { const q = seeded(8); g.filter = 'blur(14px)'; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(20, 26, w - 40, 18); g.filter = 'none'; g.lineCap = 'round'; for (let i = 0; i < 26; i++) { let x = 24 + q() * (w - 48), y = h / 2, a = (q() < 0.5 ? -1 : 1) * (0.6 + q() * 1.9); for (let j = 0; j < 5; j++) { a += (q() - 0.5) * 0.8; const nx = x + Math.cos(a) * 5, ny = y + Math.sin(a) * 5; for (const [d, col] of [[0.7, 'rgba(230,216,190,.25)'], [0, 'rgba(10,8,6,.8)']]) { g.strokeStyle = col; g.lineWidth = 1.4 - j * 0.22; g.beginPath(); g.moveTo(x + d, y + d); g.lineTo(nx + d, ny + d); g.stroke(); } x = nx; y = ny; } } })); layers.low.addChildAt(dent, 0); dent.position.set(m.x, m.y); dent.rotation = base;
  const chipArt = (i) => tex(c, `fallchip${i}`, 22, 9, (g, w, h) => { const q = seeded(60 + i); g.beginPath(); g.moveTo(1, h / 2); g.lineTo(5 + q() * 4, 1.4); g.lineTo(w - 6, 2 + q() * 2); g.lineTo(w - 1, h / 2 + q()); g.lineTo(w - 8, h - 2); g.lineTo(4, h - 2.4); g.closePath(); g.fillStyle = i % 2 ? '#c49a62' : '#6b4d30'; g.fill(); g.strokeStyle = 'rgba(28,15,6,.9)'; g.lineWidth = 0.8; g.stroke(); g.strokeStyle = 'rgba(255,232,186,.55)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(4, h / 2 - 0.8); g.lineTo(w - 6, h / 2 - 1); g.stroke(); });
  const chips = Array.from({ length: 16 * n }, (_, i) => { const s = sprite(PIXI, chipArt(i % 5)), a = rng() * TAU; layers.low.addChild(s); return { s, along: (rng() - 0.5) * L * 0.9, a, far: 26 + rng() * 60, at: HIT + (i % n) * 0.21, big: 0.45 + rng() * 0.75, turn: rng() * TAU, spin: (rng() - 0.5) * 9 }; });
  const puffs = dust(c, layers.mid, list.flatMap((q) => Array.from({ length: 9 }, (_, i) => { const u = (i / 8 - 0.5) * L * 0.92; return [m.x + Math.cos(base) * u, m.y + Math.sin(base) * u, HIT + q.at + (i / 8) * 0.07, 6]; })), { size: 1.05 });
  return { settles: 4, hit: HIT, touch: 'crush', shake: 1.3, grit: ['#8d8477', '#6d5336', '#b0a797'], marks: [{ x: m.x, y: m.y, w: wide ? L : 66, h: wide ? 66 : L }], set(t, back) {
    puffs(t, back); const fade = 1 - back; dent.visible = t > HIT; dent.alpha = clamp((t - HIT) * 8) * fade;
    for (const q of list) {
      const u = t - q.at, k = clamp(u / HIT), later = Math.max(0, u - HIT), on = u > 0; q.box.visible = q.shade.visible = on; if (!on) continue;
      // It comes down on one end, claps flat, then rolls off whoever it hit.
      const z = (1 - k * k) * 1.5 + settle(later, 7, 12) * 0.14, roll = q.rolls * q.side * (1 - Math.exp(-Math.max(0, later - 0.12) * 3.1) * Math.cos(Math.max(0, later - 0.12) * 3.4)), clap = q.tip * (1 - k) + Math.exp(-later * 9) * Math.sin(later * 24) * 0.035, [lx, ly] = lift(z), nx = -Math.sin(base), ny = Math.cos(base), x = m.x + nx * roll, y = m.y + ny * roll;
      q.box.position.set(x + lx, y + ly); q.box.rotation = base + clap + q.turn * (0.3 + 0.7 * clamp(later * 2.4)); q.box.scale.set(near(z) * (1 - Math.abs(clap) * 0.4) + (q.top ? 0.05 : 0), near(z) + (q.top ? 0.05 : 0)); q.box.alpha = clamp(k * 7) * fade; q.skin.tilePosition.y = roll * 1.05;
      const [sx, sy] = cast(7 + z * 12, 9 + z * 15); q.shade.position.set(x + sx, y + sy); q.shade.rotation = q.box.rotation; q.shade.scale.set(1 + z * 0.12); q.shade.alpha = mix(0.8, 0.22, clamp(z / 1.5)) * clamp(k * 4) * fade;
    }
    for (const p of chips) { const u = t - p.at; p.s.visible = u > 0; if (u <= 0) continue; const e = out3(u / 0.6), air = Math.sin(clamp(u / 0.6) * Math.PI); p.s.position.set(m.x + Math.cos(base) * p.along + Math.cos(p.a) * p.far * e, m.y + Math.sin(base) * p.along + Math.sin(p.a) * p.far * e - air * 18); p.s.rotation = p.turn + p.spin * e; p.s.scale.set(p.big * (1 + air * 0.5)); p.s.alpha = fade; }
  } };
}

function chandelier(c) {
  const { PIXI, layers } = c, rng = seeded(c.seed), lift = lifter(c), cast = caster(c), m = roomFor(c, follows(c)()), size = m.size, S = size / WHEEL, HIT = 0.52, box = new PIXI.Container(), shade = sprite(PIXI, wheelShade(c));
  const blots = new PIXI.Container(); layers.low.addChild(blots, shade); layers.high.addChild(box);
  const whole = sprite(PIXI, wheelArt(c, 'all')), parts = [0, 1, 2].map((i) => { const s = sprite(PIXI, wheelArt(c, i)), a = (i + 0.5) / 3 * TAU + 0.2; box.addChild(s); return { s, a, far: 13 + rng() * 12, turn: (i - 1) * 0.13 + (rng() - 0.5) * 0.2 }; }); box.addChild(whole);
  const lights = Array.from({ length: CUPS }, (_, i) => { const a = i / CUPS * TAU, x = Math.cos(a) * RIM, y = Math.sin(a) * RIM, cup = sprite(PIXI, cupArt(c)), top = sprite(PIXI, waxTop(c)), stick = sprite(PIXI, waxSide(c, i % 3)), glow = sprite(PIXI, glowArt(c)), flame = sprite(PIXI, flameArt(c)), blot = sprite(PIXI, waxBlot(c)), dark = shadowOf(c, layers.low); box.addChild(cup, top); layers.mid.addChild(stick); layers.glow.addChild(glow, flame); blots.addChild(blot); for (const s of [glow, flame]) s.blendMode = PIXI.BLEND_MODES.ADD;
    return { long: [32, 24, 17][i % 3], a, x, y, cup, top, stick, glow, flame, blot, dark, far: size * (0.2 + rng() * 0.17), side: (rng() - 0.5) * 0.9, turn: rng() * TAU, spin: (rng() - 0.5) * 13, out: i % 3 === 0 ? 2.4 + rng() * 2.6 : 0.15 + rng() * 0.6, phase: rng() * 9 }; });
  // The chain it hung by: taut above it, then down on top of it in a heap of its own.
  const N = 40, pts = Array.from({ length: N }, () => new PIXI.Point()), dim = Array.from({ length: N }, () => new PIXI.Point()), chain = new PIXI.SimpleRope(chainArt(c), pts), under = new PIXI.SimpleRope(chainArt(c), dim); under.tint = 0; under.alpha = 0.4; layers.high.addChild(under, chain);
  const heap = Array.from({ length: N }, (_, i) => { const k = i / (N - 1), a = k * 7.4 + 0.8, q = 8 + 46 * k + Math.sin(k * 21) * 7; return [m.x + Math.cos(a) * q, m.y + Math.sin(a) * q * 0.9]; });
  const sparks = Array.from({ length: 44 }, () => { const s = sprite(PIXI, flameArt(c)); s.blendMode = PIXI.BLEND_MODES.ADD; layers.glow.addChild(s); const a = rng() * TAU; return { s, a, from: size * (0.32 + rng() * 0.14), far: 30 + rng() * 90, life: 0.3 + rng() * 0.6, big: 0.08 + rng() * 0.12 }; });
  const puffs = dust(c, layers.mid, Array.from({ length: 14 }, (_, i) => { const a = i / 14 * TAU; return [m.x + Math.cos(a) * size * 0.4, m.y + Math.sin(a) * size * 0.4, HIT, 5]; }), { size: size / 230 });
  return { settles: 7, hit: HIT, touch: 'crush', shake: 1.1, grit: ['#e4d3a6', '#8f8577', '#6b6057'], marks: [{ x: m.x, y: m.y, w: size, h: size }], set(t, back, now) {
    puffs(t, back); const on = t > 0, fade = 1 - back, k = clamp(t / HIT), later = Math.max(0, t - HIT), z = (1 - k ** 2.2) * 1.55 + settle(later, 9, 15) * 0.07, [lx, ly] = lift(z), broken = later > 0, e = out3(later / 0.45), swing = Math.sin(t * 9) * 0.07 * (1 - k);
    box.visible = shade.visible = chain.visible = under.visible = blots.visible = on; if (!on) { for (const q of lights) q.stick.visible = q.glow.visible = q.flame.visible = q.dark.visible = false; for (const q of sparks) q.s.visible = false; return; }
    box.position.set(m.x + lx, m.y + ly); box.scale.set(S * near(z)); box.rotation = swing; box.alpha = clamp(k * 6) * fade; whole.visible = !broken; for (const p of parts) { p.s.visible = broken; p.s.position.set(Math.cos(p.a) * p.far * e, Math.sin(p.a) * p.far * e); p.s.rotation = p.turn * e; }
    const [sx, sy] = cast(6 + z * 15, 8 + z * 19); shade.position.set(m.x + sx, m.y + sy); shade.scale.set(S * (1 + z * 0.14)); shade.alpha = mix(0.75, 0.24, clamp(z / 1.55)) * clamp(k * 4) * fade * (1 - 0.35 * e);
    for (const q of lights) {
      const lit = clamp((q.out - later) / 0.25) * fade, fl = 0.86 + 0.14 * Math.sin(now * 17 + q.phase) * Math.sin(now * 11.3 + q.phase * 2), ca = Math.cos(swing), sa = Math.sin(swing); let x = m.x + lx + (q.x * ca - q.y * sa) * S * near(z), y = m.y + ly + (q.x * sa + q.y * ca) * S * near(z);
      const p = parts[Math.floor((((q.a - 0.2) % TAU + TAU) % TAU) / (TAU / 3)) % 3]; q.top.visible = !broken; if (broken) { const c1 = Math.cos(p.turn * e), s1 = Math.sin(p.turn * e); q.cup.position.set(q.x * c1 - q.y * s1 + p.s.x, q.x * s1 + q.y * c1 + p.s.y); } else { q.cup.position.set(q.x, q.y); q.top.position.set(q.x, q.y); }
      const fly = out3(later / 0.75), air = Math.sin(clamp(later / 0.5) * Math.PI) * 0.5; q.stick.visible = broken; q.dark.visible = broken; if (broken) { const a = q.a + q.side * 0.6, d = size * RIM / WHEEL + q.far * fly; x = m.x + Math.cos(a) * d; y = m.y + Math.sin(a) * d; const turn = q.turn + q.spin * fly; q.stick.position.set(x, y - air * 16); q.stick.rotation = turn; q.stick.scale.set(S * 1.02 * (1 + air * 0.4)); q.stick.alpha = fade; const [dx, dy] = cast(3, 4); lay(q.dark, x + dx, y + dy, 34 * S, 15 * S, 0.5 * fade, turn); x += Math.cos(turn) * (q.long - 14) * S; y += Math.sin(turn) * (q.long - 14) * S - air * 16; }
      q.glow.visible = q.flame.visible = lit > 0.01; q.glow.position.set(x, y); q.flame.position.set(x, y); q.glow.scale.set(S * 1.25 * fl * near(z * 0.5)); q.glow.alpha = 0.75 * lit * clamp(k * 6); q.flame.scale.set(S * (broken ? 1.05 : 0.8) * fl * near(z)); q.flame.alpha = lit * clamp(k * 6);
      const a = q.a + q.side * 0.2; q.blot.position.set(m.x + Math.cos(a) * size * 0.47, m.y + Math.sin(a) * size * 0.47); q.blot.rotation = q.turn; q.blot.scale.set(S * (0.4 + 0.5 * out3(later / 1.4))); q.blot.alpha = clamp(later * 4) * 0.95 * fade;
    }
    for (let i = 0; i < N; i++) { const u = i / (N - 1), come = clamp((later - 0.02 - u * 0.4) / 0.24), high = (1 - come * come), top = z + u * 1.5, [ax, ay] = lift(top), [hx, hy] = heap[i], [bx, by] = lift(broken ? high * (0.12 + u * 1.5) : 0); const x = broken ? mix(m.x + ax, hx + bx, come) : m.x + ax, y = broken ? mix(m.y + ay, hy + by, come) : m.y + ay; pts[i].set(x, y); const [dx, dy] = cast(3 + high * 8, 4 + high * 10); dim[i].set(x + dx, y + dy); } chain.alpha = clamp(k * 6) * fade; under.alpha = 0.4 * clamp(k * 6) * fade;
    for (const q of sparks) { const u = later / q.life; q.s.visible = u > 0 && u < 1; if (!q.s.visible) continue; const d = q.from + q.far * out3(u); q.s.position.set(m.x + Math.cos(q.a) * d, m.y + Math.sin(q.a) * d - Math.sin(u * Math.PI) * 14); q.s.scale.set(q.big * (1 - u * 0.6)); q.s.alpha = 1 - u; }
  } };
}

function icicles(c) {
  const { PIXI, r, layers, cfg } = c, rng = seeded(c.seed), lift = lifter(c), cast = caster(c), m = { ...follows(c)() }, area = clamp(r.w * r.h / 40000, 0.7, 4), n = Math.min(60, Math.round([7, 12, 20][cfg.amount - 1] * area)), FALL = 0.34, list = [];
  for (let i = 0; i < n; i++) {
    let x = m.x, y = m.y; for (let go = 0; go < 40; go++) { x = r.x + (0.07 + rng() * 0.86) * r.w; y = r.y + (0.07 + rng() * 0.86) * r.h; if (c.inside(x, y) && (go > 24 || (Math.hypot(x - m.x, y - m.y) > Math.max(46, (m.w ?? 0) * 0.46) && list.every((q) => Math.hypot(q.x - x, q.y - y) > 36)))) break; } if (i === 0) { x = m.x + 8; y = m.y - 4; } else if (!c.inside(x, y)) continue;
    const cold = sprite(PIXI, rime(c)), shade = shadowOf(c, layers.low), cone = sprite(PIXI, coneArt(c, i % 4), 0, 0.5), cap = sprite(PIXI, capArt(c, i % 4)), big = 0.55 + rng() ** 1.6 * 0.75; layers.low.addChildAt(cold, 0); (i === 0 ? layers.high : layers.mid).addChild(cone, cap);
    list.push({ x, y, cold, shade, cone, cap, big, long: 0.62 * big + 0.4, at: 0.08 + i * (0.9 / n) + rng() * 0.12, stands: i > 0 && rng() < 0.45, lean: [(rng() - 0.5) * 34, (rng() - 0.5) * 22], turn: rng() * TAU, bits: Array.from({ length: 11 }, () => { const s = sprite(PIXI, shardArt(c, Math.floor(rng() * 6))); layers.mid.addChild(s); const a = rng() * TAU; return { s, a, far: 14 + rng() ** 0.7 * 54, big: (0.22 + rng() ** 1.6 * 0.6) * big, turn: a + (rng() - 0.5) * 1.4, spin: (rng() - 0.5) * 7, life: 0.35 + rng() * 0.3 }; }) });
  }
  const glints = Array.from({ length: n * 3 }, (_, i) => { const s = sprite(PIXI, flameArt(c)); s.tint = 0xbfe8ff; s.blendMode = PIXI.BLEND_MODES.ADD; layers.glow.addChild(s); const q = list[i % list.length], a = rng() * TAU; return { s, q, a, far: 20 + rng() * 60, life: 0.25 + rng() * 0.4 }; });
  const puffs = dust(c, layers.mid, list.map((q) => [q.x, q.y, q.at + FALL, 3]), { size: 0.55 });
  return { settles: 4, hit: 0.42, touch: 'jolt', shake: 0.5, grit: ['#dff3fb', '#a9d3e6', '#ffffff'], marks: list.map((q) => ({ x: q.x, y: q.y, w: 34 * q.big, h: 34 * q.big })), set(t, back) {
    puffs(t, back); const fade = 1 - back;
    for (const q of list) {
      const u = t - q.at, k = clamp(u / FALL), later = Math.max(0, u - FALL), on = u > 0 && t > 0, held = !later || q.stands; q.cone.visible = q.cap.visible = on && held; q.cold.visible = later > 0; q.shade.visible = on && held; for (const b of q.bits) b.s.visible = later > 0 && (!q.stands || b.far < 34);
      if (!on) continue; const z = (1 - k * k) * 1.7, jar = later ? Math.exp(-later * 10) * Math.sin(later * 46) * 3 : 0;
      // Point down: its tip is nearest the floor, its thick end nearest us.
      if (held) { const spot = (h) => { const [a, b] = lift(h); return [q.x + a + (q.x - m.x) * 0.16 * h, q.y + b + (q.y - m.y) * 0.16 * h]; }, [ax, ay] = spot(z), [bx0, by0] = spot(z + q.long), bx = bx0 + q.lean[0] * clamp(k * 1.2) + jar, by = by0 + q.lean[1] * clamp(k * 1.2), d = Math.hypot(bx - ax, by - ay); q.cone.position.set(ax, ay); q.cone.rotation = Math.atan2(by - ay, bx - ax); q.cone.scale.set(d / CONE, q.big * near(z + q.long * 0.7) * 0.5); q.cap.position.set(bx, by); q.cap.scale.set(q.big * near(z + q.long) * 0.46); q.cap.rotation = q.turn; q.cone.alpha = q.cap.alpha = clamp(k * 6) * fade;
        const [sx, sy] = cast(7 + z * 11, 6 + z * 13); lay(q.shade, q.x + sx, q.y + sy, 40 * q.big * (1 + z * 0.4), 26 * q.big * (1 + z * 0.4), mix(0.75, 0.2, clamp(z)) * fade * clamp(k * 4), 0.7); }
      q.cold.position.set(q.x, q.y); q.cold.rotation = q.turn; q.cold.scale.set(q.big * 0.75 * (0.4 + 0.6 * out3(later / 0.8))); q.cold.alpha = clamp(later * 3) * 0.9 * fade;
      if (later) for (const b of q.bits) { const e = out3(later / b.life), air = Math.sin(clamp(later / b.life) * Math.PI); b.s.position.set(q.x + Math.cos(b.a) * b.far * e, q.y + Math.sin(b.a) * b.far * e - air * 14); b.s.rotation = b.turn + b.spin * e; b.s.scale.set(b.big * (1 + air * 0.6)); b.s.alpha = fade; }
    }
    for (const p of glints) { const u = (t - p.q.at - FALL) / p.life; p.s.visible = u > 0 && u < 1; if (!p.s.visible) continue; const d = p.far * out3(u); p.s.position.set(p.q.x + Math.cos(p.a) * d, p.q.y + Math.sin(p.a) * d); p.s.scale.set(0.16 * (1 - u)); p.s.alpha = 0.9 * (1 - u); }
  } };
}

function sand(c) {
  const { PIXI, r, layers, cfg } = c, rng = seeded(c.seed), lift = lifter(c), cast = caster(c), where = follows(c), m = { ...where() }, POUR = [2, 2.8, 3.8][cfg.amount - 1], START = 0.32, more = [0.86, 1.06, 1.24][cfg.amount - 1];
  // One heap on whoever set it off, as wide as there is room for, and others from more cracks until the region is full.
  let base = clamp(Math.min(r.w, r.h), 90, 460); while (base > 110 && !fits(c, m.x, m.y, base * 0.45)) base -= 10;
  const at = [{ x: m.x, y: m.y, big: 1, late: 0 }], step = Math.max(base * 0.16, Math.max(r.w, r.h) / 32), free = []; for (let x = r.x + step / 2; x < r.x + r.w; x += step) for (let y = r.y + step / 2; y < r.y + r.h; y += step) if (fits(c, x, y, base * 0.34)) free.push([x, y]);
  while (at.length < HEAPS) { let best = null, far = base * 0.6; for (const [x, y] of free) { const d = Math.min(...at.map((q) => Math.hypot(q.x - x, q.y - y))); if (d > far) { far = d; best = [x, y]; } } if (!best) break; at.push({ x: best[0], y: best[1], big: 0.82 + rng() * 0.22, late: 0.1 + rng() * 0.45 }); }
  const lows = new PIXI.Container(), highs = new PIXI.Container(), slips = new PIXI.Container(), haze = new PIXI.Container(), lap = sprite(PIXI, lapArt(c)); layers.low.addChild(lows, highs, slips); layers.mid.addChild(lap); layers.high.addChild(haze);
  for (const [i, q] of at.entries()) {
    q.wide = base * more * q.big; q.shade = shadowOf(c, lows); q.apron = sprite(PIXI, heapArt(c, 'low', 51, 0.1)); q.heap = sprite(PIXI, heapArt(c, 'high', 77, 0.27)); lows.addChild(q.apron); highs.addChild(q.heap); for (const s of [q.apron, q.heap]) s.position.set(q.x, q.y); const few = i ? 0.34 : 1;
    q.runs = Array.from({ length: Math.round(26 * few) }, () => { const s = sprite(PIXI, slipArt(c), 0, 0.5); slips.addChild(s); return { s, a: rng() * TAU, at: START + 0.35 + rng() * (POUR + 0.3), life: 0.5 + rng() * 0.6, from: 0.1 + rng() * 0.18 }; });
    q.fall = Array.from({ length: Math.round(340 * few) }, () => { const s = sprite(PIXI, grains(c)); layers.high.addChild(s); return { s, off: rng(), takes: 0.36 + rng() * 0.1, a: rng() * TAU, d: Math.sqrt(rng()), big: 0.45 + rng() * 0.5, turn: rng() * TAU }; });
    q.flung = Array.from({ length: Math.round(44 * few) }, () => { const s = sprite(PIXI, grains(c)); layers.mid.addChild(s); return { s, a: rng() * TAU, far: q.wide * (0.26 + rng() * 0.2), at: START + rng() * POUR, big: 0.5 + rng() * 0.6, turn: rng() * TAU }; });
  }
  const puffs = dust(c, haze, at.flatMap((q, n) => Array.from({ length: n ? 5 : 15 }, (_, i) => { const a = rng() * TAU, d = q.wide * 0.3; return [q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, q.late + START + i / (n ? 5 : 15) * POUR, 4]; })), { size: 1.2 }); for (const s of haze.children) s.tint = 0xe6c48c;
  const slope = Math.atan2(...lift(1)), ends = POUR + 1.6; // (The grains fall in streaks along the way they come.)
  return { settles: ends + 0.6, hit: 0.36, touch: 'crush', shake: 0.35, grit: ['#d8b47a', '#b98f55', '#f0d8a2'], marks: at.map((q) => ({ x: q.x, y: q.y, w: q.wide * 0.55, h: q.wide * 0.55 })), set(t0, back) {
    puffs(t0, back); const fade = 1 - back, who = where(), held = !!who.w;
    for (const [i, q] of at.entries()) {
      const t = t0 - q.late, on = t0 > 0 && t > 0, k = clamp((t - START) / (POUR + 0.25)), grown = k ** 0.46, first = clamp((t - START) / 0.5), thin = clamp((POUR + START - t) / 0.5), { x, y, wide } = q; q.apron.visible = q.heap.visible = q.shade.visible = on && k > 0;
      q.apron.scale.set(wide / HEAP * 1.16 * (0.25 + 0.75 * out3(k * 1.5))); q.apron.alpha = first * fade; q.heap.scale.set(wide / HEAP * (0.16 + 0.84 * grown)); q.heap.alpha = first * fade; if (q.shade.visible) { const [sx, sy] = cast(8, 10); lay(q.shade, x + sx, y + sy, wide * 0.95 * grown, wide * 0.95 * grown, 0.5 * first * fade); }
      if (!i) { lap.visible = on && held && k > 0 && Math.hypot(who.x - x, who.y - y) < wide * 0.3; lap.position.set(who.x, who.y); lap.scale.set(mix(1.24, 1, clamp(k * 1.6)) * 0.98 * (who.w ?? G) / G); lap.alpha = clamp((k - 0.12) / 0.4) * fade; }
      for (const p of q.runs) { const u = (t - p.at) / p.life; p.s.visible = on && u > 0 && u < 1; if (!p.s.visible) continue; const d = wide * 0.42 * grown * (p.from + 0.62 * u); p.s.position.set(x + Math.cos(p.a) * d, y + Math.sin(p.a) * d); p.s.rotation = p.a; p.s.scale.set(wide / HEAP * (0.7 + u * 0.7), wide / HEAP * (0.7 + u * 0.5)); p.s.alpha = Math.sin(u * Math.PI) * 0.95 * fade; }
      // The stream: broad where it leaves the ceiling, thinning out as it runs dry.
      for (const p of q.fall) { const v = t / p.takes + p.off, u = v % 1, turn = Math.floor(v), born = (turn - p.off) * p.takes; p.s.visible = on && back < 1 && born > 0 && born < POUR && p.off < 0.25 + thin; if (!p.s.visible) continue; const z = (1 - u * u) * 1.9, [lx, ly] = lift(z), d = p.d * wide * 0.085 * (0.7 + chance(turn * 7 + p.off * 991) * 0.6) * near(z * 0.3), a = p.a + turn, big = p.big * near(z * 0.5); p.s.position.set(x + Math.cos(a) * d + lx, y + Math.sin(a) * d + ly); p.s.rotation = Math.PI - slope; p.s.scale.set(big, big * 2.3); p.s.alpha = clamp(u * 7) * 0.9 * fade; }
      for (const p of q.flung) { const u = (t - p.at) / 0.55; p.s.visible = on && u > 0; if (!p.s.visible) continue; const e = out3(u); p.s.position.set(x + Math.cos(p.a) * (wide * 0.12 + p.far * e), y + Math.sin(p.a) * (wide * 0.12 + p.far * e) - Math.sin(clamp(u) * Math.PI) * 12); p.s.rotation = p.turn; p.s.scale.set(p.big); p.s.alpha = 0.9 * fade; }
    }
  } };
}
const chance = (n) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };

function bones(c) {
  const { PIXI, r, layers, cfg } = c, rng = seeded(c.seed), lift = lifter(c), cast = caster(c), m = middle(r), who = follows(c)(), clear = clamp((who.w ?? G) / 2, 40, 200) + 2, area = clamp(r.w * r.h / 40000, 0.7, 4), n = Math.min(130, Math.round([24, 48, 80][cfg.amount - 1] * area)), kinds = ['skull', 'femur', 'rib', 'short', 'broken', 'rib', 'femur', 'short', 'rib', 'jaw', 'broken', 'short'], FALL = 0.36, SPAN_ = 0.95;
  const list = []; for (let i = 0; i < n; i++) {
    let x = m.x, y = m.y; for (let go = 0; go < 20; go++) { const a = rng() * TAU, d = rng() ** 0.62 * 0.47; x = m.x + Math.cos(a) * d * r.w; y = m.y + Math.sin(a) * d * r.h; if (c.inside(x, y)) break; }
    // What strikes whoever stands there glances off, and comes to rest beside them.
    if (!c.inside(x, y)) continue; const dx = x - who.x, dy = y - who.y, off = Math.hypot(dx, dy), push = off < clear ? clear + 6 + rng() * 16 - off : rng() * 14, a = off > 4 ? Math.atan2(dy, dx) + (rng() - 0.5) * 0.5 : rng() * TAU, kind = kinds[i % kinds.length], s = sprite(PIXI, boneArt(c, kind)), shade = shadowOf(c, layers.low); layers.mid.addChild(s); list.push({ x, y, ex: x + Math.cos(a) * push, ey: y + Math.sin(a) * push, off, s, shade, kind, size: 0.66 + rng() * 0.22, at: 0.06 + (i / n) * SPAN_ + rng() * 0.1, turn: rng() * TAU, spin: (rng() - 0.5) * 9, flip: 4 + rng() * 9, hops: 0.12 + rng() * 0.16, takes: 0.45 + rng() * 0.3 });
  }
  const chip = Array.from({ length: 46 }, (_, i) => { const s = new PIXI.Graphics().lineStyle(0.6, 0x3a2c18, 0.9).beginFill([0xe8d9b2, 0xcdb98d, 0xf3e8ca][i % 3]).drawPolygon([-2.6, -0.6, 0.4, -1.8, 2.6, 0.2, -0.4, 1.6]).endFill(); layers.low.addChild(s); const q = list[Math.floor(rng() * list.length)], a = rng() * TAU; return { s, q, a, far: 10 + rng() * 44, big: 0.5 + rng() * 0.9, turn: rng() * TAU }; });
  const puffs = dust(c, layers.mid, list.filter((_, i) => !(i % 3)).map((q) => [q.x, q.y, q.at + FALL, 3]), { size: 0.75 });
  return { settles: 4, hit: 0.44, touch: 'crush', shake: 0.6, grit: ['#e8d9b2', '#a8957a', '#8a8072'], marks: [{ x: m.x, y: m.y, w: r.w * 0.6, h: r.h * 0.6 }], set(t, back) {
    puffs(t, back); const fade = 1 - back;
    for (const q of list) {
      const u = t - q.at, k = clamp(u / FALL), later = Math.max(0, u - FALL), on = u > 0 && t > 0; q.s.visible = q.shade.visible = on; if (!on) continue;
      const e = out3(later / q.takes), hop = settle(later, 5.5, 13) * q.hops * 2, onHim = q.off < clear - 4 ? 0.22 * (1 - e) : 0, z = (1 - k * k) * 1.6 + hop + onHim * k, [lx, ly] = lift(z), x = mix(q.x, q.ex, e), y = mix(q.y, q.ey, e), rest = clamp(later / (q.takes * 1.1)), tumble = mix(Math.abs(Math.cos(u * q.flip)) * 0.6 + 0.4, 1, rest);
      q.s.position.set(x + lx, y + ly); q.s.rotation = q.turn + q.spin * (k * 0.6 + e * 0.5); q.s.scale.set(q.size * near(z), q.size * near(z) * tumble); q.s.alpha = clamp(k * 6) * fade; const [w, h] = BONES[q.kind]; const [sx, sy] = cast(3 + z * 12, 4 + z * 14); lay(q.shade, x + sx, y + sy, w * q.size * 1.15 * (1 + z * 0.3), Math.max(16, h) * q.size * 1.15 * (1 + z * 0.3), mix(0.6, 0.16, clamp(z)) * clamp(k * 4) * fade, q.s.rotation);
    }
    for (const p of chip) { const u = t - p.q.at - FALL; p.s.visible = u > 0; if (u <= 0) continue; const e = out3(u / 0.45); p.s.position.set(p.q.x + Math.cos(p.a) * p.far * e, p.q.y + Math.sin(p.a) * p.far * e); p.s.rotation = p.turn + e * 5; p.s.scale.set(p.big); p.s.alpha = fade; }
  } };
}

const FALLS = { spiders, log, chandelier, icicles, sand, bones };
export const FALL_LOOKS = { falls: (c) => (FALLS[c.cfg.form] ?? spiders)(c) };
