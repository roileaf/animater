// The time of day, season and weather a tour shows on this screen: kept here, read by the sun, the season and the
// weather mix-in in main.mjs, and dropped when the tour ends. Nothing is written to the world calendar.
import { isTouring, onTourChange } from "./tour-session.mjs";

let held = {};

export function setTourClock(values = {}) {
  for (const key of ["hour", "season", "weather"]) {
    if (!(key in values)) continue;
    if (values[key] === null || values[key] === undefined) delete held[key];
    else held[key] = values[key];
  }
}
export function clearTourClock() { held = {}; }
// What the tour has set ({ hour?, season?, weather? }), or null outside a tour or when nothing is set.
export function tourClock() {
  if (!isTouring() || !Object.keys(held).length) return null;
  return { ...held };
}

// The calendar weather mix-in (pure): a tour clock replaces the calendar's weather with its own, or with none, so
// the scene's own weather stands alone; `fromCalendar` is only asked when no tour clock is set.
export const mixCalendarWeather = (tour, fromCalendar) => (tour ? tour.weather ?? null : fromCalendar());

onTourChange((touring) => { if (!touring) clearTourClock(); });
