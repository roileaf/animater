// Running water breaking on what stands in it: rocks, an island, a pier, a tile ticked "Waves break on it". Seen from straight above:
// the water piles into a smooth bulge ahead of it and breaks in ragged, muted foam there, peels off its flanks into a V, and leaves
// slack dark water behind it with eddies where the sides close. All of it grows with the current. The water engine draws it
// (water-engine.mjs); this works out where: how near a rock is, how the water lies round it, and which rocks the map's own picture shows.

// How far round a rock its cushion and foam reach, in squares.
export const ROCK_REACH = 0.9;
// Which water breaks on rocks: what runs. A still pool, the sea (it has its own breakers) and a fall do not.
export const rocksBreak = (kind) => kind === 'river' || kind === 'rapids';
// Whether the sea's waves break on a token (pure): one ticked "Waves break on it" always (a ship), any token in a sea switched to
// "Waves break on tokens" (flags.animater.tokensBreak), off unless switched on: a party wading the surf rebuilds the sea at every step.
export const tokenBreaksWaves = (tokenFlags, seaFlags) => tokenFlags?.wavesBreak === true || seaFlags?.tokensBreak === true;
// How hard it breaks, 0 to 1 (pure): by its current (0.1 slower to 1 swift); rapids always hard.
export function rockRun(kind, current = 0.4) {
  const c = Math.min(1, Math.max(0, Number.isFinite(Number(current)) ? Number(current) : 0.4));
  return kind === 'rapids' ? Math.max(c, 0.85) : kind === 'river' ? c : 0;
}
// How near a rock each cell is (pure): 255 on it, falling to 0 at `reach` cells off, eased so the cushion hugs it. By distance,
// not by blurring, so a small rock reaches as far as a big one. `solid` 1 on a rock, `w` by `h`.
export function rockNear(solid, w, h, reach) {
  const d = new Float32Array(w * h), FAR = 1e9, D = Math.SQRT2, out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = solid[i] ? 0 : FAR;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let v = d[i]; if (x > 0) v = Math.min(v, d[i - 1] + 1); if (y > 0) { v = Math.min(v, d[i - w] + 1); if (x > 0) v = Math.min(v, d[i - w - 1] + D); if (x < w - 1) v = Math.min(v, d[i - w + 1] + D); } d[i] = v; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let v = d[i]; if (x < w - 1) v = Math.min(v, d[i + 1] + 1); if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x < w - 1) v = Math.min(v, d[i + w + 1] + D); if (x > 0) v = Math.min(v, d[i + w - 1] + D); } d[i] = v; }
  const r = Math.max(1, reach);
  for (let i = 0; i < w * h; i++) { const t = Math.max(0, 1 - d[i] / r); out[i] = Math.round(t * t * 255); }
  return out;
}

// Each lump of rock in a picture of them (pure): a rock, an island, a pier, as its middle and half sizes, and its cells. `solid`
// 1 on a rock, `w` by `h`.
export function rockLumps(solid, w, h) {
  const seen = new Uint8Array(w * h), out = [];
  for (let start = 0; start < w * h; start++) {
    if (!solid[start] || seen[start]) continue;
    const stack = [start], cells = []; seen[start] = 1;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0; cells.push(i);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && solid[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && solid[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && solid[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w); }
      if (y < h - 1 && solid[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w); }
    }
    out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx: (x1 - x0 + 1) / 2, ry: (y1 - y0 + 1) / 2, cells });
  }
  return out;
}

