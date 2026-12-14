// What the wall shadows were last baked for: the sun or moon where it stands and the scene's darkness. The clock and the
// calendars move the sun a little at a time; half a degree of it, or a hundredth of its strength, is too little to see,
// so a tick that moves it less than that keeps the bake it has. Pure.
const step = (value) => (Math.abs(value) >= 10 ? Math.round(value * 2) / 2 : Math.round(value * 100) / 100);

export function shadowSunKey(sun, darkness) {
  return JSON.stringify([sun ?? null, Number(darkness) || 0], (_key, value) => (typeof value === "number" ? step(value) : value));
}
