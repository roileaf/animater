// The time of day, season and weather a tour shows on this screen: kept here, read by the sun, the season and the
// weather mix-in in main.mjs, and dropped when the tour ends. Nothing is written to the world calendar.
import { isTouring, onTourChange } from "./tour-session.mjs";

let held = {};
const listeners = new Set();
// Nothing else redraws the sun, sky and weather when the tour clock moves: main.mjs listens here and redraws them.
const changed = () => {
  for (const fn of [...listeners]) {
    try { fn(); } catch (err) { console.warn("Animater | tour clock: a redraw failed", err); }
  }
};
export function onTourClockChange(fn) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function setTourClock(values = {}) {
  for (const key of ["hour", "season", "weather"]) {
    if (!(key in values)) continue;
    if (values[key] === null || values[key] === undefined) delete held[key];
    else held[key] = values[key];
  }
  changed();
}
export function clearTourClock() { held = {}; changed(); }
// Replace everything the tour has set with `values` (a tourClock() snapshot, or null for nothing), redrawing once.
export function replaceTourClock(values) {
  held = {};
  for (const key of ["hour", "season", "weather"]) if (values?.[key] !== null && values?.[key] !== undefined) held[key] = values[key];
  changed();
}
// What the tour has set ({ hour?, season?, weather? }), or null outside a tour or when nothing is set.
export function tourClock() {
  if (!isTouring() || !Object.keys(held).length) return null;
  return { ...held };
}

// The calendar weather mix-in (pure): a tour clock replaces the calendar's weather with its own, or with none, so
// the scene's own weather stands alone; `fromCalendar` is only asked when no tour clock is set.
export const mixCalendarWeather = (tour, fromCalendar) => (tour ? tour.weather ?? null : fromCalendar());

onTourChange((touring) => { if (!touring) clearTourClock(); });
