// Crushing walls push whoever they reach (engines/traps/trap-press.mjs). The acting GM's screen moves each creature once, as a wall gets to
// it; every screen that draws the walls then keeps it against them (trap-carry.mjs), and on any other the move takes as long as they need.
import { cleanTrap, trapStateOf } from "../engines/traps/trap-model.mjs";
import { pressOf, pushedBy } from "../engines/traps/trap-press.mjs";

const LOOK = 100, ARRIVES = 2000, TRIES = 3; // how often, and for how long, whoever set it off is looked for (ms); how often one is asked to move

/** placeOf(region) its { box }; arrived(region, tokenId) whether that creature is seen to stand there; seen(region) how far
 *  along it is on this screen, in its own seconds, or null where it is not drawn; move(token, { x, y, ms, push }, region) moves one there (its corner; `push`: { from, to, w }, by its middle). */
export function createTrapPress({ id, actingGM, tableOn, placeOf, move, arrived = () => true, seen = () => null, later = (fn, ms) => setTimeout(fn, ms), cancel = (n) => clearTimeout(n), now = () => Date.now() }) {
  const running = new Map(), keyOf = (region) => region.uuid ?? region.id, own = (doc) => doc?.flags?.[id] ?? {};
  const stop = (region) => { const was = running.get(keyOf(region)); if (was) cancel(was.timer); running.delete(keyOf(region)); };
  const closing = (region) => { const trap = cleanTrap(own(region).trap), state = trapStateOf(own(region)); return trap?.kind === "crush" && trap.when !== "always" && (state.is === "sprung" || state.is === "spent") && tableOn() && actingGM(region.parent) ? { trap, state } : null; };
  const corner = (token, grid, p) => ({ x: Math.round(p.x - (Number(token.width) || 1) * grid / 2), y: Math.round(p.y - (Number(token.height) || 1) * grid / 2) });
  const creature = (token, grid) => { const { x, y } = token._source ?? token, w = (Number(token.width) || 1) * grid, h = (Number(token.height) || 1) * grid; return { id: token.id, token, x: x + w / 2, y: y + h / 2, w }; };

  const begin = (region, mine, on) => {
    const grid = Number(region.parent.grid?.size) || 100, place = placeOf(region); if (!place) { stop(region); return; }
    const here = () => [...(region.parent.tokens ?? [])].filter((t) => mine.isIn(region, t)).map((t) => creature(t, grid));
    const all = here(); // (The walls stop where the largest of them still has room.)
    const press = pressOf(on.trap, place.box, grid, all.length ? Math.max(...all.map((k) => k.w / grid), 0.5) : 1), from = now() + on.trap.wait * 1000, asked = new Map();
    const step = () => {
      if (running.get(keyOf(region)) !== mine) return; if (closing(region)?.state.n !== mine.n) { stop(region); return; }
      const t = seen(region) ?? (now() - from) / 1000 * press.speed; if (t > press.takes) { stop(region); return; }
      if (t >= 0) {
        const list = here(); for (const to of pushedBy(press, list, t)) {
          const { token, x, y, w } = list.find((k) => k.id === to.id), n = asked.get(to.id) ?? 0; if (token.locked || n >= TRIES) continue; asked.set(to.id, n + 1);
          void Promise.resolve(move(token, { ...corner(token, grid, to), ms: Math.round(to.ms), push: { from: { x, y }, to: { x: to.x, y: to.y }, w } }, region)).catch((error) => console.warn("Animater | crushing walls could not push a creature", error));
        }
      }
      mine.timer = later(step, LOOK);
    };
    step();
  };
  return {
    /** `off`: it has only now gone off. isIn(region, token) whether a creature stands in it. */
    match(region, { off = false, isIn = () => false } = {}) {
      if (!region?.parent) return; const on = closing(region), was = running.get(keyOf(region));
      if (!on) { stop(region); return; } if (!off || was?.n === on.state.n) return;
      stop(region); const mine = { n: on.state.n, timer: null, waited: 0, isIn }; running.set(keyOf(region), mine);
      const look = () => { if (running.get(keyOf(region)) !== mine) return; if (!on.state.token || mine.waited >= ARRIVES || arrived(region, on.state.token)) { begin(region, mine, on); return; } mine.waited += LOOK; mine.timer = later(look, LOOK); };
      look();
    },
    drop: stop,
  };
}
