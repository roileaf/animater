// Running water breaking on what stands in it: rocks, an island, a pier, a tile ticked "Waves break on it". Seen from straight above:
// the water piles into a pale cushion against the side it comes from and breaks white there, peels round the sides, and leaves a
// calm dark pocket with whirls and trailing foam downstream. All of it grows with the current. The water engine draws it
// (water-engine.mjs); this works out where: how near a rock is, where its wake lies, and which rocks the map's own picture shows.

// How far round a rock its cushion and foam reach, in squares.
export const ROCK_REACH = 0.9;
// Which water breaks on rocks: what runs. A still pool, the sea (it has its own breakers) and a fall do not.
export const rocksBreak = (kind) => kind === 'river' || kind === 'rapids';
// How hard it breaks, 0 to 1 (pure): by its current (0.1 slower to 1 swift); rapids always hard.
export function rockRun(kind, current = 0.4) {
  const c = Math.min(1, Math.max(0, Number.isFinite(Number(current)) ? Number(current) : 0.4));
  return kind === 'rapids' ? Math.max(c, 0.85) : kind === 'river' ? c : 0;
}
// How long a rock's wake is, in squares (pure): short and smooth in a slow stream, five squares and more in a swift one.
export const wakeLength = (run) => 1.4 + 5.5 * Math.min(1, Math.max(0, Number(run) || 0));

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

// Where the wakes lie (pure): for each cell, whether a rock stands upstream of it, along the way the water runs there, within
// `length` cells, the wake spreading `spread` cells to each side by its end and fading as it goes. 0-255. `near` from rockNear,
// `flowAt(x, y)` the unit way the water runs at a cell ([0, 0] still).
export function rockWake(near, w, h, flowAt, length, spread, steps = 16) {
  const out = new Uint8Array(w * h), at = (x, y) => { const i = Math.round(x), j = Math.round(y); return i < 0 || j < 0 || i >= w || j >= h ? 0 : near[j * w + i]; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [fx, fy] = flowAt(x, y); if (!fx && !fy) continue;
    let most = 0;
    for (let s = 1; s <= steps; s++) {
      const k = s / steps, bx = x - fx * length * k, by = y - fy * length * k, side = spread * k, fade = Math.pow(1 - k, 0.7);
      const v = Math.max(at(bx, by), Math.max(at(bx - fy * side, by + fx * side), at(bx + fy * side, by - fx * side)) * 0.85) * fade;
      if (v > most) most = v;
    }
    out[y * w + x] = Math.round(most);
  }
  return out;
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
