// The sound of a trap that keeps going: its own recordings one after another, each begun as the last one fades, until it is hushed.
import { trapSound } from "./trap-sounds.mjs";

// `over`: seconds of the last playing still heard as the next begins; `rest`: seconds of quiet between; `every`: seconds from one to
// the next at usual speed (a blade is heard once in each full swing). A look that is not here is heard once.
const LOOPS = Object.freeze({ jet: { over: 0.4 }, gas: { over: 0.8 }, arcs: { over: 0.3 }, haunt: { over: 1 }, flood: { over: 0.8 }, swarm: { over: 0.6 }, quicksand: { rest: 3 }, shriek: { every: 3 }, blade: { every: 2 * Math.PI / 5 }, saws: { over: 0.5 }, statue: { over: 0.4 }, pillar: { over: 0.3 }, tar: { over: 0.4 }, mimic: { rest: 2 }, hands: { rest: 2 } });
const OWN_FILE = { over: 0.05 }, SHORTEST = 0.3, LISTEN_AGAIN = 2, FADE = 0.6;
/** Whether a trap's sound goes on for as long as the trap does. */
export const keepsSounding = (trap) => (trap?.when === "always" || trap?.after === "stays") && trap.kind in LOOPS;

/** play(trap, file, at) gives a promise of { seconds, stop(fadeSeconds) }, or of null where nobody hears it; now() in seconds. */
export function createTrapLoops({ play, now = () => performance.now() / 1000, later = (fn, seconds) => setTimeout(fn, seconds * 1000), cancel = (t) => clearTimeout(t) }) {
  const all = new Map();
  const next = async (id, loop, due) => {
    const { trap, at } = loop, sound = trapSound(trap); if (!sound) return;
    let playing = null; try { playing = await play(trap, sound.file, at); } catch { /* tried again below */ }
    if (all.get(id) !== loop) { playing?.stop(FADE); return; }
    const how = trap.sound === "file" ? OWN_FILE : LOOPS[trap.kind];
    if (playing) loop.playing = playing;
    const gap = !playing ? LISTEN_AGAIN : how.every ? how.every / trap.speed : Math.max(SHORTEST, playing.seconds + (how.rest ?? 0) - (how.over ?? 0));
    const then = Math.max(due + gap, now()); loop.timer = later(() => void next(id, loop, then), then - now());
  };
  const hush = (id) => { const loop = all.get(id); if (!loop) return; all.delete(id); if (loop.timer) cancel(loop.timer); if (loop.first) for (const t of loop.first) cancel(t); loop.playing?.stop(FADE); };
  return { hush, /** `late`: it was going already when this screen came to see it, so what is heard as it begins is not. */
    hum(id, trap, at, late = false) {
      hush(id); const loop = { trap, at, timer: null, playing: null, first: [] }, begins = late ? null : trapSound(trap); all.set(id, loop);
      if (!begins?.wait && !begins?.also.length) { void next(id, loop, now()); return; }
      const one = async ({ file, until }) => { let s = null; try { s = await play(trap, file, at); } catch { /* not heard */ } if (s && until) loop.first.push(later(() => s.stop(FADE), until)); };
      for (const a of begins.also) if (a.wait) loop.first.push(later(() => void one(a), a.wait)); else void one(a);
      if (begins.wait) { const due = now() + begins.wait; loop.timer = later(() => void next(id, loop, due), begins.wait); } else void next(id, loop, now());
    } };
}
