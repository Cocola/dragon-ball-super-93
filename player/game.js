
'use strict';
const byId=id=>document.getElementById(id);
const canvas = byId('screen');
const held = new Set();
const masks = new Uint16Array(2);
const newPresses = new Uint16Array(2);
let running = false;
let connecting = false;
let muted = false;
let epoch = 0;
let mode = 'solo';
let chapterMatch = false;
let speechPage = false;
const speechStart = [false, false];
const tables=[{arrowup:4,arrowdown:5,arrowleft:6,arrowright:7,k:0,j:1,i:8,u:9,a:10,e:11,enter:3,backspace:2},
 {t:4,g:5,f:6,h:7,b:0,v:1,n:8,m:9,r:10,y:11,'2':3,'3':2}];
const fighters = [
 {id:0, art:'ui', name:'Goku', form:'Ultra Instinct', card:'Goku UI'},
 {id:1, art:'god', name:'Goku', form:'Super Saiyan God', card:'Goku God'},
 {id:2, art:'blue', name:'Vegeta', form:'Super Saiyan Blue', card:'Vegeta Blue'},
 {id:5, art:'beerus', name:'Beerus', form:'God of Destruction', card:'Beerus'},
 {id:7, art:'jiren', name:'Jiren', form:'Universe 11', card:'Jiren'},
 ...(window.DuelRoster?.fighters || [])
];
const stages = {
 super:{name:'World of Void',file:'void'}, gods:{name:'Earth Orbit',file:'orbit'},
 future:{name:'Ruined West City',file:'arena-future'}, namek:{name:'New Namek',file:'arena-namek'},
 cereal:{name:'Planet Cereal',file:'arena-cereal'}, glacier:{name:'Ice Continent',file:'arena-glacier'},
 u6:{name:'Nameless Planet',file:'arena-u6'}, earth:{name:'Rocky Coast',file:'arena-earth'}, beerus:{name:"Beerus’s Planet",file:'arena-beerus'},
 forest:{name:'Earth Forest',file:'arena-forest'}
};
for (const [bank, stage] of Object.entries(stages)) {
 if (!Object.hasOwn(DuelRelease.cartridges, bank) || byId('arena-'+bank)) continue;
 const button = document.createElement('button'), thumb = document.createElement('span');
 button.type='button';button.id='arena-'+bank;button.dataset.bank=bank;
 thumb.className='arena-shot';thumb.style.backgroundImage='url("'+duelAsset('assets/'+stage.file+'.png')+'")';
 button.append(thumb,document.createTextNode(stage.name));byId('arena-list').append(button);
}
const team = [0,5];
const wins = {solo:[0,0], versus:[0,0]};
let editPort=0, selectedBank='super', matchMode='solo', lastBank=selectedBank, lastTeam=team.slice();
let currentView='boot';
const nameOf = id => fighters.find(f=>f.id===id);
const fullName = f => f.id===0?'Goku Ultra Instinct':f.id===1?'Super Saiyan God Goku':f.card;
const foeLabel = () => matchMode==='solo'?'CPU':'P2';
function pressed(el,value){el.setAttribute('aria-pressed',String(value))}
function setStatus(s){byId('status').textContent=s}
function setView(view){
 currentView=view;document.body.dataset.view=view;
 byId('page-title').textContent={select:'CHARACTER SELECT',fight:'VERSUS',story:'STORY MODE',tournament:'WORLD TOURNAMENT',boot:'DRAGON BALL SUPER 93',intro:'DRAGON BALL SUPER 93',console:'DRAGON BALL SUPER 93',classic:'ORIGINAL CARTRIDGE'}[view];
 byId('power-screen').hidden=view!=='boot';
 byId('console-panel').hidden=view!=='console';
 byId('start-key').hidden=!['classic','intro'].includes(view);
 byId('console-home').hidden=['boot','console'].includes(view);
 byId('preview-layout').hidden=view!=='select';
 for(const [id,active] of [['home-console',!['fight','select','story'].includes(view)],['nav-versus',['fight','select'].includes(view)],['story',view==='story']]){
  byId(id).classList.toggle('current',active);
  if(active)byId(id).setAttribute('aria-current','page');else byId(id).removeAttribute('aria-current');
 }
}
function enterStoryView(){
 end();window.dispatchEvent(new Event('duel-select'));
 setView('story');return true;
}
function setPoster(bank){
 byId('poster').src=duelAsset('assets/'+stages[bank].file+'.png');
 byId('stage-name').textContent=stages[bank].name;
}
window.addEventListener('duel-chapter',({detail})=>{
 if(stages[detail]){setPoster(detail);byId('poster').hidden=false;canvas.hidden=true;}
});
function setLineupSprite(image, fighter){
 if(image.dataset.art===fighter.art)return;
 image.dataset.art=fighter.art;
 const sizeSprite=()=>{
  image.style.setProperty('--sprite-height',image.naturalHeight);
  // The original 104 × 108 preview frames have five transparent rows below the feet.
  const footPadding=image.naturalWidth===104 && image.naturalHeight===108 ? 5 : 0;
  image.style.setProperty('--foot-padding',footPadding);
 };
 image.onload=sizeSprite;
 image.src=duelAsset('assets/'+fighter.art+'.png');
 if(image.complete && image.naturalHeight)sizeSprite();
}
function drawSelections(){
 const opponent=foeLabel();
 for(let port=0;port<2;port++){
  const f=nameOf(team[port]), suffix=String(port+1);
  byId('name'+suffix).textContent=f.name;byId('form'+suffix).textContent=f.form;
  const hero=byId('hero'+suffix);setLineupSprite(hero,f);hero.alt=fullName(f);
  pressed(byId('port'+suffix),editPort===port);
  const score=byId('score'+suffix), count=wins[matchMode][port];
  score.hidden=!wins[matchMode].some(Boolean);
  score.textContent=count+(count===1?' WIN':' WINS');
 }
 byId('enemy-tag').textContent=opponent;
 byId('opponent-label').textContent=matchMode==='solo'?'Opponent':'Player 2';
 pressed(byId('solo'),matchMode==='solo');pressed(byId('versus'),matchMode==='versus');
 for(const card of byId('roster').querySelectorAll('[data-id]')){
  const id=Number(card.dataset.id),left=team[0]===id,right=team[1]===id;
  card.classList.toggle('p1',left);card.classList.toggle('p2',right);
  card.querySelector('.badge-p1').hidden=!left;card.querySelector('.badge-p2').hidden=!right;
  card.querySelector('.badge-p2').textContent=opponent;
  pressed(card,team[editPort]===id);
  card.setAttribute('aria-label','Choose '+fullName(nameOf(id))+' for '+(editPort===0?'player 1':(matchMode==='solo'?'the CPU':'player 2')));
 }
 for(const btn of document.querySelectorAll('[data-bank]'))pressed(btn,btn.dataset.bank===selectedBank);
 setPoster(selectedBank);
}
function pick(id){team[editPort]=id;drawSelections()}
for(const f of fighters){
 const card=document.createElement('button');card.className='pick';card.dataset.id=f.id;
 card.innerHTML='<img alt=""><strong></strong><small class="badge-p1">P1</small><small class="badge-p2">CPU</small>';
 card.firstElementChild.src=duelAsset('assets/'+f.art+'-portrait.png');card.querySelector('strong').textContent=f.card;
 card.onclick=()=>pick(f.id);byId('roster').append(card);
}
const random=document.createElement('button');random.className='pick';random.setAttribute('aria-label','Choose a random fighter');
random.innerHTML='<span class="mystery" aria-hidden="true">?</span><strong>Random</strong>';
random.onclick=()=>{const choices=fighters.filter(f=>f.id!==team[editPort]);pick(choices[Math.floor(Math.random()*choices.length)].id)};
byId('roster').append(random);
byId('port1').onclick=()=>{editPort=0;drawSelections()};byId('port2').onclick=()=>{editPort=1;drawSelections()};
for(const m of ['solo','versus'])byId(m).onclick=()=>{matchMode=m;drawSelections()};
for(const btn of document.querySelectorAll('[data-bank]'))btn.onclick=()=>{selectedBank=btn.dataset.bank;drawSelections()};
const layouts={
 p1:[['↑ ↓ ← →','Move'],['J','Punch'],['K','Kick'],['I','Ki shot'],['U','Flight'],['A / E','Dash'],['Space','Charge']],
 p2:[['T G F H','Up / down / left / right'],['V','Punch'],['B','Kick'],['N','Ki shot'],['M','Flight'],['R / Y','Dash'],['V + B','Charge']],
 pad:[['D-pad / stick','Move'],['Left face','Punch'],['Bottom face','Kick'],['Right face','Ki shot'],['Top face','Flight'],['Shoulders / triggers','Dash'],['Punch + kick','Charge']]
};
function showControls(scheme){
 byId('gamepad-setup').hidden=scheme!=='pad';
 const keys=byId('keylist');keys.replaceChildren();
 for(const [key,help] of layouts[scheme]){
  const group=document.createElement('div'),kbd=document.createElement('kbd'),label=document.createElement('span');
  group.className='keygroup';kbd.textContent=key;label.textContent=help;group.append(kbd,label);keys.append(group);
 }
 for(const button of document.querySelectorAll('[data-scheme]'))pressed(button,button.dataset.scheme===scheme);
}
for(const button of document.querySelectorAll('[data-scheme]'))button.onclick=()=>showControls(button.dataset.scheme);
showControls('p1');drawSelections();
function showMenu(msg){
 window.dispatchEvent(new Event('duel-select'));setView('select');
 setPoster(selectedBank);byId('menu').hidden=false;byId('menu').inert=false;byId('launch').disabled=false;
 byId('notice').hidden=!msg;byId('notice').textContent=msg||'';
 byId('rematch').hidden=byId('choose').hidden=true;canvas.hidden=true;byId('poster').hidden=false;setStatus('Match select');
}
function addKey(portMasks,key){
 if(key === ' '){portMasks[0] |= 3;return;}
 for(let player=0;player<2;player++){
  const bit=tables[player][key];
  if(bit!==undefined)portMasks[player] |= 1 << bit;
 }
}
function readMasks(){
 // Keep a quick tap until at least one emulated frame has seen it.
 masks[0] = touchMask | newPresses[0];
 masks[1] = newPresses[1];
 newPresses.fill(0);
 for(const key of held)addKey(masks,key);
 const pads=DuelPads.readMasks();
 masks[0] |= pads[0];
 masks[1] |= pads[1];
 // The cartridge advances a page on SNES A (Ki). Accept Enter or either
 // controller's Start as well. A held confirm must not pause the following fight.
 for (let port = 0; port < 2; port++) {
  if (!(masks[port] & 8)) speechStart[port] = false;
  else if (speechPage || speechStart[port]) {
   speechStart[port] = true;
   masks[port] &= ~8;
   if (speechPage) masks[port] |= 256;
  }
 }
 // Start and Select can open the cartridge menu and freeze a timed story fight.
 if(chapterMatch){masks[0] &= ~12; masks[1] &= ~12;}
 return masks;
}
// A finger on the directional pad can roll through all eight SNES directions.
const touchPad = byId('touch-pad');
const dpad = touchPad.querySelector('.touch-dpad');
const padDock = touchPad.parentNode;
const deck = touchPad.nextElementSibling;
const touchPoints = new Map();
let touchMask = 0;
const directionalMasks = [128, 160, 32, 96, 64, 80, 16, 144];

