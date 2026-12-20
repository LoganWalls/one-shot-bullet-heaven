// Shared song data: one source of truth used both for live WebAudio
// playback (audio.ts) and for exporting a real Standard MIDI File.

export const BPM = 128;
export const PPQ = 480; // ticks per quarter note

// Chord progression (i – VI – III – VII in A minor), one chord per bar.
// root = MIDI note of chord root in octave 2, tones = chord tones (semitone offsets)
export interface Chord { name: string; root: number; tones: number[] }
export const CHORDS: Chord[] = [
  { name: 'Am', root: 45, tones: [0, 3, 7] },   // A C E
  { name: 'F',  root: 41, tones: [0, 4, 7] },   // F A C
  { name: 'C',  root: 48, tones: [0, 4, 7] },   // C E G
  { name: 'G',  root: 43, tones: [0, 4, 7] },   // G B D
];

// A-minor pentatonic lead pool (offsets from chord root, 2 octaves up)
export const PENTA = [12, 15, 17, 19, 22, 24, 27, 29];

export interface NoteEvent {
  tick: number; channel: number; note: number; velocity: number; duration: number;
}

// Deterministic pseudo-random from a seed so live playback & the .mid match.
export function seededRand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Build every note event for `bars` bars (4/4, 16th-note grid). */
export function buildSongEvents(bars = 16): NoteEvent[] {
  const events: NoteEvent[] = [];
  const sixteenth = PPQ / 4;
  for (let bar = 0; bar < bars; bar++) {
    const chord = CHORDS[bar % CHORDS.length];
    const baseTick = bar * PPQ * 4;
    const rand = seededRand(1234 + bar * 77);

    // Drums — channel 9 (10th in MIDI, drum kit)
    for (let step = 0; step < 16; step++) {
      const t = baseTick + step * sixteenth;
      if (step % 4 === 0) events.push({ tick: t, channel: 9, note: 36, velocity: 110, duration: sixteenth }); // kick
      if (step === 4 || step === 12) events.push({ tick: t, channel: 9, note: 38, velocity: 100, duration: sixteenth }); // snare
      if (step % 2 === 1) events.push({ tick: t, channel: 9, note: 42, velocity: 70, duration: sixteenth / 2 }); // closed hat
      if (bar >= 8 && step % 2 === 0) events.push({ tick: t, channel: 9, note: 46, velocity: 55, duration: sixteenth / 2 }); // open hat
    }
    // Bass — 8ths, root with occasional fifth
    for (let step = 0; step < 16; step += 2) {
      const note = chord.root + (step === 6 || step === 14 ? 7 : 0);
      events.push({ tick: baseTick + step * sixteenth, channel: 0, note, velocity: 105, duration: sixteenth * 1.8 });
    }
    // Lead arpeggio — 16ths from the pentatonic pool, gated so it breathes
    for (let step = 0; step < 16; step++) {
      if (step % 4 === 3 && rand() < 0.5) continue;
      const idx = (step + (bar % 4) * 2) % PENTA.length;
      const note = chord.root + PENTA[idx] + (step >= 12 ? 0 : 0);
      events.push({ tick: baseTick + step * sixteenth, channel: 1, note, velocity: 85, duration: sixteenth * 0.9 });
    }
    // Pad — whole-note chord tones
    for (const tone of chord.tones) {
      events.push({ tick: baseTick, channel: 2, note: chord.root + 12 + tone, velocity: 55, duration: PPQ * 4 });
    }
  }
  return events.sort((a, b) => a.tick - b.tick);
}

export function varLen(n: number): number[] {
  const bytes: number[] = [];
  let v = n;
  bytes.unshift(v & 0x7f);
  v >>= 7;
  while (v > 0) { bytes.unshift((v & 0x7f) | 0x80); v >>= 7; }
  return bytes;
}

function trackChunk(events: NoteEvent[], program: number | null, name: string): Uint8Array {
  const body: number[] = [];
  // track name
  const nameBytes = Array.from(name, (c) => c.charCodeAt(0));
  body.push(0xff, 0x03, ...varLen(nameBytes.length), ...nameBytes);
  if (program !== null) body.push(0xc0, program); // program change (channel 0 in status byte)
  let lastTick = 0;
  const sorted = [...events].sort((a, b) => a.tick - b.tick);
  // Emit note-offs before note-ons at the same tick
  const seq: Array<{ tick: number; type: 'off' | 'on'; e: NoteEvent }> = [];
  for (const e of sorted) {
    seq.push({ tick: e.tick + e.duration, type: 'off', e });
    seq.push({ tick: e.tick, type: 'on', e });
  }
  seq.sort((a, b) => a.tick - b.tick || (a.type === b.type ? 0 : a.type === 'off' ? -1 : 1));
  for (const { tick, type, e } of seq) {
    body.push(...varLen(tick - lastTick)); lastTick = tick;
    if (type === 'on') body.push(0x90 | e.channel, e.note, e.velocity);
    else body.push(0x80 | e.channel, e.note, 0);
  }
  body.push(0x00, 0xff, 0x2f, 0x00); // end of track
  const len = body.length;
  const out = new Uint8Array(8 + len);
  out.set([0x4d, 0x54, 0x72, 0x6b], 0);
  out[4] = (len >>> 24) & 255; out[5] = (len >>> 16) & 255; out[6] = (len >>> 8) & 255; out[7] = len & 255;
  out.set(body, 8);
  return out;
}

/** Encode the full song as a downloadable Standard MIDI File (format 1). */
export function encodeMidiFile(bars = 16): Blob {
  const headerLen = 6;
  const header = new Uint8Array(14);
  header.set([0x4d, 0x54, 0x68, 0x64], 0);
  header.set([0, 0, 0, headerLen], 4);
  const nTracks = 5; // meta + drums + bass + lead + pad
  header[8] = 0; header[9] = 1; // format 1
  header[10] = 0; header[11] = nTracks;
  header[12] = (PPQ >>> 8) & 255; header[13] = PPQ & 255;

  const events = buildSongEvents(bars);
  const tracks: Uint8Array[] = [];
  // Meta track: tempo + time signature
  const metaBody: number[] = [];
  const mpq = Math.round(60_000_000 / BPM);
  metaBody.push(0x00, 0xff, 0x51, 0x03, (mpq >>> 16) & 255, (mpq >>> 8) & 255, mpq & 255);
  metaBody.push(0x00, 0xff, 0x58, 0x04, 4, 2, 24, 8);
  metaBody.push(0x00, 0xff, 0x2f, 0x00);
  const meta = new Uint8Array(8 + metaBody.length);
  meta.set([0x4d, 0x54, 0x72, 0x6b], 0);
  meta[7] = metaBody.length;
  meta.set(metaBody, 8);
  tracks.push(meta);

  tracks.push(trackChunk(events.filter((e) => e.channel === 9), null, 'Drums'));
  tracks.push(trackChunk(events.filter((e) => e.channel === 0), 38, 'Bass'));   // synth bass
  tracks.push(trackChunk(events.filter((e) => e.channel === 1), 80, 'Lead'));   // lead synth
  tracks.push(trackChunk(events.filter((e) => e.channel === 2), 48, 'Pad'));    // string ensemble

  const total = header.length + tracks.reduce((s, t) => s + t.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  out.set(header, off); off += header.length;
  for (const t of tracks) { out.set(t, off); off += t.length; }
  return new Blob([out], { type: 'audio/midi' });
}
