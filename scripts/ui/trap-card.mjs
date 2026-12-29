// What the chat card of a trap is made of (shell/trap-rolls.mjs says what goes on it): its picture, whom it caught, and its buttons.
export const element = (tag, className, text) => { const el = document.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el; };
export const icon = (name) => { const i = element("i", `fa-solid ${name}`); i.setAttribute("aria-hidden", "true"); return i; };

// [its icon, its colour] for each kind of damage any system has.
const HURTS = Object.freeze({
  fire: ["fa-fire", "#ff8a34"], cold: ["fa-snowflake", "#8fd0f5"], acid: ["fa-droplet", "#c3d22b"], poison: ["fa-flask-round-poison", "#9fce4a"], electricity: ["fa-bolt", "#7db4ff"], lightning: ["fa-bolt", "#7db4ff"], sonic: ["fa-volume-high", "#d8c8a0"], thunder: ["fa-volume-high", "#d8c8a0"],
  mental: ["fa-brain", "#e39ae0"], psychic: ["fa-brain", "#e39ae0"], void: ["fa-skull", "#a98be0"], necrotic: ["fa-skull", "#a98be0"], corruption: ["fa-skull", "#a98be0"], vitality: ["fa-sun", "#ffd873"], radiant: ["fa-sun", "#ffd873"], holy: ["fa-sun", "#ffd873"], spirit: ["fa-ghost", "#a5e6dd"], force: ["fa-burst", "#b7a5ff"], magical: ["fa-wand-sparkles", "#b7a5ff"],
  bludgeoning: ["fa-hammer", "#d2c4aa"], piercing: ["fa-bow-arrow", "#d2c4aa"], slashing: ["fa-sword", "#d2c4aa"], physical: ["fa-hand-fist", "#d2c4aa"],
});
export const hurtSign = (type) => HURTS[type] ?? ["fa-dice", "#d9b566"];
// What a save is made with: quick feet, a tough body, a clear mind, strength, or knowing better.
const SAVES = Object.freeze({ reflex: "fa-person-running", dex: "fa-person-running", agility: "fa-person-running", finesse: "fa-person-running", fortitude: "fa-heart-pulse", con: "fa-heart-pulse", will: "fa-brain", willpower: "fa-brain", wis: "fa-eye", instinct: "fa-eye", intuition: "fa-eye", str: "fa-hand-fist", strength: "fa-hand-fist", might: "fa-hand-fist", int: "fa-book", reason: "fa-book", knowledge: "fa-book", cha: "fa-comment", presence: "fa-comment" });
export const saveSign = (kind) => SAVES[kind] ?? "fa-shield-halved";

const PICTURE = /\.(webp|png|jpe?g|gif|avif|svg)(\?|$)/i;
/** A creature's own picture, or null for one that is a film or has none. */
export const faceOf = (token) => [token?.ring?.enabled ? token.ring.subject?.texture : null, token?.texture?.src, token?.actor?.img].find((src) => typeof src === "string" && PICTURE.test(src)) ?? null;

// (A picture nobody has scrolled to is not drawn.)
const onceSeen = (el, fn) => {
  if (!globalThis.IntersectionObserver) { fn(); return; }
  const eye = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) { eye.disconnect(); fn(); } }); eye.observe(el);
};
/** The top of the card: the trap as it looks on the map, its name on it. picture(then) gives its address now or to then() later; `had`: the one it was
 *  drawn with before, so that a card drawn again does not blink. */
export function cardTop({ name, says, dc = null, had = null, picture }) {
  const top = element("div", "an-trap-card-top"), img = element("img", "an-trap-card-pic"); img.alt = "";
  const put = (src) => { if (src) { img.src = src; img.className = "an-trap-card-pic an-on"; } };
  top.append(img, element("strong", "an-trap-card-title", name), element("p", "an-trap-card-says", says)); if (dc) top.append(element("span", "an-trap-card-dc", dc));
  if (had) put(had); else onceSeen(top, () => put(picture(put))); return top;
}
/** One creature's line. `face`: its picture, or null where it may not be known. */
export function cardRow({ name, face = null, hidden = false }) {
  const row = element("div", hidden ? "an-trap-card-who an-hid" : "an-trap-card-who"), round = element("span", "an-trap-card-face"), text = element("span", "an-trap-card-name", name);
  if (face) { const img = element("img"); img.src = face; img.alt = ""; round.append(img); } else round.append(icon("fa-user"));
  row.append(round, text); if (hidden) { const eye = icon("fa-eye-slash"); eye.title = "Hidden from players"; row.append(eye); } return row;
}
/** What a creature rolled, and unless it is `kept` from whoever looks, how well that did. */
export function cardResult({ total, label, good }, kept = false) { const got = element("span", kept ? "an-trap-card-got" : `an-trap-card-got ${good ? "an-good" : "an-poor"}`); got.append(element("b", "", String(total))); if (!kept) got.append(element("span", "", label)); return got; }
/** A button: its icon, what it does, and (`strong`) what it does it with. */
export function cardButton({ sign, text, strong = "", className = "", hue = "" }, click) {
  const b = element("button", `an-trap-btn ${className}`.trim()); b.type = "button"; if (hue) b.style.setProperty("--an-hue", hue); b.append(icon(sign), element("span", "", text)); if (strong) b.append(element("strong", "", strong)); b.addEventListener("click", click); return b;
}
