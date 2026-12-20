// sprites.js — SVG markup generators for all game art.
// Everything is drawn as SVG; entities get pooled <g> elements updated per-frame.

let uid = 0;
const nextId = () => 'g' + (++uid);

export function playerSVG() {
  return `
  <g class="player-art">
    <circle r="20" fill="url(#playerGrad)" stroke="#ffd75e" stroke-width="2.5"/>
    <circle r="20" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1" transform="scale(0.82)"/>
    <!-- eighth note face -->
    <g transform="translate(0,2) scale(0.9)">
      <ellipse cx="-6" cy="6" rx="7.5" ry="5.5" fill="#1a1033" transform="rotate(-20 -6 6)"/>
      <rect x="-0.5" y="-14" width="3" height="19" rx="1.4" fill="#1a1033"/>
      <path d="M 2.5 -14 q 8 2.5 7.5 10 q -1.5 -4.5 -7.5 -5.5 z" fill="#1a1033"/>
    </g>
    <!-- baton -->
    <g class="baton" transform="rotate(-40)">
      <line x1="14" y1="0" x2="34" y2="0" stroke="#f5f0e0" stroke-width="3" stroke-linecap="round"/>
      <circle cx="35" cy="0" r="3.4" fill="#fff"/>
    </g>
  </g>`;
}

export function enemySVG(kind) {
  switch (kind) {
    case 'blob': // Noise blob — jagged grey blob with static
      return `
      <g class="e-blob">
        <path d="M0,-16 L7,-13 L14,-15 L12,-7 L17,-2 L11,3 L14,11 L6,9 L2,16 L-4,10 L-12,13 L-10,5 L-16,1 L-11,-4 L-13,-12 L-6,-10 Z"
          fill="#5b5f78" stroke="#8b90ad" stroke-width="2"/>
        <circle cx="-5" cy="-2" r="2.6" fill="#ff4d5e"/>
        <circle cx="6" cy="-2" r="2.6" fill="#ff4d5e"/>
        <path d="M-5,6 q5,4 11,0" stroke="#2b2d3d" stroke-width="2" fill="none" stroke-linecap="round"/>
      </g>`;
    case 'squeak': // fast small squealer — zigzag "static" sprite
      return `
      <g class="e-squeak">
        <path d="M-10,-10 L4,-10 L-2,-2 L10,-2 L-6,14 L-1,2 L-10,2 Z" fill="#c94dff" stroke="#e79bff" stroke-width="1.6"/>
        <circle cx="0" cy="-6" r="1.8" fill="#fff"/>
      </g>`;
    case 'boom': // tanky boom-whirler — speaker cone
      return `
      <g class="e-boom">
        <rect x="-17" y="-20" width="34" height="40" rx="5" fill="#39304d" stroke="#7a6899" stroke-width="2.4"/>
        <circle cx="0" cy="4" r="11" fill="#191325" stroke="#8f7cb5" stroke-width="2"/>
        <circle cx="0" cy="4" r="5" fill="#8f7cb5"/>
        <circle cx="0" cy="-12" r="4.4" fill="#191325" stroke="#8f7cb5" stroke-width="1.6"/>
        <circle cx="-4" cy="-15.5" r="1.5" fill="#ff4d5e"/>
      </g>`;
    case 'elite': // elite — gramophone menace
      return `
      <g class="e-elite">
        <path d="M0,-26 C 16,-26 22,-10 22,2 L 30,16 L -30,16 L -22,2 C -22,-10 -16,-26 0,-26 Z"
          fill="#7a1f3d" stroke="#ff6b8f" stroke-width="2.6"/>
        <circle cx="0" cy="-4" r="9" fill="#2a0d18" stroke="#ff6b8f" stroke-width="2"/>
        <circle cx="0" cy="-4" r="3.6" fill="#ff6b8f"/>
        <path d="M-26,16 L26,16 L20,24 L-20,24 Z" fill="#4d1226" stroke="#ff6b8f" stroke-width="2"/>
      </g>`;
    case 'boss': // boss — the GREAT FEEDBACK
      return `
      <g class="e-boss">
        <path d="M0,-42 C 28,-42 38,-18 38,4 L 52,30 L -52,30 L -38,4 C -38,-18 -28,-42 0,-42 Z"
          fill="#1f2a5e" stroke="#6b8bff" stroke-width="3.4"/>
        <circle cx="0" cy="-6" r="16" fill="#0b1130" stroke="#6b8bff" stroke-width="2.6"/>
        <circle cx="0" cy="-6" r="6.5" fill="#6b8bff"/>
        <circle cx="-14" cy="-26" r="3" fill="#ff4d5e"/>
        <circle cx="14" cy="-26" r="3" fill="#ff4d5e"/>
        <path d="M-44,30 L44,30 L34,44 L-34,44 Z" fill="#141c44" stroke="#6b8bff" stroke-width="2.6"/>
      </g>`;
  }
  return '<circle r="12" fill="#888"/>';
}