// How the water lies round each rock (pure), by the rock's own shape in the current, 0-255 a cell:
// `mound` the smooth pressure bulge piled up ahead of it; `arm` a V of two lines leaving its flanks, spreading and soon fading;
// `pocket` the slack water right behind it; `eddy` where the two sides close again; `band` the wet edge on the rock where the
// water strikes it. `solid` 1 on a rock, `wet(i)` whether a cell is water (unused now: the shapes run on under rock and land), `flowAt(x, y)` the unit way it runs ([0, 0] still),
// `cell` cells to a square, `run` how hard it runs (rockRun), `way` the unit way the river runs, for a rock with no current read round
// it (by a bank, say): it still breaks the water, the river's way.
export function rockShapes(solid, w, h, wet, flowAt, cell, run, way = null) {
  const n = w * h, mound = new Float32Array(n), arm = new Float32Array(n), pocket = new Float32Array(n), eddy = new Float32Array(n), band = new Float32Array(n);
  // Each cell's place in the wake of the rock it belongs to (the nearest): squares down the way the water runs past that rock, and
  // squares off its middle line. The foam is carried along it, so it streams down the wake and never shears where the river bends.
  const along = new Uint8Array(n), across = new Uint8Array(n), nearest = new Float32Array(n).fill(Infinity);
  const c = Math.min(1, Math.max(0, Number(run) || 0)), px = cell / 50; // the look was drawn at 50 px a square
  for (const r of rockLumps(solid, w, h)) {
    // The way the water runs past it: what it does just round it.
    let fx = 0, fy = 0;
    for (let a = 0; a < 16; a++) { const t = (a / 16) * Math.PI * 2, sx = Math.round(r.x + Math.cos(t) * (r.rx + 2)), sy = Math.round(r.y + Math.sin(t) * (r.ry + 2)); if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue; const [u, v] = flowAt(sx, sy); fx += u; fy += v; }
    const length = Math.hypot(fx, fy);
    if (length >= 0.5) { fx /= length; fy /= length; } else if (way && Math.hypot(way[0], way[1]) > 0.5 && c > 0) { const l = Math.hypot(way[0], way[1]); fx = way[0] / l; fy = way[1] / l; } else continue;
    const hw = Math.hypot(r.rx * fy, r.ry * fx), hl = Math.hypot(r.rx * fx, r.ry * fy), held = Math.min(hw, cell * 1.5);
    const fade = cell * (0.45 + 1.3 * c), armLen = fade * 3, pocketLen = held * (1.6 + 1.6 * c) + cell * 0.2, lead = cell * (0.45 + 0.4 * c), spread = 0.3;
    const reach = Math.ceil(hl + hw + armLen * (1 + spread) + cell);
    const xa = Math.max(0, Math.floor(r.x - reach)), xb = Math.min(w - 1, Math.ceil(r.x + reach)), ya = Math.max(0, Math.floor(r.y - reach)), yb = Math.min(h - 1, Math.ceil(r.y + reach));
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const i = y * w + x;
      const ahead = (x - r.x) * fx + (y - r.y) * fy, side = (y - r.y) * fx - (x - r.x) * fy, b = Math.abs(side), s = ahead - hl * 0.55;
      // (Its place in the wake goes all round it, the rock too and past where the wake ends, so the foam never meets an edge of it.)
      const dn = Math.hypot(ahead / (hl + cell), b / (hw + cell));
      if (dn < nearest[i]) { nearest[i] = dn; along[i] = frameAlong(ahead / cell); across[i] = frameAcross(side / cell); }
      // (It runs on over rock and dry land, under where the water stops: the shader stops it on the rock's smooth edge and the region's
      // soft outline. Stopped here, cell by cell, it ended in steps along a hole or a bank, blocks of white and pale.)
      if (s > armLen) continue;
      const mu = ahead / (hl + (ahead < 0 ? lead : cell * 0.1)), mv = b / (hw + lead * 0.55), md = Math.hypot(mu, mv);
      const m = (1 - Math.min(1, Math.max(0, (md - 0.45) / 0.55))) ** 2 * (ahead < 0 ? 1 : Math.max(0, 1 - ahead / (hl * 0.6 + px)));
      const on = Math.min(1, Math.max(0, (s + hl * 0.6) / Math.max(px, hl * 0.6))), past = Math.max(0, s);
      // (Wide enough to read as a band of broken water up close, not a pen line.)
      const width = 7 * px + past * 0.09, off = hw * 0.92 + past * spread;
      const v = Math.exp(-(((b - off) / width) ** 2)) * on * Math.exp(-past / fade);
      // The slack pocket: soft at its sides however narrow it gets, and fading out along its length, so it never ends in a hard point.
      const room = hw * 0.95 * (1 - past / pocketLen), feather = Math.max(room * 0.45, cell * 0.12);
      const p = s > pocketLen ? 0 : Math.max(0, 1 - Math.max(0, b - room * 0.55) / feather) * on * (1 - Math.min(1, Math.max(0, (s - pocketLen * 0.35) / (pocketLen * 0.65)))) ** 1.5;
      const e = Math.exp(-(((s - pocketLen * 1.25) / (pocketLen * 0.55)) ** 2)) * Math.max(0, 1 - b / (hw * 1.1));
      if (m > mound[i]) mound[i] = m; if (v > arm[i]) arm[i] = v; if (p > pocket[i]) pocket[i] = p; if (e > eddy[i]) eddy[i] = e;
    }
    // The wet band: the rock's own edge, a few px in from where the water meets it, on the side it comes from.
    const deep = Math.max(1, Math.round(4 * px));
    for (const i of r.cells) {
      const x = i % w, y = (i / w) | 0;
      for (let k = 1; k <= deep; k++) { const ux = Math.round(x - fx * k), uy = Math.round(y - fy * k); if (ux < 0 || uy < 0 || ux >= w || uy >= h) break; if (!solid[uy * w + ux]) { band[i] = Math.max(band[i], 1 - (k - 1) / deep); break; } }
    }
  }
  const byte = (a) => { const o = new Uint8Array(n); for (let i = 0; i < n; i++) o[i] = Math.round(Math.min(1, a[i]) * 255); return o; };
  return { mound: byte(mound), arm: byte(arm), pocket: byte(pocket), eddy: byte(eddy), band: byte(band), along, across };
}
// A cell's place in a rock's wake as bytes (pure), as the water's shader reads them back: down the wake -2 to 10 squares as 1 to 255
// (0: no rock's wake), off its middle line -4 to 4 squares as 0 to 255.
export const FRAME = { from: -2, span: 12, side: 8 };
export const frameAlong = (sq) => 1 + Math.round(Math.min(1, Math.max(0, (sq - FRAME.from) / FRAME.span)) * 254);
export const frameAcross = (sq) => Math.round(Math.min(1, Math.max(0, sq / FRAME.side + 0.5)) * 255);

