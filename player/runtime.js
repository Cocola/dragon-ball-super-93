/* Local, frame-paced Snes9x player. The host provides cartridge bytes, a
 * canvas and two native controller masks. Save points live only in this tab. */
(() => {
  'use strict';
  const scriptURL = document.currentScript?.src || '';
  const appURL = /^(https?|file):/.test(scriptURL) ? scriptURL : document.baseURI;
  function assetURL(path) {
    return window.duelAsset?.(path) || new URL(path, appURL).href;
  }
  const supported = new Set([0, 1, 2, 5, 7]);
  const banks = new Map();
  const sampleRate = 32000;
  // This PAL core produces 1.002812 seconds of PCM per second of video.
  // Match that native rate rather than allowing latency to drift during a round.
  const playbackRate = 1.0028122;
  const menuAssets = new Map();
  let shared, serial = 0, match = null, blurred = false;
  let audio = null, gain = null, muted = false, audioTime = 0, audioFrames = 0;
  const blockFrames = 768;
  const audioBlock = new Int16Array(blockFrames * 2);
  const voices = new Set();

  function script(file, symbol) {
    if (typeof window[symbol] === 'function') return Promise.resolve();
    return new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = assetURL('engine/' + file);
      tag.onload = () => resolve();
      tag.onerror = () => {
        tag.remove();
        reject(Error('Could not load ' + file + '.'));
      };
      document.head.append(tag);
    });
  }

  function loadEngine() {
    if (!shared) {
      const wasm = fetch(assetURL('engine/snes9x.wasm')).then(async response => {
        if (!response.ok) throw Error('Could not load the SNES emulator.');
        if (typeof WebAssembly.compileStreaming === 'function' &&
            response.headers.get('Content-Type')?.split(';')[0] === 'application/wasm') {
          return WebAssembly.compileStreaming(response);
        }
        return WebAssembly.compile(await response.arrayBuffer());
      });
      shared = Promise.all([wasm, script('snes9x.js', 'createSnes9xModule'),
        script('duel-core.js', 'createDuelCore'), script('quick-start.js', 'modeMenuInputs')])
        .then(([module]) => module)
        .catch(error => { shared = null; throw error; });
    }
    return shared;
  }

  // Reconstruct a verified head start from the snapshot for this cartridge.
  // ROM-backed chunks are already in memory and need no extra download.
  function menuTemplate(spec) {
    if (!menuAssets.has(spec.file)) {
      const request = fetch(assetURL('cartridges/' + spec.file)).then(async response => {
        if (!response.ok) return null;
        return new Uint8Array(await response.arrayBuffer());
      }).catch(() => null);
      menuAssets.set(spec.file, request);
    }
    return menuAssets.get(spec.file);
  }

  async function unpackMenu(asset, rom, spec) {
    if (!asset || asset.length < 4) return null;
    const table = new DataView(asset.buffer, asset.byteOffset, asset.byteLength);
    const count = table.getUint32(0, true);
    const header = 4 + 12 * count;
    if (header > asset.length || asset.length - header !== spec.size) return null;
    const state = asset.slice(header);
    for (let i = 0; i < count; i++) {
      const offset = 4 + 12 * i;
      const to = table.getUint32(offset, true);
      const from = table.getUint32(offset + 4, true);
      const size = table.getUint32(offset + 8, true);
      if (to + size > state.length || from + size > rom.length) return null;
      state.set(rom.subarray(from, from + size), to);
    }
    if (window.crypto?.subtle) {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', state));
      const hex = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
      return hex === spec.sha ? state : null;
    }
    let crc = -1;
    for (const byte of state) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (~crc >>> 0) === spec.crc ? state : null;
  }

  async function advance(core, steps, stillCurrent = () => true, stopAt) {
    let yieldAt = performance.now() + 10;
    for (const [pad1, pad2, frames] of steps) {
      for (let frame = 0; frame < frames; frame += 12) {
        if (!stillCurrent()) return false;
        if (stopAt?.()) return true;
        core.advance(pad1, pad2, Math.min(12, frames - frame));
        if (performance.now() >= yieldAt) {
          await new Promise(resolve => setTimeout(resolve, 0));
          yieldAt = performance.now() + 10;
        }
      }
    }
    return stillCurrent();
  }

  async function readyBank(bank, resolved, publicTeam) {
    if (!Object.hasOwn(window.DuelRelease.cartridges, bank)) return Promise.reject(Error('Unknown arena.'));
    const art = resolved && window.duelMatchArtwork ? await window.duelMatchArtwork() : null;
    const voicePair = resolved && bank !== 'classic' && window.NativeDuelVoices ? publicTeam : null;
    const key = bank + '/' + (resolved?.key || '') + (art ? '/art/' + art.revision : '') +
      (voicePair ? '/voices/' + voicePair.join('-') : '');
    if (banks.has(key)) {
      const current = banks.get(key);
      banks.delete(key);
      banks.set(key, current);
      return current;
    }
    const ready = (async () => {
      const spec = window.DuelRelease.menus[bank];
      const [module, base, template] = await Promise.all([
        loadEngine(), window.loadDuelCart(bank), spec ? menuTemplate(spec) : null,
      ]);
      const rom = resolved ? await window.DuelRoster.apply(base, resolved) : base;
      const drawn = art ? await art.apply(rom, resolved) : rom;
      const matchRom = voicePair ? await window.NativeDuelVoices.apply(drawn, voicePair, resolved.team) : drawn;
      const core = await createDuelCore(module, matchRom, sampleRate, bank === 'classic');
      const cold = core.snapshot();
      return {core, cold, base, spec, template, menu:null, console:null, starts:new Map()};
    })().catch(error => {
      if (banks.get(key) === ready) banks.delete(key);
      throw error;
    });
    banks.set(key, ready);
    // Each arena/roster pair owns a full WASM heap. Release inactive pairs.
    while (banks.size > 2) banks.delete(banks.keys().next().value);
    return ready;
  }

  async function matchMenu(entry, current) {
    if (entry.menu) return true;
    if (entry.template && entry.spec) {
      try {
        entry.menu = await unpackMenu(entry.template, entry.base, entry.spec);
      } catch { /* The same route is reachable from a cold cartridge. */ }
    }
    if (!current()) return false;
    if (!entry.menu) {
      entry.core.restore(entry.cold);
      if (!await advance(entry.core, modeMenuInputs(), current)) return false;
      entry.menu = entry.core.snapshot();
    }
    return true;
  }

  async function prepare(bank = 'super') {
    await readyBank(bank);
  }

  function unlockAudio() {
    try {
      if (!audio) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        audio = new Audio({latencyHint:'interactive'});
        gain = audio.createGain();
        gain.gain.value = muted ? 0 : .85;
        gain.connect(audio.destination);
      }
      if (audio.state !== 'running') audio.resume().catch(() => {});
    } catch { /* Continue with video on devices without an audio output. */ }
  }

  function menuSound(name) {
    if (muted || !['move', 'confirm'].includes(name)) return;
    unlockAudio();
    if (!audio || audio.state !== 'running') return;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const now = audio.currentTime;
    const confirm = name === 'confirm';
    const end = now + (confirm ? .095 : .045);
    tone.type = 'triangle';
    tone.frequency.setValueAtTime(confirm ? 440 : 330, now);
    tone.frequency.exponentialRampToValueAtTime(confirm ? 660 : 350, end);
    volume.gain.setValueAtTime(.0001, now);
    volume.gain.exponentialRampToValueAtTime(.07, now + .006);
    volume.gain.exponentialRampToValueAtTime(.0001, end);
    tone.connect(volume); volume.connect(gain);
    tone.onended = () => { tone.disconnect(); volume.disconnect(); };
    tone.start(now); tone.stop(end);
  }

  function flushAudio() {
    for (const voice of voices) voice.stop();
    voices.clear();
    audioTime = 0;
    audioFrames = 0;
  }

  function setMuted(value) {
    const next = Boolean(value);
    if (muted === next) return;
    muted = next;
    if (gain) gain.gain.value = next ? 0 : .85;
    if (next) flushAudio();
  }

  function submitAudio() {
    const now = audio.currentTime;
    if (audioTime < now) audioTime = now + .048;
    // The animation clock can briefly run ahead of the sound device.
    if (audioTime > now + .16) return;
    const buffer = audio.createBuffer(2, blockFrames, sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const dest = buffer.getChannelData(channel);
      for (let i = 0; i < blockFrames; i++) dest[i] = audioBlock[2*i+channel] / 32768;
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = playbackRate;
    source.connect(gain);
    source.onended = () => { voices.delete(source); source.disconnect(); };
    voices.add(source);
    source.start(audioTime);
    audioTime += buffer.duration / playbackRate;
  }

  function queueAudio(samples) {
    if (!audio || audio.state !== 'running') return;
    let index = 0;
    while (index < samples.length) {
      const n = Math.min(samples.length - index, (blockFrames - audioFrames) * 2);
      audioBlock.set(samples.subarray(index, index + n), audioFrames * 2);
      index += n;
      audioFrames += n / 2;
      if (audioFrames === blockFrames) {
        submitAudio();
        audioFrames = 0;
      }
    }
  }

  function paint(run, {width, height, rgba}) {
    const canvas = run.options.canvas;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    // The native renderer exposes RGBA storage. Share its view with ImageData
    // and only rebuild on geometry changes, framebuffer swaps or WASM growth.
    if (!run.image || run.image.width !== width || run.image.height !== height ||
        run.image.data.buffer !== rgba.buffer || run.image.data.byteOffset !== rgba.byteOffset) {
      run.image = new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), width, height);
    }
    run.context.putImageData(run.image, 0, 0);
    canvas.dataset.frame = String(run.frame);
  }

  function drawAt(run, now) {
    if (match !== run || document.hidden || blurred) return;
    try {
      const {core, options} = run;
      // Do not turn a background or long-stalled tab into a backlog of input.
      run.balance = Math.min(4, run.balance + (now - run.clock) * core.fps / 1000);
      run.clock = now;
      const quiet = muted || Boolean(options.getMuted?.());
      if (quiet && !run.quiet) flushAudio();
      run.quiet = quiet;
      let video;
      while (run.balance >= 1) {
        if (options.onFrame && run.frame % 4 === 0) {
          options.onFrame(core.frameStatus(run.frame));
          if (run !== match) return;
        }
        // Consume latched taps only when the SNES actually samples its ports.
        const masks = options.getMasks?.() || [0,0];
        video = core.frame(masks[0] & 4095, masks[1] & 4095);
        if (!quiet) queueAudio(video.audio);
        run.frame++;
        run.balance--;
      }
      if (video) paint(run, video);
      run.raf = requestAnimationFrame(run.tick);
    } catch (error) {
      stop();
      run.options.onError?.(error);
    }
  }

  function stop() {
    serial++;
    if (match) cancelAnimationFrame(match.raf);
    match = null;
    flushAudio();
  }

  function foregroundChanged() {
    const run = match;
    if (!run) return;
    cancelAnimationFrame(run.raf);
    flushAudio();
    if (document.hidden || blurred) return;
    run.clock = performance.now();
    run.balance = 1;
    run.raf = requestAnimationFrame(run.tick);
  }
  window.addEventListener('blur', () => { blurred = true; foregroundChanged(); });
  window.addEventListener('focus', () => { blurred = false; foregroundChanged(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && document.hasFocus()) blurred = false;
    foregroundChanged();
  });
  window.addEventListener('pagehide', stop);

  async function start(options) {
    stop();
    const id = serial;
    const current = () => serial === id;
    const mode = options.mode;
    const battle = mode === 'solo' || mode === 'versus';
    if (!battle && !['opening','console','classic'].includes(mode)) throw Error('Unknown match type.');
    const picks = options.team?.slice() || [0,7];
    const resolved = battle && window.DuelRoster ? window.DuelRoster.resolve(picks) : null;
    const team = resolved?.team || picks;
    if (battle && (team.length !== 2 || (!resolved && !team.every(id => supported.has(id))))) throw Error('Unknown fighter.');
    const context = options.canvas?.getContext('2d', {alpha:false});
    if (!context) throw Error('The game screen is unavailable.');
    try {
      const entry = await readyBank(options.bank, resolved, picks);
      if (!current()) return false;
      const {core} = entry;
      const key = mode + '/' + team.join('-');
      if (mode === 'opening' || mode === 'classic') {
        core.restore(entry.cold);
      } else if (mode === 'console') {
        if (entry.console) core.restore(entry.console);
        else {
          core.restore(entry.cold);
          if (!await advance(core, [[0,0,1500],[256,0,3],[0,0,65]], current)) return false;
          entry.console = core.snapshot();
        }
      } else if (entry.starts.has(key)) {
        core.restore(entry.starts.get(key));
      } else {
        if (!await matchMenu(entry, current) || !current()) return false;
        core.restore(entry.menu);
        if (!await advance(core, selectionInputs(mode, team), current) || !current()) return false;
        if (mode === 'solo') core.setCpuOpponent(...team);
        if (!await advance(core, roundEntryInputs(), current) || !current()) return false;
        // Stop in the cartridge's opening script, before either fighter speaks.
        // Its graphics load time varies with the stage and installed fighters.
        if (!await advance(core, [[0, 0, 192]], current, () => core.atMatchIntroduction())) return false;
        if (!core.atMatchIntroduction()) throw Error('Could not reach the round introduction.');
        core.verifyLineup(team);
        if (entry.starts.size >= 4) entry.starts.delete(entry.starts.keys().next().value);
        entry.starts.set(key, core.snapshot());
      }
      const run = {core, entry, options, mode, context, clock:performance.now(), balance:1, frame:0, image:null, quiet:false};
      run.tick = now => drawAt(run, now);
      match = run;
      if (document.hasFocus()) blurred = false;
      if (!document.hidden && !blurred) run.raf = requestAnimationFrame(run.tick);
      return true;
    } catch (error) {
      if (!current()) return false;
      stop();
      throw error;
    }
  }

  function rememberConsole() {
    if (match?.mode === 'opening') {
      match.entry.console = match.core.snapshot();
      match.options.onFrame = null;
    }
  }

  window.LocalDuel = {prepare, start, stop, unlockAudio, setMuted, rememberConsole, menuSound};
})();
