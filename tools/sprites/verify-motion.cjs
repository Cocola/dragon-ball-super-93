/* Replay the shipped V23 with two controlled pads and report native actions. */
'use strict';

const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const reference = 'afc519e4c708c079519b468da3950132335e8155e4f040df83c85df62f932f62';
const release = 'c31d9ae8f86e0ad5cc6d6db69cad2d0266d0dccf64631b229f9b477cf203351e';
const rosterRelease = '719648b394711a67df27d545a13c939745ff1f8c82d0a88c322c4a2683f835e2';
const retreatRelease = 'a6eae480d8d7622b6e6b1778909f834c43453b5dadf22d367d59a362a83c1c7e';
const egoRelease = '79551aa6535f9f46a8dc53343b2aa98990deac14aaae8be4a2fdd8cd2abcc4fd';
const reviewRelease = '44b93df304766125f7b825371beee5e1973ebbd3f45a3637bb1e1da7fdd8ae18';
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
  centeredDash: [20, 21, 22], neutral: [12, 24], crouch: [10], dashPunch: [19], light: [777, 780, 813, 852], backdash: [4, 12, 22, 25], dash: [4, 12, 23, 24], lowKick: [13], punch: [7],
  airborne: [180, 218, 236, 280, 332], diveContact: [108, 121], pointBlankKick: [100, 106], hover: [120, 166, 204, 260, 390], hit: [84, 105], kick: [6, 10, 16], lowBlock: [77, 88], block: [70], flyAttack: [425],
  walk: [4, 9, 15, 26], retreat: [4, 9, 15, 23], charge: [22], upnormal: [901], upheavy: [967],
  downnormal: [901], downheavy: [967], follow: [471, 473, 485, 490, 493],
  jump: [5, 9, 23, 45], forwardJump: [9, 10, 12, 24, 45, 54], backJump: [9, 10, 12, 24, 45, 54],
  airKick: [21], airPunch: [21], flight: [54, 118], special: [540, 640],
};

function inputs(port, fighter) {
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
  // A wide fighter can clip the edge on the initial dash or overlap the
  // second actor on landing. Step toward the center before the same input.
  if (process.env.CENTERED_DASH) tests.centeredDash = [[forward, 12], [0, 5], ...tests.dash];
  if (process.env.RETREAT) {
    return Object.fromEntries(['backdash', 'forwardJump', 'backJump', 'charge', 'walk', 'retreat', 'jump']
      .map(name => [name, tests[name]]));
  }
  if (process.env.SPECIAL) {
    tests.special = [[3072-dash, 60], [0, 20], [3, 356], [0, 55],
      ...[32, 32|back, back, forward, forward|256].map(mask => [mask, 3]), [0, 915]];
  }
  if (process.env.ROSTER || process.env.PROJECTILES) {
    const sequence = masks => masks.map(mask => [mask, 3]);
    const charged = [[3072-dash, 60], [0, 20], [3, 356], [0, 55]];
    const approach = [[3, 310], [0, 30], [forward, 54], [0, 4]];
    Object.assign(tests, {
      closePunch: [[forward, 55], [2, 4], [0, 38]],
      closeKick: [[forward, 55], [1, 4], [0, 48]],
      lowBlock: [[0, 55, back], [32|back, 8, 32], [32|back, 4, 33], [32|back, 42]],
      highHit: [[0, 55, back], [0, 4, 1], [0, 88]],
      lowHit: [[0, 55, back], [0, 8, 32], [0, 4, 33], [0, 115]],
      rush: [[dash, 10], [dash|2, 3], [0, 170]],
      chain: [[3, 310], [0, 30], [dash, 10], [dash|2, 3], ...Array(12).fill([[1, 2], [0, 2]]).flat(), [0, 320]],
      meteor: [...approach, ...sequence([forward, back, 32, 16, 16|(fighter === 'blue' ? 2 : 1)]), [0, 370]],
      flyAttack: [[512, 4], [0, 144], [2, 3], [0, 45], [1, 3], [0, 50], [256, 3], [0, 75], [512, 5], [0, 110]],
      light: [...charged, ...sequence([back, back|32, 32, 32|forward, forward, forward|256]), [0, 915]],
      special: [...charged, ...sequence([32, 32|back, back, forward, forward|256]), [0, 915]],
    });
  }
  if (process.env.PROJECTILES) return { light: tests.light, special: tests.special };
  if (process.env.FINISH) {
    const longFight = ['jiren', 'golden-frieza', 'moro', 'broly'].includes(fighter);
    const strikes = longFight ? [[forward, 30], [2, 4], [0, 24], [forward, 12], [1, 4], [0, 26]]
      : [[forward, 23], [1, 4], [0, 16]];
    return {
      airborne: [[3072-dash, 60], [0, 20], [512, 4], [0, 125], [forward, 42], [back, 44],
        [0, 14], [256, 4], [0, 90], [512, 4], [0, 120]],
      diveContact: [[forward, 80, back], [16, 5], [0, 7], [forward, 3], [forward|32, 3], [33, 3], [0, 130]],
      finish: [[forward, 94, back], ...Array(longFight ? 52 : 70).fill(strikes).flat(), [0, 930]],
    };
  }
  if (process.env.EXTENDED) {
    const near = [[forward, 92, back], [0, 3]];
    const moves = {
      pointBlankPunch: [...near, [2, 4], [0, 46]],
      pointBlankKick: [...near, [1, 4], [0, 46]],
      risingKick: [[forward, 48], [0, 10, 16], [1, 3], [0, 55]],
      hover: [[0, 16], [512, 5], [0, 126], [forward, 36], [back, 36], [0, 10],
        [256, 3], [0, 95], [512, 4], [0, 90]],
      dive: [[forward, 50], [16, 5], [0, 8], [forward, 3], [forward|32, 3], [33, 3], [0, 100]],
      follow: [[3, 300], [0, 35], [forward, 37], [0, 5], [dash, 9], [dash|2, 3],
        ...Array(14).fill([[1, 2], [0, 2]]).flat(), [0, 240]],
    };
    for (const [direction, flight] of [['up', [0, 4, 512]], ['down', [512, 4]]]) {
      for (const [name, keys] of [['normal', [back, back|32, 32, 32|forward, forward, forward|256]],
          ['heavy', [32, 32|back, back, forward, forward|256]]]) {
        moves[direction + name] = [[3072-dash, 60], [0, 20], flight, [0, 120], [3, 356],
          [0, 55], ...keys.map(mask => [mask, 3]), [0, 900]];
      }
    }
    moves.exhaustion = [[3072-dash, 60], [0, 20],
      ...[32, 32|back, back, forward, forward|256].map(mask => [mask, 3]), [0, 950]];
    return moves;
  }
  return tests;
}

