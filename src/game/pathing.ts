import { ARENA, TOWERS, type Team } from './data';

export interface Point {
  x: number;
  y: number;
}

export type ArenaHalf = 'top' | 'bottom' | 'water';
export type Bridge = (typeof ARENA.bridges)[number];

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function halfOfTeam(team: Team): 'bottom' | 'top' {
  return team === 'player' ? 'bottom' : 'top';
}

export function arenaHalfAt(y: number): ArenaHalf {
  if (y < ARENA.riverTop) return 'top';
  if (y > ARENA.riverBottom) return 'bottom';
  return 'water';
}

export function nearestBridge(x: number): Bridge {
  let best: Bridge = ARENA.bridges[0];
  for (const bridge of ARENA.bridges) {
    if (Math.abs(x - bridge.x) < Math.abs(x - best.x)) best = bridge;
  }
  return best;
}

/**
 * Picks the bridge that gives the shortest total horizontal walk for a unit
 * that must cross the river.
 */
export function bestBridgeFor(fromX: number, toX: number): Bridge {
  let best: Bridge = ARENA.bridges[0];
  let bestCost = Number.POSITIVE_INFINITY;
  for (const bridge of ARENA.bridges) {
    const cost = Math.abs(fromX - bridge.x) + Math.abs(toX - bridge.x);
    if (cost < bestCost) {
      bestCost = cost;
      best = bridge;
    }
  }
  return best;
}

function bankEntryY(half: 'top' | 'bottom'): number {
  return half === 'top' ? ARENA.riverTop - ARENA.bankInset : ARENA.riverBottom + ARENA.bankInset;
}

/**
 * Returns the next point a ground unit should walk toward so that it never
 * enters the river outside a bridge. The final target is returned directly
 * when both the unit and its target are on the same side of the river.
 */
export function nextWaypoint(pos: Point, target: Point, laneBridge?: Bridge): Point {
  const fromHalf = arenaHalfAt(pos.y);
  const goalHalf = arenaHalfAt(target.y);

  // Standing on a bridge or in the water band: leave along a bridge.
  if (fromHalf === 'water') {
    if (goalHalf === 'water') {
      const bridge = nearestBridge(target.x);
      return { x: bridge.x, y: target.y };
    }
    const bridge = nearestBridge(pos.x);
    return { x: bridge.x, y: bankEntryY(goalHalf) };
  }

  // Target is on a bridge: approach from our bank, aligned with that bridge.
  if (goalHalf === 'water') {
    const bridge = nearestBridge(target.x);
    const entryY = bankEntryY(fromHalf);
    if (Math.abs(pos.x - bridge.x) > 3 || Math.abs(pos.y - entryY) > 3) {
      return { x: bridge.x, y: entryY };
    }
    return { x: bridge.x, y: target.y };
  }

  // Same half of the arena: walk straight to the target.
  if (fromHalf === goalHalf) {
    return { x: target.x, y: target.y };
  }

  // Opposite halves: line up with the chosen bridge, cross it, then walk on.
  // A unit that marches down its own lane passes laneBridge to keep its lane.
  const bridge = laneBridge ?? bestBridgeFor(pos.x, target.x);
  const entryY = bankEntryY(fromHalf);
  const exitY = bankEntryY(goalHalf);
  if (Math.abs(pos.x - bridge.x) > 3.5) {
    return { x: bridge.x, y: entryY };
  }
  // Once aligned, do not step back to the entry line after crossing it.
  const crossedEntryLine =
    fromHalf === 'bottom' ? pos.y <= entryY + 0.75 : pos.y >= entryY - 0.75;
  return { x: bridge.x, y: crossedEntryLine ? exitY : entryY };
}

/** True when a ground entity is inside the water band but not on a bridge deck. */
export function isInWaterOffBridge(x: number, y: number, clearance = 0): boolean {
  if (arenaHalfAt(y) !== 'water') return false;
  return !ARENA.bridges.some((bridge) => Math.abs(x - bridge.x) <= ARENA.bridgeHalfWidth - clearance);
}

/**
 * Clamps a point into the playable area. If the point lands in the river
 * outside a bridge, it moves to the nearest bank so ground units never spawn
 * in water.
 */
