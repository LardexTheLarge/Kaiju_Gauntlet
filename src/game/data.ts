/**
 * Kaiju Gauntlet — single source of truth for card numbers, arena geometry,
 * Energy, match timings, towers and the demo opponent.
 * Drawing and UI code must read from here instead of hard-coding card values.
 *
 * The arena is a grid of 18 columns by 32 rows (the same tile count as
 * Clash Royale). All distances are given in tiles and converted to arena
 * pixels with TILE. UI stat lines show distances back in tiles.
 */

export type Team = 'player' | 'enemy';
export type CardType = 'unit' | 'offense' | 'support' | 'building';
export type UnitKind = 'hatchling' | 'calf' | 'sniper' | 'brute';
export type CardId =
  | 'ember-hatchling'
  | 'ironhide-calf'
  | 'spore-sniper'
  | 'shellback-brute'
  | 'meteor-call'
  | 'rift-toss'
  | 'mending-spring'
  | 'decoy-totem';

export interface UnitConfig {
  kind: UnitKind;
  health: number;
  damage: number;
  hitSpeed: number;
  /** Gap in arena pixels kept between the unit edge and its target edge. */
  range: number;
  /** Movement speed in arena pixels per second. */
  speed: number;
  /** Asset radius in arena pixels, used to draw the unit. */
  visualRadius: number;
  /**
   * Body (hit box) radius in arena pixels. It is smaller than visualRadius, so
   * the card art overlaps a little on the sides when two bodies touch.
   */
  radius: number;
  /**
   * Body mass. In a collision the lighter body moves more; a heavy unit pushes
   * lighter bodies out of a choke point such as a bridge.
   */
  mass: number;
  /** Center distance at which this unit notices enemy units. */
  aggroRange: number;
  targets: 'groundAndTowers' | 'buildingsAndTowers';
  moveLabel: string;
}

export type SpellConfig =
  | {
      kind: 'meteor';
      radius: number;
      damage: number;
      towerMultiplier: number;
      delay: number;
    }
  | {
      kind: 'rift';
      radius: number;
      damage: number;
      towerMultiplier: number;
      delay: number;
      spawnCardId: CardId;
    }
  | {
      kind: 'mending';
      radius: number;
      healPerSecond: number;
      duration: number;
    };

export interface BuildingConfig {
  health: number;
  lifetime: number;
  /** Distraction range in tiles: enemy units closer to this building than to
   * their current target are pulled onto the building. */
  distractionRange: number;
  radius: number;
}

export interface CardDefinition {
  id: CardId;
  name: string;
  type: CardType;
  cost: number;
  /** Unique card color, used on card faces and on the battlefield. */
  color: string;
  /** Text color with strong contrast on the card color. */
  ink: string;
  description: string;
  unit?: UnitConfig;
  spell?: SpellConfig;
  building?: BuildingConfig;
}

/** Arena pixels per tile. */
export const TILE = 32;

/** Unit hit box (body) radius as a share of the unit asset radius. */
export const UNIT_HITBOX_SCALE = 0.7;

/** Seconds a unit's attack animation (attackFlash) lasts. */
export const UNIT_ATTACK_FLASH = 0.22;

export const GRID = {
  cols: 18,
  rows: 32,
  tile: TILE,
} as const;

const GRID_W = GRID.cols * TILE; // 576
const GRID_H = GRID.rows * TILE; // 1024

/** Converts a distance in tiles to arena pixels. */
function tiles(count: number): number {
  return count * TILE;
}

/** Shows an arena-pixel distance back in tiles for UI stat lines. */
export function formatTiles(pixels: number): string {
  const value = pixels / TILE;
  const text = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, '');
  return `${text} tile${value === 1 ? '' : 's'}`;
}

/** Columns that hold a back-row rock: the 6 tiles behind each main tower (columns 6-11) stay open. */
const BACK_ROW_ROCK_COLS = [1, 2, 3, 4, 5, 12, 13, 14, 15, 16] as const;

