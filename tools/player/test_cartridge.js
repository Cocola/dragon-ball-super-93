/* Exercise cartridge startup with synthetic bytes, without a commercial ROM. */
'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash, webcrypto } = require('node:crypto');
const vm = require('node:vm');
const code = readFileSync(require.resolve('./player-source/cartridge.js'), 'utf8');
const fixture = new TextEncoder().encode('synthetic cartridge fixture');
const sha = createHash('sha256').update(fixture).digest('hex');

function player({ saved, unavailable = false, remember = false } = {}) {
  const nodes = new Map();
  const state = { boots: 0, scripts: 0, writes: 0, deletes: 0, saved };
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {
      hidden: false, disabled: false, checked: id === 'remember-rom' && remember,
      textContent: id === 'player-scripts' ? '["runtime.js"]' : '', value: '',
      events: {}, setAttribute() {}, removeAttribute() {}, focus() {},
      addEventListener(type, fn) { this.events[type] = fn; },
      click() { if (id === 'power-on') state.boots++; },
    });
    return nodes.get(id);
  }
  const db = {
    transaction() {
      const tx = {};
      tx.objectStore = () => Object.fromEntries(['count', 'get', 'put', 'delete'].map(method => [method, data => {
        const request = {};
        if (method === 'count') request.result = state.saved ? 1 : 0;
        if (method === 'get') request.result = state.saved;
        if (method === 'put') { state.saved = data; state.writes++; }
        if (method === 'delete') { state.saved = undefined; state.deletes++; }
        setImmediate(() => tx.oncomplete());
        return request;
      }]));
      return tx;
    },
  };
  const body = { dataset: {}, append(tag) { state.scripts++; setImmediate(() => tag.onload()); } };
  const context = {
    window: { DuelRelease: { cartridges: { classic: { size: fixture.length, sha } } }, crypto: webcrypto, location: { reload() {} } },
    document: { getElementById: node, body, createElement: () => ({}) },
    indexedDB: { open() {
      const request = { result: db, error: new Error('Storage unavailable') };
      setImmediate(() => unavailable ? request.onerror() : request.onsuccess());
      return request;
    } },
    matchMedia: () => ({ matches: false }), crypto: webcrypto,
    Uint8Array, ArrayBuffer, Blob,
  };
  vm.runInNewContext(code, context);
  return { state, node, body, context };
}

async function waitFor(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.fail('Cartridge startup did not settle');
}

(async () => {
  const returning = player({ saved: fixture.slice().buffer });
  await waitFor(() => returning.state.boots === 1);
  assert.equal(returning.body.dataset.cartridge, 'ready');
  assert.equal(returning.state.writes, 0);
  assert.equal(returning.state.scripts, 1);

  const firstVisit = player({ remember: true });
  await waitFor(() => firstVisit.node('use-saved').hidden);
  assert.equal(firstVisit.state.boots, 0);
  firstVisit.node('choose-rom').files = [new Blob([fixture])];
  firstVisit.node('choose-rom').events.change();
  await waitFor(() => firstVisit.state.boots === 1);
  assert.equal(firstVisit.state.writes, 1);

  const corrupt = player({ saved: new Uint8Array(fixture.length).buffer });
  await waitFor(() => corrupt.state.deletes === 1 && !corrupt.node('choose-rom').disabled);
  assert.equal(corrupt.state.boots, 0);
  assert.equal(corrupt.state.scripts, 0);

  const blocked = player({ unavailable: true });
  await waitFor(() => blocked.node('remember-rom').disabled);
  assert.equal(blocked.state.boots, 0);
  assert.equal(blocked.node('choose-rom').disabled, false);
  console.log('Saved auto-start, first file startup, corrupt storage and unavailable storage passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