export function toPlayableGround(x: number, y: number, clearance = 0): Point {
  const b = ARENA.bounds;
  const px = clamp(x, b.left + clearance, b.right - clearance);
  const py = clamp(y, b.top + clearance, b.bottom - clearance);
  if (isInWaterOffBridge(px, py, clearance)) {
    const nearTop = py < (ARENA.riverTop + ARENA.riverBottom) / 2;
    return {
      x: px,
      y: nearTop ? ARENA.riverTop - ARENA.riftGroundInset : ARENA.riverBottom + ARENA.riftGroundInset,
    };
  }
  return { x: px, y: py };
}

// ---------------------------------------------------------------------------
// Lane roads: a 90 degree path that wraps around the tower edge tiles
// ---------------------------------------------------------------------------

export type LaneSide = 'left' | 'right';

/**
 * Forward lane route in pixels from the player main tower to the enemy main
 * tower. The road turns 90 degrees where the side tower center column meets
 * the main tower center row, and otherwise wraps around the outer edge tiles
 * of the side towers. A destroyed side tower removes its wrap-around, so the
 * road (and the units) can cut straight through the fallen tower's spot.
 */
export function laneRoutePath(
  lane: LaneSide,
  ownTowerAlive: boolean,
  enemyTowerAlive: boolean,
): Point[] {
  // The wrap runs one full tile outside the tower edge tiles so the largest
  // unit body (Shellback Brute, radius 0.85 tile) clears the tower footprint.
  const wrap = ARENA.tile;
  const laneX = lane === 'left' ? ARENA.bridges[0].x : ARENA.bridges[1].x;
  const sideHalf = TOWERS.side.radius;
  const mainHalf = TOWERS.main.radius;
  const outerX = lane === 'left' ? laneX - sideHalf - wrap : laneX + sideHalf + wrap;
  const playerMain = ARENA.towerPositions.player.main;
  const enemyMain = ARENA.towerPositions.enemy.main;
  const playerSide = ARENA.towerPositions.player[lane];
  const enemySide = ARENA.towerPositions.enemy[lane];
  const mainEdge = (mainX: number) => (lane === 'left' ? mainX - mainHalf : mainX + mainHalf);
  const playerBankY = ARENA.riverBottom + ARENA.bankInset;
  const enemyBankY = ARENA.riverTop - ARENA.bankInset;

  const points: Point[] = [];
  const add = (x: number, y: number): void => {
    points.push({ x, y });
  };

  // Leave the player main tower at its side edge, on the main tower center row.
  add(mainEdge(playerMain.x), playerMain.y);
  add(laneX, playerMain.y);
  if (ownTowerAlive) {
    // Wrap around the outer edge tiles of the player's side tower.
    add(laneX, playerSide.y + sideHalf + wrap);
    add(outerX, playerSide.y + sideHalf + wrap);
    add(outerX, playerSide.y - sideHalf - wrap);
    add(laneX, playerSide.y - sideHalf - wrap);
  } else {
    // Shortcut: straight through the fallen tower's spot.
    add(laneX, playerSide.y - sideHalf - wrap);
  }
  add(laneX, playerBankY);
  add(laneX, enemyBankY);
  if (enemyTowerAlive) {
    add(laneX, enemySide.y + sideHalf + wrap);
    add(outerX, enemySide.y + sideHalf + wrap);
    add(outerX, enemySide.y - sideHalf - wrap);
    add(laneX, enemySide.y - sideHalf - wrap);
  } else {
    // Shortcut: straight through the fallen tower's spot.
    add(laneX, enemySide.y - sideHalf - wrap);
  }
  // Final 90 degree turn on the enemy main tower center row.
  add(laneX, enemyMain.y);
  add(mainEdge(enemyMain.x), enemyMain.y);
  return points;
}

/** The lane route in travel order for a team: from its own main to the enemy main. */
export function marchRoute(
  team: Team,
  lane: LaneSide,
  ownTowerAlive: boolean,
  enemyTowerAlive: boolean,
): Point[] {
  const route = laneRoutePath(lane, ownTowerAlive, enemyTowerAlive);
  return team === 'player' ? route : route.slice().reverse();
}

export function routeLength(route: Point[]): number {
  let total = 0;
  for (let i = 1; i < route.length; i += 1) {
    total += distance(route[i - 1].x, route[i - 1].y, route[i].x, route[i].y);
  }
  return total;
}