export const ARENA = {
  width: GRID_W,
  height: GRID_H,
  cols: GRID.cols,
  rows: GRID.rows,
  tile: TILE,
  /** Units with an edge-to-edge range of at least this distance are ranged attackers. */
  rangedAttackMin: tiles(1.5),
  bounds: {
    left: tiles(0.5),
    right: GRID_W - tiles(0.5),
    top: tiles(0.5),
    bottom: GRID_H - tiles(0.5),
  },
  /** River band: rows 15 and 16 (two tiles tall). */
  riverTop: tiles(15),
  riverBottom: tiles(17),
  /** Half width of a bridge deck: the bridge is 1.5 tiles wide (2 tiles tall). */
  bridgeHalfWidth: tiles(0.75),
  /** Gap between the river edge and the point where a unit lines up for a bridge. */
  bankInset: tiles(0.25),
  /** Two bridges, far apart near the left and right sides (columns 3.5 and 14.5). */
  bridges: [
    { id: 'left', x: tiles(3.5) },
    { id: 'right', x: tiles(14.5) },
  ],
  /** Distance kept from the river when placing units or buildings. */
  deployRiverPadding: tiles(0.25),
  /** After a side tower falls, the open enemy area reaches only this far from the river. */
  openDeployDepth: tiles(4),
  /** Extra inset used when a Rift Toss spawn must be moved onto ground. */
  riftGroundInset: tiles(0.375),
  /**
   * Half-size of the white lane plaza square (3.5 x 3.5 tiles) painted under
   * each side tower. The plaza stays painted after the tower falls.
   */
  sideRoadHalf: tiles(1.75),
  /**
   * Half-size of the white lane plaza square (4.5 x 4.5 tiles) painted under
   * each main tower. The plaza stays painted after the tower falls.
   */
  mainRoadHalf: tiles(2.25),
  /**
   * Centers of the small rocks: four on the grid corners, four on the riverside
   * corners (left and right edge, just next to the river) and twenty on the
   * back rows (row 0 behind the enemy main tower and row 31 behind the player
   * main tower). Columns 6-11 on each back row stay open, so 6 tiles right
   * behind every main tower can hold a unit.
   */
  rocks: [
    { x: tiles(0.5), y: tiles(0.5) },
    { x: GRID_W - tiles(0.5), y: tiles(0.5) },
    { x: tiles(0.5), y: GRID_H - tiles(0.5) },
    { x: GRID_W - tiles(0.5), y: GRID_H - tiles(0.5) },
    // Riverside corners: enemy side (row 14) and player side (row 17).
    { x: tiles(0.5), y: tiles(14.5) },
    { x: GRID_W - tiles(0.5), y: tiles(14.5) },
    { x: tiles(0.5), y: tiles(17.5) },
    { x: GRID_W - tiles(0.5), y: tiles(17.5) },
    // Back rows behind both main towers.
    ...BACK_ROW_ROCK_COLS.map((col) => ({ x: tiles(col + 0.5), y: tiles(0.5) })),
    ...BACK_ROW_ROCK_COLS.map((col) => ({ x: tiles(col + 0.5), y: GRID_H - tiles(0.5) })),
  ],
  /** Half-size of a rock body. */
  rockHalf: tiles(0.42),
  /** Edge-to-edge gap at which a unit right next to an enemy unit switches to it. */
  closeCombatGap: tiles(0.75),
  /**
   * Side towers are 3 x 3 tiles, line up with the bridges (columns 3.5 and
   * 14.5) and stay 2 tiles from the left and right edges (columns 2-4 and
   * 13-15). They sit on rows 5-7 (enemy) and 24-26 (player): 7 tiles clear of
   * the river, so their 6.5 tile range cannot reach the bridge, and their
   * asset edge touches the main tower. Main towers are 4 x 4 assets on column
   * 9: rows 1-4 (enemy) and 27-30 (player), 1 tile away from the top and
   * bottom edges. The main tower hit box is 3.5 x 3.5 tiles while the asset
   * stays 4 x 4 tiles.
   */
  towerPositions: {
    player: {
      left: { x: tiles(3.5), y: tiles(25.5) },
      right: { x: tiles(14.5), y: tiles(25.5) },
      main: { x: tiles(9), y: tiles(29) },
    },
    enemy: {
      left: { x: tiles(3.5), y: tiles(6.5) },
      right: { x: tiles(14.5), y: tiles(6.5) },
      main: { x: tiles(9), y: tiles(3) },
    },
  },
} as const;

export type TowerSlot = 'left' | 'right' | 'main';