// A picture of how much of each cell is rock softened over about two cells (pure): two 3x3 box passes, 0 to 1. Its 0.5 line is a
// smooth curve between the cells, where the cells themselves would give stair steps.
export function softEdge(cover, w, h) {
  let a = Float32Array.from(cover), b = new Float32Array(w * h);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const u = x + i, v = y + j; if (u >= 0 && v >= 0 && u < w && v < h) { s += a[v * w + u]; n++; } } b[y * w + x] = s / n; }
    [a, b] = [b, a];
  }
  return a;
}

// Rocks the map's own picture shows in the water (pure): grey (little colour for their brightness), light enough, in a lump of
// a reasonable size with water all round. `pixels` RGBA, `w` by `h`; `inside` 1 well inside the water (its region, the edge
// pulled in, so the pale line along a bank is never taken for a rock); `cell` pixels to a square. Gives [{ x, y, rx, ry }] in pixels.
export function findRocks(pixels, w, h, inside, cell) {
  const grey = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!inside[i]) continue;
    const r = pixels[i * 4], g = pixels[i * 4 + 1], b = pixels[i * 4 + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    grey[i] = (hi - lo) / Math.max(1, hi) < 0.24 && (r + g + b) / 3 > 88 ? 1 : 0;
  }
  // Grown a cell so a rock's light and dark sides join.
  const grown = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let n = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const i = x + a, j = y + b; if (i >= 0 && j >= 0 && i < w && j < h) n += grey[j * w + i]; } grown[y * w + x] = n >= 3 ? 1 : 0; }
  const seen = new Uint8Array(w * h), out = [], least = cell * cell * 0.12, most = cell * 2.5;
  for (let start = 0; start < w * h; start++) {
    if (!grown[start] || seen[start]) continue;
    const stack = [start]; seen[start] = 1;
    let count = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0; count++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && grown[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && grown[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && grown[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w); }
      if (y < h - 1 && grown[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (count < least || bw > most || bh > most) continue;
    // Water all round it: a ring just outside it lies inside the water and is not grey itself.
    let wet = 0, total = 0;
    for (let a = 0; a < 32; a++) { const t = (a / 32) * Math.PI * 2, sx = Math.round(x0 + bw / 2 + Math.cos(t) * (bw / 2 + cell * 0.14)), sy = Math.round(y0 + bh / 2 + Math.sin(t) * (bh / 2 + cell * 0.14)); if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue; total++; if (inside[sy * w + sx] && !grey[sy * w + sx]) wet++; }
    if (total < 24 || wet / total < 0.5) continue;
    out.push({ x: x0 + bw / 2, y: y0 + bh / 2, rx: bw / 2 + 1, ry: bh / 2 + 1 });
  }
  return out;
}

// Outlines the GM draws round a rock by hand. Kept as a few points to adjust it by (`ctrl`, flat x, y pairs in scene px); the edge
// itself is those points smoothed (Chaikin, closed: each pass cuts every corner), so it is a curve, never pixel steps.
export const OUTLINE_POINTS = [3, 32];
export function smoothOutline(ctrl, passes = 3) {
  let p = []; for (let i = 0; i + 1 < (ctrl?.length ?? 0); i += 2) p.push({ x: ctrl[i], y: ctrl[i + 1] });
  if (p.length < 3) return p;
  for (let k = 0; k < passes; k++) { const n = []; p.forEach((a, j) => { const b = p[(j + 1) % p.length]; n.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 }); }); p = n; }
  return p;
}
// The water's rocks split by how they came (pure): a rock the GM outlined by hand the water simply skips, cut out as drawn with no
// white water round it (Roi: "just make it skip the rock when i make a outline around the rock"); `skips` their smoothed edges as
// flat x, y pairs, the way a region's shape is kept. Found and added rocks (and an outline too thin to close) are `breaks`, as before.
export function outlinedApart(stones) {
  const breaks = [], skips = [];
  for (const r of stones ?? []) {
    const edge = r?.ctrl ? smoothOutline(r.ctrl) : null;
    if (edge?.length >= 3) skips.push(edge.flatMap((q) => [q.x, q.y])); else breaks.push(r);
  }
  return { breaks, skips };
}
// Whether a point lies inside an outline ([{ x, y }]) (pure).
export const insideOutline = (pts, x, y) => { let c = false; for (let j = 0, k = pts.length - 1; j < pts.length; k = j++) if ((pts[j].y > y) !== (pts[k].y > y) && x < ((pts[k].x - pts[j].x) * (y - pts[j].y)) / (pts[k].y - pts[j].y) + pts[j].x) c = !c; return c; };
const lengthOf = (pts) => pts.reduce((s, q, j) => { const b = pts[(j + 1) % pts.length]; return s + Math.hypot(b.x - q.x, b.y - q.y); }, 0);
// A drawn rock from the line the GM traced or the points they laid (pure, [{ x, y }] in scene px): evened out to a point every
// `step` px of its edge, 6 to 16 of them, with its middle and half sizes from the smoothed edge. Null if too small to be a rock.
export function outlineRock(line, step = 20) {
  if (!Array.isArray(line) || line.length < 3) return null;
  const total = lengthOf(line); if (!(total >= 24)) return null;
  const count = Math.max(6, Math.min(16, Math.round(total / step))), gap = total / count, ctrl = [line[0].x, line[0].y];
  let carry = 0;
  for (let j = 1; j <= line.length && ctrl.length < count * 2; j++) {
    const a = line[j - 1], b = line[j % line.length], d = Math.hypot(b.x - a.x, b.y - a.y); let t = gap - carry;
    while (t <= d && ctrl.length < count * 2) { ctrl.push(a.x + ((b.x - a.x) * t) / d, a.y + ((b.y - a.y) * t) / d); t += gap; }
    carry = d - (t - gap);
  }
  return withBounds({ ctrl, added: true, kept: true });
}
// Its middle and half sizes from its smoothed edge (pure): rings, keys and nearness all read those.
export function withBounds(r) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of smoothOutline(r.ctrl)) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  return Object.assign(r, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx: Math.max(0.5, (x1 - x0) / 2), ry: Math.max(0.5, (y1 - y0) / 2) });
}

