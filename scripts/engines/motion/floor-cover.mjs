// Floor cover: each floor filled with its own small decorations (the decor kit's painted tufts, reeds, leaves, pebbles), laid
// where the map's own colour says that floor is, and moving out of the way of whatever walks through them. Pure: where they lie,
// and how each one moves this frame. Seeded by the region, so every screen lays the same ones; how they move is each screen's own.
//
// Three ways a piece answers a creature:
//   part:  a plant rooted in place. Its tips lean away from the creature and swing back after it, overshooting and settling like
//          a spring; the root never moves.
//   loose: something lying on the floor (leaves, a pebble, a scrap of paper). Shoved out from under the feet and along the way
//          the creature goes, it slides, turns and stops where friction stops it, and stays there.
//   drift: something floating (lily pads, debris). Shoved like a loose one, it bobs and drifts slowly back to where it lay.
//   still: something growing flat on the floor (moss, lichen): walked over, it stays as it is.

import { seeded, DECOR_KINDS } from './decor-paint.mjs';

export const COVER_WAYS = Object.freeze(['part', 'loose', 'drift', 'still']);
// Each floor's fill: [decor kind, share, way, look for its painter, size (1 the kit's own)]. `perSquare` how many to a grid square at full amount;
// `slide` how far a loose piece glides (1 on most floors, far more on ice and glass).
export const FLOOR_COVER = Object.freeze({
  grass: { perSquare: 9, slide: 1, fill: [['grass', 6, 'part'], ['plumes', 1.3, 'part'], ['buttercups', 0.8, 'part'], ['poppies', 0.45, 'part'], ['forgetMeNots', 0.35, 'part'], ['meadowSpecks', 1, 'part'], ['flowers', 0.8, 'part'], ['fern', 0.5, 'part'], ['twigs', 0.35, 'loose'], ['leaves', 0.3, 'loose']] },
  dirt: { perSquare: 1.8, slide: 1, fill: [['clods', 2, 'loose'], ['grass', 1.6, 'part'], ['plumes', 0.6, 'part'], ['pebbles', 1.4, 'loose'], ['twigs', 0.8, 'loose'], ['leaves', 0.7, 'loose']] },
  sand: { perSquare: 0.9, slide: 1.2, fill: [['duneGrass', 2.2, 'part'], ['shells', 1.4, 'loose'], ['agave', 0.35, 'part'], ['pebbles', 0.6, 'loose'], ['feathers', 0.2, 'loose']] },
  snow: { perSquare: 0.7, slide: 1.4, fill: [['grass', 2.5, 'part', { season: 'winter', snow: 1 }], ['pebbles', 1, 'loose', { snow: 1 }], ['leaves', 0.6, 'loose', { season: 'autumn', snow: 0.5 }]] },
  water: { perSquare: 2.5, slide: 1, fill: [['reeds', 3, 'part'], ['cattails', 1.5, 'part'], ['lilyPads', 2, 'drift'], ['waterDebris', 0.6, 'drift']] },
  mud: { perSquare: 1.6, slide: 0.5, fill: [['reeds', 2, 'part', { wet: 1 }], ['cattails', 1, 'part', { wet: 1 }], ['grass', 1.5, 'part', { wet: 1 }], ['leaves', 1, 'loose', { wet: 1 }]] },
  pebbles: { perSquare: 4, slide: 0.8, fill: [['pebbles', 6, 'loose'], ['grass', 1, 'part']] },
  stone: { perSquare: 0.9, slide: 1.3, fill: [['moss', 1.4, 'still', {}, 0.75], ['lichen', 1, 'still', {}, 0.65], ['leaves', 0.5, 'loose', { season: 'autumn' }, 0.55], ['grass', 0.8, 'part'], ['pebbles', 0.8, 'loose']] },
  wood: { perSquare: 0.6, slide: 1.4, fill: [['shavings', 2, 'loose'], ['papers', 0.6, 'loose', {}, 0.45], ['feathers', 0.4, 'loose'], ['leaves', 0.5, 'loose', { season: 'autumn' }]] },
  metal: { perSquare: 0.6, slide: 1.6, fill: [['rustFlakes', 1.6, 'still'], ['bolts', 1.2, 'loose'], ['papers', 0.5, 'loose', {}, 0.45], ['leaves', 0.4, 'loose', { season: 'autumn' }]] },
  ice: { perSquare: 0.6, slide: 4, fill: [['iceChips', 2, 'loose'], ['pebbles', 0.8, 'loose', { frozen: true, snow: 0.6 }], ['leaves', 0.6, 'loose', { season: 'winter', frozen: true }], ['feathers', 0.2, 'loose']] },
  glass: { perSquare: 0.45, slide: 3, fill: [['shards', 2, 'loose'], ['leaves', 0.6, 'loose', { season: 'autumn' }], ['papers', 0.4, 'loose', {}, 0.45]] },
  lava: { perSquare: 0.6, slide: 1, fill: [['glowShrooms', 2, 'part'], ['mushrooms', 1, 'part'], ['bones', 0.8, 'loose'], ['pebbles', 1.2, 'loose']] },
});

