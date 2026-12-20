# /// script
# requires-python = ">=3.12"
# dependencies = ["cyclopts>=3"]
# ///
"""Build the GitHub Pages site in docs/ from games/, traces/ and the original run folders.

    uv run build.py              # full build (games need Docker and the pibox image)
    uv run build.py --skip-games # only rebuild pages, media and traces
"""

from __future__ import annotations

import base64
import datetime as dt
import html
import json
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

import cyclopts

ROOT = Path(__file__).parent
DOCS = ROOT / "docs"
PROJECTS = ROOT.parent  # where the original pi-test-* run folders live

# Link to the repo on GitHub, used for "source code" links. Leave empty to hide them.
REPO_URL = ""

PROMPT = (
    "Please create a client-side browser game. It should be a music-themed bullet heaven game. "
    "`pnpm` is available, so feel free to install some packages to help. Make the art using SVGs "
    "and create audio using midi / some basic sound effects.  Use your browser skills and vision "
    "capabilities to test the game yourself and iterate until it is fun and everything works. "
    "Feel free to use subagents (or not) as you see fit."
)


@dataclass
class Game:
    slug: str
    title: str
    model: str  # short display name
    run_dir: str  # original folder in ~/Projects (node_modules and video come from here)
    video: str


GAMES = [
    Game("note-heaven", "Note Heaven", "Inkling 2 Mini", "pi-test-inkling", "inkling.mp4"),
    Game("tempo-storm", "Tempo Storm", "Qwen4 35B-A3B", "pi-test-qwen4", "qwen.mp4"),
    Game("beatfall", "Beatfall", "Muse Glimmer 1.5 30B", "pi-test-muse-glimmer", "beatfall-gameplay.mp4"),
    Game("offbeat", "OFFBEAT", "Mistral 5 Nano Preview", "pi-test-nemochonk-nano", "offbeat-gameplay.mp4"),
]

CODE_EXTS = {".ts", ".js", ".mjs", ".css", ".html"}

app = cyclopts.App()
esc = html.escape


# ---------------------------------------------------------------- games


def build_game(g: Game) -> None:
    """Build games/<slug> with relative asset paths, inside the same pibox image the agents used."""
    out = DOCS / "play" / g.slug
    (ROOT / ".build").mkdir(exist_ok=True)  # inside the repo so Docker Desktop can mount it
    with tempfile.TemporaryDirectory(dir=ROOT / ".build") as tmp:
        work = Path(tmp) / "w"
        shutil.copytree(ROOT / "games" / g.slug, work)
        subprocess.run(["cp", "-a", str(PROJECTS / g.run_dir / "node_modules"), str(work)], check=True)
        subprocess.run(
            ["docker", "run", "--rm", "--network", "none", "-v", f"{work}:/w", "-w", "/w",
             "--entrypoint", "sh", "pibox:latest", "-c",
             "node node_modules/vite/bin/vite.js build --base ./ --outDir dist --emptyOutDir"],
            check=True,
        )
        if out.exists():
            shutil.rmtree(out)
        shutil.copytree(work / "dist", out)
    # Some games load public files with root paths like "/art/x.svg" in code; make them relative.
    for js in (out / "assets").glob("*.js"):
        s = js.read_text()
        s2 = re.sub(r"""(["'`])/(art|audio)/""", r"\1./\2/", s)
        if s2 != s:
            js.write_text(s2)


def count_lines(g: Game) -> int:
    n = 0
    for p in (ROOT / "games" / g.slug).rglob("*"):
        if p.suffix in CODE_EXTS and p.is_file():
            n += sum(1 for line in p.read_text().splitlines() if line.strip())
    return n


def build_media(g: Game) -> None:
    media = DOCS / "media"
    media.mkdir(parents=True, exist_ok=True)
    src = PROJECTS / g.run_dir / g.video
    dst = media / f"{g.slug}.mp4"
    if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
        shutil.copy2(src, dst)
    poster = media / f"{g.slug}.jpg"
    if not poster.exists():
        dur = float(subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(src)],
            capture_output=True, text=True, check=True).stdout)
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{dur * 0.45:.2f}", "-i", str(src),
             "-frames:v", "1", "-vf", "scale=960:-2", "-q:v", "4", str(poster)],
            check=True,
        )


# ---------------------------------------------------------------- traces


