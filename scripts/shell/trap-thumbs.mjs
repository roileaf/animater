// The pictures in the trap picker: each look drawn once, part way through going off, and kept for the session. One a frame, so that
// opening the panel never stalls.
import { buildLook } from "../engines/traps/traps.mjs";

// How far through each look says most.
const SHOT = { spikes: 0.6, darts: 0.34, blade: 1.13, rocks: 3, pit: 0.32, net: 1.4, jet: 1, rune: 0.72, gas: 4, arcs: 1.13, haunt: 4, hammer: 0.9, jaws: 0.9, flood: 1.3, quicksand: 3, shriek: 0.62, swarm: 1.6, time: 2, cage: 1.2, divider: 1.2, snakes: 2.2, splash: 1.6, plate: 1.2, spiders: 3.2, rats: 2.4, log: 2.4, chandelier: 1.15, icicles: 2.4, sand: 2.3, bones: 2.6, roll: 1.45, crush: 1.6, collapse: 1.5, saws: 1.6, mimic: 0.72, hands: 1.5, statue: 1.7, web: 1.6, pillar: 1.7, mirror: 1.9, freeze: 1.1, tar: 3.1 };
const SIZE = 144, BOX = { x: 25, y: 25, w: 150, h: 150 }, WIDE = { x: 75, y: 25, w: 150, h: 150 }, STONE = 0x4c4740, TRIES = 200;

// Wide ones, for the top of a chat card: on a floor of slabs, in squares small enough for several.
const STRIP = { w: 320, h: 120, grid: 60, from: { x: 8, y: 60 }, box: { x: 30, y: 5, w: 260, h: 110 }, side: { x: 15, y: 5, w: 295, h: 110 } }, SIDEWAYS = new Set(["darts", "jet", "statue", "flood", "roll"]);
const slabs = (g, W, H) => {
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; g.beginFill(0x24211d).drawRect(0, 0, W, H).endFill();
  for (let y = -8, k = 0; y < H; y += 32, k++) for (let x = -20 * (k % 2) - 10; x < W;) { const w = 34 + rnd() * 34, v = 0.86 + rnd() * 0.24, tone = [0x5a, 0x54, 0x4b].reduce((a, q) => (a << 8) | Math.round(q * v), 0); g.beginFill(tone).drawRoundedRect(x + 0.8, y + 0.8, w - 1.6, 30.4, 2).endFill(); x += w; }
};

/** thumb(trap, then) gives its picture (a data address), or null while it is not drawn yet; then() is called once it is. strip(trap, then) gives
 *  a wide one, and hands it to then(picture). */
export function createTrapThumbs({ PIXI, renderer, ready, build = buildLook, frame = (fn) => requestAnimationFrame(fn) }) {
  const done = new Map(), queue = [];
  let going = false, tell = null;
  const shoot = (trap, strip) => {
    const W = strip ? STRIP.w : 200, H = strip ? STRIP.h : 200;
    const root = new PIXI.Container(), ground = new PIXI.Graphics(), layers = {}; if (strip) slabs(ground, W, H); else ground.beginFill(STONE).drawRect(0, 0, W, H).endFill(); root.addChild(ground);
    for (const k of ["low", "mid", "high", "glow"]) root.addChild(layers[k] = new PIXI.Container());
    let whole = true, look = null, target = null;
    try {
      const wide = trap.kind === "darts" || trap.kind === "jet";
      look = build({ PIXI, kind: trap.kind, trap: { ...trap, ends: null, way: null, figure: true, closes: 3 }, box: strip ? (SIDEWAYS.has(trap.kind) ? STRIP.side : STRIP.box) : wide ? WIDE : BOX, inside: () => true, from: strip ? STRIP.from : { x: 14, y: 100 }, layers, grid: strip ? STRIP.grid : 100, seed: 3, thumb: true, ready: (program) => { const yes = ready(program); whole &&= yes; return yes; } });
      for (let i = 1; i <= 12; i++) look.set((SHOT[trap.kind === "falls" ? trap.form : trap.kind] ?? 1) * i / 12, 0, 3.1);
      if (!whole) return null;
      target = PIXI.RenderTexture.create({ width: W, height: H, resolution: strip ? 2 : SIZE / 200 }); renderer().render(root, { renderTexture: target });
      return renderer().extract.canvas(target).toDataURL("image/webp", 0.9);
    } finally { look?.destroy(); target?.destroy(true); root.destroy({ children: true }); }
  };
  const next = () => {
    const job = queue.shift(); if (!job) { going = false; return; }
    let picture = ""; try { picture = shoot(job.trap, job.strip); } catch (error) { console.warn("Animater | trap picture", error); }
    // (Null: its shader is still being prepared. Tried again a frame later, for a while.)
    if (picture === null && job.tries++ < TRIES) queue.push(job); else { done.set(job.key, picture || ""); if (job.strip) for (const then of job.thens) then(picture || null); else tell?.(); }
    frame(next);
  };
  const ask = (trap, strip, then) => {
      const { speed, when, by, wait, after, empty, pause, rest, from, ends, way, figure, closes, sound, soundFile, volume, shake, recipe, warn, ...seen } = trap, key = `${strip ? "strip " : ""}${JSON.stringify(seen)}`; if (!strip) tell = then;
      if (done.has(key)) return done.get(key) || null;
      const job = queue.find((q) => q.key === key); if (job) job.thens.push(then); else queue.push({ key, trap, strip, tries: 0, thens: [then] });
      if (!going) { going = true; frame(next); }
      return null;
  };
  return { thumb: (trap, then) => ask(trap, false, then), strip: (trap, then) => ask(trap, true, then) };
}
