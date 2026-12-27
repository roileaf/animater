// Floating text in Foundry: ties what happened (systems/float-source.mjs, systems/float-attacks.mjs) to who may read
// it (float-styles.mjs) and the map (float-stage.mjs), under this world's and this screen's settings.
import { recallAttribution, recallDamage } from "../engines/playback/damage-moments.mjs";
import { STYLE_IDS, CONDITION_IDS, describeFloat, lookOf, normalizeStyles } from "../engines/floattext/float-styles.mjs";
import { createFloatPreview } from "../engines/floattext/float-preview.mjs";
import { createFloatStage } from "../engines/floattext/float-stage.mjs";
import { createLetters } from "../engines/floattext/float-letters.mjs";
import { buildWhenIdle, drawableNow, parallelCompile, warmPrograms } from "../engines/tokenshade/warmup.mjs";
import { hpPath } from "../systems/hp-state.mjs";
import { installFloatSource } from "../systems/float-source.mjs";
import { packAttack, receiveAttack, resultsHidden } from "../systems/float-attacks.mjs";

export { FLOAT_MESSAGE } from "../systems/float-attacks.mjs";
// Whether an HP update hurts: a lower value (Daggerheart marks upwards), or less of what stands before it: temporary
// HP, Draw Steel's temporary Stamina, PF2e and SF2e's Stamina points.
export function isHarm(actor, changes, systemId) {
  const path = hpPath(actor, systemId).replace(/\.value$/, "").split("."), at = (from) => path.reduce((o, k) => o?.[k], from);
  const now = at(actor), next = at(changes), up = systemId === "daggerheart";
  if (next?.value != null && Number(next.value) !== Number(now?.value)) return up ? next.value > now?.value : next.value < now?.value;
  return [(hp) => hp?.temp, (hp) => hp?.temporary, (hp) => hp?.sp?.value].some((of) => of(next) != null && Number(of(next)) < (Number(of(now)) || 0));
}
const LINE_WIDTH = 190; // about "Frightened 2": on a creature narrower than this, a line reaches under the HUD's buttons
// How far the open token HUD (its bars, and beside a small creature its buttons) reaches past this token's edges, in
// the HUD's own pixels (one is the scene's UI scale), or null when it is not open on it. Measured, as systems and
// modules restyle it.
export function hudCover(hud, token) {
  const element = hud?.rendered && hud.object === token ? hud.element : null;
  if (!element?.offsetHeight) return null;
  const edge = element.getBoundingClientRect(), scale = edge.height / element.offsetHeight || 1;
  const bars = ["bar1", "bar2"].map((name) => element.querySelector(`[name="${name}"]`)).filter(Boolean).map((bar) => bar.closest(".attribute") ?? bar);
  const buttons = element.offsetWidth < LINE_WIDTH ? [...element.querySelectorAll(".control-icon")] : [];
  const boxes = [...bars, ...buttons].map((part) => part.getBoundingClientRect()).filter((b) => b.height > 0);
  return { below: Math.max(0, ...boxes.map((b) => (b.bottom - edge.bottom) / scale)), above: Math.max(0, ...boxes.map((b) => (edge.top - b.top) / scale)) };
}
const LETTERS_AHEAD = [..."0123456789+", ...new Set("MissCriticalendedTier")];

// What an HP update tells every screen about the hit behind it. A critical from a roll the table may not read is left
// out, and so is an attacker who is hidden: both would give something away.
// Rolls are remembered for half a minute, so each is told once for each creature: the next hit is not its critical.
const told = new WeakMap(), NOBODY = new Set();
// The rolls that may be behind a hit on this creature. Unlinked tokens share their actor's id, so a roll that names
// tokens has to name this one (`linked`: one creature, whichever of its tokens was named). A PF2e spell with a save
// names just one of those it caught: for the others it counts as a roll that names nobody.
const rollsFor = (log, { actorId, tokenId, linked }) => log.flatMap((d) => {
  const byToken = tokenId && d.tokenIds.size && !linked, named = d.tokenIds.size + d.actorIds.size > 0;
  if (!named || (byToken ? d.tokenIds.has(tokenId) : d.tokenIds.has(tokenId) || d.actorIds.has(actorId))) return [d];
  return d.area ? [{ ...d, crit: false, tokenIds: NOBODY, actorIds: NOBODY, roll: d }] : [];
});
export function hitNote(log, ids, isHidden) {
  const who = ids.tokenId ?? ids.actorId, fresh = rollsFor(log.filter((d) => !told.get(d)?.has(who)), ids);
  const damage = recallDamage(fresh, ids), rolled = recallAttribution(fresh, ids);
  // D&D 5e: a roll of other damage than what landed is not the one behind it.
  const by = rolled && (rolled === damage || !damage?.type || !rolled.types || rolled.types.includes(damage.type)) ? rolled : null;
  // D&D 5e works out one blow's damage several times (for its card, then for real): those copies name no attacker.
  const copies = damage && !damage.sourceTokenId ? fresh.filter((d) => !d.sourceTokenId && d.actorIds.has(ids.actorId)) : [];
  for (const d of new Set([damage, by, ...copies])) if (d) { const roll = d.roll ?? d; told.set(roll, (told.get(roll) ?? new Set()).add(who)); }
  if (!damage && !by) return null;
  const crit = [damage, by].some((d) => d?.crit === true && !d.quiet), source = by?.sourceTokenId ?? null;
  return { type: damage?.type ?? by?.type ?? null, crit, sourceTokenId: source && !isHidden(source) ? source : null };
}

