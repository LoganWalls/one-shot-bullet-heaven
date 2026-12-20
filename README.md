# One-shot games

Several coding agents got the same single prompt to build a music-themed bullet heaven browser game.
This repo holds the site that shows the results: the task, each finished game, its gameplay video,
and the full agent trace that built it.

## Layout

- `games/<slug>/` – each agent's final source code (no `node_modules`). Beatfall's copy has the
  edits from its later video-recording session removed, so it matches the end of its build session.
- `traces/<slug>.jsonl` – the pi session file for each build run, copied from the
  `pibox-sessions-<hash>` Docker volume.
- `site/style.css` – the site's stylesheet.
- `build.py` – builds everything into `docs/`.
- `docs/` – the generated site that GitHub Pages serves.

## Building

```bash
uv run build.py
```

This builds each game inside the `pibox:latest` Docker image (with the network off), using the
`node_modules` from the original run folders in `~/Projects/pi-test-*`. It also copies each gameplay
video, makes a poster frame with ffmpeg, pulls the screenshots out of the traces and writes the pages.
To skip the game builds and only regenerate the pages:

```bash
uv run build.py --skip-games
```

Preview locally with `python3 -m http.server 8765 --directory docs`.

## Adding a run

1. Copy the run's source into `games/<slug>/` and its build session into `traces/<slug>.jsonl`.
2. Add a `Game(...)` entry to `GAMES` in `build.py`.
3. Run `uv run build.py`.

## Publishing

Push to GitHub, then in the repo's Settings → Pages, set the source to "Deploy from a branch",
branch `main`, folder `/docs`.