def load_trace(path: Path) -> dict:
    entries = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    msgs = [e for e in entries if e.get("type") == "message"]
    asst = [e["message"] for e in msgs if e["message"]["role"] == "assistant"]
    calls = [c for m in asst for c in m["content"] if c.get("type") == "toolCall"]
    t0 = next(e for e in msgs if e["message"]["role"] == "user")["message"]["timestamp"]
    t1 = msgs[-1]["message"]["timestamp"]
    system = next(e["message"]["sections"] for e in msgs if e["message"]["role"] == "system")
    return {
        "entries": entries,
        "model_id": asst[0]["model"],
        "system": system,
        "start": t0,
        "seconds": (t1 - t0) / 1000,
        "turns": len(asst),
        "tool_calls": len(calls),
        "tokens_in": sum(m["usage"]["input"] + m["usage"]["cacheRead"] for m in asst),
        "tokens_out": sum(m["usage"]["output"] for m in asst),
    }


def fmt_tokens(n: int) -> str:
    if n >= 1_000_000:
        return f"{n / 1_000_000:.1f}M"
    if n >= 1000:
        return f"{n / 1000:.0f}k"
    return str(n)


def fmt_minutes(s: float) -> str:
    return f"{round(s / 60)} min"


def fmt_clock(s: float) -> str:
    s = int(s)
    return f"{s // 60}:{s % 60:02d}"


def clip(s: str, n: int) -> tuple[str, int]:
    return (s, 0) if len(s) <= n else (s[:n], len(s) - n)


def pre(s: str, limit: int = 12000, cls: str = "") -> str:
    body, more = clip(s, limit)
    note = f'<p class="faded small">{more:,} more characters in the raw trace.</p>' if more else ""
    return f'<pre class="{cls}">{esc(body)}</pre>{note}'


