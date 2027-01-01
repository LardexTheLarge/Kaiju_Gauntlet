import { ARENA, TOWERS, type Team } from '../game/data';
import { laneRoutePath } from '../game/pathing';

interface MapTowerPalette {
  deep: string;
  base: string;
  top: string;
  primary: string;
  light: string;
}

const BLUE: MapTowerPalette = {
  deep: '#0f2f6b',
  base: '#1d4ed8',
  top: '#3b82f6',
  primary: '#2563eb',
  light: '#93c5fd',
};

const RED: MapTowerPalette = {
  deep: '#5c1010',
  base: '#b91c1c',
  top: '#ef4444',
  primary: '#dc2626',
  light: '#fca5a5',
};

const FIELD_LIGHT = '#d2ecf8';
const FIELD_DARK = '#b9def2';
const GRID_LINE = '#1d4e89';
const ROAD = '#eaf6fd';
const ROAD_EDGE = '#5b93c4';
const WATER = '#1b6a9c';

/** A tower seen from above, matching the square towers on the battlefield. */
function mapTower(cx: number, cy: number, half: number, team: Team, isMain: boolean): string {
  const p = team === 'player' ? BLUE : RED;
  const r = Math.round(half * 0.14);
  const cw = Math.round(half * 0.42);
  const corners = [
    [cx - half, cy - half],
    [cx + half - cw, cy - half],
    [cx - half, cy + half - cw],
    [cx + half - cw, cy + half - cw],
  ]
    .map(
      ([x, y]) =>
        `<rect x="${x}" y="${y}" width="${cw}" height="${cw}" rx="${Math.round(r * 0.7)}" fill="${p.base}" stroke="${p.deep}" stroke-width="2"/>`,
    )
    .join('');
  const gem = half * (isMain ? 0.3 : 0.34);
  return `
    <g>
      <rect x="${cx - half + 5}" y="${cy - half + 9}" width="${half * 2}" height="${half * 2}" rx="${r}" fill="#0b2a45" opacity=".22"/>
      <rect x="${cx - half}" y="${cy - half}" width="${half * 2}" height="${half * 2}" rx="${r}" fill="${p.deep}"/>
      <rect x="${cx - half + 4}" y="${cy - half + 4}" width="${half * 2 - 8}" height="${half * 2 - 8}" rx="${Math.round(r * 0.8)}" fill="${p.base}"/>
      <rect x="${cx - half + 12}" y="${cy - half + 12}" width="${half * 2 - 24}" height="${half * 2 - 24}" rx="${Math.round(r * 0.6)}" fill="${p.top}"/>
      <rect x="${cx - half + 22}" y="${cy - half + 22}" width="${half * 2 - 44}" height="${half * 2 - 44}" rx="${Math.round(r * 0.5)}" fill="${p.primary}" opacity=".6"/>
      ${corners}
      <polygon points="${cx},${cy - gem} ${cx + gem},${cy} ${cx},${cy + gem} ${cx - gem},${cy}" fill="${p.light}" stroke="#ffffff" stroke-width="2"/>
      <polygon points="${cx},${cy - gem} ${cx - gem},${cy} ${cx},${cy}" fill="#ffffff" opacity=".45"/>
    </g>
  `;
}

/** Small rock that blocks one grid corner on the menu map. */
function mapRock(cx: number, cy: number): string {
  const r = ARENA.rockHalf;
  return `
    <g>
      <ellipse cx="${cx + 2}" cy="${cy + r * 0.62}" rx="${r * 1.05}" ry="${r * 0.38}" fill="#0b2a45" opacity=".3"/>
      <polygon points="${cx - r},${cy + r * 0.2} ${cx - r * 0.72},${cy - r * 0.62} ${cx - r * 0.05},${cy - r} ${cx + r * 0.7},${cy - r * 0.55} ${cx + r},${cy + r * 0.18} ${cx + r * 0.5},${cy + r * 0.74} ${cx - r * 0.45},${cy + r * 0.72}" fill="#6b7c85" stroke="#2c3a42" stroke-width="1.2"/>
      <polygon points="${cx - r * 0.72},${cy - r * 0.62} ${cx - r * 0.05},${cy - r} ${cx + r * 0.7},${cy - r * 0.55} ${cx + r * 0.1},${cy - r * 0.12} ${cx - r * 0.5},${cy - r * 0.08}" fill="#9fb0b8"/>
      <polygon points="${cx + r * 0.1},${cy - r * 0.12} ${cx + r * 0.7},${cy - r * 0.55} ${cx + r},${cy + r * 0.18} ${cx + r * 0.5},${cy + r * 0.74} ${cx + r * 0.08},${cy + r * 0.38}" fill="#4b5a63"/>
    </g>`;
}

