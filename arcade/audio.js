// Short, original arcade effects. Render each mono sample once, on first use.
(() => {
  'use strict';
  const rate = 24000;
  const buffers = new Map();
  const voices = new Map();
  let context;
  let unlocked = false;
  let muted = false;
  let active = false;
  let loop = '';

  // Wave, start and end frequency in Hz, duration in ms, level, optional delay in ms.
  // For a noise burst the frequency sets the cutoff of the low-pass filter.
  const score = {
    select: [['pulse', 740, 740, 62, .15], ['pulse', 1110, 1110, 85, .14, 45]],
    start:  [['pulse', 392, 392, 90, .14], ['pulse', 587, 587, 94, .15, 70],
             ['pulse', 784, 784, 200, .15, 140], ['tri', 196, 196, 260, .22, 140]],
    swing:  [['noise', 800, 5600, 94, .20], ['tri', 320, 100, 84, .07]],
    hit:    [['noise', 8800, 700, 98, .36], ['tri', 290, 64, 154, .34],
             ['pulse', 820, 120, 45, .13]],
    kick:   [['noise', 6200, 340, 140, .34], ['tri', 185, 42, 236, .40],
             ['pulse', 360, 84, 98, .16, 15]],
    block:  [['noise', 8000, 2400, 55, .22], ['tri', 1470, 1370, 125, .15],
             ['tri', 2110, 2070, 83, .09]],
    dash:   [['noise', 5400, 360, 180, .27], ['tri', 150, 78, 115, .12]],
    jump:   [['tri', 195, 596, 150, .16], ['noise', 1200, 4700, 106, .12]],
    ki:     [['pulse', 1360, 218, 180, .18], ['tri', 2120, 320, 154, .13, 16]],
    super:  [['tri', 105, 740, 228, .24], ['pulse', 260, 1550, 248, .10],
             ['noise', 450, 8800, 320, .25, 100]],
    clash:  [['noise', 8700, 620, 370, .36], ['tri', 135, 48, 390, .35],
             ['pulse', 910, 156, 162, .14], ['tri', 2070, 360, 195, .10, 57]],
    finish: [['noise', 9200, 430, 480, .38], ['tri', 195, 39, 525, .39],
             ['noise', 5200, 250, 400, .30, 147], ['pulse', 432, 64, 270, .16, 105]],
    win:    [['pulse', 392, 392, 110, .13], ['pulse', 494, 494, 112, .14, 95],
             ['pulse', 587, 587, 130, .14, 190], ['pulse', 784, 784, 415, .15, 315],
             ['tri', 392, 392, 495, .23, 315], ['tri', 988, 988, 350, .11, 350]]
  };

  function mixPart(samples, [wave, start, end, ms, level, delay = 0]) {
    const count = ms * rate / 1000;
    const offset = delay * rate / 1000;
    const step = Math.pow(end / start, 1 / count);
    let pitch = start / rate;
    let phase = 0;
    let value = 0;
    for (let i = 0; i < count; i++) {
      if (wave === 'noise') {
        value += (Math.random() * 2 - 1 - value) * Math.min(1, pitch * 5);
      } else {
        phase = (phase + pitch) % 1;
        if (wave === 'tri') value = 1 - 4 * Math.abs(phase - .5);
        else value = phase < .25 ? 1 : -1 / 3;
      }
      const envelope = Math.min(1, i / 30) * (1 - i / count);
      samples[offset + i] += level * envelope * value;
      pitch *= step;
    }
  }

  function render(name, looping) {
    const parts = score[name];
    if (!looping && !Array.isArray(parts)) return;
    if (buffers.has(name)) return buffers.get(name);
    const ms = looping ? 1000 : Math.max(...parts.map(p => p[3] + (p[5] || 0)));
    const buffer = context.createBuffer(1, ms * rate / 1000, rate);
    const samples = buffer.getChannelData(0);
    if (looping) {
      // Whole cycles per second keep both ends continuous when the buffer repeats.
      for (let i = 0; i < rate; i++) {
        const t = 2 * Math.PI * i / rate;
        if (name === 'charge') {
          const shimmer = Math.sin(329 * t + 2 * Math.sin(6 * t)) + .5 * Math.sin(663 * t);
          samples[i] = (.044 + .022 * Math.sin(8 * t)) * shimmer;
        } else {
          const roar = Math.sin(104 * t + 3 * Math.sin(61 * t)) + .65 * Math.sin(205 * t);
          samples[i] = (.076 + .02 * Math.sin(15 * t)) * roar;
        }
      }
    } else {
      for (const part of parts) mixPart(samples, part);
    }
    buffers.set(name, buffer);
    return buffer;
  }

  function stop(name) {
    const voice = voices.get(name);
    if (!voice) return;
    voices.delete(name);
    const now = context.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, .003);
    voice.source.stop(context.state === 'running' ? now + .018 : now);
  }

  function silence() {
    for (const name of voices.keys()) stop(name);
    loop = '';
  }

  function play(name, looping) {
    if (!active || muted || document.hidden) return;
    const buffer = render(name, looping);
    if (!buffer) return;
    const now = context.currentTime;
    const previous = voices.get(name);
    if (previous && now - previous.start < .035) return;
    stop(name);
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = looping;
    if (looping) {
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(1, now, .012);
    }
    source.connect(gain);
    gain.connect(context.destination);
    source.onended = () => {
      if (voices.get(name)?.source === source) voices.delete(name);
      source.disconnect();
      gain.disconnect();
    };
    voices.set(name, {source, gain, start:now});
    source.start();
    if (looping) loop = name;
  }

  function suspend() {
    active = false;
    silence();
  }

  async function unlock() {
    unlocked = true;
    if (muted || document.hidden) return;
    try {
      if (!context || context.state === 'closed') {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        context = new Audio();
        context.onstatechange = () => {
          if (context.state !== 'running') suspend();
        };
      }
      active = true;
      if (context.state !== 'running') await context.resume();
    } catch {
      suspend();
    }
  }

  function sustain(mode) {
    if (mode === loop) return;
    stop(loop);
    loop = '';
    if (mode === 'charge' || mode === 'beam') play(mode, true);
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (muted) silence();
    else if (unlocked) unlock();
  }

  window.addEventListener('blur', suspend);
  window.addEventListener('pagehide', suspend);
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
  window.ArcadeAudio = {unlock, setMuted, cue: name => play(name, false), sustain};
})();
