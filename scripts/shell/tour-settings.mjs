// While a tour runs, no setting is saved (Animater's or any other module's). game.settings.set writes into a layer that
// lives on this screen only, and game.settings.get reads the layer first. When the tour ends the layer is dropped and
// every layered key is replayed with its real value, read at that moment, so a real change made meanwhile shows.
import { isTouring, onTourChange } from "./tour-session.mjs";

const WRAPPED = Symbol.for("animater.tourSettings");
const layer = new Map(); // "ns.key" -> { namespace, key, value }
let active = null; // { settings, get, set, invalidate, userId }
let subscribed = false;

export function tourValue(namespace, key) {
  const hit = layer.get(`${namespace}.${key}`);
  return hit ? { has: true, value: hit.value } : { has: false };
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

function replay() {
  const keys = [...layer.values()];
  layer.clear();
  if (!active) return;
  for (const { namespace, key } of keys) {
    let real;
    try { real = active.get.call(active.settings, namespace, key); }
    catch (err) { console.warn(`Animater | tour: reading ${namespace}.${key} failed`, err); continue; }
    announce(namespace, key, real);
  }
  active.invalidate?.();
}

export function installTourSettings(game, { invalidate } = {}) {
  const settings = game?.settings;
  if (!settings || settings[WRAPPED]) return;
  const get = settings.get;
  const set = settings.set;
  active = { settings, get, set, invalidate, userId: () => game.user?.id };
  settings.get = function (namespace, key, ...rest) {
    if (isTouring()) {
      const hit = layer.get(`${namespace}.${key}`);
      if (hit) return hit.value;
    }
    return get.call(this, namespace, key, ...rest);
  };
  settings.set = async function (namespace, key, value, ...rest) {
    if (!isTouring()) return set.call(this, namespace, key, value, ...rest);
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
