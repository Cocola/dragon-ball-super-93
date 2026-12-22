    // Extend the native inverse lookup after both banks are installed.
    // The existing maximum depends on the opponent (e.g. Broly or Frieza).
    if (entries.some(entry => entry.motion)) {
      if (output[0x14f462] !== 0xc9 || ![0x79, 0x7b, 0x7f].includes(output[0x14f463])) {
        throw Error('Unexpected movement table.');
      }
      output[0x14f463] = 0x80;
    }
    // Retain the native walk helper and relocate both of its returns.
    const heads = new Map();
    for (const {motion} of entries) {
      if (!motion) continue;
      for (const [site, address, offset, body] of motion.routes) {
        if (!heads.has(site)) {
          if (output[site + 7] !== 0x5c) throw Error('Unexpected walk dispatcher.');
          const walk = output.slice(site + 7, site + 11);
          const helper = (walk[3] & 127) * 32768 + (walk[2] & 127) * 256 + walk[1];
          for (const delta of [0, 4]) {
            const target = helper + 24 + delta;
            if (output[target - 1] !== 0x5c ||
                output[target] !== ((site + 12 + delta) & 255)) {
              throw Error('Unexpected walk return.');
            }
            const word = body[0] + body[1] * 256 + delta;
            output.set([word & 255, word >>> 8, body[2]], target);
          }
          output.set([0xf0, 8, 0x89, 8, 0xf0, 25, 0x5c, ...address, ...walk], site + 5);
        } else {
          const fallback = ((address[2] & 127) * 32768 + (address[1] & 127) * 256 + address[0]) + offset;
          output.set(heads.get(site), fallback);
          output.set(address, site + 12);
        }
        heads.set(site, address);
      }
    }
