/* A single-elimination cup. Player matches run in the native versus engine. */
(() => {
  'use strict';
  const panel = document.createElement('section');
  panel.id = 'tournament-panel';
  panel.className = 'tournament-panel';
  panel.setAttribute('aria-label', 'World Tournament');
  panel.hidden = true;
  document.getElementById('stage').append(panel);
  const storage = 'butoden-super-tournament-v12';
  let cup = null;
  let phase = 'off';
  let knockout = null;
  let playToken = 0;
  let bound = false;

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function button(label, fn) {
    const b = el('button', label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function save() {
    try {
      if (cup) localStorage.setItem(storage, JSON.stringify(cup));
      else localStorage.removeItem(storage);
    } catch { /* Continue the cup when storage is disabled. */ }
  }
  function restore() {
    try {
      const c = JSON.parse(localStorage.getItem(storage));
      const ids = new Set(fighters.map(f => f.id));
      if (!c || !ids.has(c.player) || !Array.isArray(c.rounds) || !c.rounds.length) return null;
      const n = c.rounds[0].length;
      if (![4,8].includes(n) || c.rounds.length > Math.log2(n)+1) return null;
      for (const [i, row] of c.rounds.entries()) {
        if (!Array.isArray(row) || row.length !== n / 2**i || new Set(row).size !== row.length ||
            row.some(id => !ids.has(id) || (i && !c.rounds[i-1].includes(id)))) return null;
      }
      return c.rounds[0][0] === c.player ? c : null;
    } catch { return null; }
  }
  function name(id) { return fighters.find(f => f.id === id).card; }
  function label(n) { return ({8:'Quarterfinals',4:'Semifinals',2:'Final',1:'Champion'})[n]; }
  function hide() { phase='off'; panel.hidden=true; knockout=null; ++playToken; }
  window.addEventListener('console-open', hide);
  window.addEventListener('duel-select', hide);
  function exitCup() { hide(); window.ConsoleMenu.open(); }

  function sheet(title) {
    end();
    setView('tournament');
    document.getElementById('menu').hidden = true;
    document.getElementById('preview-layout').hidden = true;
    document.getElementById('rematch').hidden = true;
    document.getElementById('choose').hidden = true;
    document.getElementById('poster').hidden = true;
    document.getElementById('screen').hidden = true;
    panel.replaceChildren(el('h2',title));
    panel.hidden = false;
    if (!bound && window.ConsoleMenu?.bindPanel) {
      window.ConsoleMenu.bindPanel(panel,{back:exitCup,columns:() => phase==='pick'?4:1});
      bound=true;
    }
  }
  function choose() {
    phase='pick';
    sheet('WORLD TOURNAMENT');
    panel.append(el('p','Choose your fighter.'));
    const grid=el('div', undefined, 'cup-fighters');
    for (const fighter of fighters) {
      const pick=button(fighter.card, () => seed(fighter.id));
      const portrait=el('img'); portrait.alt=''; portrait.src=duelAsset('assets/'+fighter.art+'-portrait.png');
      pick.prepend(portrait); grid.append(pick);
    }
    panel.append(grid,button('Main menu',exitCup));
    setStatus('Tournament · Choose a fighter');
    grid.firstElementChild.focus({preventScroll:true});
  }
  function seed(id) {
    const opponents=fighters.map(f=>f.id).filter(value=>value!==id);
    for(let i=opponents.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1));
      [opponents[i],opponents[j]]=[opponents[j],opponents[i]];
    }
    const size=fighters.length>=8?8:4;
    cup={player:id, rounds:[[id,...opponents.slice(0,size-1)]]};
    save(); bracket();
  }
  function bracket(message) {
    phase='bracket';
    const current=cup.rounds.at(-1), done=current.length===1;
    sheet(done ? name(current[0]).toUpperCase()+' WINS' : 'WORLD TOURNAMENT');
    const tree=el('div',undefined,'cup-bracket');
    const size=cup.rounds[0].length;
    for(let n=size,i=0;n>=1;n/=2,i++) {
      const col=el('div',undefined,'cup-round');
      col.append(el('h3',label(n)));
      for(let j=0;j<n;j++) {
        const id=cup.rounds[i]?.[j];
        const entry=el('span',id==null?'—':name(id));
        if(id===cup.player) entry.classList.add('cup-player');
        if(id!=null && cup.rounds[i+1] && !cup.rounds[i+1].includes(id)) entry.classList.add('cup-out');
        col.append(entry);
      }
      tree.append(col);
    }
    panel.append(tree);
    const actions=el('div',undefined,'cup-actions');
    if(done) {
      panel.append(el('p', current[0]===cup.player?'Tournament champion!':'Your tournament run is over.'));
      actions.append(button('New tournament',choose));
    } else {
      panel.append(el('p',message || ('Next fight · '+name(current[0])+' vs '+name(current[1]))));
      actions.append(button('Fight',fight));
    }
    actions.append(button('Main menu',exitCup)); panel.append(actions);
    actions.firstElementChild.focus({preventScroll:true});
    setStatus(done?'Tournament · Champion':'Tournament · '+label(current.length));
  }
  async function fight() {
    if(phase!=='bracket') return;
    const entrants=cup.rounds.at(-1);
    const token=++playToken;
    phase='loading'; knockout=null; panel.hidden=true;
    const arena=({8:'u6',4:'glacier',2:'super'})[entrants.length];
    try {
      await window.CustomDuel.start([cup.player,entrants[1]],arena,'tournament');
      if(token===playToken && phase==='loading') bracket('Could not start this round. Choose Fight to retry.');
    } catch {
      if(token===playToken) bracket('Could not start this round. Choose Fight to retry.');
    }
  }
  window.addEventListener('duel-match',()=>{
    if(phase!=='loading')return;
    phase='fight';
    document.getElementById('rematch').hidden=true;
    document.getElementById('choose').hidden=true;
  });
  function resolveRound(result) {
    const current=cup.rounds.at(-1);
    const next=[current[result==='win'?0:1]];
    for(let i=2;i<current.length;i+=2) next.push(current[i+Math.floor(Math.random()*2)]);
    cup.rounds.push(next);
    if(result==='loss') {
      // The remaining CPU-only bracket resolves after elimination.
      let round=next;
      while(round.length>1) {
        const winners=[];
        for(let i=0;i<round.length;i+=2) winners.push(round[i+Math.floor(Math.random()*2)]);
        cup.rounds.push(winners); round=winners;
      }
    }
    save(); bracket();
  }
  window.addEventListener('duel-frame',({detail})=>{
    if(phase!=='fight')return;
    if(knockout) {
      if(detail.nativeSelect) {
        const result=knockout; knockout=null;
        if(result==='draw') bracket('Double knockout. Replay this round.');
        else resolveRound(result);
      }
      return;
    }
    if(detail.p1HP===0 || detail.p2HP===0) {
      knockout=detail.p1HP===0?(detail.p2HP===0?'draw':'loss'):'win';
      setStatus('Tournament · K.O.');
    }
  });
  window.DuelTournament={open(){
    cup=restore();
    if(cup) bracket(); else choose();
  },back:exitCup};
})();
