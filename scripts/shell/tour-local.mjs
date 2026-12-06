// While a tour runs, nothing it does reaches another screen: Animater's socket messages about the practice scene are
// dropped (the rest of the world's traffic carries on), Sequencer effects and sounds play locally, and chat is whispered
// to the tourer alone.
import { ID } from "../core/model.mjs";
import { isTouring } from "./tour-session.mjs";
import { isPractice } from "./cutscene-practice-scene.mjs";

const WRAPPED = Symbol.for("animater.tourLocal");
const CHANNEL = `module.${ID}`;
let muted = 0, loud = 0;

export const mutedSends = () => muted;

// A send about the GM's real world while a tour runs (a real combat's flash screen): `fn` emits past the mute. Only what
// `fn` sends at once, synchronously.
export function aloud(fn) {
  loud++;
  try { return fn(); } finally { loud--; }
}

// A message about a practice scene: the one it names, or (naming none) the one this screen is viewing.
const aboutPractice = (game, data) => {
  const id = data?.sceneId;
  return id ? isPractice(game?.scenes?.get?.(id)) : isPractice(globalThis.canvas?.scene);
};

export function installTourLocal(game, Hooks) {
  const socket = game?.socket;
  if (socket && !socket[WRAPPED] && typeof socket.emit === "function") {
    // The emit underneath, looked up at each call (a wrapper another module puts on the socket's prototype later is
    // still called); only one the socket itself held before this is kept as it was.
    const own = Object.prototype.hasOwnProperty.call(socket, "emit") ? socket.emit : null;
    socket.emit = function (event, ...rest) {
      if (event === CHANNEL && isTouring() && !loud && aboutPractice(game, rest[0])) { muted++; return undefined; }
      return (own ?? Object.getPrototypeOf(socket).emit).call(this, event, ...rest);
    };
    Object.defineProperty(socket, WRAPPED, { value: true });
  }
  Hooks?.on?.("preCreateChatMessage", (doc) => {
    if (!isTouring()) return;
    doc.updateSource({ whisper: [game.user.id], blind: false });
  });
}

// While a tour runs, keep a section on this screen. Sequencer's locally(true) only adds this user to the section's
// users, and forUsers adds more, so playback limiting a sound or layer to its listeners (forUsers) would send it to
// players again; forUsers becomes a no-op and locally(false) is ignored.
function keepLocal(section) {
  if (!section || typeof section.locally !== "function") return section;
  const locally = section.locally;
  locally.call(section, true);
  section.locally = function (on = true) { if (on) locally.call(this, true); return this; };
  section.forUsers = function () { return this; };
  return section;
}

// A Sequencer sequence whose effects and sounds stay on this screen while a tour runs.
export function tourSequence(seq) {
  if (!isTouring() || !seq) return seq;
  for (const name of ["effect", "sound"]) {
    const add = seq[name];
    if (typeof add !== "function") continue;
    seq[name] = function (...args) {
      const section = add.apply(this, args);
      return isTouring() ? keepLocal(section) : section;
    };
  }
  return seq;
}
