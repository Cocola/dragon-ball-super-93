/* Replay the shipped V23 with two controlled pads and report native actions. */
'use strict';

const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const referenceHash = '489d57f493f16734ea69361bbb372a0b8f4648950a2974f071ca6be876c4b484';
const rounds = [[0, 5], [1, 2], [7, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20]];
const pad = { up: 16, left: 64, right: 128, kick: 1, punch: 2, ki: 256, flight: 512 };
const frameSamples = { idle: [12], forward: [6, 12, 18, 24], jump: [4, 12, 22, 32], jumpKick: [18], flight: [24, 36] };

function nativeRam(snapshot) {
  // Snes9x snapshots start with a 14-byte header, followed by tagged blocks.
  const bytes = Buffer.from(snapshot.buffer, snapshot.byteOffset, snapshot.byteLength);
  for (let offset = 14; offset + 11 <= bytes.length;) {
    const header = /^(.{3}):(\d{6}):$/.exec(bytes.toString('ascii', offset, offset + 11));
    if (!header) break;
    const length = Number(header[2]);
    offset += 11;
    if (offset + length > bytes.length) break;
    if (header[1] === 'RAM' && length === 131072) return bytes.subarray(offset, offset + length);
    offset += length;
  }
  throw new Error('SNES work RAM is missing from the snapshot');
}

function writeFrame(path, { width, height, rgba }) {
  // PPM needs no image package and preserves the native pixels.
  const rgb = Buffer.alloc(width * height * 3);
  for (let source = 0, target = 0; source < rgba.length; source += 4, target += 3) {
    rgb[target] = rgba[source];
    rgb[target + 1] = rgba[source + 1];
    rgb[target + 2] = rgba[source + 2];
  }
  writeFileSync(path, Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), rgb]));
}

function trace(core, start, port, input, length, name, capture) {
  core.restore(start);
  const actor = port === 0 ? 0x500 : 0x600;
  const actions = [];
  let healthLost = 0;
  let firstHit;
  const initialHealth = core.health()[port];
  for (let frame = 0; frame < length; frame++) {
    const masks = input(frame);
    const image = core.frame(...masks);
    assert.ok(image.width > 0 && image.height > 0 && image.rgba.length === image.width * image.height * 4);
    const ram = nativeRam(core.snapshot());
    const action = ram.readUInt16LE(actor + 0x40);
    if (actions.at(-1)?.action !== action) actions.push({ frame, action });
    const damage = initialHealth - ram.readUInt16LE(actor + 0x62);
    if (firstHit === undefined && damage > 0) firstHit = frame;
    const recoilSample = name === 'incoming' && firstHit !== undefined && [0, 4, 8].includes(frame - firstHit);
    if (capture && (frameSamples[name]?.includes(frame) || recoilSample)) {
      writeFrame(join(capture.dir, `${capture.fighter}-p${port + 1}-${name}-${frame}.ppm`), image);
    }
    healthLost = Math.max(healthLost, damage);
  }
  return { actions, healthLost };
}

function samplePort(core, start, port, capture) {
  const toward = port === 0 ? pad.right : pad.left;
  const away = port === 0 ? pad.left : pad.right;
  const own = mask => port === 0 ? [mask, 0] : [0, mask];
  const opponent = mask => port === 0 ? [0, mask] : [mask, 0];
  const run = (name, input, length) => trace(core, start, port, input, length, name, capture);
  return {
    idle: run('idle', () => own(0), 24),
    forward: run('forward', () => own(toward), 35),
    backward: run('backward', () => own(away), 25),
    jump: run('jump', frame => own(frame < 4 ? pad.up : 0), 85),
    jumpKick: run('jumpKick', frame => own(frame < 4 ? pad.up : frame === 12 ? pad.kick : 0), 85),
    flight: run('flight', frame => {
      if (frame < 4) return own(pad.up);
      if (frame >= 16 && frame < 20) return own(pad.flight);
      return own(frame >= 30 && frame < 44 ? toward : 0);
    }, 85),
    incoming: run('incoming', frame => {
      if (frame < 55) return opponent(port === 0 ? pad.left : pad.right);
      return opponent(frame % 20 < 3 ? pad.punch | pad.ki : 0);
    }, 140),
  };
}

