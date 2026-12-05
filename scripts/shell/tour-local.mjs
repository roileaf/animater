// While a tour runs, nothing it does reaches another screen: Animater's socket messages about the practice scene are
// dropped (the rest of the world's traffic carries on), Sequencer effects and sounds play locally, and chat is whispered
// to the tourer alone.
import { ID } from "../core/model.mjs";
import { isTouring } from "./tour-session.mjs";
import { isPractice } from "./cutscene-practice-scene.mjs";

const WRAPPED = Symbol.for("animater.tourLocal");
const CHANNEL = `module.${ID}`;
let muted = 0;

export const mutedSends = () => muted;

// A message about a practice scene: the one it names, or (naming none) the one this screen is viewing.
const aboutPractice = (game, data) => {
  const id = data?.sceneId;
  return id ? isPractice(game?.scenes?.get?.(id)) : isPractice(globalThis.canvas?.scene);
};

export function installTourLocal(game, Hooks) {
  const socket = game?.socket;
  if (socket && !socket[WRAPPED] && typeof socket.emit === "function") {
    const emit = socket.emit;
    socket.emit = function (event, ...rest) {
      if (event === CHANNEL && isTouring() && aboutPractice(game, rest[0])) { muted++; return undefined; }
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