const pickFill = (fill, r) => { const total = fill.reduce((s, f) => s + f[1], 0); let at = r * total; for (const f of fill) { at -= f[1]; if (at <= 0) return f; } return fill.at(-1); };
// How far a colour is from the floor's (pure): its hue, as the share of red, green and blue, apart from how bright it is, so a
// dark teal river and a dark olive meadow read as different although their numbers sit close; 1 is as far as still counts.
export function colourGap(a, b) {
  const sa = a[0] + a[1] + a[2] + 1, sb = b[0] + b[1] + b[2] + 1;
  const hue = Math.hypot(a[0] / sa - b[0] / sb, a[1] / sa - b[1] / sb, a[2] / sa - b[2] / sb);
  return Math.hypot(hue / 0.085, Math.log2(sa / sb) / 1.1);
}

/**
 * The colour a floor has on the map (pure): the middle of what `sample` reads at a grid of points inside it, each channel's
 * median, so a path, a rock or a shadow across it does not pull it off. Null when nothing could be read.
 */
export function floorColourOf({ bounds, inside = () => true, sample, step = 24 } = {}) {
  if (!bounds || typeof sample !== 'function') return null;
  const reds = [], greens = [], blues = [];
  for (let y = bounds.y + step / 2; y < bounds.y + bounds.h; y += step) for (let x = bounds.x + step / 2; x < bounds.x + bounds.w; x += step) {
    if (!inside(x, y)) continue; const c = sample(x, y); if (!c) continue; reds.push(c[0]); greens.push(c[1]); blues.push(c[2]);
  }
  if (!reds.length) return null;
  const mid = (v) => { v.sort((a, b) => a - b); return v[v.length >> 1]; };
  return [mid(reds), mid(greens), mid(blues)];
}

/**
 * Where a floor's cover lies (pure): seeded points across `bounds`, kept where they are `inside` the floor and where the map
 * under them is near the floor's own colour (`colour`, with `sample`; `tolerance` how far off still counts, 1 by colourGap), so a path or a rock in the
 * meadow stays bare, as the map shows it. `amount` scales how many. Each: { x, y, kind, way, look, size (squares), turn, seed }.
 */
export function coverPieces({ floor, bounds, grid = 100, inside = () => true, sample = null, colour = null, tolerance = 1, amount = 1, seed = 1, most = 1500 } = {}) {
  const cover = FLOOR_COVER[floor];
  if (!cover || !bounds || !(amount > 0)) return [];
  const rng = seeded(seed >>> 0), squares = (bounds.w * bounds.h) / (grid * grid), wanted = Math.min(most, Math.round(squares * cover.perSquare * amount));
  const out = [];
  for (let tries = 0; tries < wanted * 4 && out.length < wanted; tries++) {
    const x = bounds.x + rng() * bounds.w, y = bounds.y + rng() * bounds.h, pick = rng(), size = rng(), turn = rng(), own = rng();
    if (!inside(x, y)) continue;
    if (colour && sample) { const c = sample(x, y); if (!c || colourGap(c, colour) > tolerance) continue; }
    const [kind, , way, look = {}, scale = 1] = pickFill(cover.fill, pick);
    out.push({ x, y, kind, way, look, size: (DECOR_KINDS[kind]?.size ?? 0.6) * scale * (0.6 + 0.55 * size), turn: turn * Math.PI * 2, seed: Math.floor(own * 1e6) });
  }
  return out;
}

// How a rooted plant swings: stiffness and damping per second (under-damped: it overshoots and settles in about a second, as
// the short Roi sent shows), and how far its tips may lean, in its own sizes.
export const PART_SPRING = Object.freeze({ stiff: 70, damp: 5.5, lean: 0.75 });
const LOOSE_FRICTION = 3.2, DRIFT_HOME = 0.35, DRIFT_FRICTION = 1.1;

/** A piece's moving state, at rest. */
export const restingCover = (p) => ({ ...p, bx: 0, by: 0, vx: 0, vy: 0, ox: 0, oy: 0, spin: 0, turned: 0, bob: (p.seed % 628) / 100 });

