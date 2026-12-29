// The chat card of a trap that asks for a save or damage: whom it caught, a button for each one's save, and the damage once for all.
// Nothing is rolled or applied by itself. The acting GM's screen makes the card and keeps it; a player's result comes to it by socket.
import { kindName, playersSee, rollSystem, rollsFor, sayOf } from "../engines/traps/trap-rolls.mjs";
import { trapKind, trapName } from "../engines/traps/trap-model.mjs";
import { element, cardTop, cardRow, cardResult, cardButton, faceOf, hurtSign, saveSign } from "../ui/trap-card.mjs";

export const TRAP_SAVED = "trap-saved";
// Those caught this close together (ms) come on one card, and those caught this soon after the last join it.
const TOGETHER = 120, JOINS = 15000;
const NOBODY = new Set(["hazard", "loot", "party", "group", "encounter"]), NAMES_SHOWN = [30, 50];
const LABELS = new Set(["Critical success", "Success", "Failure", "Critical failure", "Tier 1", "Tier 2", "Tier 3"]);
// What its picture is drawn from.
const DRAWN = ["kind", "form", "colour", "metal", "amount", "bottom", "energy", "liquid", "thick", "art"], drawnOf = (trap) => Object.fromEntries(DRAWN.filter((k) => trap[k] !== undefined && trap[k] !== "").map((k) => [k, trap[k]]));

/**
 * roller what the system rolls (systems/trap-roll-adapters.mjs); find(uuid) a token's document; message(id) and create(data) a chat message;
 * picture(look, then) the picture of a trap that looks like this, now or later to then(); setting(key) one of the system's own; user(id) who sent something; gms() the ids of GMs; escape(text) for HTML; warn(error) hears of a roll that failed.
 */
