// The looks that go with real walls, from straight above: a cage dropped round the region and a wall that falls along a line; and the
// one huge boulder of the falling rocks.
import { METALS } from './trap-model.mjs';
import { LANDS as LAND, dividerEnds, landsAt, sidesOf } from './trap-walls.mjs';
import { G, clamp, mix, out3, seeded, tex, sprite, wear, softDisc, dust } from './trap-paint.mjs';

const TAU = Math.PI * 2;
const STONE = { edge: '#1d1b1a', dark: '#4d4a47', mid: '#79746d', light: '#aca598' };

// A round bar lying across: dark under edge, a lit band near its top.
const rod = (g, m, x, y, w, h) => {
  g.fillStyle = m.edge; g.fillRect(x, y, w, h);
  const l = g.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, m.mid); l.addColorStop(0.28, m.light); l.addColorStop(0.5, m.mid); l.addColorStop(1, m.dark);
  g.fillStyle = l; g.fillRect(x, y + 1.1, w, h - 2.2);
};
const plate = (g, m, x, y, w, h) => {
  g.fillStyle = m.edge; g.fillRect(x, y, w, h); const l = g.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, m.light); l.addColorStop(0.16, m.mid); l.addColorStop(1, m.dark);
  g.fillStyle = l; g.fillRect(x, y + 1.2, w, h - 2.4); g.fillStyle = m.light; g.globalAlpha = 0.55; g.fillRect(x, y + 1.4, w, 0.9); g.globalAlpha = 1;
};
// The end of an upright bar, looked down on.
const knob = (g, m, x, y, r) => {
  g.fillStyle = m.edge; g.beginPath(); g.arc(x + 0.5, y + 0.7, r + 1.3, 0, TAU); g.fill();
  const l = g.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r); l.addColorStop(0, m.light); l.addColorStop(0.55, m.mid); l.addColorStop(1, m.dark); g.fillStyle = l; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
};
const PIECES = {
  rail: [100, 15, (g, m) => { plate(g, m, 0, 0.5, 100, 14); for (const x of [12.5, 37.5, 62.5, 87.5]) knob(g, m, x, 7.6, 3.7); wear(g, 100, 15, seeded(4), 70, '#fff', m.edge); }],
  roof: [100, 7, (g, m) => { rod(g, m, 0, 0, 100, 7); wear(g, 100, 7, seeded(6), 30, '#fff', m.edge); }],
  // Two beams, and the ends of the bars standing between them.
  gate: [100, 34, (g, m) => {
    g.fillStyle = m.edge; g.globalAlpha = 0.55; g.fillRect(0, 6, 100, 22); g.globalAlpha = 1; plate(g, m, 0, 0.5, 100, 9.5); plate(g, m, 0, 24, 100, 9.5);
    for (const x of [12.5, 37.5, 62.5, 87.5]) { g.save(); g.translate(x, 0); g.rotate(Math.PI / 2); rod(g, m, 6, -3, 22, 6); g.restore(); knob(g, m, x, 17, 5.4); }
    for (const x of [25, 50, 75, 100, 0]) for (const y of [5.2, 28.8]) knob(g, m, x, y, 1.8); wear(g, 100, 34, seeded(9), 110, '#fff', m.edge);
  }],
};
const piece = (c, name, metal) => { const [w, h, draw] = PIECES[name]; return tex(c, `wall${name}${metal}`, w, h, (g) => draw(g, METALS[metal])); };
const post = (c, metal, size) => tex(c, `wallpost${metal}${size}`, size, size, (g) => {
  const m = METALS[metal], s = size, o = 1.2; g.fillStyle = m.edge; g.fillRect(0, 0, s, s); const mid = s / 2, sides = [[[o, o], [s - o, o], m.light], [[s - o, o], [s - o, s - o], m.dark], [[s - o, s - o], [o, s - o], m.dark], [[o, s - o], [o, o], m.mid]];
  sides.forEach(([a, b, col], i) => { g.fillStyle = col; g.globalAlpha = i === 2 ? 0.8 : 1; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(mid, mid); g.closePath(); g.fill(); g.globalAlpha = 1; });
  g.strokeStyle = m.edge; g.lineWidth = 0.5; g.beginPath(); g.moveTo(o, o); g.lineTo(s - o, s - o); g.moveTo(s - o, o); g.lineTo(o, s - o); g.stroke(); wear(g, s, s, seeded(7), 24, '#fff', m.edge);
});
// Dressed blocks, two rows, no two alike.
export const masonry = (c, v) => tex(c, `wallstone${v}`, 100, 34, (g) => {
  const rng = seeded(31 + v * 17); g.fillStyle = STONE.edge; g.fillRect(0, 0, 100, 34);
  for (let row = 0; row < 2; row++) { let x = 0; while (x < 100) { let w = 22 + rng() * 20; if (100 - x - w < 14) w = 100 - x; const y = 1.3 + row * 16.2, h = 15, k = rng();
    const l = g.createLinearGradient(x, y, x + w * 0.35, y + h); l.addColorStop(0, STONE.light); l.addColorStop(0.3, STONE.mid); l.addColorStop(1, STONE.dark); g.fillStyle = l; g.beginPath(); const q = 1.6, a = x + 0.7, b = x + w - 0.7; g.moveTo(a + q, y); g.lineTo(b - q * (0.5 + k), y + k * 0.7); g.lineTo(b, y + h - q); g.lineTo(b - q, y + h); g.lineTo(a + q * k, y + h - 0.4); g.lineTo(a, y + q); g.closePath(); g.fill();
    g.fillStyle = k < 0.5 ? 'rgba(20,16,12,.16)' : 'rgba(255,246,226,.09)'; g.fill(); for (let i = 0; i < 16; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(20,18,16,.28)' : 'rgba(255,248,230,.18)'; g.beginPath(); g.arc(a + 2 + rng() * (w - 5), y + 2 + rng() * (h - 4), 0.3 + rng() * 0.8, 0, TAU); g.fill(); }
    if (k > 0.72) { g.strokeStyle = 'rgba(20,17,15,.7)'; g.lineWidth = 0.6; g.beginPath(); let px = a + w * 0.4, py = y; g.moveTo(px, py); while (py < y + h * 0.75) { px += (rng() - 0.5) * 5; py += 2 + rng() * 2; g.lineTo(px, py); } g.stroke(); } x += w; } }
  wear(g, 100, 34, seeded(3 + v), 120, '#fff6e0', STONE.edge);
});
const floorCracks = (c, v) => tex(c, `wallcrack${v}`, 100, 110, (g) => {
  const rng = seeded(51 + v * 13); g.lineCap = 'round'; const limb = (x, y, a, l, w) => { for (const [d, col, z] of [[0.8, 'rgba(226,214,190,.3)', 0.6], [0, 'rgba(8,7,6,.9)', 1]]) { const r = seeded(Math.round(x * 7 + y)); let px = x, py = y, b = a; const n = 7; for (let i = 0; i < n; i++) { b += (r() - 0.5) * 0.9; const nx = px + Math.cos(b) * l / n, ny = py + Math.sin(b) * l / n; g.lineWidth = Math.max(0.3, w * (1 - i / n) * z); g.strokeStyle = col; g.beginPath(); g.moveTo(px + d, py + d); g.lineTo(nx + d, ny + d); g.stroke(); px = nx; py = ny; } } };
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) limb(12 + i * 25 + rng() * 10, 55 + side * 10, side * Math.PI / 2 + (rng() - 0.5) * 1.3, 18 + rng() * 26, 2.2);
});

