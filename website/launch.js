(() => {
  const trailer = document.querySelector('#trailer');
  const film = document.querySelector('#film');
  const open = document.querySelector('#trailer-open');
  let trailerURL;
  function prepareTrailer() {
    if (!trailerURL) {
      // The static host serves this small film in one response. A blob URL
      // allows the native mobile player to seek without HTTP byte ranges.
      trailerURL = fetch(open.href).then(async response => {
        if (!response.ok) throw new Error('Trailer unavailable');
        return URL.createObjectURL(await response.blob());
      }).catch(() => {
        trailerURL = undefined;
        return open.href;
      });
    }
    return trailerURL;
  }
  open.addEventListener('pointerenter', prepareTrailer, {once:true});
  open.addEventListener('focus', prepareTrailer, {once:true});
  open.addEventListener('click', async event => {
    if (typeof trailer.showModal !== 'function') return;
    event.preventDefault();
    trailer.showModal();
    const url = await prepareTrailer();
    if (!trailer.open) return;
    if (film.src !== url) film.src = url;
    film.play().catch(() => {});
  });
  document.querySelector('#trailer-close').addEventListener('click', () => trailer.close());
  trailer.addEventListener('click', event => {
    if (event.target === trailer) {
      const box = trailer.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) trailer.close();
    }
  });
  trailer.addEventListener('close', () => { film.pause(); open.focus(); });

  const screen = document.querySelector('.art-screen');
  const artControls = document.querySelector('#art-controls');
  function showDrawing() {
    const pixel = artControls.querySelector('input:checked').value === 'pixel';
    screen.dataset.stage = pixel ? 'pixel' : 'hd';
    document.querySelector('#master').hidden = pixel;
    document.querySelector('#sprite').hidden = !pixel;
    document.querySelector('#study-caption').textContent = pixel ? 'In-game sprite · 95 × 57' : 'HD drawing · 1,527 × 904';
  }
  artControls.addEventListener('change', showDrawing);
  showDrawing();

  const roster = document.querySelector('#roster-controls');
  const arenaFrame = document.querySelector('.arena-frame');
  const rosterStatus = document.querySelector('#roster-status');
  let displayed = roster.querySelector('[value="ui"]');
  let selectionRevision = 0;

  function loadArtwork(file, id, className) {
    const image = new Image();
    image.alt = '';
    image.id = id;
    image.className = className;
    const ready = new Promise((resolve, reject) => {
      image.onload = () => resolve(image);
      image.onerror = reject;
    });
    image.src = 'player/assets/' + file + '.png';
    return ready;
  }

  async function showFighter() {
    const selection = roster.querySelector('input:checked');
    const revision = ++selectionRevision;
    rosterStatus.hidden = true;
    arenaFrame.removeAttribute('aria-busy');
    if (selection === displayed) return;
    const {name, form, arena, place, width, center, below} = selection.dataset;
    arenaFrame.setAttribute('aria-busy', 'true');
    try {
      // Size the new sprite offscreen so the previous fighter never grows or shrinks in place.
      const [background, fighter] = await Promise.all([
        loadArtwork(arena, 'arena-back', 'arena-back'),
        loadArtwork(selection.value, 'roster-fighter', 'roster-fighter')
      ]);
      if (revision !== selectionRevision) return;
      fighter.style.setProperty('--canvas', width);
      fighter.style.setProperty('--center', center);
      fighter.style.setProperty('--below', below);
      arenaFrame.replaceChildren(background, fighter);
      document.querySelector('#roster-name').textContent = name;
      document.querySelector('#roster-form').textContent = form;
      document.querySelector('#roster-arena').textContent = place;
      displayed = selection;
    } catch {
      if (revision !== selectionRevision) return;
      displayed.checked = true;
      rosterStatus.textContent = 'The artwork could not load. Select the portrait to try again.';
      rosterStatus.hidden = false;
    } finally {
      if (revision === selectionRevision) arenaFrame.removeAttribute('aria-busy');
    }
  }
  roster.addEventListener('change', showFighter);
  showFighter();
  roster.hidden = false;
})();
