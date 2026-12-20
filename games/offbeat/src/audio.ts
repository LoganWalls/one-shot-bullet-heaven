type OscillatorType = globalThis.OscillatorType;

/** A tiny MIDI-style sequencer and synthesizer. All audio is generated in the browser. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private scheduler: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private lastShot = 0;
  private paused = false;
  enabled = true;

  constructor() {
    try {
      this.enabled = localStorage.getItem('offbeat-muted') !== 'true';
    } catch {
      this.enabled = true;
    }
  }

  async start() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.72 : 0;
      this.musicBus.gain.value = 0.2;
      this.sfxBus.gain.value = 0.42;
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer();
      this.nextNoteTime = this.ctx.currentTime + 0.06;
      this.scheduler = window.setInterval(() => this.schedule(), 25);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.ctx && this.master) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(this.enabled ? 0.72 : 0, this.ctx.currentTime, 0.025);
    }
    try {
      localStorage.setItem('offbeat-muted', String(!this.enabled));
    } catch {
      // Storage can be unavailable in private browsing; audio still works.
    }
    return this.enabled;
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (this.ctx && this.musicBus) {
      this.musicBus.gain.setTargetAtTime(paused ? 0.055 : 0.2, this.ctx.currentTime, 0.08);
    }
  }

  private schedule() {
    if (!this.ctx || !this.musicBus || this.ctx.state !== 'running') return;
    while (this.nextNoteTime < this.ctx.currentTime + 0.12) {
      this.scheduleStep(this.step, this.nextNoteTime);
      this.nextNoteTime += 60 / 112 / 4;
      this.step = (this.step + 1) % 64;
    }
  }

  private scheduleStep(step: number, time: number) {
    if (this.paused) return;
    const beat = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const roots = [45, 41, 48, 43]; // A minor, F major, C major, G major
    const root = roots[bar];

    if (beat === 0 || beat === 8 || (beat === 11 && bar % 2 === 1)) this.kick(time);
    if (beat === 4 || beat === 12) this.snare(time);
    if (beat % 2 === 0) this.hat(time, beat === 14 ? 0.055 : 0.025);

    if ([0, 3, 6, 8, 11, 14].includes(beat)) {
      const offsets = [0, 0, 7, 0, 12, 7];
      const index = [0, 3, 6, 8, 11, 14].indexOf(beat);
      this.tone(this.midi(root + offsets[index]), time, 0.18, 'square', 0.07, this.musicBus!);
    }

    const melody = [12, 15, 19, 15, 17, 19, 22, 19, 12, 16, 19, 16, 14, 17, 19, 22];
    if ([0, 2, 4, 6, 8, 10, 12, 14].includes(beat)) {
      const note = root + melody[(beat / 2 + bar * 2) % melody.length];
      this.tone(this.midi(note), time, 0.16, 'triangle', 0.045, this.musicBus!);
      if (bar === 3 && beat >= 12) {
        this.tone(this.midi(note + 12), time + 0.02, 0.11, 'sine', 0.025, this.musicBus!);
      }
    }
  }

  private midi(note: number) {
    return 440 * Math.pow(2, (note - 69) / 12);
  }

  private tone(frequency: number, time: number, duration: number, type: OscillatorType, volume: number, destination: AudioNode, endFrequency?: number) {
    if (!this.ctx) return;
    const oscillator = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, time);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, time + duration);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.02);
  }

  private kick(time: number) {
    this.tone(135, time, 0.16, 'sine', 0.2, this.musicBus!, 42);
  }

  private hat(time: number, volume: number) {
    if (!this.ctx || !this.noiseBuffer || !this.musicBus) return;
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = this.noiseBuffer;
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    source.start(time);
    source.stop(time + 0.04);
  }

  private snare(time: number) {
    if (!this.ctx || !this.noiseBuffer || !this.musicBus) return;
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = this.noiseBuffer;
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    filter.Q.value = 0.7;
    gain.gain.setValueAtTime(0.09, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    source.start(time);
    source.stop(time + 0.13);
  }

  private createNoiseBuffer() {
    const buffer = this.ctx!.createBuffer(1, this.ctx!.sampleRate, this.ctx!.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  shoot() {
    if (!this.ctx || !this.sfxBus || this.ctx.currentTime - this.lastShot < 0.075) return;
    this.lastShot = this.ctx.currentTime;
    this.tone(520 + Math.random() * 90, this.ctx.currentTime, 0.055, 'sine', 0.045, this.sfxBus, 260);
  }

  hit() {
    if (!this.ctx || !this.sfxBus) return;
    this.tone(120, this.ctx.currentTime, 0.04, 'square', 0.018, this.sfxBus, 70);
  }

  pickup() {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    this.tone(660, now, 0.09, 'sine', 0.055, this.sfxBus);
    this.tone(990, now + 0.045, 0.1, 'sine', 0.04, this.sfxBus);
  }

  hurt() {
    if (!this.ctx || !this.sfxBus) return;
    this.tone(160, this.ctx.currentTime, 0.22, 'sawtooth', 0.11, this.sfxBus, 55);
  }

  levelUp() {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    [0, 4, 7, 12].forEach((offset, index) => {
      this.tone(this.midi(69 + offset), now + index * 0.075, 0.22, 'triangle', 0.09, this.sfxBus!);
    });
  }

  upgrade() {
    if (!this.ctx || !this.sfxBus) return;
    this.tone(440, this.ctx.currentTime, 0.18, 'triangle', 0.08, this.sfxBus, 880);
  }

  boss() {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    this.tone(80, now, 0.6, 'sawtooth', 0.12, this.sfxBus, 40);
    this.tone(120, now + 0.18, 0.5, 'square', 0.05, this.sfxBus, 60);
  }

  click() {
    if (!this.ctx || !this.sfxBus) return;
    this.tone(440, this.ctx.currentTime, 0.05, 'sine', 0.04, this.sfxBus, 660);
  }
}
