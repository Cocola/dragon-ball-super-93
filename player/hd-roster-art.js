/* The optional HD combat page calls this after its normal native roster composition. */
(() => {
  const script = document.currentScript?.src || location.href;
  const patchCache = new Map();
  let manifestPromise;

  function resource(file) {
    const url = window.duelAsset?.(file) || new URL(file, script);
    const revision = window.DuelRoster?.revision || window.DuelRelease?.fighterArt;
    if (file === 'assets/hd-combat.json' && revision && /^https?:/.test(url)) {
      // These patches are verified against the native sprites already loaded.
      const pinned = new URL(url);
      pinned.searchParams.set('art', revision);
      return pinned.href;
    }
    return url;
  }

  async function response(file, options) {
    const result = await fetch(resource(file), options);
    if (!result.ok) throw new Error('The HD combat artwork could not be loaded.');
    return result;
  }

  function coverage() {
    if (!manifestPromise) {
      manifestPromise = response('assets/hd-combat.json', {cache: 'no-cache'}).then(r => r.json()).then(data => {
        if (data.version !== 1 || !Array.isArray(data.fighters) || !data.slots) {
          throw new Error('The HD combat catalogue could not be read.');
        }
        return data;
      }).catch(error => {
        manifestPromise = undefined;
        throw error;
      });
    }
    return manifestPromise;
  }

  function patch(entry) {
    if (!patchCache.has(entry.sha256)) {
      patchCache.set(entry.sha256, (async () => {
        const bytes = new Uint8Array(await (await response(entry.url)).arrayBuffer());
        if (bytes.length !== entry.bytes) throw new Error('The HD fighter is incomplete.');
        if (window.crypto?.subtle) {
          const digest = new Uint8Array(await window.crypto.subtle.digest('SHA-256', bytes));
          const hex = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
          if (hex !== entry.sha256) throw new Error('The HD fighter artwork could not be verified.');
        }
        return bytes;
      })().catch(error => {
        patchCache.delete(entry.sha256);
        throw error;
      }));
    }
    return patchCache.get(entry.sha256);
  }

  function install(output, original, bytes) {
    if (bytes.length < 4 || bytes[0] !== 68 || bytes[1] !== 72 || bytes[2] !== 68 || bytes[3] !== 1) {
      throw new Error('Unknown HD fighter record.');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let cursor = 4; cursor < bytes.length;) {
      if (cursor + 7 > bytes.length) throw new Error('Incomplete HD fighter record.');
      const address = view.getUint32(cursor, true);
      const size = view.getUint16(cursor + 4, true);
      const guarded = bytes[cursor + 6];
      cursor += 7;
      if (!size || guarded > 1 || address + size > output.length ||
          cursor + size * (1 + guarded) > bytes.length) throw new Error('Invalid HD fighter record.');
      for (let i = 0; i < size; i++) {
        const expected = guarded ? bytes[cursor + i] : 0;
        const next = bytes[cursor + guarded * size + i];
        if (original[address + i] !== expected ||
            (output[address + i] !== expected && output[address + i] !== next)) {
          throw new Error('Incompatible HD combat cartridge.');
        }
      }
      cursor += guarded * size;
      output.set(bytes.subarray(cursor, cursor + size), address);
      cursor += size;
    }
  }

  async function apply(rom, resolved) {
    const manifest = await coverage();
    const entries = [...new Set(resolved.keys)].map(key => manifest.slots[key]).filter(Boolean);
    if (!entries.length) return rom;
    if (rom.length !== 0x400000) throw new Error('The native game must finish loading first.');
    const data = await Promise.all(entries.map(patch));
    const output = new Uint8Array(rom);
    for (const bytes of data) install(output, rom, bytes);
    output.set([255, 255, 0, 0], 0x7fdc);
    let sum = 0;
    for (const byte of output) sum += byte;
    const header = new DataView(output.buffer);
    header.setUint16(0x7fdc, (sum & 65535) ^ 65535, true);
    header.setUint16(0x7fde, sum & 65535, true);
    return output;
  }

  window.HdDuelArt = {apply, coverage};
})();
