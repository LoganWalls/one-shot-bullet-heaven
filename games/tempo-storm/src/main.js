// main.js — bootstrap, HUD wiring, level-up UI, RAF loop.
import { Game } from './game.js';
import { AudioEngine } from './audio.js';

const $ = (s) => document.querySelector(s);

const audio = new AudioEngine();
const svg = $('#stage');

// ---------- HUD ----------
const hud = {
  el: {
    root: $('#hud'), xp: $('#xpbar'), timer: $('#timer'), kills: $('#kills'),
    lvl: $('#lvl'), hp: $('#hpbar'), hptext: $('#hptext'), combo: $('#combo'),
    beat: $('#beatdot'), wbar: $('#weaponbar'),
  },
  beatGlow: 0,
  update(game) {
    const p = game.player;
    this.el.xp.style.width = `${Math.min(100, (p.xp / p.xpNext) * 100).toFixed(1)}%`;
    const m = Math.floor(game.time / 60), s = Math.floor(game.time % 60);
    this.el.timer.textContent = `${m}:${String(s).padStart(2, '0')}`;
    this.el.kills.textContent = game.kills;
    this.el.lvl.textContent = p.level;
    this.el.hp.style.width = `${(p.hp / p.maxHp) * 100}%`;
    this.el.hptext.textContent = `${Math.ceil(p.hp)}/${p.maxHp}`;
    if (this.beatGlow > 0) {
      this.beatGlow -= 0.05;
      this.el.beat.style.opacity = Math.max(0.25, this.beatGlow);
      this.el.beat.style.transform = `scale(${1 + this.beatGlow * 0.6})`;
    }
  },
  pulseBeat() { this.beatGlow = 1; },
  setCombo(n) {
    if (n >= 3) {
      this.el.combo.textContent = `♪ x${n}`;
      this.el.combo.style.opacity = 1;
      this.el.combo.style.fontSize = `${Math.min(40, 24 + n)}px`;
    } else {
      this.el.combo.style.opacity = 0;
    }
  },
  flashDamage() {
    let f = $('#damageflash');
    if (!f) {
      f = document.createElement('div');
      f.id = 'damageflash';
      f.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:8;background:radial-gradient(ellipse at center, transparent 55%, rgba(255,40,60,0.45));opacity:0;transition:opacity .4s';
      document.body.appendChild(f);
    }
    f.style.opacity = 1;
    setTimeout(() => { f.style.opacity = 0; }, 90);
  },
  renderWeaponBar(game) {
    this.el.wbar.innerHTML = '';
    for (const id of Object.keys(game.weapons)) {
      const d = document.createElement('div');
      d.className = 'wicon';
      d.innerHTML = `<span style="font-size:22px">${{ arpeggio: '🎵', bassdrop: '🔊', tremolo: '🌀', staccato: '⚡' }[id]}</span>`;
      d.title = id;
      this.el.wbar.appendChild(d);
    }
  },
  // ---------- level-up flow ----------
  levelUpQueue: 0,
  requestLevelUp() {
    this.levelUpQueue++;
    this._maybeShowLevelUp();
  },
  _maybeShowLevelUp() {
    if (this.levelUpQueue <= 0 || this._showingLevelUp || !game.running || game.over) return;
    this._showingLevelUp = true;
    this.levelUpQueue--;
    game.paused = true;
    audio.sfxLevelUp();
    const wrap = $('#cards');
    wrap.innerHTML = '';
    for (const choice of game.rollUpgrades()) {
      const info = game.describeUpgrade(choice);
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `
        <div class="cicon"><span style="font-size:52px">${info.icon}</span></div>
        <h3>${info.name}</h3>
        <p>${info.desc}</p>
        <div class="lvl">${choice.isNew ? 'NEW' : `Lv ${choice.lvl}`}</div>`;
      card.addEventListener('click', () => {
        game.applyUpgrade(choice);
        $('#levelup').classList.add('hidden');
        game.paused = false;
        this._showingLevelUp = false;
        this._maybeShowLevelUp();
      });
      wrap.appendChild(card);
    }
    $('#levelup').classList.remove('hidden');
  },
  showGameOver(game) {
    const m = Math.floor(game.time / 60), s = Math.floor(game.time % 60);
    $('#finalstats').innerHTML = `
      Survived <b style="color:#ffd75e">${m}:${String(s).padStart(2, '0')}</b><br>
      Noise silenced: <b style="color:#ffd75e">${game.kills}</b> ♪<br>
      Conductor level: <b style="color:#ffd75e">${game.player.level}</b>`;
    setTimeout(() => $('#gameover').classList.remove('hidden'), 600);
  },
};

// ---------- game instance ----------
let game = new Game({ svg, audio, hud });

function resize() {
  game.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

// ---------- main loop ----------
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.error || e.message)));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rej: ' + String(e.reason)));
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame); // re-register first so one throw can't kill the loop
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  try {
    game.update(dt);
  } catch (err) {
    window.__errors.push('frame: ' + (err && err.stack || err));
  }
}
requestAnimationFrame(frame);

// ---------- start / retry ----------
async function startGame() {
  $('#start').classList.add('hidden');
  $('#gameover').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  await audio.init();
  audio.setMusicVolume(-7);
  if (game._tremoloEl) game._tremoloEl.remove();
  game.destroy();
  game = new Game({ svg, audio, hud });
  game.resize(window.innerWidth, window.innerHeight);
  hud.levelUpQueue = 0; hud._showingLevelUp = false;
  document.getElementById('pausemark').classList.add('hidden');
  game.start();
  window.__game = game;
}

$('#startbtn').addEventListener('click', startGame);
$('#retrybtn').addEventListener('click', startGame);

// debug hooks for automated testing
window.__game = game;
window.__hud = hud;