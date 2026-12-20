// Note Heaven — core game.
// Single-file canvas engine: infinite arena, auto-aim, waves, boss,
// level-ups, particles, juice, and a generative music layer behind it all.

import { AudioEngine } from "./audio";
import { UI } from "./ui";
import { loadSprites, sprite, drawSprite } from "./assets";
import { baseStats, pickLevelUpOptions, Stats, UpgradeDef } from "./upgrades";

export type GameState = "title" | "playing" | "levelup" | "paused" | "gameover";

interface Player {
  x: number; y: number; vx: number; vy: number;
  hp: number; radius: number; invuln: number;
  facing: number; level: number; xp: number; xpNext: number;
  trail: { x: number; y: number; life: number }[];
}

interface Bullet {
  x: number; y: number; vx: number; vy: number;
  dmg: number; size: number; life: number; pierce: number;
  crit: boolean; rot: number; spin: number;
}

interface Enemy {
  id: number; type: "note" | "sharp" | "bass" | "spiky" | "boss";
  x: number; y: number; vx: number; vy: number;
  hp: number; maxHp: number; speed: number; radius: number;
  xp: number; dmg: number; color: string; sprite: string;
  flash: number; wob: number; wobFreq: number; born: number;
  knockX: number; knockY: number; lunge: number; lungeTimer: number;
  shootTimer: number; summonTimer: number; bossName?: string;
}

interface EBullet { x: number; y: number; vx: number; vy: number; life: number; dmg: number; radius: number; color: string; }

interface Pickup {
  x: number; y: number; vx: number; vy: number;
  type: "xp" | "heart"; value: number; life: number; wob: number;
}

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; size: number; color: string;
  shape: "spark" | "note" | "ring" | "mote";
  rot: number; spin: number;
}

interface FloatText { x: number; y: number; vy: number; life: number; maxLife: number; text: string; color: string; size: number; }

const ENEMY_DEFS: Record<Enemy["type"], { radius: number; hp: number; speed: number; xp: number; dmg: number; sprite: string; color: string }> = {
  note:  { radius: 12, hp: 30, speed: 70,  xp: 2,  dmg: 12,  sprite: "enemy-note",  color: "#7dd8ff" },
  sharp: { radius: 10, hp: 24, speed: 148, xp: 3,  dmg: 11,  sprite: "enemy-sharp", color: "#ff7ad9" },
  spiky: { radius: 9,  hp: 21, speed: 178, xp: 4,  dmg: 10,  sprite: "enemy-spiky", color: "#ff8a5c" },
  bass:  { radius: 20, hp: 150, speed: 38,  xp: 8,  dmg: 22, sprite: "enemy-bass-note", color: "#ffc45c" },
  boss:  { radius: 48, hp: 820, speed: 26, xp: 90, dmg: 28, sprite: "boss", color: "#ff5d73" }
};

const BOSS_NAMES = ["DISSONANT DOLLS", "THE DRUMSINK", "CLAR-ROCKET", "THE TEMPO KILLER", "MAJOR TWIST", "MINOR SCALE LOSER"];

const SPRITES_NEEDED = [
  "player", "bullet", "enemy-note", "enemy-sharp", "enemy-spiky",
  "enemy-bass-note", "boss", "pickup-xp", "pickup-heart"
];

const XP_BASE = (level: number) => Math.round(10 + (level - 1) * 8 + Math.pow(level - 1, 2) * 2.2);

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const dist2 = (x1: number, y1: number, x2: number, y2: number) => {
  const dx = x2 - x1, dy = y2 - y1;
  return dx * dx + dy * dy;
};