export const TOWERS = {
  side: {
    name: 'Side Tower',
    health: 2000,
    damage: 58,
    hitSpeed: 1.6,
    range: tiles(6.5),
    /** Square footprint in tiles. */
    sizeTiles: 3,
    /** Half of the 3 x 3 footprint: the tower hit box. */
    radius: tiles(1.5),
    /** Half of the 3 x 3 asset: used to draw the tower and its health bar. */
    visualRadius: tiles(1.5),
  },
  main: {
    name: 'Main Tower',
    health: 3000,
    damage: 42,
    hitSpeed: 2,
    range: tiles(6),
    /** Square hit box footprint in tiles (smaller than the 4 x 4 asset). */
    sizeTiles: 3.5,
    /** Half of the 3.5 x 3.5 hit box. */
    radius: tiles(1.75),
    /** Half of the 4 x 4 asset: used to draw the tower and its health bar. */
    visualRadius: tiles(2),
  },
} as const;

export const ENERGY = {
  start: 5,
  max: 10,
  secondsPerPoint: 2.8,
} as const;

export const MATCH = {
  regularDuration: 180,
  /** When regular time falls to this value, Energy gain doubles. */
  surgeAtRemaining: 120,
  overtimeDuration: 60,
  surgeMultiplier: 2,
  overtimeMultiplier: 3,
  deckSize: 8,
  handSize: 4,
  cycleSize: 4,
} as const;

export const OPPONENT = {
  id: 'vex',
  name: 'Vex, the Cinder Maw',
  shortName: 'Vex',
  title: 'Challenger of the Gauntlet',
} as const;

export const AI_TUNING = {
  initialThinkDelay: 1.1,
  thinkMin: 0.75,
  thinkMax: 1.25,
  idleRetry: 0.2,
  surgeSpeedUp: 1.12,
  overtimeSpeedUp: 1.35,
  retreatHealthRatio: 0.72,
  mendingMinAllies: 2,
  meteorSurgeEnergy: 8.4,
  riftAttackEnergy: 7.4,
  riftDefenseMinTargets: 2,
} as const;

export const CARD_TYPE_LABEL: Record<CardType, string> = {
  unit: 'Unit',
  offense: 'Offense',
  support: 'Support',
  building: 'Building',
};

