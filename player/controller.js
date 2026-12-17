/* One set of touch targets for the standalone duel and the local-cartridge player.
   The four face masks and their positions match the physical pad in pads.js. */
(() => {
  'use strict';
  const pad = document.querySelector('[data-controller]');
  if (!pad) return;
  const arcade = pad.dataset.controller === 'arcade';
  const faces = [
    ['x', 'Flight', 512], ['y', 'Punch', 2], ['a', 'Ki blast', 256], ['b', 'Kick', 1]
  ];
  const directions = [['up', 'Jump', 16], ['left', 'Left', 64], ['right', 'Right', 128], ['down', 'Crouch', 32]];
  // A single silhouette joins the grips, with a shallower edge between them.
  pad.innerHTML = `
    <div class="pad-body">
      <svg class="shell-art" viewBox="0 0 1000 480" aria-hidden="true">
        <defs>
          <linearGradient id="shell-rim" x2="0" y2="1">
            <stop stop-color="#f9fafb"/><stop offset=".18" stop-color="#c5c6cb"/>
            <stop offset=".6" stop-color="#a8a9b0"/><stop offset="1" stop-color="#81828b"/>
          </linearGradient>
          <linearGradient id="shell-face" x1="0" x2=".28" y2="1">
            <stop stop-color="#e2e3e7"/><stop offset=".35" stop-color="#d0d1d6"/>
            <stop offset="1" stop-color="#b9bbc2"/>
          </linearGradient>
          <linearGradient id="shell-shine" x2="0" y2="1">
            <stop stop-color="white" stop-opacity=".85"/><stop offset=".55" stop-color="white" stop-opacity=".06"/>
            <stop offset="1" stop-color="#565862" stop-opacity=".44"/>
          </linearGradient>
          <path id="grip" d="M216 48H784C907 48 996 142 996 259C996 374 903 470 785 470C691 470 677 423 614 423H386C323 423 309 470 215 470C97 470 4 374 4 259C4 142 93 48 216 48Z"/>
        </defs>
        <use href="#grip" y="6" fill="#797c84" stroke="#82848c" stroke-width="3"/>
        <use href="#grip" fill="url(#shell-rim)" stroke="#989ba2" stroke-width="3"/>
        <use href="#grip" transform="translate(9 5) scale(.982 .972)" fill="url(#shell-face)" stroke="url(#shell-shine)" stroke-width="6"/>
      </svg>
      <button type="button" class="pad-shoulder shoulder-l" data-pad="1024" aria-label="Dash left" title="Dash left">L</button>
      <button type="button" class="pad-shoulder shoulder-r" data-pad="2048" aria-label="Dash right" title="Dash right">R</button>
      <div class="touch-dpad" id="stick" role="group" aria-label="Move, jump and block. Slide for diagonals.">
        <svg class="cross" viewBox="0 0 200 200" aria-hidden="true">
          <defs>
            <linearGradient id="cross-face" x2=".24" y2="1">
              <stop stop-color="#6b6d74"/><stop offset=".5" stop-color="#4c4e55"/><stop offset="1" stop-color="#373940"/>
            </linearGradient>
            <radialGradient id="pivot-grain" cx=".35" cy=".2" r=".8">
              <stop stop-color="#33353c"/><stop offset=".75" stop-color="#44464f"/><stop offset="1" stop-color="#686a73"/>
            </radialGradient>
            <path id="pad-cross" d="M78 14H122Q129 14 129 21V66Q129 71 134 71H179Q186 71 186 78V122Q186 129 179 129H134Q129 129 129 134V179Q129 186 122 186H78Q71 186 71 179V134Q71 129 66 129H21Q14 129 14 122V78Q14 71 21 71H66Q71 71 71 66V21Q71 14 78 14Z"/>
          </defs>
          <use href="#pad-cross" fill="#292b32" stroke="#12151b" stroke-width="10" y="2"/>
          <use href="#pad-cross" fill="#9da0a8" stroke="#23252a" stroke-width="3" y="-2"/>
          <use href="#pad-cross" fill="url(#cross-face)" transform="translate(3 5) scale(.97)"/>
          <circle cx="100" cy="101" r="15" fill="url(#pivot-grain)"/>
        </svg>
        ${directions.map(([dir,name,bit])=>`<button type="button" data-dir="${dir}" data-direction="${bit}" aria-label="${name}" title="${name}"></button>`).join('')}
      </div>
      <div class="pad-print" aria-hidden="true">
        <div class="pad-mark"><i></i><i></i><i></i><i></i></div>
        <div><b>SUPER 93</b><span>DRAGON BALL</span></div>
      </div>
      <div class="pad-menu">
        <button type="button" class="pad-select${arcade?'':' classic-key'}" data-pad="4" aria-label="Select" title="Select"><span>Select</span></button>
        <button type="button" class="pad-start${arcade?'':' classic-key'}" data-pad="8" aria-label="Start" title="Start"><span>Start</span></button>
      </div>
      <div class="pad-face">
        <i class="pad-rail"></i><i class="pad-rail"></i>
        ${faces.map(([letter,name,bit])=>`<button type="button" data-pad="${bit}" class="pad-key key-${letter}" title="${name}" aria-label="${letter.toUpperCase()} · ${name}"><span>${letter.toUpperCase()}</span></button>`).join('')}
      </div>
    </div>
    <div class="pad-shortcuts">
      <button type="button" class="pad-charge" data-pad="${arcade?4096:3}" aria-label="Charge ki"><span>Charge</span></button>
      <div class="pad-legend" aria-hidden="true">
        ${faces.map(([letter,name])=>`<span class="key-${letter}">${name==='Ki blast'?'Ki':name==='Flight'?'Fly':name}</span>`).join('')}
      </div>
      ${arcade?'<button type="button" class="pad-super" data-pad="4" aria-label="Super attack"><span>Super</span></button>':''}
    </div>`;
})();
