/* Replay the shipped V23 with two controlled pads and report native actions. */
'use strict';

const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const reference = 'afc519e4c708c079519b468da3950132335e8155e4f040df83c85df62f932f62';
const release = 'c31d9ae8f86e0ad5cc6d6db69cad2d0266d0dccf64631b229f9b477cf203351e';
const rounds = [[0, 5], [1, 2], [7, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20]];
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

const captures = {
  walk: [4, 9, 15, 26], retreat: [4, 9, 15, 23], charge: [22],
  jump: [5, 9, 23, 45], forwardJump: [12, 24, 45, 54], backJump: [12, 24, 45, 54],
  airKick: [21], airPunch: [21], flight: [54, 118], special: [540, 640],
};

function inputs(port) {
  const forward = port ? 64 : 128;
  const back = port ? 128 : 64;
  const dash = port ? 1024 : 2048;
  const jump = dir => [[16 | dir, 5], [0, 68]];
  const air = button => [[16, 4], [0, 8], [button, 2], [0, 60]];
  const tests = {
    neutral: [[0, 50]], walk: [[forward, 36]], retreat: [[back, 36]],
    jump: jump(0), forwardJump: jump(forward), backJump: jump(back),
    charge: [[3, 80]], crouch: [[32, 24]],
    punch: [[2, 3], [0, 35]], kick: [[1, 3], [0, 45]], ki: [[256, 3], [0, 60]],
    lowPunch: [[32, 6], [34, 3], [32, 32]], lowKick: [[32, 6], [33, 3], [32, 32]],
    lowKi: [[32, 6], [288, 3], [32, 45]],
    airPunch: air(2), airKick: air(1), airKi: air(256),
    dash: [[dash, 22], [0, 32]], backdash: [[3072-dash, 22], [0, 32]],
    dashPunch: [[dash, 10], [dash|2, 3], [0, 36]], dashKick: [[dash, 10], [dash|1, 3], [0, 36]],
    flight: [[512, 4], [0, 90], [forward, 28], [back, 28]],
    hit: [[0, 55, back], [0, 3, 258], [0, 55]],
    block: [[0, 55, back], [back, 3, 2], [back, 40]],
  };
  if (process.env.SPECIAL) {
    tests.special = [[3072-dash, 60], [0, 20], [3, 356], [0, 55],
      ...[32, 32|back, back, forward, forward|256].map(mask => [mask, 3]), [0, 915]];
  }
  return tests;
}

function record(core, port, name, steps, capture) {
  const state = createHash('sha256');
  const video = createHash('sha256');
  const changes = [];
  let frame = 0;
  let previous;
  for (const [self, count, other = 0] of steps) {
    for (let i = 0; i < count; i++, frame++) {
      const image = port ? core.frame(other, self) : core.frame(self, other);
      const ram = core.inspect();
      for (const base of [0x500, 0x600]) {
        // Position, physical pose, action, life and power on both sides.
        for (const [offset, length] of [[3, 2], [7, 2], [10, 1], [64, 2], [98, 4]]) {
          state.update(new Uint8Array(ram.buffer, ram.byteOffset + base + offset, length));
        }
      }
      const actor = port ? 0x600 : 0x500;
      const code = [ram.getUint16(actor + 64, true), ram.getUint8(actor + 10), ram.getUint8(actor + 11)];
      if (previous !== code.join('/')) {
        changes.push([frame, ...code]);
        previous = code.join('/');
      }
      video.update(image.rgba);
      if (capture && captures[name]?.includes(frame)) writeFrame(capture + '-' + name + '-' + frame + '.ppm', image);
    }
  }
  return { changes, state: state.digest('hex'), video: video.digest('hex') };
}

