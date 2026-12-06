// While a tour runs, no setting is saved (Animater's or any other module's) except Foundry's own core.* ones, which pass
// straight through so the world keeps going (its clock above all). game.settings.set writes into a layer that
// lives on this screen only, and game.settings.get reads the layer first. When the tour ends the layer is dropped and
// every layered key is replayed with its real value, read at that moment, so a real change made meanwhile shows.
import { isTouring, onTourChange } from "./tour-session.mjs";

const WRAPPED = Symbol.for("animater.tourSettings");
const layer = new Map(); // "ns.key" -> { namespace, key, value }
let active = null; // { settings, read, invalidate, userId }
let subscribed = false;

export function tourValue(namespace, key) {
  const hit = layer.get(`${namespace}.${key}`);
  return hit ? { has: true, value: hit.value } : { has: false };
}

// The saved value of ns.key, past the layer: what the world really holds. Work on the GM's real documents while a tour
// runs (a real combat's flash screens) reads its settings here, never the tour's.
export function realSetting(namespace, key) {
  if (active) return active.read(namespace, key);
  return globalThis.game?.settings?.get?.(namespace, key);
}

export const tourWrites = () => [...layer.values()].map(({ namespace, key, value }) => ({ namespace, key, value }));

// Tell everyone listening that ns.key now reads `value`: its own onChange, then the updateSetting hook.
function announce(namespace, key, value) {
  const full = `${namespace}.${key}`;
  const onChange = active?.settings?.settings?.get?.(full)?.onChange;
  if (typeof onChange === "function") {
    try { onChange(value); } catch (err) { console.warn(`Animater | tour: onChange for ${full} failed`, err); }
  }
  try { globalThis.Hooks?.callAll?.("updateSetting", { key: full, value, tour: true }, { value }, {}, active?.userId?.()); }
  catch (err) { console.warn(`Animater | tour: updateSetting for ${full} failed`, err); }
}

// Announce the real (saved) value of each key, read through the original get.
function announceReal(entries) {
  for (const { namespace, key } of entries) {
    let real;
    try { real = active.read(namespace, key); }
    catch (err) { console.warn(`Animater | tour: reading ${namespace}.${key} failed`, err); continue; }
    announce(namespace, key, real);
  }
}

function replay() {
  const keys = [...layer.values()];
  layer.clear();
  if (!active) return;
  announceReal(keys);
  active.invalidate?.();
}

// Put the layer back to exactly `writes` (a tourWrites() snapshot): a key the snapshot does not hold goes back to its
// real value (announced like the end of a tour), and each given write is layered and announced again.
export function resetTourWrites(writes = []) {
  if (!isTouring()) return;
  const keep = new Map(writes.map((w) => [`${w.namespace}.${w.key}`, w]));
  const dropped = [...layer.entries()].filter(([full]) => !keep.has(full)).map(([, entry]) => entry);
  for (const { namespace, key } of dropped) layer.delete(`${namespace}.${key}`);
  if (active) announceReal(dropped);
  for (const [full, { namespace, key, value }] of keep) {
    layer.set(full, { namespace, key, value });
    if (active) announce(namespace, key, value);
  }
  active?.invalidate?.();
}

export function installTourSettings(game, { invalidate } = {}) {
  const settings = game?.settings;
  if (!settings || settings[WRAPPED]) return;
  // The methods underneath, looked up at each call, not captured now: a module that wraps ClientSettings.prototype.get or
  // set after Animater's init (libWrapper) is still called. Only a method the instance itself held before this (an own
  // property) is kept as it was.
  const underneath = (name) => {
    const own = Object.prototype.hasOwnProperty.call(settings, name) ? settings[name] : null;
    return () => own ?? Object.getPrototypeOf(settings)?.[name];
  };
  const realGet = underneath("get"), realSet = underneath("set");
  active = { settings, read: (namespace, key) => realGet().call(settings, namespace, key), invalidate, userId: () => game.user?.id };
  settings.get = function (namespace, key, ...rest) {
    if (isTouring()) {
      const hit = layer.get(`${namespace}.${key}`);
      if (hit) return hit.value;
    }
    return realGet().call(this, namespace, key, ...rest);
  };
  settings.set = async function (namespace, key, value, ...rest) {
    if (!isTouring() || namespace === "core") return realSet().call(this, namespace, key, value, ...rest);
    layer.set(`${namespace}.${key}`, { namespace, key, value });
    announce(namespace, key, value);
    active.invalidate?.();
    return value;
  };
  Object.defineProperty(settings, WRAPPED, { value: true });
  if (!subscribed) {
    subscribed = true;
    onTourChange((touring) => { if (touring) layer.clear(); else replay(); });
  }
}
