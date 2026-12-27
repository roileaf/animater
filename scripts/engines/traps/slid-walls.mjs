// A wall a trap slid open, from straight above: the slab runs back along its own line into the wall beside it, over the dark groove it
// leaves. A wall Animater painted is taken off the painted walls while it is here (has) and is itself the slab; one the map came with
// is covered. One for each wall, drawn on every screen.
import { trapContext, sprite, softDisc, dust, clamp } from "./trap-paint.mjs";
import { lay, masonry } from "./trap-looks-walls.mjs";

const HALF = 14, STAYS = 7, HOME = 0.6; // half the groove's width, how much of the slab is still seen when it is open, and the seconds a shut one waits for its painted wall to be back over it
const eased = (k) => k * k * (3 - 2 * k);
/** Seconds a slab of this many squares takes. */
export const slidesFor = (squares) => clamp(0.9 + squares * 0.25, 1.1, 2.6);
/** How far along the slab is, 0 shut to 1 open, `t` seconds after it began to go `to` from `from`. */
export const slabAt = ({ from, to, t, takes }) => from + (to - from) * eased(clamp(t / takes));

/** sound(at) as a slab begins to move; reduced() whether movement is to be spared; picture(id) a painted wall's own { canvas, box }, or null; home(id) as a slab is shut again. */
export function createSlidWalls({ PIXI, layers, grid, sound = () => {}, shake = () => {}, reduced = () => false, picture = () => null, home = () => {}, look = null }) {
  const all = new Map();
  const drop = (id) => { const e = all.get(id); if (e) { all.delete(id); e.look.destroy(); } };
  const build = look ?? ((c, id) => {
    const s = grid(), [x1, y1, x2, y2] = c.map((v) => v / s * 100), long = Math.hypot(x2 - x1, y2 - y1), box = { x: Math.min(c[0], c[2]), y: Math.min(c[1], c[3]), w: Math.abs(c[2] - c[0]), h: Math.abs(c[3] - c[1]) };
    const ctx = trapContext({ PIXI, trap: {}, box, layers: layers(), grid: s }), line = new PIXI.Container(), groove = new PIXI.Graphics(), slab = new PIXI.Container(), shade = new PIXI.Container(), cut = new PIXI.Graphics();
    line.position.set(x1, y1); line.rotation = Math.atan2(y2 - y1, x2 - x1); ctx.layers.low.addChild(line);
    groove.beginFill(0x15110e, 0.94).drawRect(0, -HALF, long, HALF * 2).endFill().beginFill(0x2b2621, 0.9).drawRect(0, -HALF + 5, long, HALF * 2 - 7).endFill();
    for (const y of [-4.5, 5.5]) groove.lineStyle(1.6, 0x0d0b09, 0.9).moveTo(0, y).lineTo(long, y).lineStyle(0.7, 0x6d655b, 0.55).moveTo(0, y + 1.4).lineTo(long, y + 1.4);
    const end = sprite(PIXI, softDisc(ctx)); end.scale.set(0.5, 0.75); shade.addChild(end);
    // (Laid along the wall as it lies, so its lit side stays toward the light whichever way the wall runs.)
    const turn = line.rotation, inner = new PIXI.Container(); inner.rotation = -turn; slab.addChild(inner);
    const own = picture(id);
    if (own) { const texture = PIXI.Texture.from(own.canvas), wall = new PIXI.Sprite(texture); wall.position.set(own.box.x / s * 100 - x1, own.box.y / s * 100 - y1); wall.width = own.box.w / s * 100; wall.height = own.box.h / s * 100; inner.addChild(wall); ctx.freed = () => texture.destroy(true); }
    else lay(PIXI, inner, { x: 0, y: 0 }, { x: Math.cos(turn) * long, y: Math.sin(turn) * long }, (i) => masonry(ctx, i % 3));
    cut.beginFill(0xffffff).drawRect(0, -40, long, 80).endFill(); line.addChild(groove, shade, slab, cut); slab.mask = cut; shade.mask = cut;
    const puffs = dust(ctx, ctx.layers.mid, [[x1, y1, 0.05, 8], [x1, y1, 0.5, 6], [x2, y2, 0.08, 5]], { size: 0.8 });
    return ctx.finish({ long, set(k, t) { const gone = k * Math.max(0, long - STAYS); slab.position.x = -gone; shade.position.x = long - gone; shade.visible = k > 0.01; groove.visible = k > 0; puffs(t); } });
  });
  return {
    /** Draws a wall slid open; `moving`: it is seen to go. */
    open(id, c, { moving = false } = {}) {
      const key = c.join(), old = all.get(id); if (old?.key === key && old.to === 1) return;
      const k = old?.key === key ? old.k : 0; drop(id);
      const e = { key, c, to: 1, from: k, k, t: 0, look: build(c, id) }; e.takes = slidesFor(e.look.long / 100); if (!moving || reduced()) { e.k = 1; e.t = 99; } all.set(id, e); e.look.set(e.k, e.t); if (moving) begin(e);
    },
    /** It goes back to being the map's own wall; `moving`: it is seen to. */
    shut(id, { moving = false } = {}) { const e = all.get(id); if (!e) return; if (!moving || reduced()) { drop(id); return; } if (e.to === 0) return; e.from = e.k; e.to = 0; e.t = 0; begin(e); },
    tick(seconds) { for (const [id, e] of all) { if (e.t >= 99) continue; e.t += seconds; e.k = slabAt(e); if (e.to === 0 && e.t >= e.takes) { if (!e.home) { e.home = true; e.look.set(0, e.t); home(id); } else if (e.t >= e.takes + HOME) drop(id); continue; } e.look.set(e.k, e.t); if (e.t > e.takes + 2) e.t = 99; } },
    get busy() { for (const e of all.values()) if (e.t < 99) return true; return false; },
    /** Whether this wall is off its place, and so not to be painted there. */
    has(id) { const e = all.get(id); return !!e && !e.home; },
    clear() { for (const id of [...all.keys()]) drop(id); },
    get size() { return all.size; },
  };
  function begin(e) { const at = { x: (e.c[0] + e.c[2]) / 2, y: (e.c[1] + e.c[3]) / 2 }; sound(at); shake(at); }
}
