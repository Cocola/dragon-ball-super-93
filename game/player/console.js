/* Native boot and controller-operated menus for the DBS cartridge. */
(() => {
  'use strict';
  const panel = byId('console-panel');
  const bound = [];
  let page = 'power', versusPath = false, selectorPort = 0;
  let previousPad = 0, lastPad = 0, lastRepeat = 0;
  let title = false, confirmFrames = 0;
  let display = 'sharp';
  const noInput = new Uint16Array(2);

  function menuInput() { return noInput; }
  function node(tag, label, cls) {
    const el = document.createElement(tag);
    if (label !== null) el.textContent = label;
    if (cls) el.className = cls;
    return el;
  }
  function button(label, fn, cls) {
    const el = node('button',label,cls);
    el.type='button';el.setAttribute('aria-label',label);
    el.onclick=()=>{LocalDuel.menuSound('confirm');fn();};
    return el;
  }
  function readyFocus(el) { if (el) el.focus({preventScroll:true}); }
  function choices() { return Array.from(panel.querySelectorAll('button:not(:disabled)')); }
  function list(heading, items, focus = 0) {
    const block=node('section',null,'mode-list');
    const h=node('h2',heading);
    const group=node('div',null,'console-choices');
    for (const [label,action] of items) group.append(button(label,action));
    block.append(h,group);panel.replaceChildren(block);
    readyFocus(group.children[focus]);
  }
  function resetDeck() {
    byId('menu').hidden=true;byId('menu').inert=false;
    byId('choose').hidden=true;byId('rematch').hidden=true;
    byId('power-screen').hidden=true;byId('poster').hidden=true;
    byId('preview-layout').hidden=true;
  }
  function shell(next) {
    page=next;setView('console');resetDeck();
    panel.dataset.screen=next;
    byId('touch-pad').hidden=true;
    setStatus(matchMedia('(pointer:coarse)').matches ? 'Tap a choice to continue' : 'Enter / Kick to confirm · Esc / Ki to go back');
  }
  async function cartridge(kind) {
    end();
    const mine=epoch;
    connecting=kind!=='console';title=false;confirmFrames=0;
    const isClassic=kind==='classic';
    window.dispatchEvent(new Event('duel-select'));
    setView(isClassic?'classic':kind==='opening'?'intro':'console');resetDeck();
    canvas.hidden=false;panel.hidden=true;
    if (kind!=='console') {
      byId('touch-pad').hidden=!isClassic;
      setStatus(isClassic?'French original · I to confirm · K to go back':'Cartridge startup…');
      readyFocus(canvas);
    }
    LocalDuel.unlockAudio();LocalDuel.setMuted(muted);
    const failure=error=>{
      if (mine!==epoch) return;
      end();power(error?.message||'Could not start the cartridge. Press Power on to retry.');
    };
    try {
      const started=await LocalDuel.start({
        bank:isClassic?'classic':'super',mode:kind,canvas,
        getMasks:()=>{
          if (currentView==='console') return menuInput();
          const pads=readMasks();
          // The regional title expects SNES A. Accept the DBS menu controls
          // during the opening and keep the original cartridge's own controls.
          if (title && (kind==='opening' || isClassic)) {
            const confirmMask=kind==='opening' ? (1|8|256) : (8|256);
            if (!confirmFrames && (pads[0] & confirmMask)) confirmFrames=1;
            // The title fades in before its native button-poll loop is armed.
            // Retain a tap there until the original mode-select transition.
            if (confirmFrames) {
              if ((confirmFrames++ % 12) < 6) pads[0]|=256;
              else pads[0]&=~256;
            }
          }
          return pads;
        },
        onFrame:kind==='console'?null:status=>{
          if (mine!==epoch || currentView==='console') return;
          if (status.titleReady && !title) {
            title=true;
            setStatus('Press Start');
          }
          if (kind==='opening' && status.modeMenu) {
            LocalDuel.rememberConsole();running=false;release();renderRoot();
          } else if (isClassic && title && !status.titleReady) {
            title=false;confirmFrames=0;setStatus('French original · I to confirm · K to go back');
          }
        },onError:failure,
      });
      if (!started || mine!==epoch) return;
      running=kind!=='console';connecting=false;
    } catch (error) { failure(error); }
  }
  function power(error) {
    page='power';versusPath=false;setView('boot');
    byId('poster').src=duelAsset('assets/opening.png');
    byId('poster').hidden=false;byId('menu').hidden=true;canvas.hidden=true;byId('touch-pad').hidden=true;
    byId('power-screen').hidden=false;
    setStatus(error || 'Press Enter, Start or Power on');
  }
  function renderRoot(focus=0) {
    shell('root');versusPath=false;
    list('GAME MODE',[
      ['Story',()=>{window.StoryMode?.open ? window.StoryMode.open() : byId('story').click();}],
      ['Versus',()=>versus()],
      ['World Tournament',()=>window.DuelTournament.open()],
      ['Options',()=>options()],
    ],focus);
  }
  function open(focus=0) {
    window.dispatchEvent(new Event('console-open'));
    window.dispatchEvent(new Event('duel-select'));
    if (currentView==='console') { renderRoot(focus); return; }
    cartridge('console');renderRoot(focus);
  }
  function versus(focus=0) {
    shell('versus');
    list('VERSUS',[
      ['1P vs CPU',()=>select('solo')],
      ['1P vs 2P',()=>select('versus')],
      ['Back',()=>renderRoot(1)],
    ],focus);
  }
  function summary(f, side) {
    const box=node('div',null,'select-fighter');
    const frame=node('div',null,'fighter-frame'), image=node('img',null);
    setLineupSprite(image,f);image.alt='';frame.append(image);
    const tag=side===0?'1P':matchMode==='solo'?'CPU':'2P';
    const count=wins[matchMode][side];
    box.append(frame,node('span',f.card),node('b',tag+' · '+count+(count===1?' WIN':' WINS')));
    return box;
  }
  function select(chosen) {
    if (currentView!=='console') { cartridge('console'); }
    versusPath=true;matchMode=chosen;selectorPort=0;characters();
  }
  function characters() {
    shell('characters');
    const h=node('h2',selectorPort===0?'PLAYER 1 SELECT':matchMode==='solo'?'CPU SELECT':'PLAYER 2 SELECT');
    const row=node('div',null,'console-versus');
    const mark=node('img',null,'native-vs');mark.src=duelAsset('assets/vs-mark.png');mark.alt='Versus';
    row.append(summary(nameOf(team[0]),0),mark,summary(nameOf(team[1]),1));
    const grid=node('div',null,'console-fighters');
    const focus=fighters.findIndex(f=>f.id===team[selectorPort]);
    for (const f of fighters) {
      const choose=button(f.card,()=>{
        team[selectorPort]=f.id;drawSelections();
        if (selectorPort===0) {selectorPort=1;characters();} else {arenas();}
      });
      choose.setAttribute('aria-pressed',String(f.id===team[selectorPort]));
      choose.addEventListener('focus',()=>{
        const fighter=row.querySelectorAll('.select-fighter')[selectorPort];
        setLineupSprite(fighter.querySelector('img'),f);
        fighter.querySelector('span').textContent=f.card;
      });
      grid.append(choose);
    }
    panel.replaceChildren(h,row,grid,button('Back',back,'console-back'));
    readyFocus(grid.children[Math.max(0,focus)]);
  }
  function arenas() {
    shell('arenas');
    const h=node('h2','ARENA SELECT'), shot=node('img',null,'console-arena');
    const grid=node('div',null,'console-arenas');
    const available=Object.keys(stages).filter(bank=>Object.hasOwn(DuelRelease.cartridges,bank));
    for (const bank of available) {
      const arena=stages[bank];
      const b=button(arena.name,()=>{selectedBank=bank;drawSelections();play(matchMode,team,bank);});
      b.addEventListener('focus',()=>{shot.src=duelAsset('assets/'+arena.file+'.png');shot.alt=arena.name;});
      grid.append(b);
    }
    panel.replaceChildren(h,shot,grid,button('Back',back,'console-back'));
    readyFocus(grid.children[Math.max(0,available.indexOf(selectedBank))]);
  }
  function options(focus=0) {
    shell('options');
    list('OPTIONS',[
      ['Sound · '+(muted?'Off':'On'),()=>{byId('audio').click();options(0);}],
      ['Display · '+(display==='sharp'?'Sharp pixels':'Scanlines'),()=>{
        display=display==='sharp'?'scanlines':'sharp';byId('stage').dataset.display=display;savePrefs();options(1);
      }],
      ['Controls',()=>controls()],
      ['Original cartridge',()=>{page='classic';versusPath=false;cartridge('classic');}],
      ['Replay opening',()=>{page='opening';cartridge('opening');}],
      ['Back',()=>renderRoot(3)],
    ],focus);
  }
  function controls() {
    shell('controls');
    list('CONTROLS', [['Back',()=>options(2)]]);
    const table=node('div',null,'console-keytable');
    for (const [k,v] of [['Action','Keyboard · Gamepad defaults'],['Move / Guard','Arrows · D-pad / stick'],['Punch / Kick','J / K · Left / bottom face'],['Ki / Flight','I / U · Right / top face'],['Dash left / right','A / E · Shoulders / triggers'],['Charge','Space · Punch + kick'],['Start','Enter · Start']]) {
      table.append(node('span',k),node('b',v));
    }
    panel.querySelector('h2').after(table);
  }
  function back() {
    if (page==='root') return;
    if (page==='characters') {
      if (selectorPort===1) {selectorPort=0;characters();} else versus(matchMode==='versus'?1:0);
    } else if (page==='arenas') {selectorPort=1;characters();}
    else if (page==='controls') options(2);
    else renderRoot(page==='options'?3:1);
  }
  function targets(el) {
    return Array.from(el.querySelectorAll('button:not(:disabled),a[href]')).filter(b=>b.offsetWidth && b.offsetHeight);
  }
  function activePanel() {
    if (!panel.hidden && currentView==='console') return {el:panel,back,columns:page==='characters'?4:page==='arenas'?2:1};
    return bound.find(x=>!x.el.hidden && x.el.offsetWidth && x.el.offsetHeight);
  }
  function navigate(action) {
    if (currentView==='boot') {
      if (action==='confirm') cartridge('opening');
      return true;
    }
    const group=activePanel();
    if (!group) return false;
    const buttons=targets(group.el);
    if (!buttons.length) return false;
    const index=buttons.indexOf(document.activeElement);
    if (action==='confirm') { buttons[index<0?0:index].click();return true; }
    if (action==='back') { group.back?.();return true; }
    const columns=typeof group.columns==='function'?group.columns():group.columns||1;
    const step={up:-columns,down:columns,left:-1,right:1}[action];
    if (step===undefined) return false;
    readyFocus(buttons[index<0?0:(index+step+buttons.length)%buttons.length]);
    LocalDuel.menuSound('move');
    return true;
  }
  const keyActions={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',
    Enter:'confirm',' ':'confirm',i:'confirm',I:'confirm',Escape:'back',Backspace:'back',k:'back',K:'back'};
  window.addEventListener('keydown',event=>{
    if (event.altKey||event.metaKey||event.ctrlKey||event.target?.closest?.('#controls,#cartridge-tools')) return;
    const key=keyActions[event.key];
    // Outside the console, links and controls retain their normal keyboard behavior.
    if (!key || currentView==='boot' && ![document.body,byId('power-on')].includes(document.activeElement)) return;
    if (['confirm','back'].includes(key) && event.repeat && (activePanel()||currentView==='boot')) {event.preventDefault();return;}
    if (activePanel() && ['confirm','back'].includes(key) && event.target instanceof Element &&
        event.target.closest('header,#controls,.deck') && event.key==='Enter') return;
    if (navigate(key)) {event.preventDefault();event.stopImmediatePropagation();}
    else if (event.key==='Escape' && ['classic','intro'].includes(currentView)) {event.preventDefault();open();}
  },true);
  const actions=['up','down','left','right','confirm','back'];
  function poll(now) {
    if (!document.hidden) {
      const mask=DuelPads.menuMask();
      if (currentView==='boot' || activePanel()) {
        const fresh=mask & ~previousPad;
        for (let bit=0;bit<6;bit++) if (fresh & (1<<bit)) {navigate(actions[bit]);break;}
        if (mask && mask===previousPad && !(mask&48) && now-lastPad>370 && now-lastRepeat>115) {
          const bit=actions.findIndex((_,i)=>Boolean(mask & (1<<i)));
          if (bit>=0) navigate(actions[bit]);lastRepeat=now;
        }
      }
      if (mask!==previousPad) lastPad=lastRepeat=now;
      previousPad=mask;
    }
    requestAnimationFrame(poll);
  }
  function savePrefs() {
    try { localStorage.setItem('duel-display-v12',display);localStorage.setItem('duel-muted-v12',String(muted)); } catch {}
  }
  const stockAudio=byId('audio').onclick;
  byId('audio').onclick=()=>{stockAudio();savePrefs();};
  try {
    display=localStorage.getItem('duel-display-v12')==='scanlines'?'scanlines':'sharp';
    if (localStorage.getItem('duel-muted-v12')==='true' && !muted) stockAudio();
  } catch {}
  byId('stage').dataset.display=display;
  byId('power-on').onclick=()=>cartridge('opening');
  byId('home-console').onclick=()=>open();byId('console-home').onclick=()=>open();
  byId('start-key').onclick=()=>{LocalDuel.unlockAudio();newPresses[0]|=8;readyFocus(canvas);};
  window.addEventListener('duel-select',()=>{versusPath=false;});
  window.ConsoleMenu={open,select,sound:LocalDuel.menuSound,inVersus:()=>versusPath,bindPanel:(el,options)=>{bound.push({el,...options});}};
  power();
  const link = new URLSearchParams(location.search);
  const first = fighters.find(fighter => fighter.art === link.get('p1'));
  const second = fighters.find(fighter => fighter.art === link.get('p2'));
  if (first && second) {
    team[0] = first.id;
    team[1] = second.id;
    const arena = link.get('arena');
    if (Object.hasOwn(stages, arena)) selectedBank = arena;
    toSelect();
  }
  requestAnimationFrame(poll);
})();
