import './style.css';
import { AudioEngine } from './audio';
import { getSprite, loadSprites, type SpriteName } from './sprites';
import { encodeMidiFile } from './midi';
import { ALL_UPGRADES, WEAPONS, PASSIVES, type WeaponId, type PassiveId, type UpgradeDef } from './upgrades';

type State = 'menu' | 'playing' | 'levelup' | 'paused' | 'gameover';

interface Enemy { id: number; kind: string; x: number; y: number; hp: number; maxHp: number; speed: number; dmg: number; r: number; xp: number; hitFlash: number; kx: number; ky: number; slowUntil: number; vinylCd: number; seed: number; isBoss?: boolean }
interface Proj { x: number; y: number; vx: number; vy: number; dmg: number; pierce: number; life: number; homing: boolean; hit: Set<number> }
interface Gem { x: number; y: number; vx: number; vy: number; value: number; sprite: 'gem' | 'gemBig' | 'gemGold' | 'heart'; magnet: boolean }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number }
interface FloatText { x: number; y: number; life: number; text: string; color: string; size: number }
interface Ring { x: number; y: number; r: number; maxR: number; life: number; max: number; color: string; width: number }
interface Bolt { pts: Array<{ x: number; y: number }>; life: number }
interface PendingWave { delay: number; radius: number; dmg: number }

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel) as T;
const canvas = $('#game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const audio = new AudioEngine();

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W * DPR; canvas.height = H * DPR;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize); resize();

const keys = new Set<string>();
const joy = { active: false, x: 0, y: 0, id: -1 };
let state: State = 'menu';
let elapsed = 0, kills = 0, shake = 0, lastTime = 0, nextId = 1;
let spawnTimer = 0, bossTimer = 120, bossIndex = 0, pendingLevels = 0, pendingWaves: PendingWave[] = [];
let orbitAngle = 0;

const player = { x: 0, y: 0, hp: 100, maxHp: 100, level: 1, xp: 0, xpNext: 6, facing: 1, invuln: 0, walkPhase: 0 };
const weapons = new Map<WeaponId, { level: number; cd: number }>();
const passives = new Map<PassiveId, number>();
let enemies: Enemy[] = [], projs: Proj[] = [], gems: Gem[] = [], particles: Particle[] = [], texts: FloatText[] = [], rings: Ring[] = [], bolts: Bolt[] = [];

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, by - ay);
const dmgMul = () => 1 + 0.15 * (passives.get('might') ?? 0);
const atkMul = () => 1 + 0.12 * (passives.get('tempo') ?? 0);
const moveSpeed = () => 265 * (1 + 0.1 * (passives.get('swift') ?? 0));
const magnetR = () => 115 * (1 + 0.4 * (passives.get('magnet') ?? 0));
const xpMul = () => 1 + 0.2 * (passives.get('greed') ?? 0);

const ENEMY_DEFS: Record<string, { hp: number; speed: number; dmg: number; r: number; xp: number; sprite: SpriteName }> = {
  flat:    { hp: 18,  speed: 88,  dmg: 8,  r: 17, xp: 1, sprite: 'flat' },
  sharp:   { hp: 32,  speed: 112, dmg: 11, r: 19, xp: 1, sprite: 'sharp' },
  offbeat: { hp: 12,  speed: 172, dmg: 6,  r: 13, xp: 1, sprite: 'offbeat' },
  drone:   { hp: 95,  speed: 56,  dmg: 16, r: 29, xp: 3, sprite: 'drone' },
  chorus:  { hp: 240, speed: 76,  dmg: 18, r: 25, xp: 8, sprite: 'chorus' },
};

