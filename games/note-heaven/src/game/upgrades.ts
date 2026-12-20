// Upgrade definitions. Each upgrade is a small object with a stable id,
// a display name/description, an SVG icon name, and a pure stat modifier.

export interface Stats {
  damage: number;
  fireRate: number; // shots per second
  projectiles: number;
  spread: number; // radians between projectiles
  moveSpeed: number; // px/s
  maxHp: number;
  magnet: number; // pickup pickup radius px
  pierce: number; // extra enemies a bullet can pass through
  critChance: number; // 0..1
  critMult: number;
  hpRegen: number; // hp per second
  bulletSize: number; // px
  bulletSpeed: number; // px/s
  xpMult: number;
  heartHeal: number; // hp restored per heart pickup
}

export function baseStats(): Stats {
  return {
    damage: 12,
    fireRate: 2.4,
    projectiles: 1,
    spread: 0.17,
    moveSpeed: 240,
    maxHp: 100,
    magnet: 140,
    pierce: 0,
    critChance: 0.05,
    critMult: 2.1,
    hpRegen: 0,
    bulletSize: 15,
    bulletSpeed: 520,
    xpMult: 1,
    heartHeal: 30
  };
}

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  icon: string; // SVG sprite name (file in public/art)
  apply(s: Stats): void;
  // optional: only show when condition holds / capped
  canShow?: (s: Stats) => boolean;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: "damage",
    name: "Note Power",
    desc: "+35% bullet damage",
    icon: "bullet",
    apply: (s) => { s.damage *= 1.35; }
  },
  {
    id: "fireRate",
    name: "Tempo",
    desc: "+30% fire rate",
    icon: "bullet",
    apply: (s) => { s.fireRate *= 1.3; }
  },
  {
    id: "projectiles",
    name: "Choir",
    desc: "+1 projectile per shot",
    icon: "boss",
    apply: (s) => { s.projectiles += 1; },
    canShow: (s) => s.projectiles < 9
  },
  {
    id: "spread",
    name: "Fanfare",
    desc: "Bullets spread wider",
    icon: "enemy-sharp",
    apply: (s) => { s.spread = Math.min(0.62, s.spread + 0.12); }
  },
  {
    id: "moveSpeed",
    name: "Allegro",
    desc: "+14% movement speed",
    icon: "player",
    apply: (s) => { s.moveSpeed *= 1.14; }
  },
  {
    id: "maxHp",
    name: "Heart Chord",
    desc: "+25 max HP and heal 25",
    icon: "pickup-heart",
    apply: (s) => { s.maxHp += 25; }
  },
  {
    id: "magnet",
    name: "Resonance",
    desc: "+70% pickup magnet radius",
    icon: "pickup-xp",
    apply: (s) => { s.magnet *= 1.7; }
  },
  {
    id: "pierce",
    name: "Echo",
    desc: "Bullets pierce +1 enemy",
    icon: "enemy-bass",
    apply: (s) => { s.pierce += 1; },
    canShow: (s) => s.pierce < 6
  },
  {
    id: "crit",
    name: "Crescendo",
    desc: "+15% critical chance",
    icon: "enemy-spiky",
    apply: (s) => { s.critChance = Math.min(0.75, s.critChance + 0.15); }
  },
  {
    id: "bulletSpeed",
    name: "Speed Notes",
    desc: "+22% bullet speed",
    icon: "bullet",
    apply: (s) => { s.bulletSpeed *= 1.22; }
  },
  {
    id: "regen",
    name: "Vitality",
    desc: "Regenerate +0.6 HP per second",
    icon: "pickup-heart",
    apply: (s) => { s.hpRegen += 0.6; }
  },
  {
    id: "xp",
    name: "Encore",
    desc: "+35% XP from kills",
    icon: "pickup-xp",
    apply: (s) => { s.xpMult *= 1.35; }
  },
  {
    id: "heartHeal",
    name: "Comfort Chord",
    desc: "+12 HP restored per heart",
    icon: "pickup-heart",
    apply: (s) => { s.heartHeal += 12; }
  },
  {
    id: "bulletSize",
    name: "Big Notes",
    desc: "+18% bullet size & damage",
    icon: "bullet",
    apply: (s) => { s.bulletSize *= 1.18; s.damage *= 1.12; }
  }
];

/** Pick 3 distinct upgrades to show for level up. */
export function pickLevelUpOptions(stats: Stats, rng: () => number = Math.random): UpgradeDef[] {
  const pool = UPGRADES.filter((u) => !u.canShow || u.canShow(stats));
  const chosen: UpgradeDef[] = [];
  const used = new Set<string>();
  let guard = 0;
  while (chosen.length < 3 && guard++ < 60) {
    const i = Math.floor(rng() * pool.length);
    const u = pool[i];
    if (used.has(u.id)) continue;
    // avoid two cards that are identical in effect
    if (chosen.some((c) => Math.abs(effectKey(c) - effectKey(u)) < 1e-9)) continue;
    used.add(u.id);
    chosen.push(u);
  }
  return chosen;
}

function effectKey(u: UpgradeDef): number {
  // heuristic: ids of mutually exclusive-ish upgrades share keys
  switch (u.id) {
    case "damage": case "bulletSize": return 1; // both damage-heavy
    case "fireRate": case "bulletSpeed": return 2;
    case "xp": case "magnet": return 3;
    case "maxHp": case "regen": case "heartHeal": return 4;
    default: return 100 + u.id.charCodeAt(0);
  }
}
