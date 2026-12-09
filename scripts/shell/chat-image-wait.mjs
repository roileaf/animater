// A cap on how long Foundry's chat log waits for its pictures.
//
// When the chat log is first drawn, Foundry waits for every picture in it to load before it scrolls to the bottom
// (ChatLog.waitForImages), and the sidebar waits for the chat log. A picture that never says it loaded or failed
// (a slow server, a lazy picture in the folded sidebar, another module setting the picture's own onload) holds that
// wait for good, and then no sidebar button opens its tab until the page is reloaded. Capped here: after a few seconds
// the log scrolls down anyway, and a picture that comes in later only shifts the log a little.

export const CHAT_IMAGE_WAIT_MS = 4000;
const MARK = Symbol.for('animater.chatImageWait');

/**
 * Gives `cls` its own `waitForImages`, capped at `ms` (Foundry keeps the wait on ApplicationV2, for every window; only
 * the chat log's is capped). Returns whether it changed anything: not when already capped here or on a parent class.
 */
export function capImageWait(cls, { ms = CHAT_IMAGE_WAIT_MS, timer = setTimeout } = {}) {
  if (!cls || typeof cls.waitForImages !== 'function' || cls.waitForImages[MARK]) return false;
  const base = cls.waitForImages;
  const capped = function waitForImages(element) {
    const wait = base.call(this, element);
    if (!wait || typeof wait.then !== 'function') return wait;
    return Promise.race([wait, new Promise((go) => { timer(go, ms); })]);
  };
  capped[MARK] = true;
  cls.waitForImages = capped;
  return true;
}

/** Caps Foundry's chat log (and a system's own chat log class, when it has its own wait). */
export function initChatImageWait() {
  const base = globalThis.foundry?.applications?.sidebar?.tabs?.ChatLog;
  capImageWait(base);
  const own = globalThis.CONFIG?.ui?.chat;
  if (own && own !== base) capImageWait(own);
}