// Pieces laid end to end from a to b, each stretched a little to fit, its lit side always toward the light (up and left).
export const lay = (PIXI, into, a, b, pick, { h = null, far = 100 } = {}) => {
  const dx = b.x - a.x, dy = b.y - a.y, long = Math.hypot(dx, dy); if (long < 1) return; const n = Math.max(1, Math.round(long / far)), turn = Math.atan2(dy, dx), lit = Math.cos(turn) * 0.8 - Math.sin(turn) * 0.6 >= 0 ? 1 : -1;
  for (let i = 0; i < n; i++) { const s = sprite(PIXI, pick(i)), k = (i + 0.5) / n; s.position.set(a.x + dx * k, a.y + dy * k); s.rotation = turn; s.scale.set((long / n + 0.4) / 100, lit * (h ?? 1)); into.addChild(s); }
};
/** How a thing dropped from above is seen: big and faint near the eye, its shadow far off, then down with a small hop. */
function falls(c, { solid, shade, at, high, puffs, after = () => {}, hit = LAND }) {
  for (const p of [solid, shade]) { p.pivot.set(at.x, at.y); p.position.set(at.x, at.y); }
  return (t, back) => {
    puffs(t); after(t, back); const on = t > 0 && back < 1; solid.visible = shade.visible = on; if (!on) return;
    const k = clamp(t / hit), later = Math.max(0, t - hit), hop = Math.exp(-later * 9) * Math.abs(Math.sin(later * 17)) * 0.1, up = Math.max(1 - k ** 2.2, hop, back ** 1.6), seen = clamp(t * 9) * (1 - clamp((back - 0.35) / 0.65));
    solid.scale.set(1 + up * high); solid.position.set(at.x, at.y - up * 16); solid.alpha = seen; shade.scale.set(1 + up * high * 0.55); shade.position.set(at.x + 5 + up * 40, at.y + 7 + up * 52); shade.alpha = mix(0.55, 0.16, up) * seen;
  };
}
/** A wall that does not drop: up out of a slot in the floor, or along a groove from an end or both. `a` and `b` its ends, `wide` the
 *  slot, `build(into, a, b)` lays the wall between two points, `posts(into)` what its groove runs between. */
