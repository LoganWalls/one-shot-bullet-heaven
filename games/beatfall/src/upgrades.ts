export type WeaponId = 'noteBlaster' | 'bassWave' | 'beatPulse' | 'vinylOrbit' | 'echoShot' | 'synthZap';
export type PassiveId = 'tempo' | 'might' | 'swift' | 'magnet' | 'vitality' | 'greed';
export type UpgradeId = WeaponId | PassiveId;

export interface UpgradeDef {
  id: UpgradeId;
  kind: 'weapon' | 'passive';
  name: string;
  icon: string; // emoji used in cards / HUD (SVG sprites used in-world)
  desc: (level: number) => string; // level = level being gained (1-based)
  max: number;
}

export const WEAPONS: Record<WeaponId, UpgradeDef> = {
  noteBlaster: { id: 'noteBlaster', kind: 'weapon', name: 'Note Blaster', icon: '♪', max: 5,
    desc: (l) => l === 1 ? 'Fires musical notes at the nearest enemy.' : `+1 note, +dmg, faster (${l} notes)`.replace('faster', 'faster') },
  bassWave: { id: 'bassWave', kind: 'weapon', name: 'Bass Wave', icon: '≈', max: 5,
    desc: (l) => l === 1 ? 'A shockwave ring that damages & knocks back all nearby enemies.' : `Bigger, stronger wave (lv ${l}).` },
  beatPulse: { id: 'beatPulse', kind: 'weapon', name: 'Beat Pulse', icon: '♡', max: 5,
    desc: (l) => l === 1 ? 'Pulses on the beat, damaging & slowing enemies around you.' : `Larger pulse, more damage (lv ${l}).` },
  vinylOrbit: { id: 'vinylOrbit', kind: 'weapon', name: 'Vinyl Orbit', icon: '◎', max: 5,
    desc: (l) => l === 1 ? 'A spinning vinyl record orbits you, shredding contacts.' : `+1 vinyl, wider orbit (lv ${l}).` },
  echoShot: { id: 'echoShot', kind: 'weapon', name: 'Echo Shot', icon: '♬', max: 5,
    desc: (l) => l === 1 ? 'Homing echoes seek out distant enemies.' : `+1 homing echo, +dmg (lv ${l}).` },
  synthZap: { id: 'synthZap', kind: 'weapon', name: 'Synth Zap', icon: '↯', max: 5,
    desc: (l) => l === 1 ? 'Chain lightning jumps between enemies.' : `More chains, +dmg (lv ${l}).` },
};

export const PASSIVES: Record<PassiveId, UpgradeDef> = {
  tempo: { id: 'tempo', kind: 'passive', name: 'Tempo Boost', icon: '»', max: 5,
    desc: (l) => `+12% attack speed (stacks ${l}x).` },
  might: { id: 'might', kind: 'passive', name: 'Might Amplifier', icon: '★', max: 5,
    desc: (l) => `+15% all damage (stacks ${l}x).` },
  swift: { id: 'swift', kind: 'passive', name: 'Swift Footwork', icon: '≫', max: 5,
    desc: (l) => `+10% move speed (stacks ${l}x).` },
  magnet: { id: 'magnet', kind: 'passive', name: 'Pickup Magnet', icon: '⊙', max: 5,
    desc: (l) => `+40% gem pickup radius (stacks ${l}x).` },
  vitality: { id: 'vitality', kind: 'passive', name: 'Heart Strings', icon: '♥', max: 5,
    desc: () => '+20 max HP and heal 20 now.' },
  greed: { id: 'greed', kind: 'passive', name: 'Gold Rush', icon: '$', max: 5,
    desc: (l) => `+20% XP gained (stacks ${l}x).` },
};

export const ALL_UPGRADES: UpgradeDef[] = [...Object.values(WEAPONS), ...Object.values(PASSIVES)];