function touchDirection(x, y) {
 const bounds = dpad.getBoundingClientRect();
 const dx = (x - bounds.left) / bounds.width - .5;
 const dy = (y - bounds.top) / bounds.height - .5;
 if (Math.hypot(dx, dy) < .13) return 0;
 return directionalMasks[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
}

function updateTouchPad() {
 let mask = 0;
 for (const point of touchPoints.values()) mask |= point.mask;
 if (mask === touchMask) return;
 newPresses[0] |= mask & ~touchMask;
 touchMask = mask;
 for (const el of touchPad.querySelectorAll('[data-pad],[data-direction]')) {
  const button = Number(el.dataset.pad || el.dataset.direction);
  el.classList.toggle('held', (mask & button) === button);
 }

}

function trackFinger(event) {
 const point = touchPoints.get(event.pointerId);
 if (!point) return;
 event.preventDefault();
 if (point.directional) {
  point.mask = touchDirection(event.clientX, event.clientY);
 } else {
  const button = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-pad]');
  point.mask = button && touchPad.contains(button) ? Number(button.dataset.pad) : 0;
 }
 updateTouchPad();
}

touchPad.addEventListener('pointerdown', event => {
 if (!running || event.button !== 0) return;
 const directional = dpad.contains(event.target);
 if (!directional && !event.target.closest('[data-pad]')) return;
 touchPoints.set(event.pointerId, {directional, mask: 0});
 touchPad.setPointerCapture(event.pointerId);
 trackFinger(event);
});
touchPad.addEventListener('pointermove', trackFinger);
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
 touchPad.addEventListener(type, event => {
  if (touchPoints.delete(event.pointerId)) updateTouchPad();
 });
}
touchPad.addEventListener('contextmenu', event => event.preventDefault());
window.addEventListener('duel-match', () => { touchPad.hidden = false; });
window.addEventListener('duel-end', () => { touchPad.hidden = true; });
document.addEventListener('fullscreenchange', () => {
 touchPoints.clear();
 updateTouchPad();
 if (document.fullscreenElement === byId('stage')) byId('stage').append(touchPad);
 else padDock.insertBefore(touchPad, deck);
});

