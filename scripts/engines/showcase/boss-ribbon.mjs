// The swarm arrival's ribbons: four ragged dark streams that sweep in from about five squares out, twisting, and coil
// round the boss. Pure geometry in world units, ported from the approved mock (tools/fx-gallery/boss-swarm-mock.html,
// band() and ribbons()); the kit (boss-fx.mjs ribbon()) draws it. No PIXI here; the same input gives the same ribbon.
// RIBBON_GONE: seconds; by then every ribbon has faded into the formed boss.
export const RIBBONS = 4, RIBBON_GONE = 3.5;
// Where each ribbon starts round the boss (radians), and when (seconds).
const STARTS = [-2.5, -1.0, 0.6, 2.1], BEGIN = 0.25, STAGGER = 0.18, END = 2.95, GONE = RIBBON_GONE, POINTS = 26, STEP = 0.035;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a)), sm = (k) => k * k * (3 - 2 * k);
// Smooth noise for the wobble.
const n1 = (v, s = 0) => Math.sin(v * 1.7 + s) * 0.5 + Math.sin(v * 2.9 + s * 1.3) * 0.3 + Math.sin(v * 5.3 + s * 2.1) * 0.2;

// One ribbon's centre points at time t, head first; [] before it starts and once the boss has formed.
// The mock squashed y by 0.85; a top-down map is not foreshortened, so it is round here.
export function ribbonPath({ at, R, grid, t, i, start = STARTS[i % STARTS.length] }) {
  const k = seg(t, BEGIN + i * STAGGER, END); if (k <= 0 || t > GONE) return [];
  const out = grid * 5.2, amp = grid * 0.26, head = sm(k), pts = [];
  for (let j = 0; j < POINTS; j++) {
    const u = Math.max(0, head - j * STEP); if (u <= 0 && j > 0) break;
    // In along a curve, twisting, then coiling round the boss as it closes.
    const coil = sm(seg(u, 0.55, 1)), r = lerp(out, R * 0.4, u) * (1 - coil * 0.3), ang = start + u * 2.2 + coil * 3.5 + n1(u * 4 + i, t) * 0.18;
    const twist = Math.sin(u * 11 + t * 6 + i) * amp * (1 - coil);
    pts.push({ x: at.x + Math.cos(ang) * r - Math.sin(ang) * twist, y: at.y + Math.sin(ang) * r + Math.cos(ang) * twist });
  }
  return pts;
}

// Its width, strength and wingbeat clock at time t: it narrows as it tightens and fades as the boss forms.
export function ribbonStyle({ grid, t, i }) {
  return { wide: grid * 0.37 * (1 - 0.4 * sm(seg(t, 2.4, 3.2))), alpha: 0.88 * (1 - seg(t, 3.0, GONE)), flick: t * 34 + i };
}

// The two sides of the band, [x, y] each, tapered to a point at both ends. Each side breathes on its own, so the edge
// churns and reads as many bodies, not one smooth tentacle.
export function ribbonOutline(pts, wide, flick) {
  const left = [], right = [], n = pts.length;
  if (n < 2) return { left, right };
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const k = i / (n - 1), taper = Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.8;
    const wl = wide * taper * (1 + 0.35 * n1(i * 1.3 + flick * 0.15, 1) + 0.15 * Math.sin(flick + i * 2.1));
    const wr = wide * taper * (1 + 0.35 * n1(i * 1.1 + flick * 0.15, 7) + 0.15 * Math.sin(flick * 1.3 + i * 1.7));
    left.push([pts[i].x - dy / d * wl, pts[i].y + dx / d * wl]); right.push([pts[i].x + dy / d * wr, pts[i].y - dx / d * wr]);
  }
  return { left, right };
}

// Wings catching the light inside it: short lit strokes along the flow that flicker, scattered at odd offsets, lengths and
// tilts (no lane-marking rows). [[x0, y0, x1, y1, alpha, width]], alpha before the ribbon's own; strokes, never dots.
export function ribbonStreaks(pts, wide, flick) {
  const out = [];
  for (let i = 1; i < pts.length - 1; i++) for (let m = 0; m < 2; m++) {
    const h = Math.sin(i * 12.9898 + m * 78.233) * 43758.5453, rr = h - Math.floor(h), on = Math.sin(flick * (2 + rr) + i * 2.7 + m * 3.1); if (on < 0.45) continue;
    const p = pts[i], q = pts[i + 1], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, off = (rr * 2 - 1) * wide * 0.7, len = d * (0.35 + rr * 0.6) * 1.4, tilt = (rr - 0.5) * 0.9;
    // Where the coil packs its points close, a stroke would shrink to a dot: leave it out.
    if (len <= 3) continue;
    const ux = dx / d, uy = dy / d, vx = ux * Math.cos(tilt) - uy * Math.sin(tilt), vy = ux * Math.sin(tilt) + uy * Math.cos(tilt), sx = p.x - uy * off, sy = p.y + ux * off;
    out.push([sx, sy, sx + vx * len, sy + vy * len, 0.5 * on, 1 + rr * 0.8]);
  }
  return out;
}