function hash2(x: number, y: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

export class Game {
  state: GameState = "title";
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  ui: UI;
  audio = new AudioEngine();

  // world
  players!: Player;
  stats!: Stats;
  bullets: Bullet[] = [];
  eBullets: EBullet[] = [];
  enemies: Enemy[] = [];
  pickups: Pickup[] = [];
  particles: Particle[] = [];
  texts: FloatText[] = [];

  camX = 0;
  camY = 0;
  trauma = 0;
  time = 0;
  elapsed = 0;
  score = 0;
  kills = 0;
  wave = 1;
  bossActive: Enemy | null = null;
  bossEvery = 78;
  bossNext = 60;
  bossCount = 0;
  spawnTimer = 0;
  fireTimer = 0;
  nextId = 1;
  lastHitSfx = 0;
  lastKillSfx = 0;
  levelFlash = 0;
  best = 0;

  keys = new Set<string>();
  pointer = { active: false, x: 0, y: 0 };
  private raf = 0;
  private lastTs = 0;
  private running = false;
  muted = false;

  levelUpChoices: UpgradeDef[] = [];

  constructor() {
    const unlock = () => { try { this.audio.ensure(); } catch (_) { /* ignore */ } };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    this.canvas = document.getElementById("game") as HTMLCanvasElement;
    this.ctx = this.canvas.getContext("2d")!;
    this.ui = new UI();
    this.best = Number(localStorage.getItem("noteheaven-best") || 0);
    this.reset();
    this.bindInput();
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  async init() {
    await loadSprites(SPRITES_NEEDED);
    document.getElementById("title-best")!.textContent = this.best.toLocaleString();
    this.bindButtons();
    this.resize();
    this.lastTs = performance.now();
    this.running = true;
    const loop = (ts: number) => {
      if (!this.running) return;
      const dt = Math.min(0.033, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      this.update(dt);
      this.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  // ---------------- input / UI wiring ----------------

  private bindButtons() {
    const on = (id: string, fn: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("click", () => {
        this.audio.ensure();
        this.audio.sfxUiClick();
        fn();
      });
      el.addEventListener("mouseenter", () => {
        if (this.state === "title") return;
        this.audio.sfxUiHover();
      });
    };
    on("start-btn", () => this.startGame());
    on("retry-btn", () => this.startGame());
    on("restart-btn", () => this.startGame());
    on("menu-btn", () => this.quitToTitle());
    on("quit-btn", () => this.quitToTitle());
    on("resume-btn", () => this.togglePause());
    const mute = document.getElementById("mute-btn");
    if (mute) {
      mute.addEventListener("click", () => {
        this.audio.ensure();
        this.toggleMute();
      });
    }
    const cardWrap = document.getElementById("cards");
    if (cardWrap) {
      cardWrap.addEventListener("click", (e) => {
        const btn = (e.target as HTMLElement).closest(".card") as HTMLElement | null;
        if (!btn) return;
        const choice = this.levelUpChoices.find((o) => o.id === btn.dataset.id);
        if (choice) this.chooseUpgrade(choice);
      });
      cardWrap.addEventListener("mouseover", (e) => {
        if ((e.target as HTMLElement).closest(".card")) this.audio.sfxUiHover();
      });
    }
  }

  private bindInput() {
    window.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
      if (k === "escape" || k === "p") {
        if (this.state === "playing" || this.state === "paused") this.togglePause();
        return;
      }
      if (k === "m") { this.toggleMute(); return; }
      if (this.state === "levelup") {
        if (k === "1" || k === "2" || k === "3") {
          const i = Number(k) - 1;
          const opt = this.levelUpChoices[i];
          if (opt) this.chooseUpgrade(opt);
        }
        return;
      }
      if (this.state === "title" && (k === "enter" || k === " ")) { this.startGame(); return; }
      if (this.state === "gameover" && (k === "enter" || k === " ")) { this.startGame(); return; }
      this.keys.add(k);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener("blur", () => {
      this.keys.clear();
      if (this.state === "playing") this.togglePause();
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      if (this.state !== "playing") return;
      this.pointer.active = true;
      const p = this.screenToWorld(e.clientX, e.clientY);
      this.pointer.x = p.x; this.pointer.y = p.y;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.pointer.active) return;
      const p = this.screenToWorld(e.clientX, e.clientY);
      this.pointer.x = p.x; this.pointer.y = p.y;
    });
    const endPointer = () => { this.pointer.active = false; };
    window.addEventListener("pointerup", endPointer);
    window.addEventListener("pointercancel", endPointer);
    this.canvas.addEventListener("pointercancel", endPointer);
  }

  private screenToWorld(clientX: number, clientY: number) {
    return { x: clientX + this.camX, y: clientY + this.camY };
  }

  private toggleMute() {
    this.muted = !this.muted;
    this.audio.setMusicVolume(this.muted ? 0 : 0.5);
    const btn = document.getElementById("mute-btn");
    btn?.classList.toggle("muted", this.muted);
  }

  // ---------------- state ----------------

  reset() {
    this.stats = baseStats();
    this.players = {
      x: 0, y: 0, vx: 0, vy: 0,
      hp: this.stats.maxHp,
      radius: 13,
      invuln: 0,
      facing: 0,
      level: 1,
      xp: 0,
      xpNext: XP_BASE(1),
      trail: []
    };
    this.bullets = [];
    this.eBullets = [];
    this.enemies = [];
    this.pickups = [];
    this.particles = [];
    this.texts = [];
    this.camX = -window.innerWidth / 2;
    this.camY = -window.innerHeight / 2;
    this.trauma = 0;
    this.time = 0;
    this.elapsed = 0;
    this.score = 0;
    this.kills = 0;
    this.wave = 1;
    this.bossActive = null;
    this.bossCount = 0;
    this.bossNext = 60;
    this.spawnTimer = 0.9;
    this.fireTimer = 0.4;
    this.levelUpChoices = [];
    this.ui.hideBoss();
  }

  startGame() {
    this.reset();
    this.state = "playing";
    this.ui.showScreen(null);
    try {
      this.audio.ensure();
      this.audio.start();
      this.audio.setIntensity(this.intensityOf(0.25));
      this.audio.setTempo(96);
    } catch (_) { /* audio unavailable; game still works */ }
    this.ui.banner("THE SYMPHONY STARTS", "Survive the dissonance");
  }

  quitToTitle() {
    this.state = "title";
    this.audio.stop();
    this.ui.showScreen("title");
    document.getElementById("title-best")!.textContent = this.best.toLocaleString();
  }

  togglePause() {
    this.pointer.active = false;
    if (this.state === "playing") {
      this.state = "paused";
      this.audio.setMusicVolume(0.12);
      this.ui.showScreen("pause");
    } else if (this.state === "paused") {
      this.state = "playing";
      this.audio.setMusicVolume(this.muted ? 0 : 0.5);
      this.ui.showScreen(null);
    }
  }

  gameOver() {
    this.state = "gameover";
    this.audio.stop();
    this.audio.sfxGameOver();
    const newBest = this.score > this.best;
    if (newBest) {
      this.best = this.score;
      localStorage.setItem("noteheaven-best", String(this.best));
    }
    this.ui.setFinal({
      score: this.score, time: this.elapsed, level: this.players.level,
      kills: this.kills, best: this.best, newBest
    });
    this.ui.showScreen("gameover");
    const tb = document.getElementById("title-best");
    if (tb) tb.textContent = this.best.toLocaleString();
  }

  private chooseUpgrade(def: UpgradeDef) {
    this.pointer.active = false;
    def.apply(this.stats);
    if (def.id === "maxHp") this.players.hp = Math.min(this.stats.maxHp, this.players.hp + 25);
    this.state = "playing";
    this.ui.showScreen(null);
    this.audio.sfxUpgrade();
    this.ui.flash("rgba(255, 214, 120, 1)", 0.22);
    this.burst(this.players.x, this.players.y, 16, "note", "#ffd97a");
  }

  private triggerLevelUp() {
    this.levelUpChoices = pickLevelUpOptions(this.stats);
    if (this.levelUpChoices.length === 0) {
      this.players.xp = 0;
      return;
    }
    this.state = "levelup";
    this.audio.sfxLevelUp();
    this.ui.setCards(this.levelUpChoices.map((u) => ({
      id: u.id, name: u.name, desc: u.desc, icon: u.icon, key: ""
    })));
    this.ui.showScreen("levelup");
    this.ui.banner("LEVEL " + this.players.level, "Choose a harmony");
  }

  private intensityOf(base: number) { return Math.min(1, base + this.wave * 0.075 + (this.bossActive ? 0.12 : 0)); }

  private getTempo() { return Math.min(138, 88 + this.wave * 3.2); }

  // ---------------- update ----------------

  update(dt: number) {
    if (this.state === "title" || this.state === "gameover") {
      this.time += dt;
      this.updateParticles(dt);
      this.updateCamera(dt);
      return;
    }
    if (this.state === "levelup") {
      this.time += dt;
      this.updateParticles(dt * 0.25);
      return;
    }
    if (this.state === "paused") return;

    this.elapsed += dt;
    this.time += dt;
    const newWave = Math.floor(this.elapsed / 20) + 1;
    if (newWave !== this.wave) {
      this.wave = newWave;
      this.ui.banner("WAVE " + newWave, this.waveSubtitle(newWave));
      this.audio.sfxUiClick();
    }

    // music tracks the state
    this.audio.setIntensity(this.intensityOf(0.22));
    this.audio.setTempo(this.getTempo());

    this.updatePlayer(dt);
    this.updateSpawning(dt);
    this.updateEnemies(dt);
    this.updateBullets(dt);
    this.updateEBullets(dt);
    this.updatePickups(dt);
    this.updateParticles(dt);
    this.updateTexts(dt);
    this.updateCamera(dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);

    // level-up check
    if (this.players.xp >= this.players.xpNext) {
      this.players.xp -= this.players.xpNext;
      this.players.level += 1;
      this.players.xpNext = XP_BASE(this.players.level);
      this.triggerLevelUp();
    }

    // boss scheduling
    if (this.elapsed >= this.bossNext && !this.bossActive) {
      this.spawnBoss();
      this.bossNext = this.elapsed + this.bossEvery;
    }

    // regenerate
    if (this.stats.hpRegen > 0) {
      this.players.hp = Math.min(this.stats.maxHp, this.players.hp + this.stats.hpRegen * dt);
    }

    this.players.invuln = Math.max(0, this.players.invuln - dt);

    if (this.players.hp <= 0) {
      this.players.hp = 0;
      this.gameOver();
    }

    // HUD
    this.ui.setHud({
      hp: this.players.hp,
      maxHp: this.stats.maxHp,
      xp: this.players.xp,
      xpNext: this.players.xpNext,
      level: this.players.level,
      score: this.score,
      kills: this.kills,
      wave: this.wave,
      time: this.elapsed,
      best: this.best,
      waveName: ""
    });
    if (this.bossActive) {
      this.ui.showBoss(this.bossActive.bossName || "DISSONANT", this.bossActive.hp, this.bossActive.maxHp);
    } else {
      this.ui.hideBoss();
    }
  }

  private waveSubtitle(w: number): string {
    if (w % 5 === 0) return "The dissonance deepens";
    if (w <= 2) return "Find the rhythm";
    if (w <= 4) return "Tempo rising";
    if (w <= 7) return "Dissonance everywhere";
    return "Maximum chaos";
  }

  private updatePlayer(dt: number) {
    const p = this.players;
    let dx = 0, dy = 0;
    const k = this.keys;
    if (k.has("a") || k.has("arrowleft")) dx -= 1;
    if (k.has("d") || k.has("arrowright")) dx += 1;
    if (k.has("w") || k.has("arrowup")) dy -= 1;
    if (k.has("s") || k.has("arrowdown")) dy += 1;
    if (dx === 0 && dy === 0 && this.pointer.active) {
      const tx = this.pointer.x - p.x, ty = this.pointer.y - p.y;
      const d = Math.hypot(tx, ty);
      if (d > 12) { dx = tx / d; dy = ty / d; }
    }
    const mag = Math.hypot(dx, dy);
    if (mag > 0) { dx /= mag; dy /= mag; }

    const speed = this.stats.moveSpeed;
    const k2 = 1 - Math.pow(0.0001, dt);
    p.vx += (dx * speed - p.vx) * k2;
    p.vy += (dy * speed - p.vy) * k2;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    p.trail.push({ x: p.x, y: p.y, life: 0.32 });
    if (p.trail.length > 26) p.trail.shift();
    for (const t of p.trail) t.life -= dt;

    const aim = this.findAim();
    if (aim !== null) p.facing = aim;
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && this.enemies.length > 0) {
      this.fireBullets(aim ?? p.facing);
      this.fireTimer = 1 / this.stats.fireRate;
    }
  }

  private findAim(): number | null {
    let best: number | null = null;
    let bestD = 850 * 850;
    const p = this.players;
    for (const e of this.enemies) {
      const d = dist2(p.x, p.y, e.x, e.y);
      if (d < bestD) { bestD = d; best = Math.atan2(e.y - p.y, e.x - p.x); }
    }
    return best;
  }

  private fireBullets(angle: number) {
    const p = this.players;
    const n = this.stats.projectiles;
    const spread = this.stats.spread;
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * spread;
      const a = angle + off;
      const crit = Math.random() < this.stats.critChance;
      const dmg = this.stats.damage * (crit ? this.stats.critMult : 1);
      this.bullets.push({
        x: p.x + Math.cos(a) * 18,
        y: p.y + Math.sin(a) * 18,
        vx: Math.cos(a) * this.stats.bulletSpeed,
        vy: Math.sin(a) * this.stats.bulletSpeed,
        dmg,
        size: this.stats.bulletSize,
        life: 1.35,
        pierce: this.stats.pierce,
        crit,
        rot: a,
        spin: rand(-9, 9)
      });
    }
    this.audio.sfxShoot();
    if (this.bullets.length > 320) this.bullets.splice(0, this.bullets.length - 320);
  }

  private updateSpawning(dt: number) {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    const interval = Math.max(0.3, 1.05 - this.wave * 0.06);
    this.spawnTimer = interval * rand(0.75, 1.25);
    const batch = Math.min(5, 1 + Math.floor(this.wave / 3));
    const count = this.wave >= 6 ? batch * 2 : batch;
    for (let i = 0; i < count; i++) {
      if (this.enemies.length < 220 && Math.random() < 0.9) this.spawnEnemy();
    }
  }

  private spawnEnemy(forceType?: Enemy["type"]) {
    const t = forceType ?? this.pickEnemyType();
    const def = ENEMY_DEFS[t];
    const angle = rand(0, Math.PI * 2);
    const view = this.viewRadius();
    const dist = view + rand(40, 140);
    const p = this.players;
    const hpMul = 1 + this.wave * 0.16;
    const sp = 1 + Math.min(0.45, this.wave * 0.035);
    this.enemies.push({
      id: this.nextId++,
      type: t,
      x: p.x + Math.cos(angle) * dist,
      y: p.y + Math.sin(angle) * dist,
      vx: 0, vy: 0,
      hp: def.hp * hpMul,
      maxHp: def.hp * hpMul,
      speed: def.speed * sp,
      radius: def.radius,
      xp: def.xp,
      dmg: def.dmg,
      color: def.color,
      sprite: def.sprite,
      flash: 0,
      wob: rand(0, Math.PI * 2),
      wobFreq: rand(1.6, 3.2),
      born: this.time,
      knockX: 0, knockY: 0,
      lunge: 0, lungeTimer: rand(0.7, 1.6),
      shootTimer: rand(1.5, 3),
      summonTimer: rand(2.5, 4)
    });
  }

  private pickEnemyType(): Enemy["type"] {
    const w = this.wave;
    const pool: { t: Enemy["type"]; weight: number }[] = [{ t: "note", weight: 10 }];
    if (w >= 2) pool.push({ t: "sharp", weight: 5 });
    if (w >= 3) pool.push({ t: "spiky", weight: 4 + w * 0.35 });
    if (w >= 4) pool.push({ t: "bass", weight: 3 + w * 0.2 });
    const total = pool.reduce((a, b) => a + b.weight, 0);
    let r = Math.random() * total;
    for (const e of pool) { r -= e.weight; if (r <= 0) return e.t; }
    return "note";
  }

  private viewRadius() {
    return Math.hypot(window.innerWidth, window.innerHeight) / 2;
  }

  private spawnBoss() {
    this.bossCount += 1;
    const angle = rand(0, Math.PI * 2);
    const dist = this.viewRadius() + 90;
    const p = this.players;
    const def = ENEMY_DEFS.boss;
    const hp = Math.round(def.hp * (1 + this.bossCount * 0.85));
    const boss: Enemy = {
      id: this.nextId++,
      type: "boss",
      x: p.x + Math.cos(angle) * dist,
      y: p.y + Math.sin(angle) * dist,
      vx: 0, vy: 0,
      hp, maxHp: hp,
      speed: def.speed * (1 + this.bossCount * 0.08),
      radius: def.radius,
      xp: def.xp + this.bossCount * 10,
      dmg: def.dmg + this.bossCount * 4,
      color: def.color,
      sprite: def.sprite,
      flash: 0,
      wob: 0, wobFreq: 1.4,
      born: this.time,
      knockX: 0, knockY: 0,
      lunge: 0, lungeTimer: 1.5,
      shootTimer: 2.2,
      summonTimer: 3.2,
      bossName: BOSS_NAMES[(this.bossCount - 1) % BOSS_NAMES.length]
    };
    this.enemies.push(boss);
    this.bossActive = boss;
    this.ui.banner("⚠ BOSS ⚠", boss.bossName || "DISSONANT");
    this.audio.sfxBossSpawn();
    this.trauma = Math.min(1, this.trauma + 0.55);
  }

  private updateEnemies(dt: number) {
    const p = this.players;
    const enemies = this.enemies;

    for (const e of enemies) {
      e.flash = Math.max(0, e.flash - dt);
      e.wob += dt * e.wobFreq;
      e.knockX *= Math.pow(0.02, dt);
      e.knockY *= Math.pow(0.02, dt);

      const dx = p.x - e.x, dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d, ny = dy / d;

      let speed = e.speed;
      if (e.type === "sharp") {
        e.lungeTimer -= dt;
        if (e.lungeTimer <= 0) { e.lunge = 0.45; e.lungeTimer = rand(0.9, 1.5); }
        if (e.lunge > 0) { e.lunge -= dt; speed *= 1.9; }
      } else if (e.type === "spiky") {
        e.wob += dt * 9;
      } else if (e.type === "note") {
        e.wob += dt * 1.1;
      }

      let vx = nx * speed, vy = ny * speed;
      const wobAmt = e.type === "note" ? 34 : e.type === "sharp" ? 14 : e.type === "spiky" ? 42 : 0;
      if (wobAmt) {
        const perp = Math.sin(e.wob * 2.3) * wobAmt;
        vx += -ny * perp;
        vy += nx * perp;
      }

      if (e.type !== "boss") {
        let sepX = 0, sepY = 0;
        for (const o of enemies) {
          if (o === e || o.type === "boss") continue;
          const ddx = e.x - o.x, ddy = e.y - o.y;
          const dd = ddx * ddx + ddy * ddy;
          const rr = (e.radius + o.radius) * 0.85;
          if (dd > 0.01 && dd < rr * rr) {
            const dl = Math.sqrt(dd);
            sepX += (ddx / dl) * (1 - dl / rr);
            sepY += (ddy / dl) * (1 - dl / rr);
          }
        }
        vx += sepX * 46; vy += sepY * 46;
      }

      e.vx = vx + e.knockX;
      e.vy = vy + e.knockY;
      e.x += e.vx * dt;
      e.y += e.vy * dt;

      if (e.type === "boss") {
        e.shootTimer -= dt;
        if (e.shootTimer <= 0) {
          e.shootTimer = Math.max(1.6, 2.7 - this.bossCount * 0.12);
          this.bossShootRing(e);
        }
        e.summonTimer -= dt;
        if (e.summonTimer <= 0 && enemies.length < 200) {
          e.summonTimer = rand(3.2, 4.4);
          this.bossSummon(e);
        }
      }

      // contact with player
      if (p.invuln <= 0) {
        const contactD = e.radius + p.radius - 2;
        if (dist2(p.x, p.y, e.x, e.y) < contactD * contactD) {
          this.damagePlayer(e.dmg);
          e.knockX = -nx * 130;
          e.knockY = -ny * 130;
        }
      }
    }

    this.enemies = enemies.filter((e) => e.hp > 0);
    if (this.bossActive && this.bossActive.hp <= 0) {
      this.bossActive = null;
      this.ui.hideBoss();
    }
  }

  private bossShootRing(boss: Enemy) {
    const n = 10 + Math.min(8, this.bossCount * 2);
    const base = rand(0, Math.PI * 2);
    const speed = 165 + this.bossCount * 16;
    for (let i = 0; i < n; i++) {
      const a = base + (i / n) * Math.PI * 2;
      this.eBullets.push({
        x: boss.x + Math.cos(a) * (boss.radius + 4),
        y: boss.y + Math.sin(a) * (boss.radius + 4),
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life: 4.4,
        dmg: 12 + this.bossCount * 3,
        radius: 8,
        color: "#ff5d73"
      });
    }
    this.audio.sfxHit();
  }

  private bossSummon(boss: Enemy) {
    const kids = 3 + Math.min(3, this.bossCount);
    for (let i = 0; i < kids; i++) {
      const sharp = this.bossCount >= 2 && Math.random() < 0.5;
      const t = sharp ? "sharp" : "note";
      const def = ENEMY_DEFS[t];
      const a = rand(0, Math.PI * 2);
      const dist = boss.radius + 34;
      this.enemies.push({
        id: this.nextId++,
        type: t,
        x: boss.x + Math.cos(a) * dist,
        y: boss.y + Math.sin(a) * dist,
        vx: 0, vy: 0,
        hp: def.hp * 1.1, maxHp: def.hp * 1.1,
        speed: def.speed * 1.05,
        radius: def.radius,
        xp: def.xp, dmg: def.dmg,
        color: def.color, sprite: def.sprite,
        flash: 0, wob: rand(0, 6.28), wobFreq: rand(2, 3),
        born: this.time, knockX: 0, knockY: 0,
        lunge: 0, lungeTimer: rand(0.5, 1.2), shootTimer: 2, summonTimer: 3
      });
    }
    this.burst(boss.x, boss.y, 6, "spark", "#ff8a9a");
  }

  private updateBullets(dt: number) {
    const enemies = this.enemies;
    const survivors: Bullet[] = [];
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
      b.life -= dt;
      if (b.life <= 0) continue;
      let pierceLeft = b.pierce;
      let consumed = false;
      for (const e of enemies) {
        if (e.hp <= 0) continue;
        const dd = dist2(b.x, b.y, e.x, e.y);
        const rr = e.radius + b.size / 2 + 4;
        if (dd < rr * rr) {
          this.hitEnemy(e, b);
          if (pierceLeft > 0) { pierceLeft--; }
          else { consumed = true; break; }
        }
      }
      if (!consumed) survivors.push(b);
    }
    this.bullets = survivors;
  }

  private hitEnemy(e: Enemy, b: Bullet) {
    e.hp -= b.dmg;
    e.flash = 0.09;
    const bd = Math.hypot(b.vx, b.vy) || 1;
    const kb = e.type === "boss" ? 0.12 : 1;
    e.knockX += (b.vx / bd) * 90 * kb;
    e.knockY += (b.vy / bd) * 90 * kb;
    this.spawnSparks(b.x, b.y, b.crit ? "#ffd97a" : "#8ad8ff", b.crit ? 7 : 4);
    if (b.crit) {
      this.texts.push({ x: e.x, y: e.y - e.radius - 8, vy: -38, life: 0.7, maxLife: 0.7, text: `${Math.round(b.dmg)}`, color: "#ffd97a", size: 17 });
    }
    if (this.time - this.lastHitSfx > 0.035) {
      this.audio.sfxHit();
      this.lastHitSfx = this.time;
    }
    if (e.hp <= 0) this.killEnemy(e);
  }

  private killEnemy(e: Enemy) {
    this.dropXp(e.x, e.y, e.xp);
    this.score += e.xp * 10;
    this.kills += 1;
    const c = e.type === "boss" ? 26 : 7;
    this.burst(e.x, e.y, c, "note", e.color);
    this.particles.push({
      x: e.x, y: e.y, vx: 0, vy: 0, life: 0.3, maxLife: 0.3,
      size: e.radius * 2.4, color: e.color, shape: "ring", rot: 0, spin: 0
    });
    if (this.time - this.lastKillSfx > 0.05) {
      this.audio.sfxKill();
      this.lastKillSfx = this.time;
    }
    this.trauma = Math.min(1, this.trauma + (e.type === "boss" ? 0.7 : 0.12));
    if (e.type === "boss") {
      this.dropHeart(e.x + rand(-40, 40), e.y + rand(-40, 40));
      this.dropXp(e.x, e.y, 60);
      this.ui.banner("BOSS DEFEATED", "+" + e.xp + " harmony");
    }
  }

  private updateEBullets(dt: number) {
    const p = this.players;
    for (const b of this.eBullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (p.invuln <= 0) {
        const rr = b.radius + p.radius - 2;
        if (dist2(b.x, b.y, p.x, p.y) < rr * rr) {
          this.damagePlayer(b.dmg);
          b.life = 0;
        }
      }
    }
    this.eBullets = this.eBullets.filter((b) => b.life > 0);
  }

  private updatePickups(dt: number) {
    const p = this.players;
    for (const u of this.pickups) {
      u.life -= dt;
      u.wob += dt * 3;
      u.vx *= Math.pow(0.2, dt);
      u.vy *= Math.pow(0.2, dt);
      const dx = p.x - u.x, dy = p.y - u.y;
      const d = Math.hypot(dx, dy) || 1;
      const magnetR = this.stats.magnet;
      if (d < magnetR) {
        const pull = (1 - d / magnetR) * 1500 + 320;
        u.vx += (dx / d) * pull * dt;
        u.vy += (dy / d) * pull * dt;
      }
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      if (d < p.radius + 14) {
        u.life = 0;
        this.collectPickup(u);
      }
    }
    this.pickups = this.pickups.filter((u) => u.life > 0);
  }

  private collectPickup(u: Pickup) {
    if (u.type === "xp") {
      this.players.xp += u.value;
      this.score += u.value * 2;
      this.audio.sfxPickup();
      this.spawnSparks(u.x, u.y, "#9df0a0", 3);
    } else {
      const heal = this.stats.heartHeal;
      const before = this.players.hp;
      this.players.hp = Math.min(this.stats.maxHp, this.players.hp + heal);
      if (this.players.hp > before) this.audio.sfxHeart();
      this.texts.push({ x: u.x, y: u.y - 14, vy: -30, life: 0.8, maxLife: 0.8, text: `+${Math.round(this.players.hp - before)}`, color: "#ff8fa3", size: 17 });
    }
  }

  private dropXp(x: number, y: number, value: number) {
    const v = value * this.stats.xpMult;
    const parts = value >= 30 ? 3 : value >= 10 ? 2 : 1;
    const per = Math.ceil(v / parts);
    for (let i = 0; i < parts; i++) {
      const a = rand(0, Math.PI * 2);
      this.pickups.push({
        x, y,
        vx: Math.cos(a) * rand(60, 170),
        vy: Math.sin(a) * rand(60, 170),
        type: "xp",
        value: per,
        life: 26,
        wob: rand(0, 6.28)
      });
    }
    if (this.pickups.length > 180) this.pickups.splice(0, this.pickups.length - 180);
  }

  private dropHeart(x: number, y: number) {
    this.pickups.push({
      x, y, vx: rand(-40, 40), vy: rand(-40, 40),
      type: "heart", value: 1, life: 20, wob: rand(0, 6.28)
    });
  }

  private damagePlayer(dmg: number) {
    const p = this.players;
    p.hp -= dmg;
    p.invuln = 0.85;
    this.trauma = Math.min(1, this.trauma + 0.42);
    this.audio.sfxHurt();
    this.ui.flash("rgba(255, 60, 70, 1)", 0.4);
    this.burst(p.x, p.y, 10, "spark", "#ff6b7a");
    if (this.enemies.length) {
      let best: Enemy | null = null; let bestD = Infinity;
      for (const e of this.enemies) {
        const d = dist2(p.x, p.y, e.x, e.y);
        if (d < bestD) { bestD = d; best = e; }
      }
      if (best) {
        const a = Math.atan2(p.y - best.y, p.x - best.x);
        p.vx += Math.cos(a) * 260;
        p.vy += Math.sin(a) * 260;
      }
    }
    if (Math.random() < 0.06) this.dropHeart(p.x + rand(-30, 30), p.y + rand(-30, 30));
  }

  private updateParticles(dt: number) {
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.05, dt);
      pt.vy *= Math.pow(0.05, dt);
      pt.life -= dt;
      pt.rot += pt.spin * dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
    if (this.particles.length > 420) this.particles.splice(0, this.particles.length - 420);
  }

  private updateTexts(dt: number) {
    for (const t of this.texts) {
      t.y += t.vy * dt;
      t.life -= dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
  }

  private updateCamera(dt: number) {
    const targetX = this.players.x - window.innerWidth / 2;
    const targetY = this.players.y - window.innerHeight / 2;
    const k = 1 - Math.pow(0.0001, dt);
    this.camX += (targetX - this.camX) * k;
    this.camY += (targetY - this.camY) * k;
  }

  private burst(x: number, y: number, count: number, shape: Particle["shape"], color: string) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(60, 260);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: rand(0.3, 0.65),
        maxLife: 0.65,
        size: rand(4, 10),
        color,
        shape,
        rot: rand(0, Math.PI * 2),
        spin: rand(-7, 7)
      });
    }
  }

  private spawnSparks(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(90, 320);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: rand(0.15, 0.35),
        maxLife: 0.35,
        size: rand(1.6, 3.4),
        color,
        shape: "spark",
        rot: 0,
        spin: 0
      });
    }
  }

  // ---------------- render ----------------

  private render() {
    const ctx = this.ctx;
    const w = window.innerWidth, h = window.innerHeight;

    // background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#0b0620");
    bg.addColorStop(0.45, "#150b33");
    bg.addColorStop(1, "#1e0f3e");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // stars (hashed parallax grid)
    this.drawStars(w, h, 0.18);
    this.drawStars(w, h, 0.35);

    // staff lines (parallax)
    this.drawStaff(w, h, 0.42);

    // drifting note silhouettes (parallax)
    this.drawFloatingNotes(w, h, 0.28);

    // camera shake
    const trauma = this.trauma * this.trauma;
    const sx = (Math.random() * 2 - 1) * trauma * 15;
    const sy = (Math.random() * 2 - 1) * trauma * 15;

    ctx.save();
    ctx.translate(-this.camX + sx, -this.camY + sy);

    // world elements
    this.drawPickups(ctx);
    this.drawEnemies(ctx);
    this.drawEBullets(ctx);
    this.drawBullets(ctx);
    this.drawPlayer(ctx);
    this.drawParticles(ctx);
    this.drawTexts(ctx);

    ctx.restore();

    // subtle vignette on canvas
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.78);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(4,2,12,0.55)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

  }

  private drawStars(w: number, h: number, parallax: number) {
    const ctx = this.ctx;
    const cell = 190;
    const camX = this.camX * parallax, camY = this.camY * parallax;
    const x0 = Math.floor(camX / cell) - 1, x1 = Math.floor((camX + w) / cell) + 1;
    const y0 = Math.floor(camY / cell) - 1, y1 = Math.floor((camY + h) / cell) + 1;
    for (let i = x0; i <= x1; i++) {
      for (let j = y0; j <= y1; j++) {
        const h1 = hash2(i * 3.7, j * 9.1);
        const h2 = hash2(j * 5.3, i * 1.9);
        const h3 = hash2(i * 7.9, j * 3.3);
        const px = i * cell + h1 * cell - camX;
        const py = j * cell + h2 * cell - camY;
        const r = 0.6 + h3 * 1.5;
        ctx.globalAlpha = 0.35 + h2 * 0.45;
        ctx.fillStyle = h3 > 0.82 ? "#ffe9a8" : "#cdd6ff";
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawStaff(w: number, h: number, parallax: number) {
    const ctx = this.ctx;
    const camY = this.camY * parallax;
    const spacing = 118;
    const startY = -(camY % spacing) - spacing;
    ctx.lineWidth = 1;
    for (let y = startY; y < h + spacing; y += spacing) {
      // draw 5 staff lines
      for (let i = 0; i < 5; i++) {
        const yy = y + i * 11;
        ctx.strokeStyle = i === 2 ? "rgba(180,160,255,0.10)" : "rgba(180,160,255,0.055)";
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(w, yy);
        ctx.stroke();
      }
    }
  }

  private drawFloatingNotes(w: number, h: number, parallax: number) {
    const ctx = this.ctx;
    const camX = this.camX * parallax, camY = this.camY * parallax;
    const spacing = 420;
    ctx.globalAlpha = 0.05;
    for (let i = 0; i < 10; i++) {
      const h1 = hash2(i * 13.7, 3.1);
      const h2 = hash2(7.3, i * 17.9);
      const x = (h1 * (w + 300) - 150) % (w + 300) - 150;
      const y = ((h2 * (h + 300) - camY * 0.6) % (h + 300) + (h + 300)) % (h + 300) - 150;
      const drift = Math.sin(this.time * 0.24 + i * 1.7) * 26;
      const size = 26 + h1 * 42;
      this.drawSpriteWorld(ctx, "bullet", x + drift, y, size, "#b49aff", 0, 0.05);
    }
    ctx.globalAlpha = 1;
  }

  private drawSpriteWorld(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, size: number, color: string, rot: number, alpha: number) {
    drawSprite(ctx, name, x, y, size, color, rot, alpha, 0);
  }

  private drawPickups(ctx: CanvasRenderingContext2D) {
    for (const u of this.pickups) {
      const bob = Math.sin(u.wob) * 3;
      if (u.type === "xp") {
        const pulse = 1 + Math.sin(u.wob * 2) * 0.14;
        drawSprite(ctx, "pickup-xp", u.x, u.y + bob, 11 * pulse, "#9df0a0", u.wob * 0.4, 1, 9);
      } else {
        const pulse = 1 + Math.sin(u.wob * 1.6) * 0.16;
        drawSprite(ctx, "pickup-heart", u.x, u.y + bob, 17 * pulse, "#ff7d97", 0, 1, 12);
      }
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D) {
    for (const e of this.enemies) {
      const age = this.time - e.born;
      const scaleIn = Math.min(1, age / 0.32);
      const ease = 1 - Math.pow(1 - scaleIn, 3);
      const isBoss = e.type === "boss";
      const pulse = isBoss ? 1 + Math.sin(this.time * 2.1) * 0.045 : 1;
      const size = e.radius * 2.1 * ease * pulse;
      const rot = e.type === "sharp" ? Math.sin(e.wob * 0.7) * 0.9 : e.type === "spiky" ? e.wob * 1.4 : Math.sin(e.wob) * 0.32;
      // glow
      drawSprite(ctx, e.sprite, e.x, e.y, size, e.color, rot, 1, isBoss ? 26 : 9);
      if (e.flash > 0) {
        drawSprite(ctx, e.sprite, e.x, e.y, size, "#ffffff", rot, 1, 14);
      }
      // hp bar for tough enemies
      if (e.type === "bass" || isBoss) {
        const w = e.radius * 1.9, h = 4;
        const x = e.x - w / 2, y = e.y - e.radius - 12;
        ctx.fillStyle = "rgba(10,6,20,0.75)";
        ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
        ctx.fillStyle = isBoss ? "#ff5d73" : "#ffc45c";
        ctx.fillRect(x, y, w * Math.max(0, e.hp / e.maxHp), h);
      }
      if (isBoss) {
        // rotating aura ring
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(this.time * 0.6);
        ctx.strokeStyle = "rgba(255,93,115,0.35)";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([14, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawEBullets(ctx: CanvasRenderingContext2D) {
    for (const b of this.eBullets) {
      drawSprite(ctx, "bullet", b.x, b.y, b.radius * 2.1, b.color, Math.atan2(b.vy, b.vx), 1, 10);
    }
  }

  private drawBullets(ctx: CanvasRenderingContext2D) {
    for (const b of this.bullets) {
      drawSprite(ctx, "bullet", b.x, b.y, b.size, b.crit ? "#fff3c4" : "#ffd97a", Math.atan2(b.vy, b.vx), 1, b.crit ? 15 : 9);
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D) {
    const p = this.players;
    // trail
    for (const t of p.trail) {
      if (t.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, t.life / 0.32) * 0.32;
      ctx.fillStyle = "#b78cff";
      ctx.beginPath();
      ctx.arc(t.x, t.y, 7 * (t.life / 0.32), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // invuln blink
    const blink = p.invuln > 0 && Math.floor(this.time * 14) % 2 === 0;
    const scale = blink ? 0.72 : 1;
    drawSprite(ctx, "player", p.x, p.y, p.radius * 2.35 * scale, "#ffe9a8", p.facing + Math.PI / 2, 1, 22);
    // small baton pointer
    const bx = p.x + Math.cos(p.facing) * (p.radius + 9);
    const by = p.y + Math.sin(p.facing) * (p.radius + 9);
    ctx.save();
    ctx.strokeStyle = "rgba(255,233,168,0.75)";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(p.facing) * (p.radius + 2), p.y + Math.sin(p.facing) * (p.radius + 2));
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D) {
    for (const pt of this.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      if (pt.shape === "spark") {
        ctx.globalAlpha = a;
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      } else if (pt.shape === "ring") {
        ctx.globalAlpha = a * 0.85;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        const r = pt.size * (1.2 - a);
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.shape === "note") {
        drawSprite(ctx, "bullet", pt.x, pt.y, pt.size * 1.6, pt.color, pt.rot, a, 0);
      } else {
        ctx.globalAlpha = a * 0.5;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawTexts(ctx: CanvasRenderingContext2D) {
    ctx.textAlign = "center";
    for (const t of this.texts) {
      const a = Math.max(0, t.life / t.maxLife);
      ctx.globalAlpha = a;
      ctx.font = `800 ${t.size}px "Avenir Next", "Segoe UI", sans-serif`;
      ctx.fillStyle = t.color;
      ctx.strokeStyle = "rgba(10,6,20,0.85)";
      ctx.lineWidth = 3.5;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  private resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(window.innerWidth * dpr);
    this.canvas.height = Math.round(window.innerHeight * dpr);
    this.canvas.style.width = window.innerWidth + "px";
    this.canvas.style.height = window.innerHeight + "px";
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}
