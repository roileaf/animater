// The sound of a trap that keeps going: its own recordings one after another, each begun as the last one fades, until it is hushed.
import { goesAway } from "./trap-model.mjs";
import { trapSound, shape, GOES_ON, PIT_RATS } from "./trap-sounds.mjs";

// `over`: seconds of the last playing still heard as the next begins; `rest`: seconds of quiet between; `every`: seconds from one to
// the next at usual speed (a blade is heard once in each full swing). `from`: the second of the look in which what goes on after the
// first sound begins (GOES_ON; it is that which is heard again and again). One that is not here is heard once.
const LOOPS = Object.freeze({ jet: { over: 0.4 }, gas: { over: 0.8 }, arcs: { over: 0.3 }, haunt: { over: 1 }, flood: { over: 0.8 }, swarm: { over: 0.6 }, quicksand: { rest: 3 }, shriek: { every: 3 }, blade: { every: 2 * Math.PI / 5 }, saws: { over: 0.5 }, statue: { over: 0.4 }, pillar: { over: 0.3 }, tar: { over: 0.4 }, mimic: { rest: 0.4 }, hands: { rest: 0.4 },
  "falls snakes": { rest: 1 }, "falls spiders": { over: 0.5 }, "falls rats": { over: 0.5 }, "pit rats": { over: 0.5, from: 4, then: PIT_RATS }, "pit snakes": { rest: 1, from: 0.6, then: GOES_ON["pit snakes"] }, web: { rest: 1, from: 4, then: GOES_ON.web }, mirror: { over: 1, from: 3.4, then: GOES_ON.mirror }, time: { over: 0.05, then: GOES_ON.time } });
const OWN_FILE = { over: 0.05 }, SHORTEST = 0.3, LISTEN_AGAIN = 2, FADE = 0.6, LEAST = 0.8;
const loopOf = (trap) => LOOPS[shape(trap)] ?? LOOPS[trap.kind];
/** Whether a trap is heard for as long as it moves. */
export const soundsOn = (trap) => !!loopOf(trap);
/** Whether a trap's sound goes on for as long as the trap does. (Those that run off are heard until they are gone.) */
export const keepsSounding = (trap) => (trap?.when === "always" || trap?.after === "stays") && !(goesAway(trap) && trap.leaves !== false) && soundsOn(trap);

/** play(trap, file, at) gives a promise of { seconds, stop(fadeSeconds) }, or of null where nobody hears it; now() in seconds. */
export function createTrapLoops({ play, now = () => performance.now() / 1000, later = (fn, seconds) => setTimeout(fn, seconds * 1000), cancel = (t) => clearTimeout(t) }) {
  const all = new Map();
  const next = async (id, loop, due) => {
    const { trap, at } = loop, sound = trapSound(trap, () => loop.voice), how = trap.sound === "file" ? OWN_FILE : loopOf(trap), again = loop.times > 0, left = loop.ends - now(); if (!sound || ((again || loop.late) && left < LEAST)) return;
    const list = (again || loop.late) && how.then, file = list ? list[Math.min(list.length - 1, Math.floor(loop.voice * list.length))] : sound.file;
    let playing = null; try { playing = await play(trap, file, at); } catch { /* tried again below */ }
    if (all.get(id) !== loop) { playing?.stop(FADE); return; }
    if (playing) { loop.playing = playing; loop.times++; if ((again || loop.late) && playing.seconds > left) loop.first.push(later(() => playing.stop(FADE), Math.max(0, left - FADE / 2))); }
    const gap = !playing ? LISTEN_AGAIN : how.every ? how.every / trap.speed : how.from && !again && !loop.late ? (how.from / trap.speed) - sound.wait : Math.max(SHORTEST, playing.seconds + (how.rest ?? 0) - (how.over ?? 0));
    const then = Math.max(due + gap, now()); loop.timer = later(() => void next(id, loop, then), then - now());
  };
  const hush = (id) => { const loop = all.get(id); if (!loop) return; all.delete(id); if (loop.timer) cancel(loop.timer); if (loop.first) for (const t of loop.first) cancel(t); loop.playing?.stop(FADE); };
  return { hush, /** `late`: it was going already when this screen came to see it, so what is heard as it begins is not. `ends`: the seconds until it is still, for one that
     *  does not go on. `voice`: 0 to 1, which of its recordings is its own (voiceOf). */
    hum(id, trap, at, late = false, ends = Infinity, voice = Math.random()) {
      hush(id); const loop = { trap, at, timer: null, playing: null, first: [], times: 0, late, ends: now() + ends, voice }, begins = late ? null : trapSound(trap, () => voice); all.set(id, loop);
      if (!begins?.wait && !begins?.also.length) { void next(id, loop, now()); return; }
      const one = async ({ file, until }) => { let s = null; try { s = await play(trap, file, at); } catch { /* not heard */ } if (s && until) loop.first.push(later(() => s.stop(FADE), until)); };
      for (const a of begins.also) if (a.wait) loop.first.push(later(() => void one(a), a.wait)); else void one(a);
      if (begins.wait) { const due = now() + begins.wait; loop.timer = later(() => void next(id, loop, due), begins.wait); } else void next(id, loop, now());
    } };
}
