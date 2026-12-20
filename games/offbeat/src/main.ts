import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import './style.css';
import { AudioEngine } from './audio';
import { OffbeatGame, formatTime, type EndState, type HudState, type UpgradeChoice } from './game';

const icons: Record<string, string> = {
  volume: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>',
  muted: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6m0-6-5 6"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1.2-1.5 2.5M12 17h.01"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  restart: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 8a7 7 0 0 1 11.8-1L20 12M4 12l2.1 5a7 7 0 0 0 11.8-1"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10M9 20v-6h6v6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 9-12h-7z"/>',
  notes: '<path d="M9 18V5l10-2v13M9 9l10-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="16" cy="16" rx="3" ry="2"/>',
  bass: '<path d="M4 14v-4M8 18V6M12 15V9M16 20V4M20 14v-4"/>',
  tempo: '<circle cx="12" cy="13" r="8"/><path d="m12 13 4-4M9 2h6M12 2v3"/>',
  magnet: '<path d="M6 3v9a6 6 0 0 0 12 0V3h-4v9a2 2 0 0 1-4 0V3z"/><path d="M6 7h4M14 7h4"/>',
  pierce: '<path d="M3 12h18m-5-5 5 5-5 5M3 7v10"/>',
  crit: '<path d="m12 2 2.8 6.2L21 11l-6.2 2.8L12 20l-2.8-6.2L3 11l6.2-2.8z"/><path d="m19 2 .7 1.8L22 5l-2.3.7L19 8l-.7-2.3L16 5l2.3-1.2z"/>',
  wave: '<path d="M3 12h2l2-7 4 14 3-11 3 8 2-4h2"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>',
};

function icon(name: string, className = '') {
  return `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? icons.notes}</svg>`;
}