// ---------- helpers ----------
function burst(x: number, y: number, color: string, n = 10, speed = 220) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = rand(speed * 0.3, speed);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.7), max: 0.7, color, size: rand(2.5, 5.5) });
  }
}
function addText(x: number, y: number, text: string, color = '#fff', size = 15) {
  texts.push({ x, y, life: 0.8, text, color, size });
}
function addRing(x: number, y: number, maxR: number, color: string, width = 5, dur = 0.35) {
  rings.push({ x, y, r: 10, maxR, life: dur, max: dur, color, width });
}
function drawSprite(name: SpriteName, x: number, y: number, size: number, angle = 0, alpha = 1, squash = 1) {
  const img = getSprite(name);
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(1, squash); ctx.globalAlpha = alpha;
  if (img) ctx.drawImage(img, -size / 2, -size / 2, size, size);
  else { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, size / 2, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

function damageEnemy(e: Enemy, dmg: number, kx = 0, ky = 0) {
  e.hp -= dmg; e.hitFlash = 0.09; e.kx += kx; e.ky += ky;
  addText(e.x + rand(-8, 8), e.y - e.r - 6, String(Math.round(dmg)), dmg >= 40 ? '#ffd166' : '#ffffff', dmg >= 40 ? 20 : 14);
  if (Math.random() < 0.5) burst(e.x, e.y, '#ffd166', 2, 120);
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e: Enemy) {
  kills++;
  burst(e.x, e.y, e.isBoss ? '#ffd166' : '#ff70a6', e.isBoss ? 60 : 12, e.isBoss ? 380 : 240);
  addRing(e.x, e.y, e.r * (e.isBoss ? 6 : 2.4), e.isBoss ? '#ffd166' : '#ff70a6', 4, 0.3);
  if (e.isBoss) {
    shake = Math.max(shake, 16); audio.boss();
    for (let i = 0; i < 10; i++) spawnGem(e.x + rand(-60, 60), e.y + rand(-60, 60), 'gemGold');
    for (let i = 0; i < 8; i++) spawnGem(e.x + rand(-80, 80), e.y + rand(-80, 80), 'gemBig');
    gems.push({ x: e.x, y: e.y, vx: 0, vy: 0, value: 0, sprite: 'heart', magnet: false });
    addText(e.x, e.y - 50, 'BOSS DROPPED!', '#ffd166', 28);
  } else if (e.kind === 'chorus') {
    spawnGem(e.x, e.y, 'gemBig'); spawnGem(e.x, e.y, 'gem');
  } else if (Math.random() < 0.02) {
    gems.push({ x: e.x, y: e.y, vx: 0, vy: 0, value: 0, sprite: 'heart', magnet: false });
  } else if (Math.random() < 0.15) spawnGem(e.x, e.y, 'gemBig');
  else if (Math.random() < 0.03) spawnGem(e.x, e.y, 'gemGold');
  else spawnGem(e.x, e.y, 'gem');
  audio.kill();
  enemies = enemies.filter((x) => x !== e);
}
function spawnGem(x: number, y: number, sprite: Gem['sprite']) {
  const value = sprite === 'gemGold' ? 20 : sprite === 'gemBig' ? 5 : 1;
  const a = Math.random() * Math.PI * 2;
  gems.push({ x, y, vx: Math.cos(a) * rand(20, 70), vy: Math.sin(a) * rand(20, 70), value, sprite, magnet: false });
}
function spawnEnemy(kind: string, boss = false) {
  const def = ENEMY_DEFS[kind];
  const hpMul = 1 + (elapsed / 60) * 0.45 + (boss ? bossIndex * 0.7 : 0);
  const a = Math.random() * Math.PI * 2;
  const d = rand(430, 545);
  enemies.push({
    id: nextId++, kind, x: player.x + Math.cos(a) * d, y: player.y + Math.sin(a) * d,
    hp: def.hp * hpMul, maxHp: def.hp * hpMul, speed: def.speed * rand(0.9, 1.1),
    dmg: def.dmg, r: boss ? 46 : def.r, xp: boss ? 60 : def.xp,
    hitFlash: 0, kx: 0, ky: 0, slowUntil: 0, vinylCd: 0, seed: Math.random() * 10, isBoss: boss,
  });
}

// ---------- weapons ----------
function nearestEnemy(x: number, y: number, maxD = Infinity, exclude = new Set<number>()) {
  let best: Enemy | null = null, bd = maxD;
  for (const e of enemies) { if (exclude.has(e.id)) continue; const d = dist(x, y, e.x, e.y); if (d < bd) { bd = d; best = e; } }
  return best;
}
function fireNoteBlaster(lv: number) {
  const target = nearestEnemy(player.x, player.y, 560);
  if (!target) return;
  const count = 1 + (lv >= 2 ? 1 : 0) + (lv >= 4 ? 1 : 0) + (lv >= 5 ? 1 : 0);
  const dmg = (12 + (lv - 1) * 5) * dmgMul();
  const base = Math.atan2(target.y - player.y, target.x - player.x);
  for (let i = 0; i < count; i++) {
    const off = (i - (count - 1) / 2) * 0.13;
    const sp = 540;
    projs.push({ x: player.x, y: player.y - 10, vx: Math.cos(base + off) * sp, vy: Math.sin(base + off) * sp, dmg, pierce: lv >= 5 ? 2 : lv >= 3 ? 1 : 0, life: 1.05, homing: false, hit: new Set() });
  }
  audio.shoot();
}
function fireBassWave(lv: number) {
  const radius = 170 + lv * 28, dmg = (18 + lv * 8) * dmgMul();
  pendingWaves.push({ delay: 0, radius, dmg });
  if (lv >= 4) pendingWaves.push({ delay: 0.22, radius: radius * 0.8, dmg: dmg * 0.7 });
  shake = Math.max(shake, 6); audio.pulse();
}
function applyWave(w: PendingWave) {
  addRing(player.x, player.y, w.radius, '#2ec4b6', 7, 0.35);
  for (const e of [...enemies]) {
    const d = dist(player.x, player.y, e.x, e.y);
    if (d < w.radius + e.r) {
      const a = Math.atan2(e.y - player.y, e.x - player.x);
      damageEnemy(e, w.dmg, Math.cos(a) * 320, Math.sin(a) * 320);
    }
  }
}
function fireBeatPulse(lv: number) {
  const radius = 130 + lv * 20, dmg = (10 + lv * 5) * dmgMul();
  addRing(player.x, player.y, radius, '#ff70a6', 6, 0.3);
  for (const e of [...enemies]) {
    if (dist(player.x, player.y, e.x, e.y) < radius + e.r) { damageEnemy(e, dmg); e.slowUntil = performance.now() / 1000 + 1.2; }
  }
  audio.pulse();
}
function fireEcho(lv: number) {
  const count = 1 + (lv >= 3 ? 1 : 0) + (lv >= 5 ? 1 : 0);
  const dmg = (16 + lv * 4) * dmgMul();
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2);
    projs.push({ x: player.x, y: player.y, vx: Math.cos(a) * 360, vy: Math.sin(a) * 360, dmg, pierce: 0, life: 2.2, homing: true, hit: new Set() });
  }
  audio.shoot();
}
function fireZap(lv: number) {
  let from = { x: player.x, y: player.y };
  const hit = new Set<number>(); const dmg = (20 + lv * 6) * dmgMul();
  const chains = 3 + lv;
  const pts: Array<{ x: number; y: number }> = [{ x: from.x, y: from.y }];
  for (let i = 0; i < chains; i++) {
    const target = nearestEnemy(from.x, from.y, 185, hit);
    if (!target) break;
    pts.push({ x: target.x, y: target.y });
    damageEnemy(target, dmg, 0, 0); hit.add(target.id); from = { x: target.x, y: target.y };
  }
  if (pts.length > 1) { bolts.push({ pts, life: 0.16 }); audio.zap(); }
}
function updateWeapons(dt: number) {
  orbitAngle += dt * (2.2 + 0.3 * (weapons.get('vinylOrbit')?.level ?? 0));
  for (const [id, w] of weapons) {
    w.cd -= dt;
    if (w.cd > 0) continue;
    switch (id) {
      case 'noteBlaster': fireNoteBlaster(w.level); w.cd = Math.max(0.26, 0.55 * Math.pow(0.92, w.level - 1)) / atkMul(); break;
      case 'bassWave': fireBassWave(w.level); w.cd = Math.max(1.4, 2.3 * Math.pow(0.93, w.level - 1)) / atkMul(); break;
      case 'beatPulse': fireBeatPulse(w.level); w.cd = Math.max(1.0, 1.65 * Math.pow(0.93, w.level - 1)) / atkMul(); break;
      case 'echoShot': fireEcho(w.level); w.cd = Math.max(0.7, 1.15 * Math.pow(0.93, w.level - 1)) / atkMul(); break;
      case 'synthZap': fireZap(w.level); w.cd = Math.max(0.8, 1.4 * Math.pow(0.93, w.level - 1)) / atkMul(); break;
      case 'vinylOrbit': w.cd = 0.1; break; // passive contact damage, no fire
    }
  }
  // vinyl contact damage
  const orbit = weapons.get('vinylOrbit');
  if (orbit) {
    const count = 1 + Math.ceil(orbit.level / 2);
    const radius = 85 + orbit.level * 9, dmg = (14 + orbit.level * 4) * dmgMul();
    for (let i = 0; i < count; i++) {
      const a = orbitAngle + (i / count) * Math.PI * 2;
      const vx = player.x + Math.cos(a) * radius, vy = player.y + Math.sin(a) * radius;
      for (const e of [...enemies]) {
        if (e.vinylCd <= 0 && dist(vx, vy, e.x, e.y) < 24 + e.r) {
          e.vinylCd = 0.45;
          const ang = Math.atan2(e.y - player.y, e.x - player.x);
          damageEnemy(e, dmg, Math.cos(ang) * 220, Math.sin(ang) * 220);
        }
      }
    }
  }
  for (const w of [...pendingWaves]) { w.delay -= dt; if (w.delay <= 0) { applyWave(w); pendingWaves.splice(pendingWaves.indexOf(w), 1); } }
}

