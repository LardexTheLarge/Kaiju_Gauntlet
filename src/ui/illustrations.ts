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

/**
 * Original vector arena preview used on the battle menu. The battle arena is
 * 18 x 32 tiles; this wide illustration shows the same layout: red towers at
 * the top, blue towers at the bottom, a river band and two bridges far apart.
 */
export function arenaMapSvg(): string {
  mapCounter += 1;
  const id = (name: string) => `arena-map-${name}-${mapCounter}`;

  // Horizontal tile grid lines (18 columns x 32 rows squeezed into 520 x 330).
  const gridLines: string[] = [];
  for (let col = 1; col < 18; col += 1) {
    const x = (col / 18) * 520;
    gridLines.push(`<line x1="${x.toFixed(1)}" y1="0" x2="${x.toFixed(1)}" y2="330"/>`);
  }
  for (let row = 1; row < 32; row += 1) {
    const y = (row / 32) * 330;
    gridLines.push(`<line x1="0" y1="${y.toFixed(1)}" x2="520" y2="${y.toFixed(1)}"/>`);
  }

  // Bridge centers at columns 3.5 and 14.5 of 18; the river spans rows 15-17.
  const riverTop = (15 / 32) * 330;
  const riverBottom = (17 / 32) * 330;
  const bridges = [
    { x: (3.5 / 18) * 520, id: 'left' },
    { x: (14.5 / 18) * 520, id: 'right' },
  ];
  const bridgeHalf = (1 / 18) * 520;

  const bridgeSvg = (x: number) => `
    <g transform="translate(${x.toFixed(1)} 0)">
      <rect x="${-bridgeHalf - 5}" y="${riverTop - 7}" width="${bridgeHalf * 2 + 10}" height="${riverBottom - riverTop + 14}" rx="6" fill="#020708" opacity=".55"/>
      <rect x="${-bridgeHalf}" y="${riverTop - 4}" width="${bridgeHalf * 2}" height="${riverBottom - riverTop + 8}" rx="5" fill="#4b3527" stroke="#e0b684" stroke-opacity=".5" stroke-width="1.4"/>
      <g stroke="#1b120d" stroke-opacity=".55" stroke-width="1.3">
        <line x1="${-bridgeHalf + 4}" y1="${riverTop + 3}" x2="${bridgeHalf - 4}" y2="${riverTop + 3}"/>
        <line x1="${-bridgeHalf + 4}" y1="${riverTop + 11}" x2="${bridgeHalf - 4}" y2="${riverTop + 11}"/>
        <line x1="${-bridgeHalf + 4}" y1="${riverTop + 19}" x2="${bridgeHalf - 4}" y2="${riverTop + 19}"/>
      </g>
      <rect x="${-bridgeHalf + 1}" y="${riverTop - 1}" width="5" height="${riverBottom - riverTop + 2}" rx="2.5" fill="#1a120e"/>
      <rect x="${bridgeHalf - 6}" y="${riverTop - 1}" width="5" height="${riverBottom - riverTop + 2}" rx="2.5" fill="#1a120e"/>
      <line x1="${-bridgeHalf + 3.5}" y1="${riverTop + 4}" x2="${-bridgeHalf + 3.5}" y2="${riverBottom - 4}" stroke="#e8c08f" stroke-opacity=".55"/>
      <line x1="${bridgeHalf - 3.5}" y1="${riverTop + 4}" x2="${bridgeHalf - 3.5}" y2="${riverBottom - 4}" stroke="#e8c08f" stroke-opacity=".55"/>
    </g>
  `;

  // Tower bases on the 18 x 32 grid, shifted slightly for the tower art height.
  const enemySideY = (8 / 32) * 330 + 6;
  const playerSideY = (24 / 32) * 330 - 2;
  const enemyMainY = (3 / 32) * 330 + 34;
  const playerMainY = (29 / 32) * 330 - 34;
  const leftX = (2.5 / 18) * 520;
  const rightX = (15.5 / 18) * 520;
  const midX = 260;

  return `
  <svg class="arena-map" viewBox="0 0 520 330" role="img" aria-label="Arena preview: your blue towers at the bottom, Vex's red towers at the top, a river across the middle with two bridges far apart, and an 18 by 32 tile grid.">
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
      <linearGradient id="${id('footer')}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#071013" stop-opacity="0"/>
        <stop offset="1" stop-color="#071013" stop-opacity=".9"/>
      </linearGradient>
      <filter id="map-blur" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="4"/>
      </filter>
    </defs>

    <rect width="520" height="330" fill="#081316"/>
    <rect x="0" y="0" width="520" height="${riverTop.toFixed(1)}" fill="url(#${id('enemy')})"/>
    <rect x="0" y="${riverBottom.toFixed(1)}" width="520" height="${(330 - riverBottom).toFixed(1)}" fill="url(#${id('player')})"/>

    <ellipse cx="${midX}" cy="${enemyMainY - 14}" rx="150" ry="62" fill="url(#${id('redglow')})"/>
    <ellipse cx="${midX}" cy="${playerMainY + 10}" rx="156" ry="62" fill="url(#${id('blueglow')})"/>

    <g stroke="#ffffff" stroke-opacity=".055" stroke-width="1">${gridLines.join('')}</g>

    <g fill="none" stroke-linecap="round">
      <circle cx="${midX}" cy="${enemyMainY - 20}" r="58" stroke="#f87171" stroke-opacity=".14" stroke-width="1.5"/>
      <circle cx="${midX}" cy="${enemyMainY - 20}" r="74" stroke="#f87171" stroke-opacity=".07" stroke-width="1.2"/>
      <circle cx="${midX}" cy="${playerMainY + 6}" r="62" stroke="#38bdf8" stroke-opacity=".16" stroke-width="1.5"/>
      <circle cx="${midX}" cy="${playerMainY + 6}" r="80" stroke="#38bdf8" stroke-opacity=".08" stroke-width="1.2"/>
      <path d="M22 30 L44 42 L38 62 L58 76" stroke="#ff8a5c" stroke-opacity=".42" stroke-width="2"/>
      <path d="M22 30 L44 42 L38 62 L58 76" stroke="#180b0a" stroke-opacity=".55" stroke-width="5"/>
      <path d="M498 34 L476 46 L480 66 L460 80" stroke="#ff8a5c" stroke-opacity=".36" stroke-width="2"/>
      <path d="M30 300 L52 286 L48 266 L68 252" stroke="#38bdf8" stroke-opacity=".36" stroke-width="2"/>
      <path d="M30 300 L52 286 L48 266 L68 252" stroke="#04131a" stroke-opacity=".55" stroke-width="5"/>
      <path d="M492 296 L470 284 L472 264 L452 250" stroke="#38bdf8" stroke-opacity=".3" stroke-width="2"/>
    </g>

    <g stroke="#ffffff" stroke-opacity=".05" stroke-width="1.3" stroke-linecap="round">
      <path d="M150 40 L170 48"/><path d="M346 44 L368 36"/><path d="M196 110 L214 102"/>
      <path d="M318 112 L338 120"/><path d="M148 196 L166 188"/><path d="M352 200 L372 208"/>
      <path d="M156 282 L176 274"/><path d="M342 286 L362 294"/>
    </g>

    <!-- River band: rows 15 to 17 of 32 -->
    <rect x="0" y="${riverTop.toFixed(1)}" width="520" height="${(riverBottom - riverTop).toFixed(1)}" fill="url(#${id('river')})"/>
    <path class="map-wave map-wave--a" d="M0 ${(riverTop + 6).toFixed(1)} Q 26 ${(riverTop + 1).toFixed(1)} 52 ${(riverTop + 6).toFixed(1)} T 104 ${(riverTop + 6).toFixed(1)} T 156 ${(riverTop + 6).toFixed(1)} T 208 ${(riverTop + 6).toFixed(1)} T 260 ${(riverTop + 6).toFixed(1)} T 312 ${(riverTop + 6).toFixed(1)} T 364 ${(riverTop + 6).toFixed(1)} T 416 ${(riverTop + 6).toFixed(1)} T 468 ${(riverTop + 6).toFixed(1)} T 520 ${(riverTop + 6).toFixed(1)}" fill="none" stroke="#7dd3fc" stroke-opacity=".3" stroke-width="1.5"/>
    <path class="map-wave map-wave--b" d="M0 ${(riverBottom - 5).toFixed(1)} Q 26 ${riverBottom.toFixed(1)} 52 ${(riverBottom - 5).toFixed(1)} T 104 ${(riverBottom - 5).toFixed(1)} T 156 ${(riverBottom - 5).toFixed(1)} T 208 ${(riverBottom - 5).toFixed(1)} T 260 ${(riverBottom - 5).toFixed(1)} T 312 ${(riverBottom - 5).toFixed(1)} T 364 ${(riverBottom - 5).toFixed(1)} T 416 ${(riverBottom - 5).toFixed(1)} T 468 ${(riverBottom - 5).toFixed(1)} T 520 ${(riverBottom - 5).toFixed(1)}" fill="none" stroke="#a5f3fc" stroke-opacity=".2" stroke-width="1.4"/>
    <rect x="0" y="${(riverTop - 3).toFixed(1)}" width="520" height="4" fill="#243a3e"/>
    <rect x="0" y="${riverBottom.toFixed(1)}" width="520" height="4" fill="#243a3e"/>
    <line x1="0" y1="${riverTop.toFixed(1)}" x2="520" y2="${riverTop.toFixed(1)}" stroke="#a7d2d6" stroke-opacity=".32"/>
    <line x1="0" y1="${riverBottom.toFixed(1)}" x2="520" y2="${riverBottom.toFixed(1)}" stroke="#a7d2d6" stroke-opacity=".32"/>

    <!-- Bridges far apart, left and right -->
    ${bridges.map((bridge) => bridgeSvg(bridge.x)).join('')}

    <!-- Lane guides -->
    <g fill="none" stroke-linecap="round" stroke-dasharray="3 7" stroke-width="2">
      <path d="M${leftX.toFixed(1)} ${(riverTop - 16).toFixed(1)} L${leftX.toFixed(1)} ${(enemySideY + 26).toFixed(1)}" stroke="#f87171" stroke-opacity=".5"/>
      <path d="M${rightX.toFixed(1)} ${(riverTop - 16).toFixed(1)} L${rightX.toFixed(1)} ${(enemySideY + 26).toFixed(1)}" stroke="#f87171" stroke-opacity=".5"/>
      <path d="M${leftX.toFixed(1)} ${(riverBottom + 16).toFixed(1)} L${leftX.toFixed(1)} ${(playerSideY - 26).toFixed(1)}" stroke="#38bdf8" stroke-opacity=".5"/>
      <path d="M${rightX.toFixed(1)} ${(riverBottom + 16).toFixed(1)} L${rightX.toFixed(1)} ${(playerSideY - 26).toFixed(1)}" stroke="#38bdf8" stroke-opacity=".5"/>
    </g>

    <!-- Enemy towers -->
    <g transform="translate(${midX} ${enemyMainY.toFixed(1)}) scale(0.62)">${previewTower('enemy', true)}</g>
    <g transform="translate(${leftX.toFixed(1)} ${enemySideY.toFixed(1)}) scale(0.5)">${previewTower('enemy', false)}</g>
    <g transform="translate(${rightX.toFixed(1)} ${enemySideY.toFixed(1)}) scale(0.5)">${previewTower('enemy', false)}</g>

    <!-- Player towers -->
    <g transform="translate(${leftX.toFixed(1)} ${playerSideY.toFixed(1)}) scale(0.5)">${previewTower('player', false)}</g>
    <g transform="translate(${rightX.toFixed(1)} ${playerSideY.toFixed(1)}) scale(0.5)">${previewTower('player', false)}</g>
    <g transform="translate(${midX} ${playerMainY.toFixed(1)}) scale(0.62)">${previewTower('player', true)}</g>

    <!-- Small color-coded card tokens on the lanes -->
    <g class="map-token map-token--orange">
      <circle cx="${(leftX - 8).toFixed(1)}" cy="${(playerSideY - 36).toFixed(1)}" r="5.5" fill="#FF8A4C" stroke="#38bdf8" stroke-width="2.4"/>
      <circle cx="${(leftX - 8).toFixed(1)}" cy="${(playerSideY - 40).toFixed(1)}" r="2" fill="#fff" opacity=".5"/>
    </g>
    <g class="map-token map-token--purple">
      <circle cx="${(rightX + 8).toFixed(1)}" cy="${(playerSideY - 34).toFixed(1)}" r="5.5" fill="#A78BFA" stroke="#38bdf8" stroke-width="2.4"/>
      <circle cx="${(rightX + 8).toFixed(1)}" cy="${(playerSideY - 38).toFixed(1)}" r="2" fill="#fff" opacity=".5"/>
    </g>
    <g class="map-token map-token--gold">
      <circle cx="${(leftX + 4).toFixed(1)}" cy="${(enemySideY + 34).toFixed(1)}" r="6" fill="#F5C518" stroke="#f87171" stroke-width="2.4"/>
      <circle cx="${(leftX + 4).toFixed(1)}" cy="${(enemySideY + 30).toFixed(1)}" r="2.2" fill="#fff" opacity=".55"/>
    </g>

    <rect x="0" y="298" width="520" height="32" fill="url(#${id('footer')})"/>
  </svg>
  `;
}
