// Floor cover drawing (floor-cover.mjs says where the pieces lie and how they move): each piece the decor kit's own picture,
// painted once a kind, look and variant and shared; a rooted plant a small mesh whose tips bend, a loose or floating piece a
// sprite that slides and turns. Only the pieces near a moving creature, or still moving, are stepped each frame, and only
// those on screen are drawn, so a meadow of thousands costs little while nobody walks through it.
// `root()` the container on the map; `grid()` pixels a square; `paint(kind, seed, px, look)` the decor kit's paintKitPiece (in its
// rich finish with fine blades), falling back to decor-paint.mjs paintDecor for a kind it has no picture of. Each field is
// tinted toward its floor's colour (the map's own where it was read, else the usual one for that floor) and kept quiet.

import { DECOR_KINDS, paintSeedOf } from './decor-paint.mjs';
import { FLOOR_COVER, FLOOR_TONES, COVER_QUIET, restingCover, stepCover, coverSway, coverTint } from './floor-cover.mjs';

// How often the wind's sway is drawn again, a second (the sway is slow: this is smooth enough, and a meadow costs a third as much).
const SWAY_RATE = 20;
// Pieces are looked up by the cell they lie in, this many pixels a side, to find those near a creature fast.
const CELL = 200;
// A plant mesh's points across: enough for its tips to curve as they bend.
const PLANE = 5;
const cellKey = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;

