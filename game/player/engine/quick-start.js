/* Menu input recipes from a cold boot of the French cartridge. Frame counts
 * use cartridge frames, independently of the display or audio refresh rate. */
function modeMenuInputs() {
  return [
    [0,0,1500], [8,0,4], [0,0,90],
    [32,0,2], [0,0,8], [256,0,4], [0,0,100],
    [32,0,2], [0,0,8], [256,0,4], [0,0,100]
  ];
}
function selectionInputs(mode, team) {
  if (mode !== 'solo' && mode !== 'versus') throw new Error('Unknown match type.');
  const buttons = {A: 256, Start: 8, Up: 16, Down: 32, Left: 64, Right: 128};
  const [first, second] = team;
  const move = {0:['Up'], 1:[], 2:['Down'], 5:['Right'], 7:['Right','Up','Up']};
  const steps = [];
  function wait(frames) { steps.push([0, 0, frames]); }
  function tap(p1, p2, frames, delay) {
    steps.push([buttons[p1] || 0, buttons[p2] || 0, frames]);
    wait(delay);
  }

  if (mode === 'versus') {
    tap('A', '', 4, 120);
    for (const key of move[first]) tap(key, '', 2, 8);
    for (const key of move[second]) tap('', key, 2, 8);
    tap('A', 'A', 3, 36);
    tap('A', 'A', 3, 180);
  } else {
    tap('Down', '', 2, 8);
    tap('A', '', 4, 120);
    for (const key of move[first]) tap(key, '', 2, 8);
    tap('A', '', 3, 180);
  }

  return steps;
}
function roundEntryInputs() {
  return [
    [32,0,2], [0,0,8], [32,0,2], [0,0,8], [32,0,2], [0,0,8],
    [128,0,2], [0,0,8], [64,0,2], [0,0,8], [8,0,4], [0,0,210],
    [256,256,4]
  ];
}

// Deterministic reference point for motion tools that begin on the first guard.
// The player starts earlier and presents the cartridge exchange in real time.
function stageInputs() {
  return [...roundEntryInputs(), [0, 0, 650]];
}