export function createFloatingText({
  id, setting, quality = () => "full", hooks = globalThis.Hooks, game: givenGame, CONFIG: givenConfig, canvas = () => globalThis.canvas,
  makeStage = defaultStage, warm = warmAhead,
}) {
  // Made as the module loads, when Foundry has no game yet: both are read when used.
  const table = () => givenGame ?? globalThis.game;
  let stage = null, letters = null, stylesFrom = null, styles = null, warming = null;
  const seen = new Set();

  const read = (key, fallback) => { try { return setting(key) ?? fallback; } catch { return fallback; } }; // not registered yet
  const foundryAllows = () => { try { return table().settings.get("core", "scrollingStatusText") !== false; } catch { return true; } };
  const on = () => Boolean(stage && read("floatingText", false) && read("floatingTextLocal", false) && quality() !== "off" && foundryAllows());
  const numbersElsewhere = () => table().modules.get("pf2e-rpg-numbers")?.active === true;
  const stylesNow = () => { const raw = read("floatingTextStyles", {}); if (!styles || raw !== stylesFrom) { stylesFrom = raw; styles = normalizeStyles(raw); } return styles; };
  const tokenOf = (tokenId) => canvas()?.tokens?.get(tokenId) ?? null;
  const visible = (token) => Boolean(token?.visible) && !token.document?.isSecret;

  // False only when it could not be drawn. A text this viewer is not to read counts as dealt with: letting the
  // system's own text show instead would tell them.
  const systemSetting = (key) => table().settings.get(table().system.id, key);
  const viewer = (token, isGM = table().user.isGM === true, playerOwned = token.actor?.hasPlayerOwner === true) => ({
    isGM, playerOwned, numbers: !numbersOff(), misses: read("floatingTextMisses", true) !== false && (isGM || !resultsHidden(table().system.id, systemSetting, playerOwned)),
    monsterDamage: read("floatingTextMonsterDamage", "number"), monsterConditions: read("floatingTextMonsterConditions", true) !== false, styles: stylesNow(),
  });
  // Numbers turned off are off for everyone, the GM too, and the system's own do not come back in their place.
  const numbersOff = () => Boolean(stage && read("floatingText", false) && foundryAllows()) && read("floatingTextNumbers", true) === false;
  // The GM's choice holds on a screen that draws none of ours, too: what it keeps from this viewer (the number itself,
  // or a condition) is not for the system's own text to say either.
  const choosing = () => Boolean(stage && read("floatingText", false) && foundryAllows() && table().user.isGM !== true);
  const keepsNumbers = () => numbersOff() || (choosing() && read("floatingTextMonsterDamage", "number") !== "number");
  const keepsConditions = () => choosing() && read("floatingTextMonsterConditions", true) === false;
  const isKept = (fact, token) => (fact.kind !== "condition" && numbersOff()) || token.actor?.hasPlayerOwner !== true && (fact.kind === "condition" ? keepsConditions() : keepsNumbers());
  function emit(fact) {
    const token = tokenOf(fact.tokenId);
    if (!token) return false;
    const kept = isKept(fact, token);
    try {
      if (!on()) return kept;
      const view = describeFloat(fact, viewer(token));
      return !view || stage.show(view) || kept;
    } catch (error) {
      if (!kept) throw error;
      console.warn("Animater | floating text could not be drawn", error);
      return true;
    }
  }
  const play = (fact) => { if (on()) emit(fact); };
  const here = () => ({ sceneId: canvas()?.scene?.id ?? null, userId: table().user.id, play, seen });

  return {
    install() {
      if (stage) return;
      ({ stage, letters = null } = asStage(makeStage({ tokenOf, visible, canvas, quality, game: table(), conditionsAt: () => read("floatingTextConditionsAt", "above") })));
      installFloatSource({
        systemId: table().system.id, CONFIG: givenConfig ?? globalThis.CONFIG, hooks, localize: (key) => table().i18n.localize(key), isGM: () => table().user.isGM === true,
        takesNumbers: () => (on() || keepsNumbers()) && !numbersElsewhere(), takesConditions: () => on() || keepsConditions(), hitOf: (_actor, options) => options?.animaterFloat ?? null, emit,
      });
      hooks.on("canvasTearDown", () => { warming?.stop?.(); warming = null; stage.clear(); });
      hooks.on("deleteToken", (doc) => stage.dropToken(doc.id));
      const ahead = () => { if (on()) warming = warm({ stage, letters, renderer: canvas()?.app?.renderer, styles: stylesNow() }); };
      hooks.on("canvasReady", ahead);
      if (canvas()?.ready) ahead();
    },
    // This user's own attack: a miss (or a tier) here and on every other screen.
    attack(event) {
      if (!stage || !read("floatingText", false) || read("floatingTextMisses", true) === false) return;
      const packet = packAttack(event, table().user.id);
      if (!packet || seen.has(`sent|${packet.id}`)) return;
      seen.add(`sent|${packet.id}`);
      if (seen.size > 200) seen.delete(seen.values().next().value);
      receiveAttack(packet, table().user.id, here());
      table().socket?.emit(`module.${id}`, packet);
    },
    heard(data, senderId) { if (stage) receiveAttack(data, senderId, here()); },
    // The style window's "Try it" and the tour's demos: on this screen only, whatever players may read, or (asPlayer)
    // just what a player would.
    test(tokenId, fact, tryStyles = stylesNow(), { asPlayer = false } = {}) {
      const token = tokenOf(tokenId);
      if (!stage || !token) return false;
      const view = describeFloat({ ...fact, tokenId }, asPlayer ? viewer(token, false) : { isGM: true, playerOwned: true, misses: true, styles: normalizeStyles(tryStyles) });
      return Boolean(view && stage.show(view));
    },
    // The style window's picture (engines/floattext/float-preview.mjs), or one that draws nothing without a renderer.
    preview(element) {
      const renderer = () => canvas()?.app?.renderer ?? null;
      if (!letters || !renderer()) return { show() {}, stop() {} };
      const PIXI = globalThis.PIXI;
      return createFloatPreview({ PIXI, element, renderer, makeStage: (host) => createFloatStage({ PIXI, letters, ...host, drawable: (program) => drawableNow(renderer(), program) }) });
    },
    clear() { stage?.clear(); },
  };
}