async function main() {
  const [file, ...flags] = process.argv.slice(2);
  assert.ok(file && flags.every(flag => flag === '--pair' || flag.startsWith('--frames=')),
    'Usage: node tools/sprites/audit-v23-motion.cjs index.html [--pair] [--frames=directory]');
  const frameDir = flags.find(flag => flag.startsWith('--frames='))?.slice('--frames='.length);
  const html = readFileSync(file, 'utf8');
  const sha256 = createHash('sha256').update(html).digest('hex');
  assert.equal(sha256, referenceHash, 'Expected the original extracted V23 index.html');
  const scripts = [...html.matchAll(/<script[^>]*>(.*?)<\/script>/gs)].map(match => match[1]);
  const location = { href: 'http://localhost/' };
  const browser = vm.createContext({
    window: { crypto: webcrypto }, crypto: webcrypto, location, document: { baseURI: location.href },
    URL, TextDecoder, TextEncoder, Uint8Array, Uint32Array, DataView, ArrayBuffer, atob,
    fetch: url => {
      assert.match(url, /^data:/, 'Replay should only read embedded resources');
      return fetch(url);
    },
  });
  for (const index of [0, 3, 4, 6, 7, 8, 9]) new vm.Script(scripts[index]).runInContext(browser);
  const loadEngine = vm.compileFunction(`${scripts[1]}\nreturn createSnes9xModule;`, ['require', '__dirname']);
  const createSnes9xModule = loadEngine(require, __dirname);
  const log = line => process.stderr.write(`${line}\n`);
  const makeCore = vm.compileFunction(`return (${scripts[2]});`, ['createSnes9xModule'])(
    config => createSnes9xModule({ ...config, print: log, printErr: log })
  );
  const player = browser.window;
  const asset = async name => Buffer.from(await (await browser.fetch(player.duelAsset(name))).arrayBuffer());
  const wasm = await WebAssembly.compile(await asset('engine/snes9x.wasm'));
  const coverage = await player.HdDuelArt.coverage();
  const fighters = new Map(coverage.fighters.map(fighter => [fighter.id, fighter]));
  const matches = [];
  const requested = flags.includes('--pair') ? [rounds[0]] : rounds;
  if (frameDir) mkdirSync(frameDir, { recursive: true });

  for (const pair of requested) {
    for (const publicTeam of [pair, [...pair].reverse()]) {
      const arena = pair === rounds[0] ? 'earth' : 'super';
      const resolved = player.DuelRoster.resolve(publicTeam);
      assert.ok(resolved.keys.every(key => coverage.slots[key]), 'Missing HD patch for a resolved slot');
      const base = await player.loadDuelCart(arena);
      const roster = await player.DuelRoster.apply(base, resolved);
      const art = await player.HdDuelArt.apply(roster, resolved);
      const native = await player.NativeDuelVoices.apply(art, publicTeam, resolved.team);
      const core = await makeCore(wasm, native, 32000);
      // Some arenas have an embedded menu checkpoint. Otherwise use cold boot.
      const menuSpec = player.DuelRelease.menus[arena];
      if (menuSpec) {
        const packed = await asset(`cartridges/${menuSpec.file}`);
        const count = packed.readUInt32LE(0);
        const menu = Buffer.from(packed.subarray(4 + count * 12));
        for (let i = 0; i < count; i++) {
          const record = 4 + 12 * i;
          const from = packed.readUInt32LE(record + 4);
          const size = packed.readUInt32LE(record + 8);
          menu.set(base.subarray(from, from + size), packed.readUInt32LE(record));
        }
        core.restore(menu);
      } else {
        for (const step of browser.modeMenuInputs()) core.advance(...step);
      }
      for (const step of [...browser.selectionInputs('versus', resolved.team), ...browser.stageInputs()]) {
        core.advance(...step);
      }
      core.verifyLineup(resolved.team);
      assert.ok(core.frameStatus().controlsLive, `Controls are not live for ${publicTeam.join(' vs ')}`);
      const start = core.snapshot();
      const traces = publicTeam.map((id, port) => {
        const fighter = fighters.get(id).slug;
        const motions = samplePort(core, start, port, frameDir && { dir: frameDir, fighter });
        return { fighter, port: port + 1, motions };
      });
      matches.push({ arena, traces });
    }
  }
  console.log(JSON.stringify({ htmlSha256: sha256, matches }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
