// Whether where you are looking is underground (pure): a level can say, on or off ("Underground" in its own settings), and otherwise goes by its scene's Underground, or its Cave or Hall acoustics. `sceneFlags` and `levelFlags` the two's Animater flags.
export const undergroundOf = (sceneFlags, levelFlags) => undergroundWhy(sceneFlags, levelFlags) !== '';
// Which of them makes it so (pure): 'level', 'scene', or the acoustics, 'cave' or 'hall'; '' above ground.
export function undergroundWhy(sceneFlags = {}, levelFlags = {}) {
  const choice = levelFlags?.underground;
  if (choice === 'on') return 'level';
  if (choice === 'off') return '';
  if (sceneFlags?.underground === true) return 'scene';
  return ['cave', 'hall'].includes(sceneFlags?.acoustics) ? sceneFlags.acoustics : '';
}
// The level's own choices, as its settings offer them, the first saying what its scene would give it.
export const undergroundChoices = (sceneIs) => [['', `As the scene (${sceneIs ? 'underground' : 'above ground'})`], ['on', 'Underground'], ['off', 'Above ground']];
