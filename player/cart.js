/* Verify and retain each locally emulated cartridge when it is first requested. */
(() => {
  'use strict';
  const baseURL = new URL('./cartridges/', document.currentScript?.src || document.baseURI);
  const cartridges = window.DuelRelease.cartridges;
  const asset = window.duelAsset;
  if (asset && window.DuelRelease.fighterArt) {
    window.duelAsset = path => {
      const url = asset(path);
      const versionedAsset = path === 'engine/duel-core.js' ||
        (path.startsWith('assets/') && (path.endsWith('.pack') || path.endsWith('.png')));
      if (versionedAsset && /^https?:/.test(url)) {
        const versioned = new URL(url);
        versioned.searchParams.set('art', window.DuelRelease.fighterArt);
        return versioned.href;
      }
      return url;
    };
  }
  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) {
      value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    }
    return value;
  });

  async function get(spec) {
    if (spec.local) return window.Dbs93Source.read();
    const url = window.duelAsset?.('cartridges/' + spec.file) || new URL(spec.file, baseURL);
    const response = await fetch(url, { credentials: 'same-origin' });
    if (!response.ok) throw new Error('Could not load the game data. Please try again.');
    return new Uint8Array(await response.arrayBuffer());
  }

  async function verify(image, spec) {
    let crc = 0xffffffff;
    for (const byte of image) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    if (image.length !== spec.size || (~crc >>> 0) !== spec.crc) {
      throw new Error('The game data could not be verified.');
    }
    if (window.crypto?.subtle) {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', image));
      const hex = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('');
      if (hex !== spec.sha) throw new Error('The cartridge fingerprint did not match.');
    }
    return image;
  }

  function applyDelta(cartridge, patch) {
    const end = patch.length - 3;
    if (end < 5 || String.fromCharCode(...patch.subarray(0, 5)) !== 'PATCH'
        || String.fromCharCode(...patch.subarray(end)) !== 'EOF') {
      throw new Error('The arena data could not be verified.');
    }
    const result = cartridge.slice();
    let at = 5;
    while (at < end) {
      if (at + 5 > end) throw new Error('Incomplete arena data.');
      const offset = (patch[at] << 16) | (patch[at + 1] << 8) | patch[at + 2];
      const size = (patch[at + 3] << 8) | patch[at + 4];
      at += 5;
      if (!size || offset + size > result.length || at + size > end) {
        throw new Error('Invalid arena data.');
      }
      result.set(patch.subarray(at, at + size), offset);
      at += size;
    }
    return result;
  }

  const ready = new Map();
  function loadDuelCart(bank) {
    if (!Object.hasOwn(cartridges, bank)) return Promise.reject(Error('Unknown cartridge.'));
    if (!ready.has(bank)) {
      const spec = cartridges[bank];
      const request = spec.base
        ? Promise.all([loadDuelCart(spec.base), get(spec)]).then(([base, delta]) => applyDelta(base, delta))
        : get(spec);
      ready.set(bank, request.then(image => verify(image, spec)).catch(error => {
        ready.delete(bank);
        throw error;
      }));
    }
    return ready.get(bank);
  }
  window.loadDuelCart = loadDuelCart;
})();