export function bulletSVG() {
  // little glowing eighth-note bullet
  return `
  <g>
    <circle r="9" fill="rgba(120,200,255,0.22)"/>
    <ellipse cx="-2.5" cy="2" rx="4.6" ry="3.4" fill="#9fe8ff" transform="rotate(-20 -2.5 2)"/>
    <rect x="1.4" y="-8" width="2" height="9.6" rx="1" fill="#9fe8ff"/>
    <path d="M 3.4 -8 q 4.4 1.6 4 6 q -1 -2.6 -4 -3.2 z" fill="#9fe8ff"/>
  </g>`;
}

export function pickupSVG() {
  return `
  <g>
    <circle r="10" fill="rgba(123,255,176,0.16)"/>
    <ellipse cx="-3" cy="2.4" rx="4.4" ry="3.2" fill="#7bffb0" transform="rotate(-18 -3 2.4)"/>
    <rect x="0.8" y="-7.5" width="1.9" height="9.4" rx="0.9" fill="#7bffb0"/>
    <path d="M 2.7 -7.5 q 4.2 1.4 3.8 5.6 q -1 -2.4 -3.8 -3 z" fill="#7bffb0"/>
  </g>`;
}

export function ringSVG() {
  return `<circle class="ring" r="10" fill="none" stroke="#b98cff" stroke-width="5"/>`;
}

export function slashSVG() {
  return `
  <path d="M0,0 m 30,0 A 30,30 0 1 1 29.9,-1" fill="none" stroke="rgba(255,215,94,0.75)" stroke-width="6" stroke-linecap="round" stroke-dasharray="150 40"/>`;
}

export function damageTextSVG(txt) {
  return `<text class="dmgtext" font-size="15" font-weight="bold" fill="#fff" text-anchor="middle" style="paint-order:stroke; stroke:#000; stroke-width:3px">${txt}</text>`;
}

// floor: staff lines grid pattern
export function defsSVG() {
  return `
  <radialGradient id="playerGrad" cx="35%" cy="30%" r="80%">
    <stop offset="0%" stop-color="#6b5bd6"/>
    <stop offset="100%" stop-color="#3b2f8f"/>
  </radialGradient>
  <pattern id="staffPattern" width="240" height="120" patternUnits="userSpaceOnUse">
    <rect width="240" height="120" fill="#12122a"/>
    <g stroke="rgba(255,255,255,0.055)" stroke-width="1.6">
      <line x1="0" y1="20" x2="240" y2="20"/><line x1="0" y1="34" x2="240" y2="34"/>
      <line x1="0" y1="48" x2="240" y2="48"/><line x1="0" y1="62" x2="240" y2="62"/>
      <line x1="0" y1="76" x2="240" y2="76"/>
    </g>
    <circle cx="60" cy="41" r="3" fill="rgba(255,255,255,0.045)"/>
    <circle cx="180" cy="69" r="3" fill="rgba(255,255,255,0.045)"/>
  </pattern>
  <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
    <feGaussianBlur stdDeviation="4" result="b"/>
    <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>`;
}