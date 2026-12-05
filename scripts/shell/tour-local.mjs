// While a tour runs, nothing it does reaches another screen: Animater's socket messages are dropped, Sequencer
// effects and sounds play locally, and chat is whispered to the tourer alone.
import { ID } from "../core/model.mjs";
import { isTouring } from "./tour-session.mjs";

const WRAPPED = Symbol.for("animater.tourLocal");
const CHANNEL = `module.${ID}`;
let muted = 0;

export const mutedSends = () => muted;

export function installTourLocal(game, Hooks) {
  const socket = game?.socket;
  if (socket && !socket[WRAPPED] && typeof socket.emit === "function") {
    const emit = socket.emit;
    socket.emit = function (event, ...rest) {
      if (event === CHANNEL && isTouring()) { muted++; return undefined; }
      return emit.call(this, event, ...rest);
    };
    Object.defineProperty(socket, WRAPPED, { value: true });
  }
  Hooks?.on?.("preCreateChatMessage", (doc) => {
    if (!isTouring()) return;
    doc.updateSource({ whisper: [game.user.id], blind: false });
  });
}

// A Sequencer sequence whose effects and sounds stay on this screen while a tour runs.
export function tourSequence(seq) {
  if (!isTouring() || !seq) return seq;
  for (const name of ["effect", "sound"]) {
    const add = seq[name];
    if (typeof add !== "function") continue;
    seq[name] = function (...args) {
      const section = add.apply(this, args);
      if (isTouring()) section?.locally?.(true);
      return section;
    };
  }
  return seq;
}