/** Point on the route at arc-length s from the start. */
export function routePointAt(route: Point[], s: number): Point {
  let remaining = Math.max(0, s);
  for (let i = 1; i < route.length; i += 1) {
    const a = route[i - 1];
    const b = route[i];
    const len = distance(a.x, a.y, b.x, b.y);
    if (remaining <= len || i === route.length - 1) {
      const t = len <= 1e-9 ? 0 : clamp(remaining / len, 0, 1);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    remaining -= len;
  }
  return { ...route[0] };
}

/** Arc-length of the route point closest to (x, y). */
export function projectOnRoute(route: Point[], x: number, y: number): number {
  let bestS = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  let acc = 0;
  for (let i = 1; i < route.length; i += 1) {
    const a = route[i - 1];
    const b = route[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const len = Math.sqrt(len2);
    const t = len2 <= 1e-9 ? 0 : clamp(((x - a.x) * dx + (y - a.y) * dy) / len2, 0, 1);
    const d = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
    if (d < bestDist - 1e-9) {
      bestDist = d;
      bestS = acc + len * t;
    }
    acc += len;
  }
  return bestS;
}

/** First arc-length along the route that comes within reach of the point. */
export function firstReachOnRoute(
  route: Point[],
  x: number,
  y: number,
  reach: number,
): number | null {
  let acc = 0;
  for (let i = 1; i < route.length; i += 1) {
    const a = route[i - 1];
    const b = route[i];
    const len = distance(a.x, a.y, b.x, b.y);
    const steps = Math.max(1, Math.ceil(len / 8));
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t;
      if (Math.hypot(px - x, py - y) <= reach) return acc + len * t;
    }
    acc += len;
  }
  return null;
}

/** Distance from a point to the edge of an axis-aligned square body; 0 inside. */
export function distanceToSquare(
  x: number,
  y: number,
  cx: number,
  cy: number,
  half: number,
): number {
  const dx = Math.max(0, Math.abs(x - cx) - half);
  const dy = Math.max(0, Math.abs(y - cy) - half);
  return Math.hypot(dx, dy);
}

/** Sides of the opponent's half that are open for deployment. */
export interface DeploymentOpenings {
  left: boolean;
  right: boolean;
}

/** True when a point is a legal place to put a card for the given team. */
export function canPlaceCardAt(
  card: { type: 'unit' | 'offense' | 'support'; spell?: unknown; building?: unknown },
  team: Team,
  x: number,
  y: number,
  openings?: DeploymentOpenings,
): boolean {
  const b = ARENA.bounds;
  if (x < b.left || x > b.right || y < b.top || y > b.bottom) return false;

  // Offense spells (Meteor Call, Rift Toss) and Mending Spring can be placed anywhere.
  if (card.spell) return true;

  const playerOwnHalfMinY = ARENA.riverBottom + ARENA.deployRiverPadding;
  const enemyHalfMaxY = ARENA.riverTop - ARENA.deployRiverPadding;

  // Units and buildings can always go on the caster's own half.
  if (team === 'player') {
    if (y >= playerOwnHalfMinY) return true;
    if (y > enemyHalfMaxY) return false; // river band
  } else {
    if (y <= enemyHalfMaxY) return true;
    if (y < playerOwnHalfMinY) return false; // river band
  }

  // On the opponent's half, only a side whose side tower is destroyed is open.
  const side = x < ARENA.width / 2 ? 'left' : 'right';
  return Boolean(openings && openings[side]);
}

/** Center of the tile that contains an arena point (18 x 32 tile grid). */
export function snapToTile(x: number, y: number): Point {
  const col = clamp(Math.floor(x / ARENA.tile), 0, ARENA.cols - 1);
  const row = clamp(Math.floor(y / ARENA.tile), 0, ARENA.rows - 1);
  return { x: (col + 0.5) * ARENA.tile, y: (row + 0.5) * ARENA.tile };
}

/** Center point of a team's half, used for UI hints and AI positioning. */
export function teamHalfBounds(team: Team): { minY: number; maxY: number } {
  if (team === 'player') {
    return {
      minY: ARENA.riverBottom + ARENA.deployRiverPadding,
      maxY: ARENA.bounds.bottom,
    };
  }
  return {
    minY: ARENA.bounds.top,
    maxY: ARENA.riverTop - ARENA.deployRiverPadding,
  };
}
