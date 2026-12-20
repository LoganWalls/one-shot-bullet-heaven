import { BPM, CHORDS, PENTA, seededRand } from './midi';

const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const STEP_DUR = 60 / BPM / 4; // 16th note

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicGain!: GainNode;
  private sfxGain!: GainNode;
  private delaySend!: GainNode;
  private noiseBuf!: AudioBuffer;
  muted = false;
  playing = false;
  private nextNoteTime = 0;
  private step = 0; // global 16th counter
  private timer: number | null = null;
  private gemStreak = 0;
  private lastGemTime = 0;
  beatPhase = 0; // 0..1 within current beat, for visual pulse

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.55; this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.7; this.sfxGain.connect(this.master);
    // feedback delay for leads
    const delay = this.ctx.createDelay(1); delay.delayTime.value = STEP_DUR * 3;
    const fb = this.ctx.createGain(); fb.gain.value = 0.32;
    const wet = this.ctx.createGain(); wet.gain.value = 0.22;
    delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(this.musicGain);
    this.delaySend = this.ctx.createGain(); this.delaySend.gain.value = 1; this.delaySend.connect(delay);
    // white noise buffer
    const len = this.ctx.sampleRate * 1;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.03);
  }

  startMusic() {
    this.ensure(); if (!this.ctx || this.playing) return;
    this.playing = true;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }
  stopMusic() {
    this.playing = false;
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
  }

  /** intensity 0..1: more hats, faster lead, extra bass octave */
  setIntensity(v: number) { this.intensity = v; }
  intensity = 0;

  private schedule() {
    if (!this.ctx || !this.playing) return;
    while (this.nextNoteTime < this.ctx.currentTime + 0.15) {
      this.playStep(this.step, this.nextNoteTime, this.intensity);
      this.step++;
      this.nextNoteTime += STEP_DUR;
    }
    // visual beat phase derived from scheduler clock
    const beatDur = 60 / BPM;
    this.beatPhase = ((this.ctx.currentTime % beatDur) / beatDur);
  }

  private playStep(step: number, t: number, intensity: number) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const chord = CHORDS[bar % CHORDS.length];
    if (s % 4 === 0) this.kick(t);
    if (s === 4 || s === 12) this.snare(t);
    if (s % 2 === 1) this.hat(t, false, 0.5);
    if (intensity > 0.35 && s % 2 === 0) this.hat(t, true, 0.35);
    if (intensity > 0.65 && s % 4 === 2) this.hat(t, false, 0.28);
    if (s % 2 === 0) {
      const note = chord.root + (s === 6 || s === 14 ? 7 : 0) + (intensity > 0.7 && s === 12 ? 12 : 0);
      this.bass(t, note, STEP_DUR * 1.8);
    }
    // Lead: quieter in early bars, full pentatonic arpeggio later
    const leadGate = bar >= 2 ? (intensity > 0.5 ? 1 : 0.7) : 0.35;
    const rand = seededRand(1234 + bar * 77 + s); // mirror midi.ts variation
    if (rand() < leadGate && !(s % 4 === 3 && rand() < 0.5)) {
      const idx = (s + (bar % 4) * 2) % PENTA.length;
      this.lead(t, chord.root + PENTA[idx], STEP_DUR * 0.9);
    }
    if (s === 0) this.pad(t, chord);
  }

  private env(g: GainNode, t: number, peak: number, decay: number) {
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  }
  private osc(type: OscillatorType, freq: number, t: number, dur: number, dest: AudioNode, peak = 0.3) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    const g = this.ctx.createGain(); this.env(g, t, peak, dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  private noise(t: number, dur: number, filterType: BiquadFilterType, freq: number, peak: number, dest: AudioNode) {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq;
    const g = this.ctx.createGain(); this.env(g, t, peak, dur);
    src.connect(f); f.connect(g); g.connect(dest); src.start(t); src.stop(t + dur + 0.05);
  }
  private kick(t: number) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = this.ctx.createGain(); this.env(g, t, 0.9, 0.16);
    o.connect(g); g.connect(this.musicGain); o.start(t); o.stop(t + 0.2);
  }
  private snare(t: number) { this.noise(t, 0.14, 'bandpass', 1800, 0.5, this.musicGain); this.osc('triangle', 190, t, 0.08, this.musicGain, 0.25); }
  private hat(t: number, open: boolean, vol: number) { this.noise(t, open ? 0.22 : 0.05, 'highpass', 7000, vol, this.musicGain); }
  private bass(t: number, note: number, dur: number) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midiToFreq(note);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(220, t + dur);
    const g = this.ctx.createGain(); this.env(g, t, 0.42, dur);
    o.connect(f); f.connect(g); g.connect(this.musicGain); o.start(t); o.stop(t + dur + 0.05);
  }
  private lead(t: number, note: number, dur: number) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = midiToFreq(note);
    const g = this.ctx.createGain(); this.env(g, t, 0.11, dur);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3200;
    o.connect(f); f.connect(g); g.connect(this.musicGain); g.connect(this.delaySend);
    o.start(t); o.stop(t + dur + 0.05);
  }
  private pad(t: number, chord: typeof CHORDS[number]) {
    if (!this.ctx) return;
    for (const tone of chord.tones) {
      const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = midiToFreq(chord.root + 12 + tone);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.3);
      g.gain.setValueAtTime(0.05, t + STEP_DUR * 14); g.gain.linearRampToValueAtTime(0, t + STEP_DUR * 16);
      o.connect(g); g.connect(this.musicGain); o.start(t); o.stop(t + STEP_DUR * 16 + 0.05);
    }
  }

  // ---------- SFX ----------
  private sfxTone(freq: number, dur: number, type: OscillatorType = 'sine', peak = 0.25, slideTo?: number, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain(); this.env(g, t, peak, dur);
    o.connect(g); g.connect(this.sfxGain); o.start(t); o.stop(t + dur + 0.05);
  }
  shoot() { this.sfxTone(720 + Math.random() * 120, 0.07, 'square', 0.07, 340); }
  zap() { this.sfxTone(1400, 0.12, 'sawtooth', 0.12, 180); this.noise(this.ctx?.currentTime ?? 0, 0.08, 'highpass', 4000, 0.08, this.sfxGain); }
  hit() { this.sfxTone(220, 0.05, 'triangle', 0.1, 140); }
  kill() { this.sfxTone(320 + Math.random() * 80, 0.1, 'triangle', 0.16, 90); }
  pulse() { this.sfxTone(90, 0.28, 'sine', 0.5, 38); }
  hurt() { this.sfxTone(160, 0.2, 'sawtooth', 0.25, 70); }
  gem() {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this.lastGemTime > 900) this.gemStreak = 0;
    this.lastGemTime = now;
    const scale = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
    const note = scale[Math.min(this.gemStreak, scale.length - 1)];
    this.gemStreak++;
    this.sfxTone(midiToFreq(note), 0.14, 'sine', 0.22);
    this.sfxTone(midiToFreq(note) * 2, 0.1, 'sine', 0.07);
  }
  levelUp() {
    [57, 60, 64, 69, 72, 76, 81].forEach((n, i) => this.sfxTone(midiToFreq(n), 0.22, 'triangle', 0.22, undefined, i * 0.07));
  }
  boss() {
    this.sfxTone(70, 0.9, 'sawtooth', 0.4, 45);
    this.sfxTone(140, 0.7, 'square', 0.15, 90, 0.1);
  }
  gameOver() { [69, 65, 62, 57].forEach((n, i) => this.sfxTone(midiToFreq(n), 0.4, 'triangle', 0.25, undefined, i * 0.18)); }
  click() { this.sfxTone(600, 0.06, 'sine', 0.15); }
}
