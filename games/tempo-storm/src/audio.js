// audio.js — procedural music & SFX built on Tone.js (Web Audio).
// "MIDI-style": everything is note-number driven via Tone synth voices.
import * as Tone from 'tone';

// 16th-step bass pattern (semitone offsets over chord root, -1 = rest)
const BASS_PATTERN = [0, -1, 0, -1, 7, -1, 0, 5, 0, -1, 0, -1, 7, -1, 10, -1];

export class AudioEngine {
  constructor() {
    this.ready = false;
    this.muted = false;
    this.beatCallbacks = [];
    this.barCount = 0;
    this.beatInBar = 0;
  }

  async init() {
    if (this.ready) return;
    await Tone.start();
    Tone.Transport.bpm.value = 126;
    Tone.Destination.volume.value = -7;
    this.ready = true;
    this._buildInstruments();
    this._buildSequencer();
  }

  _buildInstruments() {
    // --- music voices ---
    this.kick = new Tone.MembraneSynth({
      pitchDecay: 0.06, octaves: 7, envelope: { attack: 0.001, decay: 0.28, sustain: 0, release: 0.4 },
    }).toDestination();
    this.kick.volume.value = -4;

    this.snare = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.14, sustain: 0 } })
      .toDestination();
    this.snare.volume.value = -12;

    this.hat = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.045, sustain: 0 } })
      .toDestination();
    this.hat.volume.value = -16;

    this.bass = new Tone.MonoSynth({
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.005, decay: 0.22, sustain: 0.35, release: 0.3 },
      filter: { Q: 4, type: 'lowpass', rolloff: -24 },
      filterEnvelope: { attack: 0.005, decay: 0.2, sustain: 0.4, baseFrequency: 60, octaves: 2.4 },
    }).toDestination();
    this.bass.volume.value = -10;

    this.arp = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle8' },
      envelope: { attack: 0.004, decay: 0.18, sustain: 0.12, release: 0.5 },
      volume: -17,
    }).toDestination();

    this.pad = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 0.6, decay: 0.4, sustain: 0.7, release: 2.2 },
      volume: -22,
    }).toDestination();

    // --- sfx voices (short synths, note-driven) ---
    this.shootSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'square' },
      envelope: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.08 },
      volume: -20,
    }).toDestination();

    this.bassHit = new Tone.MonoSynth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.002, decay: 0.35, sustain: 0.1, release: 0.3 },
      filter: { Q: 2, type: 'lowpass' },
      volume: -10,
    }).toDestination();

    this.pickupSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.1 },
      volume: -16,
    }).toDestination();

    this.fanfareSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.01, decay: 0.25, sustain: 0.4, release: 0.6 },
      volume: -14,
    }).toDestination();
  }

  // chord progression in A minor: Am - F - C - G  (roots as semitone numbers)
  // semitones from C: A=9, F=5, C=0, G=7
  static PROG = [
    { root: 9, chord: [57, 60, 64] }, // Am: A3 C4 E4
    { root: 5, chord: [53, 57, 60] }, // F:  F3 A3 C4
    { root: 0, chord: [52, 55, 60] }, // C:  E3 G3 C4
    { root: 7, chord: [55, 59, 62] }, // G:  G3 B3 D4
  ];

  _buildSequencer() {
    this.seq = new Tone.Sequence((time, s) => {
      try { this._seqStep(time, s); } catch (e) { /* music glitch must never break the game */ }
    }, [...Array(16).keys()], '16n');
    this.seq.start(0);
    Tone.Transport.start();
  }

  _seqStep(time, s) {
      const prog = AudioEngine.PROG[this.barCount % 4];
      const rootMidi = 33 + prog.root; // A1 = 33

      // drums
      if (s % 4 === 0) this.kick.triggerAttackRelease('C1', 0.2, time);
      if (s === 4 || s === 12) this.snare.triggerAttackRelease(0.12, time);
      if (s % 2 === 1) this.hat.triggerAttackRelease(0.03, time);

      // bass
      const off = BASS_PATTERN[s];
      if (off >= 0) {
        const n = Tone.Frequency(rootMidi + off, 'midi');
        this.bass.triggerAttackRelease(n, '8n', time);
      }

      // arpeggio on offbeats (8ths)
      if (s % 2 === 0) {
        const idx = (s / 2) % 3;
        const octaveUp = (s >= 8) ? 12 : 0;
        this.arp.triggerAttackRelease(Tone.Frequency(prog.chord[idx] + octaveUp, 'midi'), '16n', time);
      }

      // pad at bar start
      if (s === 0) {
        this.pad.triggerAttackRelease(prog.chord.map(m => Tone.Frequency(m + 12, 'midi')), '2n', time);
        this.barCount++;
      }

      // beat callbacks: fire on every beat (s % 4 === 0)
      if (s % 4 === 0) {
        const beat = s / 4;
        const delay = Math.max(0, (time - Tone.now()) * 1000);
        setTimeout(() => {
          for (const cb of this.beatCallbacks) {
            try { cb(beat, this.barCount); } catch (e) { console.warn('beat cb error', e); }
          }
        }, delay);
      }
  }

  onBeat(cb) { this.beatCallbacks.push(cb); }
  clearBeatCallbacks() { this.beatCallbacks.length = 0; }

  // ---------------- SFX ----------------
  // All SFX are wrapped so an audio glitch can never break the game loop.
  _safe(fn) {
    if (!this.ready) return;
    try { fn(Tone.now() + 0.05); } catch (e) { /* audio is non-critical */ }
  }

  sfxShoot() {
    this._safe((t) => {
      const scale = [69, 72, 74, 76, 79, 81, 84]; // A minor pentatonic-ish
      const n = scale[Math.floor(Math.random() * scale.length)];
      this.shootSynth.triggerAttackRelease(Tone.Frequency(n, 'midi'), 0.05, t + Math.random() * 0.008);
    });
  }

  sfxHit() {
    this._throttled('hit', 0.05, (t) => this.hat.triggerAttackRelease(0.02, t));
  }

  _throttled(key, gap, fn) {
    if (!this.ready) return;
    const now = performance.now() / 1000;
    if (now - (this._sfxLast?.[key] || 0) < gap) return;
    this._sfxLast = this._sfxLast || {};
    this._sfxLast[key] = now;
    this._safe(fn);
  }

  sfxKill(step = 0) {
    this._safe((t) => {
      const scale = [69, 71, 72, 74, 76, 77, 79, 81, 82, 84];
      const n = scale[step % scale.length];
      this.shootSynth.triggerAttackRelease(Tone.Frequency(n, 'midi'), 0.08, t);
    });
  }

  sfxPickup(comboStep = 0) {
    this._safe((t) => {
      const base = 81; // A5
      const n = base + Math.min(comboStep, 12);
      this.pickupSynth.triggerAttackRelease(Tone.Frequency(n, 'midi'), 0.07, t);
    });
  }

  sfxBassDrop() {
    this._safe((t) => this.bassHit.triggerAttackRelease(Tone.Frequency(31, 'midi'), 0.4, t)); // G1 sub
  }

  sfxPlayerHurt() {
    this._safe((t) => {
      this.bassHit.triggerAttackRelease(Tone.Frequency(36, 'midi'), 0.15, t);
      this.snare.triggerAttackRelease(0.2, t);
    });
  }

  sfxLevelUp() {
    this._safe((t) => {
      const fan = [69, 73, 76, 81]; // A C# E A -> triumph variant
      fan.forEach((m, i) => this.fanfareSynth.triggerAttackRelease(Tone.Frequency(m, 'midi'), 0.18, t + i * 0.09));
    });
  }

  sfxGameOver() {
    this._safe((t) => {
      const sad = [69, 67, 64, 57];
      sad.forEach((m, i) => this.fanfareSynth.triggerAttackRelease(Tone.Frequency(m, 'midi'), 0.3, t + i * 0.22));
    });
  }

  startMusic() { if (this.ready) Tone.Transport.start(); }
  stopMusic() { if (this.ready) { Tone.Transport.stop(); this.seq.stop(); this.seq.start(0); } }
  setMusicVolume(db) { if (this.ready) Tone.Destination.volume.value = db; }
}