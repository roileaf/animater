// Everything this module floats over the page — a panel, a tooltip, a full-screen flash — is a plain element put into
// Foundry's page, and where it sits comes from the stylesheet alone. Foundry's <body> is a flex row, so an element
// that the stylesheet has not reached is not merely plain: it becomes a column of that row, taking a strip of the
// window for itself and pushing Foundry's own sidebar aside to make room.
//
// (Issue #25: Map Painter and Moments "move the right-hand menu over to the left", with nothing selectable. Forcing
// the Moments panel to position: static here moved the sidebar left by exactly the panel's width, which is the
// screenshot. The stylesheet had not reached it.)
//
// So nothing is trusted to arrive styled. Each floating thing is put on the page through here, and anything that lands
// without a placing of its own is given one. When the stylesheet is doing its job — which is every ordinary session —
// none of this runs at all: the element is already placed, and it is left exactly as it was.

/** Whether a floating element has lost its placing (pure): one left static is a column of Foundry's flex body. */
export const adrift = (position) => !position || position === "static";

// Where each kind of floating thing goes when it has to place itself. Plain, not pretty: this is the look of a
// stylesheet that did not arrive, and it only has to be usable and out of the way of Foundry's own furniture.
const PLACES = Object.freeze({
  // A panel the GM works in: in the corner its stylesheet would have put it, and never taller than the window.
  panel: { position: "fixed", right: "18px", bottom: "18px", "z-index": "71", "max-height": "80vh", "overflow": "auto" },
  // A layer over the whole window that is only ever looked at, never clicked.
  cover: { position: "fixed", inset: "0", "z-index": "70", "pointer-events": "none" },
  // A layer over the whole window that is meant to be clicked (a handout waiting to be put down).
  stage: { position: "fixed", inset: "0", "z-index": "73" },
  // One that puts itself where it points (a tooltip sets its own top and left): it needs taking out of the row, no more.
  point: { position: "fixed", "z-index": "72" },
});

/** What a floating element of this kind must be given to place itself (pure). An unknown kind is treated as a panel. */
export const placing = (kind = "panel") => ({ ...(PLACES[kind] ?? PLACES.panel) });

/**
 * Puts a floating element on the page and makes sure it is placed. `put` does the putting (so one can go after the
 * board rather than at the end of the body), `styleOf` reads back what the stylesheet made of it. True when this had
 * to place the element itself, which is to say the stylesheet never reached it.
 */
export function floated(el, kind = "panel", put = null, styleOf = (e) => globalThis.getComputedStyle?.(e)) {
  if (!el) return false;
  if (put) put(el); else globalThis.document?.body?.append(el);
  let how = null;
  try { how = styleOf(el); } catch { how = null; }
  // Only when it is plainly adrift: told nothing about how it landed, nothing is changed. A rule that cannot see must
  // not reach for the element either.
  if (!how || !adrift(how.position)) return false;
  // Set as the element's own, and firmly: a stylesheet that placed it would not have left it static, so whatever is
  // overriding it here is not something to lose a working panel to.
  for (const [name, value] of Object.entries(placing(kind))) {
    try { el.style?.setProperty?.(name, value, "important"); } catch { /* an element with no style of its own */ }
  }
  return true;
}

/**
 * Where a dragged panel may stand (pure): its top-left kept so at least `keep` px of it, title bar included, stays in the
 * window. `at` { left, top } as asked, `size` { w, h } the panel's, `view` { w, h } the window's.
 */
export function keptOnScreen(at, size, view, keep = 60) {
  const w = Math.max(0, Number(size?.w) || 0), vw = Math.max(0, Number(view?.w) || 0), vh = Math.max(0, Number(view?.h) || 0);
  const left = Math.min(Math.max(Number(at?.left) || 0, Math.min(0, keep - w)), Math.max(0, vw - keep));
  const top = Math.min(Math.max(Number(at?.top) || 0, 0), Math.max(0, vh - 30));
  return { left: Math.round(left), top: Math.round(top) };
}

/**
 * Lets a panel be moved by its title bar (`head` a selector inside it; its buttons and lists still click), anywhere on
 * the screen, and remembers where for next time on this screen (`key`). The panel's contents may be drawn again freely:
 * the listener is on the panel itself. (Roi: "why we cant move the plan and style windows anywhere we want".)
 */
export function movableByHead(el, head, key) {
  if (!el?.addEventListener) return;
  const store = `animater.panelAt.${key}`, view = () => ({ w: globalThis.innerWidth ?? 1920, h: globalThis.innerHeight ?? 1080 });
  const size = () => { const r = el.getBoundingClientRect?.(); return { w: r?.width ?? 300, h: r?.height ?? 300 }; };
  const put = (at) => { const p = keptOnScreen(at, size(), view()); el.style.left = `${p.left}px`; el.style.top = `${p.top}px`; el.style.right = 'auto'; el.style.bottom = 'auto'; return p; };
  try { const was = JSON.parse(globalThis.localStorage?.getItem(store) ?? 'null'); if (was && Number.isFinite(was.left) && Number.isFinite(was.top)) put(was); } catch { /* where the stylesheet puts it */ }
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.target?.closest?.(head) || e.target.closest('button, select, input, textarea, a')) return;
    const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch { /* moves while over it */ }
    const move = (m) => put({ left: m.clientX - dx, top: m.clientY - dy });
    const up = (u) => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      const p = put({ left: u.clientX - dx, top: u.clientY - dy });
      try { globalThis.localStorage?.setItem(store, JSON.stringify(p)); } catch { /* not kept */ }
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
}