function comes(c, from, { a, b, wide, lands, build, posts, puffs }) {
  const { PIXI, layers } = c, at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, long = Math.hypot(b.x - a.x, b.y - a.y), turn = Math.atan2(b.y - a.y, b.x - a.x), u = { x: Math.cos(turn), y: Math.sin(turn) }, up = from === 'below', half = wide / 2, low = c.cast(5, 7);
  const along = (g) => { g.position.set(at.x, at.y); g.rotation = turn; return g; }, over = up ? 1.5 : 0, cutter = () => along(new PIXI.Graphics()).beginFill(0xffffff).drawRect(-long / 2 - over, -half, long + over * 2, wide).endFill();
  // The floor it opens: a deep slot as wide as the wall, or a groove it runs in.
  const slot = along(new PIXI.Graphics()); if (up) slot.beginFill(0x0b0907, 0.96).drawRect(-long / 2 - 2, -half - 1.5, long + 4, wide + 3).endFill().lineStyle(1, 0x8a8073, 0.5).moveTo(-long / 2 - 2, half + 1.5).lineTo(long / 2 + 2, half + 1.5);
  else { slot.beginFill(0x15110e, 0.9).drawRect(-long / 2, -8, long, 16).endFill(); for (const y of [-4, 4]) slot.lineStyle(1.4, 0x0a0807, 0.9).moveTo(-long / 2, y).lineTo(long / 2, y).lineStyle(0.7, 0x776e62, 0.55).moveTo(-long / 2, y + 1.3).lineTo(long / 2, y + 1.3); }
  const runs = up ? [[a, b, 0]] : from === 'both' ? [[a, at, -1], [at, b, 1]] : [[a, b, from === 'start' ? -1 : 1]], group = (shade) => {
    const box = new PIXI.Container(), cut = cutter(), movers = runs.map(([p, q, way]) => { const m = new PIXI.Container(); build(m, p, q); if (up) m.pivot.set(at.x, at.y); if (shade) darkened(m); m.mask = cut; box.addChild(m); return { m, way, far: Math.hypot(q.x - p.x, q.y - p.y) }; }), ends = new PIXI.Container(); if (!up) posts(ends); if (shade) darkened(ends); box.addChild(cut, ends); return { box, cut, movers, ends };
  };
  const shade = group(true), solid = group(false); layers.low.addChild(slot, shade.box); layers.high.addChild(solid.box); shade.box.alpha = 0.5;
  return (t, back) => {
    puffs(t); const on = t > 0 && back < 1; slot.visible = shade.box.visible = solid.box.visible = on; if (!on) return;
    const k = clamp(t / lands), gone = 1 - back, open = up ? Math.min(clamp(k / 0.22), clamp(gone / 0.18)) : 1, way = up ? clamp((k - 0.14) / 0.86) ** 1.5 * clamp((gone - 0.12) / 0.88) : k ** 1.7 * clamp((gone - 0.15) / 0.85);
    slot.alpha = up ? 1 : clamp(t * 12) * clamp(gone / 0.15); slot.scale.y = Math.max(0.02, open);
    for (const { box, cut, movers, ends } of [shade, solid]) {
      ends.alpha = slot.alpha; if (up) cut.scale.y = Math.max(0.02, open);
      for (const { m, way: side, far } of movers) { m.visible = way > 0; if (up) { m.position.set(at.x, at.y); m.scale.set(0.8 + 0.2 * way); if (box === solid.box) { const v = Math.round(60 + 195 * way ** 1.4), dye = v * 0x10101; for (const s of m.children) s.tint = dye; } } else m.position.set(u.x * side * far * (1 - way), u.y * side * far * (1 - way)); }
    }
    shade.box.position.set(low.x * (up ? way : 1), low.y * (up ? way : 1)); if (up) shade.box.visible = way > 0.6;
  };
}
const darkened = (box) => { for (const s of box.children) s.tint = 0; };

