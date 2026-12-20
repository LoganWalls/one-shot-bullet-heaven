# OFFBEAT

A client-side, music-themed bullet-heaven game built with TypeScript, Canvas, SVG, and the Web Audio API.

## Run

```sh
pnpm install
pnpm dev
```

Open the local URL Vite prints. No backend or API keys are required.

## Controls

- **WASD / arrow keys:** move
- **Mouse / touch drag:** move
- **Auto:** sound waves target the nearest enemy
- **1 / 2 / 3 or click:** choose level-up upgrades
- **P / Escape:** pause or resume
- **M:** toggle audio

Survive four minutes and defeat the Feedback King. Chain quick kills to increase your score multiplier.

## Audio and art

All character and item artwork is original SVG in `public/art/`. The 112 BPM soundtrack is synthesized in the browser with MIDI note numbers, oscillators, and noise-based percussion. A downloadable original MIDI file is available from the title screen. Regenerate it with `pnpm midi`.

## Verify

```sh
pnpm build
```
