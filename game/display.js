/* Each body cel stays at the pixel scale of the reviewed sprite boards. */
(() => {
  'use strict';
  const {WIDTH: W, HEIGHT: H, FLOOR, frame} = window.DuelArcade;
  const root = 'player/assets/';
  const pictures = new Map();
  const sprites = new Map();
  let manifest;
  const load = url => {
    if (!pictures.has(url)) pictures.set(url, new Promise((resolve,reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => { pictures.delete(url); reject(new Error('Missing artwork')); };
      img.src = url;
    }));
    return pictures.get(url);
  };
  const assets = () => manifest ||= fetch('arcade/fighters.json')
    .then(r => { if (!r.ok) throw new Error('Missing roster'); return r.json(); })
    .catch(e => { manifest = null; throw e; });
  async function prepare(players, stage) {
    const data = await assets();
    const [background] = await Promise.all([load(root + stage + '.png'), ...players.map(async ({id}) => {
      const [sheet, portrait] = await Promise.all([load('arcade/images/' + data[id].file), load(root + id + '-portrait.png')]);
      sprites.set(id, {...data[id], sheet, portrait});
    })]);
    return background;
  }

  function renderer(canvas) {
    const surface = document.createElement('canvas');
    surface.width = W;
    surface.height = H;
    const c = surface.getContext('2d', {alpha:false});
    const hud = canvas.getContext('2d', {alpha:false});
    hud.imageSmoothingEnabled = c.imageSmoothingEnabled = false;
    const ink = '#100f26';
    function line(x, y, tx, ty, color, size) {
      c.beginPath(); c.moveTo(x,y); c.lineTo(tx,ty); c.strokeStyle = color; c.lineWidth = size; c.stroke();
    }
    function circle(x, y, r, color, squeeze=1) {
      c.beginPath(); c.ellipse(x,y,r,r*squeeze,0,0,Math.PI*2); c.fillStyle = color; c.fill();
    }
    function orb(x, y, r, color, t) {
      const s = r + Math.sin(t * .28) * 1.6;
      circle(x,y,s*1.7,color+'50');
      circle(x,y,s+1,color);
      circle(x,y,s*.81,'#fff');
      for (let i=0; i<6; i++) {
        const a = i * Math.PI / 3 + t * .14;
        line(x + Math.cos(a)*s, y + Math.sin(a)*s, x + Math.cos(a)*s*1.4, y + Math.sin(a)*s*1.4, '#ffffffcc', 1);
      }
    }
    function aura(f,t) {
      const x = f.x, y = FLOOR - f.alt, color = f.data.color;
      circle(x,y-38,35,color+'43',1.45);
      for (let i=0; i<23; i++) {
        const dx = Math.cos(i * 3.73)*34;
        const dy = (i * 13 + t * 1.75) % 92;
        line(x+dx,y-dy,x+dx*.9,y-dy-9-i%10,i%3 ? color+'c9' : '#fff',i%3+1);
      }
    }
    function fighter(f, game, alternate) {
      const art = sprites.get(f.data.id);
      const pose = frame(f, game);
      const [cell,shift] = art.poses[alternate ? 1 : 0][pose];
      const [x,y,w,h] = art.cells[cell];
      const px = Math.round(f.x), py = FLOOR - Math.round(f.alt);
      const left = pose === 67 ? -Math.round(w*.5) : shift;
      c.save();
      c.translate(px,py);
      c.scale(f.face,1);
      if (f.dash) {
        c.globalAlpha = .32;
        c.drawImage(art.sheet,x,y,w,h,left-12*f.face*f.dashDir,-h,w,h);
        c.globalAlpha = 1;
      }
      c.drawImage(art.sheet,x,y,w,h,left,-h,w,h);
      c.restore();
      if (pose === 75) {
        const [dx,dy] = f.data.charge;
        orb(px+dx*f.face,py-dy,5+f.age*.26,f.data.color,game.time);
      }
      return {x:px+(left+w-3)*f.face, y:py-f.data.palm};
    }
    function fire(f,hand,game) {
      const {x,y} = hand;
      const t = game.time + (game.clash?.age || 0);
      const target = game.players[1-f.i];
      const color = f.data.color;
      const r = f.data.style === 'pierce' ? 5 : f.data.style === 'orb' ? 17 : 10;
      let tx = f.target?.x ?? target.x, ty = f.target?.y ?? FLOOR - target.alt - 39;
      if (game.clash) {
        const [a,b] = game.players, ratio = .5 + game.clash.lead * .034;
        tx = a.x + (b.x-a.x)*ratio;
        ty = FLOOR - 47 - a.alt - (b.alt-a.alt)*ratio;
      } else {
        const amount = Math.min(1,(f.age-31)*22 / Math.max(1,Math.abs(tx-x)));
        tx = x+(tx-x)*amount; ty = y+(ty-y)*amount;
      }
      line(x,y,tx,ty,color+'6e',r*2.7);
      line(x,y,tx,ty,color,r*2);
      line(x,y,tx,ty,'#fff',r*1.44);
      orb(x,y,Math.min(11,r*.9),color,t);
      orb(tx,ty,game.clash ? 22 : r*1.53,color,t);
      for (let i=0; i<7; i++) {
        const u=(t*.075 + i*.13)%1, off=(i%2 ? 1:-1)*(r+2+i*.6);
        const sx=x+(tx-x)*u, sy=y+(ty-y)*u+off;
        line(sx,sy,sx+(tx-x)*.12,sy+(ty-y)*.12,'#fff',1);
      }
    }
    function label(str,x,y,size,color='#fff',align='center',border=3) {
      hud.font = 'italic 800 '+size+'px Barlow, Impact, sans-serif';
      hud.textAlign = align;
      hud.lineJoin = 'round';
      hud.lineWidth = border;
      hud.strokeStyle = ink;
      hud.strokeText(str, x, y);
      hud.fillStyle = color;
      hud.fillText(str, x, y);
    }
    function status(f, game) {
      const side = f.i ? -1 : 1, x = f.i ? W-9 : 9, align = f.i ? 'right':'left';
      const hue = f.i ? '#63dbff' : '#ffcc3b';
      hud.save();
      hud.translate(x,6);
      hud.scale(side,1);
      const rect=(x,y,w,h,col) => {hud.fillStyle=col;hud.fillRect(x,y,w,h);};
      rect(0,0,25,25,ink); rect(1,1,23,23,hue);
      rect(2,2,21,21,'#282337');
      hud.drawImage(sprites.get(f.data.id).portrait,1,1,23,23);
      rect(25,1,123,20,ink+'9f');
      rect(24,10,125,13,ink);
      rect(25,11,123,6,'#56233b');
      rect(25,11,123*f.trail/100,6,'#e34532');
      rect(25,11,123*f.hp/100,6,f.hp > 20 ? '#f5ad16':'#de421c');
      rect(25,11,123*f.hp/100,3,f.hp > 20 ? '#fff065':'#ff9673');
      rect(25,18,123,4,'#293350');
      rect(25,18,123*f.power/100,4,f.power>=50 ? '#44cfff':'#468ae0');
      rect(86,18,1,4,ink);
      hud.restore();
      label(f.data.name.toUpperCase(),x+side*28,15,9,'white',align,1.3);
      label(f.i ? (game.cpu?'CPU':'P2') : 'P1',x+side*145,15,8,hue,f.i?'left':'right',1.5);
      if (f.warn) label('CHARGE KI',x+side*28,39,9,'#ffec9f',align);
      else if (f.link && f.combo > 1) label(f.combo+' HITS',x+side*28,43,13,hue,align);
      else if (f.move==='special') label(f.data.move.toUpperCase(),x+side*28,41,10,hue,align);
    }
    function draw(game,background) {
      c.drawImage(background,0,18,256,202,0,0,W,H);
      c.save();
      if (game.freeze > 2) c.translate(game.freeze%2 ? 1:-1,1);
      const [a,b] = game.players;
      for (const f of game.players) {
        circle(f.x,FLOOR,27-f.alt*.13,'#100c20ad',.19);
        if (f.charging || (f.move==='special' && f.age<32)) aura(f,game.time);
      }
      const hands = game.players.map(f => fighter(f,game,f.i && a.data.id === b.data.id));
      for (const f of game.players) {
        if (f.move==='special' && f.age>=32 && f.age<61) fire(f,hands[f.i],game);
      }
      for (const s of game.shots) {
        line(s.x-s.dx*4,s.y-s.dy*4,s.x,s.y,s.owner.data.color+'99',7);
        orb(s.x,s.y,6,s.owner.data.color,game.time);
      }
      for (const e of game.effects) {
        const p = 1-e.life/e.total;
        for (let j=0; j<12; j++) {
          const a=j*Math.PI/6, r=e.size*(.8+p)*(j%2 ? 1 : .65);
          line(e.x+Math.cos(a)*r*p,e.y+Math.sin(a)*r*p,e.x+Math.cos(a)*r,e.y+Math.sin(a)*r,e.color,3);
        }
        circle(e.x,e.y,e.size*(1-p)*.67,'#fff');
      }
      c.restore();
      hud.setTransform(3,0,0,3,0,0);
      hud.drawImage(surface,0,0);
      game.players.forEach(f=>status(f,game));
      label(String(game.seconds).padStart(2,'0'),W/2,27,22,'#fff','center',4);
      if (game.intro || game.winner !== null || game.clash) {
        if (game.clash) label('TAP ATTACK TO PUSH!',W/2,181,14,'#ffe04c');
        else label(game.intro ? 'FIGHT!' : game.seconds ? 'K.O.' : 'TIME!',W/2,96,34,'#ffd233','center',5);
      }
    }
    return draw;
  }
  window.ArcadeDisplay = {prepare, renderer};
})();