// Where a straight line across the region runs inside it: pairs of ends.
function spans(outline, v, down) {
  const cuts = []; for (const o of outline) for (let i = 0; i < o.length; i += 2) { const p = [o[i], o[i + 1]], q = [o[(i + 2) % o.length], o[(i + 3) % o.length]], [m, n] = down ? [0, 1] : [1, 0]; if ((p[m] > v) !== (q[m] > v)) cuts.push(p[n] + (v - p[m]) / (q[m] - p[m]) * (q[n] - p[n])); }
  cuts.sort((x, y) => x - y); return Array.from({ length: cuts.length >> 1 }, (_, i) => [cuts[i * 2], cuts[i * 2 + 1]]);
}


// Whether an outline turns enough at a corner to want a post there: a round one has none.
const turns = (o, i) => { const n = o.length, a = Math.atan2(o[i + 1] - o[(i + n - 1) % n], o[i] - o[(i + n - 2) % n]), b = Math.atan2(o[(i + 3) % n] - o[i + 1], o[(i + 2) % n] - o[i]); return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) > 0.45; };

export const WALL_LOOKS = {
  cage(c) {
    const { PIXI, r, layers, cfg } = c, solid = new PIXI.Container(), shade = new PIXI.Container(), at = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    const whole = c.areas.length ? c.areas.flatMap((a) => [a, ...a.holes]) : [[r.x, r.y, r.x + r.w, r.y, r.x + r.w, r.y + r.h, r.x, r.y + r.h]], outline = whole.map((o) => sidesOf(o, G / 4).flatMap((p) => [p.x, p.y])), rail = piece(c, 'rail', cfg.metal), roof = piece(c, 'roof', cfg.metal), cap = post(c, cfg.metal, 22), dusty = [];
    // The bars across the top, two to a square and never over its middle, where a creature stands; cut to the region.
    const bars = (into) => { const each = Math.max(G / 2, Math.max(r.w, r.h) / 16); for (const down of [false, true]) { const wide = down ? r.w : r.h, n = Math.max(1, Math.round(wide / each)); for (let i = 0; i < n; i++) { const v = (down ? r.x : r.y) + wide * (i + 0.5) / n; for (const [p, q] of spans(whole, v, down)) lay(PIXI, into, down ? { x: v, y: p } : { x: p, y: v }, down ? { x: v, y: q } : { x: q, y: v }, () => roof); } } };
    const frame = (into) => { for (const o of outline) for (let i = 0; i < o.length; i += 2) lay(PIXI, into, { x: o[i], y: o[i + 1] }, { x: o[(i + 2) % o.length], y: o[(i + 3) % o.length] }, () => rail); for (const o of outline) for (let i = 0; i < o.length; i += 2) if (turns(o, i)) { const p = sprite(PIXI, cap); p.position.set(o[i], o[i + 1]); into.addChild(p); } };
    bars(solid); frame(solid); bars(shade); frame(shade); darkened(shade); layers.low.addChild(shade); layers.high.addChild(solid);
    for (const o of outline) for (let i = 0; i < o.length; i += 2) { const x = o[i], y = o[i + 1], dx = o[(i + 2) % o.length] - x, dy = o[(i + 3) % o.length] - y, n = Math.max(1, Math.round(Math.hypot(dx, dy) / 70)); for (let j = 0; j < n && dusty.length < 40; j++) dusty.push([x + dx * (j + 0.5) / n, y + dy * (j + 0.5) / n, LAND, 3]); }
    const puffs = dust(c, layers.mid, dusty, { size: 0.8 }), set = falls(c, { solid, shade, at, high: 0.42, puffs });
    return { settles: 2.2, hit: LAND, touch: 'pin', shake: 0.6, set };
  },
  divider(c) {
    const { PIXI, layers, cfg } = c, [a, b] = dividerEnds(cfg, c.box, c.grid).map((p) => c.into(p.x / c.s, p.y / c.s)), stone = cfg.form !== 'portcullis', solid = new PIXI.Container(), shade = new PIXI.Container(), marks = new PIXI.Container(), at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (cfg.comes && cfg.comes !== 'above') {
      const lands = landsAt(cfg), long = Math.hypot(b.x - a.x, b.y - a.y), n = Math.min(20, Math.max(3, Math.round(long / 60))), on = (k, when, many) => [mix(a.x, b.x, k), mix(a.y, b.y, k), when, many], hits = { start: 1, end: 0, both: 0.5 }[cfg.comes];
      const spots = hits === undefined ? Array.from({ length: n }, (_, i) => [on((i + 0.5) / n, 0.06, 2), on((i + 0.5) / n, lands, 4)]).flat() : [on(hits, lands, stone ? 16 : 7), ...Array.from({ length: n }, (_, i) => { const k = (i + 0.5) / n, run = cfg.comes === 'start' ? k : cfg.comes === 'end' ? 1 - k : 1 - Math.abs(k * 2 - 1); return on(k, lands * run ** (1 / 1.7), 3); })];
      const build = (into, p, q) => lay(PIXI, into, p, q, stone ? (i) => masonry(c, i % 3) : () => piece(c, 'gate', cfg.metal), { h: stone ? 1.35 : 1 }), posts = (into) => { if (!stone) for (const p of [a, b]) { const s = sprite(PIXI, post(c, cfg.metal, 42)); s.position.set(p.x, p.y); into.addChild(s); } };
      return { settles: lands + 1.9, hit: lands, touch: 'jolt', shake: stone ? 0.8 : 0.5, set: comes(c, cfg.comes, { a, b, wide: stone ? 46 : 36, lands, build, posts, puffs: dust(c, layers.mid, spots, { size: stone ? 1.1 : 0.8 }) }) };
    }
    const under = new PIXI.Container(), foot = sprite(PIXI, softDisc(c)), long = Math.hypot(b.x - a.x, b.y - a.y), turn = Math.atan2(b.y - a.y, b.x - a.x); foot.position.set(at.x, at.y); foot.rotation = turn; foot.scale.set(long / 50, stone ? 1.7 : 1.1); under.addChild(foot);
    const build = (into) => { lay(PIXI, into, a, b, stone ? (i) => masonry(c, i % 3) : () => piece(c, 'gate', cfg.metal), { h: stone ? 1.35 : 1 }); if (!stone) for (const p of [a, b]) { const s = sprite(PIXI, post(c, cfg.metal, 42)); s.position.set(p.x, p.y); into.addChild(s); } };
    build(solid); build(shade); darkened(shade); if (stone) lay(PIXI, marks, a, b, (i) => floorCracks(c, i % 2)); layers.low.addChild(marks, under, shade); layers.high.addChild(solid);
    const n = Math.min(24, Math.max(2, Math.round(long / 45))), puffs = dust(c, layers.mid, Array.from({ length: n }, (_, i) => [mix(a.x, b.x, (i + 0.5) / n), mix(a.y, b.y, (i + 0.5) / n), LAND, stone ? 9 : 4]), { size: stone ? 1.5 : 0.9 });
    const after = (t, back) => { marks.visible = t > LAND; marks.alpha = 0.9 * (1 - back); under.visible = t > 0 && back < 1; under.alpha = 0.7 * clamp(t / LAND) ** 3 * (1 - out3(back)); };
    return { settles: 2.2, hit: LAND, touch: 'jolt', shake: stone ? 1 : 0.6, set: falls(c, { solid, shade, at, high: stone ? 0.4 : 0.36, puffs, after }) };
  },
};
// One huge boulder, as wide as the region: its shadow gathers first, then it comes down and breaks up round whoever it hit.
// A block of living rock from above, S across: broken faces, each lit by how it leans to the light (up and left), then grain, wear and cracks.
const stoneBlock = (c, key, S, seed, rings, cracked) => tex(c, key, S, S, (g) => {
  const rng = seeded(seed), C = S / 2, R = S * 0.46, n = rings > 3 ? 15 : 9, rim = Array.from({ length: n }, () => 0.86 + rng() * 0.14), pts = [[{ x: C, y: C, z: R * 0.72 }]];
  for (let q = 1; q <= rings; q++) pts.push(Array.from({ length: n }, (_, i) => { const k = q / rings, a = (i + (q % 2) * 0.5 + (rng() - 0.5) * 0.55) / n * TAU, far = R * (q === rings ? rim[i] : k * (0.9 + rng() * 0.16)); return { x: C + Math.cos(a) * far, y: C + Math.sin(a) * far * 0.94, z: q === rings ? 0 : R * 0.72 * Math.sqrt(1 - (k * 0.93) ** 2) * (0.84 + rng() * 0.3) }; }));
  const edge = pts[rings], outline = () => { g.beginPath(); edge.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); };
  const face = (a, b, d) => { const u = [b.x - a.x, b.y - a.y, b.z - a.z], v = [d.x - a.x, d.y - a.y, d.z - a.z]; let m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...m) || 1; m = m.map((w) => w / l * (m[2] < 0 ? -1 : 1)); const lit = clamp(m[0] * -0.5 + m[1] * -0.55 + m[2] * 0.67), s = 0.3 + lit * 0.82 + (rng() - 0.5) * 0.07; g.fillStyle = `rgb(${[132, 125, 115].map((w) => Math.round(clamp(w * s, 0, 235))).join()})`; g.strokeStyle = g.fillStyle; g.lineWidth = 0.8; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(d.x, d.y); g.closePath(); g.fill(); g.stroke(); };
  g.lineJoin = 'round'; // (Its top is a few broad faces that meet off to one side, never a star at the middle.)
  { const top = pts[1], a = Math.floor(rng() * n), cut = [a, a + Math.round(n * 0.27), a + Math.round(n * 0.6)].map((i) => i % n); for (const z of top) z.z = R * 0.72 * (0.9 + (z.x - C) / R * 0.12 + (z.y - C) / R * 0.1); for (let j = 0; j < 3; j++) { let i = cut[j]; const s = 0.88 + [0.1, -0.02, -0.12][j]; g.fillStyle = `rgb(${[132, 125, 115].map((w) => Math.round(w * s)).join()})`; g.beginPath(); g.moveTo(C - R * 0.05, C + R * 0.06); g.lineTo(top[i].x, top[i].y); while (i !== cut[(j + 1) % 3]) { i = (i + 1) % n; g.lineTo(top[i].x, top[i].y); } g.closePath(); g.fill(); } }
  for (let q = 1; q < rings; q++) for (let i = 0; i < n; i++) { const a = pts[q][i], b = pts[q][(i + 1) % n], o = pts[q + 1], d = o[q % 2 ? (i + 1) % n : i], e = o[q % 2 ? i : (i + n - 1) % n]; face(a, b, d); face(a, d, e); }
  g.save(); outline(); g.clip();
  for (let i = 0; i < 60; i++) { const x = rng() * S, y = rng() * S, r = S * (0.03 + rng() * 0.12), l = g.createRadialGradient(x, y, 0, x, y, r), k = rng(); const col = k < 0.45 ? '24,20,16' : k < 0.85 ? '214,204,184' : '96,102,62'; l.addColorStop(0, `rgba(${col},${0.05 + rng() * 0.1})`); l.addColorStop(1, `rgba(${col},0)`); g.fillStyle = l; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < S * 5; i++) { g.fillStyle = rng() < 0.55 ? 'rgba(18,15,12,.3)' : 'rgba(255,246,224,.22)'; g.beginPath(); g.arc(rng() * S, rng() * S, 0.25 + rng() ** 3 * 1.1, 0, TAU); g.fill(); }
  if (cracked) for (let i = 0; i < 6; i++) { let a = rng() * TAU, x = C + Math.cos(a) * R * 0.98, y = C + Math.sin(a) * R * 0.92, w = 2.1; a += Math.PI + (rng() - 0.5) * 0.7; for (let j = 0; j < 9; j++) { a += (rng() - 0.5) * 1.1; const l = R * (0.05 + rng() * 0.07), nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l; for (const [d, col, z] of [[0.9, 'rgba(255,244,220,.3)', 0.55], [0, 'rgba(12,10,8,.85)', 1]]) { g.lineWidth = w * z; g.strokeStyle = col; g.beginPath(); g.moveTo(x + d, y + d); g.lineTo(nx + d, ny + d); g.stroke(); } x = nx; y = ny; w *= 0.82; } }
  const l = g.createRadialGradient(C - R * 0.3, C - R * 0.34, R * 0.2, C, C, R * 1.04); l.addColorStop(0, 'rgba(255,244,220,.1)'); l.addColorStop(0.5, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(8,6,5,.62)'); g.fillStyle = l; g.fillRect(0, 0, S, S); g.restore();
  wear(g, S, S, seeded(seed + 1), Math.round(S * 1.6), '#fff2d8', '#15120f', 0.8); outline(); g.lineWidth = 1.5; g.strokeStyle = 'rgba(18,15,13,.9)'; g.stroke();
});
const crater = (c) => tex(c, 'bouldercrater', 200, 200, (g) => {
  const rng = seeded(77), limb = (x, y, a, l, w) => { let px = x, py = y; const n = 9; for (let i = 0; i < n; i++) { a += (rng() - 0.5) * 0.7; const nx = px + Math.cos(a) * l / n, ny = py + Math.sin(a) * l / n; for (const [d, col, z] of [[0.8, 'rgba(226,214,190,.3)', 0.6], [0, 'rgba(8,7,6,.9)', 1]]) { g.lineWidth = Math.max(0.3, w * (1 - i / n) * z); g.strokeStyle = col; g.beginPath(); g.moveTo(px + d, py + d); g.lineTo(nx + d, ny + d); g.stroke(); } px = nx; py = ny; if (w > 1.4 && rng() < 0.3) limb(px, py, a + (rng() < 0.5 ? -0.8 : 0.8), l * 0.35, w * 0.5); } };
  const d = g.createRadialGradient(100, 100, 10, 100, 100, 62); d.addColorStop(0, 'rgba(0,0,0,.6)'); d.addColorStop(0.7, 'rgba(0,0,0,.35)'); d.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = d; g.fillRect(0, 0, 200, 200); g.lineCap = 'round'; for (let i = 0; i < 15; i++) limb(100, 100, i / 15 * TAU + rng() * 0.3, 58 + rng() * 30, 1.7);
});
export function boulder(c) {
  const { PIXI, r, layers } = c, size = clamp(Math.min(r.w, r.h), 90, 420), at = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, hit = 0.62, rng = seeded(c.seed ?? 7);
  const many = Math.round(clamp(size / 7, 16, 60)), chunk = (i) => stoneBlock(c, `boulderbit${i}`, 70, 300 + i * 19, 3, false), shade = sprite(PIXI, softDisc(c)), hole = sprite(PIXI, crater(c)), s = sprite(PIXI, stoneBlock(c, 'boulderwhole', 300, 23, 5, true)); layers.low.addChild(hole, shade); hole.position.set(at.x, at.y); hole.scale.set(size / 118);
  const bits = Array.from({ length: many }, (_, i) => { const p = sprite(PIXI, chunk(i % 7)), a = i / many * TAU + (rng() - 0.5) * 0.3; layers.mid.addChild(p); return { p, a, far: size * (0.36 + rng() * 0.26), big: Math.min(size, 260) * (0.06 + rng() ** 2 * 0.24), turn: rng() * TAU, spin: (rng() - 0.5) * 5, takes: 0.4 + rng() * 0.3 }; }); layers.high.addChild(s);
  const puffs = dust(c, layers.high, [[at.x, at.y, hit, 26], ...Array.from({ length: 10 }, (_, i) => [at.x + Math.cos(i / 10 * TAU) * size * 0.42, at.y + Math.sin(i / 10 * TAU) * size * 0.42, hit, 5])], { size: size / 115 }), whole = size / (300 * 0.92);
  return { settles: 3, hit, touch: 'crush', shake: 1.6, grit: ['#8f877a', '#6c655b', '#b5ab9a'], marks: [{ x: at.x, y: at.y, w: size, h: size }], set(t, back) {
    puffs(t); const on = t > 0 && back < 1, k = clamp(t / hit), high = 1 - k ** 2.3, later = Math.max(0, t - hit), hop = Math.exp(-later * 8) * Math.abs(Math.sin(later * 13)) * 0.06, gone = clamp((later - 0.05) / 0.16), fade = 1 - back;
    hole.visible = t > hit; hole.alpha = fade; shade.visible = on; s.visible = on && t > hit * 0.45 && gone < 1; shade.position.set(at.x + 8 * k, at.y + 10 * k); shade.scale.set(size / 42 * (0.45 + 0.55 * k)); shade.alpha = k * 0.85 * (1 - gone) * fade;
    s.position.set(at.x - high * 20, at.y - high * 60); s.scale.set(whole * (1 + high * 1.7 + hop) * (1 + gone * 0.12)); s.rotation = -0.5 * high; s.alpha = clamp((t - hit * 0.45) * 9) * (1 - gone) * fade;
    for (const b of bits) { b.p.visible = later > 0.04 && back < 1; if (!b.p.visible) continue; const e = out3(later / b.takes), air = Math.sin(clamp(later / b.takes) * Math.PI) * 0.35; b.p.position.set(at.x + Math.cos(b.a) * b.far * e, at.y + Math.sin(b.a) * b.far * e - air * 20); b.p.scale.set(b.big / (70 * 0.92) * (1 + air)); b.p.rotation = b.turn + b.spin * e; b.p.alpha = fade; }
  } };
}