function logo() {
  return `<svg class="brand-mark" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="11" fill="currentColor"/><path d="M16 27V11l14-3v14" fill="none" stroke="#171321" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="12" cy="28" rx="6" ry="5" transform="rotate(-15 12 28)" fill="#171321"/><ellipse cx="26" cy="23" rx="6" ry="5" transform="rotate(-15 26 23)" fill="#171321"/></svg>`;
}

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <div class="app-frame">
    <header class="topbar">
      <button class="brand" id="brandButton" aria-label="OFFBEAT home">${logo()}<span>OFFBEAT<span class="brand-dot">®</span></span></button>
      <div class="radio-status"><span class="equalizer" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span>OFFBEAT RADIO</span><span class="radio-bpm">112 BPM</span></div>
      <div class="topbar-actions">
        <button class="icon-button" id="muteButton" aria-label="Mute audio" title="Toggle audio (M)">${icon('volume')}</button>
        <button class="icon-button" id="helpButton" aria-label="How to play" title="How to play">${icon('help')}</button>
        <button class="pause-button" id="pauseButton" disabled>${icon('pause')}<span>Pause</span><kbd>P</kbd></button>
      </div>
    </header>

    <main class="game-shell" id="gameShell">
      <canvas id="gameCanvas" aria-label="OFFBEAT game arena"></canvas>

      <section class="start-screen" id="startScreen">
        <div class="start-copy">
          <div class="eyebrow"><span class="live-dot"></span> A RHYTHM-SHOOTER IN EVERY KEY</div>
          <h1>FIND YOUR<br><span>FREQUENCY.</span></h1>
          <p class="hero-description">The crowd is restless. The speakers are feedback.<br class="desktop-break"> Grab your mic and survive the set.</p>
          <div class="start-actions">
            <button class="primary-button" id="startButton"><span>Start the set</span>${icon('arrow')}</button>
            <span class="start-note">4 MINUTES · ENDLESS ENCORES</span>
          </div>
          <div class="control-strip">
            <div class="control-item"><div class="key-group"><kbd>W</kbd><span><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span></div><span>Move</span></div>
            <div class="control-divider"></div>
            <div class="control-item"><span class="auto-icon">${icon('notes')}</span><span>Auto-play shots</span></div>
            <div class="control-divider"></div>
            <div class="control-item"><span class="mouse-icon"></span><span>Drag to move</span></div>
          </div>
        </div>

        <div class="start-art" aria-hidden="true">
          <div class="vinyl"><div class="vinyl-label">OFF<br>BEAT</div></div>
          <div class="album-cover">
            <div class="album-top"><span>OFFBEAT</span><span>01 / 04</span></div>
            <div class="album-title">FIND YOUR<br>FREQUENCY</div>
            <img src="/art/player.svg" alt="" />
            <div class="album-bottom"><span>ORIGINAL SOUNDTRACK</span><span>♪ 112 BPM</span></div>
          </div>
          <div class="floating-note note-one">♪</div><div class="floating-note note-two">♫</div>
          <div class="track-sticker"><span class="sticker-dot"></span><div><small>NOW PLAYING</small><strong>NEON GROOVE</strong></div><span class="sticker-bars">▂▄▆</span></div>
        </div>

        <div class="start-footer">
          <span><span class="headphone-symbol">⌁</span> HEADPHONES RECOMMENDED</span>
          <a href="/audio/offbeat-theme.mid" download>GET THE ORIGINAL MIDI ${icon('arrow')}</a>
        </div>
      </section>

      <section class="hud hidden" id="hud" aria-label="Game status">
        <div class="hud-top">
          <div class="player-status glass-panel">
            <div class="player-avatar"><img src="/art/player.svg" alt="" /><span id="levelBadge">1</span></div>
            <div class="player-bars">
              <div class="bar-label"><span id="hpText">100 / 100 HP</span><span>LEVEL <b id="levelText">1</b></span></div>
              <div class="health-track"><div class="health-fill" id="healthFill"></div></div>
              <div class="xp-track"><div class="xp-fill" id="xpFill"></div></div>
            </div>
          </div>
          <div class="track-status">
            <div class="track-status-top"><span id="sectionName">NEON GROOVE</span><span id="timerText">0:00 / 4:00</span></div>
            <div class="song-progress"><div id="songProgress"></div><i class="progress-marker marker-one"></i><i class="progress-marker marker-two"></i><i class="progress-marker marker-three"></i></div>
          </div>
          <div class="score-status"><span>SCORE</span><strong id="scoreText">0</strong><small><i></i><span id="enemyCount">0</span> DISSONANT NOISES</small></div>
        </div>
        <div class="hud-bottom">
          <div class="weapon-status glass-panel"><span class="weapon-icon">${icon('wave')}</span><div><small>YOUR WEAPON</small><strong>SOUND WAVE <span id="weaponLevel">LV. 1</span></strong></div><span class="auto-label">AUTO</span></div>
          <div class="game-hint"><span><kbd>WASD</kbd> MOVE</span><i>·</i><span><kbd>P</kbd> PAUSE</span><i>·</i><span>DRAG TO MOVE</span></div>
          <div class="combo-status" id="comboStatus"><small>COMBO</small><strong id="comboText">×1.0</strong><span id="comboCount">KEEP THE BEAT</span></div>
        </div>
      </section>

      <div class="announcement" id="announcement" aria-live="polite"><span id="announceEyebrow"></span><strong id="announceTitle"></strong><small id="announceSubtitle"></small></div>

      <section class="modal-layer hidden" id="upgradeScreen" aria-label="Choose an upgrade">
        <div class="upgrade-modal">
          <div class="modal-eyebrow">NEW FREQUENCY UNLOCKED</div>
          <h2>LEVEL <span id="upgradeLevel">2</span> <span class="title-accent">UP!</span></h2>
          <p>Choose your next instrument. Make it weird.</p>
          <div class="upgrade-grid" id="upgradeGrid"></div>
          <div class="modal-footnote"><span class="keyboard-hint">PRESS <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> OR CLICK A CARD</span><span class="touch-hint">TAP A CARD TO EQUIP</span></div>
        </div>
      </section>

      <section class="modal-layer hidden" id="pauseScreen" aria-label="Game paused">
        <div class="small-modal">
          <div class="modal-eyebrow">TAKE A BREATHER</div>
          <h2>SET <span class="title-accent">PAUSED.</span></h2>
          <p>The crowd can wait. Your high score can’t.</p>
          <button class="primary-button full-width" id="resumeButton"><span>Back to the beat</span>${icon('play')}</button>
          <button class="secondary-button full-width" id="pauseHomeButton">${icon('home')} Back to title</button>
          <div class="pause-tip">TIP · Staying close to the action builds your combo faster.</div>
        </div>
      </section>

      <section class="modal-layer hidden" id="endScreen" aria-label="Run results">
        <div class="small-modal end-modal">
          <div class="result-art" id="resultArt"><img src="/art/player.svg" alt="" /><span id="resultNote">♪</span></div>
          <div class="modal-eyebrow" id="endEyebrow">THAT’S A WRAP</div>
          <h2 id="endTitle">SET <span class="title-accent">OVER.</span></h2>
          <p id="endMessage">The dissonance got the better of you. One more song?</p>
          <div class="final-score"><span>FINAL SCORE</span><strong id="finalScore">0</strong></div>
          <div class="result-stats">
            <div><span>TIME</span><strong id="resultTime">0:00</strong></div>
            <div><span>LEVEL</span><strong id="resultLevel">1</strong></div>
            <div><span>NOISES</span><strong id="resultKills">0</strong></div>
            <div><span>BEST COMBO</span><strong id="resultCombo">0</strong></div>
          </div>
          <button class="primary-button full-width" id="restartButton"><span>Play another set</span>${icon('restart')}</button>
          <button class="secondary-button full-width" id="endHomeButton">${icon('home')} Back to title</button>
        </div>
      </section>

      <section class="modal-layer hidden" id="helpScreen" aria-label="How to play">
        <div class="small-modal help-modal">
          <button class="modal-close icon-button" id="closeHelpButton" aria-label="Close help">${icon('close')}</button>
          <div class="modal-eyebrow">BACKSTAGE PASS</div>
          <h2>HOW TO <span class="title-accent">SHRED.</span></h2>
          <div class="help-steps">
            <div><span>01</span><div><strong>Move to the beat</strong><p>Use WASD or arrow keys. On touch screens, drag anywhere in the arena.</p></div></div>
            <div><span>02</span><div><strong>Let the notes fly</strong><p>Your sound waves auto-target the nearest noise. Keep moving and collect XP.</p></div></div>
            <div><span>03</span><div><strong>Level up your sound</strong><p>Pick upgrades with 1, 2, or 3. Chain quick kills for a higher score multiplier.</p></div></div>
          </div>
          <div class="help-goal">Survive the full 4-minute set and defeat the Feedback King.</div>
          <button class="primary-button full-width" id="gotItButton"><span>Got it. Let’s play.</span>${icon('arrow')}</button>
        </div>
      </section>
    </main>
  </div>
