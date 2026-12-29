import { icon } from './icons';

interface PreviewTowerPalette {
  baseDark: string;
  baseTop: string;
  stroke: string;
  primary: string;
  light: string;
}

const BLUE: PreviewTowerPalette = {
  baseDark: '#153444',
  baseTop: '#28536c',
  stroke: '#38bdf8',
  primary: '#38bdf8',
  light: '#bae6fd',
};

const RED: PreviewTowerPalette = {
  baseDark: '#432327',
  baseTop: '#673439',
  stroke: '#f87171',
  primary: '#f87171',
  light: '#fecaca',
};

function previewTower(team: 'player' | 'enemy', main: boolean): string {
  const p = team === 'player' ? BLUE : RED;
  const spires = main
    ? `
      <g>
        <rect x="-34" y="-8" width="12" height="24" rx="3" fill="${p.baseDark}" stroke="${p.stroke}" stroke-opacity=".7" stroke-width="1.4"/>
        <path d="M-35 -8 L-28 -21 L-21 -8 Z" fill="${p.baseTop}" stroke="${p.stroke}" stroke-opacity=".6" stroke-width="1.2"/>
        <rect x="22" y="-8" width="12" height="24" rx="3" fill="${p.baseDark}" stroke="${p.stroke}" stroke-opacity=".7" stroke-width="1.4"/>
        <path d="M21 -8 L28 -21 L35 -8 Z" fill="${p.baseTop}" stroke="${p.stroke}" stroke-opacity=".6" stroke-width="1.2"/>
      </g>`
    : '';
  const battlements = main
    ? `
      <rect x="-23" y="-33" width="12" height="11" rx="2.5" fill="${p.baseDark}" stroke="${p.stroke}" stroke-opacity=".65" stroke-width="1.3"/>
      <rect x="-6" y="-33" width="12" height="11" rx="2.5" fill="${p.baseDark}" stroke="${p.stroke}" stroke-opacity=".65" stroke-width="1.3"/>
      <rect x="11" y="-33" width="12" height="11" rx="2.5" fill="${p.baseDark}" stroke="${p.stroke}" stroke-opacity=".65" stroke-width="1.3"/>`
    : `
      <rect x="-21" y="-31" width="13" height="10" rx="2.5" fill="${p.baseDark}" stroke="${p.stroke}" stroke-opacity=".65" stroke-width="1.3"/>
      <rect x="-6.5" y="-31" width="13" height="10" rx="2.5" fill="${p.baseDark}" stroke="${p.stroke}" stroke-opacity=".65" stroke-width="1.3"/>
      <rect x="8" y="-31" width="13" height="10" rx="2.5" fill="${p.baseDark}" stroke="${p.stroke}" stroke-opacity=".65" stroke-width="1.3"/>`;

  return `
    <g>
      <ellipse cx="0" cy="26" rx="${main ? 37 : 30}" ry="${main ? 11 : 9}" fill="#020607" opacity=".5"/>
      <circle class="map-tower-glow" cx="0" cy="-26" r="${main ? 46 : 38}" fill="${p.primary}" opacity=".22" filter="url(#map-blur)"/>
      <polygon points="-35,10 -25,24 25,24 35,10 25,0 -25,0" fill="${p.baseDark}" stroke="${p.stroke}" stroke-opacity=".75" stroke-width="2"/>
      <polygon points="-24,7 -18,-22 18,-22 24,7" fill="${main ? p.baseDark : p.baseTop}" stroke="${p.stroke}" stroke-opacity=".65" stroke-width="1.6"/>
      <line x1="0" y1="-14" x2="0" y2="2" stroke="${p.primary}" stroke-width="2.2" stroke-linecap="round" opacity=".8"/>
      ${spires}
      ${battlements}
      <circle cx="0" cy="-35" r="${main ? 26 : 22}" fill="${p.primary}" opacity=".2" filter="url(#map-blur)"/>
      <polygon points="0,-58 11,-36 0,-15 -11,-36" fill="${p.light}" stroke="#ffffff" stroke-opacity=".75" stroke-width="1.4"/>
      <polygon points="0,-58 -11,-36 0,-36 2,-48" fill="#ffffff" opacity=".38"/>
      <polygon points="-11,-36 0,-15 0,-36 1,-27" fill="${p.primary}" opacity=".72"/>
      <circle cx="0" cy="-36" r="${main ? 4.5 : 3.6}" fill="#ffffff" opacity=".75"/>
    </g>
  `;
}

