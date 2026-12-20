import { AudioEngine } from './audio';

export interface UpgradeChoice {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  level: number;
  maxed: boolean;
}

export interface HudState {
  hp: number;
  maxHp: number;
  level: number;
  xp: number;
  nextXp: number;
  elapsed: number;
  score: number;
  combo: number;
  multiplier: number;
  weaponLevel: number;
  enemies: number;
}

export interface EndState {
  victory: boolean;
  score: number;
  elapsed: number;
  level: number;
  kills: number;
  bestCombo: number;
}

type GameState = 'title' | 'playing' | 'paused' | 'upgrade' | 'ended';
type EnemyKind = 'static' | 'siren' | 'mute' | 'boss';

interface Player {
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  fireRate: number;
  projectileCount: number;
  bulletSpeed: number;
  pierce: number;
  crit: number;
  pickupRadius: number;
  soundwaveLevel: number;
  facing: number;
  fireTimer: number;
  invulnerable: number;
  hurtFlash: number;
  moving: boolean;
  level: number;
  xp: number;
  nextXp: number;
  waveTimer: number;
}

interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  xp: number;
  score: number;
  hitFlash: number;
  dead: boolean;
  phase: number;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  damage: number;
  pierce: number;
  life: number;
  dead: boolean;
  hitIds: number[];
}

interface Pickup {
  x: number;
  y: number;
  kind: 'xp' | 'heart';
  value: number;
  phase: number;
  age: number;
  vx: number;
  vy: number;
  dead: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  life: number;
}

interface Callbacks {
  onHud: (state: HudState) => void;
  onUpgrade: (choices: UpgradeChoice[], level: number) => void;
  onEnd: (state: EndState) => void;
  onAnnounce: (eyebrow: string, title: string, subtitle: string, tone?: string) => void;
  onPauseChange: (paused: boolean) => void;
}

interface UpgradeDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  max: number;
}