/**
 * One step of every piece (pure; changes the pieces in place and returns them). `creatures` [{ x, y, r, vx, vy }] in scene
 * pixels (r the half width of what walks, v its speed in pixels a second); `dt` seconds; `grid` pixels a square; `slide` the
 * floor's glide. A plant's lean is bx, by (a share of its size, tips only); a loose or floating piece moves by ox, oy and turns.
 */
export function stepCover(pieces, creatures = [], { dt = 1 / 60, grid = 100, slide = 1 } = {}) {
  const t = Math.min(0.05, Math.max(0, dt));
  if (!t) return pieces;
  for (const p of pieces) {
    if (p.way === 'still') continue;
    const radius = p.size * grid * 0.5;
    if (p.way === 'part') {
      // Where the creatures would push its tips: away from each within reach, harder the nearer.
      let wx = 0, wy = 0;
      for (const c of creatures) {
        const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy), reach = c.r + radius;
        if (d >= reach) continue;
        const k = 1 - d / reach, ux = d > 0.001 ? dx / d : 1, uy = d > 0.001 ? dy / d : 0;
        wx += ux * k * PART_SPRING.lean; wy += uy * k * PART_SPRING.lean;
      }
      const lean = Math.hypot(wx, wy); if (lean > PART_SPRING.lean) { wx *= PART_SPRING.lean / lean; wy *= PART_SPRING.lean / lean; }
      p.vx += (PART_SPRING.stiff * (wx - p.bx) - PART_SPRING.damp * p.vx) * t; p.vy += (PART_SPRING.stiff * (wy - p.by) - PART_SPRING.damp * p.vy) * t;
      p.bx += p.vx * t; p.by += p.vy * t;
      continue;
    }
    // Loose and floating: shoved out from under any creature over it, and given some of its way.
    const px = p.x + p.ox, py = p.y + p.oy;
    for (const c of creatures) {
      const dx = px - c.x, dy = py - c.y, d = Math.hypot(dx, dy), reach = c.r * 0.9 + radius * 0.4;
      if (d >= reach) continue;
      const ux = d > 0.001 ? dx / d : Math.cos(p.turn), uy = d > 0.001 ? dy / d : Math.sin(p.turn), k = 1 - d / reach;
      const speed = Math.hypot(c.vx ?? 0, c.vy ?? 0), kick = (grid * 2.2 + speed * 0.9) * k * slide;
      p.vx += (ux * kick + (c.vx ?? 0) * 0.6 * k) * t * 8; p.vy += (uy * kick + (c.vy ?? 0) * 0.6 * k) * t * 8;
      p.spin += (ux * (c.vy ?? 0) - uy * (c.vx ?? 0)) / Math.max(1, grid) * k * 0.9 + (p.seed % 2 ? 1 : -1) * k * 2 * t * 8;
    }
    const friction = p.way === 'drift' ? DRIFT_FRICTION : LOOSE_FRICTION / Math.max(0.2, slide);
    if (p.way === 'drift') { p.vx -= p.ox * DRIFT_HOME * t; p.vy -= p.oy * DRIFT_HOME * t; p.bob += t * 1.3; }
    const keep = Math.exp(-friction * t);
    p.vx *= keep; p.vy *= keep; p.spin *= Math.exp(-friction * 1.2 * t);
    p.ox += p.vx * t; p.oy += p.vy * t; p.turned += p.spin * t;
    if (Math.abs(p.vx) + Math.abs(p.vy) < 0.5 && p.way === 'loose') { p.vx = 0; p.vy = 0; }
  }
  return pieces;
}

/** Whether anything is still moving (pure): while not, nothing needs drawing again. */
export const coverMoving = (pieces) => pieces.some((p) => Math.abs(p.vx) + Math.abs(p.vy) > 0.4 || Math.abs(p.bx) + Math.abs(p.by) > 0.002 || (p.way === 'drift' && Math.hypot(p.ox, p.oy) > 0.5) || Math.abs(p.spin) > 0.01);

// How much cover each choice lays, against Full: the scene's Floor cover, and a region's own (its panel's Look).
export const COVER_AMOUNTS = Object.freeze({ light: 0.5, on: 1, lush: 1.7 });
/** How much cover a region lays (pure): its own choice ('' as the scene says, 'off' none, else one of COVER_AMOUNTS), else the scene's. */
export const coverAmountOf = (own, sceneAmount = 0) => (own === 'off' ? 0 : COVER_AMOUNTS[own] ?? (Number(sceneAmount) || 0));

