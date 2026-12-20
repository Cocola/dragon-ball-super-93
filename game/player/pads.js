/* Shared controller input for the browser menus and both SNES ports. */
window.DuelPads = (() => {
  const bits = {
    up: 16, down: 32, left: 64, right: 128,
    punch: 2, kick: 1, ki: 256, flight: 512, dashLeft: 1024, dashRight: 2048,
    start: 8, select: 4
  };
  const actions = Object.freeze(Object.keys(bits));
  const directions = ['up', 'right', 'down', 'left'];
  const standardButtons = [1, 256, 2, 512, 1024, 2048, 1024, 2048, 4, 8, 0, 0, 16, 32, 64, 128];
  const profiles = new Map();
  const keys = new WeakMap();
  const seats = [null, null];
  const prefix = 'duel-controller-v1:';
  let suspended = false;
  let access = typeof navigator.getGamepads === 'function' ? 'available' : 'unavailable';

  function devices() {
    try {
      if (typeof navigator.getGamepads !== 'function') {
        access = 'unavailable';
        return [];
      }
      const on = Array.from(navigator.getGamepads()).filter(pad => pad?.connected);
      access = 'available';
      return on;
    } catch {
      access = 'blocked';
      return [];
    }
  }

  function key(pad) {
    if (!keys.has(pad)) {
      keys.set(pad, JSON.stringify([pad.id, pad.mapping, pad.buttons.length, pad.axes.length]));
    }
    return keys.get(pad);
  }

  function cleanProfile(pad, source) {
    const result = {};
    for (const action of actions) {
      const b = source?.[action];
      if (!b) continue;
      if (Number.isInteger(b.button) && b.button >= 0 && b.button < pad.buttons.length) {
        result[action] = {button: b.button};
      } else if (Number.isInteger(b.axis) && b.axis >= 0 && b.axis < pad.axes.length &&
                 Number.isFinite(b.rest) && Number.isFinite(b.value) && b.rest !== b.value) {
        result[action] = {axis: b.axis, rest: b.rest, value: b.value};
      }
    }
    return result;
  }

  function compile(profile) {
    const bindings = Object.entries(profile).map(([action, b]) => ({mask: bits[action], ...b}));
    const hats = [];
    // Some USB adapters report the entire D-pad as one POV axis. Calibrated
    // cardinal samples tell us its orientation and the half steps (diagonals).
    const axes = new Set(directions.map(d => profile[d]?.axis).filter(Number.isInteger));
    for (const axis of axes) {
      const points = directions.filter(d => profile[d]?.axis === axis).map(d => profile[d]);
      const values = [...new Set(points.map(b => b.value))].sort((a, b) => a - b);
      const side = Math.sign(points[0].value - points[0].rest);
      const sameSide = values.length > 1 && points.every(b => Math.sign(b.value - b.rest) === side);
      if (values.length < 3 && !sameSide && !points.some(b => Math.abs(b.rest) > 1.05)) continue;
      let step = 0;
      if (values.length === 4) {
        const spacing = (values[3] - values[0]) / 3;
        if (values.slice(1).every((v, i) => Math.abs(v - values[i] - spacing) < spacing / 5)) step = spacing / 2;
      }
      hats.push({axis, step});
    }
    for (const b of bindings) {
      if (b.mask & 240) b.hat = hats.find(h => h.axis === b.axis);
    }
    return {profile, bindings};
  }

  function stored(pad) {
    const id = key(pad);
    if (!profiles.has(id)) {
      let profile = {};
      try { profile = cleanProfile(pad, JSON.parse(localStorage.getItem(prefix + id))); } catch {}
      profiles.set(id, Object.keys(profile).length ? compile(profile) : null);
    }
    return profiles.get(id);
  }

  function profile(pad) {
    const saved = stored(pad);
    return saved ? cleanProfile(pad, saved.profile) : null;
  }

  function saveProfile(pad, source) {
    const id = key(pad);
    const clean = cleanProfile(pad, source);
    if (!Object.keys(clean).length) return clearProfile(pad);
    profiles.set(id, compile(clean));
    try { localStorage.setItem(prefix + id, JSON.stringify(clean)); return true; } catch { return false; }
  }

  function clearProfile(pad) {
    const id = key(pad);
    profiles.set(id, null);
    try { localStorage.removeItem(prefix + id); return true; } catch { return false; }
  }

  function buttonValue(button) {
    return button?.pressed ? 1 : (button?.value || 0);
  }

  function snapshot(pad) {
    return {buttons: Array.from(pad.buttons, buttonValue), axes: Array.from(pad.axes)};
  }

  function capture(pad, baseline) {
    // Compare with this device's own rest position. Triggers may rest at -1,
    // and POV hats may use an out-of-range value to represent their centre.
    const button = pad.buttons.findIndex((b, i) => buttonValue(b) > .5 && baseline.buttons[i] <= .5);
    if (button >= 0) return {button};
    let distance = .35, binding = null;
    for (let i = 0; i < pad.axes.length; i++) {
      const value = pad.axes[i], rest = baseline.axes[i], delta = Math.abs(value - rest);
      if (delta > distance) {
        distance = delta;
        binding = {axis: i, rest, value};
      }
    }
    return binding;
  }

  function isPressed(pad, binding) {
    if (binding.button !== undefined) return buttonValue(pad.buttons[binding.button]) > .5;
    const current = pad.axes[binding.axis];
    if (!Number.isFinite(current)) return false;
    const delta = current - binding.rest;
    if (binding.hat) {
      if (Math.abs(delta) < .04) return false;
      const distance = Math.abs(current - binding.value), step = binding.hat.step;
      if (!step) return distance < .09;
      const wrapped = distance % (8 * step);
      return Math.min(wrapped, 8 * step - wrapped) < 1.35 * step;
    }
    const excursion = binding.value - binding.rest;
    return delta * Math.sign(excursion) > Math.max(.18, Math.abs(excursion) / 2);
  }

  function inputMask(pad) {
    let mask = 0;
    const custom = stored(pad);
    if (custom) {
      for (const b of custom.bindings) if (isPressed(pad, b)) mask |= b.mask;
    } else if (pad.mapping === 'standard') {
      for (let i = 0; i < standardButtons.length; i++) {
        if (buttonValue(pad.buttons[i]) > .5) mask |= standardButtons[i];
      }
      if (pad.axes[0] < -.5) mask |= bits.left;
      if (pad.axes[0] > .5) mask |= bits.right;
      if (pad.axes[1] < -.5) mask |= bits.up;
      if (pad.axes[1] > .5) mask |= bits.down;
    }
    return mask;
  }

  function assign() {
    const waiting = devices().filter(p => p.mapping === 'standard' || stored(p));
    const selected = [null, null];
    function take(slot, index) {
      if (index < 0) return;
      const [pad] = waiting.splice(index, 1);
      selected[slot] = pad;
      seats[slot] = {index: pad.index, key: key(pad), blocked: 0};
    }
    // Preserve each active device's seat first. Browser indices can have gaps
    // and a reconnected controller can be assigned a completely new index.
    for (let i = 0; i < seats.length; i++) {
      const seat = seats[i];
      if (!seat) continue;
      const same = waiting.findIndex(p => p.index === seat.index && key(p) === seat.key);
      if (same >= 0) selected[i] = waiting.splice(same, 1)[0];
      else seat.blocked = 0;
    }
    for (let i = 0; i < seats.length; i++) {
      if (!selected[i] && seats[i]) take(i, waiting.findIndex(p => key(p) === seats[i].key));
    }
    for (let i = 0; i < seats.length && waiting.length; i++) {
      if (!selected[i]) take(i, 0);
    }
    return selected;
  }

  function readMasks() {
    if (suspended) return [0, 0];
    return assign().map((pad, i) => {
      if (!pad) return 0;
      const mask = inputMask(pad);
      seats[i].blocked &= mask;
      return mask & ~seats[i].blocked;
    });
  }

  function menuMask() {
    const [p1, p2] = readMasks();
    const mask = p1 | p2;
    return ((mask & 240) >> 4) | ((mask & (bits.start | bits.kick)) ? 16 : 0) |
           ((mask & (bits.select | bits.ki)) ? 32 : 0);
  }

  return {
    actions, devices, snapshot, capture, profile, saveProfile, clearProfile, readMasks, menuMask,
    get access() { return access; },
    port(pad) {
      const index = assign().findIndex(p => p?.index === pad.index && key(p) === key(pad));
      return index < 0 ? null : index + 1;
    },
    get suspended() { return suspended; },
    set suspended(value) {
      if (suspended && !value) {
        for (const [i, pad] of assign().entries()) if (pad) seats[i].blocked = inputMask(pad);
      }
      suspended = Boolean(value);
    }
  };
})();
