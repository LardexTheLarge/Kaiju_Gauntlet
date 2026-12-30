import { ARENA, TOWERS, type Team } from '../game/data';
import { SIDE_RING_HALF, SIDE_RING_WIDTH, laneRoutePath } from '../game/pathing';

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

const FIELD = '#bfe3f2';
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

/** Raised 0.5 tile wide wooden ring path that wraps completely around a side tower. */
function mapRing(cx: number, cy: number): string {
  const half = SIDE_RING_HALF;
  const w = SIDE_RING_WIDTH;
  const curb = 1.6;
  const outer = half + w / 2 + curb;
  const inner = half - w / 2 - curb;
  const ring = (o: number, i: number): string =>
    `M${cx - o} ${cy - o} H${cx + o} V${cy + o} H${cx - o} Z ` +
    `M${cx - i} ${cy - i} V${cy + i} H${cx + i} V${cy - i} Z`;
  const seams: string[] = [];
  const bevel = w / 2 - 3;
  for (let t = -half + 12; t <= half - 8; t += 16) {
    seams.push(`M${cx + t} ${cy - half - bevel} V${cy - half + bevel}`);
    seams.push(`M${cx + t} ${cy + half - bevel} V${cy + half + bevel}`);
    seams.push(`M${cx - half - bevel} ${cy + t} H${cx - half + bevel}`);
    seams.push(`M${cx + half - bevel} ${cy + t} H${cx + half + bevel}`);
  }
  return `
    <g>
      <path d="${ring(outer, inner)}" fill="#0b2a45" opacity=".28" fill-rule="evenodd" transform="translate(2.5 4)"/>
      <path d="${ring(outer, inner)}" fill="#2f1d12" opacity=".95" fill-rule="evenodd"/>
      <path d="${ring(half + w / 2, half - w / 2)}" fill="#5b3f2c" fill-rule="evenodd"/>
      <path d="${ring(half + w / 2 - 1.6, half - w / 2 + 1.6)}" fill="#8a6244" fill-rule="evenodd"/>
      <path d="${seams.join(' ')}" fill="none" stroke="#3a2417" stroke-opacity=".45" stroke-width="1"/>
    </g>`;
}

/**
 * Arena preview on the battle menu. It uses the same geometry and colors as
 * the in-game arena: 18 x 32 tile grid, light blue field with dark blue grid
 * lines, river rows 15-16, two bridges at columns 3.5 and 14.5, 3 x 3 side
 * towers on the bridges 6 tiles from the river, 4 x 4 main towers 1 tile from
 * the top and bottom edges, and the 90 degree lane roads with the raised
 * 0.5 tile wooden ring paths that wrap completely around the side towers.
 */
export function arenaMapSvg(): string {
  const W = ARENA.width;
  const H = ARENA.height;
  const tile = ARENA.tile;
  const riverTop = ARENA.riverTop;
  const riverBottom = ARENA.riverBottom;

  // Roads follow the same lane route the units walk.
  const roads = (['left', 'right'] as const).map((lane) => {
    const points = laneRoutePath(lane, true, true)
      .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
      .join(' ');
    return `
      <polyline points="${points}" fill="none" stroke="${ROAD_EDGE}" stroke-opacity=".8" stroke-width="46" stroke-linejoin="round" stroke-linecap="round"/>
      <polyline points="${points}" fill="none" stroke="${ROAD}" stroke-width="38" stroke-linejoin="round" stroke-linecap="round"/>`;
  });

  // Dark blue tile grid: thin lines each tile, stronger lines every 4 tiles.
  const gridParts: string[] = [];
  for (let col = 0; col <= ARENA.cols; col += 1) {
    const x = col * tile;
    const major = col % 4 === 0;
    gridParts.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${GRID_LINE}" stroke-opacity="${major ? 0.42 : 0.24}" stroke-width="${major ? 2 : 1.2}"/>`,
    );
  }
  for (let row = 0; row <= ARENA.rows; row += 1) {
    const y = row * tile;
    const major = row % 4 === 0;
    gridParts.push(
      `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${GRID_LINE}" stroke-opacity="${major ? 0.42 : 0.24}" stroke-width="${major ? 2 : 1.2}"/>`,
    );
  }

  // Bridges: the only safe crossings, centered on columns 3.5 and 14.5.
  const bridges = ARENA.bridges
    .map((bridge) => {
      const hw = ARENA.bridgeHalfWidth;
      const x = bridge.x;
      const top = riverTop - 8;
      const height = riverBottom - riverTop + 16;
      return `
        <g>
          <rect x="${x - hw}" y="${top}" width="${hw * 2}" height="${height}" rx="8" fill="#5b3f2c" stroke="#2f1d12" stroke-width="2"/>
          <rect x="${x - hw + 5}" y="${top + 3}" width="${hw * 2 - 10}" height="${height - 6}" rx="6" fill="#8a6244"/>
          ${Array.from({ length: 9 }, (_, i) => {
            const y = top + 13 + i * 9;
            return `<line x1="${x - hw + 8}" y1="${y}" x2="${x + hw - 8}" y2="${y}" stroke="#3a2417" stroke-opacity=".5" stroke-width="1.4"/>`;
          }).join('')}
          <rect x="${x - hw + 1}" y="${top + 3}" width="6" height="${height - 6}" rx="3" fill="#3a2417"/>
          <rect x="${x + hw - 7}" y="${top + 3}" width="6" height="${height - 6}" rx="3" fill="#3a2417"/>
        </g>`;
    })
    .join('');

  // Towers: side towers are 3 x 3, main towers are 4 x 4, 1 tile from the edge.
  // Each side tower stands inside a raised wooden ring path.
  const sideHalf = TOWERS.side.radius;
  const mainHalf = TOWERS.main.radius;
  const rings: string[] = [];
  const towers: string[] = [];
  for (const team of ['enemy', 'player'] as Team[]) {
    const tp = ARENA.towerPositions[team];
    towers.push(mapTower(tp.main.x, tp.main.y, mainHalf, team, true));
    towers.push(mapTower(tp.left.x, tp.left.y, sideHalf, team, false));
    towers.push(mapTower(tp.right.x, tp.right.y, sideHalf, team, false));
    rings.push(mapRing(tp.left.x, tp.left.y));
    rings.push(mapRing(tp.right.x, tp.right.y));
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
  <svg class="arena-map" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Arena map: light blue field with a dark blue 18 by 32 tile grid. Your blue towers are at the bottom and Vex's red towers are at the top. Each side has one 4 by 4 main tower and two 3 by 3 side towers on the lanes. A river crosses the middle with two bridges at the left and right lanes. Each side tower sits inside a raised wooden ring path, and a road runs from each main tower past the side tower to the bridge and on to the other side.">
    <rect width="${W}" height="${H}" fill="${FIELD}"/>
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
    ${rings.join('')}
    ${towers.join('')}
  </svg>
  `;
}