function record(core, port, name, steps, capture) {
  const state = createHash('sha256');
  const video = createHash('sha256');
  const changes = [];
  let frame = 0;
  let previous;
  const damage = [];
  let health;
  let knockout;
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
      const remaining = ram.getUint16((port ? 0x500 : 0x600) + 98, true);
      if (remaining < health) damage.push([frame, health - remaining]);
      if (remaining === 0 && health > 0 && knockout == null) knockout = frame;
      if (capture && knockout != null && [45, 445, 675].includes(frame - knockout)) {
        writeFrame(capture + '-' + name + '-ko' + (frame - knockout) + '.ppm', image);
      }
      health = remaining;
      const code = [ram.getUint16(actor + 64, true), ram.getUint8(actor + 10), ram.getUint8(actor + 11)];
      if (previous !== code.join('/')) {
        changes.push([frame, ...code]);
        previous = code.join('/');
      }
      if (!process.env.EXTENDED || frame % 12 === 0) video.update(image.rgba);
      if (capture && captures[name]?.includes(frame)) writeFrame(capture + '-' + name + '-' + frame + '.ppm', image);
    }
  }
  return { changes, damage, knockout, state: state.digest('hex'), video: video.digest('hex') };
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
  assert.ok([reference, release, rosterRelease, retreatRelease, egoRelease, reviewRelease].includes(sha256), 'Extract a verified V23 motion index.html');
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
  const cross = [[7, 14], [14, 14], [16, 16], [2, 17], [5, 15], [10, 15], [13, 10], [17, 16]];
  const requested = process.env.CROSS ? cross : process.env.MIXED ? [[5, 16], [0, 17], [0, 2], [5, 13], [5, 10], [0, 13]]
    : flags.includes('--pair') ? [rounds[0]] : rounds;
  if (frameDir) mkdirSync(frameDir, { recursive: true });

  for (const [index, pair] of requested.entries()) {
    if (process.env.ROUND && !process.env.ROUND.split(',').includes(String(index))) continue;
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
      const opening = [[], []];
      for (let t = 0; t < 650; t++) {
        const image = core.frame(0, 0);
        const ram = core.inspect();
        for (const [port, actor] of [[0, 0x500], [1, 0x600]]) {
          const key = [ram.getUint16(actor + 64, true), ram.getUint8(actor + 10), ram.getUint8(actor + 11)];
          if (opening[port].at(-1)?.slice(1).join() !== key.join()) opening[port].push([t, ...key]);
        }
        const ui = publicTeam.indexOf(0);
        if (ui === -1) continue;
        const actor = ui ? 0x600 : 0x500;
        if (ram.getUint16(actor + 64, true) === 379 && ram.getUint8(actor + 10) === 75) {
          const display = ram.getUint8(actor + 11);
          assert.equal(display, sha256 !== reference ? 121 : 75);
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
        for (const [name, steps] of Object.entries(inputs(port, fighter))) {
          core.restore(start);
          const prefix = frameDir && join(frameDir, fighter + '-p' + (port + 1));
          motions[name] = record(core, port, name, steps, prefix);
        }
        if (sha256 !== reference && !process.env.EXTENDED && !process.env.PROJECTILES && !process.env.FINISH) checkRoutes(fighter, motions);
        return { fighter, port: port + 1, opening: opening[port], motions };
      });
      matches.push({ arena, traces });
      core.close?.();
    }
  }
  console.log(JSON.stringify({ htmlSha256: sha256, matches }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
