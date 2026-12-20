(() => {
  'use strict';
  const {Match, roster, stages, keys: K} = window.DuelArcade;
  const {prepare, renderer} = window.ArcadeDisplay;
  const audio = window.ArcadeAudio;
  const byId = id => document.getElementById(id);
  const el = (name, text) => {const node=document.createElement(name);node.textContent=text;return node;};
  const shell=byId('console'), screen=byId('screen'), art=byId('art'), canvas=byId('battle');
  const overlay=byId('overlay'), message=byId('message'), play=byId('play'), pause=byId('pause');
  const picker=byId('picker'), help=byId('help'), choices=Array.from(document.querySelectorAll('.choice'));
  const pad=byId('pad'), stick=byId('stick');
  const padKeys=[...pad.querySelectorAll('[data-pad],[data-direction]')];
  const shortLandscape=matchMedia('(orientation:landscape) and (max-height:520px)');
  let compact=false;
  const coarsePointer=matchMedia('(any-pointer:coarse)');
  const touchCapable = () => coarsePointer.matches || navigator.maxTouchPoints > 0;
  shell.dataset.touch=String(touchCapable());
  let mode='home', match, background, muted=false, cpu=true, stage=0, selected=[0,1], loading=0;
  let lastTime=0, debt=0, previousStart=false, pending=[0,0], controlPage=0;
  const keysDown = new Set(), pointers = new Map();
  const draw=renderer(canvas);
  const keyboard = [
    {ArrowLeft:K.left,ArrowRight:K.right,ArrowUp:K.up,ArrowDown:K.down,KeyJ:K.punch,KeyK:K.kick,KeyI:K.ki,KeyU:K.fly,KeyL:K.special,Space:K.charge,KeyA:K.dashLeft,KeyE:K.dashRight},
    {KeyF:K.left,KeyH:K.right,KeyT:K.up,KeyG:K.down,KeyV:K.punch,KeyB:K.kick,KeyN:K.ki,KeyM:K.fly,KeyC:K.special,KeyX:K.charge,KeyR:K.dashLeft,KeyY:K.dashRight}
  ];
  // The key names match the lettering on the coloured controller.
  const guide=[
    ['Move','← →','F H','D-pad'],
    ['Jump / crouch','↑ ↓','T G','↑ ↓'],
    ['Dash','A E','R Y','L R'],
    ['Charge ki','Space','X','Y + B'],
    ['Special','L','C','Select'],
    ['Punch','J','V','Y','y'],
    ['Kick','K','B','B','b'],
    ['Ki blast','I','N','A','a'],
    ['Fly / land','U','M','X','x'],
    ['Pause','Esc','Esc','Start']
  ];
  function press(group,active) {
    for (const button of group.children) button.setAttribute('aria-pressed',String(button===active));
  }
  function showControls(n) {
    controlPage=n;
    const dest=byId('bindings');
    press(byId('devices'),byId('devices').children[n]);
    dest.replaceChildren();
    for (const [action,...columns] of guide) {
      const row=document.createElement('div'), keys=document.createElement('dd');
      for (const key of columns[n].split(' ')) {
        const node=el(key==='+'?'span':'kbd',key);
        if ('←↑↓→'.includes(key)) node.className='arrow';
        keys.append(node);
      }
      const name=el('dt',action);
      if (columns[3]) name.className='key-'+columns[3];
      row.append(name,keys);
      dest.append(row);
    }
  }
  for(const btn of byId('devices').children) btn.onclick=()=>showControls(Number(btn.dataset.page));
  showControls(0);

  const players=()=>selected.map(i=>roster[i]);
  function refreshSetup() {
    const [a,b]=players();
    const images=['player/assets/'+a.id+'-portrait.png','player/assets/'+b.id+'-portrait.png','player/assets/'+stages[stage][0]+'.png'];
    choices.forEach((card,i)=>{
      const f=[a,b][i], name=i===2?stages[stage][1]:f.name;
      const label=['Player 1',cpu?'CPU':'Player 2','Stage'][i];
      card.querySelector('img').src=images[i];
      card.querySelector('small').textContent=label;
      card.querySelector('strong').textContent=name;
      if(f) card.querySelector('span>span').textContent=f.form;
      card.setAttribute('aria-label','Change '+label+' · '+name+(f?' '+f.form:''));
    });
    press(byId('modes'),byId('modes').children[cpu?0:1]);
    byId('notice').hidden=cpu;
    byId('notice').textContent=cpu?'':'Local versus on this device. Share a keyboard or use two gamepads. Touch controls are for Player 1.';
    // Only fetch the chosen sheets. The other fourteen stay off the play path.
    prepare([a,b],stages[stage][0]).catch(()=>{});
  }
  refreshSetup();
  function icon(id, shape, label) {
    const button=byId(id);
    button.querySelector('use').setAttribute('href','#i-'+shape);
    button.title=label;
    button.setAttribute('aria-label',label);
  }
  function state(next, title='') {
    mode=next;
    const home=next==='home', running=next==='playing', wait=next==='loading';
    const onCover=home || wait || next==='error';
    overlay.hidden=running;
    overlay.classList.toggle('start',home);
    message.textContent=title;
    message.hidden=!title;
    art.hidden=!onCover;
    canvas.hidden=onCover;
    play.disabled=wait;
    play.querySelector('span').textContent=({home:'Play game',loading:'Loading…',paused:'Resume',result:'Rematch',error:'Try again'})[next] || 'Play game';
    byId('hint').hidden=!home;
    byId('return').hidden=onCover || running;
    pause.hidden=!running;
    shell.dataset.mode=next;
    const select=pad.querySelector('.pad-select'), startButton=pad.querySelector('.pad-start');
    select.title=running ? 'Select · Special' : 'Select · Choose a fighter';
    select.setAttribute('aria-label',select.title);
    startButton.title=running ? 'Start · Pause' : 'Start · '+play.innerText;
    startButton.setAttribute('aria-label',startButton.title);
    if (!running) {
      keysDown.clear(); pointers.clear(); resetPad();
      pending=[0,0];
      audio.sustain('');
    } else {
      lastTime=performance.now();
      debt=0;
      canvas.focus({preventScroll:true});
      draw(match,background);
      const rect=byId('monitor').getBoundingClientRect();
      const bottom=touchCapable()?Math.max(rect.bottom,pad.getBoundingClientRect().bottom):rect.bottom;
      if (!shell.classList.contains('full') && (rect.top<0 || bottom>innerHeight)) {
        byId('monitor').scrollIntoView({block:'start'});
      }
    }
  }
  async function start() {
    if (mode==='loading') return;
    audio.unlock();
    const ticket=++loading;
    const pair=players();
    state('loading');
    try {
      const scene=await prepare(pair,stages[stage][0]);
      if(ticket!==loading) return;
      match=new Match(pair[0],pair[1],cpu);
      background=scene;
      audio.cue('start');
      state('playing');
      fitPhone();
      if(document.hidden) suspend();
    } catch (error) {
      if(ticket===loading) state('error','Couldn’t load the match');
    }
  }
  function suspend() { if (mode==='playing') state('paused','Paused'); }
  function toggle() {
    if (mode==='playing') suspend();
    else if(mode==='paused') {audio.unlock(); state('playing');}
    else start();
  }
  function home() {
    loading++;
    state('home');
    match=null;
  }
  play.onclick=toggle;
  pause.onclick=suspend;
  byId('reset').onclick=start;
  byId('sound').onclick=()=>{
    muted=!muted;
    audio.setMuted(muted);
    if(!muted) { audio.unlock();audio.cue('select'); }
    icon('sound',muted?'muted':'volume',muted?'Enable sound':'Mute sound');
  };
  function full(enabled) {
    shell.classList.toggle('full',enabled);
    document.body.classList.toggle('immersive',enabled);
    icon('expand',enabled?'shrink':'expand',enabled?'Exit full screen':'Full screen');
  }
  function fitPhone() {
    const touch=touchCapable();
    shell.dataset.touch=String(touch);
    if (compact && (!shortLandscape.matches || !touch)) {
      full(false);
      compact=false;
    } else if (match && shortLandscape.matches && touch && !shell.classList.contains('full')) {
      full(true);
      compact=true;
    }
  }
  shortLandscape.addEventListener('change',fitPhone);
  coarsePointer.addEventListener('change',fitPhone);
  async function fullscreen() {
    compact=false;
    const wasFull=shell.classList.contains('full');
    full(!wasFull);
    try {
      if(wasFull && document.fullscreenElement) await document.exitFullscreen();
      else if(!wasFull && shell.requestFullscreen) await shell.requestFullscreen();
    } catch { /* The same fixed layout works in iOS and embedded browsers. */ }
  }
  byId('expand').onclick=fullscreen;
  byId('toolbar').addEventListener('click',e=>{
    if(mode==='playing' && e.detail>0)canvas.focus({preventScroll:true});
  });
  document.addEventListener('fullscreenchange',()=>full(document.fullscreenElement===shell));
  byId('return').onclick=async()=>{
    if(shell.classList.contains('full')) await fullscreen();
    home();
    byId('setup').scrollIntoView({block:'nearest'});
    choices[0].focus({preventScroll:true});
  };
  for (const button of byId('modes').children) button.onclick=()=>{
    const next=button.dataset.cpu==='yes';
    if (next===cpu) return;
    home();
    cpu=next;
    if (controlPage!==2) showControls(cpu?0:1);
    refreshSetup();
  };
  function openPicker(i) {
    suspend();
    const arena=i===2, options=byId('options');
    byId('pick-title').textContent=arena?'Choose a stage':i===0?'Player 1 · Choose a fighter':cpu?'Choose a CPU opponent':'Player 2 · Choose a fighter';
    options.replaceChildren();
    options.classList.toggle('arenas',arena);
    (arena?stages:roster).forEach((item,n)=>{
      const button=document.createElement('button'), img=new Image();
      const chosen=n===(arena?stage:selected[i]);
      button.setAttribute('aria-pressed',String(chosen));
      img.alt='';
      img.src='player/assets/'+(arena?item[0]:item.id+'-portrait')+'.png';
      button.append(img,el('strong',arena?item[1]:item.name));
      if(!arena) button.append(el('small',item.form));
      button.onclick=()=>{
        picker.close();
        if (!chosen) {
          home();
          if(arena) stage=n; else selected[i]=n;
          audio.cue('select');
          refreshSetup();
        }
      };
      options.append(button);
    });
    picker.showModal();
    options.querySelector('[aria-pressed=true]').focus();
  }
  choices.forEach((button,i)=>button.onclick=()=>openPicker(i));
  for (const dialog of [picker,help]) {
    dialog.querySelector('.close').onclick=()=>dialog.close();
    dialog.onclick=e=>{
      if(e.target!==dialog)return;
      const rect=dialog.getBoundingClientRect();
      if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) dialog.close();
    };
  }
  byId('tips').onclick=()=>{
    suspend();
    byId('moves').replaceChildren(...players().map((f,i)=>{
      const p=el('p','');
      p.append(el('b',(i?(cpu?'CPU':'P2'):'P1')+' · '+f.name),el('span',f.move));
      return p;
    }));
    help.showModal();
  };

  let lastMask=-1;
  function paintPad(mask) {
    if(mask===lastMask)return;
    lastMask=mask;
    // Charging visually depresses the two face switches, even with Space.
    if(mask & K.charge)mask|=K.punch|K.kick;
    if((mask & 3)===3)mask|=K.charge;
    for(const button of padKeys) {
      const bit=Number(button.dataset.pad||button.dataset.direction);
      button.classList.toggle('held',!!(mask & bit));
    }
  }
  function resetPad() { paintPad(0); }
  function trackPad(e, directional) {
    let bits=0;
    if(directional) {
      const r=stick.getBoundingClientRect();
      const x=(e.clientX-r.left)/r.width-.5, y=(e.clientY-r.top)/r.height-.5;
      if(Math.hypot(x,y)>.12) {
        const dirs=[K.right,K.right|K.down,K.down,K.down|K.left,K.left,K.left|K.up,K.up,K.up|K.right];
        bits=dirs[(Math.round(Math.atan2(y,x)/(Math.PI/4))+8)%8];
      }
    } else {
      const button=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-pad]');
      if(button && pad.contains(button) && Number(button.dataset.pad)!==K.start)bits=Number(button.dataset.pad);
    }
    const previous=pointers.get(e.pointerId)?.bits||0;
    pointers.set(e.pointerId,{directional,bits});
    pending[0]|=bits & ~previous;
  }
  pad.addEventListener('pointerdown',e=>{
    if(e.button!==0 || mode==='loading')return;
    const directional=stick.contains(e.target);
    const button=e.target.closest('button');
    if(!directional && !button)return;
    if(button?.classList.contains('pad-start'))return;
    if(mode!=='playing')return;
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    canvas.focus({preventScroll:true});
    trackPad(e,directional);
  });
  pad.addEventListener('pointermove',e=>{
    const point=pointers.get(e.pointerId);
    if(point)trackPad(e,point.directional);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) pad.addEventListener(type,e=>pointers.delete(e.pointerId));
  pad.addEventListener('contextmenu',e=>e.preventDefault());
  pad.addEventListener('click',async e=>{
    const button=e.target.closest('button');
    if(!button || mode==='loading')return;
    if(button.classList.contains('pad-start'))return toggle();
    if(mode!=='playing') {
      if(button.classList.contains('pad-select')) {
        if(shell.classList.contains('full'))await fullscreen();
        openPicker(0);
      } else toggle();
    } else if(!e.detail) {
      // Keyboard activation of a focussed on-screen button.
      pending[0]|=Number(button.dataset.pad||button.dataset.direction);
    }
  });
  state('home');
  window.addEventListener('blur',suspend);
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) suspend(); });
  // Match printed letters even on keyboards with a non-US layout.
  const keyName=e=>/^[a-z]$/i.test(e.key) ? 'Key'+e.key.toUpperCase() : e.code;
  document.addEventListener('keyup',e=>keysDown.delete(keyName(e)));
  document.addEventListener('keydown',e=>{
    if(picker.open || help.open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code==='Escape') {
      if(e.repeat)return;
      if(shell.classList.contains('full')) fullscreen();
      else if(mode==='playing'||mode==='paused') toggle();
      return;
    }
    const ui=e.target.closest('button,a');
    if(e.code==='Enter' && !ui) {e.preventDefault();if(!e.repeat)toggle();return;}
    if(mode!=='playing' || (ui && e.code==='Space'))return;
    const binding=keyName(e);
    for(let i=0;i<2;i++) {
      if((!i || !cpu) && keyboard[i][binding]) {
        e.preventDefault();
        if(!e.repeat) {
          keysDown.add(binding);pending[i]|=keyboard[i][binding];
          if(ui)canvas.focus({preventScroll:true});
        }
      }
    }
  });
  function result() {
    const winner=match.winner;
    const label=winner===-1?'Draw':(winner===1 && cpu?'CPU':winner===1?'Player 2':'Player 1')+' wins';
    state('result',label);
  }
  function loop(now) {
    const masks=window.DuelPads.readMasks();
    const pressed=!!((masks[0]|masks[1])&K.start);
    if(pressed&&!previousStart&&!picker.open&&!help.open) toggle();
    previousStart=pressed;
    if(mode==='playing') {
      for(const key of keysDown) {
        masks[0]|=keyboard[0][key]||0;
        masks[1]|=keyboard[1][key]||0;
      }
      for(const p of pointers.values()) masks[0]|=p.bits;
      paintPad(masks[0]|pending[0]);
      debt+=Math.min(100,Math.max(0,now-lastTime));
      lastTime=now;
      let dirty=false;
      while(debt >= 1000/60) {
        match.step(masks[0]|pending[0],masks[1]|pending[1]);
        pending[0]=pending[1]=0;
        for(const sound of match.events)audio.cue(sound);
        debt-=1000/60;
        dirty=true;
      }
      if(dirty) draw(match,background);
      const beam=match.players.some(p=>p.move==='special' && p.age>=32 && p.age<61);
      audio.sustain(beam?'beam':match.players.some(p=>p.charging)?'charge':'');
      if (match.endAge>90) result();
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