function checkRoutes(fighter, motions) {
  const has = (name, physical, display) => assert.ok(
    motions[name].changes.some(([, , p, d]) => p === physical && d === display),
    `${fighter} ${name} expected ${physical}/${display}`);
  if (fighter === 'ui') {
    for (const [p, d] of [[10, 122], [11, 123], [9, 124]]) {
      has('backJump', p, d);
      has('forwardJump', p, p);
    }
    has('charge', 74, 74);
    if (motions.special) has('special', 75, 75);
  }
  if (fighter === 'beerus') {
    for (const name of ['forwardJump', 'backJump']) {
      has(name, 9, 125);
      has(name, 10, 127);
    }
    for (const name of ['walk', 'retreat']) {
      for (const code of [120, 3, 4, 5]) has(name, code === 120 ? 2 : code, code);
    }
    for (const code of [7, 8, 11]) has('jump', code, code);
  }
}

async function main() {
  const [file, ...flags] = process.argv.slice(2);
  assert.ok(file && flags.every(flag => flag === '--pair' || flag.startsWith('--frames=')),
    'Usage: node tools/sprites/verify-motion.cjs index.html [--pair] [--frames=directory]');
  const frameDir = flags.find(flag => flag.startsWith('--frames='))?.slice('--frames='.length);
  const html = readFileSync(file, 'utf8');
  const sha256 = createHash('sha256').update(html).digest('hex');
  assert.ok([reference, release].includes(sha256), 'Extract a verified motion-2 or motion-3 index.html');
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
  const bridge = scripts[2].replace('    health() {', '    inspect: nativeRam, health() {');
  const makeCore = vm.compileFunction(`return (${bridge});`, ['createSnes9xModule'])(
    config => createSnes9xModule({ ...config, print: log, printErr: log })
  );
  const player = browser.window;
  const asset = async name => Buffer.from(await (await browser.fetch(player.duelAsset(name))).arrayBuffer());
  const wasm = await WebAssembly.compile(await asset('engine/snes9x.wasm'));
  const coverage = await player.HdDuelArt.coverage();
  const fighters = new Map(coverage.fighters.map(fighter => [fighter.id, fighter]));
  const matches = [];
  if (process.env.COMPOSE_ALL) {
    const base = await player.loadDuelCart('super');
    for (const a of fighters.keys()) for (const b of fighters.keys()) {
      const resolved = player.DuelRoster.resolve([a, b]);
      await player.HdDuelArt.apply(await player.DuelRoster.apply(base, resolved), resolved);
    }
  }
  const requested = process.env.MIXED ? [[5, 16], [0, 17], [0, 2], [5, 13], [5, 10], [0, 13]]
    : flags.includes('--pair') ? [rounds[0]] : rounds;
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
      for (const step of [...browser.selectionInputs('versus', resolved.team), ...browser.roundEntryInputs()]) {
        core.advance(...step);
      }
      const intro = [];
      for (let t = 0; t < 650; t++) {
        const image = core.frame(0, 0);
        const ram = core.inspect();
        const ui = publicTeam.indexOf(0);
        if (ui === -1) continue;
        const actor = ui ? 0x600 : 0x500;
        if (ram.getUint16(actor + 64, true) === 379 && ram.getUint8(actor + 10) === 75) {
          const display = ram.getUint8(actor + 11);
          assert.equal(display, sha256 === release ? 121 : 75);
          intro.push(t);
          if (frameDir && intro.length === 6) writeFrame(join(frameDir, 'intro-p' + (ui + 1) + '.ppm'), image);
        }
      }
      if (publicTeam.includes(0)) assert.equal(intro.length, 18, 'Goku UI intro ' + publicTeam);
      core.verifyLineup(resolved.team);
      assert.ok(core.frameStatus().controlsLive, `Controls are not live for ${publicTeam.join(' vs ')}`);
      const start = core.snapshot();
      const traces = publicTeam.map((id, port) => {
        const fighter = fighters.get(id).slug;
        const motions = {};
        for (const [name, steps] of Object.entries(inputs(port))) {
          core.restore(start);
          const prefix = frameDir && join(frameDir, fighter + '-p' + (port + 1));
          motions[name] = record(core, port, name, steps, prefix);
        }
        if (sha256 === release) checkRoutes(fighter, motions);
        return { fighter, port: port + 1, motions };
      });
      matches.push({ arena, traces });
      core.close?.();
    }
  }
  console.log(JSON.stringify({ htmlSha256: sha256, matches }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