def inline_md(s: str) -> str:
    s = esc(s)
    s = re.sub(r"`([^`\n]+)`", r"<code>\1</code>", s)
    s = re.sub(r"\*\*([^*\n]+)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"^#{1,6} +(.+)$", r"<strong>\1</strong>", s, flags=re.M)
    return s


def md(s: str) -> str:
    """Just enough markdown for agent messages: code fences, inline code, bold, headings."""
    out = []
    for i, part in enumerate(re.split(r"```[^\n]*\n?", s.strip())):
        if i % 2:
            out.append(f"<pre>{esc(part.rstrip())}</pre>")
        elif part.strip():
            out.append(f'<div class="prose">{inline_md(part.strip())}</div>')
    return "".join(out)


def call_summary(c: dict) -> str:
    a = c.get("arguments") or {}
    name = c["name"]
    if name == "bash":
        s = a.get("command", "")
    elif name in ("read", "write"):
        s = a.get("path", "")
    elif name == "edit":
        n = len(a.get("edits", []))
        s = f"{a.get('path', '')}  ({n} change{'s' if n != 1 else ''})"
    elif name == "agent_browser":
        s = " ".join(map(str, a.get("args", [])))
        if a.get("stdin"):
            s += "  " + a["stdin"]
    elif name == "todo":
        s = " ".join(str(a[k]) for k in ("action", "id", "status") if k in a)
        if a.get("tasks"):
            s += f"  ({len(a['tasks'])} tasks)"
    else:
        s = json.dumps(a)
    s = " ".join(s.split())
    return s[:140] + ("…" if len(s) > 140 else "")


def call_body(c: dict) -> str:
    a = c.get("arguments") or {}
    name = c["name"]
    if name == "bash":
        return pre(a.get("command", ""), cls="cmd")
    if name == "write":
        return f'<p class="faded small">{esc(a.get("path", ""))}</p>' + pre(a.get("content", ""))
    if name == "edit":
        parts = [f'<p class="faded small">{esc(a.get("path", ""))}</p>']
        for ed in a.get("edits", []):
            old = "\n".join("- " + line for line in ed.get("oldText", "").splitlines())
            new = "\n".join("+ " + line for line in ed.get("newText", "").splitlines())
            parts.append(pre(old, 6000, "del") + pre(new, 6000, "add"))
        return "".join(parts)
    if name == "agent_browser" and a.get("stdin"):
        return pre(" ".join(map(str, a.get("args", []))), cls="cmd") + pre(a["stdin"])
    return pre(json.dumps(a, indent=2))


def render_trace(tr: dict, slug: str) -> str:
    shots = DOCS / "runs" / slug / "shots"
    if shots.exists():
        shutil.rmtree(shots)
    shots.mkdir(parents=True)
    n_shot = 0
    results = {}
    for e in tr["entries"]:
        m = e.get("message") or {}
        if m.get("role") == "toolResult":
            results[m["toolCallId"]] = m

    out = []
    t0 = tr["start"]
    for e in tr["entries"]:
        if e.get("type") == "compaction":
            out.append(
                '<div class="step compaction"><div class="time"></div><div class="body">'
                f'<details><summary>Context compacted at {fmt_tokens(e["tokensBefore"])} tokens. '
                '<span class="faded">Earlier messages were replaced by this summary.</span></summary>'
                f'{pre(e.get("summary", ""), 20000)}</details></div></div>'
            )
            continue
        m = e.get("message")
        if not m or m["role"] not in ("user", "assistant"):
            continue
        t = fmt_clock((m["timestamp"] - t0) / 1000)
        if m["role"] == "user":
            continue  # the prompt is shown above the trace
        blocks = []
        for c in m["content"]:
            if c["type"] == "thinking" and c.get("thinking", "").strip():
                preview = " ".join(c["thinking"].split())[:110]
                blocks.append(
                    f'<details class="thinking"><summary><span class="label">Thinking</span> '
                    f'<span class="peek">{esc(preview)}</span></summary>{pre(c["thinking"], 20000, "think")}</details>'
                )
            elif c["type"] == "text" and c.get("text", "").strip():
                blocks.append(f'<div class="say">{md(c["text"])}</div>')
            elif c["type"] == "toolCall":
                r = results.get(c["id"])
                err = bool(r and r.get("isError"))
                text = "\n".join(x.get("text", "") for x in (r or {}).get("content", []) if x["type"] == "text")
                imgs = []
                for x in (r or {}).get("content", []):
                    if x["type"] == "image":
                        n_shot += 1
                        ext = x.get("mimeType", "image/png").split("/")[-1]
                        f = shots / f"{n_shot:03d}.{ext}"
                        f.write_bytes(base64.b64decode(x["data"]))
                        rel = f"shots/{f.name}"
                        imgs.append(f'<a href="{rel}" target="_blank"><img src="{rel}" loading="lazy" alt="Screenshot the agent took"></a>')
                flag = '<span class="err">error</span> ' if err else ""
                result = pre(text, cls="out err-out" if err else "out") if text.strip() else '<p class="faded small">No text output.</p>'
                blocks.append(
                    f'<details class="tool"><summary>{flag}<span class="label">{esc(c["name"])}</span> '
                    f'<span class="peek mono">{esc(call_summary(c))}</span></summary>'
                    f'<div class="io"><div class="faded small">Input</div>{call_body(c)}'
                    f'<div class="faded small">Output</div>{result}</div></details>'
                    + (f'<div class="shots">{"".join(imgs)}</div>' if imgs else "")
                )
        if blocks:
            out.append(f'<div class="step"><div class="time mono">{t}</div><div class="body">{"".join(blocks)}</div></div>')
    return "\n".join(out)


# ---------------------------------------------------------------- pages


def page(title: str, body: str, depth: int) -> str:
    up = "../" * depth
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<link rel="stylesheet" href="{up}style.css">
</head>
<body>
{body}
</body>
</html>
"""


def stats_line(g: Game, tr: dict, loc: int) -> str:
    return (f"{fmt_minutes(tr['seconds'])} · {tr['turns']} turns · {tr['tool_calls']} tool calls · "
            f"{loc:,} lines of code")


def index_page(rows: list[tuple[Game, dict, int]]) -> str:
    system = rows[0][1]["system"]
    sys_text = "\n\n".join(str(v) for v in system.values())
    cards = []
    for g, tr, loc in rows:
        cards.append(f"""
<article class="card">
  <a href="runs/{g.slug}/" class="poster"><img src="media/{g.slug}.jpg" alt="Gameplay from {esc(g.title)}" loading="lazy"></a>
  <h3><a href="runs/{g.slug}/">{esc(g.title)}</a></h3>
  <p class="model">{esc(g.model)} <span class="faded mono small">{esc(tr['model_id'])}</span></p>
  <p class="faded small">{stats_line(g, tr, loc)}</p>
  <p class="actions"><a class="play" href="play/{g.slug}/">Play</a> <a href="runs/{g.slug}/">Video and trace</a></p>
</article>""")
    title = "One-shot bullet heaven games"
    body = f"""
<main class="wide">
<header class="narrow">
  <h1>{title}</h1>
  <p class="lede">I gave several coding agents the same prompt and let each one build a game in one shot,
  with no further input. Here is what each agent made, and the full trace of how it got there.</p>
</header>

<div class="intro">
<section>
  <h2>The prompt</h2>
  <blockquote class="prompt">{inline_md(PROMPT)}</blockquote>
</section>

<section class="setup">
  <h2>Setup</h2>
  <p>Each agent ran in <a href="https://pi.dev">pi</a> (version 1.8.0) inside an isolated Docker container.
  It started in an empty folder holding only a Nix flake that provides Node 22, pnpm, ripgrep, fd and git.
  The agent had pi's standard tools plus a browser tool for playing the game and taking screenshots.
  It received the prompt as its only message and worked until it decided it was done.
  All models were served from a single RTX 5090 using the Basalt inference engine.</p>
  <p>The games on this site are built from each agent's final source code. The only change is that asset paths
  are made relative, so the games load from a subfolder of this site.</p>
  <p>The gameplay videos come from a second session with the same model, which was asked:
  “Please make me a video of some gameplay (with sound).” Those sessions are not shown here.
  In Beatfall's case, that session also added an audio hook for recording; the build here leaves it out.</p>
  <details class="sysprompt">
    <summary>System prompt the agents saw <span class="faded">(identical for all runs)</span></summary>
    {pre(sys_text, 50000)}
  </details>
</section>
</div>

<section>
  <h2>The games</h2>
  <div class="grid">{"".join(cards)}</div>
</section>

</main>"""
    return page(title, body, 0)


def run_page(g: Game, tr: dict, loc: int) -> str:
    date = dt.datetime.fromtimestamp(tr["start"] / 1000, dt.UTC).strftime("%B %-d, %Y")
    src = f' · <a href="{REPO_URL}/tree/main/games/{g.slug}">Source code</a>' if REPO_URL else ""
    body = f"""
<main class="run">
<p class="back small"><a href="../../">← All games</a></p>
<header>
  <h1>{esc(g.title)}</h1>
  <p class="model">{esc(g.model)} <span class="faded mono small">{esc(tr['model_id'])}</span></p>
</header>
<dl class="stats">
  <div><dt>Time</dt><dd>{fmt_minutes(tr['seconds'])}</dd></div>
  <div><dt>Turns</dt><dd>{tr['turns']}</dd></div>
  <div><dt>Tool calls</dt><dd>{tr['tool_calls']}</dd></div>
  <div><dt title="Input includes cached context, summed over every turn">Tokens in / out</dt><dd>{fmt_tokens(tr['tokens_in'])} / {fmt_tokens(tr['tokens_out'])}</dd></div>
  <div><dt title="Non-blank lines of TypeScript, JavaScript, CSS and HTML">Lines of code</dt><dd>{loc:,}</dd></div>
  <div><dt>Date</dt><dd>{date}</dd></div>
</dl>
<video controls preload="metadata" poster="../../media/{g.slug}.jpg" src="../../media/{g.slug}.mp4"></video>
<p class="actions"><a class="play" href="../../play/{g.slug}/">Play {esc(g.title)}</a>
<span class="faded small"><a href="trace.jsonl">Raw trace (.jsonl)</a>{src}</span></p>

<section class="trace">
  <div class="trace-head">
    <h2>Trace</h2>
    <span class="small"><button type="button" data-open="1">Expand all</button> <button type="button" data-open="0">Collapse all</button></span>
  </div>
  <p class="faded small">Times are minutes:seconds since the prompt. Click a row to see the agent's thinking or a tool call's input and output.</p>
  <div class="step"><div class="time mono">0:00</div><div class="body"><div class="label">Prompt</div><div class="prose">{inline_md(PROMPT)}</div></div></div>
  {render_trace(tr, g.slug)}
</section>
</main>
<script>
document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => {{
  const open = b.dataset.open === '1';
  document.querySelectorAll('.trace details').forEach(d => d.open = open);
}}));
</script>"""
    return page(f"{g.title}, by {g.model}", body, 2)


@app.default
def main(skip_games: bool = False) -> None:
    DOCS.mkdir(exist_ok=True)
    (DOCS / ".nojekyll").touch()
    shutil.copy2(ROOT / "site" / "style.css", DOCS / "style.css")
    rows = []
    for g in GAMES:
        print(f"• {g.slug}")
        if not skip_games:
            build_game(g)
        build_media(g)
        tr = load_trace(ROOT / "traces" / f"{g.slug}.jsonl")
        loc = count_lines(g)
        run_dir = DOCS / "runs" / g.slug
        run_dir.mkdir(parents=True, exist_ok=True)
        (run_dir / "index.html").write_text(run_page(g, tr, loc))
        shutil.copy2(ROOT / "traces" / f"{g.slug}.jsonl", run_dir / "trace.jsonl")
        rows.append((g, tr, loc))
    (DOCS / "index.html").write_text(index_page(rows))
    print("done →", DOCS)


if __name__ == "__main__":
    app()