// The rocks a region keeps (pure): its saved list made safe, in scene pixels. Each { x, y, rx, ry, added (the GM put it there),
// kept (false: found in the map but dropped), replaced (a found rock a drawn outline stands for), ctrl (a drawn one's points) }.
// Junk is left out, sizes held to a few squares, at most 200.
export const MOST_ROCKS = 200;
export function cleanRocks(saved) {
  const list = Array.isArray(saved) ? saved : [], out = [];
  for (const r of list) {
    const x = Number(r?.x), y = Number(r?.y), rx = Number(r?.rx), ry = Number(r?.ry);
    if (![x, y, rx, ry].every(Number.isFinite) || rx <= 0 || ry <= 0) continue;
    const rock = { x, y, rx: Math.min(rx, 1000), ry: Math.min(ry, 1000), added: r.added === true, kept: r.kept !== false };
    if (r.replaced === true) rock.replaced = true;
    if (r.ctrl !== undefined) {
      // A drawn outline: its points, all numbers, 3 to 32 of them, no wider than a rock may be. Anything else is no rock.
      const ctrl = Array.isArray(r.ctrl) ? r.ctrl.map(Number) : [];
      if (ctrl.length % 2 || ctrl.length < OUTLINE_POINTS[0] * 2 || ctrl.length > OUTLINE_POINTS[1] * 2 || !ctrl.every(Number.isFinite)) continue;
      withBounds(Object.assign(rock, { ctrl, added: true }));
      if (rock.rx > 1000 || rock.ry > 1000) continue;
    }
    out.push(rock);
    if (out.length >= MOST_ROCKS) break;
  }
  return out;
}
// The rocks the water breaks on (pure): the region's own, kept, when "Rocks painted in the map" is ticked.
export const keptRocks = (own) => (own?.rocksOn === true ? cleanRocks(own.rocks).filter((r) => r.kept) : []);
// What of them goes into the water's key (pure): it builds again when one is kept, dropped, moved, resized or reshaped.
export const rockKey = (rocks = []) => rocks.map((r) => [Math.round(r.x), Math.round(r.y), Math.round(r.rx), Math.round(r.ry), ...(r.ctrl ?? []).map(Math.round)]);
// Found rocks merged into a saved list (pure): what the GM already kept, dropped or added stays as it is; a found rock lying on
// one already there is that one; the rest are new and kept.
export function mergeFound(saved, found) {
  const out = cleanRocks(saved);
  for (const f of found) if (!out.some((r) => Math.hypot(r.x - f.x, r.y - f.y) < Math.max(r.rx, r.ry, f.rx, f.ry))) out.push({ x: f.x, y: f.y, rx: f.rx, ry: f.ry, added: false, kept: true });
  return out.slice(0, MOST_ROCKS);
}
// Whether a point lies on a rock (pure), its ring a little wider than it so it is easy to click.
// How far a point lies from a stretch of line a to b (pure).
export const nearLine = (a, b, x, y) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a.x + dx * t - x, a.y + dy * t - y); };
// A drawn one: inside its edge, or within `slack` of it.
export const onRock = (r, x, y, slack = 6) => {
  if (r.ctrl) { const pts = smoothOutline(r.ctrl); return insideOutline(pts, x, y) || pts.some((q, j) => nearLine(q, pts[(j + 1) % pts.length], x, y) <= slack); }
  const dx = (x - r.x) / (r.rx + slack), dy = (y - r.y) / (r.ry + slack); return dx * dx + dy * dy <= 1; };
