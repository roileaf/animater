// What a D&D 5e chat message says of its roll: { roll: { type, ability }, item: { uuid, name, type }, targets: [{ uuid }] }.
// dnd5e 6 keeps these on the message itself (its type and system data); before that they were in flags.dnd5e.
const ROLLS = new Set(["attack", "damage", "save"]);
export function dndMessage(message) {
  const flags = message?.flags?.dnd5e ?? {}, system = message?.system ?? {};
  if (!ROLLS.has(message?.type)) return flags;
  return {
    ...flags, roll: flags.roll ?? { type: message.type, ability: system.ability },
    item: flags.item ?? system.item ?? null,
    // A target names its token and its actor (an unlinked token's actor uuid holds both).
    targets: flags.targets ?? Array.from(system.targets ?? []).flatMap((t) => [t?.token, t?.actor].filter(Boolean).map((uuid) => ({ uuid }))),
  };
}