// ---------- spawning ----------
function pickKind(): string {
  const pool: Array<[string, number]> = [['flat', 10]];
  if (elapsed > 18) pool.push(['sharp', 6]);
  if (elapsed > 32) pool.push(['offbeat', 5]);
  if (elapsed > 65) pool.push(['drone', 3.5]);
  if (elapsed > 115) pool.push(['chorus', 1.2]);
  let total = 0; for (const [, w] of pool) total += w;
  let roll = Math.random() * total;
  for (const [k, w] of pool) { roll -= w; if (roll <= 0) return k; }
  return 'flat';
}
function updateSpawns(dt: number) {
  spawnTimer -= dt;
  if (spawnTimer <= 0 && enemies.length < 170) {
    spawnTimer = Math.max(0.13, 0.5 - elapsed * 0.005);
    const batch = Math.min(6, 2 + Math.floor(elapsed / 40));
    for (let i = 0; i < batch; i++) spawnEnemy(pickKind());
  }
  if (elapsed >= bossTimer) {
    bossTimer += 120; bossIndex++;
    spawnEnemy('drone', true);
    const boss = enemies[enemies.length - 1];
    if (boss) { boss.kind = 'boss'; }
    audio.boss(); shake = Math.max(shake, 14);
    addText(player.x, player.y - 70, '⚠ THE DROP GOD APPROACHES ⚠', '#ff006e', 26);
    $('#boss-bar').classList.remove('hidden');
  }
}

