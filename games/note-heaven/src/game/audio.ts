// Generative music + sound-effect engine built on the Web Audio API.
// Music is a looping generative loop (bass / pad / arpeggio / kick / hats)
// in a minor-key progression (Am - F - C - G) whose tempo and intensity
// scale up as the wave level rises. SFX are short synthesized bursts.

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

type Chord = { bass: number; pad: number[] };
const PROG: Chord[] = [
  { bass: 45, pad: [57, 60, 64] }, // Am
  { bass: 41, pad: [53, 57, 60] }, // F
  { bass: 48, pad: [55, 60, 64] }, // C
  { bass: 43, pad: [55, 59, 62] } // G
];

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private timer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private bpm = 96;
  private intensity = 0.25;
  private barCount = 0;
  private running = false;
  private noiseBuffer: AudioBuffer | null = null;

  ensure(): AudioContext {
    if (!this.ctx) {
      const AC: typeof AudioContext =
        window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 24;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(comp);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.5;
      this.musicBus.connect(this.master);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.85;
      this.sfxBus.connect(this.master);
      this.noiseBuffer = this.makeNoiseBuffer();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    this.resetClockIfCaughtUp();
    return this.ctx;
  }

  /** Called after the context resumes so the scheduler doesn't burst-schedule. */
  private resetClockIfCaughtUp() {
    if (this.ctx && this.running && this.nextStepTime < this.ctx.currentTime) {
      this.nextStepTime = this.ctx.currentTime + 0.1;
    }
  }

  private makeNoiseBuffer(): AudioBuffer {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 1.2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  setTempo(bpm: number) {
    this.bpm = Math.max(70, Math.min(150, bpm));
  }

  setIntensity(x: number) {
    this.intensity = Math.max(0, Math.min(1, x));
  }

  setMusicVolume(x: number) {
    if (this.ctx) this.musicBus.gain.value = x;
  }

  start() {
    const ctx = this.ensure();
    if (this.running) return;
    this.running = true;
    this.barCount = 0;
    this.step = 0;
    this.nextStepTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stop() {
    this.running = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private schedule() {
    if (!this.ctx || !this.running) return;
    const stepDur = 60 / this.bpm / 4; // 16th notes
    let guard = 0;
    while (this.nextStepTime < this.ctx.currentTime + 0.14 && guard++ < 24) {
      this.playStep(this.step, this.nextStepTime);
      this.nextStepTime += stepDur;
      this.step++;
      if (this.step % 16 === 0) this.barCount++;
    }
    if (guard >= 24 && this.nextStepTime < this.ctx.currentTime) {
      this.nextStepTime = this.ctx.currentTime + 0.05;
    }
  }

  private chord(): Chord {
    return PROG[Math.floor(this.step / 16) % PROG.length];
  }

  private playStep(step: number, t: number) {
    const ctx = this.ctx!;
    const chord = this.chord();
    const stepInBar = step % 16;
    const bar = Math.floor(step / 16);

    // Pad at the top of each bar
    if (stepInBar === 0) this.playPad(chord, t, 60 / this.bpm * 4 * 1.02, bar);

    // Bass pattern: root on 1 & 3, fifth on 3, octave on 4 (8th-note grid)
    if (stepInBar % 2 === 0) {
      const beat = stepInBar / 2; // 0..7
      let midiNote: number | null = null;
      if (beat === 0) midiNote = chord.bass;
      else if (beat === 2) midiNote = chord.bass + 7;
      else if (beat === 4) midiNote = chord.bass;
      else if (beat === 6) midiNote = chord.bass + 12;
      // occasional gallop at high intensity
      else if (this.intensity > 0.55 && Math.random() < 0.35)
        midiNote = chord.bass + [7, 12, 4][Math.floor(Math.random() * 3)];
      if (midiNote !== null) this.playBass(midiNote, t, 60 / this.bpm / 2);
    }

    // Arp: chord tones arpeggio, looser rhythmic density with intensity
    const arpDensity = 0.35 + this.intensity * 0.55;
    if (Math.random() < arpDensity) {
      const tones = [...chord.pad, chord.pad[0] + 12];
      const tone = tones[Math.floor(Math.random() * tones.length)];
      this.playPluck(tone, t, this.intensity);
    }

    // Hats on 8ths, kick on 1 & 3 when intensity is decent
    if (stepInBar % 2 === 0 && this.intensity > 0.18) {
      this.playHat(t, stepInBar % 4 === 0 ? 0.32 : 0.16);
    }
    if (this.intensity > 0.3 && (stepInBar === 0 || stepInBar === 8)) {
      this.playKick(t);
    }
  }

  private playPad(chord: Chord, t: number, dur: number, bar: number) {
    const ctx = this.ctx!;
    const padGain = this.ctx!.createGain();
    padGain.gain.setValueAtTime(0.0001, t);
    padGain.gain.linearRampToValueAtTime(0.055 + this.intensity * 0.03, t + 0.5);
    padGain.gain.linearRampToValueAtTime(0.0001, t + dur);
    padGain.connect(this.musicBus);
    chord.pad.forEach((n, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = midi(n);
      osc.detune.value = (i - 1) * 6 + (bar % 2 === 0 ? 4 : -4);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 900 + this.intensity * 1400;
      lp.Q.value = 0.6;
      osc.connect(lp).connect(padGain);
      osc.start(t);
      osc.stop(t + dur + 0.1);
    });
  }

  private playBass(n: number, t: number, dur: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.value = midi(n);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 420 + this.intensity * 260;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11 + this.intensity * 0.05, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp).connect(g).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private playPluck(n: number, t: number, intensity: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = midi(n + 12);
    const g = ctx.createGain();
    const peak = 0.05 + Math.random() * 0.035 + intensity * 0.03;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2400 + intensity * 2200;
    osc.connect(lp).connect(g).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  private playKick(t: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(g).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  private playHat(t: number, gain: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer!;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    src.connect(hp).connect(g).connect(this.musicBus);
    src.start(t, Math.random() * 0.8);
    src.stop(t + 0.06);
  }

  // ---------- SFX ----------

  private out() {
    this.ensure();
    return this.sfxBus;
  }

  private blip(freq: number, dur: number, type: OscillatorType, gain: number, slide = 1) {
    const ctx = this.ensure();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide !== 1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private noise(dur: number, filterFreq: number, gain: number, type: BiquadFilterType = "bandpass") {
    const ctx = this.ensure();
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer!;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = filterFreq;
    f.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  sfxShoot() {
    if (Math.random() < 0.4) return; // keep it soft / not machine-gun-y
    this.blip(880 + Math.random() * 160, 0.08, "triangle", 0.045, 0.55);
  }

  sfxHit() {
    this.noise(0.07, 1400 + Math.random() * 600, 0.09);
    this.blip(190 + Math.random() * 60, 0.09, "square", 0.05, 0.5);
  }

  sfxKill() {
    this.blip(520, 0.14, "triangle", 0.1, 1.8);
    this.noise(0.12, 900, 0.08, "highpass");
  }

  sfxPickup() {
    this.blip(660, 0.09, "sine", 0.09, 1.4);
    setTimeout(() => this.blip(990, 0.12, "sine", 0.08, 1.2), 55);
  }

  sfxHeart() {
    this.blip(523, 0.12, "sine", 0.12, 1.3);
    setTimeout(() => this.blip(784, 0.16, "sine", 0.1, 1.3), 90);
  }

  sfxLevelUp() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((n, i) => setTimeout(() => this.blip(n, 0.16, "triangle", 0.12, 1.05), i * 70));
  }

  sfxHurt() {
    this.blip(140, 0.25, "sawtooth", 0.16, 0.35);
    this.noise(0.2, 320, 0.14, "lowpass");
  }

  sfxGameOver() {
    const notes = [392, 330, 262, 196];
    notes.forEach((n, i) => setTimeout(() => this.blip(n, 0.34, "triangle", 0.12, 0.9), i * 160));
  }

  sfxBossSpawn() {
    const ctx = this.ensure();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(90, t);
    osc.frequency.exponentialRampToValueAtTime(720, t + 0.9);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    osc.connect(lp).connect(g).connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 1.05);
  }

  sfxUiClick() {
    this.blip(720, 0.06, "sine", 0.07, 1.3);
  }

  sfxUiHover() {
    this.blip(980, 0.04, "sine", 0.03, 1.1);
  }

  sfxUpgrade() {
    this.blip(587, 0.12, "triangle", 0.12, 1.5);
    setTimeout(() => this.blip(880, 0.18, "triangle", 0.1, 1.2), 75);
  }
}
