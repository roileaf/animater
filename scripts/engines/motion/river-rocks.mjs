// Running water breaking on what stands in it: rocks, an island, a pier, a tile ticked "Waves break on it". Seen from straight above:
// the water piles into a smooth bulge ahead of it and breaks in ragged, muted foam there, peels off its flanks into a V, and leaves
// slack dark water behind it with eddies where the sides close. All of it grows with the current. The water engine draws it
// (water-engine.mjs); this works out where: how near a rock is, how the water lies round it, and which rocks the map's own picture shows.

// How far round a rock its cushion and foam reach, in squares.
export const ROCK_REACH = 0.9;
// Which water breaks on rocks: what runs. A still pool, the sea (it has its own breakers) and a fall do not.
export const rocksBreak = (kind) => kind === 'river' || kind === 'rapids';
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
// water strikes it. `solid` 1 on a rock, `wet(i)` whether a cell is water, `flowAt(x, y)` the unit way it runs ([0, 0] still),
// `cell` cells to a square, `run` how hard it runs (rockRun).
export function rockShapes(solid, w, h, wet, flowAt, cell, run) {
  const n = w * h, mound = new Float32Array(n), arm = new Float32Array(n), pocket = new Float32Array(n), eddy = new Float32Array(n), band = new Float32Array(n);
  const c = Math.min(1, Math.max(0, Number(run) || 0)), px = cell / 50; // the look was drawn at 50 px a square
  for (const r of rockLumps(solid, w, h)) {
    // The way the water runs past it: what it does just round it.
    let fx = 0, fy = 0;
    for (let a = 0; a < 16; a++) { const t = (a / 16) * Math.PI * 2, sx = Math.round(r.x + Math.cos(t) * (r.rx + 2)), sy = Math.round(r.y + Math.sin(t) * (r.ry + 2)); if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue; const [u, v] = flowAt(sx, sy); fx += u; fy += v; }
    const length = Math.hypot(fx, fy); if (length < 0.5) continue;
    fx /= length; fy /= length;
    const hw = Math.hypot(r.rx * fy, r.ry * fx), hl = Math.hypot(r.rx * fx, r.ry * fy), held = Math.min(hw, cell * 1.5);
    const fade = cell * (0.45 + 1.3 * c), armLen = fade * 3, pocketLen = held * (1.6 + 1.6 * c) + cell * 0.2, lead = cell * (0.45 + 0.4 * c), spread = 0.3;
    const reach = Math.ceil(hl + hw + armLen * (1 + spread) + cell);
    const xa = Math.max(0, Math.floor(r.x - reach)), xb = Math.min(w - 1, Math.ceil(r.x + reach)), ya = Math.max(0, Math.floor(r.y - reach)), yb = Math.min(h - 1, Math.ceil(r.y + reach));
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const i = y * w + x; if (solid[i] || !wet(i)) continue;
      const ahead = (x - r.x) * fx + (y - r.y) * fy, b = Math.abs((y - r.y) * fx - (x - r.x) * fy), s = ahead - hl * 0.55;
      if (s > armLen) continue;
      const mu = ahead / (hl + (ahead < 0 ? lead : cell * 0.1)), mv = b / (hw + lead * 0.55), md = Math.hypot(mu, mv);
      const m = (1 - Math.min(1, Math.max(0, (md - 0.45) / 0.55))) ** 2 * (ahead < 0 ? 1 : Math.max(0, 1 - ahead / (hl * 0.6 + px)));
      const on = Math.min(1, Math.max(0, (s + hl * 0.6) / Math.max(px, hl * 0.6))), past = Math.max(0, s);
      const width = 3.2 * px + past * 0.05, off = hw * 0.92 + past * spread;
      const v = Math.exp(-(((b - off) / width) ** 2)) * on * Math.exp(-past / fade);
      const room = hw * 0.95 * (1 - past / pocketLen), p = s > pocketLen ? 0 : Math.max(0, 1 - Math.max(0, b - room * 0.55) / Math.max(px, room * 0.45)) * on;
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
  return { mound: byte(mound), arm: byte(arm), pocket: byte(pocket), eddy: byte(eddy), band: byte(band) };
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

// The rocks a region keeps (pure): its saved list made safe, in scene pixels. Each { x, y, rx, ry, added (the GM put it there),
// kept (false: found in the map but dropped) }. Junk is left out, sizes held to a few squares, at most 200.
export const MOST_ROCKS = 200;
export function cleanRocks(saved) {
  const list = Array.isArray(saved) ? saved : [], out = [];
  for (const r of list) {
    const x = Number(r?.x), y = Number(r?.y), rx = Number(r?.rx), ry = Number(r?.ry);
    if (![x, y, rx, ry].every(Number.isFinite) || rx <= 0 || ry <= 0) continue;
    out.push({ x, y, rx: Math.min(rx, 1000), ry: Math.min(ry, 1000), added: r.added === true, kept: r.kept !== false });
    if (out.length >= MOST_ROCKS) break;
  }
  return out;
}
// The rocks the water breaks on (pure): the region's own, kept, when "Rocks painted in the map" is ticked.
export const keptRocks = (own) => (own?.rocksOn === true ? cleanRocks(own.rocks).filter((r) => r.kept) : []);
// What of them goes into the water's key (pure): it builds again when one is kept, dropped, moved or resized.
export const rockKey = (rocks = []) => rocks.map((r) => [Math.round(r.x), Math.round(r.y), Math.round(r.rx), Math.round(r.ry)]);
// Found rocks merged into a saved list (pure): what the GM already kept, dropped or added stays as it is; a found rock lying on
// one already there is that one; the rest are new and kept.
export function mergeFound(saved, found) {
  const out = cleanRocks(saved);
  for (const f of found) if (!out.some((r) => Math.hypot(r.x - f.x, r.y - f.y) < Math.max(r.rx, r.ry, f.rx, f.ry))) out.push({ x: f.x, y: f.y, rx: f.rx, ry: f.ry, added: false, kept: true });
  return out.slice(0, MOST_ROCKS);
}
// Whether a point lies on a rock (pure), its ring a little wider than it so it is easy to click.
export const onRock = (r, x, y, slack = 6) => { const dx = (x - r.x) / (r.rx + slack), dy = (y - r.y) / (r.ry + slack); return dx * dx + dy * dy <= 1; };
