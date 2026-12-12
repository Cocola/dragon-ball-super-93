/* The console receives memory from the local file picker. A persisted copy is opt-in. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const fileInput = byId('choose-rom');
  const remember = byId('remember-rom');
  const status = byId('cartridge-status');
  const savedButton = byId('use-saved');
  const forgetButton = byId('forget-saved');
  const ejectButton = byId('eject-rom');
  const spec = window.DuelRelease.cartridges.classic;
  const scripts = JSON.parse(byId('player-scripts').textContent);
  // Mobile Files providers may not register an SNES type identifier. The
  // cartridge's size and hash below remain the authoritative format check.
  if (matchMedia('(pointer:coarse)').matches) fileInput.removeAttribute('accept');
  let activeImage;
  let stored = false;
  let loading = false;
  let canRemember = true;
  let database;

  function setStored(value) {
    stored = value;
    savedButton.hidden = !value;
    forgetButton.hidden = !value;
    byId('remember-row').hidden = value || !canRemember;
    ejectButton.textContent = value ? 'Forget cartridge and exit' : 'Eject cartridge';
  }

  function setBusy(value) {
    loading = value;
    for (const control of [fileInput, remember, savedButton, forgetButton]) control.disabled = value;
    remember.disabled = value || !canRemember;
    byId('cartridge-gate').setAttribute('aria-busy', String(value));
  }

  function openDatabase() {
    if (database) return database;
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('dbs93-cartridge', 1);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Device storage is in use by another tab.'));
      };
      request.onupgradeneeded = () => request.result.createObjectStore('cartridges');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => { db.close(); database = null; };
        resolve(db);
      };
    }).catch(error => { database = null; throw error; });
    return database;
  }

  async function storage(mode, callback) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('cartridges', mode);
      const request = callback(tx.objectStore('cartridges'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error || new Error('Storage unavailable'));
      tx.onerror = () => reject(tx.error || new Error('Storage unavailable'));
    });
  }

  async function normalize(file) {
    const header = file.size === spec.size + 512 ? 512 : 0;
    if (file.size - header !== spec.size) throw new Error('Choose a French SNES cartridge image (.sfc or .smc). Extract it first if it is in an archive.');
    if (!window.crypto?.subtle) throw new Error('Open the player over HTTPS or localhost so it can verify your cartridge.');
    const bytes = new Uint8Array(await file.slice(header).arrayBuffer());
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
    if (hex !== spec.sha) throw new Error('This edition does not match. Choose the unmodified French SNES version of La Légende Saien.');
    return bytes;
  }

  function loadScripts() {
    return scripts.reduce((before, src) => before.then(() => new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = src;
      tag.onload = resolve;
      tag.onerror = () => reject(new Error('Player files could not be loaded. Reload the page to retry.'));
      document.body.append(tag);
    })), Promise.resolve());
  }

  function localSource() {
    if (!activeImage) throw new Error('Choose a local cartridge to start.');
    return activeImage.slice();
  }
  window.Dbs93Source = Object.freeze({ read: localSource });

  async function begin(file, fromStorage) {
    if (!file || loading) return;
    setBusy(true);
    status.textContent = 'Verifying your cartridge…';
    try {
      activeImage = await normalize(file);
    } catch (error) {
      activeImage = null;
      if (fromStorage) {
        try {
          await storage('readwrite', store => store.delete(spec.sha));
          setStored(false);
        } catch { /* The picker remains available when storage is disabled. */ }
      }
      status.textContent = error.message || 'This file could not be read. Choose it again.';
      setBusy(false);
      return;
    }

    let savedFailed = false;
    if (!fromStorage && remember.checked && !stored) {
      try {
        await storage('readwrite', store => store.put(activeImage.buffer, spec.sha));
        setStored(true);
      } catch {
        savedFailed = true;
      }
    }
    status.textContent = 'Starting the player…';
    try {
      await loadScripts();
      byId('storage-note').textContent = savedFailed
        ? 'Device storage is unavailable. The cartridge is loaded for this visit.'
        : stored ? 'Cartridge saved on this device.' : 'Cartridge loaded for this visit.';
      document.body.dataset.cartridge = 'ready';
      const target = byId('power-on').offsetWidth ? byId('power-on') : byId('nav-versus');
      target.focus({preventScroll:true});
    } catch (error) {
      status.textContent = error.message;
      const retry = byId('reload-cartridge');
      retry.hidden = false;
      retry.focus();
    }
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    begin(file, false);
  });
  savedButton.onclick = async () => {
    if (loading) return;
    setBusy(true);
    let saved;
    try {
      saved = await storage('readonly', store => store.get(spec.sha));
    } catch {
      status.textContent = 'Device storage is unavailable. Choose your cartridge file.';
    }
    setBusy(false);
    if (saved instanceof ArrayBuffer) begin(new Blob([saved]), true);
    else { setStored(false); status.textContent ||= 'Choose your local cartridge file.'; }
  };
  async function forget() {
    await storage('readwrite', store => store.delete(spec.sha));
    setStored(false);
    remember.checked = false;
  }
  forgetButton.onclick = async () => {
    if (loading) return;
    setBusy(true);
    try {
      await forget();
      status.textContent = 'The saved cartridge has been removed from this device.';
      fileInput.focus();
    } catch {
      status.textContent = 'The saved cartridge could not be removed. Try again or clear this site’s storage.';
    } finally { setBusy(false); }
  };
  ejectButton.onclick = async () => {
    ejectButton.disabled = true;
    try {
      if (stored) await forget();
      window.location.reload();
    } catch {
      byId('storage-note').textContent = 'The saved cartridge could not be removed. Try again or clear this site’s storage.';
      ejectButton.disabled = false;
    }
  };
  byId('reload-cartridge').onclick = () => window.location.reload();
  setStored(false);
  // Only metadata is read here. Load the saved two-megabyte file after the player asks.
  // File selection stays available even if a storage permission prompt is pending.
  storage('readonly', store => store.count(spec.sha))
    .then(count => { if (!loading && !activeImage) setStored(count > 0); })
    .catch(() => {
      canRemember = false;
      remember.disabled = true;
      byId('remember-row').hidden = true;
    });
})();
