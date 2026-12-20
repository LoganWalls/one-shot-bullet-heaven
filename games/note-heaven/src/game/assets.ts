// Loads SVG art assets from /public/art and exposes them as Path2D sprites.
// Art is authored as real SVG files; the <path> data is parsed at runtime and
// drawn on the canvas with Path2D, so the in-game art and the standalone SVG
// files stay in sync (same source of truth).

export type SpriteDef = {
  paths: Path2D[];
};

const cache = new Map<string, SpriteDef>();

async function loadSvg(name: string): Promise<SpriteDef> {
  const url = `art/${name}.svg`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load sprite "${name}" (${res.status})`);
  const text = await res.text();
  const ds: string[] = [];
  const re = /<path[^>]*\sd="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) ds.push(m[1]);
  if (!ds.length) throw new Error(`No <path> found in "${name}.svg"`);
  const paths = ds.map((d) => new Path2D(d));
  const def: SpriteDef = { paths };
  cache.set(name, def);
  return def;
}

export async function loadSprites(names: string[]): Promise<void> {
  await Promise.all(names.map((n) => loadSvg(n)));
}

export function sprite(name: string): SpriteDef {
  const def = cache.get(name);
  if (!def) throw new Error(`Sprite "${name}" not loaded`);
  return def;
}

/** Draw a sprite centered at (x,y) with a size (px, square) and rotation. */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  size: number,
  color: string,
  rot = 0,
  alpha = 1,
  glow = 0
) {
  const def = sprite(name);
  ctx.save();
  ctx.translate(x, y);
  if (rot !== 0) ctx.rotate(rot);
  const s = size / 24;
  ctx.scale(s, s);
  ctx.translate(-12, -12);
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  if (glow > 0) {
    ctx.shadowColor = color;
    ctx.shadowBlur = glow;
  }
  for (const p of def.paths) ctx.fill(p);
  ctx.restore();
}