let mapCounter = 0;

/** Original vector arena preview used on the battle menu. */
export function arenaMapSvg(): string {
  mapCounter += 1;
  const id = (name: string) => `arena-map-${name}-${mapCounter}`;

  return `
  <svg class="arena-map" viewBox="0 0 520 500" role="img" aria-label="Arena preview: your blue towers at the bottom, Vex's red towers at the top, a river in the middle, and two bridges.">
    <defs>
      <linearGradient id="${id('enemy')}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#371a1d"/>
        <stop offset="1" stop-color="#221417"/>
      </linearGradient>
      <linearGradient id="${id('player')}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#0c2632"/>
        <stop offset="1" stop-color="#123845"/>
      </linearGradient>
      <linearGradient id="${id('river')}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#05212c"/>
        <stop offset=".5" stop-color="#0e4757"/>
        <stop offset="1" stop-color="#05212c"/>
      </linearGradient>
      <radialGradient id="${id('redglow')}" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="#f87171" stop-opacity=".42"/>
        <stop offset="1" stop-color="#f87171" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${id('blueglow')}" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="#38bdf8" stop-opacity=".4"/>
        <stop offset="1" stop-color="#38bdf8" stop-opacity="0"/>
      </radialGradient>
      <filter id="map-blur" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="5"/>
      </filter>
      <linearGradient id="${id('footer')}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#071013" stop-opacity="0"/>
        <stop offset=".45" stop-color="#071013" stop-opacity=".86"/>
        <stop offset="1" stop-color="#071013" stop-opacity=".98"/>
      </linearGradient>
    </defs>

    <rect width="520" height="500" fill="#081316"/>
    <rect x="0" y="0" width="520" height="220" fill="url(#${id('enemy')})"/>
    <rect x="0" y="260" width="520" height="240" fill="url(#${id('player')})"/>

    <circle cx="260" cy="74" r="142" fill="url(#${id('redglow')})"/>
    <circle cx="260" cy="392" r="154" fill="url(#${id('blueglow')})"/>

    <g fill="none" stroke-linecap="round">
      <circle cx="260" cy="74" r="76" stroke="#f87171" stroke-opacity=".14" stroke-width="1.5"/>
      <circle cx="260" cy="74" r="92" stroke="#f87171" stroke-opacity=".07" stroke-width="1.2"/>
      <circle cx="260" cy="392" r="82" stroke="#38bdf8" stroke-opacity=".16" stroke-width="1.5"/>
      <circle cx="260" cy="392" r="100" stroke="#38bdf8" stroke-opacity=".08" stroke-width="1.2"/>
      <path d="M28 42 L58 54 L52 76 L76 92" stroke="#ff8a5c" stroke-opacity=".42" stroke-width="2"/>
      <path d="M28 42 L58 54 L52 76 L76 92" stroke="#180b0a" stroke-opacity=".55" stroke-width="5"/>
      <path d="M492 42 L466 56 L470 78 L446 94" stroke="#ff8a5c" stroke-opacity=".36" stroke-width="2"/>
      <path d="M38 458 L64 442 L60 420 L82 404" stroke="#38bdf8" stroke-opacity=".36" stroke-width="2"/>
      <path d="M38 458 L64 442 L60 420 L82 404" stroke="#04131a" stroke-opacity=".55" stroke-width="5"/>
      <path d="M484 452 L460 438 L462 418 L442 402" stroke="#38bdf8" stroke-opacity=".3" stroke-width="2"/>
      <path d="M180 186 L198 176 L204 158" stroke="#ff8a5c" stroke-opacity=".28" stroke-width="1.6"/>
      <path d="M342 188 L326 176 L324 158" stroke="#38bdf8" stroke-opacity=".26" stroke-width="1.6"/>
    </g>

    <g stroke="#ffffff" stroke-opacity=".045" stroke-width="1.4" stroke-linecap="round">
      <path d="M42 106 L70 116"/>
      <path d="M430 108 L462 96"/>
      <path d="M168 52 L192 62"/>
      <path d="M334 46 L360 38"/>
      <path d="M52 362 L82 350"/>
      <path d="M438 356 L470 368"/>
      <path d="M166 450 L188 442"/>
      <path d="M338 456 L362 468"/>
      <path d="M62 190 L82 200"/>
      <path d="M448 296 L470 286"/>
    </g>

    <!-- River -->
    <rect x="0" y="220" width="520" height="40" fill="url(#${id('river')})"/>
    <path class="map-wave map-wave--a" d="M0 233 Q 26 228 52 233 T 104 233 T 156 233 T 208 233 T 260 233 T 312 233 T 364 233 T 416 233 T 468 233 T 520 233" fill="none" stroke="#7dd3fc" stroke-opacity=".28" stroke-width="1.5"/>
    <path class="map-wave map-wave--b" d="M0 248 Q 26 253 52 248 T 104 248 T 156 248 T 208 248 T 260 248 T 312 248 T 364 248 T 416 248 T 468 248 T 520 248" fill="none" stroke="#a5f3fc" stroke-opacity=".2" stroke-width="1.4"/>
    <rect x="0" y="216" width="520" height="5" fill="#243a3e"/>
    <rect x="0" y="259" width="520" height="5" fill="#243a3e"/>
    <line x1="0" y1="220" x2="520" y2="220" stroke="#a7d2d6" stroke-opacity=".32"/>
    <line x1="0" y1="260" x2="520" y2="260" stroke="#a7d2d6" stroke-opacity=".32"/>

    <!-- Bridges -->
    <g transform="translate(126 0)">
      <rect x="-35" y="208" width="70" height="64" rx="7" fill="#020708" opacity=".55"/>
      <rect x="-36" y="202" width="72" height="12" rx="5" fill="#24393d" stroke="#8fb6b9" stroke-opacity=".35"/>
      <rect x="-36" y="266" width="72" height="12" rx="5" fill="#24393d" stroke="#8fb6b9" stroke-opacity=".35"/>
      <rect x="-30" y="210" width="60" height="60" rx="6" fill="#4b3527" stroke="#e0b684" stroke-opacity=".45" stroke-width="1.3"/>
      <g stroke="#1b120d" stroke-opacity=".55" stroke-width="1.4">
        <line x1="-27" y1="220" x2="27" y2="220"/>
        <line x1="-27" y1="230" x2="27" y2="230"/>
        <line x1="-27" y1="240" x2="27" y2="240"/>
        <line x1="-27" y1="250" x2="27" y2="250"/>
        <line x1="-27" y1="260" x2="27" y2="260"/>
      </g>
      <g stroke="#f0c896" stroke-opacity=".25" stroke-width="1">
        <line x1="-25" y1="222" x2="25" y2="222"/>
        <line x1="-25" y1="232" x2="25" y2="232"/>
        <line x1="-25" y1="242" x2="25" y2="242"/>
        <line x1="-25" y1="252" x2="25" y2="252"/>
      </g>
      <rect x="-33" y="212" width="5" height="56" rx="2.5" fill="#1a120e"/>
      <rect x="28" y="212" width="5" height="56" rx="2.5" fill="#1a120e"/>
      <line x1="-30.5" y1="215" x2="-30.5" y2="265" stroke="#e8c08f" stroke-opacity=".55"/>
      <line x1="30.5" y1="215" x2="30.5" y2="265" stroke="#e8c08f" stroke-opacity=".55"/>
    </g>
    <g transform="translate(394 0)">
      <rect x="-35" y="208" width="70" height="64" rx="7" fill="#020708" opacity=".55"/>
      <rect x="-36" y="202" width="72" height="12" rx="5" fill="#24393d" stroke="#8fb6b9" stroke-opacity=".35"/>
      <rect x="-36" y="266" width="72" height="12" rx="5" fill="#24393d" stroke="#8fb6b9" stroke-opacity=".35"/>
      <rect x="-30" y="210" width="60" height="60" rx="6" fill="#4b3527" stroke="#e0b684" stroke-opacity=".45" stroke-width="1.3"/>
      <g stroke="#1b120d" stroke-opacity=".55" stroke-width="1.4">
        <line x1="-27" y1="220" x2="27" y2="220"/>
        <line x1="-27" y1="230" x2="27" y2="230"/>
        <line x1="-27" y1="240" x2="27" y2="240"/>
        <line x1="-27" y1="250" x2="27" y2="250"/>
        <line x1="-27" y1="260" x2="27" y2="260"/>
      </g>
      <g stroke="#f0c896" stroke-opacity=".25" stroke-width="1">
        <line x1="-25" y1="222" x2="25" y2="222"/>
        <line x1="-25" y1="232" x2="25" y2="232"/>
        <line x1="-25" y1="242" x2="25" y2="242"/>
        <line x1="-25" y1="252" x2="25" y2="252"/>
      </g>
      <rect x="-33" y="212" width="5" height="56" rx="2.5" fill="#1a120e"/>
      <rect x="28" y="212" width="5" height="56" rx="2.5" fill="#1a120e"/>
      <line x1="-30.5" y1="215" x2="-30.5" y2="265" stroke="#e8c08f" stroke-opacity=".55"/>
      <line x1="30.5" y1="215" x2="30.5" y2="265" stroke="#e8c08f" stroke-opacity=".55"/>
    </g>

    <!-- Lane guides -->
    <g fill="none" stroke-linecap="round" stroke-dasharray="3 8" stroke-width="2">
      <path d="M126 196 L126 172" stroke="#f87171" stroke-opacity=".5"/>
      <path d="M394 196 L394 172" stroke="#f87171" stroke-opacity=".5"/>
      <path d="M126 294 L126 342" stroke="#38bdf8" stroke-opacity=".5"/>
      <path d="M394 294 L394 342" stroke="#38bdf8" stroke-opacity=".5"/>
    </g>

    <!-- Enemy towers -->
    <g transform="translate(260 74) scale(0.92)">${previewTower('enemy', true)}</g>
    <g transform="translate(126 150) scale(0.72)">${previewTower('enemy', false)}</g>
    <g transform="translate(394 150) scale(0.72)">${previewTower('enemy', false)}</g>

    <!-- Player towers -->
    <g transform="translate(126 318) scale(0.72)">${previewTower('player', false)}</g>
    <g transform="translate(394 318) scale(0.72)">${previewTower('player', false)}</g>
    <g transform="translate(260 390) scale(0.92)">${previewTower('player', true)}</g>

    <!-- Small color-coded card tokens moving up the lanes -->
    <g class="map-token map-token--orange">
      <circle cx="120" cy="338" r="6" fill="#FF8A4C" stroke="#38bdf8" stroke-width="2.5"/>
      <circle cx="120" cy="334" r="2" fill="#fff" opacity=".5"/>
    </g>
    <g class="map-token map-token--purple">
      <circle cx="400" cy="342" r="6" fill="#A78BFA" stroke="#38bdf8" stroke-width="2.5"/>
      <circle cx="400" cy="338" r="2" fill="#fff" opacity=".5"/>
    </g>
    <g class="map-token map-token--gold">
      <circle cx="124" cy="180" r="7" fill="#F5C518" stroke="#f87171" stroke-width="2.5"/>
      <circle cx="124" cy="176" r="2.2" fill="#fff" opacity=".55"/>
    </g>

    <rect x="0" y="438" width="520" height="62" fill="url(#${id('footer')})"/>
  </svg>
  `;
}

export function previewHudMarkup(opponentName: string): string {
  return `
    <div class="preview-hud">
      <div class="preview-opponent">
        <span class="preview-opponent__sigil">${icon('claw')}</span>
        <span class="preview-opponent__copy">
          <small>OPPONENT</small>
          <strong>${opponentName}</strong>
        </span>
      </div>
      <div class="preview-timer">
        <small>REGULAR TIME</small>
        <strong>3:00</strong>
      </div>
    </div>
    <div class="preview-footer">
      <span><i class="legend-dot legend-dot--you"></i>Your towers</span>
      <span><i class="legend-dot legend-dot--foe"></i>${opponentName.split(',')[0]}'s towers</span>
      <span class="preview-footer__hint">${icon('bolt')} 10 Energy · 4 cards in hand</span>
    </div>
  `;
}
