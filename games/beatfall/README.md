# Beatfall — Music Bullet Heaven 🎵

A client-side, Vampire-Survivors-style bullet heaven where you play a conductor
fighting off a swarm of rogue musical notes.

## Play

```sh
pnpm install
pnpm dev        # http://localhost:5173
pnpm build      # production build in dist/
pnpm preview    # serve the production build
```

- **Move:** WASD / Arrow keys (touch joystick on mobile)
- **Weapons fire automatically** — survive, grab note gems, level up.
- **Level up:** pick 1 of 3 cards — 6 weapons (Note Blaster, Bass Wave,
  Beat Pulse, Vinyl Orbit, Echo Shot, Synth Zap) and 6 passives.
- **Bosses** (The Drop God) arrive every 2 minutes and drop a shower of gems.
- **P** pause · **M** mute · **Enter** start/restart

## Tech

- Vanilla TypeScript + Vite, Canvas 2D renderer.
- **All art is hand-written SVG** (`src/sprites.ts`), rasterised once to
  offscreen canvases for fast blitting. Background is an SVG staff-line tile.
- **Audio is a live WebAudio MIDI sequencer** (`src/audio.ts`, `src/midi.ts`):
  one shared song definition (Am–F–C–G, 128 BPM, kick/snare/hats, saw bass,
  pentatonic lead with delay, pads) drives both playback — which intensifies
  with enemy density — and the downloadable Standard MIDI File
  (`Download theme (.mid)` button, `encodeMidiFile()`). Plus synthesized SFX:
  shots, chain lightning, beat pulses, and a gem-pickup arpeggio whose pitch
  climbs with your combo streak.

## Structure

| File | Contents |
|---|---|
| `src/main.ts` | Game loop, entities, weapons, spawning, HUD, screens |
| `src/sprites.ts` | SVG sprite definitions & rasterisation |
| `src/audio.ts` | WebAudio sequencer + sound effects |
| `src/midi.ts` | Song data, SMF encoder |
| `src/upgrades.ts` | Weapon/passive definitions |
| `src/style.css` | HUD & overlay styling |

A `window.BEATFALL` debug hook is exposed in the console
(`getState()`, `spawn()`, `boss()`, `hurt()`, `encodeMidi()`).
