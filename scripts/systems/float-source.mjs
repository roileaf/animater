// Floating text: reads what happened to a creature from the call each system makes to float its own text. That call
// runs on every screen, after the system's own rules about what is secret, so nothing travels and nothing shows
// twice. When ours is off, or cannot draw, the system's own call runs as if we were not there.
//
// The call does not know the update behind it. Foundry runs the document's hook straight after, in the same breath
// and with the update's options, so a fact waits for that hook to learn its type, its critical, or its old value.
import { hpPath, hpState } from "./hp-state.mjs";

const SETTLED_BY = {
  hp: ["updateActor"], item: ["createItem", "updateItem", "deleteItem"], effect: ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"],
};
const AFTER_HOOK_MS = 3000;
const numberOrNull = (v) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

export function installFloatSource({ systemId, CONFIG, hooks, localize = (k) => k, isGM = () => false, takesNumbers, takesConditions, hitOf = () => null, emit }) {
  const undo = [];
  let held = [], due = false;
  // D&D 5e, on the one screen that made the change, waits for work of its own before it floats the text: the hook has
  // been and gone. So the options of each creature's last HP change are kept a moment.
  const lastHp = new WeakMap();
  const touches = (changes, path) => path.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), changes) !== undefined;
  const rememberHp = (actor, changes, options) => { if (touches(changes, hpPath(actor, systemId).replace(/\.value$/, ""))) lastHp.set(actor, { options, at: Date.now() }); };
  const recalled = (entry) => { const last = entry.kind === "hp" ? lastHp.get(entry.actor) : null; return last && Date.now() - last.at < AFTER_HOOK_MS ? last.options : null; };

  // `finish(options, doc)` turns what the call told us into facts, once the hook has said the rest (or never came).
  // Null: nothing to say, and the system is not to say it either.
  const settle = (entry, options, doc) => {
    let drawn = false;
    try {
      const facts = entry.finish(options ?? {}, doc ?? null);
      if (!facts) return;
      for (const fact of facts) if (emit(fact) !== false) { drawn = true; entry.drew?.(fact); }
    }
    catch (error) { if (!drawn) console.warn("Animater | floating text fell back to the system's own", error); }
    if (!drawn) entry.original();
  };
  const hold = (kind, entry) => {
    held.push({ ...entry, kind });
    if (due) return;
    due = true;
    queueMicrotask(() => { due = false; const left = held; held = []; for (const e of left) settle(e, recalled(e)); });
  };
  const listen = (kinds) => {
    for (const kind of kinds) for (const name of SETTLED_BY[kind]) {
      const id = hooks.on(name, (doc, ...rest) => {
        // createX(doc, options), updateX(doc, changes, options), deleteX(doc, options)
        if (name === "updateActor" && doc) rememberHp(doc, ...rest);
        const options = name.startsWith("update") ? rest[1] : rest[0], mine = held.filter((e) => e.kind === kind && (!e.actor || kind !== "hp" || e.actor === doc));
        if (!mine.length) return;
        held = held.filter((e) => !mine.includes(e));
        for (const e of mine) settle(e, options, doc);
      });
      undo.push(() => hooks.off(name, id));
    }
  };
  const wrap = (proto, name, make) => {
    if (typeof proto?.[name] !== "function") return false;
    const own = Object.getOwnPropertyDescriptor(proto, name), original = proto[name];
    const wrapped = make(original);
    Object.defineProperty(proto, name, { value: wrapped, configurable: true, writable: true, enumerable: own?.enumerable ?? false });
    // Someone may have wrapped ours since: theirs stays, and ours goes quiet inside it.
    undo.push(() => { if (proto[name] !== wrapped) return; if (own) Object.defineProperty(proto, name, own); else delete proto[name]; });
    return true;
  };
  let stopped = false;
  undo.push(() => { stopped = true; });
  const numbers = () => !stopped && takesNumbers(), conditions = () => !stopped && takesConditions();

  const maxOf = (actor) => numberOrNull(hpState(actor, systemId)?.max);
  const seen = (token) => Boolean(token?.visible) && !token.document?.isSecret;
  // signed: below 0 is harm. A type the call itself named beats the one the hit was remembered with.
  const hpFacts = (tokenIds, actor, signed, { type = null, kind } = {}) => (options) => {
    const hit = signed < 0 ? hitOf(actor, options) : null, what = kind ?? (signed < 0 ? "damage" : "heal");
    return tokenIds.map((tokenId) => ({ tokenId, kind: what, amount: Math.abs(signed), max: maxOf(actor), type: type || hit?.type || null, crit: Boolean(hit?.crit), sourceTokenId: hit?.sourceTokenId ?? null }));
  };

  function pf2e() {
    if (!wrap(CONFIG.Token?.objectClass?.prototype, "showFloatyText", (original) => function (arg) {
      const number = typeof arg === "number";
      if (!(number ? numbers() : conditions())) return original.call(this, arg);
      if (!this.isVisible) return undefined;
      const back = { original: () => original.call(this, arg) }, tokenId = this.document.id;
      if (number) { if (arg) hold("hp", { ...back, actor: this.actor, finish: hpFacts([tokenId], this.actor, arg) }); return undefined; }
      const [event, given] = Object.entries(arg ?? {})[0] ?? [];
      if (!given || (!isGM() && given.system?.unidentified)) return undefined;
      hold("item", { ...back, finish: (options, item) => {
        const doc = item ?? given;
        // Effects are bookkeeping ("Demoralize Immunity 10 minutes"): only conditions are named.
        if (doc.type !== "condition") return null;
        const value = numberOrNull(given.value), before = numberOrNull(options.conditionValue);
        const changed = item && value != null && before != null && before !== value;
        return [{
          tokenId, kind: "condition", slug: doc.slug ?? doc.system?.slug ?? null, name: given.name, damageType: doc.system?.persistent?.damageType ?? null,
          event: changed ? (value > before ? "up" : "down") : event === "create" ? "gain" : "end", from: changed ? before : null, to: value,
        }];
      } });
      return undefined;
    })) return;
    listen(["hp", "item"]);
  }

  // D&D 5e, Daggerheart and Draw Steel float an effect's name from the effect itself. One that gives a condition has a
  // status; the rest are bookkeeping, and stay quiet.
  function effects() {
    if (!wrap(CONFIG.ActiveEffect?.documentClass?.prototype, "_displayScrollingStatus", (original) => function (enabled) {
      const tokens = conditions() ? this.target?.getActiveTokens?.(true) : null;
      if (!tokens) return original.call(this, enabled);
      if (this.isConcealed || !this.statuses?.size) return undefined;
      const tokenIds = tokens.filter(seen).map((t) => t.document?.id ?? t.id), level = numberOrNull(this.system?.level);
      if (!tokenIds.length) return undefined;
      // Read now: D&D 5e gives the effect the name of the level it leaves for just as long as this call takes.
      const slug = [...(this.statuses ?? [])][0] ?? null, name = level == null ? this.name : String(this.name).replace(new RegExp(`\\s*(?:\\(${level}\\)|${level})$`), "");
      hold("effect", { original: () => original.call(this, enabled), finish: (options) => {
        const before = numberOrNull(options.dnd5e?.originalLevel), changed = level != null && before != null && before !== level;
        return tokenIds.map((tokenId) => ({
          tokenId, kind: "condition", slug, name, damageType: null,
          event: changed ? (level > before ? "up" : "down") : enabled ? "gain" : "end", from: changed ? before : null, to: enabled || changed ? level : null,
        }));
      } });
      return undefined;
    })) return;
    listen(["effect"]);
  }

  function dnd5e() {
    if (wrap(CONFIG.Actor?.documentClass?.prototype, "_displayTokenEffect", (original) => function (changes) {
      if (!numbers()) return original.call(this, changes);
      const hp = Number(changes?.hp) || 0, temp = Number(changes?.temp) || 0;
      const ring = hp < 0 ? "damage" : hp > 0 ? "healing" : "temp", signed = hp ? Number(changes.total) || 0 : temp;
      const docs = this.isToken ? [this.token] : this.getActiveTokens(true, true), shown = docs.filter((d) => d?.object?.visible && !d.isSecret);
      if (!signed || !shown.length) return undefined;
      hold("hp", { actor: this, original: () => original.call(this, changes), finish: hpFacts(shown.map((d) => d.id), this, signed, !hp && temp > 0 ? { kind: "temp" } : {}),
        // The original flashes the token's ring along with its text.
        drew: ({ tokenId }) => { const d = shown.find((s) => s.id === tokenId); if (d?.hasDynamicRing) d.flashRing(ring); } });
      return undefined;
    })) listen(["hp"]);
    effects();
  }

  function daggerheart() {
    if (wrap(CONFIG.Actor?.documentClass?.prototype, "queueScrollText", (original) => function (entries) {
      if (!numbers() || !Array.isArray(entries)) return original.call(this, entries);
      const companion = this.type === "companion", track = this.system?.resources?.[companion ? "stress" : "hitPoints"];
      const label = localize(track?.label ?? (companion ? "DAGGERHEART.GENERAL.stress" : "DAGGERHEART.GENERAL.HitPoints.plural")), rest = [];
      for (const entry of entries) {
        const text = String(entry?.text ?? ""), m = text.startsWith(`${label} `) ? text.slice(label.length + 1).match(/^([+\-−])\s*(\d+)$/) : null;
        if (!m) { rest.push(entry); continue; }
        // Marked up is harm, cleared is healing.
        const signed = (m[1] === "+" ? -1 : 1) * Number(m[2]), tokenIds = (this.getActiveTokens() ?? []).filter(seen).map((t) => t.document?.id ?? t.id);
        if (signed && tokenIds.length) hold("hp", { actor: this, original: () => original.call(this, [entry]), finish: hpFacts(tokenIds, this, signed) });
      }
      return rest.length ? original.call(this, rest) : undefined;
    })) listen(["hp"]);
    effects();
  }

  function drawSteel() {
    const owners = new Set();
    for (const model of Object.values(CONFIG.Actor?.dataModels ?? {})) {
      let proto = model?.prototype;
      while (proto && !Object.hasOwn(proto, "displayStaminaChange")) proto = Object.getPrototypeOf(proto);
      if (proto) owners.add(proto);
    }
    for (const proto of owners) wrap(proto, "displayStaminaChange", (original) => function (diff, damageType = "") {
      if (!numbers()) return original.call(this, diff, damageType);
      const actor = this.parent, tokenIds = (actor?.getActiveTokens?.() ?? []).filter(seen).map((t) => t.document?.id ?? t.id);
      if (diff && tokenIds.length) hold("hp", { actor, original: () => original.call(this, diff, damageType), finish: hpFacts(tokenIds, actor, -diff, { type: diff > 0 ? damageType : null }) });
      return undefined;
    });
    if (owners.size) listen(["hp"]);
    effects();
  }

  ({ pf2e, sf2e: pf2e, dnd5e, daggerheart, "draw-steel": drawSteel })[systemId]?.();
  return () => { for (const step of undo.splice(0).reverse()) step(); };
}
