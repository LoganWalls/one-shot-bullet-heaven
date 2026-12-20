# 🎼 Tempo Storm

A music-themed **bullet heaven** (reverse-Vampire-Survivors) browser game. The Noise is
invading the orchestra — you are the last Maestro. Move, auto-attack, level up, survive.

## Run it

```sh
pnpm install
pnpm dev        # dev server with HMR → http://localhost:5173
pnpm build      # production bundle in dist/
pnpm preview    # serve the production build
```

## How to play

- **WASD / Arrow keys** to move — your music attacks automatically
- **Esc / P** to pause (auto-pauses when the tab is hidden)
- Collect dropped ♪ notes to level up and pick 1 of 3 upgrades
- Elites appear on a timer; a **boss** arrives every 4 minutes
- Audio starts after you click ▶ CONDUCT (browser autoplay rule)

## Weapons & passives

| Weapon | Effect |
|---|---|
| 🎵 Arpeggio | auto-targeting note shots at the nearest enemy |
| 🔊 Bass Drop | periodic sub-bass shockwave with heavy knockback |
| 🌀 Tremolo | damaging rotating aura around you |
| ⚡ Staccato | rapid volley in your facing direction |

Passives: Tempo (attack speed), Crescendo (damage), Footwork (move speed),
Magnetism (pickup radius), Fortissimo (max HP), Reverb (pierce).

## Tech

- **Rendering**: 100% SVG (no canvas), entity pooling, spatial-hash grid for
  collision, camera transform on a root `<g>`.
- **Audio**: [Tone.js](https://tonejs.github.io) — a procedural 126 BPM soundtrack
  (kick/snare/hats, sawtooth bassline, triangle arpeggio, sine pad over an
  Am–F–C–G progression) plus note-driven SFX. Enemy spawns and the HUD beat-dot
  are synced to the music's beat clock. All SFX are wrapped so an audio glitch
  can never break the game loop.
- **Enemies** scale HP/damage with time; bosses/elites are knockback-resistant
  (mass-based) and get targeting priority.

## Files

```
index.html      UI shell, HUD, overlays, styles
src/main.js     bootstrap, HUD wiring, level-up flow, game loop
src/game.js     entities, weapons, enemies, XP/upgrades, spawning
src/audio.js    Tone.js music sequencer + SFX synthesis
src/sprites.js  SVG art generators (player, enemies, bullets, pickups, floor)
```