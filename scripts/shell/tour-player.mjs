// A practice player for the welcome tour's Players' animations chapter: the GM's views of player work read real users
// (game.users), so while a tour runs on this screen a stand-in joins them. It lives in this module's memory only: no
// User document, no flag written to the world, no chat message. Outside a tour there is none, and whatever it held
// (its animations, the GM seated as it) is dropped when a tour begins or ends.
import { ID, validateRecipe } from "../core/model.mjs";
import { isTouring, onTourChange } from "./tour-session.mjs";

export const PRACTICE_PLAYER_ID = "tourPracticePlayer";
export const PRACTICE_PLAYER_RECIPE = "tour-practice-sparkle";
const ART = "icons/svg/aura.svg";

// Its one animation: a sparkle on the attacker, then on the target (core art, plays without JB2A).
export function practicePlayerRecipe() {
  return validateRecipe({
    id: PRACTICE_PLAYER_RECIPE, name: "Practice: sparkle strike", trigger: "attack",
    stages: [
      { stageId: "a", kind: "cast", subject: "source", assets: [ART], duration: 1200 },
      { stageId: "b", kind: "impact", subject: "targets", assets: [ART], duration: 1200 },
    ],
  });
}

let player = null;
let seated = false;

function makePlayer() {
  const flags = { [ID]: { playerRecipes: { schema: 1, recipes: [practicePlayerRecipe()] } } };
  return Object.freeze({
    id: PRACTICE_PLAYER_ID,
    name: "Practice player",
    isGM: false,
    active: false,
    getFlag: (ns, key) => { const v = flags[ns]?.[key]; return v === undefined ? undefined : structuredClone(v); },
    // Only while the tour that made it runs: a late save after Stop lands nowhere.
    setFlag: async (ns, key, value) => {
      if (!isTouring() || player === null) return undefined;
      (flags[ns] ??= {})[key] = structuredClone(value);
      return value;
    },
  });
}

// The practice player while a tour runs (the same one for the whole tour), else null.
export function practicePlayer() {
  if (!isTouring()) return null;
  return (player ??= makePlayer());
}
// The users the GM's player views read, with the practice player among them while a tour runs.
export const withPracticePlayer = (users = []) => [...users, practicePlayer()].filter(Boolean);

// The GM sees the workspace as the practice player would (their own library): only while a tour runs.
export function seatAsPlayer(on) { seated = isTouring() && !!on; }
export const seatedAsPlayer = () => seated && isTouring();

onTourChange(() => { player = null; seated = false; });
