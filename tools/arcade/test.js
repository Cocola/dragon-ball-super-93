/* Run with Node.js. The simulation tests do not need art assets or a DOM. */
'use strict';
const assert = require('node:assert/strict');
const { Match, roster, stages, keys: K, frame, WIDTH } = require('../../game/match.js');
const advance=(game,n,...masks)=>{for(let i=0;i<n;i++)game.step(...masks);};
function ready(cpu=false,first=roster[0],second=roster[1]) {
  let seed=93;
  const game=new Match(first,second,cpu,()=>((seed=seed*16807%2147483647)/2147483647));
  advance(game,42);
  return game;
}
assert.equal(roster.length,16);
assert.equal(stages.length,10);
for(const data of roster) {
  const match=ready(false,data);
  const [a,b]=match.players;
  advance(match,1,K.fly);
  assert(a.flying && a.alt>0);
  advance(match,1,K.kick);
  advance(match,11);
  assert.equal(frame(a,match),data.id==='beast'?126:48);
  advance(match,24);
  advance(match,1,K.special);
  assert(a.power<10);
  advance(match,43);
  assert(b.hp<100 && a.hp===100);
  advance(match,52);
  advance(match,61,K.charge);
  assert(a.power>=50);
  assert(a.charging);
  assert.equal(frame(a,match),74);
}
{
  const match=ready();
  const [a,b]=match.players;
  a.x=144;b.x=208;
  advance(match,8,K.punch,K.right);
  assert.equal(b.hp,100);
  advance(match,19);
  advance(match,12,K.kick);
  assert(b.hp<100);
}
{
  const match=ready();
  advance(match,1,K.ki,K.ki);
  advance(match,25);
  assert.equal(match.shots.length,0);
  assert(match.players.every(f=>f.hp===100));
}
for(const side of [0,1]) {
  const game=ready();
  game.step(K.special,K.special);
  advance(game,33);
  assert(game.clash);
  for(let i=0;i<36;i++) {
    const taps=[0,0]; taps[side]=i%2?K.punch:0;
    game.step(...taps);
  }
  assert(!game.clash);
  assert.equal(game.players[side].hp,100);
  assert(game.players[1-side].hp<100);
}
for (const [i,first] of roster.entries()) {
  const g=ready(true,first,roster[(i+1)%roster.length]);
  for(let n=0;n<7200 && g.winner===null;n++) {
    g.step();
    for(const f of g.players) {
      assert(f.x>0 && f.x<WIDTH && f.alt>=0 && f.alt<90);
      assert(f.hp>=0 && f.hp<=100 && f.power>=0 && f.power<=100);
      assert(Number.isInteger(frame(f,g)));
    }
  }
  assert.equal(g.winner,1);
  advance(g,100);
  assert.equal(frame(g.players[0],g),67);
  assert.equal(frame(g.players[1],g),71);
}
console.log('16 fighters, 10 stages, flight, air kicks, supers, charging, guard, projectiles, both clash outcomes and CPU KOs passed.');

// Compare both views of the virtual pad with the physical player's masks.
const vm = require('node:vm');
const source = require('node:fs').readFileSync(require.resolve('../../game/player/controller.js'),'utf8');
for (const controller of ['arcade','cartridge']) {
  const pad = {dataset:{controller}};
  vm.runInNewContext(source,{document:{querySelector:()=>pad}});
  const buttons = [...pad.innerHTML.matchAll(/<button[^>]+>/g)].map(m=>m[0]);
  const bitFor = label => Number(buttons.find(s=>s.includes('aria-label="'+label))
    ?.match(/data-(?:pad|direction)="(\d+)"/)?.[1]);
  const bindings = {X:K.fly,Y:K.punch,A:K.ki,B:K.kick,'Dash left':K.dashLeft,'Dash right':K.dashRight,
    Jump:K.up,Left:K.left,Right:K.right,Crouch:K.down,Select:K.special,Start:K.start,
    'Charge ki':controller==='arcade'?K.charge:K.punch|K.kick};
  if (controller==='arcade') bindings['Super attack']=K.special;
  for (const [label,bit] of Object.entries(bindings)) assert.equal(bitFor(label),bit,controller+' '+label);
}
console.log('Controller bindings verified in both players.');