const WORLD = { width: 2200, height: 1500 };
const GAME_DURATION = 240;
const UPGRADES: UpgradeDefinition[] = [
  { id: 'overdrive', name: 'Overdrive', description: 'Play 18% faster. More notes, more mayhem.', icon: 'bolt', color: '#f7ff6a', max: 5 },
  { id: 'harmony', name: 'Harmony', description: 'Fire one additional sound wave per volley.', icon: 'notes', color: '#8ef6d2', max: 3 },
  { id: 'bass', name: 'Bass Boost', description: 'Deal 30% more damage with every note.', icon: 'bass', color: '#ff9f7a', max: 6 },
  { id: 'tempo', name: 'Quick Tempo', description: 'Move 12% faster. Keep the crowd grooving.', icon: 'tempo', color: '#c6a0ff', max: 4 },
  { id: 'magnet', name: 'Crowd Magnet', description: 'Attract XP from 45 units farther away.', icon: 'magnet', color: '#70b7ff', max: 4 },
  { id: 'pierce', name: 'Long Note', description: 'Sound waves punch through one extra enemy.', icon: 'pierce', color: '#ff6f91', max: 3 },
  { id: 'crit', name: 'Hot Solo', description: 'Gain 10% critical hit chance. Double the drop.', icon: 'crit', color: '#f7ff6a', max: 4 },
  { id: 'wave', name: 'Sound Check', description: 'Release a damaging shockwave every 5 seconds.', icon: 'wave', color: '#8ef6d2', max: 4 },
  { id: 'encore', name: 'Encore!', description: 'Gain 20 max HP and restore 40 HP right now.', icon: 'heart', color: '#ff6f91', max: 99 },
];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const distanceSquared = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
};
const formatTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export class OffbeatGame {
  state: GameState = 'title';
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audio: AudioEngine;
  private callbacks: Callbacks;
  private images: Record<string, HTMLImageElement> = {};
  private viewWidth = 1280;
  private viewHeight = 720;
  private dpr = 1;
  private keys = new Set<string>();
  private player!: Player;
  private camera = { x: WORLD.width / 2, y: WORLD.height / 2 };
  private enemies: Enemy[] = [];
  private bullets: Bullet[] = [];
  private pickups: Pickup[] = [];
  private particles: Particle[] = [];
  private floatTexts: FloatText[] = [];
  private shockwaves: Shockwave[] = [];
  private elapsed = 0;
  private score = 0;
  private kills = 0;
  private combo = 0;
  private bestCombo = 0;
  private comboTimer = 0;
  private nextEnemyId = 1;
  private spawnTimer = 0;
  private bossSpawned = false;
  private pendingLevels = 0;
  private currentChoices: UpgradeChoice[] = [];
  private upgradeLevels: Record<string, number> = {};
  private lastFrame = performance.now();
  private hudTimer = 0;
  private shake = 0;
  private sectionIndex = 0;
  private touch: { pointerId: number; startX: number; startY: number; x: number; y: number } | null = null;
  private sections = [
    { at: 0, name: 'NEON GROOVE', subtitle: 'Find your frequency' },
    { at: 45, name: 'STATIC CLING', subtitle: 'The dissonance is rising' },
    { at: 90, name: 'BASS LINE', subtitle: 'Turn it up. Keep moving.' },
    { at: 120, name: 'THE DROP', subtitle: 'Feedback King incoming' },
    { at: 180, name: 'MAXIMUM VOLUME', subtitle: 'One final chorus' },
  ];

  constructor(canvas: HTMLCanvasElement, audio: AudioEngine, callbacks: Callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.audio = audio;
    this.callbacks = callbacks;
    this.resetPlayer();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('keyup', (event) => this.onKeyUp(event));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });
    canvas.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    canvas.addEventListener('pointermove', (event) => this.onPointerMove(event));
    canvas.addEventListener('pointerup', (event) => this.onPointerUp(event));
    canvas.addEventListener('pointercancel', (event) => this.onPointerUp(event));
    requestAnimationFrame((time) => this.loop(time));
  }

  async loadAssets() {
    const names = ['player', 'enemy-static', 'enemy-siren', 'enemy-mute', 'boss', 'note', 'heart'];
    await Promise.all(names.map((name) => new Promise<void>((resolve) => {
      const image = new Image();
      image.onload = () => {
        this.images[name] = image;
        resolve();
      };
      image.onerror = () => resolve();
      image.src = `/art/${name}.svg`;
    })));
  }

  private resetPlayer() {
    this.player = {
      x: WORLD.width / 2,
      y: WORLD.height / 2,
      r: 21,
      hp: 100,
      maxHp: 100,
      speed: 245,
      damage: 20,
      fireRate: 2.1,
      projectileCount: 1,
      bulletSpeed: 690,
      pierce: 0,
      crit: 0.05,
      pickupRadius: 165,
      soundwaveLevel: 0,
      facing: 0,
      fireTimer: 0,
      invulnerable: 0,
      hurtFlash: 0,
      moving: false,
      level: 1,
      xp: 0,
      nextXp: 20,
      waveTimer: 5,
    };
    this.camera.x = this.player.x;
    this.camera.y = this.player.y;
  }

  start() {
    this.resetRun();
    this.state = 'playing';
    this.audio.setPaused(false);
    this.callbacks.onAnnounce('SIDE A · TRACK 01', 'NEON GROOVE', 'Survive the set. Steal the show.', '#f7ff6a');
    this.emitHud();
  }

  private resetRun() {
    this.resetPlayer();
    this.enemies = [];
    this.bullets = [];
    this.pickups = [];
    this.particles = [];
    this.floatTexts = [];
    this.shockwaves = [];
    this.elapsed = 0;
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.comboTimer = 0;
    this.spawnTimer = 0.4;
    this.bossSpawned = false;
    this.pendingLevels = 0;
    this.sectionIndex = 0;
    this.player.level = 1;
    this.player.xp = 0;
    this.player.nextXp = 20;
    this.upgradeLevels = {};
    this.touch = null;
  }

  toTitle() {
    this.state = 'title';
    this.resetRun();
    this.audio.setPaused(false);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.keys.clear();
    this.touch = null;
    this.audio.setPaused(true);
    this.callbacks.onPauseChange(true);
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.audio.setPaused(false);
    this.callbacks.onPauseChange(false);
    this.lastFrame = performance.now();
  }

  togglePause() {
    if (this.state === 'playing') this.pause();
    else if (this.state === 'paused') this.resume();
  }

  private onKeyDown(event: KeyboardEvent) {
    const key = event.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
      if (this.state === 'playing') event.preventDefault();
      this.keys.add(key);
    }
  }

  private onKeyUp(event: KeyboardEvent) {
    this.keys.delete(event.key.toLowerCase());
  }

  private onPointerDown(event: PointerEvent) {
    if (this.state !== 'playing' || event.pointerType === 'mouse' && event.button !== 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    this.touch = { pointerId: event.pointerId, startX: x, startY: y, x, y };
    this.canvas.setPointerCapture(event.pointerId);
  }

  private onPointerMove(event: PointerEvent) {
    if (!this.touch || this.touch.pointerId !== event.pointerId) return;
    const rect = this.canvas.getBoundingClientRect();
    this.touch.x = event.clientX - rect.left;
    this.touch.y = event.clientY - rect.top;
  }

  private onPointerUp(event: PointerEvent) {
    if (this.touch?.pointerId === event.pointerId) this.touch = null;
  }

  private resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.viewWidth = Math.max(1, rect.width);
    this.viewHeight = Math.max(1, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.viewWidth * this.dpr);
    this.canvas.height = Math.round(this.viewHeight * this.dpr);
  }

  private loop(time: number) {
    const dt = Math.min((time - this.lastFrame) / 1000, 0.034);
    this.lastFrame = time;
    if (this.state === 'playing') this.update(dt);
    this.render(time / 1000);
    requestAnimationFrame((nextTime) => this.loop(nextTime));
  }

  private update(dt: number) {
    this.elapsed += dt;
    this.player.invulnerable = Math.max(0, this.player.invulnerable - dt);
    this.player.hurtFlash = Math.max(0, this.player.hurtFlash - dt * 2.5);
    this.shake = Math.max(0, this.shake - dt * 18);
    this.comboTimer -= dt;
    if (this.comboTimer <= 0 && this.combo > 0) this.combo = 0;

    if (this.elapsed >= GAME_DURATION) {
      this.end(true);
      return;
    }

    const nextSection = [...this.sections].reverse().find((section) => this.elapsed >= section.at);
    if (nextSection && this.sections.indexOf(nextSection) > this.sectionIndex) {
      this.sectionIndex = this.sections.indexOf(nextSection);
      if (this.sectionIndex !== 3) {
        this.callbacks.onAnnounce(`MOVEMENT ${this.sectionIndex + 1}`, nextSection.name, nextSection.subtitle, '#8ef6d2');
      }
    }

    this.updatePlayer(dt);
    this.updateSpawning(dt);
    this.updateBullets(dt);
    this.updateEnemies(dt);
    this.updatePickups(dt);
    this.updateEffects(dt);
    this.enemies = this.enemies.filter((enemy) => !enemy.dead);
    this.bullets = this.bullets.filter((bullet) => !bullet.dead);
    this.pickups = this.pickups.filter((pickup) => !pickup.dead);

    this.camera.x += (this.player.x - this.camera.x) * Math.min(1, dt * 7);
    this.camera.y += (this.player.y - this.camera.y) * Math.min(1, dt * 7);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.emitHud();
      this.hudTimer = 0.08;
    }
  }

  private updatePlayer(dt: number) {
    let dx = 0;
    let dy = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) dy -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) dy += 1;

    if (this.touch) {
      const touchDx = this.touch.x - this.touch.startX;
      const touchDy = this.touch.y - this.touch.startY;
      if (Math.hypot(touchDx, touchDy) > 8) {
        dx = touchDx / 48;
        dy = touchDy / 48;
      }
    }

    const length = Math.hypot(dx, dy);
    this.player.moving = length > 0.1;
    if (length > 0.1) {
      dx /= Math.max(1, length);
      dy /= Math.max(1, length);
      this.player.x = clamp(this.player.x + dx * this.player.speed * dt, 30, WORLD.width - 30);
      this.player.y = clamp(this.player.y + dy * this.player.speed * dt, 30, WORLD.height - 30);
      if (Math.abs(dx) > 0.1) this.player.facing = dx > 0 ? 1 : -1;
    }

    this.player.fireTimer -= dt;
    if (this.player.fireTimer <= 0 && this.enemies.some((enemy) => !enemy.dead)) {
      this.fireVolley();
      this.player.fireTimer = 1 / this.player.fireRate;
    }

    if (this.player.soundwaveLevel > 0) {
      this.player.waveTimer -= dt;
      if (this.player.waveTimer <= 0) {
        this.releaseShockwave();
        this.player.waveTimer = Math.max(2.8, 5 - this.player.soundwaveLevel * 0.4);
      }
    }
  }

  private fireVolley() {
    let target: Enemy | null = null;
    let nearest = 580 * 580;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const dist = distanceSquared(this.player, enemy);
      if (dist < nearest) {
        nearest = dist;
        target = enemy;
      }
    }
    if (!target) return;
    const baseAngle = Math.atan2(target.y - this.player.y, target.x - this.player.x);
    const count = this.player.projectileCount;
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * 0.13;
      const angle = baseAngle + offset;
      this.bullets.push({
        x: this.player.x + Math.cos(angle) * 27,
        y: this.player.y + Math.sin(angle) * 27,
        vx: Math.cos(angle) * this.player.bulletSpeed,
        vy: Math.sin(angle) * this.player.bulletSpeed,
        r: 6,
        damage: this.player.damage,
        pierce: this.player.pierce,
        life: 1.25,
        dead: false,
        hitIds: [],
      });
    }
    this.audio.shoot();
  }

  private updateSpawning(dt: number) {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < 190) {
      const count = 1 + Math.floor(this.elapsed / 105);
      for (let i = 0; i < count; i++) this.spawnEnemy();
      this.spawnTimer = Math.max(0.2, 0.72 - this.elapsed * 0.0021);
    }
    if (this.elapsed >= 120 && !this.bossSpawned) {
      this.bossSpawned = true;
      this.spawnEnemy('boss');
      this.callbacks.onAnnounce('SPECIAL GUEST', 'FEEDBACK KING', 'The main act has entered the chat.', '#ff6f91');
      this.audio.boss();
      this.shake = 10;
    }
  }

  private spawnEnemy(forcedKind?: EnemyKind) {
    const side = Math.floor(Math.random() * 4);
    const horizontal = this.viewWidth / 2 + 65;
    const vertical = this.viewHeight / 2 + 65;
    const alongX = (Math.random() - 0.5) * this.viewWidth * 0.8;
    const alongY = (Math.random() - 0.5) * this.viewHeight * 0.8;
    const x = clamp(this.camera.x + (side === 0 ? -horizontal : side === 1 ? horizontal : alongX), 45, WORLD.width - 45);
    const y = clamp(this.camera.y + (side === 2 ? -vertical : side === 3 ? vertical : alongY), 45, WORLD.height - 45);
    let kind: EnemyKind = forcedKind ?? 'static';
    if (!forcedKind) {
      const roll = Math.random();
      if (this.elapsed > 55 && roll < 0.2) kind = 'mute';
      else if (this.elapsed > 18 && roll < 0.48) kind = 'siren';
    }
    const scale = 1 + this.elapsed / GAME_DURATION * 0.65;
    const stats = {
      static: { r: 25, hp: 22, speed: 76, damage: 10, xp: 2, score: 100 },
      siren: { r: 20, hp: 19, speed: 126, damage: 8, xp: 2, score: 140 },
      mute: { r: 30, hp: 72, speed: 54, damage: 16, xp: 3, score: 220 },
      boss: { r: 68, hp: 1900, speed: 39, damage: 22, xp: 25, score: 5000 },
    }[kind];
    this.enemies.push({
      id: this.nextEnemyId++, kind, x, y, r: stats.r,
      hp: stats.hp * scale, maxHp: stats.hp * scale,
      speed: stats.speed, damage: stats.damage, xp: stats.xp, score: stats.score,
      hitFlash: 0, dead: false, phase: Math.random() * Math.PI * 2,
    });
  }

  private updateBullets(dt: number) {
    for (const bullet of this.bullets) {
      if (bullet.dead) continue;
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.life -= dt;
      if (bullet.life <= 0 || bullet.x < 0 || bullet.x > WORLD.width || bullet.y < 0 || bullet.y > WORLD.height) {
        bullet.dead = true;
        continue;
      }
      for (const enemy of this.enemies) {
        if (enemy.dead || bullet.hitIds.includes(enemy.id)) continue;
        const radius = bullet.r + enemy.r;
        if (distanceSquared(bullet, enemy) < radius * radius) {
          bullet.hitIds.push(enemy.id);
          const critical = Math.random() < this.player.crit;
          const damage = bullet.damage * (critical ? 2 : 1);
          enemy.hp -= damage;
          enemy.hitFlash = 0.09;
          const angle = Math.atan2(enemy.y - bullet.y, enemy.x - bullet.x);
          enemy.x += Math.cos(angle) * (enemy.kind === 'boss' ? 2 : 7);
          enemy.y += Math.sin(angle) * (enemy.kind === 'boss' ? 2 : 7);
          this.spawnParticles(bullet.x, bullet.y, critical ? '#f7ff6a' : '#8ef6d2', critical ? 7 : 3);
          if (critical) this.floatTexts.push({ x: enemy.x, y: enemy.y - enemy.r, text: `${Math.round(damage)}!`, color: '#f7ff6a', life: 0.65 });
          if (enemy.hp <= 0) this.killEnemy(enemy);
          this.audio.hit();
          if (bullet.pierce > 0) bullet.pierce--;
          else {
            bullet.dead = true;
            break;
          }
        }
      }
    }
  }

  private killEnemy(enemy: Enemy) {
    if (enemy.dead) return;
    enemy.dead = true;
    this.kills++;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboTimer = 3;
    const multiplier = this.comboMultiplier();
    this.score += Math.round(enemy.score * multiplier);
    this.spawnParticles(enemy.x, enemy.y, enemy.kind === 'boss' ? '#ff6f91' : '#c6a0ff', enemy.kind === 'boss' ? 35 : 10);
    this.pickups.push({
      x: enemy.x, y: enemy.y, kind: 'xp', value: enemy.xp,
      phase: Math.random() * Math.PI * 2, age: 0, vx: (Math.random() - 0.5) * 80, vy: (Math.random() - 0.5) * 80, dead: false,
    });
    if (this.player.hp < this.player.maxHp && Math.random() < (enemy.kind === 'boss' ? 1 : 0.025)) {
      this.pickups.push({ x: enemy.x + 20, y: enemy.y, kind: 'heart', value: 25, phase: 0, age: 0, vx: 0, vy: 0, dead: false });
    }
    if (enemy.kind === 'boss') {
      this.shake = 14;
      this.callbacks.onAnnounce('ENCORE!', 'KING DOWN', `${this.combo} note streak · keep the crowd going`, '#f7ff6a');
    }
  }

  private updateEnemies(dt: number) {
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
      const angle = Math.atan2(this.player.y - enemy.y, this.player.x - enemy.x);
      let speed = enemy.speed;
      if (enemy.kind === 'siren') speed *= 1 + Math.sin(this.elapsed * 5 + enemy.phase) * 0.22;
      enemy.x += Math.cos(angle) * speed * dt;
      enemy.y += Math.sin(angle) * speed * dt;
      const radius = enemy.r + this.player.r;
      if (distanceSquared(enemy, this.player) < radius * radius && this.player.invulnerable <= 0) {
        this.player.hp -= enemy.damage;
        this.player.invulnerable = 0.72;
        this.player.hurtFlash = 1;
        this.shake = enemy.kind === 'boss' ? 15 : 8;
        this.combo = 0;
        this.audio.hurt();
        this.floatTexts.push({ x: this.player.x, y: this.player.y - 35, text: `-${enemy.damage} HP`, color: '#ff6f91', life: 0.9 });
        this.spawnParticles(this.player.x, this.player.y, '#ff6f91', 12);
        if (this.player.hp <= 0) {
          this.player.hp = 0;
          this.end(false);
          return;
        }
      }
    }
  }

  private updatePickups(dt: number) {
    for (const pickup of this.pickups) {
      if (pickup.dead) continue;
      pickup.phase += dt * 4;
      pickup.age += dt;
      pickup.x += pickup.vx * dt;
      pickup.y += pickup.vy * dt;
      pickup.vx *= Math.pow(0.04, dt);
      pickup.vy *= Math.pow(0.04, dt);
      const dist = Math.sqrt(distanceSquared(pickup, this.player));
      if (dist < this.player.pickupRadius || dist < 35 || pickup.age > 1.2) {
        const speed = dist < 35 ? 500 : pickup.age > 1.2 ? Math.max(150, 420 - dist * 0.25) : 180 + (this.player.pickupRadius - dist) * 3;
        pickup.x += (this.player.x - pickup.x) / Math.max(dist, 1) * speed * dt;
        pickup.y += (this.player.y - pickup.y) / Math.max(dist, 1) * speed * dt;
      }
      if (dist < 27) {
        pickup.dead = true;
        if (pickup.kind === 'xp') this.gainXp(pickup.value);
        else {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + pickup.value);
          this.floatTexts.push({ x: this.player.x, y: this.player.y - 35, text: `+${pickup.value} HP`, color: '#8ef6d2', life: 0.9 });
        }
        this.audio.pickup();
      }
    }
  }

  private gainXp(amount: number) {
    this.player.xp += amount;
    while (this.player.xp >= this.player.nextXp) {
      this.player.xp -= this.player.nextXp;
      this.player.level++;
      this.player.nextXp = Math.floor(this.player.nextXp * 1.12 + 5);
      this.pendingLevels++;
    }
    if (this.pendingLevels > 0 && this.state === 'playing') {
      this.audio.levelUp();
      this.showUpgrades();
    }
  }

  private showUpgrades() {
    if (this.state !== 'playing' && this.state !== 'upgrade') return;
    this.state = 'upgrade';
    this.keys.clear();
    this.touch = null;
    this.audio.setPaused(true);
    const available = UPGRADES.filter((upgrade) => (this.upgradeLevels[upgrade.id] ?? 0) < upgrade.max);
    const shuffled = [...available].sort(() => Math.random() - 0.5);
    this.currentChoices = shuffled.slice(0, 3).map((upgrade) => ({
      id: upgrade.id,
      name: upgrade.name,
      description: upgrade.description,
      icon: upgrade.icon,
      color: upgrade.color,
      level: (this.upgradeLevels[upgrade.id] ?? 0) + 1,
      maxed: false,
    }));
    while (this.currentChoices.length < 3) {
      this.currentChoices.push({ id: 'encore', name: 'Encore!', description: 'Gain 20 max HP and restore 40 HP right now.', icon: 'heart', color: '#ff6f91', level: (this.upgradeLevels.encore ?? 0) + 1, maxed: false });
    }
    this.callbacks.onUpgrade(this.currentChoices, this.player.level);
  }

  chooseUpgrade(id: string) {
    if (this.state !== 'upgrade') return;
    const definition = UPGRADES.find((upgrade) => upgrade.id === id);
    if (!definition) return;
    const level = (this.upgradeLevels[id] ?? 0) + 1;
    this.upgradeLevels[id] = level;
    switch (id) {
      case 'overdrive': this.player.fireRate *= 1.18; break;
      case 'harmony': this.player.projectileCount++; break;
      case 'bass': this.player.damage *= 1.3; break;
      case 'tempo': this.player.speed *= 1.12; break;
      case 'magnet': this.player.pickupRadius += 45; break;
      case 'pierce': this.player.pierce++; break;
      case 'crit': this.player.crit += 0.1; break;
      case 'wave': this.player.soundwaveLevel++; break;
      case 'encore':
        this.player.maxHp += 20;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 40);
        break;
    }
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);
    this.audio.upgrade();
    if (this.pendingLevels > 0) this.showUpgrades();
    else {
      this.state = 'playing';
      this.audio.setPaused(false);
      this.lastFrame = performance.now();
    }
    this.emitHud();
  }

  private releaseShockwave() {
    const radius = 190 + this.player.soundwaveLevel * 35;
    const damage = 25 + this.player.soundwaveLevel * 18;
    this.shockwaves.push({ x: this.player.x, y: this.player.y, radius: 10, life: 0.55 });
    for (const enemy of this.enemies) {
      if (!enemy.dead && distanceSquared(this.player, enemy) < (radius + enemy.r) ** 2) {
        enemy.hp -= damage;
        enemy.hitFlash = 0.12;
        if (enemy.hp <= 0) this.killEnemy(enemy);
      }
    }
    this.spawnParticles(this.player.x, this.player.y, '#8ef6d2', 18);
  }

  private updateEffects(dt: number) {
    for (const particle of this.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.pow(0.12, dt);
      particle.vy *= Math.pow(0.12, dt);
    }
    this.particles = this.particles.filter((particle) => particle.life > 0);
    for (const text of this.floatTexts) {
      text.life -= dt;
      text.y -= 32 * dt;
    }
    this.floatTexts = this.floatTexts.filter((text) => text.life > 0);
    for (const wave of this.shockwaves) {
      wave.life -= dt;
      wave.radius += 650 * dt;
    }
    this.shockwaves = this.shockwaves.filter((wave) => wave.life > 0);
  }

  private spawnParticles(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 170;
      const life = 0.25 + Math.random() * 0.45;
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life, maxLife: life, size: 2 + Math.random() * 4, color });
    }
  }

  private comboMultiplier() {
    return 1 + Math.min(4, Math.floor(this.combo / 8) * 0.5);
  }

  private end(victory: boolean) {
    if (this.state === 'ended') return;
    this.state = 'ended';
    this.keys.clear();
    this.touch = null;
    this.audio.setPaused(true);
    this.callbacks.onEnd({
      victory,
      score: this.score,
      elapsed: this.elapsed,
      level: this.player.level,
      kills: this.kills,
      bestCombo: this.bestCombo,
    });
  }

  private emitHud() {
    this.callbacks.onHud({
      hp: Math.ceil(this.player.hp), maxHp: this.player.maxHp,
      level: this.player.level, xp: this.player.xp, nextXp: this.player.nextXp,
      elapsed: this.elapsed, score: this.score, combo: this.combo,
      multiplier: this.comboMultiplier(), weaponLevel: 1 + Object.values(this.upgradeLevels).reduce((sum, level) => sum + level, 0),
      enemies: this.enemies.length,
    });
  }

  private render(time: number) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#11101b';
    ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);
    if (this.state === 'title') {
      this.renderTitleBackground(time);
      return;
    }

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    ctx.save();
    ctx.translate(this.viewWidth / 2 - this.camera.x + shakeX, this.viewHeight / 2 - this.camera.y + shakeY);
    this.drawBackground(time);
    this.drawShockwaves();
    this.drawPickups(time);
    this.drawEnemies(time);
    this.drawBullets();
    this.drawPlayer(time);
    this.drawParticles();
    this.drawFloatTexts();
    ctx.restore();

    if (this.player.hurtFlash > 0) {
      const gradient = ctx.createRadialGradient(this.viewWidth / 2, this.viewHeight / 2, this.viewHeight * 0.2, this.viewWidth / 2, this.viewHeight / 2, this.viewHeight * 0.75);
      gradient.addColorStop(0, 'rgba(255,70,110,0)');
      gradient.addColorStop(1, `rgba(255,70,110,${this.player.hurtFlash * 0.32})`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);
    }
    if (this.touch && this.state === 'playing') this.drawTouchJoystick();
  }

  private renderTitleBackground(time: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(198,160,255,.055)';
    ctx.lineWidth = 1;
    const offset = (time * 8) % 80;
    for (let x = -80 + offset; x < this.viewWidth + 80; x += 80) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.viewHeight); ctx.stroke();
    }
    for (let y = -80 + offset; y < this.viewHeight + 80; y += 80) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.viewWidth, y); ctx.stroke();
    }
    const x = this.viewWidth * 0.77;
    const y = this.viewHeight * 0.48;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(x, y, 120 + i * 65 + Math.sin(time * 0.7 + i) * 8, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(198,160,255,${0.09 - i * 0.012})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (let i = 0; i < 14; i++) {
      const px = (i * 193 + time * (8 + i % 3)) % (this.viewWidth + 100) - 50;
      const py = (i * 107) % this.viewHeight + Math.sin(time + i) * 15;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(247,255,106,.18)' : 'rgba(198,160,255,.12)';
      ctx.beginPath(); ctx.arc(px, py, 2 + i % 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  private drawBackground(time: number) {
    const ctx = this.ctx;
    const left = this.camera.x - this.viewWidth / 2 - 100;
    const right = this.camera.x + this.viewWidth / 2 + 100;
    const top = this.camera.y - this.viewHeight / 2 - 100;
    const bottom = this.camera.y + this.viewHeight / 2 + 100;
    ctx.fillStyle = '#14121f';
    ctx.fillRect(left, top, right - left, bottom - top);

    ctx.strokeStyle = 'rgba(198,160,255,.045)';
    ctx.lineWidth = 1;
    const grid = 80;
    for (let x = Math.floor(left / grid) * grid; x < right; x += grid) {
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
    }
    for (let y = Math.floor(top / grid) * grid; y < bottom; y += grid) {
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
    }

    // Faint staff lines and generative equalizer bars make the arena feel like a stage.
    for (let y = 180; y < WORLD.height; y += 420) {
      for (let line = 0; line < 5; line++) {
        ctx.strokeStyle = 'rgba(198,160,255,.026)';
        ctx.beginPath(); ctx.moveTo(0, y + line * 12); ctx.lineTo(WORLD.width, y + line * 12); ctx.stroke();
      }
    }
    const cell = 160;
    for (let x = Math.floor(left / cell) * cell; x < right; x += cell) {
      for (let y = Math.floor(top / cell) * cell; y < bottom; y += cell) {
        const hash = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
        if (hash < 0.76) continue;
        const height = 18 + (Math.sin(time * 2.2 + hash * 20) * 0.5 + 0.5) * 48;
        ctx.fillStyle = hash > 0.9 ? 'rgba(247,255,106,.035)' : 'rgba(198,160,255,.03)';
        for (let bar = 0; bar < 4; bar++) ctx.fillRect(x + 25 + bar * 12, y + 80 - height - bar * 4, 6, height + bar * 4);
      }
    }
    ctx.strokeStyle = 'rgba(198,160,255,.18)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, WORLD.width - 20, WORLD.height - 20);
  }

  private drawImage(name: string, x: number, y: number, size: number, rotation = 0, alpha = 1) {
    const image = this.images[name];
    if (!image) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.drawImage(image, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  private drawPlayer(time: number) {
    const ctx = this.ctx;
    const player = this.player;
    const bob = player.moving ? Math.sin(time * 14) * 2 : Math.sin(time * 3) * 1.5;
    ctx.save();
    ctx.globalAlpha = 0.22 + Math.sin(time * 4) * 0.04;
    ctx.fillStyle = '#f7ff6a';
    ctx.beginPath(); ctx.arc(player.x, player.y, 39 + Math.sin(time * 4) * 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(5,4,12,.35)';
    ctx.beginPath(); ctx.ellipse(player.x, player.y + 27, 25, 9, 0, 0, Math.PI * 2); ctx.fill();
    const blink = player.invulnerable > 0 && Math.floor(player.invulnerable * 14) % 2 === 0;
    this.drawImage('player', player.x, player.y + bob, 70, player.facing * Math.sin(time * 10) * 0.025, blink ? 0.35 : 1);
  }

  private drawEnemies(time: number) {
    const left = this.camera.x - this.viewWidth / 2 - 100;
    const right = this.camera.x + this.viewWidth / 2 + 100;
    const top = this.camera.y - this.viewHeight / 2 - 100;
    const bottom = this.camera.y + this.viewHeight / 2 + 100;
    for (const enemy of this.enemies) {
      if (enemy.dead || enemy.x < left || enemy.x > right || enemy.y < top || enemy.y > bottom) continue;
      const ctx = this.ctx;
      const bob = Math.sin(time * 5 + enemy.phase) * 3;
      ctx.fillStyle = 'rgba(5,4,12,.3)';
      ctx.beginPath(); ctx.ellipse(enemy.x, enemy.y + enemy.r * 0.75, enemy.r * 0.7, enemy.r * 0.25, 0, 0, Math.PI * 2); ctx.fill();
      if (enemy.kind === 'boss') {
        ctx.save();
        ctx.strokeStyle = `rgba(255,111,145,${0.2 + Math.sin(time * 4) * 0.08})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(enemy.x, enemy.y, enemy.r + 15 + Math.sin(time * 3) * 5, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      const rotation = Math.sin(time * 3 + enemy.phase) * (enemy.kind === 'siren' ? 0.13 : 0.055);
      this.drawImage(enemy.kind === 'boss' ? 'boss' : `enemy-${enemy.kind}`, enemy.x, enemy.y + bob, enemy.r * 2.55, rotation, enemy.hitFlash > 0 ? 0.55 : 1);
      if (enemy.kind === 'boss' || enemy.hp < enemy.maxHp && enemy.kind === 'mute') {
        const width = enemy.kind === 'boss' ? 130 : 48;
        const y = enemy.y - enemy.r - 18;
        ctx.fillStyle = 'rgba(8,7,15,.75)';
        ctx.fillRect(enemy.x - width / 2, y, width, 6);
        ctx.fillStyle = enemy.kind === 'boss' ? '#ff6f91' : '#c6a0ff';
        ctx.fillRect(enemy.x - width / 2, y, width * clamp(enemy.hp / enemy.maxHp, 0, 1), 6);
      }
    }
  }

  private drawBullets() {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = '#8ef6d2';
    ctx.shadowBlur = 14;
    for (const bullet of this.bullets) {
      ctx.fillStyle = '#effff8';
      ctx.beginPath(); ctx.arc(bullet.x, bullet.y, bullet.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8ef6d2';
      ctx.beginPath(); ctx.arc(bullet.x, bullet.y, bullet.r + 3, 0, Math.PI * 2); ctx.globalAlpha = 0.25; ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  private drawPickups(time: number) {
    for (const pickup of this.pickups) {
      const bob = Math.sin(pickup.phase) * 4;
      const size = pickup.kind === 'heart' ? 30 : 18;
      if (pickup.kind === 'xp') {
        this.ctx.save();
        this.ctx.globalAlpha = 0.9 + Math.sin(time * 5 + pickup.phase) * 0.06;
        this.ctx.fillStyle = '#f7ff6a';
        this.ctx.beginPath(); this.ctx.arc(pickup.x, pickup.y + bob, 14, 0, Math.PI * 2); this.ctx.fill();
        this.ctx.restore();
      }
      this.drawImage(pickup.kind === 'xp' ? 'note' : 'heart', pickup.x, pickup.y + bob, size, Math.sin(pickup.phase * 0.5) * 0.12);
    }
  }

  private drawShockwaves() {
    const ctx = this.ctx;
    for (const wave of this.shockwaves) {
      ctx.save();
      ctx.globalAlpha = clamp(wave.life * 1.8, 0, 1);
      ctx.strokeStyle = '#8ef6d2';
      ctx.lineWidth = 8 * wave.life;
      ctx.shadowColor = '#8ef6d2';
      ctx.shadowBlur = 18;
      ctx.beginPath(); ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  private drawParticles() {
    const ctx = this.ctx;
    for (const particle of this.particles) {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.fillStyle = particle.color;
      ctx.beginPath(); ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawFloatTexts() {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.font = '700 16px "DM Sans", sans-serif';
    for (const text of this.floatTexts) {
      ctx.globalAlpha = clamp(text.life * 2, 0, 1);
      ctx.fillStyle = text.color;
      ctx.fillText(text.text, text.x, text.y);
    }
    ctx.globalAlpha = 1;
  }

  private drawTouchJoystick() {
    if (!this.touch) return;
    const ctx = this.ctx;
    const dx = clamp(this.touch.x - this.touch.startX, -48, 48);
    const dy = clamp(this.touch.y - this.touch.startY, -48, 48);
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = '#c6a0ff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(this.touch.startX, this.touch.startY, 48, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#f7ff6a';
    ctx.beginPath(); ctx.arc(this.touch.startX + dx, this.touch.startY + dy, 20, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Debug helpers are only exposed by the Vite development server.
  debugSetElapsed(seconds: number) {
    this.elapsed = seconds;
  }

  debugDamagePlayer(amount: number) {
    this.player.hp = Math.max(0, this.player.hp - amount);
    if (this.player.hp <= 0) this.end(false);
  }

  debugGainXp(amount: number) {
    this.gainXp(amount);
  }

  getDebugState() {
    return { state: this.state, elapsed: this.elapsed, hp: this.player.hp, level: this.player.level, xp: this.player.xp, nextXp: this.player.nextXp, x: Math.round(this.player.x), y: Math.round(this.player.y), enemies: this.enemies.length, bullets: this.bullets.length, score: this.score, kills: this.kills };
  }
}

export { formatTime };