/**
 * Arena preview on the battle menu. It uses the same geometry and colors as
 * the in-game arena: 18 x 32 checkerboard tile grid (light blue and slightly
 * darker blue), even dark blue grid lines, river rows 15-16, two 1.5 tile wide
 * bridges at columns 3.5 and 14.5, 3 x 3 side towers 7 tiles from the river
 * with 6.5 tile range, 4 x 4 main tower assets 1 tile from the top and bottom
 * edges (3.5 x 3.5 tile hit box), rocks on the four grid corners, four
 * riverside corners and both back rows (the 6 centre tiles right behind each
 * main tower stay open), and the white 90 degree lane roads from the second
 * tile row of each main tower through a 3.5 x 3.5 tile plaza under each side
 * tower, with a 4.5 x 4.5 tile plaza under each main tower.
 */
export function arenaMapSvg(): string {
  const W = ARENA.width;
  const H = ARENA.height;
  const tile = ARENA.tile;
  const riverTop = ARENA.riverTop;
  const riverBottom = ARENA.riverBottom;

  // Checkerboard field: light blue and a slightly darker blue, one square per
  // tile, so the grid has no visible 4 x 4 chunk pattern.
  const checkerParts: string[] = [];
  for (let row = 0; row < ARENA.rows; row += 1) {
    for (let col = 0; col < ARENA.cols; col += 1) {
      checkerParts.push(
        `<rect x="${col * tile}" y="${row * tile}" width="${tile}" height="${tile}" fill="${(col + row) % 2 === 0 ? FIELD_LIGHT : FIELD_DARK}"/>`,
      );
    }
  }

  // White plazas: 3.5 x 3.5 tiles under each side tower and 4.5 x 4.5 tiles
  // under each main tower.
  const plaza = (x: number, y: number, half: number): string =>
    `<rect x="${x - half - 2}" y="${y - half - 2}" width="${half * 2 + 4}" height="${half * 2 + 4}" rx="6" fill="${ROAD_EDGE}"/>` +
    `<rect x="${x - half}" y="${y - half}" width="${half * 2}" height="${half * 2}" rx="4" fill="${ROAD}"/>`;
  const plazas: string[] = [];
  for (const team of ['enemy', 'player'] as Team[]) {
    for (const lane of ['left', 'right'] as const) {
      const pos = ARENA.towerPositions[team][lane];
      plazas.push(plaza(pos.x, pos.y, ARENA.sideRoadHalf));
    }
    const main = ARENA.towerPositions[team].main;
    plazas.push(plaza(main.x, main.y, ARENA.mainRoadHalf));
  }

  // Roads follow the same lane route the units walk.
  const roads = (['left', 'right'] as const).map((lane) => {
    const points = laneRoutePath(lane)
      .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
      .join(' ');
    return `
      <polyline points="${points}" fill="none" stroke="${ROAD_EDGE}" stroke-opacity=".8" stroke-width="46" stroke-linejoin="round" stroke-linecap="round"/>
      <polyline points="${points}" fill="none" stroke="${ROAD}" stroke-width="38" stroke-linejoin="round" stroke-linecap="round"/>`;
  });

  // Even dark blue tile grid: one thin line per tile.
  const gridParts: string[] = [];
  for (let col = 0; col <= ARENA.cols; col += 1) {
    const x = col * tile;
    gridParts.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${GRID_LINE}" stroke-opacity="0.22" stroke-width="1.2"/>`,
    );
  }
  for (let row = 0; row <= ARENA.rows; row += 1) {
    const y = row * tile;
    gridParts.push(
      `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${GRID_LINE}" stroke-opacity="0.22" stroke-width="1.2"/>`,
    );
  }

  // Bridges: the only safe crossings, centered on columns 3.5 and 14.5.
  // Each bridge is 1.5 tiles wide and 2 tiles tall, so it spans the river exactly.
  const bridges = ARENA.bridges
    .map((bridge) => {
      const hw = ARENA.bridgeHalfWidth;
      const x = bridge.x;
      const top = riverTop;
      const height = riverBottom - riverTop;
      return `
        <g>
          <rect x="${x - hw}" y="${top + 3}" width="${hw * 2}" height="${height}" rx="5" fill="#0b2a45" opacity=".3"/>
          <rect x="${x - hw}" y="${top}" width="${hw * 2}" height="${height}" rx="5" fill="#5b3f2c" stroke="#2f1d12" stroke-width="2"/>
          <rect x="${x - hw + 3}" y="${top + 2}" width="${hw * 2 - 6}" height="${height - 4}" rx="3" fill="#8a6244"/>
          ${Array.from({ length: 7 }, (_, i) => {
            const y = top + 8 + i * 8;
            return `<line x1="${x - hw + 4}" y1="${y}" x2="${x + hw - 4}" y2="${y}" stroke="#3a2417" stroke-opacity=".5" stroke-width="1.2"/>`;
          }).join('')}
          <rect x="${x - hw}" y="${top + 1}" width="3" height="${height - 2}" rx="1.5" fill="#3a2417"/>
          <rect x="${x + hw - 3}" y="${top + 1}" width="3" height="${height - 2}" rx="1.5" fill="#3a2417"/>
        </g>`;
    })
    .join('');

  // Small rocks block the grid corners, the riverside corners and both back
  // rows behind the main towers.
  const rocks = ARENA.rocks.map((rock) => mapRock(rock.x, rock.y)).join('');

  // Towers: side towers are 3 x 3, main tower assets are 4 x 4, 1 tile from the
  // edge. Each side tower stands over a 3.5 x 3.5 tile plaza and each main
  // tower over a 4.5 x 4.5 tile plaza.
  const sideHalf = TOWERS.side.visualRadius;
  const mainHalf = TOWERS.main.visualRadius;
  const towers: string[] = [];
  for (const team of ['enemy', 'player'] as Team[]) {
    const tp = ARENA.towerPositions[team];
    towers.push(mapTower(tp.left.x, tp.left.y, sideHalf, team, false));
    towers.push(mapTower(tp.right.x, tp.right.y, sideHalf, team, false));
    towers.push(mapTower(tp.main.x, tp.main.y, mainHalf, team, true));
  }

  // River banks and slow waves.
  const waveY = (offset: number): string => {
    const y = riverTop + offset;
    let d = `M0 ${y}`;
    for (let x = 0; x + 48 <= W; x += 48) {
      d += ` Q ${x + 24} ${y - 4} ${x + 48} ${y}`;
    }
    return `<path d="${d}" fill="none" stroke="#cdeeff" stroke-opacity=".3" stroke-width="1.8"/>`;
  };

  return `
  <svg class="arena-map" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Arena map: light blue and slightly darker blue checkerboard 18 by 32 tile field with even dark blue grid lines. Your blue towers are at the bottom and Vex's red towers are at the top. Each side has one 4 by 4 main tower and two 3 by 3 side towers on the lanes. A river crosses the middle with two 1.5 tile wide bridges at the left and right lanes. Small rocks block the four grid corners, the four corners next to the river and the rows behind both main towers, leaving 6 tiles open right behind each main tower. A white road runs from the second tile row of each main tower to a 3.5 by 3.5 tile plaza under each side tower and on to the bridge and the other side, with a 4.5 by 4.5 tile plaza under each main tower.">
    <g>${checkerParts.join('')}</g>
    <g>${plazas.join('')}</g>
    <g>${roads.join('')}</g>
    <g>${gridParts.join('')}</g>
    <rect x="0" y="${riverTop}" width="${W}" height="${riverBottom - riverTop}" fill="${WATER}"/>
    <rect x="0" y="${riverTop}" width="${W}" height="12" fill="#2a80b8" opacity=".7"/>
    <rect x="0" y="${riverTop + 40}" width="${W}" height="12" fill="#155a87" opacity=".6"/>
    ${waveY(12)}
    ${waveY(30)}
    <rect x="0" y="${riverTop - 5}" width="${W}" height="5" fill="#0f3e63"/>
    <rect x="0" y="${riverBottom}" width="${W}" height="5" fill="#0f3e63"/>
    <line x1="0" y1="${riverTop}" x2="${W}" y2="${riverTop}" stroke="#0b2a45" stroke-width="1.6"/>
    <line x1="0" y1="${riverBottom}" x2="${W}" y2="${riverBottom}" stroke="#0b2a45" stroke-width="1.6"/>
    ${bridges}
    ${rocks}
    ${towers.join('')}
  </svg>
  `;
}