export const CARDS: CardDefinition[] = [
  {
    id: 'ember-hatchling',
    name: 'Ember Hatchling',
    type: 'unit',
    cost: 2,
    color: '#FF8A4C',
    ink: '#2A1104',
    description: 'Fast melee fighter. Low health, medium damage.',
    unit: {
      kind: 'hatchling',
      health: 420,
      damage: 72,
      hitSpeed: 1.35,
      range: tiles(0.3),
      speed: tiles(1.7),
      visualRadius: tiles(0.55),
      radius: tiles(0.55 * UNIT_HITBOX_SCALE),
      mass: 1,
      aggroRange: tiles(5.5),
      targets: 'groundAndTowers',
      moveLabel: 'Fast',
    },
  },
  {
    id: 'ironhide-calf',
    name: 'Ironhide Calf',
    type: 'unit',
    cost: 3,
    color: '#38BDF8',
    ink: '#042130',
    description: 'Sturdy all-rounder. Medium health, damage and speed.',
    unit: {
      kind: 'calf',
      health: 860,
      damage: 96,
      hitSpeed: 1.7,
      range: tiles(0.35),
      speed: tiles(1.1),
      visualRadius: tiles(0.7),
      radius: tiles(0.7 * UNIT_HITBOX_SCALE),
      mass: 2.2,
      aggroRange: tiles(5.5),
      targets: 'groundAndTowers',
      moveLabel: 'Medium',
    },
  },
  {
    id: 'spore-sniper',
    name: 'Spore Sniper',
    type: 'unit',
    cost: 3,
    color: '#A78BFA',
    ink: '#180B2E',
    description: 'Ranged attacker with long reach. Low health.',
    unit: {
      kind: 'sniper',
      health: 390,
      damage: 88,
      hitSpeed: 2,
      range: tiles(3.25),
      speed: tiles(0.95),
      visualRadius: tiles(0.6),
      radius: tiles(0.6 * UNIT_HITBOX_SCALE),
      mass: 1.2,
      aggroRange: tiles(5.5),
      targets: 'groundAndTowers',
      moveLabel: 'Medium',
    },
  },
  {
    id: 'shellback-brute',
    name: 'Shellback Brute',
    type: 'unit',
    cost: 4,
    color: '#F5C518',
    ink: '#2B2102',
    description: 'Slow tank. Attacks towers and buildings only.',
    unit: {
      kind: 'brute',
      health: 1900,
      damage: 115,
      hitSpeed: 2.6,
      range: tiles(0.4),
      speed: tiles(0.6),
      visualRadius: tiles(0.85),
      radius: tiles(0.85 * UNIT_HITBOX_SCALE),
      mass: 7,
      aggroRange: tiles(5.5),
      targets: 'buildingsAndTowers',
      moveLabel: 'Slow',
    },
  },
  {
    id: 'meteor-call',
    name: 'Meteor Call',
    type: 'offense',
    cost: 4,
    color: '#D92D3A',
    ink: '#FFF5F2',
    description: 'Big circle damage after a short delay. Weak vs towers.',
    spell: {
      kind: 'meteor',
      radius: tiles(2.5),
      damage: 540,
      towerMultiplier: 0.35,
      delay: 1.4,
    },
  },
  {
    id: 'rift-toss',
    name: 'Rift Toss',
    type: 'offense',
    cost: 3,
    color: '#B4234F',
    ink: '#FFF0F4',
    description: 'Small circle damage. Drops one Ember Hatchling.',
    spell: {
      kind: 'rift',
      radius: tiles(2),
      damage: 130,
      towerMultiplier: 0.5,
      delay: 0.8,
      spawnCardId: 'ember-hatchling',
    },
  },
  {
    id: 'mending-spring',
    name: 'Mending Spring',
    type: 'support',
    cost: 3,
    color: '#2FBF71',
    ink: '#042417',
    description: 'Heals friendly units inside. Does not heal towers.',
    spell: {
      kind: 'mending',
      radius: tiles(3),
      healPerSecond: 85,
      duration: 6,
    },
  },
  {
    id: 'decoy-totem',
    name: 'Decoy Totem',
    type: 'building',
    cost: 3,
    color: '#A3E635',
    ink: '#172304',
    description: 'Draws closer enemies in its distraction range onto itself. No attack.',
    building: {
      health: 720,
      lifetime: 15,
      distractionRange: tiles(6),
      radius: tiles(0.75),
    },
  },
];

export const CARDS_BY_ID: Record<CardId, CardDefinition> = Object.fromEntries(
  CARDS.map((card) => [card.id, card]),
) as Record<CardId, CardDefinition>;

export function isCardId(value: unknown): value is CardId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CARDS_BY_ID, value);
}

export function getCard(id: CardId): CardDefinition {
  return CARDS_BY_ID[id];
}

export const ALL_CARD_IDS: CardId[] = CARDS.map((card) => card.id);

/** A complete demo deck holds every distinct card once. */
export function isCompleteDeck(ids: readonly string[]): boolean {
  if (ids.length !== MATCH.deckSize) return false;
  const unique = new Set(ids);
  return unique.size === MATCH.deckSize && ids.every(isCardId);
}