export function createFloorCover({ PIXI, root, grid = () => 100, paint }) {
  const pictures = new Map();
  let fields = [], key = '', awake = new Set(), cells = new Map(), all = [], plants = [], clock = 0, swayAt = 0, swaying = false;
  const pictureFor = (p, g) => {
    const look = p.look ?? {}, k = `${p.kind}|${JSON.stringify(look)}|${p.seed % 6}|${g}`;
    if (!pictures.has(k)) {
      let made = null;
      try { made = paint(p.kind, paintSeedOf({ kind: p.kind, seed: p.seed }), (DECOR_KINDS[p.kind]?.size ?? 0.6) * g * 2, look); } catch { made = null; }
      pictures.set(k, made ? { art: PIXI.Texture.from(made.canvas), shadow: made.shadow ? PIXI.Texture.from(made.shadow) : null, px: (DECOR_KINDS[p.kind]?.size ?? 0.6) * g * 2 } : null);
    }
    return pictures.get(k);
  };
  const dropViews = () => {
    for (const f of fields) { try { f.box.parent?.removeChild(f.box); f.box.destroy({ children: true }); } catch { /* gone */ } }
    fields = []; awake = new Set(); cells = new Map(); all = []; plants = []; swaying = false;
  };
  const dropPictures = () => { for (const pic of pictures.values()) { try { pic?.art.destroy(true); pic?.shadow?.destroy(true); } catch { /* gone */ } } pictures.clear(); };
  // Where a plant's tips are drawn: its points moved by its lean (the push of whoever walks through, and the wind's), none at
  // the root, most at the tips.
  const bend = (p) => {
    const bx = p.bx + p.wx, by = p.by + p.wy, c = Math.cos(-p.turn), s = Math.sin(-p.turn), lx = (bx * c - by * s) * p.width, ly = (bx * s + by * c) * p.width;
    const buf = p.view.geometry.getBuffer('aVertexPosition'), d = buf.data;
    for (let v = 0; v < p.tips.length; v++) { d[v * 2] = p.rest[v * 2] + lx * p.tips[v]; d[v * 2 + 1] = p.rest[v * 2 + 1] + ly * p.tips[v]; }
    buf.update();
    // (Bent over, a stem seen from above is shorter: the nearest under two thirds.)
    p.view.scale.set(p.scale * (1 - 0.4 * Math.min(1, Math.hypot(p.bx, p.by) / 0.75)));
  };
  const place = (p) => {
    if (p.way === 'part') { bend(p); return; }
    const bob = p.way === 'drift' ? Math.sin(p.bob) * 1.5 : 0;
    p.view.position.set(p.x + p.ox, p.y + p.oy + bob); p.view.rotation = p.turn + p.turned;
    if (p.shade) { p.shade.position.set(p.x + p.ox + p.lift, p.y + p.oy + p.lift * 1.5); p.shade.rotation = p.view.rotation; }
  };
  const build = (list) => {
    dropViews();
    const g = grid() || 100, host = root();
    for (const field of list) {
      const box = new PIXI.Container(), shades = new PIXI.Container(), cover = new PIXI.Container();
      box.eventMode = 'none'; box.addChild(shades, cover); host.addChild(box);
      // Flat things first, then by height and from the top, so a reed stands over the pad beside it.
      const tint = coverTint(field.colour ?? FLOOR_TONES[field.floor]);
      const pieces = field.pieces.map(restingCover).sort((a, b) => (DECOR_KINDS[a.kind]?.height ?? 0) - (DECOR_KINDS[b.kind]?.height ?? 0) || a.y - b.y);
      for (const p of pieces) {
        const pic = pictureFor(p, g); if (!pic) continue;
        p.scale = (p.size * g) / pic.px; p.lift = Math.max(2, (DECOR_KINDS[p.kind]?.height ?? 0) * g * 0.15);
        if (pic.shadow) { const s = new PIXI.Sprite(pic.shadow); s.anchor.set(0.5); s.tint = 0x000000; s.alpha = COVER_QUIET.shadow; s.scale.set(p.scale); s.rotation = p.turn; s.position.set(p.x + p.lift, p.y + p.lift * 1.5); shades.addChild(s); p.shade = s; }
        if (p.way === 'part') {
          const view = new PIXI.SimplePlane(pic.art, PLANE, PLANE), half = pic.art.width / 2;
          view.pivot.set(half, pic.art.height / 2);
          p.rest = Float32Array.from(view.geometry.getBuffer('aVertexPosition').data);
          p.tips = Float32Array.from({ length: p.rest.length / 2 }, (_, v) => Math.min(1, Math.hypot(p.rest[v * 2] - half, p.rest[v * 2 + 1] - half) / half) ** 1.6);
          view.position.set(p.x, p.y); p.view = view;
        } else { const view = new PIXI.Sprite(pic.art); view.anchor.set(0.5); view.position.set(p.x, p.y); p.view = view; }
        p.view.scale.set(p.scale); p.view.rotation = p.turn; p.view.tint = tint; p.view.alpha = COVER_QUIET.alpha; p.width = pic.art.width; p.wx = 0; p.wy = 0; if (p.way === 'part' && !field.still) plants.push(p); p.slide = FLOOR_COVER[field.floor]?.slide ?? 1;
        cover.addChild(p.view);
        // (Moss and the like never move: never looked up, never woken.)
        if (p.way !== 'still') { const at = cellKey(p.x, p.y); if (!cells.has(at)) cells.set(at, []); cells.get(at).push(p); }
        all.push(p);
      }
      fields.push({ id: field.id, box });
    }
  };
  return {
    get count() { return all.length; },
    /** The key the fields shown were last built for. */
    get key() { return key; },
    get busy() { return all.length > 0; },
    /** The fields to show: [{ id, floor, pieces, still (indoors: no wind sways it), colour (the floor's [r, g, b] as read off the map, or none) }] (floor-cover.mjs coverPieces). `listKey` says when they changed. */
    sync(list = [], listKey = '') {
      if (listKey === key && list.length === fields.length) return;
      key = listKey; build(list);
    },
    /**
     * A frame: `creatures` [{ x, y, r, vx, vy }] (r half their width, v pixels a second); `view` { x, y, w, h } on the map,
     * for drawing only what is on screen; `wind` { strength 0 – 1, angle the way it blows } (none indoors or on a still day).
     */
    tick(seconds, creatures = [], view = null, wind = null) {
      if (!all.length) return;
      const g = grid() || 100;
      clock += seconds;
      // The wind: the plants on screen swayed, a few times a second; once it drops, each stood up again.
      const windy = (wind?.strength ?? 0) > 0.02;
      if (windy || swaying) {
        swayAt += seconds;
        if (swayAt >= 1 / SWAY_RATE || !windy) {
          swayAt = 0;
          for (const p of plants) {
            if (windy && view && !(p.x > view.x - g && p.x < view.x + view.w + g && p.y > view.y - g && p.y < view.y + view.h + g)) continue;
            const lean = windy ? coverSway(clock, p.seed, wind) : { x: 0, y: 0 };
            if (lean.x === p.wx && lean.y === p.wy) continue;
            p.wx = lean.x; p.wy = lean.y; if (!awake.has(p)) bend(p);
          }
          swaying = windy;
        }
      }
      // Wake every piece near a creature (its cell and the ones round it, far enough for the widest plant).
      for (const c of creatures) {
        const reach = c.r + g, x0 = Math.floor((c.x - reach) / CELL), x1 = Math.floor((c.x + reach) / CELL), y0 = Math.floor((c.y - reach) / CELL), y1 = Math.floor((c.y + reach) / CELL);
        for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) for (const p of cells.get(`${cx},${cy}`) ?? []) awake.add(p);
      }
      if (!awake.size) return;
      const list = [...awake], bySlide = new Map();
      for (const p of list) { const s = p.slide; if (!bySlide.has(s)) bySlide.set(s, []); bySlide.get(s).push(p); }
      for (const [slide, group] of bySlide) stepCover(group, creatures, { dt: seconds, grid: g, slide });
      for (const p of list) {
        const near = creatures.some((c) => Math.hypot(p.x + p.ox - c.x, p.y + p.oy - c.y) < c.r + g);
        const still = Math.abs(p.vx) + Math.abs(p.vy) < 0.4 && Math.abs(p.bx) + Math.abs(p.by) < 0.002 && Math.abs(p.spin) < 0.01 && (p.way !== 'drift' || Math.hypot(p.ox, p.oy) < 0.5);
        if (still && !near) { if (p.way === 'part') { p.bx = p.by = p.vx = p.vy = 0; } awake.delete(p); }
        if (!view || (p.x + p.ox > view.x - g && p.x + p.ox < view.x + view.w + g && p.y + p.oy > view.y - g && p.y + p.oy < view.y + view.h + g)) place(p);
        // A loose piece that came to rest in another cell is found there next time.
        if (p.way !== 'part' && still) { const was = cellKey(p.cellX ?? p.x, p.cellY ?? p.y), now = cellKey(p.x + p.ox, p.y + p.oy); if (was !== now) { const row = cells.get(was); if (row) { const i = row.indexOf(p); if (i >= 0) row.splice(i, 1); } if (!cells.has(now)) cells.set(now, []); cells.get(now).push(p); p.cellX = p.x + p.ox; p.cellY = p.y + p.oy; } }
      }
    },
    clear() { dropViews(); dropPictures(); key = ''; },
  };
}
