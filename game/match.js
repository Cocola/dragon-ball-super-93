/* Quick matches use their own 60 Hz simulation. No cartridge or emulator. */
(function (root) {
  'use strict';
  const WIDTH = 352, FLOOR = 176, HEIGHT = 198;
  const keys = { kick: 1, punch: 2, special: 4, start: 8, up: 16, down: 32, left: 64, right: 128,
    ki: 256, fly: 512, dashLeft: 1024, dashRight: 2048, charge: 4096 };
  const K = keys, ATTACK = K.punch | K.kick | K.ki | K.special;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const roster = [
    // Art, display name, form, signature, energy, kick, energy origin above feet, charge origin, style
    ['ui','Goku','Ultra Instinct','Kamehameha','#39bcff',38,50,[-24,34],'fast'],
    ['blue','Vegeta','Super Saiyan Blue','Final Flash','#ffb623',36,55,[10,43],'fast'],
    ['beast','Gohan','Beast','Special Beam Cannon','#c57aff',38,51,[7,48],'pierce'],
    ['broly','Broly','Full Power','Gigantic Meteor','#92e941',40,62,[0,50],'heavy'],
    ['beerus','Beerus','God of Destruction','Sphere of Destruction','#d185ff',40,76,[7,99],'orb'],
    ['jiren','Jiren','Full Power','Power Impact','#ff6434',40,73,[-1,39],'heavy'],
    ['hit','Hit','Universe 6','Flash Fist Crush','#978aff',40,78,[9,38],'fast'],
    ['trunks','Trunks','Future Trunks','Burning Attack','#ffa636',38,45,[0,46],'fast'],
    ['god','Goku','Super Saiyan God','Kamehameha','#39bcff',38,49,[-12,39],'fast'],
    ['ego','Vegeta','Ultra Ego','Destruction','#cb66fa',38,54,[-6,46],'heavy'],
    ['rose','Goku Black','Super Saiyan Rosé','Black Kamehameha','#ff5eae',38,49,[-7,39],'fast'],
    ['golden-frieza','Frieza','Golden Frieza','Death Ball','#c476ff',40,76,[13,68],'orb'],
    ['ssb','Goku','Super Saiyan Blue','God Kamehameha','#39bcff',38,45,[-8,38],'fast'],
    ['moro','Moro','Planet-Eater','Energy Burst','#85e3ff',40,69,[0,41],'heavy'],
    ['granolah','Granolah','Cerealian Survivor','Precision Shot','#7aecbe',40,52,[3,43],'pierce'],
    ['black-frieza','Frieza','Black Frieza','Death Ball','#e885ff',40,75,[10,65],'orb']
  ].map(([id,name,form,move,color,kick,palm,charge,style]) => ({id,name,form,move,color,kick,palm,charge,style}));
  const stages = [
    ['arena-earth','Rocky Coast'], ['void','World of Void'], ['arena-glacier','Ice Field'],
    ['arena-namek','New Namek'], ['arena-future','West City'], ['arena-beerus','Beerus’s Planet'],
    ['arena-u6','Universe 6'], ['arena-forest','Forest'], ['arena-cereal','Planet Cereal'], ['orbit','Earth Orbit']
  ];
  // Wind-up, active time and recovery are measured in simulation ticks.
  const attacks = {
    punch: [5, 6, 9, 7, 74], kick: [10, 8, 14, 11, 80], sweep: [7, 8, 16, 10, 73],
    low: [4, 6, 9, 6, 61], ki: [10, 6, 14, 8, 0], special: [32, 29, 19, 28, 0]
  };
  function fighter(data, i) {
    return {data, i, face: i ? -1 : 1, x: i ? 267 : 85, alt: 0, vy: 0, push: 0,
      hp: 100, trail: 100, power: 55, hurt: 0, blocked: 0, guard: false, duck: false,
      flying: false, charging: false, moving: 0, dash: 0, dashDir: 0, previous: 0, buffer: 0,
      move: '', age: 0, spent: false, combo: 0, link: 0, warn: 0, hitAt: 0, walk: 0};
  }
  function frame(f, game) {
    if (game.winner !== null && game.endAge > 20) return f.i === game.winner ? 71 : 67;
    if (f.hurt) return f.hurt > 14 || f.alt > 10 ? 64 : 63;
    if (f.blocked || f.guard) return f.duck ? 14 : !f.alt && ['ui','god','ssb','rose'].includes(f.data.id) ? 1 : 12;
    const air = f.alt > 1 || f.flying;
    const wind = f.move && f.age < attacks[f.move][0];
    const recover = f.move && f.age >= attacks[f.move][0] + attacks[f.move][1] + 3;
    switch (f.move) {
      case 'special': return wind ? 75 : recover ? 1 : 77;
      case 'ki': return wind || recover ? 1 : 52;
      case 'low': return wind || recover ? 41 : 42;
      case 'sweep': return wind || recover ? 43 : 44;
      case 'punch': return air ? (wind || recover ? 45 : 46) : (wind || recover ? 31 : 32);
      case 'kick':
        if (air && f.data.id === 'beast') return wind || recover ? 127 : 126;
        if (air) return wind || recover ? 47 : 48;
        return wind || recover ? (f.data.kick === 38 ? 37 : 35) : f.data.kick;
    }
    if (f.charging) return 74;
    if (f.dash) return f.face === f.dashDir ? 18 : 20;
    if (air) return f.moving ? 9 : f.flying ? 16 : f.vy > 0 ? 8 : 11;
    if (f.duck) return 6;
    if (f.moving) return [3,4,5,4][Math.floor(f.walk / 7) % 4];
    return 1 + (Math.floor(game.time / 30) % 2);
  }

  class Match {
    constructor(first, second, cpu = true, random = Math.random) {
      this.players = [fighter(first, 0), fighter(second, 1)];
      this.cpu = cpu;
      this.random = random;
      this.time = 0;
      this.intro = 42;
      this.freeze = 0;
      this.events = [];
      this.shots = [];
      this.effects = [];
      this.clash = null;
      this.winner = null;
      this.endAge = 0;
      this.think = 0;
      this.plan = 0;
    }
    get seconds() { return Math.max(0, 99 - Math.floor(this.time / 60)); }
    cpuInput() {
      const [a, b] = this.players;
      if (this.clash) return this.clash.age % 16 === 2 ? K.punch : 0;
      if (this.time < 60) return 0;
      if (--this.think > 0) return this.plan;
      const d = Math.abs(b.x - a.x), r = this.random();
      const forward = b.face > 0 ? K.right : K.left, back = forward === K.left ? K.right : K.left;
      this.think = 12 + Math.floor(this.random() * 20);
      let action = 0;
      if (b.move || b.hurt) this.think = 4;
      else if (a.move === 'special' && a.age < 22 && b.power >= 50 && r < .68) action = K.special;
      else if ((a.move || this.shots.some(s => s.owner === a)) && r < .28) action = back;
      else if (!b.flying && a.alt > 37 && r < .66) action = K.fly;
      else if (b.flying && a.alt < 10 && r < .55) action = K.fly;
      else if (d > 91 && r < .16 && b.power >= 50) action = K.special;
      else if (d > 90 && r < .34 && b.power >= 10) action = K.ki;
      else if (d > 116 && b.power < 18 && r < .48) action = K.charge;
      else if (d > 71) action = forward | (r > .88 ? K.up : 0);
      else if (r < .42) action = (r < .25 ? K.punch : K.kick) | (r < .1 ? K.down : 0);
      else if (r < .63) action = back;
      else if (r < .70) action = forward | K.up;
      this.plan = action;
      return action;
    }
    effect(x, y, color, size, life = 12) {
      this.effects.push({x, y, color, size, life, total: life});
    }
    strike(a, b, damage, kind, contactY) {
      if (b.move === 'special' && b.age >= attacks.special[0] && kind !== 'special') return;
      const guard = b.guard || b.blocked > 0;
      const amount = guard ? (kind === 'special' ? 5 : kind === 'ki' ? 1 : 0) : damage;
      b.hp = Math.max(0, b.hp - (this.cpu && a.i === 1 ? Math.ceil(amount * .72) : amount));
      b.push = a.face * (guard ? 1.5 : kind === 'special' ? 8 : kind === 'punch' ? 1.45 : 3.6);
      if (guard) {
        b.blocked = 10;
      } else {
        b.move = '';
        b.dash = 0;
        b.charging = false;
        b.hurt = kind === 'special' ? 30 : kind === 'punch' ? 13 : 17;
        b.hitAt = this.time;
        b.power = Math.min(100, b.power + damage * .55);
        if (kind === 'special' || kind === 'sweep') {
          b.flying = false;
          b.vy = 3.1;
        }
        if (kind !== 'ki' && kind !== 'special') a.power = Math.min(100, a.power + damage * 1.4);
        a.combo = a.link ? a.combo + 1 : 1;
        a.link = 32;
      }
      this.freeze = guard ? 2 : kind === 'special' ? 9 : kind === 'kick' ? 5 : 3;
      this.events.push(guard ? 'block' : kind === 'kick' || kind === 'sweep' ? 'kick' : 'hit');
      this.effect(b.x - a.face * 13, contactY, guard ? '#76d9ff' : '#ffc134', kind === 'special' ? 25 : 14);
    }
    input(f, mask) {
      const pressed = mask & ~f.previous;
      f.previous = mask;
      const charge = !!(mask & K.charge) || (mask & 3) === 3;
      if (f.buffer > 0) f.buffer--;
      if (charge) f.buffer = 0;
      else if (pressed & ATTACK) {
        f.request = pressed & ATTACK;
        f.buffer = 8;
      }
      f.moving = 0;
      f.guard = f.duck = f.charging = false;
      if (f.hurt || f.blocked) return;
      if (f.move) {
        if (f.spent && (f.move === 'punch' || f.move === 'low') && f.age > 10 && f.buffer) f.move = '';
        else return;
      }
      const dx = Number(!!(mask & K.right)) - Number(!!(mask & K.left));
      if (pressed & K.fly) {
        f.flying = !f.flying;
        f.vy = 0;
        if (f.flying) f.alt = Math.max(f.alt, 40);
        this.events.push('jump');
      }
      f.duck = !!(mask & K.down) && !f.flying && !f.alt;
      if (pressed & K.up && !f.flying && !f.alt) {
        f.vy = 6.35;
        this.events.push('jump');
      }
      if (f.buffer) {
        f.buffer = 0;
        const key = f.request;
        const move = key & K.special ? 'special' : key & K.ki ? 'ki' : key & K.kick ?
          (f.duck ? 'sweep' : 'kick') : (f.duck ? 'low' : 'punch');
        const cost = move === 'special' ? 50 : move === 'ki' ? 10 : 0;
        if (f.power >= cost) {
          f.move = move;
          f.dash = f.age = f.warn = 0;
          f.power -= cost;
          f.spent = false;
          f.target = null;
          if (move === 'special') this.events.push('super');
          if (!cost) this.events.push('swing');
          return;
        }
        f.warn = 55;
      }
      if (charge) {
        f.charging = true;
        f.power = Math.min(100, f.power + .85);
        if (f.power >= 50) f.warn = 0;
        return;
      }
      if (pressed & (K.dashLeft | K.dashRight)) {
        f.dash = 10;
        f.dashDir = pressed & K.dashLeft ? -1 : 1;
        this.events.push('dash');
      }
      if (f.dash) {
        f.x += f.dashDir * 5.2;
        f.dash--;
      } else {
        f.guard = dx * f.face < 0;
        f.moving = dx;
        f.walk += Math.abs(dx);
        f.x += dx * (f.duck ? .4 : f.guard ? 1.05 : f.data.style === 'heavy' ? 1.62 : 1.93);
        if (f.flying) f.alt = clamp(f.alt + ((mask & K.up ? 1 : 0) - (mask & K.down ? 1 : 0)) * 2.2, 22, 68);
      }
    }
    physics(f) {
      if (f.hurt) f.hurt--;
      if (f.blocked) f.blocked--;
      if (f.link) f.link--;
      if (f.warn) f.warn--;
      f.trail = Math.max(f.hp, f.trail - .45);
      f.power = Math.min(100, f.power + .044);
      f.x += f.push;
      f.push *= .83;
      if (f.flying) {
        if (f.alt < 22) f.alt = Math.min(22, f.alt + 3);
      } else if (f.alt || f.vy) {
        f.alt = clamp(f.alt + f.vy, 0, 68);
        f.vy = f.alt ? f.vy - .32 : 0;
      }
      if (f.move) {
        f.age++;
        const [wind, active, end] = attacks[f.move];
        if (f.age >= wind + active + end) f.move = '';
      }
    }
    separate() {
      const [a,b] = this.players;
      const side = a.x <= b.x ? 1 : -1;
      const gap = Math.abs(a.alt - b.alt) < 38 ? 39 : 0;
      const overlap = Math.max(0, gap - Math.abs(a.x - b.x));
      a.x = clamp(a.x - side * overlap * .5, 32, WIDTH - 32);
      b.x = clamp(b.x + side * overlap * .5, 32, WIDTH - 32);
      if ((b.x - a.x) * side < gap) {
        if (a.x === 32 || a.x === WIDTH - 32) b.x = a.x + side * gap;
        else a.x = b.x - side * gap;
      }
      if (!a.move && !a.hurt) a.face = side;
      if (!b.move && !b.hurt) b.face = -side;
    }
    checkAttack(a, b) {
      if (!a.move || a.spent) return;
      const [wind, active,, damage, reach] = attacks[a.move];
      if (a.age < wind || a.age >= wind + active) return;
      const x = (b.x - a.x) * a.face;
      if (a.move === 'ki') {
        a.spent = true;
        this.events.push('ki');
        this.shots.push({owner: a, x: a.x + a.face * Math.min(x - 6, 36),
          y: FLOOR - a.alt - 47, dx: a.face * 4.2, dy: clamp((a.alt - b.alt + 7) / Math.max(x / 4.2, 1), -1.6, 1.6)});
      } else if (a.move === 'special') {
        if (b.move === 'special' && b.age > 0 && b.age <= wind) {
          this.clash = {age: 0, lead: 0, last: this.players.map(p => p.previous)};
          a.age = b.age = wind;
          a.spent = b.spent = true;
          this.events.push('clash');
          return;
        }
        if (x > 0 && a.age >= wind + Math.min(10, Math.floor(x / 21))) {
          a.spent = true;
          a.target = {x:b.x, y:FLOOR - b.alt - 39};
          this.strike(a, b, damage + (a.data.style === 'heavy' ? 3 : 0), 'special', a.target.y);
        }
      } else {
        const height = a.move === 'sweep' ? 10 : a.move === 'low' ? 30 :
          a.move === 'kick' ? (a.alt ? 21 : 61) : (a.alt ? 34 : 50);
        const point = a.alt + height - b.alt;
        if (x > 0 && x <= reach && point > -4 && point < (b.duck ? 44 : 79)) {
          a.spent = true;
          this.strike(a, b, damage + (a.data.style === 'heavy' ? 1 : 0), a.move, FLOOR - a.alt - height);
        }
      }
    }
    projectiles() {
      for (const s of this.shots) {
        s.x += s.dx;
        s.y += s.dy;
        for (const t of this.shots) {
          if (s.owner !== t.owner && !s.dead && !t.dead && Math.hypot(s.x - t.x, s.y - t.y) < 14) {
            s.dead = t.dead = true;
            this.effect(s.x, s.y, '#b7f5ff', 18);
            this.events.push('clash');
          }
        }
        const b = this.players[1 - s.owner.i];
        if (!s.dead && Math.abs(s.x - b.x) < 17 && Math.abs(s.y - FLOOR + b.alt + 36) < 35) {
          this.strike(s.owner, b, 8, 'ki', s.y);
          s.dead = true;
        }
      }
      this.shots = this.shots.filter(s => !s.dead && s.x > -10 && s.x < WIDTH + 10);
    }
    struggle(masks) {
      const c = this.clash;
      c.age++;
      for (let i=0; i<2; i++) {
        if ((masks[i] & ~c.last[i]) & ATTACK) c.lead += i ? -1 : 1;
        c.last[i] = masks[i];
      }
      if (c.age >= 142 || Math.abs(c.lead) >= 10) {
        if (c.lead === 0) {
          for (const p of this.players) { p.move = ''; p.push = -p.face * 5; }
          this.events.push('clash');
        } else {
          const i = c.lead > 0 ? 0 : 1;
          const a = this.players[i], b = this.players[1-i];
          a.target = {x:b.x, y:FLOOR - b.alt - 39};
          this.strike(a,b,32,'special',a.target.y);
        }
        this.clash = null;
      }
    }
    step(first = 0, second = 0) {
      this.events.length = 0;
      if (this.freeze > 0) { this.freeze--; return; }
      for (const e of this.effects) e.life--;
      this.effects = this.effects.filter(e => e.life > 0);
      const [a,b] = this.players;
      if (this.winner !== null) {
        if (++this.endAge === 35) this.events.push('win');
        for (const p of this.players) {
          p.alt = Math.max(0, p.alt - 4);
          p.x = clamp(p.x + p.push, 39, WIDTH-39);
          p.push *= .81;
        }
        return;
      }
      if (this.intro > 0) { this.intro--; return; }
      const masks = [first, this.cpu ? this.cpuInput() : second];
      if (this.clash) this.struggle(masks);
      else {
        this.time++;
        for (const f of this.players) {
          this.physics(f);
          this.input(f, masks[f.i]);
        }
        this.separate();
        this.checkAttack(a, b);
        if (!this.clash) { this.checkAttack(b, a); this.projectiles(); }
      }
      if (!a.hp || !b.hp || !this.seconds) {
        this.winner = a.hp === b.hp ? -1 : a.hp > b.hp ? 0 : 1;
        this.events.push('finish');
        this.clash = null;
        this.shots.length = 0;
        for (const f of this.players) {
          f.charging = false;
          f.move = '';
          f.hurt = 20;
        }
      }
    }
  }
  const api = { Match, roster, stages, keys, frame, WIDTH, HEIGHT, FLOOR };
  if (typeof module !== 'undefined') module.exports = api;
  else root.DuelArcade = api;
})(globalThis);