// ---------- update ----------
function update(dt: number) {
  elapsed += dt;
  player.invuln = Math.max(0, player.invuln - dt);
  // movement
  let mx = 0, my = 0;
  if (keys.has('arrowleft') || keys.has('a')) mx -= 1;
  if (keys.has('arrowright') || keys.has('d')) mx += 1;
  if (keys.has('arrowup') || keys.has('w')) my -= 1;
  if (keys.has('arrowdown') || keys.has('s')) my += 1;
  if (joy.active) { mx = joy.x; my = joy.y; }
  const len = Math.hypot(mx, my);
  if (len > 0) {
    const n = Math.min(len, 1);
    player.x += (mx / Math.max(len, 1)) * moveSpeed() * n * dt;
    player.y += (my / Math.max(len, 1)) * moveSpeed() * n * dt;
    player.facing = mx !== 0 ? Math.sign(mx) : player.facing;
    player.walkPhase += dt * 10;
  }
  audio.setIntensity(Math.min(1, 0.15 + elapsed / 260 + enemies.length / 220));
  updateSpawns(dt);
  updateWeapons(dt);
  // projectiles
  for (const p of [...projs]) {
    if (p.homing) {
      const t = nearestEnemy(p.x, p.y, 520, p.hit);
      if (t) {
        const want = Math.atan2(t.y - p.y, t.x - p.x), cur = Math.atan2(p.vy, p.vx);
        let diff = want - cur; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
        const turn = Math.max(-6 * dt, Math.min(6 * dt, diff));
        const sp = Math.hypot(p.vx, p.vy);
        const na = cur + turn; p.vx = Math.cos(na) * sp; p.vy = Math.sin(na) * sp;
      }
    }
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    for (const e of [...enemies]) {
      if (p.hit.has(e.id) || dist(p.x, p.y, e.x, e.y) > 12 + e.r) continue;
      p.hit.add(e.id);
      damageEnemy(e, p.dmg, p.vx * 0.12, p.vy * 0.12);
      if (p.hit.size > p.pierce) { p.life = 0; break; }
    }
    if (p.life <= 0) projs = projs.filter((x) => x !== p);
  }
  // enemies
  const now = performance.now() / 1000;
  for (const e of [...enemies]) {
    e.hitFlash = Math.max(0, e.hitFlash - dt); e.vinylCd = Math.max(0, e.vinylCd - dt);
    const a = Math.atan2(player.y - e.y, player.x - e.x);
    const slow = now < e.slowUntil ? 0.55 : 1;
    e.x += (Math.cos(a) * e.speed * slow + e.kx) * dt;
    e.y += (Math.sin(a) * e.speed * slow + e.ky) * dt;
    e.kx *= Math.pow(0.001, dt); e.ky *= Math.pow(0.001, dt);
    if (dist(e.x, e.y, player.x, player.y) < e.r + 22 && player.invuln <= 0) {
      player.hp -= e.dmg; player.invuln = 0.4; shake = Math.max(shake, 10);
      burst(player.x, player.y, '#ff4d6d', 8, 200); audio.hurt();
      addText(player.x, player.y - 34, `-${e.dmg}`, '#ff4d6d', 18);
      if (player.hp <= 0) { player.hp = 0; gameOver(); return; }
    }
  }
  // separation (cheap O(n²), n capped at 170)
  for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < enemies.length; j++) {
    const a = enemies[i], b = enemies[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
    if (d > 0 && d < min) { const push = (min - d) * 0.4; a.x -= (dx / d) * push; a.y -= (dy / d) * push; b.x += (dx / d) * push; b.y += (dy / d) * push; }
  }
  // gems
  for (const g of [...gems]) {
    g.x += g.vx * dt; g.y += g.vy * dt; g.vx *= Math.pow(0.01, dt); g.vy *= Math.pow(0.01, dt);
    const d = dist(g.x, g.y, player.x, player.y);
    if (d < magnetR()) g.magnet = true;
    if (g.magnet) { const a = Math.atan2(player.y - g.y, player.x - g.x); const sp = 520; g.x += Math.cos(a) * sp * dt; g.y += Math.sin(a) * sp * dt; }
    if (d < 26) {
      gems = gems.filter((x) => x !== g);
      if (g.sprite === 'heart') {
        player.hp = Math.min(player.maxHp, player.hp + 15); addText(player.x, player.y - 34, '+15 HP', '#7bf1a8', 18); audio.gem();
      } else {
        player.xp += g.value * xpMul(); audio.gem();
        while (player.xp >= player.xpNext) {
          player.xp -= player.xpNext; player.level++; player.xpNext = 6 + (player.level - 1) * 4; pendingLevels++;
        }
      }
    }
  }
  // fx
  for (const p of [...particles]) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(0.05, dt); p.vy *= Math.pow(0.05, dt); p.life -= dt; if (p.life <= 0) particles = particles.filter((x) => x !== p); }
  for (const t of [...texts]) { t.y -= 46 * dt; t.life -= dt; if (t.life <= 0) texts = texts.filter((x) => x !== t); }
  for (const r of [...rings]) { r.r += (r.maxR - r.r) * Math.min(1, dt * 14); r.life -= dt; if (r.life <= 0) rings = rings.filter((x) => x !== r); }
  for (const b of [...bolts]) { b.life -= dt; if (b.life <= 0) bolts = bolts.filter((x) => x !== b); }
  shake = Math.max(0, shake - dt * 38);
  if (Math.random() < dt * 6) { // ambient floating notes
    particles.push({ x: player.x + rand(-300, 300), y: player.y + rand(-200, 200), vx: rand(-12, 12), vy: rand(-46, -24), life: 1.6, max: 1.6, color: '#7b2cbf', size: 4 });
  }
  if (pendingLevels > 0) { pendingLevels--; showLevelUp(); }
}

