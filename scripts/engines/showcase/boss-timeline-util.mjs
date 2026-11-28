// Shared pieces of the boss arrival and defeat timelines (boss-arrivals.mjs, boss-defeats.mjs): curves, light dips, the look.
export const WARM = [255, 176, 96];
// The mock's map was drawn at 89 px a square; its pixel distances are scaled by the scene's grid so they keep their size in squares.
export const MOCK_GRID = 89;
// PIXI.BLEND_MODES.ADD (PIXI 7): the kit's sprites are made additive for the glows the mock drew with its own GLOW sprites.
export const ADD = 1;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a)), sm = (t) => t * t * (3 - 2 * t);
export const mix = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
export const noise = (t, s) => Math.sin(t * 7.3 + s * 13) * 0.5 + Math.sin(t * 13.1 + s * 7) * 0.3 + Math.sin(t * 23.7 + s * 3) * 0.2;
export const unit = (ctx) => (Number(ctx.grid) > 0 ? ctx.grid : MOCK_GRID) / MOCK_GRID;
export const rnd = (ctx) => (typeof ctx.random === 'function' ? ctx.random : Math.random);
// The mock rolled its odds once a frame at 60 fps; scaled by time so the frame rate does not change how often.
export const chance = (ctx, p, dt) => rnd(ctx)() < Math.min(1, p * dt * 60);
// A kit sprite the timeline keeps may be faded out or cleared under it: write to it only while it lives.
export const alive = (s) => !!s && !s.destroyed;
export const lightAt = (s) => ({ x: s?.data?.x ?? s?.x ?? 0, y: s?.data?.y ?? s?.y ?? 0 });
// The look the token returns to: every field sent each frame so nothing lingers from the frame before.
export const LOOK = Object.freeze({ alpha: 1, bright: 1, sat: 1, tint: null, amount: 0, dx: 0, dy: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0 });
export const look = (ctx, state) => ctx.look({ ...LOOK, ...state });
// A glint list for fx.glints, never more than the kit's cap in one call.
export const glints = (ctx, list) => { if (list.length) ctx.fx.glints(list.slice(0, 30)); };

// Light dips: a footfall darkens every light for a moment; something passing darkens the lights it passes. Seconds left, per light.
export function createDips() {
  const per = new Map(); let all = 0;
  return {
    all(d) { all = d; per.clear(); },
    near(i, d) { per.set(i, d); },
    get(i) { return Math.max(all, per.get(i) ?? 0); },
    step(dt) { all = Math.max(0, all - dt); for (const [i, v] of per) per.set(i, Math.max(0, v - dt)); },
  };
}

// Places a kit shadow (fx.shadow) as the mock placed its own: `size` its width on the map, `blur` in pixels.
export function placeShadow(sh, { x, y, rotation = 0, size, blur, alpha }) {
  if (!alive(sh)) return;
  sh.position?.set?.(x, y); sh.rotation = rotation;
  const tw = sh.texture?.width || size; sh.scale?.set?.(size / tw);
  if (sh.blur) sh.blur.blur = blur;
  sh.alpha = alpha;
}