`;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $('gameCanvas') as HTMLCanvasElement;
const audio = new AudioEngine();
let helpWasPlaying = false;
let announcementTimeout = 0;

const game = new OffbeatGame(canvas, audio, {
  onHud: updateHud,
  onUpgrade: showUpgrades,
  onEnd: showEnd,
  onAnnounce: showAnnouncement,
  onPauseChange: (paused) => {
    $('pauseScreen').classList.toggle('hidden', !paused);
    updatePauseButton();
  },
});

if (import.meta.env.DEV) {
  (window as unknown as { __offbeat: OffbeatGame }).__offbeat = game;
}

void game.loadAssets();
updateMuteButton();

const gameSections = [
  { at: 0, name: 'NEON GROOVE' }, { at: 45, name: 'STATIC CLING' },
  { at: 90, name: 'BASS LINE' }, { at: 120, name: 'THE DROP' }, { at: 180, name: 'MAXIMUM VOLUME' },
];

function updateHud(state: HudState) {
  const hpPercent = Math.max(0, state.hp / state.maxHp * 100);
  $('healthFill').style.width = `${hpPercent}%`;
  $('healthFill').classList.toggle('low', hpPercent < 30);
  $('hpText').textContent = `${state.hp} / ${state.maxHp} HP`;
  $('levelText').textContent = String(state.level);
  $('levelBadge').textContent = String(state.level);
  $('xpFill').style.width = `${Math.min(100, state.xp / state.nextXp * 100)}%`;
  $('timerText').textContent = `${formatTime(state.elapsed)} / 4:00`;
  $('songProgress').style.width = `${Math.min(100, state.elapsed / 240 * 100)}%`;
  const section = [...gameSections].reverse().find((item) => state.elapsed >= item.at);
  $('sectionName').textContent = section?.name ?? 'NEON GROOVE';
  $('scoreText').textContent = state.score.toLocaleString();
  $('enemyCount').textContent = String(state.enemies);
  $('weaponLevel').textContent = `LV. ${state.weaponLevel}`;
  $('comboText').textContent = `×${state.multiplier.toFixed(1)}`;
  $('comboCount').textContent = state.combo > 0 ? `${state.combo} HIT STREAK` : 'KEEP THE BEAT';
  $('comboStatus').classList.toggle('active', state.combo >= 8);
}

function showUpgrades(choices: UpgradeChoice[], level: number) {
  $('upgradeLevel').textContent = String(level);
  $('upgradeGrid').innerHTML = choices.map((choice, index) => `
    <button class="upgrade-card" data-upgrade="${choice.id}" style="--upgrade-color:${choice.color}">
      <span class="upgrade-number">${index + 1}</span>
      <span class="upgrade-icon">${icon(choice.icon)}</span>
      <span class="upgrade-copy"><small>UPGRADE ${choice.level}</small><strong>${choice.name}</strong><span>${choice.description}</span></span>
      <span class="upgrade-select">${icon('arrow')}</span>
    </button>
  `).join('');
  $('upgradeScreen').classList.remove('hidden');
  $('pauseScreen').classList.add('hidden');
  updatePauseButton();
}

function showEnd(state: EndState) {
  $('upgradeScreen').classList.add('hidden');
  $('pauseScreen').classList.add('hidden');
  $('endEyebrow').textContent = state.victory ? 'YOU STOLE THE SHOW' : 'THAT’S A WRAP';
  $('endTitle').innerHTML = state.victory ? 'ENCORE!<br><span class="title-accent">YOU DID IT.</span>' : 'SET <span class="title-accent">OVER.</span>';
  $('endMessage').textContent = state.victory ? 'Four minutes. One legend. The crowd is going absolutely feral.' : 'The dissonance got the better of you. One more song?';
  $('finalScore').textContent = state.score.toLocaleString();
  $('resultTime').textContent = formatTime(state.elapsed);
  $('resultLevel').textContent = String(state.level);
  $('resultKills').textContent = state.kills.toLocaleString();
  $('resultCombo').textContent = String(state.bestCombo);
  $('resultNote').textContent = state.victory ? '★' : '♪';
  $('resultArt').classList.toggle('victory', state.victory);
  $('endScreen').classList.remove('hidden');
  updatePauseButton();
}

function showAnnouncement(eyebrow: string, title: string, subtitle: string, tone = '#f7ff6a') {
  window.clearTimeout(announcementTimeout);
  $('announceEyebrow').textContent = eyebrow;
  $('announceTitle').textContent = title;
  $('announceSubtitle').textContent = subtitle;
  $('announcement').style.setProperty('--announce-color', tone);
  const element = $('announcement');
  element.classList.remove('show');
  void element.offsetWidth;
  element.classList.add('show');
  announcementTimeout = window.setTimeout(() => element.classList.remove('show'), 2600);
}

async function beginRun() {
  await audio.start();
  audio.click();
  $('startScreen').classList.add('hidden');
  $('endScreen').classList.add('hidden');
  $('pauseScreen').classList.add('hidden');
  $('upgradeScreen').classList.add('hidden');
  $('helpScreen').classList.add('hidden');
  $('hud').classList.remove('hidden');
  game.start();
  updatePauseButton();
}

function goHome() {
  game.toTitle();
  $('startScreen').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('endScreen').classList.add('hidden');
  $('pauseScreen').classList.add('hidden');
  $('upgradeScreen').classList.add('hidden');
  $('announcement').classList.remove('show');
  updatePauseButton();
}

function updatePauseButton() {
  const button = $<HTMLButtonElement>('pauseButton');
  const active = game.state === 'playing' || game.state === 'paused';
  button.disabled = !active;
  button.innerHTML = game.state === 'paused' ? `${icon('play')}<span>Resume</span><kbd>P</kbd>` : `${icon('pause')}<span>Pause</span><kbd>P</kbd>`;
}

function updateMuteButton() {
  $('muteButton').innerHTML = icon(audio.enabled ? 'volume' : 'muted');
  $('muteButton').setAttribute('aria-label', audio.enabled ? 'Mute audio' : 'Enable audio');
  $('muteButton').classList.toggle('muted', !audio.enabled);
}

function toggleMute() {
  void audio.start().then(() => {
    audio.toggle();
    updateMuteButton();
  });
}

function togglePause() {
  if (game.state === 'playing' || game.state === 'paused') {
    game.togglePause();
    updatePauseButton();
  }
}

function openHelp() {
  helpWasPlaying = game.state === 'playing';
  if (helpWasPlaying) {
    game.pause();
    $('pauseScreen').classList.add('hidden');
  }
  $('helpScreen').classList.remove('hidden');
}

function closeHelp() {
  $('helpScreen').classList.add('hidden');
  if (helpWasPlaying && game.state === 'paused') game.resume();
  helpWasPlaying = false;
  updatePauseButton();
}

$('startButton').addEventListener('click', beginRun);
$('restartButton').addEventListener('click', beginRun);
$('brandButton').addEventListener('click', goHome);
$('pauseHomeButton').addEventListener('click', goHome);
$('endHomeButton').addEventListener('click', goHome);
$('resumeButton').addEventListener('click', () => { game.resume(); updatePauseButton(); });
$('pauseButton').addEventListener('click', togglePause);
$('muteButton').addEventListener('click', toggleMute);
$('helpButton').addEventListener('click', openHelp);
$('closeHelpButton').addEventListener('click', closeHelp);
$('gotItButton').addEventListener('click', closeHelp);
$('upgradeGrid').addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-upgrade]');
  if (!button) return;
  audio.click();
  game.chooseUpgrade(button.dataset.upgrade!);
  if ((game.state as string) === 'playing') $('upgradeScreen').classList.add('hidden');
  updatePauseButton();
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'm') toggleMute();
  if ((key === 'p' || key === 'escape') && $('helpScreen').classList.contains('hidden')) {
    event.preventDefault();
    togglePause();
  }
  if (game.state === 'upgrade' && ['1', '2', '3'].includes(key)) {
    const button = document.querySelector<HTMLButtonElement>(`[data-upgrade]:nth-child(${Number(key)})`);
    if (button) {
      audio.click();
      game.chooseUpgrade(button.dataset.upgrade!);
      if ((game.state as string) === 'playing') $('upgradeScreen').classList.add('hidden');
    }
  }
  if (key === 'enter' && game.state === 'title') void beginRun();
});

window.addEventListener('resize', () => updatePauseButton());
