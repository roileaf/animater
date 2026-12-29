// A creature that crushing walls push stays against the wall: on each screen the wall as it is drawn there says how far along the token's own
// Foundry animation is, not the time gone by. (The two have clocks of their own: a slow screen would see the token run ahead of the wall.)
// It is said through the animation's easing. Its duration must be left alone: the token keeps its own copy, and jumps to the end once past it.
const HOLD = 2000, REST = 400, WAITS = 30; // how far from its end a held animation is kept (ms: longer than any frame); how fast one let go halfway walks the rest; how many frames one is waited for

/** animationOf(token id) the animation Foundry moves it with now ({ time, duration, easing }), or null; progress(push) how far along the wall has
 *  it, 0 to 1, or null where the trap is not going on this screen. */
export function createTrapCarry({ animationOf, progress }) {
  const held = new Map();
  return {
    start(tokenId, push) { held.set(tokenId, { push, animation: null, share: 0, waited: 0 }); },
    tick() {
      for (const [tokenId, h] of held) {
        const a = animationOf(tokenId); if (!a && !h.animation && h.waited++ < WAITS) continue;
        if (!a || (h.animation && a !== h.animation)) { held.delete(tokenId); continue; } // it is there, or somebody else moves it now
        const p = progress(h.push), first = !h.animation; h.animation = a;
        if (p === null) { held.delete(tokenId); if (!first) { const { share } = h, from = 1 - REST / a.duration; a.time = a.duration - REST; a.easing = (at) => share + (1 - share) * Math.min(1, Math.max(0, (at - from) / (1 - from))); } continue; }
        h.share = Math.max(h.share, p); if (h.share >= 1) { held.delete(tokenId); a.easing = () => 1; a.time = a.duration; continue; }
        a.easing = () => h.share; a.time = Math.min(0, a.duration - HOLD);
      }
    },
    get busy() { return held.size > 0; },
    clear() { held.clear(); },
  };
}
