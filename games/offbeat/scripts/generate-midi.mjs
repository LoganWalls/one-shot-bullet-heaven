import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const output = resolve(here, '../public/audio/offbeat-theme.mid');
mkdirSync(dirname(output), { recursive: true });

const division = 480;
const bpm = 112;
const ticksPerBeat = division;
const ticksPerBar = ticksPerBeat * 4;
const tempo = Math.round(60_000_000 / bpm);
const events = [];

function vlq(value) {
  const bytes = [value & 0x7f];
  value >>= 7;
  while (value > 0) {
    bytes.unshift((value & 0x7f) | 0x80);
    value >>= 7;
  }
  return bytes;
}

function textMeta(type, text) {
  const data = [...Buffer.from(text)];
  return [0xff, type, data.length, ...data];
}

function addNote(note, start, duration, channel = 0, velocity = 90) {
  events.push({ tick: start, order: 1, bytes: [0x90 | channel, note, velocity] });
  events.push({ tick: start + duration, order: 0, bytes: [0x80 | channel, note, 0] });
}

const roots = [45, 41, 48, 43]; // Am – F – C – G
const melodies = [
  [12, 15, 19, 15, 17, 19, 22, 19],
  [12, 16, 19, 16, 17, 19, 21, 19],
  [12, 16, 19, 16, 14, 17, 19, 22],
  [14, 17, 19, 17, 14, 17, 22, 19],
];

for (let bar = 0; bar < 8; bar++) {
  const barStart = bar * ticksPerBar;
  const root = roots[bar % 4];
  const melody = melodies[bar % 4];
  for (let beat = 0; beat < 4; beat++) {
    addNote(36, barStart + beat * ticksPerBeat, 100, 9, 112);
    if (beat === 1 || beat === 3) addNote(38, barStart + beat * ticksPerBeat, 90, 9, 85);
    for (let sub = 0; sub < 2; sub++) {
      addNote(42 + (sub ? 2 : 0), barStart + beat * ticksPerBeat + sub * ticksPerBeat / 2, 35, 9, 45);
    }
    addNote(root - 12, barStart + beat * ticksPerBeat, ticksPerBeat * 0.8, 0, 82);
    addNote(root + melody[(beat * 2) % 8], barStart + beat * ticksPerBeat, ticksPerBeat * 0.42, 1, 76);
    addNote(root + melody[(beat * 2 + 1) % 8], barStart + beat * ticksPerBeat + ticksPerBeat / 2, ticksPerBeat * 0.35, 1, 68);
  }
  // A little syncopated bass answer keeps the loop moving.
  addNote(root - 12 + 7, barStart + ticksPerBeat * 3.5, ticksPerBeat * 0.4, 0, 75);
}

events.sort((a, b) => a.tick - b.tick || a.order - b.order);
const track = [...textMeta(0x03, 'OFFBEAT — Neon Groove')];
let previousTick = 0;
for (const event of events) {
  track.push(...vlq(event.tick - previousTick), ...event.bytes);
  previousTick = event.tick;
}
track.push(0, 0xff, 0x2f, 0);

const header = Buffer.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, (division >> 8) & 0xff, division & 0xff]);
const tempoEvent = [0, 0xff, 0x51, 0x03, (tempo >> 16) & 0xff, (tempo >> 8) & 0xff, tempo & 0xff];
const trackWithTempo = [...tempoEvent, ...track];
const trackChunk = Buffer.from([0x4d, 0x54, 0x72, 0x6b, (trackWithTempo.length >> 24) & 0xff, (trackWithTempo.length >> 16) & 0xff, (trackWithTempo.length >> 8) & 0xff, trackWithTempo.length & 0xff, ...trackWithTempo]);
writeFileSync(output, Buffer.concat([header, trackChunk]));
console.log(`Created ${output} (${events.length / 2} notes, ${bpm} BPM)`);
