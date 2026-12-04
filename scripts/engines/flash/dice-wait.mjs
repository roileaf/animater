// A roll's 3D dice landing. Dice So Nice and Dicer (which keeps Dice So Nice's API) both offer
// game.dice3d.waitFor3DAnimationByMessageID, so a moment read from a roll (a critical hit) can wait for
// the dice to stop before its flash screen covers them. Without a 3D dice module it resolves at once,
// and it never waits longer than `limit`, so a lost animation cannot hold the screen back for good.
export const DICE_WAIT_LIMIT = 12000;

// Resolves true once the dice have landed, false when there was nothing to wait for, the wait failed or ran out.
export function diceLanded(messageId, { dice3d = globalThis.game?.dice3d, limit = DICE_WAIT_LIMIT } = {}) {
  if (!messageId || typeof dice3d?.waitFor3DAnimationByMessageID !== "function") return Promise.resolve(false);
  return new Promise((resolve) => {
    let timeout = null;
    const done = (landed) => { clearTimeout(timeout); resolve(landed); };
    timeout = setTimeout(() => done(false), limit);
    // The dice modules mark a message as animating in their own createChatMessage hooks, which may run
    // after the hook that noticed the crit: ask on the next task, once every hook has seen the message.
    setTimeout(() => {
      Promise.resolve().then(() => dice3d.waitFor3DAnimationByMessageID(messageId)).then(() => done(true), () => done(false));
    }, 0);
  });
}
