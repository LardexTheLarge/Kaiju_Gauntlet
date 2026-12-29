import { ARENA, type Team } from './data';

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
