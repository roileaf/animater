import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WINDOW_SETTING_KEYS } from '../../scripts/ui/settings-window.mjs';

// Boss arrivals and defeats in the shell: the canvas kit, the socket, the kill path, the setting and the API.
// (The kill path's behaviour is tested in integration.test.mjs beside its killTarget harness.)
const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
const slice = (from, to) => {
  const at = main.indexOf(from);
  assert.ok(at > 0, from);
  const end = main.indexOf(to, at);
  assert.ok(end > at, to);
  return main.slice(at, end);
};

test('the socket hands a boss packet to receiveBoss, which gates it, and plays it here', () => {
  assert.ok(main.includes('if (data?.type === BOSS_MESSAGE)'));
  assert.match(main, /if \(data\?\.type === BOSS_MESSAGE\) \{ receiveBoss\(data, senderId, \{ isGM: \(id\) => game\.users\.get\(id\)\?\.isGM, play: /);
});

// "Stop entrance" stops the arrival on every screen: a GM-only stop packet, gated by receiveBoss, ending the moment here.
test('a boss stop packet ends the arrival on every screen, its reveal cancelled', () => {
  assert.ok(main.includes('if (data?.type === BOSS_MESSAGE && data.kind === "stop") { receiveBoss(data, senderId, { isGM: (id) => game.users.get(id)?.isGM, play: () => false, stop: (c) => bossStopHere(c) }); return; }'));
  assert.ok(main.indexOf('data.kind === "stop") { receiveBoss(') < main.indexOf('if (data?.type === BOSS_MESSAGE) { receiveBoss('), 'before the play line');
  const here = slice('const bossStopHere = (call) => {', '\r\n};\r\n');
  assert.ok(here.includes('bossRevealCancel(call.tokenId)'), 'a hidden boss stays hidden');
  assert.ok(here.includes('bossRun?.kind === "arrival" && bossRun.tokenId === call.tokenId) bossPresence.stop()'), 'only that arrival');
  const stop = slice('const bossStopArrival = (tokenId) => {', '\r\n};\r\n');
  assert.ok(stop.includes('if (!game.user?.isGM'), 'GM only');
  assert.ok(stop.includes('kind: "stop"') && stop.includes('game.socket?.emit(') && stop.includes('bossStopHere(call)'));
  assert.ok(main.includes('    stopArrival:(tokenId)=>bossStopArrival(tokenId),\r\n'), 'the showcase\'s Stop reaches it');
});

test('a world setting, on by default, with its row in the settings window', () => {
  const block = slice('registerSetting("bossPresence"', '});');
  assert.ok(block.includes('name: "Boss arrivals and defeats"'));
  assert.ok(block.includes('scope: "world", config: true, type: Boolean, default: true'));
  assert.ok(WINDOW_SETTING_KEYS.includes('bossPresence'));
});

test('the moment ticks on the frame after Foundry refreshes the tokens, and follows their refreshes', () => {
  assert.ok(main.includes('bossPresence.tick('));
  const sky = slice('function skyTick() {', '\r\n}\r\n');
  assert.ok(sky.includes('bossPresence.tick(seconds)'), 'on the same ticker as the energy blasts');
  assert.match(main, /Hooks\.on\("refreshToken", \(token\) => \{ bossPresence\.refreshed\(token\.id\); \}\);/);
});

test('the kit, the lights and the moment are built on the canvas and cleared on its tear-down', () => {
  assert.ok(main.includes('floorLayer("bossGround", 480)'));
  assert.ok(main.includes('floorLayer("bossSmoke", 775)'));
  assert.ok(main.includes('createLightOverride({ sources: () => canvas.effects?.lightSources ?? []'));
  assert.ok(main.includes('refresh: () => canvas.perception?.update({ refreshLighting: true })'));
  assert.ok(main.includes('Hooks.on("canvasTearDown", () => { bossPresence.clear(); bossFx.clear(); bossLights.restore(); });'));
});

test('a light the GM edits mid-moment is forgotten, never put back', () => {
  assert.match(main, /for \(const hook of \["createAmbientLight", "updateAmbientLight", "deleteAmbientLight"\]\) Hooks\.on\(hook, \(doc\) => \{[^\n]*bossLights\.forget\(/);
});

test('a held defeat is let go when the boss is healed or its token deleted, on every screen', () => {
  const heal = slice('// A held boss defeat', 'Hooks.on("deleteToken"');
  assert.ok(heal.includes('bossDowned'));
  assert.ok(main.includes('Hooks.on("deleteToken", (doc) => { bossDowned.delete(doc.id); bossPresence.release(doc.id); });'));
});

test('the kill path plays a boss defeat in place of the finisher, only where it may', () => {
  const kill = slice('Hooks.on("updateActor", (actor, changes, options, userId) => {', 'else playDamageMoment(actor, token, dropped);');
  // No quality gate: each receiving screen's play() applies its own, so the killing client's Off never strands the others.
  assert.match(kill, /if \(dropped && hotSetting\("bossPresence"\) && token\.document\?\.flags\?\.animater\?\.boss === true && !token\.document\?\.hidden\) \{/);
  assert.match(kill, /const start = \(\) => \{ if \(hpState\(actor, game\.system\.id\)\?\.down !== true\) return;/, 'still down after the kill-cam');
  assert.ok(kill.includes('killKind(recallDamage(damageLog, { actorId: actor.id, tokenId: token.id })?.type)'));
  assert.ok(kill.indexOf('bossPresence') < kill.indexOf('const kill = dropped ? killFinisherFor('), 'before the finisher is looked for');
});

test('the GM arrival: one entry point, the API calls it, and only the GM who started it unhides the boss', () => {
  const arrive = slice('const bossArrive = (tokenId', '\r\n};\r\n');
  assert.ok(arrive.includes('if (!game.user?.isGM'), 'GM only');
  // One map-facts reader for the real pick and the showcase's Auto label, so they never disagree.
  assert.ok(arrive.includes('mode = bossModeHere(mode, actor);'));
  // A surface with no water or a drop with no ceiling goes to Auto's pick instead.
  const here = slice('const bossModeHere', '\n};');
  assert.match(here, /mode === "swim" && !facts\.water/);
  assert.match(here, /mode === "climb" && !facts\.ceiling/);
  assert.match(here, /mode === "fly" && !facts\.sky/, 'a flight with no open sky too');
  assert.match(here, /arrivalMode\(\{ modes: creatureModes\(actor, game\.system\.id\), \.\.\.facts \}\)/);
  assert.ok(main.includes('const bossMapFacts = () => ({ water: waterBodies().length > 0, ceiling: undergroundScene() || indoorPolygons().length > 0, sky: !undergroundScene() });'));
  assert.ok(main.includes('      bossMapFacts,\r\n'), 'the showcase host hands out the same reader');
  assert.ok(arrive.includes('creatureEnergy(actor, game.system.id)'));
  assert.ok(arrive.includes('userId: game.user.id'));
  assert.ok(main.includes('bossArrival: (tokenId, options) => bossArrive(tokenId, options),'));
  // The reveal is the GM's own timer, set as the arrival starts for a hidden token, so it comes whether or not this screen
  // draws; the drawn timeline's unhide only brings that pending reveal to its frame.
  assert.ok(slice('unhide: (tokenId) =>', '\r\n').includes('bossReveal(tokenId)'));
  assert.ok(arrive.indexOf('if (doc.hidden) bossRevealLater(call);') > 0 && arrive.indexOf('if (doc.hidden) bossRevealLater(call);') < arrive.indexOf('bossPlay(call);'), 'scheduled before it plays');
  const reveal = slice('const bossReveal = (tokenId) => {', '\r\n};\r\n');
  assert.ok(reveal.includes('game.user.isGM && doc?.hidden'));
  assert.ok(reveal.includes('update({ hidden: false })'));
  assert.ok(slice('const bossRevealLater = (call) => {', '\r\n};\r\n').includes('bossPresence.revealAt(call)'));
  assert.ok(main.includes('Hooks.on("deleteToken", (doc) => { bossRevealCancel(doc.id); });'), 'a deleted token is never unhidden');
});

// A fallen boss stays down across a redraw or reload: the active GM keeps flags.animater.bossFallen = its killKind on the
// token while it is down, and every screen puts the death pose back on the freshly drawn token.
test('a defeat marks the boss fallen, written by the active GM only', () => {
  const play = slice('const bossPlay = (call) => {', '\r\n};\r\n');
  assert.ok(play.includes('game.users.activeGM?.isSelf'), 'the active GM writes it');
  assert.match(play, /if \(call\.kind === "defeat" && game\.users\.activeGM\?\.isSelf\) \{[^\n]*setFlag\(ID, "bossFallen", call\.killKind\)/);
  assert.ok(play.indexOf('setFlag(') < play.indexOf('if (!played) return false;'), 'whether or not this screen could play it');
  // Anyone may send a defeat: the mark goes only on a boss token, shown, whose creature is down.
  assert.ok(play.includes('if (doc && bossTrulyFallen(doc)) void Promise.resolve(doc.setFlag('));
  const truly = slice('const bossTrulyFallen = (doc) =>', '\r\n');
  for (const s of ['doc.flags?.[ID]?.boss === true', '!doc.hidden', 'hpState(doc.actor, game.system.id)?.down === true']) assert.ok(truly.includes(s), s);
});
test('healing a fallen boss clears the mark (active GM), where its hold is let go', () => {
  const heal = slice('// A held boss defeat', 'Hooks.on("deleteToken"');
  assert.ok(heal.includes('bossPresence.release(t.id)'));
  assert.match(heal, /flags\?\.\[ID\]\?\.bossFallen[^\n]*game\.users\.activeGM\?\.isSelf[^\n]*unsetFlag\(ID, "bossFallen"\)/);
});
test('a token drawn again still flagged fallen and still down is held at once, nothing replayed', () => {
  const hold = slice('// A fallen boss drawn again', '\r\nHooks.on("deleteToken"');
  assert.ok(hold.includes('Hooks.on("refreshToken"'));
  assert.ok(hold.includes('flags?.[ID]?.bossFallen'));
  assert.ok(hold.includes('hpState(token.actor, game.system.id)?.down === true'), 'only while still down');
  assert.ok(hold.includes('bossPresence.holdNow(token.id, fallen)'));
  assert.ok(hold.includes('bossDowned.add(token.id)'), 'so a heal lets it go');
  // The same gates as a played moment: the world setting here, the screen's quality in holdNow.
  assert.ok(hold.includes('!hotSetting("bossPresence")'), 'boss moments turned off: no re-hold');
});

// The live test's white cloud: underground scenes count as cold, so the room's breath vapor puffed from the boss's token
// spot while the arrival kept it unseen (or still in the pond). A token a boss moment owns breathes no vapor.
test('breath vapor skips a token a boss moment plays on or holds', () => {
  const vapor = slice('const breathVapor = createBreathVapor({', '\r\n});\r\n');
  assert.ok(vapor.includes('if (bossPresence.owns(d.id)) continue;'));
  // A breath let out just before the moment took the token would hang where the unseen boss appears: it goes at once.
  const play = slice('const bossPlay = (call) => {', '\r\n};\r\n');
  assert.ok(play.indexOf('breathVapor.clearFrom(call.tokenId)') > play.indexOf('if (!played) return false;'), 'when a moment starts on it');
  const hold = slice('// A fallen boss drawn again', '\r\nHooks.on("deleteToken"');
  assert.ok(hold.includes('breathVapor.clearFrom(token.id)'), 'and when its death pose is put back');
  // Live run 3: the breath drew over the title card. The card holds the boss owned until it ends.
  assert.ok(main.includes('    ownToken:(tokenId)=>{ try { breathVapor.clearFrom(tokenId); } catch { /* no vapor here */ } return bossPresence.hold(tokenId); },\r\n'));
});

// On dnd5e, Draw Steel and Daggerheart emitsSound is undefined, so the generic death cry on the HP drop played and then
// the boss defeat's own 'death' cue: two death cries. A token that gets a boss defeat cries once, from the defeat.
test('a boss kill plays one death cry: the generic one skips a token that gets a boss defeat', () => {
  const from = slice('const voiceFrom = (actor, tokens, event, seed) => {', '\r\n  };\r\n');
  const skip = 'if (event === "death" && hotSetting("bossPresence") && d?.flags?.[ID]?.boss === true && !d.hidden) continue;';
  assert.ok(from.includes(skip), 'the same gates as the kill path\'s boss defeat');
  assert.ok(from.indexOf(skip) < from.indexOf('voiceFile('), 'before a take is picked');
  // The kill path's gates, so the two agree on which tokens get a boss defeat.
  const kill = slice('Hooks.on("updateActor", (actor, changes, options, userId) => {', 'else playDamageMoment(actor, token, dropped);');
  assert.ok(kill.includes('hotSetting("bossPresence") && token.document?.flags?.animater?.boss === true && !token.document?.hidden'));
});

// Live run 3: a Huge walker started off the map and walked through a walled room. main picks its start on the scene
// rectangle with a clear move to its square (walkFrom), and hands it out with the other map points.
test('a walker\'s start is a map point: on the scene, its walk clear of movement walls', () => {
  const points = slice('const bossMapPoints = () => {', '\r\n};\r\n');
  assert.ok(points.includes('walkFrom({ at, R: (token.w || grid) / 2, grid, rect: canvas.dimensions?.sceneRect ?? null, blocked: bossWalkBlocked })'));
  assert.ok(points.includes('walkFrom: walk'));
  // Live run 3: the ghost came out of the scene's edge. Its wall is a real one within 12 squares, else none.
  assert.ok(points.includes('const wall = ghostWall({ at, walls: (canvas.walls?.placeables ?? []).map((w) => w.document?.c).filter(Boolean), rect, grid, within: 12 });'));
  assert.ok(!points.includes('if (!wall) wall ='), 'no scene-edge stand-in');
  const blocked = slice('const bossWalkBlocked = (from, to) =>', '\r\n');
  assert.ok(blocked.includes('CONFIG.Canvas.polygonBackends?.move?.testCollision?.(from, to, { type: "move", mode: "any" })'));
  assert.ok(blocked.includes('try {') && blocked.includes('catch { return false; }'), 'guarded');
});

test('the boss host plays its sounds from Animater\'s own library, only while sounds are on', () => {
  const host = slice('const bossPresence = createBossPresence({', '\r\n});\r\n');
  assert.ok(host.includes('sound: (cue, at,'), 'a sound member');
  const sound = host.slice(host.indexOf('sound: (cue, at,'));
  assert.ok(sound.includes('soundsOn()'));
  assert.ok(sound.includes('playUnder(cue, at, { file: BOSS_SOUND_FILES[cue]'));
  assert.ok(sound.includes('reach: 20, gmAlways: true'));
  // The cries are the boss's own voice, gated as every creature voice is.
  const cry = slice('const bossCry = (', '\r\n};\r\n');
  for (const s of ['voiceDeferred(', 'tokenVoice(', 'voiceFile(', 'voiceShape(', 'voiceGain(', 'creatureVoicesLocal', 'soundsOn()']) assert.ok(cry.includes(s), s);
  // PF2e sets emitsSound = !isDead, so a boss at 0 HP is never "emitting": the death cry skips that gate, the roar keeps it.
  assert.ok(cry.includes('if (cue !== "death" && actor.system?.attributes?.emitsSound === false) return false;'), 'emitsSound gates the roar only');
  // Never a comic take for a boss (live run 3: a goofy bat's roar): its cries pick from the serious bank, take and borrow alike.
  assert.ok(cry.includes('const bank = seriousVoices(voiceBank())'));
  assert.equal((cry.match(/bank: voiceBank\(\)/g) ?? []).length, 0, 'never the full bank');
  assert.equal((cry.match(/voiceId: own\.voiceId, bank \}/g) ?? []).length, 2);
  assert.match(main, /import \{ BOSS_SOUND_FILES \} from "\.\/engines\/showcase\/boss-sounds\.mjs";/);
});

// Live run 3: a mindless construct (the Animated Statue) arrived with no roar at all. bossCry answers false when the boss
// has no cry of its own (no creature voice, or not emitting sound while alive); then a construct grinds instead, and any
// other creature stays silent.
test('a boss with no cry: a construct grinds stone at the roar, nothing for the rest', () => {
  const cry = slice('const bossCry = (', '\r\n};\r\n');
  assert.ok(cry.includes('if (cue !== "death" && actor.system?.attributes?.emitsSound === false) return false;'));
  assert.ok(cry.includes('if (!own.creature) return false;'));
  assert.ok(cry.includes('if (!file) return false;'));
  const host = slice('sound: (cue, at, { volume = 1, rate = 1, len } = {}, tokenId) => {', '\n  },');
  assert.ok(host.includes('if (bossCry(cue, at, { volume, rate }, tokenId) === false && cue === "roar" && bossConstruct(tokenId)) playUnder("stoneCrumble", at, { file: BOSS_SOUND_FILES.stoneCrumble, volume: Math.min(1, volume * 0.85), rate: 0.6, reach: 20, gmAlways: true });'));
  const construct = slice('const bossConstruct = (tokenId) =>', '\r\n');
  assert.ok(construct.includes('traits?.value') && construct.includes('"construct"'));
});

// Roi: with PF2e Creature Sounds on, a boss had no roar and no death cry (bossCry stepped aside and nothing took its
// place). Now that module's own set for the actor plays: its attack take for the roar, its death take for the death.
test('a boss left to PF2e Creature Sounds roars and dies in that module\'s own voice', () => {
  const cry = slice('const bossCry = (', '\r\n};\r\n');
  // The roar is the module's attack cry; its death cry is left to the module, which cries itself at 0 HP (no second one).
  assert.ok(cry.includes('if (voiceDeferred({ ...pf2eSoundsState(), ...flags })) { if (cue !== "death") void bossModuleCry(cue, at, { volume, rate }, token); return; }'));
  // A token's own Animater voice still wins: voiceDeferred is false for it, as before.
  const mod = slice('const bossModuleCry = async (', '\r\n};\r\n');
  for (const s of ['await creatureSoundSets()', 'custom_sound_sets', 'actor.flags?.babele?.originalName ?? actor.name', 'actor.flags?.["pf2e-creature-sounds"]?.soundset ?? null',
    'setCryFile(set, cue === "death" ? "death" : "attack"', '"creatureSounds_volume"', 'soundsOn()', 'movementFeelSettingOn("creatureVoicesLocal")', 'playAtPosition', 'gmAlways: true'])
    assert.ok(mod.includes(s), s);
  assert.match(mod, /Math\.min\(1, level \* volume\)/, 'the module\'s volume times the cue\'s');
});

// The panel says Playing for the real length: its host answers with what the showcase played (arrival, then card).
test('the boss panel host answers Play with how long it plays', () => {
  assert.ok(main.includes('    play:(tokenId,options)=>showcaseTools.playBoss(tokenId,options)?(showcaseTools.length||true):false,\r\n'));
});

// The showcase's title card waits for the arrival (its length asked of the runtime), and a long sound file stops after its beat.
test('the showcase learns the arrival length; capped boss sounds fade and stop', () => {
  assert.match(main, /arrivalLength:\(call\)=>bossArrivalLength\(call\)/);
  assert.match(slice('const bossArrivalLength', 'Hooks.on'), /bossPresence\.doneAt\(call\)/);
  const host = slice('sound: (cue, at, { volume = 1, rate = 1, len }', '\n  },');
  assert.match(host, /Number\(len\) > 0/);
  assert.match(host, /sound\.fade\?\.\(0/);
  assert.match(host, /sound\.stop\?\.\(\)/);
});
