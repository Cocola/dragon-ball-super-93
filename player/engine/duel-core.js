/* A synchronous frame-at-a-time interface to the Snes9x WASM port.
 * Both returned typed arrays point into the core and are valid for one frame.
 */
async function createDuelCore(wasmModule, romBytes, sampleRate, originalCartridge = false) {
  const snes = await createSnes9xModule({
    instantiateWasm(imports, receiveInstance) {
      const instance = new WebAssembly.Instance(wasmModule, imports);
      receiveInstance(instance);
      return instance.exports;
    }
  });

  // Automatic cartridge region and the original Gaussian interpolation.
  snes._s9xwasm_set_loglevel(1);
  if (!snes._s9xwasm_setup(sampleRate, 0, 2)) {
    throw new Error('Could not start Snes9x.');
  }
  snes._s9xwasm_set_multitap(0);
  // Two fighters and their charge auras can exceed the SNES scanline budget.
  // The original cartridge keeps its hardware limit of 34 fetched tiles.
  snes._s9xwasm_set_sprite_tiles_per_line(originalCartridge ? 34 : 128);
  const romPointer = snes._malloc(romBytes.length);
  if (!romPointer) throw new Error('Could not allocate cartridge memory.');
  let loaded;
  try {
    snes.HEAPU8.set(romBytes, romPointer);
    loaded = snes._s9xwasm_load_rom(romPointer, romBytes.length);
  } finally {
    snes._free(romPointer);
  }
  if (!loaded) throw new Error('Snes9x could not read this cartridge.');

  // The shim exposes the native Snes9x snapshot format. Find its WRAM block
  // once, then read the match gauges and scene from a single snapshot.
  let ramOffset;
  function nativeRam() {
    const snapshot = snes._s9xwasm_state_save();
    if (!snapshot) throw new Error('Could not inspect the current match.');
    if (ramOffset === undefined) {
      const length = snes._s9xwasm_state_size();
      const decode = new TextDecoder();
      // "#!s9xsnp:NNNN\n", then a series of "TAG:NNNNNN:" blocks.
      for (let offset = 14; offset + 11 <= length;) {
        const header = decode.decode(snes.HEAPU8.subarray(snapshot + offset, snapshot + offset + 11));
        const match = /^(.{3}):(\d{6}):$/.exec(header);
        if (!match) break;
        const size = Number(match[2]);
        offset += 11;
        if (offset + size > length) break;
        if (match[1] === 'RAM' && size === 131072) {
          ramOffset = offset;
          break;
        }
        offset += size;
      }
      if (ramOffset === undefined) throw new Error('Could not read the SNES work RAM.');
    }
    return new DataView(snes.HEAPU8.buffer, snapshot + ramOffset, 131072);
  }

  return {
    frameStatus(frame) {
      const ram = nativeRam();
      const scene = ram.getUint16(0x20, true);
      const step = ram.getUint16(0x22, true);
      const openingAction = actor => {
        const action = ram.getUint16(actor + 0x40, true);
        return action >= 0x17b && action <= 0x185;
      };
      return {
        frame,
        roundSpeech: scene === 0x0401 && (step === 0x0101 || step === 0x0201),
        // Both scripted entrances yield to the normal player actions on this beat.
        controlsLive: scene === 0x0401 && step === 0x1801 &&
          !openingAction(0x500) && !openingAction(0x600),
        // $32 is the cartridge's current presentation-script pointer. The
        // earlier flight fade shares the 4/5 substeps but runs at $BF:8F29.
        titleReady: ram.getUint16(0x20, true) === 0x0606 && ram.getUint16(0x22, true) === 0x0406 && ram.getUint16(0x32, true) !== 0x8f29,
        modeMenu: ram.getUint16(0x20, true) === 0x0606 && ram.getUint16(0x22, true) === 0x0506 && ram.getUint16(0x32, true) === 0x9494,
        p1HP: ram.getUint16(0x562, true),
        p2HP: ram.getUint16(0x662, true),
        // The native state machine enters character select after the result
        // illustration and its optional second page. Either player may skip it.
        nativeSelect: ram.getUint16(0x20, true) === 0x0104 && ram.getUint8(0x22) === 4
      };
    },
    atMatchIntroduction() {
      const ram = nativeRam();
      return ram.getUint16(0x20, true) === 0x0401 && ram.getUint16(0x22, true) === 1 &&
        ram.getUint16(0x32, true) === 0x8156;
    },
    health() {
      const {p1HP, p2HP} = this.frameStatus();
      return [p1HP, p2HP];
    },
    setCpuOpponent(first, second) {
      // The solo menu normally chooses the CPU via roulette. Before the
      // stage initializer runs, set the active and saved selection slots.
      const current = nativeRam();
      if (current.getUint8(0x500) !== first) throw Error('Could not select the requested fighter.');
      const bytes = this.snapshot();
      bytes[ramOffset + 0x600] = second;
      bytes[ramOffset + 0x1c25] = second;
      this.restore(bytes);
    },
    verifyLineup(team) {
      const ram = nativeRam();
      if (ram.getUint8(0x500) !== team[0] || ram.getUint8(0x600) !== team[1] ||
          ram.getUint16(0x562, true) !== 400 || ram.getUint16(0x662, true) !== 400) {
        throw Error('The cartridge could not initialize this match.');
      }
    },
    fps: snes._s9xwasm_framerate_micro() / 1000000,
    snapshot() {
      const length = snes._s9xwasm_state_size();
      const pointer = snes._s9xwasm_state_save();
      if (!pointer || !length) throw Error('Could not save this match.');
      return snes.HEAPU8.slice(pointer, pointer + length);
    },
    restore(bytes) {
      const pointer = snes._malloc(bytes.length);
      try {
        snes.HEAPU8.set(bytes, pointer);
        if (!snes._s9xwasm_state_load(pointer, bytes.length)) throw Error('Could not restore this match.');
      } finally {
        snes._free(pointer);
      }
    },
    advance(pad1, pad2, frames) {
      snes._s9xwasm_input(0, pad1);
      snes._s9xwasm_input(1, pad2);
      snes._s9xwasm_skip_render(1);
      for (let i = 0; i < frames; i++) snes._s9xwasm_exec();
      snes._s9xwasm_skip_render(0);
    },
    frame(pad1 = 0, pad2 = 0) {
      snes._s9xwasm_input(0, pad1);
      snes._s9xwasm_input(1, pad2);
      const samples = snes._s9xwasm_exec();
      const width = snes._s9xwasm_frame_width();
      const fullHeight = snes._s9xwasm_frame_height();
      const crop = fullHeight === 239 ? 7 : fullHeight === 478 ? 14 : 0;
      const height = crop ? (fullHeight === 239 ? 224 : 448) : fullHeight;
      const pixels = snes._s9xwasm_frame_rgba() + crop * width * 4;
      const audioStart = snes._s9xwasm_audio_ptr() >> 1;
      return {
        width, height,
        rgba: snes.HEAPU8.subarray(pixels, pixels + width * height * 4),
        audio: snes.HEAP16.subarray(audioStart, audioStart + samples)
      };
    }
  };
}
