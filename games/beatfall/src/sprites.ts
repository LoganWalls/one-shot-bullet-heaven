// All game art is hand-written SVG, rasterised once to offscreen canvases
// for fast blitting during gameplay.

export type SpriteName =
  | 'player' | 'flat' | 'sharp' | 'offbeat' | 'drone' | 'chorus' | 'boss'
  | 'gem' | 'gemBig' | 'gemGold' | 'noteShot' | 'vinyl' | 'heart' | 'bg';

function defs(id: string, stops: Array<[string, string]>, extra = '') {
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>${extra}</defs>`;
}

const SVGS: Record<SpriteName, string> = {
  player: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">
    ${defs('p', [['0%', '#ffd166'], ['100%', '#f4a261']])}
    <circle cx="0" cy="-2" r="30" fill="url(#p)" stroke="#231942" stroke-width="4"/>
    <circle cx="-10" cy="-8" r="4" fill="#231942"/><circle cx="10" cy="-8" r="4" fill="#231942"/>
    <path d="M -12 6 Q 0 15 12 6" stroke="#231942" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M -30 -6 a30 30 0 0 1 60 0" stroke="#2ec4b6" stroke-width="9" fill="none"/>
    <rect x="-38" y="-12" width="12" height="20" rx="6" fill="#2ec4b6" stroke="#231942" stroke-width="3"/>
    <rect x="26" y="-12" width="12" height="20" rx="6" fill="#2ec4b6" stroke="#231942" stroke-width="3"/>
    <path d="M -16 34 L 0 18 L 16 34 L 10 46 L -10 46 Z" fill="#6c3fa0" stroke="#231942" stroke-width="4" stroke-linejoin="round"/>
    <g transform="rotate(35 18 -20)"><rect x="14" y="-46" width="6" height="34" rx="3" fill="#ffd166" stroke="#231942" stroke-width="2"/><circle cx="17" cy="-48" r="7" fill="#ff006e" stroke="#231942" stroke-width="3"/></g>
  </svg>`,
  flat: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">
    ${defs('f', [['0%', '#c77dff'], ['100%', '#7b2cbf']])}
    <ellipse cx="-8" cy="22" rx="14" ry="10" fill="url(#f)" stroke="#231942" stroke-width="4" transform="rotate(-20 -8 22)"/>
    <rect x="4" y="-34" width="6" height="56" fill="url(#f)" stroke="#231942" stroke-width="3"/>
    <path d="M 10 -34 Q 32 -28 30 -6 Q 24 -20 10 -18" fill="url(#f)" stroke="#231942" stroke-width="3"/>
    <circle cx="-11" cy="19" r="3" fill="#fff"/><circle cx="0" cy="19" r="3" fill="#fff"/>
    <circle cx="-11" cy="19" r="1.5" fill="#231942"/><circle cx="0" cy="19" r="1.5" fill="#231942"/>
    <path d="M -14 28 Q -5 23 4 28" stroke="#231942" stroke-width="3" fill="none" stroke-linecap="round"/>
  </svg>`,
  sharp: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">
    ${defs('s', [['0%', '#ff8fa3'], ['100%', '#e63946']])}
    <rect x="-17" y="-38" width="11" height="76" rx="5" fill="url(#s)" stroke="#231942" stroke-width="3"/>
    <rect x="6" y="-38" width="11" height="76" rx="5" fill="url(#s)" stroke="#231942" stroke-width="3"/>
    <g transform="rotate(-10)"><rect x="-30" y="-17" width="60" height="10" rx="5" fill="url(#s)" stroke="#231942" stroke-width="3"/></g>
    <g transform="rotate(-10)"><rect x="-30" y="8" width="60" height="10" rx="5" fill="url(#s)" stroke="#231942" stroke-width="3"/></g>
    <circle cx="-4" cy="-2" r="5" fill="#fff" stroke="#231942" stroke-width="2"/>
    <circle cx="10" cy="-4" r="5" fill="#fff" stroke="#231942" stroke-width="2"/>
  </svg>`,
  offbeat: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">
    ${defs('o', [['0%', '#90e0ef'], ['100%', '#0096c7']])}
    <g transform="rotate(-28)">
      <ellipse cx="-6" cy="24" rx="13" ry="9" fill="url(#o)" stroke="#231942" stroke-width="4" transform="rotate(-20 -6 24)"/>
      <rect x="5" y="-34" width="6" height="58" fill="url(#o)" stroke="#231942" stroke-width="3"/>
      <path d="M 11 -34 Q 34 -30 32 -8 Q 26 -20 11 -18" fill="url(#o)" stroke="#231942" stroke-width="3"/>
      <circle cx="-9" cy="22" r="2.5" fill="#fff"/><circle cx="1" cy="22" r="2.5" fill="#fff"/>
      <path d="M -12 30 Q -4 25 4 30" stroke="#231942" stroke-width="3" fill="none" stroke-linecap="round"/>
    </g>
  </svg>`,
  drone: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">
    ${defs('d', [['0%', '#ffb703'], ['100%', '#fb8500']])}
    <ellipse cx="0" cy="0" rx="34" ry="26" fill="url(#d)" stroke="#231942" stroke-width="5"/>
    <ellipse cx="0" cy="0" rx="24" ry="17" fill="#ffe8a3" stroke="#231942" stroke-width="3"/>
    <circle cx="-9" cy="-3" r="4" fill="#231942"/><circle cx="9" cy="-3" r="4" fill="#231942"/>
    <path d="M -10 10 Q 0 16 10 10" stroke="#231942" stroke-width="4" fill="none" stroke-linecap="round"/>
    <circle cx="-34" cy="-30" r="5" fill="#ff006e" stroke="#231942" stroke-width="2"/><circle cx="34" cy="-30" r="5" fill="#ff006e" stroke="#231942" stroke-width="2"/>
  </svg>`,
  chorus: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">
    ${defs('c', [['0%', '#ff70a6'], ['100%', '#c9184a']])}
    <path d="M 6 -30 C -28 -28 -30 8 -6 12 C 14 15 20 4 10 -2 C 2 -7 -8 -4 -8 6" fill="none" stroke="url(#c)" stroke-width="9" stroke-linecap="round"/>
    <path d="M 6 -30 L 6 40" stroke="url(#c)" stroke-width="9" stroke-linecap="round"/>
    <path d="M -4 -8 C -26 -6 -28 18 -10 20 C 6 22 10 8 0 2" fill="none" stroke="url(#c)" stroke-width="8" stroke-linecap="round"/>
    <path d="M -22 -38 L -16 -52 L -8 -40 L 0 -54 L 8 -40 L 16 -52 L 22 -38 Z" fill="#ffd166" stroke="#231942" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="-6" cy="-6" r="3.5" fill="#fff"/><circle cx="8" cy="-6" r="3.5" fill="#fff"/>
  </svg>`,
  boss: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">
    ${defs('b', [['0%', '#7b2cbf'], ['100%', '#231942']])}
    <circle cx="0" cy="0" r="38" fill="url(#b)" stroke="#ffd166" stroke-width="5"/>
    <circle cx="0" cy="0" r="26" fill="#10002b" stroke="#ff006e" stroke-width="4"/>
    <circle cx="0" cy="0" r="11" fill="#ffd166" stroke="#231942" stroke-width="3"/>
    <g fill="#ff006e" stroke="#231942" stroke-width="2">
      <path d="M -38 -30 l 8 8 M 30 -38 l -8 8 M -40 28 l 10 -4 M 38 30 l -10 -4" stroke-linecap="round"/>
      <circle cx="-38" cy="-30" r="5"/><circle cx="32" cy="-38" r="5"/><circle cx="-40" cy="28" r="5"/><circle cx="38" cy="30" r="5"/>
    </g>
    <rect x="-14" y="-46" width="28" height="10" rx="5" fill="#ffd166" stroke="#231942" stroke-width="3"/>
    <text x="0" y="-37" text-anchor="middle" font-size="9" font-weight="bold" fill="#231942" font-family="sans-serif">DJ</text>
  </svg>`,
  gem: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 40 40">
    ${defs('g', [['0%', '#caf0f8'], ['100%', '#00b4d8']])}
    <ellipse cx="-2" cy="8" rx="7" ry="5" fill="url(#g)" stroke="#023e8a" stroke-width="2" transform="rotate(-20 -2 8)"/>
    <rect x="4" y="-14" width="3" height="22" fill="url(#g)" stroke="#023e8a" stroke-width="1.5"/>
    <path d="M 7 -14 Q 17 -12 16 -2 Q 13 -8 7 -7" fill="url(#g)" stroke="#023e8a" stroke-width="1.5"/>
  </svg>`,
  gemBig: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 40 40">
    ${defs('gb', [['0%', '#ffb3d1'], ['100%', '#ff006e']])}
    <ellipse cx="-2" cy="8" rx="7" ry="5" fill="url(#gb)" stroke="#590d22" stroke-width="2" transform="rotate(-20 -2 8)"/>
    <rect x="4" y="-14" width="3" height="22" fill="url(#gb)" stroke="#590d22" stroke-width="1.5"/>
    <path d="M 7 -14 Q 17 -12 16 -2 Q 13 -8 7 -7" fill="url(#gb)" stroke="#590d22" stroke-width="1.5"/>
  </svg>`,
  gemGold: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 40 40">
    ${defs('gg', [['0%', '#fff3b0'], ['100%', '#f4a261']])}
    <ellipse cx="-2" cy="8" rx="8" ry="6" fill="url(#gg)" stroke="#7f4d00" stroke-width="2" transform="rotate(-20 -2 8)"/>
    <rect x="5" y="-15" width="3.5" height="23" fill="url(#gg)" stroke="#7f4d00" stroke-width="1.5"/>
    <path d="M 8.5 -15 Q 19 -12 18 -1 Q 15 -8 8.5 -7" fill="url(#gg)" stroke="#7f4d00" stroke-width="1.5"/>
    <path d="M -14 -14 l 2 4 4 2 -4 2 -2 4 -2 -4 -4 -2 4 -2 z" fill="#fff"/>
  </svg>`,
  noteShot: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 40 40">
    ${defs('n', [['0%', '#ffffff'], ['100%', '#ffd166']])}
    <ellipse cx="-2" cy="9" rx="8" ry="6" fill="url(#n)" stroke="#231942" stroke-width="2" transform="rotate(-20 -2 9)"/>
    <rect x="5" y="-15" width="3.5" height="24" fill="url(#n)" stroke="#231942" stroke-width="2"/>
    <path d="M 8.5 -15 Q 19 -12 18 -1 Q 15 -8 8.5 -7" fill="url(#n)" stroke="#231942" stroke-width="2"/>
  </svg>`,
  vinyl: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">
    <circle cx="0" cy="0" r="42" fill="#10002b" stroke="#ffd166" stroke-width="4"/>
    <circle cx="0" cy="0" r="33" fill="none" stroke="#3a0ca3" stroke-width="3"/>
    <circle cx="0" cy="0" r="24" fill="none" stroke="#3a0ca3" stroke-width="3"/>
    <circle cx="0" cy="0" r="14" fill="#ff006e" stroke="#231942" stroke-width="3"/>
    <circle cx="0" cy="0" r="4" fill="#fff" stroke="#231942" stroke-width="2"/>
  </svg>`,
  heart: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 40 40">
    <path d="M 0 14 C -20 -2 -12 -18 0 -8 C 12 -18 20 -2 0 14" fill="#ff4d6d" stroke="#590d22" stroke-width="2.5"/>
  </svg>`,
  bg: `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480">
    <rect width="480" height="480" fill="#160b2e"/>
    <g stroke="#2b1854" stroke-width="2">
      <line x1="0" y1="80" x2="480" y2="80"/><line x1="0" y1="130" x2="480" y2="130"/>
      <line x1="0" y1="180" x2="480" y2="180"/><line x1="0" y1="230" x2="480" y2="230"/>
      <line x1="0" y1="330" x2="480" y2="330"/><line x1="0" y1="380" x2="480" y2="380"/>
      <line x1="0" y1="430" x2="480" y2="430"/>
    </g>
    <g fill="#3a0ca3" opacity="0.55">
      <circle cx="60" cy="60" r="4"/><circle cx="210" cy="40" r="3"/><circle cx="360" cy="90" r="5"/>
      <circle cx="90" cy="270" r="4"/><circle cx="300" cy="270" r="3"/><circle cx="420" cy="280" r="4"/>
      <circle cx="140" cy="460" r="4"/><circle cx="330" cy="460" r="3"/><circle cx="40" cy="360" r="3"/>
    </g>
    <g fill="#7b2cbf" opacity="0.7">
      <ellipse cx="120" cy="150" rx="8" ry="6" transform="rotate(-20 120 150)"/><rect x="127" y="112" width="3" height="38"/>
      <ellipse cx="380" cy="350" rx="8" ry="6" transform="rotate(-20 380 350)"/><rect x="387" y="312" width="3" height="38"/>
    </g>
  </svg>`,
};

const cache = new Map<SpriteName, HTMLCanvasElement>();

export function loadSprites(): Promise<void> {
  const jobs = Object.entries(SVGS).map(([name, svg]) => new Promise<void>((resolve) => {
    const size = name === 'bg' ? 480 : 128;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, size, size);
      cache.set(name as SpriteName, c);
      resolve();
    };
    img.onerror = () => resolve(); // fall back to vector drawing in renderer
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }));
  return Promise.all(jobs).then(() => undefined);
}

export function getSprite(name: SpriteName): HTMLCanvasElement | undefined {
  return cache.get(name);
}