// Floors snow never lies on (water takes its own ice; lava melts it), and the one whose cover is snowy all year.
const SNOWLESS = new Set(['water', 'lava']);
// Lying this deep (0 – 1), snow buries most of a floor's cover: only the tallest tufts and a few stones still show.
export const COVER_BURIED = 0.75;
// What flowers: none in winter, and the first to go under snow (half of them under a little, all once it lies half deep).
const BLOOMS = new Set(['buttercups', 'poppies', 'forgetMeNots', 'meadowSpecks', 'flowers']);
/**
 * The cover as the weather shows it now (pure): `weather` { season, wet (0 – 1), snow (0 – 1), night }. A piece keeps the look its
 * floor gives it (the snow floor's frost, the mud's wet, the fallen leaves' autumn) and takes the rest from the weather: the
 * season's colours where it has none of its own, rain's dark wet, lying snow, the night look. Flowers are gone in winter and
 * under snow; deep snow buries most of the rest, the
 * same pieces on every screen.
 */
export function coverWeather(pieces, floor, { season = 'summer', wet = 0, snow = 0, night = false } = {}) {
  const snowy = SNOWLESS.has(floor) ? 0 : Number(snow) || 0, buried = floor !== 'snow' && snowy >= COVER_BURIED;
  const out = [];
  for (const p of pieces) {
    if (buried && (p.seed % 100) >= (p.way === 'part' ? 30 : 15)) continue;
    if (BLOOMS.has(p.kind) && (season === 'winter' || snowy >= 0.5 || (snowy >= 0.25 && p.seed % 2))) continue;
    const own = p.look ?? {}, look = { ...own, season: own.season ?? season, night: !!night };
    const w = Math.max(own.wet ?? 0, floor === 'water' ? 0 : Number(wet) || 0), s = Math.max(own.snow ?? 0, snowy);
    if (w > 0) look.wet = w; if (s > 0) look.snow = s;
    out.push({ ...p, look });
  }
  return out;
}

/**
 * How far the wind leans a rooted plant now (pure), in its own sizes as the creature's push is: `wind` { strength 0 – 1, angle the
 * way it blows }. A steady lean with the wind and a slow sway on it, each plant a little out of step with its neighbours, so a
 * gust runs across a meadow rather than every tuft nodding at once.
 */
export function coverSway(time, seed, { strength = 0, angle = 0 } = {}) {
  if (!(strength > 0.02)) return { x: 0, y: 0 };
  const phase = (seed % 997) * 0.37, wave = Math.sin(time * 1.4 + phase) * 0.35 + Math.sin(time * 3.3 + phase * 1.7) * 0.12;
  const lean = Math.min(0.45, 0.32 * strength * (0.75 + wave));
  return { x: Math.cos(angle) * lean, y: Math.sin(angle) * lean };
}

// Each floor's usual colour, for a floor Animater paints itself (no map under it to read the colour from).
export const FLOOR_TONES = Object.freeze({
  grass: [74, 92, 40], dirt: [110, 80, 50], sand: [196, 168, 110], snow: [220, 228, 236], water: [34, 64, 64], mud: [72, 54, 36], pebbles: [120, 108, 92],
  stone: [110, 108, 100], wood: [104, 70, 42], metal: [98, 102, 106], ice: [150, 186, 204], glass: [40, 84, 86], lava: [84, 62, 50],
});
// How far the cover is pulled toward its floor's colour (0 its own colours, 1 the floor's hue throughout): enough that it reads
// as part of the painting under it, not stuck on top, while a poppy is still red.
// (0.3: once grass is drawn as fine blades and moss as grain its colour is mostly its own; the floor's only leans it.)
export const COVER_TINT = 0.3;
// Quieter than the decorations (Roi: the cover is the floor's texture, not things standing on it): fainter shadows, a little see-through.
export const COVER_QUIET = Object.freeze({ shadow: 0.12, alpha: 0.88 });
/**
 * The tint that pulls a piece toward its floor's colour (pure), as 0xRRGGBB for a sprite's tint (which multiplies): the floor's
 * hue at full brightness, mixed with white by how little it pulls, so the piece takes the floor's hue without going darker.
 */
/** The colour a field's cover leans toward (pure): its floor's as read off the map, else the usual one; under lying snow, the snow's (water and lava never take snow). */
export function coverColour(colour, floor, { snow = 0 } = {}) {
  if (!SNOWLESS.has(floor) && (Number(snow) || 0) >= 0.5) return FLOOR_TONES.snow;
  return Array.isArray(colour) ? colour : FLOOR_TONES[floor] ?? null;
}
export function coverTint(colour, strength = COVER_TINT) {
  if (!Array.isArray(colour) || !(strength > 0)) return 0xffffff;
  const top = Math.max(1, ...colour.slice(0, 3)), k = Math.min(1, strength);
  const [r, g, b] = colour.slice(0, 3).map((c) => Math.round(255 - (255 - (c / top) * 255) * k));
  return (r << 16) | (g << 8) | b;
}