export function createTrapCards({ id, systemId, isGM, actingGM, roller, gms, find, message, user, create, emit, escape, picture = () => null, setting = () => undefined, spared = () => false, warn = () => {}, now = () => Date.now(), later = (fn, ms) => setTimeout(fn, ms) }) {
  const waiting = new Map(), open = new Map(), busy = new Set(), pictures = new Map();
  let line = Promise.resolve();
  // (One write at a time: each reads what the last one left.)
  const inTurn = (fn) => (line = line.then(fn).catch(warn));
  const cardOf = (m) => m?.flags?.[id]?.trapCard ?? null, system = rollSystem(systemId);
  const keep = (m, who) => m.update({ [`flags.${id}.trapCard.who`]: who });

  const isNpc = (token) => !token.actor?.hasPlayerOwner;
  // (What a player may not read on the map is not written on the card either.)
  const rowOf = (token) => ({ token: token.uuid, hidden: token.hidden === true, ...(!token.hidden && (!isNpc(token) || NAMES_SHOWN.includes(token.displayName)) ? { name: token.name } : {}) });
  const post = async (key, { region, trap, tokens }) => {
    const rolls = rollsFor(trap, systemId); if (!rolls) return;
    const was = open.get(key), m = was && now() - was.at < JOINS ? message(was.id) : null, card = cardOf(m), rows = tokens.map(rowOf);
    if (card && !card.rolled && !rows.some((r) => card.who.some((w) => w.token === r.token))) { was.at = now(); await keep(m, [...card.who, ...rows]); return; }
    const name = trapName(trap);
    const made = await create({ content: `<div class="an-trap-card"><strong>${escape(name)}</strong><p>${escape(sayOf(trap.kind, trap.form))}</p></div>`, speaker: { alias: trapKind(trap.kind).group === "Hazards" ? "Hazard" : "Trap" }, ...(rolls.show === "gm" ? { whisper: gms() } : {}), flags: { [id]: { trapCard: { region: region.uuid, kind: trap.kind, form: trap.form, look: drawnOf(trap), name, rolls, who: rows } } } });
    if (made) open.set(key, { id: made.id, at: now() });
  };

  const record = (messageId, uuid, result) => inTurn(async () => { const m = message(messageId), card = cardOf(m), i = card?.who.findIndex((w) => w.token === uuid) ?? -1; if (i >= 0 && !card.who[i].result) await keep(m, card.who.map((w, n) => (n === i ? { ...w, result } : w))); });
  const saveFor = async (m, row, fast = false) => {
    const card = cardOf(m), token = find(row.token), key = `${m.id}:${row.token}`; if (busy.has(key) || !token?.actor || !roller.can(token.actor, card.rolls)) return;
    busy.add(key);
    try {
      const result = await roller.save({ actor: token.actor, token, rolls: card.rolls, name: escape(card.name), fast, secret: isGM() && (row.hidden || token.hidden === true || card.rolls.show === "gm") });
      if (result) { if (isGM()) await record(m.id, row.token, result); else emit({ type: TRAP_SAVED, messageId: m.id, token: row.token, result }); }
    } catch (error) { warn(error); } finally { busy.delete(key); }
  };

  const button = (looks, click) => { const b = cardButton(looks, async (e) => { e?.preventDefault?.(); if (b.disabled) return; b.disabled = true; try { await click(); } catch (error) { warn(error); } finally { b.disabled = false; } }); return b; };
  return {
    /** A trap's region has caught this creature (its token's document). */
    caught(region, trap, token) {
      if (spared(region)) return;
      if (!rollsFor(trap, systemId) || !token?.actor || NOBODY.has(token.actor.type)) return;
      const key = region.uuid ?? region.id, w = waiting.get(key);
      if (w) { if (!w.tokens.includes(token)) w.tokens.push(token); return; }
      waiting.set(key, { region, trap, tokens: [token] }); later(() => { const due = waiting.get(key); waiting.delete(key); inTurn(() => post(key, due)); }, TOGETHER);
    },
    /** A player's screen says what they rolled. */
    heard(data, senderId) {
      const m = message(data?.messageId), card = cardOf(m), sender = user(senderId), r = data?.result; if (!card || !sender || !actingGM() || card.rolls.show === "gm" || !card.who.some((w) => w.token === data.token)) return;
      if (!sender.isGM && !find(data.token)?.actor?.testUserPermission(sender, "OWNER")) return;
      if (Number.isFinite(r?.total)) record(m.id, data.token, { total: Math.round(r.total), label: LABELS.has(r.label) ? r.label : r.good === true ? "Success" : "Failure", good: r.good === true });
    },
    /** Fills in a card as it is drawn in chat, for whoever sees it. */
    render(m, html) {
      if (m?.flags?.[id]?.trapSecret && m.whisper?.length && !isGM()) { html.style.display = "none"; return; }
      const card = cardOf(m); if (!card) return; const box = html.querySelector(".an-trap-card"); if (!box) return;
      const gm = isGM(), { rolls } = card, saves = !system.whole && rolls.asks !== "damage", ask = `${kindName(rolls)} ${system.levels ? "test" : system.save === "Reaction roll" ? "reaction" : "save"}`, dc = system.levels ? system.levels.find(([v]) => v === rolls.dc)?.[1] ?? rolls.dc : `${system.dc?.name} ${rolls.dc}`;
      const look = card.look ?? { kind: card.kind, form: card.form }, key = JSON.stringify(look), kept = (src) => { if (src) pictures.set(key, src); return src; };
      box.replaceChildren(cardTop({ name: card.name, says: sayOf(card.kind, card.form), dc: (gm || playersSee(systemId, setting).dc) && (saves || system.whole) ? dc : null, had: pictures.get(key), picture: (then) => kept(picture(look, (src) => then(kept(src)))) }));
      const left = [];
      for (const row of card.who) {
        const token = find(row.token), npc = token ? isNpc(token) : !row.name; if (!gm && (row.hidden || token?.hidden)) continue;
        // (A creature whose name is kept has its picture kept too.)
        const known = (gm ? token?.name : null) ?? row.name, can = saves && token?.actor && roller.can(token.actor, rolls), l = cardRow({ name: known ?? "A creature", face: known ? faceOf(token) : null, hidden: gm && (row.hidden || token?.hidden === true) });
        if (gm && npc && can && !row.result) left.push(row);
        if (saves) {
          if (row.result && (gm || !npc)) l.append(cardResult(row.result, !gm && !playersSee(systemId, setting, !npc).result));
          else if (row.result) l.append(element("span", "an-trap-card-wait", "Rolled"));
          else if (can && (gm || token.actor.isOwner)) l.append(button({ sign: saveSign(rolls.kind), text: ask }, () => saveFor(m, row)));
          else l.append(element("span", "an-trap-card-wait", token?.actor && !can ? "No save" : "Waiting"));
        }
        box.append(l);
      }
      if (!gm) return;
      if (left.length) box.append(button({ sign: "fa-dice-d20", text: "Roll for NPCs", className: "an-wide" }, async () => { for (const row of left) await saveFor(m, row, true); }));
      if (system.whole) { if (!card.rolled) box.append(button({ sign: "fa-dice-d20", text: "Roll for everyone caught", className: "an-wide" }, async () => { const actors = card.who.map((w) => find(w.token)?.actor).filter(Boolean), secret = rolls.show === "gm" || card.who.some((w) => w.hidden || find(w.token)?.hidden === true); if (actors.length && (await roller.hazard({ actors, rolls, name: card.name, secret }))) await inTurn(() => m.update({ [`flags.${id}.trapCard.rolled`]: true })); })); }
      else if (rolls.asks !== "save") { const [sign, hue] = hurtSign(rolls.type); box.append(button({ sign, hue, text: "Roll damage", strong: `${rolls.dice}${rolls.type ? ` ${rolls.type}` : ""}`, className: "an-wide an-hurts" }, () => roller.damage({ rolls, name: escape(card.name) }))); }
    },
  };
}
