// The rolls a trap asks for, each made by the system being played with its own dialogs, dice and messages (engines/traps/trap-rolls.mjs
// says which). Nothing here applies damage or decides a result the system itself decides.
import { kindName, rollKey } from "../engines/traps/trap-rolls.mjs";

const DEGREES = { criticalSuccess: ["Critical success", true], success: ["Success", true], failure: ["Failure", false], criticalFailure: ["Critical failure", false] };
const told = (total, label, good) => (Number.isFinite(total) ? { total, label, good } : null);
const against = (total, dc) => told(total, total >= dc ? "Success" : "Failure", total >= dc);
const halfOf = (rolls) => rolls.asks === "both" && rolls.half;
// (For GMs only: the whisper, and the mode, which would otherwise be put back to the one chosen in chat.)
const modeOf = (rolls) => (rolls.show === "gm" ? { messageMode: "gm" } : {});
// (Draw Steel gives a roll's tier as "tier2", and as the number 2 under another name.)
const tierOf = (roll) => Number(String(roll?.tier ?? roll?.product ?? "").replace("tier", "")) || 0;
const title = (name) => `<strong>${name}</strong>`;

/** can(actor, rolls) whether it can make the save at all; save({ actor, token, rolls, name, fast, secret }) its result { total, label,
 *  good }, or null when it was called off (`fast`: without a dialog, `secret`: for GMs only); damage({ rolls, name }) the damage once, for
 *  everyone; hazard({ actors, rolls, name, secret }) true once it is rolled, where the hazard itself does. (`name` is safe in HTML.) */