export function formatNumber(value: number): string {
  return Number.isInteger(value) ? value.toLocaleString('en-US') : value.toFixed(1);
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function seconds(value: number): string {
  return `${Number(value.toFixed(2))} s`;
}

/** Full, detailed stats for the card info modal, derived from the numbers above. */
export function getCardStatLines(card: CardDefinition): Array<{ label: string; value: string }> {
  if (card.unit) {
    const u = card.unit;
    return [
      { label: 'Health', value: formatNumber(u.health) },
      { label: 'Damage', value: formatNumber(u.damage) },
      { label: 'Hit speed', value: seconds(u.hitSpeed) },
      { label: 'Range', value: u.range >= tiles(1.5) ? formatTiles(u.range) : 'Melee' },
      { label: 'Move speed', value: `${formatTiles(u.speed)}/s (${u.moveLabel})` },
      { label: 'Sight range', value: formatTiles(u.aggroRange) },
      {
        label: 'Targets',
        value: u.targets === 'buildingsAndTowers' ? 'Towers & buildings only' : 'Ground units & towers',
      },
    ];
  }

  if (card.spell) {
    const s = card.spell;
    if (s.kind === 'meteor') {
      return [
        { label: 'Damage', value: formatNumber(s.damage) },
        {
          label: 'Tower damage',
          value: `${percent(s.towerMultiplier)} (${formatNumber(s.damage * s.towerMultiplier)})`,
        },
        { label: 'Blast radius', value: formatTiles(s.radius) },
        { label: 'Cast delay', value: seconds(s.delay) },
        { label: 'Placement', value: 'Anywhere in the arena' },
      ];
    }
    if (s.kind === 'rift') {
      return [
        { label: 'Damage', value: formatNumber(s.damage) },
        {
          label: 'Tower damage',
          value: `${percent(s.towerMultiplier)} (${formatNumber(s.damage * s.towerMultiplier)})`,
        },
        { label: 'Blast radius', value: formatTiles(s.radius) },
        { label: 'Cast delay', value: seconds(s.delay) },
        { label: 'Spawns', value: `1 ${getCard(s.spawnCardId).name}` },
        { label: 'Placement', value: 'Anywhere in the arena' },
      ];
    }
    return [
      { label: 'Healing', value: `${s.healPerSecond} / sec` },
      { label: 'Duration', value: seconds(s.duration) },
      { label: 'Radius', value: formatTiles(s.radius) },
      { label: 'Targets', value: 'Friendly units only' },
      { label: 'Stacking', value: 'Does not stack' },
      { label: 'Placement', value: 'Anywhere in the arena' },
    ];
  }

  if (card.building) {
    const b = card.building;
    return [
      { label: 'Health', value: formatNumber(b.health) },
      { label: 'Lifetime', value: seconds(b.lifetime) },
      { label: 'Distraction range', value: formatTiles(b.distractionRange) },
      { label: 'Footprint', value: formatTiles(b.radius) },
      { label: 'Attack', value: 'None' },
      { label: 'Placement', value: 'Your half of the arena' },
    ];
  }

  return [];
}

/** A short set of stats for the small hover panel on a card. */
export function getCardQuickStats(card: CardDefinition): Array<{ label: string; value: string }> {
  if (card.unit) {
    return [
      { label: 'Health', value: formatNumber(card.unit.health) },
      { label: 'Damage', value: formatNumber(card.unit.damage) },
      { label: 'Speed', value: card.unit.moveLabel },
    ];
  }
  if (card.spell) {
    const s = card.spell;
    if (s.kind === 'mending') {
      return [
        { label: 'Heal', value: `${s.healPerSecond}/s` },
        { label: 'Time', value: seconds(s.duration) },
        { label: 'Radius', value: formatTiles(s.radius) },
      ];
    }
    return [
      { label: 'Damage', value: formatNumber(s.damage) },
      { label: 'Blast', value: formatTiles(s.radius) },
      { label: 'Delay', value: seconds(s.delay) },
    ];
  }
  if (card.building) {
    return [
      { label: 'Health', value: formatNumber(card.building.health) },
      { label: 'Lifetime', value: seconds(card.building.lifetime) },
      { label: 'Distraction range', value: formatTiles(card.building.distractionRange) },
    ];
  }
  return [];
}

/** Stats for the tower area on the Deck tab. */
export function getTowerStatLines(kind: 'side' | 'main'): Array<{ label: string; value: string }> {
  const t = TOWERS[kind];
  const lines = [
    { label: 'Health', value: formatNumber(t.health) },
    { label: 'Damage', value: formatNumber(t.damage) },
    { label: 'Hit speed', value: seconds(t.hitSpeed) },
    { label: 'Range', value: formatTiles(t.range) },
    { label: 'Footprint', value: `${t.sizeTiles} × ${t.sizeTiles} tiles` },
  ];
  if (kind === 'main') {
    lines.push({ label: 'Awakens', value: 'When damaged' });
  }
  return lines;
}

export function getUnitConfig(card: CardDefinition): UnitConfig {
  if (!card.unit) {
    throw new Error(`${card.name} is not a unit card.`);
  }
  return card.unit;
}

export function isSpellCard(card: CardDefinition): boolean {
  return Boolean(card.spell);
}

export function isBuildingCard(card: CardDefinition): boolean {
  return Boolean(card.building);
}
