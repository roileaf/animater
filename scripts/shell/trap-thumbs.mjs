// The pictures in the trap picker: each look drawn once, part way through going off, and kept for the session. One a frame, so that
// opening the panel never stalls.
import { buildLook } from "../engines/traps/traps.mjs";

// How far through each look says most.
const SHOT = { spikes: 0.6, darts: 0.34, blade: 1.13, rocks: 3, pit: 0.32, net: 1.4, jet: 1, rune: 0.72, gas: 4, arcs: 1.13, haunt: 4, hammer: 0.9, jaws: 0.9, flood: 1.3, quicksand: 3, shriek: 0.62, swarm: 1.6, time: 2, cage: 1.2, divider: 1.2, snakes: 2.2, splash: 1.6, plate: 1.2, spiders: 3.2, rats: 2.4, log: 2.4, chandelier: 1.15, icicles: 2.4, sand: 2.3, bones: 2.6, roll: 1.45, crush: 1.6, collapse: 1.5, saws: 1.6, mimic: 0.72, hands: 1.5, statue: 1.7, web: 1.6, pillar: 1.7, mirror: 1.9, freeze: 1.1, tar: 3.1 };
const SIZE = 144, BOX = { x: 25, y: 25, w: 150, h: 150 }, WIDE = { x: 75, y: 25, w: 150, h: 150 }, STONE = 0x4c4740, TRIES = 200;

/** thumb(trap, then) gives its picture (a data address), or null while it is not drawn yet; then() is called once it is. */
export function createTrapThumbs({ PIXI, renderer, ready, build = buildLook, frame = (fn) => requestAnimationFrame(fn) }) {
  const done = new Map(), queue = [];
  let going = false, tell = null;
  const shoot = (trap) => {
    const root = new PIXI.Container(), ground = new PIXI.Graphics(), layers = {}; ground.beginFill(STONE).drawRect(0, 0, 200, 200).endFill(); root.addChild(ground);
    for (const k of ["low", "mid", "high", "glow"]) root.addChild(layers[k] = new PIXI.Container());
    let whole = true, look = null, target = null;
    try {
      const wide = trap.kind === "darts" || trap.kind === "jet";
      look = build({ PIXI, kind: trap.kind, trap: { ...trap, ends: null, way: null, figure: true, closes: 3 }, box: wide ? WIDE : BOX, inside: () => true, from: { x: 14, y: 100 }, layers, grid: 100, seed: 3, thumb: true, ready: (program) => { const yes = ready(program); whole &&= yes; return yes; } });
      for (let i = 1; i <= 12; i++) look.set((SHOT[trap.kind === "falls" ? trap.form : trap.kind] ?? 1) * i / 12, 0, 3.1);
      if (!whole) return null;
      target = PIXI.RenderTexture.create({ width: 200, height: 200, resolution: SIZE / 200 }); renderer().render(root, { renderTexture: target });
      return renderer().extract.canvas(target).toDataURL("image/webp", 0.9);
    } finally { look?.destroy(); target?.destroy(true); root.destroy({ children: true }); }
  };
  const next = () => {
    const job = queue.shift(); if (!job) { going = false; return; }
    let picture = ""; try { picture = shoot(job.trap); } catch (error) { console.warn("Animater | trap picture", error); }
    // (Null: its shader is still being prepared. Tried again a frame later, for a while.)
    if (picture === null && job.tries++ < TRIES) queue.push(job); else { done.set(job.key, picture || ""); tell?.(); }
    frame(next);
  };
  return {
    thumb(trap, then) {
      const { speed, when, by, wait, after, empty, pause, rest, from, ends, way, figure, closes, sound, soundFile, volume, shake, recipe, warn, ...seen } = trap, key = JSON.stringify(seen); tell = then;
      if (done.has(key)) return done.get(key) || null;
      if (!queue.some((q) => q.key === key)) queue.push({ key, trap, tries: 0 });
      if (!going) { going = true; frame(next); }
      return null;
    },
  };
}