// ---------- render ----------
function render() {
  const sx = rand(-shake, shake), sy = rand(-shake, shake);
  const camX = player.x - W / 2 + sx, camY = player.y - H / 2 + sy;
  ctx.fillStyle = '#160b2e'; ctx.fillRect(0, 0, W, H);
  const bg = getSprite('bg');
  if (bg) {
    const startX = -((camX % 480) + 480) % 480, startY = -((camY % 480) + 480) % 480;
    for (let x = startX; x < W; x += 480) for (let y = startY; y < H; y += 480) ctx.drawImage(bg, x, y, 480, 480);
  }
  const toScreen = (wx: number, wy: number) => ({ x: wx - camX, y: wy - camY });
  const pulse = 1 + (1 - audio.beatPhase) * 0.06; // swell on the beat
  // beat ring around player
  ctx.strokeStyle = `rgba(255, 209, 102, ${0.10 * (1 - audio.beatPhase)})`; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(player.x - camX, player.y - camY, 46 + audio.beatPhase * 26, 0, Math.PI * 2); ctx.stroke();
  for (const g of gems) {
    const s = toScreen(g.x, g.y);
    if (s.x < -40 || s.y < -40 || s.x > W + 40 || s.y > H + 40) continue;
    drawSprite(g.sprite === 'heart' ? 'heart' : g.sprite, s.x, s.y + Math.sin(elapsed * 4 + g.x) * 3, g.sprite === 'gem' ? 26 : 36, 0, 1, pulse);
  }
  for (const e of enemies) {
    const s = toScreen(e.x, e.y);
    if (s.x < -80 || s.y < -80 || s.x > W + 80 || s.y > H + 80) continue;
    const bob = Math.sin(elapsed * 4 + e.seed * 3) * 3;
    const size = (e.isBoss ? 110 : e.r * 2.35) * pulse;
    drawSprite(e.isBoss ? 'boss' : ENEMY_DEFS[e.kind]?.sprite ?? 'flat', s.x, s.y + bob, size, Math.sin(elapsed * 2 + e.seed) * 0.12);
    if (e.hitFlash > 0) { ctx.globalAlpha = 0.7; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y + bob, e.r * 1.1, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
    if (!e.isBoss && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(s.x - 18, s.y - e.r - 12, 36, 5);
      ctx.fillStyle = '#ff006e'; ctx.fillRect(s.x - 18, s.y - e.r - 12, 36 * Math.max(0, e.hp / e.maxHp), 5);
    }
  }
  // vinyl orbit
  const orbit = weapons.get('vinylOrbit');
  if (orbit && state === 'playing') {
    const count = 1 + Math.ceil(orbit.level / 2), radius = 85 + orbit.level * 9;
    for (let i = 0; i < count; i++) {
      const a = orbitAngle + (i / count) * Math.PI * 2;
      const s = toScreen(player.x + Math.cos(a) * radius, player.y + Math.sin(a) * radius);
      drawSprite('vinyl', s.x, s.y, 46, a * 3);
    }
  }
  // player
  if (state !== 'gameover') {
    const s = toScreen(player.x, player.y);
    const bob = Math.sin(player.walkPhase) * (Math.hypot(0, 0) >= 0 && (keys.size || joy.active) ? 3 : 1.5);
    ctx.globalAlpha = player.invuln > 0 && Math.floor(elapsed * 20) % 2 === 0 ? 0.45 : 1;
    drawSprite('player', s.x, s.y + bob, 62 * pulse, player.facing < 0 ? 0.08 : -0.08, 1, 1 + Math.sin(player.walkPhase) * 0.04);
    ctx.globalAlpha = 1;
  }
  for (const p of projs) {
    const s = toScreen(p.x, p.y);
    drawSprite('noteShot', s.x, s.y, 32, Math.atan2(p.vy, p.vx) + Math.PI / 2);
  }
  for (const r of rings) {
    const s = toScreen(r.x, r.y);
    ctx.strokeStyle = r.color; ctx.globalAlpha = Math.max(0, r.life / r.max); ctx.lineWidth = r.width;
    ctx.beginPath(); ctx.arc(s.x, s.y, r.r, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  }
  for (const b of bolts) {
    ctx.strokeStyle = '#90e0ef'; ctx.globalAlpha = Math.max(0, b.life / 0.16); ctx.lineWidth = 3;
    ctx.beginPath();
    b.pts.forEach((pt, i) => {
      const s = toScreen(pt.x, pt.y);
      if (i === 0) ctx.moveTo(s.x, s.y); else { const prev = toScreen(b.pts[i - 1].x, b.pts[i - 1].y); ctx.lineTo((prev.x + s.x) / 2 + rand(-6, 6), (prev.y + s.y) / 2 + rand(-6, 6)); ctx.lineTo(s.x, s.y); }
    });
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  for (const p of particles) {
    const s = toScreen(p.x, p.y);
    ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(s.x, s.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const t of texts) {
    const s = toScreen(t.x, t.y);
    ctx.globalAlpha = Math.min(1, t.life * 2); ctx.font = `bold ${t.size}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3; ctx.strokeText(t.text, s.x, s.y);
    ctx.fillStyle = t.color; ctx.fillText(t.text, s.x, s.y);
  }
  ctx.globalAlpha = 1;
}

// ---------- HUD / screens ----------
const hud = $('#hud'), hpFill = $('#hp-fill'), hpText = $('#hp-text'), xpFill = $('#xp-fill');
const levelEl = $('#level'), timerEl = $('#timer'), killsEl = $('#kills'), scoreEl = $('#score');
const weaponBar = $('#weapon-bar'), bossBarWrap = $('#boss-bar'), bossFill = $('#boss-fill');
function fmtTime(s: number) { return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; }
function updateHUD() {
  hpFill.style.width = `${Math.max(0, (player.hp / player.maxHp) * 100)}%`;
  hpFill.style.background = player.hp / player.maxHp < 0.3 ? '#ff4d6d' : 'linear-gradient(90deg,#2ec4b6,#7bf1a8)';
  hpText.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;
  xpFill.style.width = `${Math.min(100, (player.xp / player.xpNext) * 100)}%`;
  levelEl.textContent = `LV ${player.level}`;
  timerEl.textContent = fmtTime(elapsed);
  killsEl.textContent = `☠ ${kills}`;
  scoreEl.textContent = `SCORE ${kills * 10 + player.level * 100 + Math.floor(elapsed) * 5}`;
  weaponBar.innerHTML = [...weapons.entries()].map(([id, w]) => `<span class="wchip" title="${WEAPONS[id].name}">${WEAPONS[id].icon} <b>${w.level}</b></span>`).join('');
  const boss = enemies.find((e) => e.isBoss);
  if (boss) bossFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
  else bossBarWrap.classList.add('hidden');
}

function showLevelUp() {
  state = 'levelup'; audio.levelUp();
  const pool = ALL_UPGRADES.filter((u) => {
    const lv = u.kind === 'weapon' ? weapons.get(u.id as WeaponId)?.level ?? 0 : passives.get(u.id as PassiveId) ?? 0;
    if (lv >= u.max) return false;
    if (u.kind === 'weapon' && !weapons.has(u.id as WeaponId) && weapons.size >= 4) return false;
    return true;
  });
  // bias toward weapons a little so builds stay interesting
  pool.sort(() => Math.random() - 0.5);
  const picks = pool.slice(0, 3);
  while (picks.length < 3) picks.push(ALL_UPGRADES[0]); // fallback (shouldn't happen)
  const wrap = $('#cards'); wrap.innerHTML = '';
  picks.forEach((u, i) => {
    const cur = u.kind === 'weapon' ? weapons.get(u.id as WeaponId)?.level ?? 0 : passives.get(u.id as PassiveId) ?? 0;
    const card = document.createElement('button');
    card.className = 'card';
    card.innerHTML = `<span class="card-icon">${u.icon}</span><span class="card-name">${u.name}</span>
      <span class="card-kind">${u.kind === 'weapon' ? 'WEAPON' : 'PASSIVE'} · LV ${cur + 1}</span>
      <span class="card-desc">${u.desc(cur + 1)}</span><span class="card-key">Press ${i + 1}</span>`;
    card.addEventListener('click', () => applyUpgrade(u));
    wrap.appendChild(card);
  });
  $('#levelup').classList.remove('hidden');
  hud.classList.add('hidden');
  (window as unknown as { __levelupPicks?: UpgradeDef[] }).__levelupPicks = picks;
}
function applyUpgrade(u: UpgradeDef) {
  audio.click();
  if (u.kind === 'weapon') {
    const id = u.id as WeaponId;
    const cur = weapons.get(id);
    weapons.set(id, { level: (cur?.level ?? 0) + 1, cd: 0 });
  } else {
    const id = u.id as PassiveId;
    passives.set(id, (passives.get(id) ?? 0) + 1);
    if (id === 'vitality') { player.maxHp += 20; player.hp = Math.min(player.maxHp, player.hp + 20); }
  }
  $('#levelup').classList.add('hidden'); hud.classList.remove('hidden');
  state = 'playing';
}
function gameOver() {
  state = 'gameover'; audio.stopMusic(); audio.gameOver();
  $('#final-stats').innerHTML = `Survived <b>${fmtTime(elapsed)}</b> · Level <b>${player.level}</b> · <b>${kills}</b> enemies dropped · Score <b>${kills * 10 + player.level * 100 + Math.floor(elapsed) * 5}</b>`;
  $('#gameover').classList.remove('hidden'); hud.classList.add('hidden'); bossBarWrap.classList.add('hidden');
}
function startGame() {
  audio.ensure(); audio.click();
  Object.assign(player, { x: 0, y: 0, hp: 100, maxHp: 100, level: 1, xp: 0, xpNext: 6, facing: 1, invuln: 0, walkPhase: 0 });
  weapons.clear(); passives.clear();
  weapons.set('noteBlaster', { level: 1, cd: 0.3 });
  enemies = []; projs = []; gems = []; particles = []; texts = []; rings = []; bolts = []; pendingWaves = [];
  elapsed = 0; kills = 0; shake = 0; spawnTimer = 0.3; bossTimer = 120; bossIndex = 0; pendingLevels = 0;
  $('#menu').classList.add('hidden'); $('#gameover').classList.add('hidden'); $('#levelup').classList.add('hidden'); $('#pause-screen').classList.add('hidden');
  hud.classList.remove('hidden'); bossBarWrap.classList.add('hidden');
  audio.startMusic();
  state = 'playing';
  for (let i = 0; i < 4; i++) spawnEnemy('flat'); // opening burst so the action starts instantly
  addText(0, -60, '🎵 DROP THE BEAT! 🎵', '#ffd166', 26);
}
function togglePause() {
  if (state === 'playing') { state = 'paused'; $('#pause-screen').classList.remove('hidden'); }
  else if (state === 'paused') { state = 'playing'; $('#pause-screen').classList.add('hidden'); }
}

// ---------- input ----------
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k === 'm') { audio.ensure(); audio.setMuted(!audio.muted); $('#mute-btn').textContent = audio.muted ? '✕' : '♪'; return; }
  if (state === 'levelup' && ['1', '2', '3'].includes(k)) {
    const picks = (window as unknown as { __levelupPicks?: UpgradeDef[] }).__levelupPicks;
    if (picks?.[Number(k) - 1]) applyUpgrade(picks[Number(k) - 1]);
    return;
  }
  if (k === 'enter' && (state === 'menu' || state === 'gameover')) { startGame(); return; }
  if ((k === 'p' || k === 'escape') && (state === 'playing' || state === 'paused')) togglePause();
  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

// touch joystick
const joyBase = $('#joy-base'), joyKnob = $('#joy-knob');
joyBase.addEventListener('pointerdown', (e) => {
  joy.active = true; joy.id = e.pointerId; joyBase.setPointerCapture(e.pointerId); moveJoy(e);
});
joyBase.addEventListener('pointermove', (e) => { if (joy.active && e.pointerId === joy.id) moveJoy(e); });
const endJoy = (e: PointerEvent) => { if (e.pointerId === joy.id) { joy.active = false; joy.x = 0; joy.y = 0; joyKnob.style.transform = 'translate(-50%,-50%)'; } };
joyBase.addEventListener('pointerup', endJoy); joyBase.addEventListener('pointercancel', endJoy);
function moveJoy(e: PointerEvent) {
  const r = joyBase.getBoundingClientRect();
  let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
  let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
  const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  joy.x = dx; joy.y = dy;
  joyKnob.style.transform = `translate(calc(-50% + ${dx * 34}px), calc(-50% + ${dy * 34}px))`;
}

// ---------- buttons ----------
$('#start-btn').addEventListener('click', startGame);
$('#restart-btn').addEventListener('click', startGame);
$('#resume-btn').addEventListener('click', togglePause);
$('#quit-btn').addEventListener('click', () => { audio.stopMusic(); state = 'menu'; $('#pause-screen').classList.add('hidden'); hud.classList.add('hidden'); $('#menu').classList.remove('hidden'); });
$('#mute-btn').addEventListener('click', () => { audio.ensure(); audio.setMuted(!audio.muted); $('#mute-btn').textContent = audio.muted ? '✕' : '♪'; });
$('#midi-btn').addEventListener('click', () => {
  audio.click();
  const blob = encodeMidiFile(16);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'beatfall-theme.mid'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
});

// ---------- loop ----------
function loop(t: number) {
  const dt = Math.min(0.033, lastTime ? (t - lastTime) / 1000 : 0.016);
  lastTime = t;
  if (state === 'playing') { update(dt); }
  if (state !== 'menu') render();
  if (state === 'playing' || state === 'levelup' || state === 'paused') updateHUD();
  requestAnimationFrame(loop);
}
loadSprites().then(() => requestAnimationFrame(loop));

// Debug / test hooks (also handy for players poking around in devtools)
(window as unknown as { BEATFALL: unknown }).BEATFALL = {
  audio,
  start: startGame,
  getState: () => ({ state, elapsed, level: player.level, hp: player.hp, maxHp: player.maxHp, xp: player.xp, kills, enemies: enemies.length, gems: gems.length, player: { x: player.x, y: player.y }, weapons: [...weapons.entries()].map(([id, w]) => [id, w.level]), boss: !!enemies.find((e) => e.isBoss) }),
  giveXp: (n: number) => { player.xp += n; },
  encodeMidi: () => encodeMidiFile(16),
  hurt: (n: number) => { player.hp -= n; if (player.hp <= 0) { player.hp = 0; gameOver(); } },
  spawn: (kind: string) => spawnEnemy(kind),
  boss: () => { bossTimer = elapsed; },
  keys,
};
