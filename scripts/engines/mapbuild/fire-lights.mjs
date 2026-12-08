// The fires of a built or plan-painted map, as real lights (pure).
//
// A brazier, a hearth, candles or a lamp post among our own decorations glows by a light only this screen makes
// (decorations.mjs decorLightList), and an FA piece of one (a lit brazier, a filled fireplace) is a dark picture. Laid
// by Build a map or painted from the Plan view, each is given a real Foundry light instead, marked as one of ours with
// a flame (main.mjs draws the flame over every light so marked), and the decoration told not to make its own as well.
// (Roi: "for fire elements we should add actual light flame to it".)

import { DECOR_KINDS } from '../motion/decor-paint.mjs';

/** Which of our decorations burn, and as what fire (light-flames.mjs FIRE_KINDS: how its flame is drawn). */
export const DECOR_FIRES = Object.freeze({ hearth: 'brazier', brazier: 'brazier', candles: 'torch', lampPost: 'lantern' });

// An FA piece's fire by its name: [pattern, fire, the decoration whose light it gives]. Only one that is burning: a lit
// brazier or sconce, a filled fireplace, a candle, a torch.
const FA_FIRES = [
  [/brazier.*\blit\b/i, 'brazier', 'brazier'], [/fire ?place.*(filled|lit)|hearth.*lit/i, 'brazier', 'hearth'],
  [/camp ?fire.*(lit|burning)|bonfire/i, 'bonfire', 'hearth'], [/chandelier.*\blit\b|lantern.*\blit\b|lamp.*\blit\b/i, 'lantern', 'lampPost'],
  [/sconce.*\blit\b|torch(?!.*(unlit|out|holder))/i, 'torch', 'candles'], [/candle(?!.*(unlit|out))/i, 'torch', 'candles'],
];
/** An FA piece's fire (pure): { fire, like } or null for one that does not burn. `like` the decoration whose light it gives. */
export function faFire(name = '') {
  const n = String(name);
  if (/\b(unlit|empty|cold|extinguished|broken)\b/i.test(n)) return null;
  for (const [re, fire, like] of FA_FIRES) if (re.test(n)) return { fire, like };
  return null;
}

/**
 * One fire as a light (pure): the AmbientLight's data. `like` the decoration whose light it gives (its reach in
 * squares, its colour, its flicker), `scale` how much bigger than that decoration it is, `distance` the scene's units to
 * a square (light reach is in those), `flags` what marks it as built.
 */
export function fireLight({ x, y, fire = 'torch', like = 'brazier', scale = 1, distance = 5, flags = {} } = {}) {
  const l = DECOR_KINDS[like]?.light ?? { dim: 4, bright: 1.5, color: '#ff9a48', animation: { type: 'torch', speed: 4, intensity: 4 } };
  const k = Math.sqrt(Math.max(0.2, Number(scale) || 1)), d = Number(distance) > 0 ? Number(distance) : 5;
  return { x: Math.round(x), y: Math.round(y), config: { dim: +(l.dim * k * d).toFixed(2), bright: +(l.bright * k * d).toFixed(2), color: l.color ?? '#ff9a48', alpha: 0.45, animation: { type: 'torch', speed: 4, intensity: 4, ...(l.animation ?? {}) } },
    flags: { animater: { ...flags, fireKind: fire, flame: true } } };
}

/**
 * The fires among decorations (pure): `things` placements ({ kind, x, y, size }); returns { things, lights } — the same
 * placements, each that burns marked `unlit` (it makes no light of its own now), and a light for each.
 */
export function decorFires(things = [], { distance = 5, flags = {} } = {}) {
  const lights = [];
  const out = things.map((t) => {
    const fire = DECOR_FIRES[t.kind];
    if (!fire) return t;
    lights.push(fireLight({ x: t.x, y: t.y, fire, like: t.kind, scale: (Number(t.size) || DECOR_KINDS[t.kind].size) / DECOR_KINDS[t.kind].size, distance, flags }));
    return { ...t, unlit: true };
  });
  return { things: out, lights };
}

/**
 * Whether what a map lays can be broken (pure): the walls, regions and tiles it makes, marked to say so. `on` true:
 * its decorations break (their region's Can break), its doors and glass windows as the scene's props rules say; false:
 * none of it does, doors, windows and FA pieces included, even with breakable props on for the scene; null: left as
 * they come (a plan from before there was a choice). The scene's own switch for breakable props is the shell's to turn.
 * (Roi: "have a checkbox if the props are breakable or not".)
 */
export function withBreakable({ walls = [], regions = [], tiles = [] } = {}, on = null) {
  if (on !== true && on !== false) return { walls, regions, tiles };
  const own = (d, patch) => ({ ...d, flags: { ...d.flags, animater: { ...(d.flags?.animater ?? {}), ...patch } } });
  return {
    walls: on ? walls : walls.map((w) => own(w, { breakWall: { ...(w.flags?.animater?.breakWall ?? {}), door: 'never', window: 'no', wall: 'no' } })),
    regions: regions.map((r) => (r.flags?.animater?.decor ? own(r, { decor: { ...r.flags.animater.decor, canBreak: on } }) : r)),
    tiles: on ? tiles : tiles.map((t) => own(t, { prop: { ...(t.flags?.animater?.prop ?? {}), material: 'none' } })),
  };
}