const asStage = (made) => (made.stage ? made : { stage: made });
function defaultStage({ tokenOf, visible, canvas, quality, game, conditionsAt }) {
  const PIXI = globalThis.PIXI, letters = createLetters({ PIXI, document: globalThis.document });
  const stage = createFloatStage({
    PIXI, letters, canvas, tokenOf, visible, drawable: (program) => drawableNow(canvas()?.app?.renderer, program),
    covered: (token) => hudCover(canvas()?.hud?.token, token), conditionsAt,
    calm: () => { try { return game.settings.get("core", "photosensitiveMode") === true; } catch { return false; } },
    plain: () => quality() === "low",
  });
  return { stage, letters };
}

// Compiles the shaders and works out the letters while nobody waits for them: damage first, conditions after.
function warmAhead({ stage, letters, renderer, styles }) {
  const looks = [...new Set([...STYLE_IDS.filter((s) => !CONDITION_IDS.includes(s)), "", ...CONDITION_IDS].map((s) => (s ? lookOf(s) : "brush")))];
  const programs = stage.programs(looks);
  const compiling = parallelCompile(renderer) ? warmPrograms(renderer, programs, { parallel: 1, slowBuild: Infinity, background: true }) : buildWhenIdle(renderer, programs);
  const idle = globalThis.requestIdleCallback ? (fn) => globalThis.requestIdleCallback(fn, { timeout: 4000 }) : (fn) => setTimeout(fn, 30);
  const fonts = [...new Set(Object.values(styles).map((s) => s.font))], queue = fonts.flatMap((font) => LETTERS_AHEAD.map((char) => [char, font]));
  let stopped = false;
  const step = () => { if (stopped) return; while (queue.length) if (letters.prepare(...queue.shift())) break; if (queue.length) idle(step); };
  void Promise.all(fonts.map((font) => letters.load(font))).then(() => idle(step));
  return { stop() { stopped = true; compiling.stop?.(); } };
}