export function trapRoller(systemId, { CONFIG = globalThis.CONFIG, Roll = globalThis.Roll, ChatMessage = globalThis.ChatMessage, ds = globalThis.ds, crucible = globalThis.crucible, Hooks = globalThis.Hooks, game = globalThis.game, gms = () => [] } = {}) {
  const secretly = (rolls) => (rolls.show === "gm" ? { whisper: gms() } : {});
  // Daggerheart's rolls are made from a plan of the system's own, which also says whether its dialog is wanted.
  const planned = async (data, fast) => { const api = game?.system?.api, Plan = (api?.models ?? api?.data)?.actions?.MoveContext, plan = Plan ? await Plan.build(data, { actor: data.actor ?? null }) : { dialog: {}, ...data }; if (fast) plan.dialog.configure = false; return plan; };
  // (For GMs only: its message, which `its` knows from others posted meanwhile, is whispered, also where the system takes no word of
  // it, and marked: a player's chat would else say that a roll was made, and in some systems whose. shell/trap-rolls.mjs hides it.)
  const inPrivate = async (secret, its, make) => {
    if (!secret) return make();
    const hook = Hooks.on("preCreateChatMessage", (message) => { if (message.rolls?.length && its(message)) message.updateSource({ whisper: gms(), flags: { animater: { trapSecret: true } } }); });
    try { return await make(); } finally { Hooks.off("preCreateChatMessage", hook); }
  };
  const ofActor = (actor) => ({ speaker }) => speaker?.actor === actor.id && (!actor.isToken || !speaker.token || speaker.token === actor.token?.id);
  const none = { can: () => false, save: async () => null, damage: ({ rolls, name }) => new Roll(rolls.dice).toMessage({ flavor: title(name), speaker: { alias: name }, ...secretly(rolls) }, modeOf(rolls)) };
  const made = { ...none, ...{
    pf2e: {
      can: (actor, { kind }) => typeof actor?.saves?.[kind]?.roll === "function",
      async save({ actor, token, rolls, name, fast, secret }) {
        let degree = null;
        const roll = await actor.saves[rolls.kind].roll({ dc: { value: rolls.dc }, token, extraRollOptions: rolls.asks === "both" ? ["damaging-effect"] : [], identifier: "animater-trap", callback: (_roll, outcome) => { degree = outcome; }, title: `${name}: ${kindName(rolls)} save`, ...(fast ? { skipDialog: true } : {}), ...(secret ? { messageMode: "gm" } : {}) });
        return roll ? told(roll.total, ...(DEGREES[degree] ?? [roll.total >= rolls.dc ? "Success" : "Failure", roll.total >= rolls.dc])) : null;
      },
      damage({ rolls, name }) { const DamageRoll = CONFIG.Dice.rolls.find((r) => r.name === "DamageRoll"); return new DamageRoll(`(${rolls.dice})[${rolls.type}]`).toMessage({ speaker: { alias: name }, flavor: `${title(name)}${halfOf(rolls) ? ` (basic ${kindName(rolls)} save)` : ""}`, ...secretly(rolls) }, modeOf(rolls)); },
    },
    dnd5e: {
      can: (actor, { kind }) => !!actor?.system?.abilities?.[kind] && typeof actor.rollSavingThrow === "function",
      async save({ actor, rolls, fast, secret }) { const made = await actor.rollSavingThrow({ ability: rolls.kind, target: rolls.dc }, fast ? { configure: false } : {}, secret ? { rollMode: "gm" } : {}), roll = made?.[0]; return roll ? against(roll.total, rolls.dc) : null; },
      damage: ({ rolls, name }) => CONFIG.Dice.DamageRoll.build({ hookNames: ["damage"], rolls: [{ parts: [rolls.dice], options: { type: rolls.type, types: [rolls.type] } }] }, { configure: false }, { create: true, ...(rolls.show === "gm" ? { rollMode: "gm" } : {}), data: { type: "damage", speaker: { alias: name }, flavor: `${title(name)}${halfOf(rolls) ? " · Half on a success" : ""}`, ...secretly(rolls) } }),
    },
    daggerheart: {
      can: (actor) => ["character", "companion", "adversary"].includes(actor?.type) && typeof actor.diceRoll === "function",
      async save({ actor, rolls, name, fast, secret }) {
        const made = await actor.diceRoll(await planned({ actor, title: actor.type === "adversary" ? `${name}: reaction` : `${name}: ${kindName(rolls)} reaction`, headerTitle: `${name}: reaction roll`, actionType: "reaction", hasRoll: true, roll: { type: "trait", trait: actor.type === "adversary" ? null : rolls.kind, difficulty: rolls.dc }, skips: { resources: true, triggers: true }, ...(secret ? { selectedMessageMode: "gm" } : {}) }, fast));
        const roll = made?.evaluated ?? made?.roll; return !roll ? null : roll.isCritical ? told(roll.total, "Critical success", true) : against(roll.total, rolls.dc);
      },
      async damage({ rolls, name }) { const config = await planned({ title: `${name}${halfOf(rolls) ? " (half on a success)" : ""}`, headerTitle: name, hasTarget: false, targets: [], damageFormula: { formula: rolls.dice, applyTo: CONFIG.DH?.GENERAL?.healingTypes?.hitPoints?.id ?? "hitPoints", damageTypes: [rolls.type] }, resourceFormulas: [], selectedMessageMode: rolls.show === "gm" ? "gm" : "public" }, true); return CONFIG.Dice.daggerheart.DamageRoll.build(config); },
    },
    "draw-steel": {
      can: (actor, { kind }) => !!actor?.system?.characteristics?.[kind] && typeof actor.rollCharacteristic === "function",
      async save({ actor, token, rolls, name }) { const made = await (actor.system.rollCharacteristic ? actor.system : actor).rollCharacteristic(rolls.kind, { difficulty: rolls.dc }, { window: { title: `${token?.name ?? actor.name}: ${name}, ${kindName(rolls)} test` } }), roll = made?.rolls?.find((r) => tierOf(r)) ?? made?.rolls?.[0]; if (!roll) return null; const tier = tierOf(roll) || 1; return told(roll.total, `Tier ${tier}`, tier >= { easy: 1, medium: 2, hard: 3 }[rolls.dc]); },
      async damage({ rolls, name }) { const word = rolls.type ? ds.CONFIG.damageTypes[rolls.type]?.label ?? rolls.type : "", roll = new ds.rolls.DamageRoll(rolls.dice, {}, { type: rolls.type, types: [rolls.type], isHeal: false, ignoredImmunities: [], flavor: word }); await roll.evaluate(); return ChatMessage.implementation.create({ title: name, speaker: { alias: name }, type: "standard", rolls: [roll], "system.parts": [{ type: "roll", flavor: name, rolls: [roll] }], ...secretly(rolls) }, modeOf(rolls)); },
    },
    crucible: {
      async hazard({ actors, rolls, name, secret }) { return !!(await inPrivate(secret, (message) => !!message.flags?.crucible, () => crucible.api.dice.HazardDialog.prompt({ danger: rolls.dc, defenseType: rolls.kind, damageType: rolls.type, tags: [], name, targets: actors }))); },
    },
  }[rollKey(systemId)] };
  return { ...made, save: (asked) => inPrivate(asked.secret, ofActor(asked.actor), () => made.save(asked)) };
}
