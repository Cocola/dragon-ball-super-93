/* Map physical controls to the same SNES inputs used by the game and menus. */
(() => {
  'use strict';
  const root = document.getElementById('gamepad-setup');
  const pads = window.DuelPads;
  if (!root || !pads) return;

  const names = {
    up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right',
    punch: 'Punch', kick: 'Kick', ki: 'Ki shot', flight: 'Flight',
    dashLeft: 'Dash left', dashRight: 'Dash right', start: 'Start', select: 'Select'
  };
  root.innerHTML = `
    <p class="pad-status" role="status"></p>
    <div class="pad-devices" hidden>
      <label for="pad-device">Controller</label>
      <select id="pad-device"></select>
      <button type="button" class="pad-primary" id="pad-configure">Set up controller</button>
      <button type="button" id="pad-reset" hidden>Reset controls</button>
    </div>
    <div class="pad-wizard" hidden>
      <div aria-live="polite" aria-atomic="true">
        <span class="pad-count"></span><h3 class="pad-step" tabindex="-1"></h3>
        <p class="pad-hint"></p>
      </div>
      <div class="pad-actions">
        <button type="button" class="pad-primary" id="pad-begin">Begin</button>
        <button type="button" id="pad-back">Back</button>
        <button type="button" id="pad-skip">Skip</button>
        <button type="button" class="pad-primary" id="pad-save">Save controls</button>
        <button type="button" id="pad-cancel">Cancel</button>
      </div>
    </div>
    <div class="pad-bindings" hidden><dl></dl><p>Hold Punch + Kick to charge.</p></div>`;
  const get = selector => root.querySelector(selector);
  const status = get('.pad-status');
  const picker = get('.pad-devices');
  const select = get('#pad-device');
  const configure = get('#pad-configure');
  const reset = get('#pad-reset');
  const wizard = get('.pad-wizard');
  const heading = get('.pad-step');
  const count = get('.pad-count');
  const hint = get('.pad-hint');
  const begin = get('#pad-begin');
  const back = get('#pad-back');
  const skip = get('#pad-skip');
  const save = get('#pad-save');
  const bindings = get('.pad-bindings');
  let selected = null;
  let deviceList = '';
  let draft = null;
  let notice = '';
  let frame = 0;
  let timer = 0;
  let nextScan = 0;

  function deviceKey(pad) {
    return JSON.stringify([pad.index, pad.id, pad.mapping, pad.buttons.length, pad.axes.length]);
  }
  function deviceName(pad) {
    const port = pads.port(pad);
    const label = port ? 'P' + port : 'Device ' + (pad.index + 1);
    return label + ' · ' + (pad.id || 'Game controller');
  }
  function findSelected() {
    return pads.devices().find(pad => deviceKey(pad) === selected);
  }
  function describe(binding) {
    if (!binding) return 'Unassigned';
    if (binding.button !== undefined) return 'Button ' + (binding.button + 1);
    const value = Number(binding.value.toFixed(2));
    return 'Axis ' + (binding.axis + 1) + ' (' + (value > 0 ? '+' : '') + value + ')';
  }
  function showBindings(profile) {
    bindings.hidden = !profile;
    if (!profile) return;
    const rows = document.createDocumentFragment();
    for (const action of pads.actions) {
      const row = document.createElement('div');
      const label = document.createElement('dt');
      const value = document.createElement('dd');
      label.textContent = names[action];
      value.textContent = describe(profile[action]);
      row.append(label, value);
      rows.append(row);
    }
    bindings.querySelector('dl').replaceChildren(rows);
    bindings.querySelector('p').hidden = !profile.punch || !profile.kick;
  }
  function disconnected() {
    draft = null;
    pads.suspended = false;
    notice = 'Controller disconnected. Your previous controls are still saved.';
  }
  function renderDevice() {
    const pad = findSelected();
    const profile = pad && pads.profile(pad);
    const standard = pad?.mapping === 'standard';
    picker.hidden = !pad;
    wizard.hidden = true;
    configure.hidden = false;
    select.disabled = false;
    reset.hidden = !profile;
    root.dataset.layout = profile ? 'custom' : pad && !standard ? 'unmapped' : 'standard';
    delete root.dataset.step;
    let message;
    if (!pad) {
      if (pads.access === 'blocked') {
        message = 'Controller access is blocked here. Open the game in its own tab to try again.';
      } else if (pads.access === 'unavailable' || typeof navigator.getGamepads !== 'function') {
        message = 'This browser cannot access controllers. Open the game in another browser or use the keyboard.';
      } else {
        message = 'Connect a controller, then press a button with this tab active.';
      }
    } else if (profile) {
      message = 'Custom controls are active.';
    } else {
      message = standard ? 'Standard controls are active.' : 'Set up this controller to use it in the game.';
    }
    status.textContent = notice ? notice + ' ' + message : message;
    showBindings(profile);
  }
  function scan(force = false) {
    const devices = pads.devices();
    const signature = JSON.stringify([pads.access, devices.map(pad => [deviceKey(pad), pads.port(pad)])]);
    if (!force && signature === deviceList) return;
    deviceList = signature;
    if (!devices.some(pad => deviceKey(pad) === selected)) {
      if (draft) disconnected();
      selected = devices.length ? deviceKey(devices[0]) : null;
    }
    const options = devices.map(pad => new Option(deviceName(pad), deviceKey(pad)));
    select.replaceChildren(...options);
    if (selected) select.value = selected;
    if (!draft) renderDevice();
  }
  function showStep() {
    const index = draft.step;
    const calibrating = index < 0;
    const reviewing = index === pads.actions.length;
    const action = pads.actions[index];
    root.dataset.step = calibrating ? 'neutral' : reviewing ? 'review' : action;
    root.dataset.layout = 'setup';
    wizard.hidden = false;
    configure.hidden = true;
    reset.hidden = true;
    select.disabled = true;
    status.textContent = '';
    begin.hidden = !calibrating;
    back.hidden = index <= 0;
    skip.hidden = calibrating || reviewing;
    save.hidden = !reviewing;
    save.disabled = !Object.keys(draft.profile).length;
    count.textContent = !calibrating && !reviewing ? (index + 1) + ' / ' + pads.actions.length : '';
    heading.textContent = calibrating ? 'Center your controller' : reviewing ? 'Review controls' : names[action];
    if (calibrating) {
      hint.textContent = 'Release all buttons and center the sticks, then choose Begin.';
    } else if (reviewing) {
      hint.textContent = save.disabled
        ? 'Map at least one control before saving.'
        : 'Save these controls for this controller model in this browser.';
    } else {
      hint.textContent = 'Press a button or move a stick fully. Skip leaves this action unassigned.';
    }
    showBindings(reviewing ? draft.profile : null);
  }
  function finish(message) {
    draft = null;
    pads.suspended = false;
    notice = message;
    scan(true);
    if (!picker.hidden && !root.hidden) configure.focus({preventScroll:true});
  }
  function listen() {
    if (!draft || draft.step < 0 || draft.step >= pads.actions.length) return;
    const pad = findSelected();
    if (!pad) {
      disconnected();
      scan(true);
      return;
    }
    const input = pads.capture(pad, draft.baseline);
    if (!input) {
      draft.waitForRelease = false;
      return;
    }
    if (draft.waitForRelease) return;
    draft.waitForRelease = true;
    const action = pads.actions[draft.step];
    const duplicate = Object.keys(draft.profile).find(key => {
      if (key === action) return false;
      const prev = draft.profile[key];
      if (input.button !== undefined) return input.button === prev.button;
      return input.axis === prev.axis && Math.abs(input.value - prev.value) < .1;
    });
    if (duplicate) {
      hint.textContent = 'Already assigned to ' + names[duplicate] + '. Release it and choose a different control.';
      return;
    }
    draft.profile[action] = input;
    draft.step++;
    showStep();
    if (!save.hidden) save.focus({preventScroll:true});
  }
  function tick(now) {
    frame = 0;
    if (root.hidden || document.hidden) return;
    if (now >= nextScan) {
      scan();
      nextScan = now + 250;
    }
    listen();
    if (draft && draft.step >= 0 && draft.step < pads.actions.length) {
      frame = requestAnimationFrame(tick);
    } else {
      timer = setTimeout(() => { frame = requestAnimationFrame(tick); }, 250);
    }
  }
  function visibility() {
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
    if (root.hidden || document.hidden) {
      if (draft) {
        draft = null;
        pads.suspended = false;
        notice = 'Setup canceled.';
      }
      return;
    }
    scan(true);
    frame = requestAnimationFrame(tick);
  }

  select.addEventListener('change', () => {
    selected = select.value;
    notice = '';
    renderDevice();
  });
  configure.addEventListener('click', () => {
    if (!findSelected()) return scan(true);
    pads.suspended = true;
    draft = {step:-1, profile:{}, baseline:null, waitForRelease:false};
    showStep();
    begin.focus({preventScroll:true});
  });
  begin.addEventListener('click', () => {
    const pad = findSelected();
    if (!pad) return scan(true);
    const baseline = pads.snapshot(pad);
    if (baseline.buttons.some(value => value > .3)) {
      hint.textContent = 'A button is held. Release it and choose Begin again.';
      return;
    }
    draft.baseline = baseline;
    draft.step = 0;
    showStep();
    clearTimeout(timer);
    if (!frame) frame = requestAnimationFrame(tick);
    heading.focus({preventScroll:true});
  });
  back.addEventListener('click', () => {
    const pad = findSelected();
    if (!pad) return scan(true);
    draft.step--;
    delete draft.profile[pads.actions[draft.step]];
    draft.waitForRelease = Boolean(pads.capture(pad, draft.baseline));
    showStep();
    if (back.hidden) heading.focus({preventScroll:true});
  });
  skip.addEventListener('click', () => {
    const pad = findSelected();
    if (!pad) return scan(true);
    delete draft.profile[pads.actions[draft.step]];
    draft.step++;
    draft.waitForRelease = Boolean(pads.capture(pad, draft.baseline));
    showStep();
    if (!save.hidden) (save.disabled ? back : save).focus({preventScroll:true});
  });
  save.addEventListener('click', () => {
    const pad = findSelected();
    if (!pad) return scan(true);
    const stored = pads.saveProfile(pad, draft.profile);
    finish(stored ? 'Controls saved.' : 'Controls applied for this session.');
  });
  reset.addEventListener('click', () => {
    const pad = findSelected();
    if (!pad) return scan(true);
    const stored = pads.clearProfile(pad);
    finish(stored ? 'Custom controls cleared.' : 'Custom controls cleared for this session.');
  });
  get('#pad-cancel').addEventListener('click', () => finish('Setup canceled.'));
  root.addEventListener('keydown', event => {
    if (draft && event.key === 'Escape') {
      event.preventDefault();
      finish('Setup canceled.');
    }
    event.stopPropagation();
  });
  new MutationObserver(visibility).observe(root, {attributes:true, attributeFilter:['hidden']});
  document.addEventListener('visibilitychange', visibility);
  visibility();
})();
