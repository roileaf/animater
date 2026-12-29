[![Latest Version](https://img.shields.io/github/v/release/roi007leaf/animater?display_name=tag&sort=semver&label=Latest%20Version)](https://github.com/roi007leaf/animater/releases/latest)

[![GitHub all releases](https://img.shields.io/github/downloads/roi007leaf/animater/total)](https://github.com/roi007leaf/animater/releases)

[![Forge Installs](https://img.shields.io/badge/dynamic/json?label=Forge%20Installs&query=package.installs&suffix=%25&url=https%3A%2F%2Fforge-vtt.com%2Fapi%2Fbazaar%2Fpackage%2Fanimater)](https://forge-vtt.com/bazaar)

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/roileaf)
[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/roileaf)

# Animater

Automatic animations for **Pathfinder 2e**, **Starfinder 2e**, **D&D 5e**, **Daggerheart** and **Draw Steel** in **Foundry VTT 14**, powered by **Sequencer and JB2A**. Enable ready-made catalogs or choose individual animations, then cast spells, make attacks and use abilities through your system's normal workflow.

Animater combines visual effects, cosmetic token movement, optional sound and **Tokenshade**, its own shader effects on the token's artwork (flames off the outline, frost creeping in, auras, force fields, material changes, bindings and more). Browse and preview catalog entries, or customize them in **Recipe Studio**, a timeline editor with separate tracks for visuals, motion, sound and filters.

> PF2e has received the most live table testing. SF2e, D&D 5e and multiplayer playback have had less testing. Report bugs and requests on the [issue tracker](https://github.com/roileaf/animater/issues).

## Requirements

| | Module | Notes |
|---|---|---|
| Required | [Sequencer](https://github.com/fantasycalendar/FoundryVTT-Sequencer) 4.2+ | Plays every effect |
| Required (one) | JB2A Free (`JB2A_DnD5e`) or JB2A Patreon (`jb2a_patreon`) | Patreon unlocks the full art set; every animation has a Free fallback |
| Optional | GGG, PSFX, SoundFx Library, PF2e Creature Sounds | Sound cues; uses whichever packs are active |
| Optional | FXMaster | Brief scene weather for storm and weather spells |
| Optional | Calendaria | Weather works without it, from the scene's weather and the Weather panel; with it, Animater also follows the calendar's weather and temperature |

## Install

1. In Foundry's **Add-on Modules → Install Module**, paste the manifest URL:
   `https://github.com/roileaf/animater/releases/latest/download/module.json`
   For a specific version, use the manifest attached to that version on the [releases page](https://github.com/roileaf/animater/releases).
2. Activate Sequencer, a JB2A pack and Animater in your world.
3. Open **Game Settings → Animater → Open Animater** (or the wand in the Animater controls, or **Alt+Shift+A**).
4. Open a catalog and enable it with **Use entire catalog** or the corresponding **Use … catalog** button. To enable one entry, select it and choose **Use animation**. Automatic playback is off until you enable it.
5. Cast, attack or use the enabled ability normally. For a canvas preview, select a caster token first and target any affected creatures.

Install and activate **either** JB2A edition; Patreon users do not need JB2A Free as well. Animation, sound and icon media comes from your installed asset packs, rather than being bundled with Animater.

## Documentation

Everything is explained in the **[wiki](https://github.com/roileaf/animater/wiki)**: every feature, every setting, with pictures.

| I want to… | Go to |
|---|---|
| Get my first animation playing | [Getting Started](https://github.com/roileaf/animater/wiki/Getting-Started) |
| Understand "Everyone" and "My screen" | [How Settings Work](https://github.com/roileaf/animater/wiki/How-Settings-Work) |
| Know what's on my screen as a player | [For Players](https://github.com/roileaf/animater/wiki/For-Players) |
| Fix something that isn't working | [Troubleshooting and FAQ](https://github.com/roileaf/animater/wiki/Troubleshooting-and-FAQ) |
| Look up any setting | [Settings Reference](https://github.com/roileaf/animater/wiki/Settings-Reference) |
| Keep it smooth on a slower computer | [Performance and Quality](https://github.com/roileaf/animater/wiki/Performance-and-Quality) |

## What it does

- **Animations.** Catalogs for spells, feats, actions, weapons, conditions and NPCs, played from your system's normal workflow. Build your own in Recipe Studio, with finishers and Tokenshade looks on the token's artwork. Damage, healing, misses and conditions float over creatures in styled lettering. See [Spell and Action Animations](https://github.com/roileaf/animater/wiki/Spell-and-Action-Animations), [Recipe Studio and Finishers](https://github.com/roileaf/animater/wiki/Recipe-Studio-and-Finishers), [Looks and Tokenshade](https://github.com/roileaf/animater/wiki/Looks-and-Tokenshade), [Combat Drama](https://github.com/roileaf/animater/wiki/Combat-Drama) and [Floating Text](https://github.com/roileaf/animater/wiki/Floating-Text).
- **The world.** Weather, snow and wet ground, sun, moon and shadows, moving water, fire and smoke, wildlife and town life, caves. See the [Weather Panel](https://github.com/roileaf/animater/wiki/Weather-Panel), [Sun Moon and Shadows](https://github.com/roileaf/animater/wiki/Sun-Moon-and-Shadows), [Water](https://github.com/roileaf/animater/wiki/Water), [Fire and Lights](https://github.com/roileaf/animater/wiki/Fire-and-Lights) and [Wildlife and Town Life](https://github.com/roileaf/animater/wiki/Wildlife-and-Town-Life).
- **Maps.** Painted floors, floor cover (grass, flowers, leaves and pebbles that part as tokens walk through), decorations, buildings with real walls, windows and doors, and props that break. See [Map Painting](https://github.com/roileaf/animater/wiki/Map-Painting), [Buildings](https://github.com/roileaf/animater/wiki/Buildings), [Decorations](https://github.com/roileaf/animater/wiki/Decorations) and [Breakable Props](https://github.com/roileaf/animater/wiki/Breakable-Props).
- **Traps and hazards.** Make any region a trap in its panel: spikes, darts, swinging blades, falling rocks or one huge boulder, a pit (bare, spiked, flooded, or full of snakes or rats), falling things (spiders, snakes, rats, a log, a lit chandelier, icicles, sand or bones), a cage, a dividing wall, a boulder that rolls along a path you draw, walls that crush, a floor that collapses, saw blades, a whirling pillar, a breathing statue, a giant web, tar and a spark, a floor that is a mimic, grasping hands, a mirror trap, a freezing floor, a splash of any liquid, a pressure plate, a net, a slamming hammer or fist, snapping jaws, a flame jet, a rune, gas, a live floor, a haunt, a flood, quicksand, a shriek, a swarm, frozen time, or a picture or video of your own. It goes off when someone steps in, when you say, or all the time, and it can stay, reset by itself or work once, and pause the game as it goes off. Material, colour, strength, speed, sound and what it bursts into are yours to change, and a result you like can be saved for other regions. Players see nothing until it goes off (a breathing statue stands there for all to see, but not that it is a trap), and whatever falls can warn them first, with its shadow growing on the floor, crumbs coming down, or both. A cage and a dividing wall put real walls on the map when they land, and take them away when you reset them. Any trap can also change walls and doors you pick on the map: break a wall, slide it open, or open, shut or break a door. It can set off other traps you pick on the map, so a pressure plate starts the blades down the hall, and each one's own wait makes a chain. A trap lies along its region's tilt, and blades, a hammer, jaws and your own picture can be turned further. The sound of a trap that keeps going can play all the time, once, or for a number of seconds. **Rolls** gives a trap a save, damage, or both, in your system's own terms (Pathfinder 2e, Starfinder 2e, D&D 5e, Daggerheart, Draw Steel and Crucible; damage alone in other systems): when it catches someone, a chat card lists who, with a save button for each player's own character and buttons for the GM to roll for the NPCs and the damage. In Pathfinder 2e and Starfinder 2e a hazard's own strikes and actions play a look by themselves, and **Looks** on its sheet changes each one.
- **Creatures and sound.** Dust, prints and wakes under moving tokens, carriers that tokens ride, blood and what a fight leaves behind, footsteps, acoustics and creature voices. See [Movement Effects](https://github.com/roileaf/animater/wiki/Movement-Effects), [Carriers](https://github.com/roileaf/animater/wiki/Carriers), [Blood and Aftermath](https://github.com/roileaf/animater/wiki/Blood-and-Aftermath) and [Sounds and Voices](https://github.com/roileaf/animater/wiki/Sounds-and-Voices).

How Animater works beside other modules (Automated Animations, Spell Arsenal, Trigger Engine, Splatter, PF2e Visioner, Dice So Nice, PF2e Creature Sounds) is on the [Integrations](https://github.com/roileaf/animater/wiki/Integrations) page.

## API

```js
const animater = game.modules.get("animater").api;
await animater.play("Fireball", { source: canvas.tokens.controlled[0], targets: Array.from(game.user.targets) });
await animater.preview("Fireball"); // local only
animater.resolve(message);          // the recipe automatic playback would use, or null
animater.handles(item);             // true when Animater would animate this item or message
await animater.stop();
animater.flyover({ x, y, angle, pass: "land", actor: actor.uuid }); // GM only: something flies over (see below)
animater.trap(regionId, "setOff");  // GM only, on the scene on view: "setOff", "reset", "disarm" or "arm" a trap; false when that changes nothing
animater.clearGroundMarks();      // wipe ground marks: a GM clears every screen ({ everyone: false } for only yours), a player their own
await animater.importRecipes(code); // GM only: share codes, export JSON or { schema: 1, recipes }; merged by id like Import → { added, replaced, skipped }
```

Share a recipe: right-click it on the Recipes (or Finishers) page and choose **Copy share code** (one line starting `animater-recipe:1:`, paste it into **Import** in another world; several codes at once work too) or **Copy as macro** (a script macro that imports it when a GM runs it).

Macro to clear the floor at once: `game.modules.get("animater").api.clearGroundMarks()`. GMs can also bind **Clear ground marks** under Configure Controls (no key by default). Marks of lasting areas still on the board are cleared too and come back only if the area plays again.

`flyover` takes `{ x, y, angle }` (where it crosses and which way, in radians), `squares` (its true width, 3 by default), `art` (a picture of it from above; `faces` "down", "up", "left" or "right" says which way that picture points) or `shape` ("dragon", "bird", "bat", "insect", "wingless"), `spread` (false to leave its wings as drawn), `height` ("low" or "high"), `pass` ("straight", "circle" or "land"), `wings` (false for no wing beats), `voice` (an actor's uuid, or "group:dragon" for a voice family) and `actor` (the uuid of the one whose token is put down where it lands; `place: false` not to). `here: true` shows and sounds it on your screen only; its token is still put down where it lands.

Hooks: `animater.preDispatch(event, recipe)` runs before automatic playback (return `false` to claim the event); `animater.played(event, recipe)` runs afterwards.

### The sun

`animater.sun(scene = canvas.scene)` says where the sun (or moon) is over a scene right now, read-only, exactly as Animater's shadows resolve it (the scene's Sun settings, else the world default; the same calendar clock and clouds). It returns `null` when nothing shines (the scene's sun is set to none, a night with no moon, a fully covered sky, an underground scene), else a frozen object:

```js
{ from: 315, toward: 135, height: 55, strength: 1, moon: false, mode: "fixed" }
```

- `from`: compass degrees clockwise from map-north (up the map) where the sun sits: 0 north, 90 east, 180 south, 270 west.
- `toward`: `(from + 180) % 360`, the way its light travels.
- `height`: degrees above the horizon. `strength`: 0–1, after cloud cover. `moon`: `true` when the light is the moon's.
- `mode`: `"time"` (follows the time of day) or `"fixed"` (stays where the scene sets it; by night it is the moon there).

Inside Animater sun angles are screen degrees toward the sun (0 right, 90 down); `from` is that plus 90, wrapped into 0–360. The clouds are the viewed scene's weather.

`Hooks.on("animater.sunChanged", (scene, sun) => …)` fires for the viewed scene when its sun really moves: `from` by a degree or more, `height` by a degree, `strength` by 0.02, or the light appears, goes or switches between sun and moon (and on a scene change). Never per frame; `sun` is what `animater.sun(scene)` returns.

When the light is the moon's (`moon: true`), the object also has `phase` and `lit`, as in `animater.moon` below.

### The moon

`animater.moon(scene = canvas.scene)` says where the moon is right now. It returns `null` when no calendar module (Calendaria or Simple Calendar Reborn) reports a moon, or when **Moonlight** is off. Otherwise it returns a frozen object:

```js
{ phase: "waxing-gibbous", lit: 0.85, up: true, from: 180, toward: 0, height: 45, strength: 0.3 }
```

- `phase` is one of `"new"`, `"waxing-crescent"`, `"first-quarter"`, `"waxing-gibbous"`, `"full"`, `"waning-gibbous"`, `"last-quarter"`, `"waning-crescent"`. It is `null` when the calendar gives only how much of the moon is lit. With several moons, it is the brightest one.
- `lit` is the fraction of the moon that is lit, 0–1.
- `up` is `true` when the moon is above the horizon.
- `from`, `toward` and `height` use the same compass as `animater.sun`. They are filled in even while the moon is down; `height` is negative below the horizon.
- `strength` (0–1) is the strength of the moon's shadows. It rises with `lit` and with height, falls with cloud cover, and is 0 while the moon is down, in a scene with no sun, or underground.
- Where it stands depends on the scene's sun mode:
  - **Following the time of day:** it crosses the sky from sunset to sunrise and is below the horizon by day.
  - **Fixed:** by night it stands where the scene puts the sun; by day it is the same height below the horizon.

`Hooks.on("animater.moonChanged", (scene, moon) => …)` fires for the viewed scene when the phase changes, the moon rises or sets, or it moves past the same steps as `sunChanged`. It never fires per frame.

### Sunlight indoors

`animater.sunlight(scene = canvas.scene)` gives the rooms and the sun's patches through their windows and open doors, worked out with the same sun, clock and clouds as Animater's painted window light. It returns `null` when no sun or moon shines, or for any scene but the one being viewed. Otherwise it returns a frozen object:

```js
{
  indoors: [[x1, y1, x2, y2, …], …],               // rooms, as flat point arrays
  shafts: [{ points: [ax, ay, bx, by, cx, cy, dx, dy], alpha: 0.8, wallId: "…" }, …]
}
```

- Each shaft is a flat quad. Its first two points are the opening; the rest is where the light lands on the floor.
- `alpha` is how much of the window lets light through (0–1), lowered by the shade of walls and roofs outside. The sun's own strength is `animater.sun().strength`.
- `wallId` is the window's or door's wall, when it has one.
- Every shaft is listed, including those Animater leaves unpainted because another module's daylight already lights them.
- The result is kept until the sun, walls, roofs or regions change; it is never worked out per frame. `Hooks.on("animater.sunlightChanged", (scene) => …)` fires when it changes.

`indoors` combines three sources: regions with Foundry's Suppress Weather behaviour, Animater's painted roofs, and, on scenes with "Roofed buildings" on, the rooms enclosed by walls. Plain roof tiles alone are not counted.

### Other modules' daylight

Light sources whose `sourceId` starts with `pf2e-visioner.daylight.` are PF2e Visioner's daylight: its Daylight Through Opening regions and its lights along `animater.sunlight()`'s shafts. Visioner draws them as rules-only light, with no colour, so vision and the game's light rules see the beam while Animater draws how it looks:

- Animater always paints its window shafts, moonbeams and night glows, whether or not such a light covers the opening.
- It does not count those sources as lamps on its floors, water and snow, or in a room's window glow, so the light is never doubled.
- The painted shafts and moonbeams read as light in the dark. Where the floor under a shaft is dark (at night, or in a room an Adjust Darkness Level region darkens), Animater draws the shaft a second time above Foundry's darkness, as strongly as that floor is dark. On a sunlit floor it draws the shaft only once. Night window glows were already drawn above the darkness.

### Painted roofs

The painted roofs are drawn in one PIXI container named `animater.paintedRoofs`, under `canvas.interface`; `animater.paintedRoofLayer()` returns it, or `null` before any roof is drawn. It is made again with each canvas, so look it up after `canvasReady`. To add filters, push them onto its `filters` list rather than replacing the list: the first filter is the roofs' own lighting.

### Moonlight and darkness

With **Darkness follows the sun** and **Moonlight** on, every moon phase lifts the night, in proportion to how much of the moon is lit, how high it stands and how clear the sky is.

**A bright moon is dim light** is a world setting, on by default in PF2e and SF2e. With it on, a clear gibbous or full moon high in the sky brings the night's darkness to 0.749 (dim light under PF2e's rules) and no lighter. A crescent or new moon, a low moon or a cloudy sky leaves it at 0.75 or darker. The darkness changes smoothly, with no jumps.

## Known limits

- Foundry 14 only. Multiplayer replication and live D&D 5e / SF2e play have had less testing than PF2e.
- Area animations play once when the area is placed. For visuals that last as long as the area does, use Spell Arsenal.
- Actions whose area is placed separately (e.g. Dragon Breath) use their regular animation; template-driven action areas are planned.
- Traps are a show: nothing is rolled or applied by itself, there are no conditions or detection, and no token is stopped or moved (except by a trap you have pause the game and by a cage: whoever sets those off stops there; and by crushing walls, which push whoever they reach). A cage and a dividing wall do make real walls, on the region's own levels, for as long as they are down; they are made and removed, and creatures pushed, by the active GM's screen, so a GM has to be connected. A creature in a pit is only drawn smaller and darker. The card from a trap's **Rolls** only offers buttons: people press them, and damage is applied from your system's own chat message. Players never see a hidden creature on the card, and see the DC and whether a save succeeded only as your system's own settings allow (Daggerheart, Draw Steel and Crucible never show them the DC on it). (Crucible makes one roll for everyone caught, so with a hidden creature among them that roll goes to the GM only.) Your system's own roll dialog or message may still show the DC. A flying or hidden creature never sets one off. A player who reads Foundry's own data (its console, or the region's document) can still find a trap before it goes off.
- A hazard sheet's look is chosen from the name, damage and traits of the strike or action, never from its description, so some get none (a flood, quicksand, biting jaws): pick one yourself. Only PF2e and SF2e have hazard sheets; the PF2e hazards pack was read through by hand, the rest follow general rules.
- Token motion is cosmetic: lunges, recoils and other motions return the token to its place without changing its document. Only finishers, teleports and crushing walls move a token for real.
- D&D 5e catalogs use public 2014 and 2024 SRD content. Passive features are excluded from active ability catalogs.
- Daggerheart support is verified against system 2.10.12 and has had the least live testing. Its library lists the system's own domain cards, weapons and conditions (names and icons only); animations are designed from the card's domain and kind or the weapon's family and range, not from card text.
- No animation, sound or icon media is bundled; everything comes from the JB2A and sound modules you install.

## Development

```bash
npm ci                         # install development dependencies
npm test                       # unit and integration tests
npm run build                  # rebuild changed catalogs
npm run build -- --dry-run      # inspect the incremental build plan
node tools/release-files.mjs    # list release ZIP contents
```

Catalog data is generated by `tools/build-*.mjs` from pinned system compendium sources. Release archives contain only runtime files; audits and docs stay local.

Development-only `data/feat-*-review.mjs` maps are Git-ignored. Catalog builds and review audits recreate missing maps from the retained review generators and pinned feat catalog.

Runtime catalog data, sound mappings, FX description flags and media measurements remain tracked because Foundry loads them directly. Development inspection helpers are local-only; release archives exclude tools, tests, caches and development review maps.

D&D 5e descriptions include content from the System Reference Document 5.1 and 5.2 by Wizards of the Coast LLC, available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## License

GPL-3.0. See [LICENSE](LICENSE).
