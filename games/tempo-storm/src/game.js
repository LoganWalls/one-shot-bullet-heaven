// game.js — core game loop, entities, weapons, enemies, upgrades.
import {
  playerSVG, enemySVG, bulletSVG, pickupSVG, ringSVG, slashSVG,
  damageTextSVG, defsSVG,
} from './sprites.js';

const WORLD = { w: 3600, h: 2600 };
const SVGNS = 'http://www.w3.org/2000/svg';

// ---------- pooled SVG element manager ----------
class Pool {
  constructor(container, makeHTML) {
    this.container = container;
    this.makeHTML = makeHTML;
    this.free = [];
    this.active = new Set();
  }
  obtain() {
    let el = this.free.pop();
    if (!el) {
      el = document.createElementNS(SVGNS, 'g');
      el.innerHTML = this.makeHTML();
      this.container.appendChild(el);
    }
    el.style.display = '';
    this.active.add(el);
    return el;
  }
  release(el) {
    el.style.display = 'none';
    this.active.delete(el);
    this.free.push(el);
  }
  setTransform(el, x, y, extra = '') {
    el.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)}) ${extra}`);
  }
}

// ---------- weapon definitions ----------
export const WEAPONS = {
  arpeggio: {
    name: 'Arpeggio', maxLevel: 8, icon: '🎵',
    desc: l => `Fires ${1 + Math.floor(l / 2)} note${l >= 3 ? 's' : ''} at the nearest enemy.` + (l === 1 ? '' : ` Lv ${l}.`),
  },
  bassdrop: {
    name: 'Bass Drop', maxLevel: 6, icon: '🔊',
    desc: l => `A sub-bass shockwave blasts enemies away every few seconds. Lv ${l}.`,
  },
  tremolo: {
    name: 'Tremolo', maxLevel: 6, icon: '🌀',
    desc: l => `A shimmering aura shreds anything near you. Radius ${70 + l * 12}. Lv ${l}.`,
  },
  staccato: {
    name: 'Staccato', maxLevel: 6, icon: '⚡',
    desc: l => `Rapid-fire jabs in your facing direction. ${3 + l} shots/volley. Lv ${l}.`,
  },
};

const PASSIVES = {
  tempo: { name: 'Tempo', maxLevel: 5, icon: '⏩', desc: '+12% attack speed per level.' },
  crescendo: { name: 'Crescendo', maxLevel: 5, icon: '📈', desc: '+15% damage per level.' },
  footwork: { name: 'Footwork', maxLevel: 5, icon: '👟', desc: '+10% move speed per level.' },
  magnetism: { name: 'Magnetism', maxLevel: 5, icon: '🧲', desc: '+30% pickup radius per level.' },
  fortissimo: { name: 'Fortissimo', maxLevel: 5, icon: '❤️', desc: '+25 max HP and heal 25 per level.' },
  pierce: { name: 'Reverb', maxLevel: 3, icon: '🔁', desc: 'Projectiles pierce +1 enemy.' },
};

// ---------- enemy archetypes ----------
const ENEMY_TYPES = {
  blob: { hp: 22, speed: 85, r: 16, dmg: 8, xp: 2, mass: 1, svg: 'blob' },
  squeak: { hp: 10, speed: 190, r: 11, dmg: 6, xp: 1, mass: 0.7, svg: 'squeak' },
  boom: { hp: 90, speed: 60, r: 21, dmg: 16, xp: 4, mass: 4, svg: 'boom' },
  elite: { hp: 320, speed: 78, r: 26, dmg: 22, xp: 10, mass: 8, svg: 'elite' },
  boss: { hp: 1400, speed: 55, r: 44, dmg: 30, xp: 60, mass: 30, svg: 'boss' },
};

function rand(a, b) { return a + Math.random() * (b - a); }
function dist2(a, b) { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; }

export class Game {
  constructor({ svg, audio, hud }) {
    this.svg = svg;
    this.audio = audio;
    this.hud = hud;
    this.camera = svg.querySelector('#camera');
    this.reset();
  }

  reset() {
    // wipe pools' containers
    for (const id of ['#floor', '#fx-back', '#entities', '#fx-front', '#screenfx']) {
      this.svg.querySelector(id).innerHTML = '';
    }
    this.svg.querySelector('#defs').innerHTML = defsSVG();
    this.drawFloor();

    this.pools = {
      bullet: new Pool(this.svg.querySelector('#entities'), bulletSVG),
      enemy: new Pool(this.svg.querySelector('#entities'), () => enemySVG('blob')),
      pickup: new Pool(this.svg.querySelector('#entities'), pickupSVG),
      fx: new Pool(this.svg.querySelector('#fx-front'), slashSVG),
      ring: new Pool(this.svg.querySelector('#fx-back'), ringSVG),
    };
    // per-kind enemy pools (need distinct art)
    this.enemyPools = {};
    for (const kind of Object.keys(ENEMY_TYPES)) {
      this.enemyPools[kind] = new Pool(this.svg.querySelector('#entities'), () => enemySVG(kind));
    }
    this.dmgPool = new Pool(this.svg.querySelector('#fx-front'), () => damageTextSVG('0'));

    // player
    this.player = {
      x: WORLD.w / 2, y: WORLD.h / 2,
      hp: 100, maxHp: 100, speed: 250, facing: { x: 1, y: 0 },
      level: 1, xp: 0, xpNext: 6, magnet: 90,
      dmgMul: 1, rateMul: 1, pierce: 0,
      iframe: 0,
      el: null,
    };
    this.player.el = document.createElementNS(SVGNS, 'g');
    this.player.el.innerHTML = playerSVG();
    this.svg.querySelector('#entities').appendChild(this.player.el);

    this.weapons = { arpeggio: 1 }; // owned weapons w/ levels
    this.passives = {};
    this.cooldowns = { arpeggio: 0.4, bassdrop: 0, tremolo: 0, staccato: 0 };
    this.tremoloPhase = 0;

    this.enemies = [];
    this.bullets = [];
    this.pickups = [];
    this.rings = [];
    this.texts = [];
    this.kills = 0;
    this.time = 0;
    this.running = false;
    this.over = false;
    this.paused = false;

    this.combo = 0; this.comboTimer = 0;
    this.spawnBudget = 0;
    this.nextEliteAt = 75;
    this.nextBossAt = 180;
    this.bossAlive = false;

    // spatial grid
    this.grid = new Map();
    this.cellSize = 72;

    this.keys = new Set();
    this._bindInput();

    // beat sync: spawn pulses & visual beat
    this.audio.clearBeatCallbacks();
    this.pendingSpawns = [];
    this.audio.onBeat((beat) => this.onBeat(beat));
  }

  drawFloor() {
    const f = this.svg.querySelector('#floor');
    f.innerHTML = `
      <rect x="0" y="0" width="${WORLD.w}" height="${WORLD.h}" fill="url(#staffPattern)"/>
      <rect x="8" y="8" width="${WORLD.w - 16}" height="${WORLD.h - 16}" fill="none" stroke="rgba(255,215,94,0.28)" stroke-width="6" rx="18"/>`;
  }

  _bindInput() {
    this._onKeyDown = (e) => {
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') { this.togglePause(); return; }
      this.keys.add(k);
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    };
    this._onKeyUp = (e) => this.keys.delete(e.key.toLowerCase());
    this._onVisibility = () => {
      if (document.hidden && this.running && !this.over && !this.paused) this.togglePause(true);
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  togglePause(force) {
    if (!this.running || this.over) return;
    if (!document.getElementById('levelup').classList.contains('hidden')) return; // modal owns the pause
    this.paused = force !== undefined ? force : !this.paused;
    const el = document.getElementById('pausemark');
    if (el) el.classList.toggle('hidden', !this.paused);
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    document.removeEventListener('visibilitychange', this._onVisibility);
  }

  // ---------------- beat-driven spawning ----------------
  onBeat(beat) {
    if (!this.running || this.paused || this.over) return;
    this.hud.pulseBeat();
    // base pressure grows with time
    const t = this.time;
    this.spawnBudget += 0.4 + t / 70;
    if (beat % 4 === 0) { // every bar, burst spawn
      this.spawnBudget += 1.5 + t / 40;
    }
    this._spawnQueue = true;
  }

  _spawnFromBudget() {
    if (!this._spawnQueue) return;
    this._spawnQueue = false;
    const t = this.time;
    let count = Math.min(this.spawnBudget, 6);
    this.spawnBudget -= count;

    // pick type based on elapsed time
    for (let i = 0; i < count; i++) {
      let kind = 'blob';
      const r = Math.random();
      if (t > 40 && r < 0.28) kind = 'squeak';
      if (t > 90 && r < 0.16) kind = 'boom';
      this.spawnEnemy(kind);
    }

    // elites & boss on schedule
    if (t >= this.nextEliteAt) {
      this.spawnEnemy('elite');
      this.nextEliteAt += 45;
    }
    if (t >= this.nextBossAt && !this.bossAlive) {
      this.spawnEnemy('boss');
      this.bossAlive = true;
      this.nextBossAt += 240;
    }

    // cap (never cull bosses/elites — they are events, not crowd filler)
    if (this.enemies.length > 150) {
      const culled = [];
      this.enemies.sort((a, b) => dist2(a, this.player) - dist2(b, this.player));
      let n = this.enemies.length - 150;
      for (let i = this.enemies.length - 1; i >= 0 && n > 0; i--) {
        const e = this.enemies[i];
        if (e.kind === 'boss' || e.kind === 'elite') continue;
        this._killEnemy(e, false);
        n--;
      }
    }
  }

  spawnEnemy(kind) {
    const base = ENEMY_TYPES[kind];
    // spawn just outside the view
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.max(this.vw, this.vh) * 0.62 + rand(30, 140);
    let x = this.player.x + Math.cos(ang) * rad;
    let y = this.player.y + Math.sin(ang) * rad;
    x = Math.min(WORLD.w - 40, Math.max(40, x));
    y = Math.min(WORLD.h - 40, Math.max(40, y));

    const scale = 1 + this.time / 110; // hp/dmg scaling
    const e = {
      kind, x, y,
      hp: base.hp * scale, maxHp: base.hp * scale,
      speed: base.speed * rand(0.9, 1.1),
      mass: base.mass,
      r: base.r, dmg: base.dmg * Math.min(1.8, 1 + this.time / 300),
      xp: base.xp, hitTick: 0, flash: 0, wobble: Math.random() * Math.PI * 2,
      pool: this.enemyPools[base.svg], el: null, knock: { x: 0, y: 0 },
    };
    e.el = e.pool.obtain();
    this.enemies.push(e);
  }

  // ---------------- main update ----------------
  update(dt) {
    if (!this.running || this.paused || this.over) return;
    this.time += dt;
    this._spawnFromBudget();

    const p = this.player;

    // --- movement ---
    let mx = 0, my = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) my -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) my += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) mx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) mx += 1;
    if (mx || my) {
      const l = Math.hypot(mx, my);
      mx /= l; my /= l;
      p.facing.x = mx; p.facing.y = my;
      const spd = p.speed * (1 + 0.10 * (this.passives.footwork || 0));
      p.x += mx * spd * dt;
      p.y += my * spd * dt;
      p.x = Math.min(WORLD.w - 26, Math.max(26, p.x));
      p.y = Math.min(WORLD.h - 26, Math.max(26, p.y));
    }
    p.el.setAttribute('transform', `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`);

    // baton waves with beat
    this.tremoloPhase += dt * 2.2;

    if (p.iframe > 0) p.iframe -= dt;
    p.el.style.opacity = (p.iframe > 0 && Math.floor(this.time * 14) % 2 === 0) ? 0.35 : 1;

    // --- spatial grid rebuild ---
    this.grid.clear();
    for (const e of this.enemies) {
      const key = ((e.x / this.cellSize) | 0) + ',' + ((e.y / this.cellSize) | 0);
      let cell = this.grid.get(key);
      if (!cell) { cell = []; this.grid.set(key, cell); }
      cell.push(e);
    }

    // --- enemies ---
    for (const e of this.enemies) {
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      // knockback decay
      e.x += e.knock.x * dt; e.y += e.knock.y * dt;
      e.knock.x *= Math.pow(0.02, dt); e.knock.y *= Math.pow(0.02, dt);
      e.wobble += dt * 6;
      const wob = Math.sin(e.wobble) * 0.35;
      e.x += (dx / d) * e.speed * dt + (-dy / d) * wob * e.speed * dt;
      e.y += (dy / d) * e.speed * dt + (dx / d) * wob * e.speed * dt;

      // separation (cheap, own cell only)
      this._separate(e);

      // hit the player
      if (e.hitTick > 0) e.hitTick -= dt;
      const touch = e.r + 18;
      if (d < touch && e.hitTick <= 0 && p.iframe <= 0) {
        e.hitTick = 0.8;
        this.damagePlayer(e.dmg);
      }
      if (e.flash > 0) {
        e.flash -= dt;
        e.el.style.filter = e.flash > 0 ? 'brightness(2.4)' : '';
      }
      const sc = 1 + Math.sin(e.wobble) * 0.05;
      e.pool.setTransform(e.el, e.x, e.y, `scale(${sc.toFixed(2)})`);
    }

    // --- weapons fire ---
    this._updateWeapons(dt);

    // --- bullets ---
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
      let dead = b.life <= 0 || b.x < 0 || b.y < 0 || b.x > WORLD.w || b.y > WORLD.h;
      if (!dead) {
        // collision via grid neighborhood
        const candidates = this._nearby(b.x, b.y, 40);
        for (const e of candidates) {
          const rr = e.r + b.r;
          if (dist2(b, e) < rr * rr) {
            this.damageEnemy(e, b.dmg, b.vx, b.vy);
            b.pierce--;
            if (b.pierce < 0) { dead = true; break; }
          }
        }
      }
      if (dead) { this.pools.bullet.release(b.el); this.bullets.splice(i, 1); }
      else this.pools.bullet.setTransform(b.el, b.x, b.y, `rotate(${(Math.atan2(b.vy, b.vx) * 180 / Math.PI + 90).toFixed(0)})`);
    }

    // --- rings (bass drop / effects) ---
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { this.pools.ring.release(r.el); this.rings.splice(i, 1); continue; }
      const rad = r.r0 + (r.r1 - r.r0) * k;
      r.el.querySelector('.ring').setAttribute('r', rad.toFixed(0));
      r.el.querySelector('.ring').setAttribute('stroke-width', (6 * (1 - k) + 1).toFixed(1));
      this.pools.ring.setTransform(r.el, r.x, r.y);
      // damage once
      if (!r.hit && rad > r.r0 + 10) {
        r.hit = true;
        for (const e of this._nearby(r.x, r.y, rad)) {
          const d = Math.hypot(e.x - r.x, e.y - r.y);
          if (d < rad + e.r) {
            this.damageEnemy(e, r.dmg, (e.x - r.x) / (d || 1) * 320, (e.y - r.y) / (d || 1) * 320, true);
          }
        }
      }
    }

    // --- pickups ---
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const g = this.pickups[i];
      const dx = p.x - g.x, dy = p.y - g.y;
      const d = Math.hypot(dx, dy) || 1;
      const magnetR = p.magnet * (1 + 0.30 * (this.passives.magnetism || 0));
      if (d < magnetR) {
        const pull = 420 * (1 - d / magnetR) + 120;
        g.x += (dx / d) * pull * dt;
        g.y += (dy / d) * pull * dt;
      }
      if (d < 24) {
        this.pools.pickup.release(g.el);
        this.pickups.splice(i, 1);
        this.gainXP(g.xp);
      } else {
        g.el.querySelector('g').setAttribute('transform', `scale(${(1 + Math.sin(this.time * 5 + g.x) * 0.12).toFixed(2)})`);
        this.pools.pickup.setTransform(g.el, g.x, g.y);
      }
    }

    // combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) { this.combo = 0; this.hud.setCombo(0); }
    }

    // --- floating texts ---
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.t += dt;
      if (t.t > 0.7) { this.dmgPool.release(t.el); this.texts.splice(i, 1); continue; }
      t.el.firstChild.textContent = t.str;
      this.dmgPool.setTransform(t.el, t.x, t.y - t.t * 46);
      t.el.style.opacity = (1 - t.t / 0.7).toFixed(2);
    }

    // camera
    this._updateCamera();
    this.hud.update(this);
  }

  _separate(e) {
    const gx = (e.x / this.cellSize) | 0, gy = (e.y / this.cellSize) | 0;
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const cell = this.grid.get((gx + ox) + ',' + (gy + oy));
      if (!cell) continue;
      for (const o of cell) {
        if (o === e) continue;
        const dx = e.x - o.x, dy = e.y - o.y;
        const min = (e.r + o.r) * 0.9;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.01 && d2 < min * min) {
          const d = Math.sqrt(d2);
          const push = (min - d) * 0.5;
          e.x += (dx / d) * push * 0.5;
          e.y += (dy / d) * push * 0.5;
        }
      }
    }
  }

  _nearby(x, y, radius) {
    const out = [];
    const cs = this.cellSize;
    const g0x = ((x - radius) / cs) | 0, g1x = ((x + radius) / cs) | 0;
    const g0y = ((y - radius) / cs) | 0, g1y = ((y + radius) / cs) | 0;
    for (let gx = g0x; gx <= g1x; gx++) for (let gy = g0y; gy <= g1y; gy++) {
      const cell = this.grid.get(gx + ',' + gy);
      if (cell) out.push(...cell);
    }
    return out;
  }

  // ---------------- weapons ----------------
  _updateWeapons(dt) {
    const p = this.player;
    const rate = p.rateMul * (1 + 0.12 * (this.passives.tempo || 0));
    const dmg = p.dmgMul * (1 + 0.15 * (this.passives.crescendo || 0));

    // ARPEGGIO — homing-ish notes at nearest enemy
    if (this.weapons.arpeggio) {
      this.cooldowns.arpeggio -= dt * rate;
      if (this.cooldowns.arpeggio <= 0) {
        const lvl = this.weapons.arpeggio;
        this.cooldowns.arpeggio = Math.max(0.15, 0.42 - lvl * 0.035);
        const count = 1 + Math.floor(lvl / 2);
        const targets = this._nearestEnemies(p.x, p.y, 760, count);
        if (targets.length) {
          for (let i = 0; i < count; i++) {
            const t = targets[i % targets.length];
            const ang = Math.atan2(t.y - p.y, t.x - p.x) + (i - (count - 1) / 2) * 0.13;
            this.fireBullet(p.x, p.y, ang, 560, 18 * dmg, p.pierce, 'arpeggio');
          }
          this.audio.sfxShoot();
        }
      }
    }

    // STACCATO — fast volley toward facing
    if (this.weapons.staccato) {
      this.cooldowns.staccato -= dt * rate;
      if (this.cooldowns.staccato <= 0) {
        const lvl = this.weapons.staccato;
        this.cooldowns.staccato = 1.35;
        const n = 2 + lvl;
        const baseAng = Math.atan2(p.facing.y, p.facing.x);
        for (let i = 0; i < n; i++) {
          const ang = baseAng + (i - (n - 1) / 2) * 0.09;
          this.fireBullet(p.x, p.y, ang, 640, 7 * dmg, p.pierce, 'staccato');
        }
        this.audio.sfxShoot();
      }
    }

    // BASS DROP — shockwave
    if (this.weapons.bassdrop) {
      this.cooldowns.bassdrop -= dt * rate;
      if (this.cooldowns.bassdrop <= 0) {
        const lvl = this.weapons.bassdrop;
        this.cooldowns.bassdrop = Math.max(1.8, 4.6 - lvl * 0.45);
        this.spawnRing(p.x, p.y, 30, 200 + lvl * 34, 34 * dmg * (1 + lvl * 0.15), '#b98cff');
        this.audio.sfxBassDrop();
      }
    }

    // TREMOLO — damaging rotating aura
    if (this.weapons.tremolo) {
      const lvl = this.weapons.tremolo;
      const radius = 70 + lvl * 12;
      this.cooldowns.tremolo -= dt;
      const tick = this.cooldowns.tremolo <= 0;
      if (tick) this.cooldowns.tremolo = 0.42;
      this.tremoloPhase += 0; // phase advanced in update
      for (const e of this._nearby(p.x, p.y, radius + 30)) {
        if (Math.hypot(e.x - p.x, e.y - p.y) < radius + e.r) {
          if (tick) this.damageEnemy(e, 6.5 * dmg * (1 + lvl * 0.18), 0, 0);
        }
      }
      // visual: rotating slash arc
      if (!this._tremoloEl) {
        this._tremoloEl = document.createElementNS(SVGNS, 'g');
        this._tremoloEl.innerHTML = slashSVG();
        this.svg.querySelector('#fx-back').appendChild(this._tremoloEl);
      }
      const s = radius / 30;
      this._tremoloEl.setAttribute('transform',
        `translate(${p.x.toFixed(1)},${p.y.toFixed(1)}) rotate(${(this.tremoloPhase * 260) % 360}) scale(${s.toFixed(2)})`);
      this._tremoloEl.style.opacity = 0.55 + Math.sin(this.tremoloPhase * 9) * 0.2;
    }
  }

  fireBullet(x, y, ang, speed, dmg, pierce, kind) {
    const b = {
      x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
      dmg, r: 8, life: 1.4, pierce,
      el: this.pools.bullet.obtain(),
    };
    this.bullets.push(b);
  }

  spawnRing(x, y, r0, r1, dmg, color) {
    const el = this.pools.ring.obtain();
    el.querySelector('.ring').setAttribute('stroke', color);
    this.rings.push({ x, y, r0, r1, dmg, t: 0, dur: 0.55, el, hit: false });
  }

  _nearestEnemies(x, y, maxDist, n) {
    const cand = [];
    const md2 = maxDist * maxDist;
    for (const e of this.enemies) {
      // bias targeting toward elites/bosses so they don't get ignored
      const bias = (e.kind === 'boss' || e.kind === 'elite') ? 0.55 : 1;
      const d2 = ((e.x - x) * bias) ** 2 + ((e.y - y) * bias) ** 2;
      if (d2 < md2) cand.push([d2, e]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    return cand.slice(0, n).map(c => c[1]);
  }

  // ---------------- damage & death ----------------
  damageEnemy(e, dmg, kx = 0, ky = 0, bigKnock = false) {
    e.hp -= dmg;
    e.flash = 0.08;
    if (kx || ky) {
      const k = (bigKnock ? 1 : 0.35) / (e.mass || 1);
      e.knock.x += kx * k; e.knock.y += ky * k;
    }
    this.audio.sfxHit();
    if (Math.random() < 0.5) this.showText(e.x, e.y - e.r, Math.round(dmg));
    if (e.hp <= 0) this._killEnemy(e, true);
  }

  _killEnemy(e, giveReward) {
    const idx = this.enemies.indexOf(e);
    if (idx === -1) return;
    this.enemies.splice(idx, 1);
    e.pool.release(e.el);
    if (e.kind === 'boss') this.bossAlive = false;
    if (!giveReward) return;
    this.kills++;
    this.audio.sfxKill(this.kills);
    // XP note drops
    const n = e.kind === 'boss' ? 14 : e.kind === 'elite' ? 5 : 1;
    for (let i = 0; i < n; i++) {
      this.spawnPickup(
        e.x + rand(-18, 18), e.y + rand(-18, 18),
        Math.max(1, Math.round(e.xp / n)));
    }
    if (e.kind === 'boss' || e.kind === 'elite') {
      this.spawnRing(e.x, e.y, 10, 140, 25, '#ff6b8f');
    }
  }

  spawnPickup(x, y, xp) {
    const g = { x, y, xp, el: this.pools.pickup.obtain() };
    this.pickups.push(g);
  }

  damagePlayer(dmg) {
    const p = this.player;
    p.hp -= dmg;
    p.iframe = 0.75;
    this.audio.sfxPlayerHurt();
    this.hud.flashDamage();
    if (p.hp <= 0) {
      p.hp = 0;
      this.gameOver();
    }
  }

  showText(x, y, n) {
    const el = this.dmgPool.obtain();
    this.texts.push({ x, y, t: 0, str: String(n), el });
  }

  // ---------------- XP / level / upgrades ----------------
  gainXP(n) {
    const p = this.player;
    p.xp += n;
    this.combo++;
    this.comboTimer = 1.4;
    this.audio.sfxPickup(this.combo);
    this.hud.setCombo(this.combo);
    let leveled = false;
    while (p.xp >= p.xpNext) {
      p.xp -= p.xpNext;
      p.level++;
      p.xpNext = Math.round(4 + p.level * 3 + p.level * p.level * 0.4);
      p.hp = Math.min(p.maxHp, p.hp + 12); // small heal reward for leveling
      leveled = true;
    }
    if (leveled) this.hud.requestLevelUp();
  }

  /** Returns the 3 upgrade choices for current state. */
  rollUpgrades() {
    const options = [];
    for (const [id, w] of Object.entries(WEAPONS)) {
      const lvl = this.weapons[id] || 0;
      const ownedCount = Object.keys(this.weapons).length;
      if (lvl === 0 && ownedCount >= 4) continue; // max 4 weapons
      if (lvl < w.maxLevel) options.push({ id, kind: 'weapon', lvl: lvl + 1, isNew: lvl === 0 });
    }
    for (const [id, ps] of Object.entries(PASSIVES)) {
      const lvl = this.passives[id] || 0;
      if (lvl < ps.maxLevel && Object.keys(this.passives).length < 6) {
        options.push({ id, kind: 'passive', lvl: lvl + 1, isNew: lvl === 0 });
      }
    }
    // shuffle & take 3
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    return options.slice(0, 3);
  }

  applyUpgrade(choice) {
    if (choice.kind === 'weapon') this.weapons[choice.id] = choice.lvl;
    else {
      this.passives[choice.id] = choice.lvl;
      if (choice.id === 'fortissimo') {
        this.player.maxHp += 25;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 25);
      }
      if (choice.id === 'pierce') this.player.pierce += 1;
    }
    this.hud.renderWeaponBar(this);
  }

  upgradeInfo(id) {
    return WEAPONS[id] && this.weapons[id] ? { ...WEAPONS[id], lvl: this.weapons[id] }
      : PASSIVES[id] && this.passives[id] ? { ...PASSIVES[id], lvl: this.passives[id] } : null;
  }

  describeUpgrade(choice) {
    if (choice.kind === 'weapon') {
      const w = WEAPONS[choice.id];
      return { name: w.name + (choice.isNew ? ' — NEW!' : ''), desc: w.desc(choice.lvl), icon: w.icon };
    }
    const ps = PASSIVES[choice.id];
    return { name: ps.name, desc: ps.desc, icon: ps.icon };
  }

  // ---------------- camera / view ----------------
  _updateCamera() {
    const p = this.player;
    const vw = this.vw, vh = this.vh;
    const camX = Math.min(WORLD.w - vw / 2, Math.max(vw / 2, p.x));
    const camY = Math.min(WORLD.h - vh / 2, Math.max(vh / 2, p.y));
    this.camX = camX; this.camY = camY;
    this.camera.setAttribute('transform',
      `translate(${(vw / 2 - camX).toFixed(1)},${(vh / 2 - camY).toFixed(1)})`);
  }

  resize(w, h) {
    this.vw = w; this.vh = h;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  }

  start() {
    this.running = true;
    this.hud.renderWeaponBar(this);
  }

  gameOver() {
    this.over = true;
    this.audio.sfxGameOver();
    this.hud.showGameOver(this);
  }
}