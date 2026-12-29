// A hazard's own strikes and actions (PF2e, SF2e) play a trap's look by themselves: on the GM's screen that rolled or used it, and by a
// message on every other one that sees that scene. A show only, as everything of the traps.
import { cleanTrap } from "../engines/traps/trap-model.mjs";
import { trapPlace } from "./traps.mjs";

export const TRAP_PLAY = "trap-play";
// A strike at a crowd plays at this many of them, not at all of them.
const AT_MOST = 8, POINTS = 4000;
const placesArea = (item) => /@Template\[/.test(String(item?.system?.description?.value ?? ""));
const squares = (t) => [[t.x, t.y, t.x + t.w, t.y, t.x + t.w, t.y + t.h, t.x, t.y + t.h]];

/**
 * lookFor({ item, actor }) a hazard's look by itself; homeOf(event) the hazard's token; targetsOf(event) whom it is aimed at; areasOf(doc)
 * a placed area's outline; boundTo(item) whether a recipe is made for that very item; yields(event) whether another module plays it;
 * settled(event) a promise while its dice still roll, else nothing; playRecipe(id, { source, targets, gmOnly, at }).
 */
export function createHazardPlay({ id, isGM, senderIsGM, tableOn, screenOn, sceneId, levelId, engine, lookFor, homeOf, targetsOf, areasOf, boundTo, yields, settled = () => null, pointInPolygon, emit, playRecipe = () => {}, later = (fn, ms) => setTimeout(fn, ms) }) {
  const saved = (item) => item?.flags?.[id]?.hazardLook ?? null;
  /** The look an item plays: the GM's own choice, else the one it gets by itself. { trap, own }: trap null for none, own when chosen. */
  const lookOf = (item, actor = item?.actor) => { const mine = saved(item); if (mine?.kind === "none") return { trap: null, own: true }; const trap = cleanTrap(mine && { ...mine, wait: mine.wait ?? 0, from: null, when: "step" }); return trap ? { trap, own: true } : { trap: cleanTrap(lookFor({ item, actor })), own: false }; };

  const show = ({ trap, areas, from }) => { const place = screenOn() ? trapPlace(areas, pointInPolygon) : null; if (place) engine.playOnce({ trap, ...place, from }); };
  // At `spots` (each a list of outlines), here and on every other screen.
  const play = (trap, spots, home, targets) => {
    const secret = home?.document?.hidden === true, middle = home && { x: home.x + home.w / 2, y: home.y + home.h / 2 };
    // (Whoever is hidden stays so: a strike at them is for GMs only.)
    const unseen = (i) => secret || targets[i]?.document?.hidden === true;
    spots.forEach((areas, i) => {
      const place = trapPlace(areas, pointInPolygon); if (!place) return;
      const from = middle && !place.inside(middle.x, middle.y) ? middle : null;
      show({ trap, areas, from });
      emit({ type: TRAP_PLAY, sceneId: sceneId(), level: home?.document?.level ?? levelId() ?? null, trap, areas: areas.map((a) => Array.from(a)), holes: areas.map((a) => (a.holes ?? []).map((h) => Array.from(h))), box: place.box, from, tokenIds: targets.map((t) => t.id), ...(unseen(i) ? { gmOnly: true } : {}) });
    });
    if (!trap.recipe) return;
    const open = secret ? targets : targets.filter((t) => t.document?.hidden !== true), gmOnly = secret || (targets.length > 0 && !open.length), whom = open.length ? open : targets, first = trapPlace(spots[Math.max(0, targets.indexOf(whom[0]))], pointInPolygon);
    later(() => playRecipe(trap.recipe, { source: home, targets: whom, gmOnly, at: first && { x: first.box.x + first.box.w / 2, y: first.box.y + first.box.h / 2 } }), trap.wait * 1000);
  };

  const flat = (list) => Array.isArray(list) && list.length >= 6 && list.length <= POINTS && list.every(Number.isFinite);
  return {
    lookOf,
    /** An event of the table's (adapters.mjs): true when it is a hazard's, and nothing else should play for it. */
    hazard(event) {
      const item = event?.item, actor = item?.actor ?? event?.actor;
      if (!item || event.skipped || actor?.type !== "hazard" || !isGM() || !tableOn() || !["attack", "use", "template", "damage"].includes(event.type) || yields(event) || boundTo(item)) return false;
      const { trap, own } = lookOf(item, actor); if (!trap) return own;
      // (Its damage plays nothing: the strike has.)
      if (event.type === "damage") return true;
      const area = placesArea(item); if (area !== (event.type === "template")) return true;
      const home = homeOf(event), targets = area ? [] : [...targetsOf(event)].slice(0, AT_MOST), spots = area ? [areasOf(event.template)] : targets.length ? targets.map(squares) : home ? [squares(home)] : [];
      if (!spots.some((s) => s?.length)) return false;
      const go = () => play(trap, spots, home, targets), wait = settled(event);
      if (wait?.then) wait.then(go, go); else go();
      return true;
    },
    /** Shown on the map without a roll: where the hazard stands, or in the middle of the view. */
    preview(trap, home, at) { const spot = home ?? at, whole = cleanTrap(trap); if (spot && whole) show({ trap: { ...whole, wait: 0 }, areas: squares(spot), from: null }); },
    heard(m, senderId) {
      if (!senderIsGM(senderId) || !m || m.sceneId !== sceneId() || (m.gmOnly && !isGM()) || (m.level && levelId() && m.level !== levelId())) return;
      const trap = cleanTrap(m.trap); if (!trap || !Array.isArray(m.areas) || !m.areas.length || m.areas.length > 60 || !m.areas.every(flat)) return;
      if (!["x", "y", "w", "h"].every((k) => Number.isFinite(m.box?.[k]))) return;
      const areas = m.areas.map((a, i) => Object.assign([...a], { holes: (Array.isArray(m.holes?.[i]) ? m.holes[i] : []).filter(flat) }));
      show({ trap, areas, from: Number.isFinite(m.from?.x) && Number.isFinite(m.from?.y) ? { x: m.from.x, y: m.from.y } : null });
    },
  };
}