function isGameKey(key){
 return key === ' ' || Object.hasOwn(tables[0],key) || Object.hasOwn(tables[1],key);
}
window.addEventListener('keydown', event=>{
 const key=event.key.toLowerCase();
 if(event.target?.closest?.('#gamepad-setup'))return;
 if((key==='enter'||key===' ') && event.target?.closest?.('#controls,#cartridge-tools'))return;
 if(!running || event.metaKey || event.ctrlKey || event.altKey || !isGameKey(key))return;
 event.preventDefault();
 if(!held.has(key))addKey(newPresses,key);
 held.add(key);
});
window.addEventListener('keyup',event=>{
 const key=event.key.toLowerCase();
 if(held.delete(key))event.preventDefault();
});
function release(){
 held.clear();
 touchPoints.clear();
 updateTouchPad();
 newPresses.fill(0);
}
window.addEventListener('blur',release);
document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
function end(){
 ++epoch;
 running = connecting = chapterMatch = speechPage = false;
 speechStart.fill(false);
 LocalDuel.stop();
 release();
 delete canvas.dataset.frame;
 window.dispatchEvent(new Event('duel-end'));
}
window.addEventListener('pagehide',end);
async function play(chosen,picks=team,bank=selectedBank,story=false){
 if(connecting)return;
 end();
 connecting=true;
 LocalDuel.unlockAudio();
 LocalDuel.setMuted(muted);
 const mine=epoch;
 const title = fullName(nameOf(picks[0])) + ' vs ' + fullName(nameOf(picks[1]));
 let beforeSpeech = '';
 mode=chosen;lastTeam=picks.slice();lastBank=bank;chapterMatch=story;
 const button=byId('launch');
 button.disabled=true;button.firstElementChild.textContent='LOADING…';
 setStatus('Loading cartridge…');
 const onError=error=>{
  if(mine!==epoch)return;
  end();
  showMenu(error.message || 'Could not start the emulator. Choose your fighters and try again.');
 };
 try{
  const started=await LocalDuel.start({
   bank,mode,team:lastTeam,canvas,getMasks:readMasks,getMuted:()=>muted,onError,
   onFrame:detail=>{
    if(mine!==epoch || !running)return;
    if (speechPage !== detail.roundSpeech) {
     speechPage = detail.roundSpeech;
     if (speechPage) {
      beforeSpeech = byId('status').textContent;
      setStatus('Enter / Start / Ki to advance');
     } else if (beforeSpeech) setStatus(beforeSpeech);
    }
    window.dispatchEvent(new CustomEvent('duel-frame',{detail}));
   }
  });
  if(!started || mine!==epoch)return;
  running=true;setView(story==='tournament'?'tournament':story?'story':'fight');
  byId('menu').hidden=true;byId('poster').hidden=true;canvas.hidden=false;
  byId('rematch').hidden=byId('choose').hidden=Boolean(story);
  byId('stage-name').textContent=stages[bank].name;canvas.focus({preventScroll:true});
  setStatus(title);
  window.dispatchEvent(new CustomEvent('duel-match',{detail:mode}));
  // The Start Battle button can be below the fold on a phone in landscape.
  if (matchMedia('(pointer:coarse)').matches && canvas.getBoundingClientRect().top < 0) {
   canvas.scrollIntoView({block:'start',behavior:'instant'});
  }
 }catch(error){onError(error);}
 finally{
  if(mine===epoch || !connecting){
   connecting=false;button.disabled=false;button.firstElementChild.textContent='START BATTLE';
  }
 }
}
byId('launch').onclick=()=>play(matchMode);
byId('rematch').onclick=()=>play(mode,lastTeam,lastBank);
function toSelect(){
 end();showMenu();drawSelections();
}
window.CustomDuel = {start:(picks,bank,context)=>play('solo',picks,bank,context)};
byId('choose').onclick=toSelect;byId('nav-versus').onclick=toSelect;
document.querySelector('.wordmark').onclick=event=>{event.preventDefault();window.ConsoleMenu.open()};
byId('audio').onclick=()=>{
 LocalDuel.unlockAudio();muted=!muted;LocalDuel.setMuted(muted);
 const button=byId('audio');button.title=muted?'Sound off':'Sound on';button.setAttribute('aria-label',muted?'Enable game audio':'Mute game audio');pressed(button,!muted);
};
// Safari on iPhone and embedded pages may only permit native fullscreen for video.
function expandGameInPage(){
 const stage=byId('stage');
 const dialog=document.createElement('dialog');
 dialog.id='expanded-game';dialog.setAttribute('aria-label','Expanded game');
 const close=document.createElement('button');close.type='button';close.textContent='Exit full screen';
 const viewport=document.createElement('div');viewport.className='expanded-viewport';
 dialog.append(close,viewport);document.body.append(dialog);
 viewport.append(stage);dialog.append(touchPad);
 touchPoints.clear();updateTouchPad();
 const restore=()=>{
  touchPoints.clear();updateTouchPad();
  padDock.insertBefore(stage,deck);padDock.insertBefore(touchPad,deck);dialog.remove();
  byId('full').focus({preventScroll:true});
 };
 close.onclick=()=>typeof dialog.close==='function'?dialog.close():restore();
 dialog.addEventListener('close',restore,{once:true});
 if(typeof dialog.showModal==='function')dialog.showModal();
 else {dialog.setAttribute('open','');close.focus();}
 if(!canvas.hidden)canvas.focus({preventScroll:true});
}
window.addEventListener('keydown',event=>{
 const dialog=byId('expanded-game');
 if(!dialog)return;
 const close=dialog.firstElementChild;
 if(event.key==='Escape'||(event.target===close && [' ','Enter'].includes(event.key))){
  event.preventDefault();event.stopImmediatePropagation();close.click();
 }
},true);
byId('full').onclick=async()=>{
 const stage=byId('stage');
 if(document.fullscreenElement){
  try{await document.exitFullscreen();}catch{setStatus('Could not exit full screen.');}
  return;
 }
 if(byId('expanded-game'))return;
 if(stage.requestFullscreen){try{await stage.requestFullscreen();return;}catch{/* Use the in-page view. */}}
 expandGameInPage();
};

// The cartridge plays the KO, winner animation, victory card and any earned move tip.
// Pick the next opponents in the web roster when the native game returns to selection.
let sawKnockout = false;
window.addEventListener('duel-end', () => { sawKnockout = false; });
window.addEventListener('duel-frame', ({detail}) => {
 if (currentView !== 'fight' || !running) return;
 if (sawKnockout && detail.nativeSelect) {
  if (window.ConsoleMenu?.inVersus()) window.ConsoleMenu.select(mode);
  else {toSelect();byId('launch').focus({preventScroll:true});}
  return;
 }
 if (!sawKnockout && (detail.p1HP === 0 || detail.p2HP === 0)) {
  sawKnockout = true;
  if (detail.p1HP || detail.p2HP) wins[mode][detail.p1HP ? 0 : 1]++;
  setStatus('K.O.');
 }
});

// Prime character previews for offline selection and warm the game while players choose.
for(const fighter of fighters){
 const image=new Image();
 image.src=duelAsset('assets/'+fighter.art+'.png');
}
function warmGame(){
 LocalDuel.prepare().catch(()=>{}); // Start battle retries and displays any loading error.
}
warmGame();
