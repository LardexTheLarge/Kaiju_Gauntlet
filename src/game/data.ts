/**
 * Kaiju Gauntlet — single source of truth for card numbers, arena geometry,
 * Energy, match timings, towers and the demo opponent.
 * Drawing and UI code must read from here instead of hard-coding card values.
 */

export type Team = 'player' | 'enemy';
export type CardType = 'unit' | 'offense' | 'support';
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
  /** Gap in pixels kept between the unit edge and its target edge. */
  range: number;
  /** Movement speed in arena pixels per second. */
  speed: number;
  radius: number;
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
  tauntRadius: number;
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

export const ARENA = {
  width: 1000,
  height: 620,
  bounds: { left: 26, right: 974, top: 26, bottom: 594 },
  riverTop: 280,
  riverBottom: 330,
  bridgeHalfWidth: 58,
  /** Gap between the river edge and the point where a unit lines up for a bridge. */
  bankInset: 8,
  bridges: [
    { id: 'left', x: 236 },
    { id: 'right', x: 764 },
  ],
  /** Distance kept from the river when placing units or buildings. */
  deployRiverPadding: 16,
  /** Extra inset used when a Rift Toss spawn must be moved onto ground. */
  riftGroundInset: 12,
  towerPositions: {
    player: {
      left: { x: 236, y: 416 },
      right: { x: 764, y: 416 },
      main: { x: 500, y: 520 },
    },
    enemy: {
      left: { x: 236, y: 204 },
      right: { x: 764, y: 204 },
      main: { x: 500, y: 120 },
    },
  },
} as const;

export type TowerSlot = 'left' | 'right' | 'main';

export const TOWERS = {
  side: {
    name: 'Side Tower',
    health: 2000,
    damage: 58,
    hitSpeed: 0.85,
    range: 178,
    radius: 36,
  },
  main: {
    name: 'Main Tower',
    health: 3000,
    damage: 42,
    hitSpeed: 1,
    range: 190,
    radius: 46,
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
};

export const CARD_TYPE_HINT: Record<CardType, string> = {
  unit: 'Fights on the field',
  offense: 'Damages a target area',
  support: 'Helps your units',
};

export const CARDS: CardDefinition[] = [
  {
    id: 'ember-hatchling',
    name: 'Ember Hatchling',
    type: 'unit',
    cost: 2,
    color: '#FF8A4C',
    ink: '#2A1104',
    description:
      'Fast, small melee fighter. Low health, medium damage. Attacks ground units, buildings, and towers.',
    unit: {
      kind: 'hatchling',
      health: 420,
      damage: 72,
      hitSpeed: 0.85,
      range: 16,
      speed: 170,
      radius: 18,
      aggroRange: 150,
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
    description:
      'A sturdy all-rounder. Medium health, medium damage, medium speed. Attacks ground units, buildings, and towers.',
    unit: {
      kind: 'calf',
      health: 860,
      damage: 96,
      hitSpeed: 1.1,
      range: 18,
      speed: 105,
      radius: 23,
      aggroRange: 155,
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
    description:
      'Ranged attacker. Low health, medium damage, and a long reach. Attacks ground units, buildings, and towers.',
    unit: {
      kind: 'sniper',
      health: 390,
      damage: 88,
      hitSpeed: 1.2,
      range: 120,
      speed: 92,
      radius: 20,
      aggroRange: 180,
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
    description:
      'Slow tank with high health and low damage. Attacks towers and buildings only. Always walks to an enemy Decoy Totem when one is on the field.',
    unit: {
      kind: 'brute',
      health: 1900,
      damage: 115,
      hitSpeed: 1.5,
      range: 20,
      speed: 62,
      radius: 28,
      aggroRange: 0,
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
    description:
      'Call a meteor onto any spot after a short delay. It deals big damage in a small circle, but less damage to towers.',
    spell: {
      kind: 'meteor',
      radius: 84,
      damage: 540,
      towerMultiplier: 0.35,
      delay: 0.9,
    },
  },
  {
    id: 'rift-toss',
    name: 'Rift Toss',
    type: 'offense',
    cost: 3,
    color: '#B4234F',
    ink: '#FFF0F4',
    description:
      'Open a rift on any spot. It deals small damage in a small circle and drops one Ember Hatchling there.',
    spell: {
      kind: 'rift',
      radius: 70,
      damage: 130,
      towerMultiplier: 0.5,
      delay: 0.45,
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
    description:
      'Place a healing circle on any spot. Friendly units inside heal every second, but towers are not healed. Multiple springs do not stack.',
    spell: {
      kind: 'mending',
      radius: 92,
      healPerSecond: 85,
      duration: 5,
    },
  },
  {
    id: 'decoy-totem',
    name: 'Decoy Totem',
    type: 'support',
    cost: 3,
    color: '#A3E635',
    ink: '#172304',
    description:
      'Place a totem on your half of the arena. It cannot attack, but nearby enemy units turn to attack it. Shellback Brutes always walk to it.',
    building: {
      health: 720,
      lifetime: 15,
      tauntRadius: 270,
      radius: 22,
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

/** Human-readable stats for the card inspector, derived from the numbers above. */
export function getCardStatLines(card: CardDefinition): Array<{ label: string; value: string }> {
  if (card.unit) {
    const u = card.unit;
    return [
      { label: 'Health', value: formatNumber(u.health) },
      { label: 'Damage', value: formatNumber(u.damage) },
      { label: 'Hit speed', value: `${u.hitSpeed.toFixed(2).replace(/0$/, '')} s` },
      { label: 'Range', value: u.range >= 60 ? `${u.range} px` : 'Melee' },
      { label: 'Move speed', value: u.moveLabel },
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
        { label: 'Blast radius', value: `${s.radius} px` },
        { label: 'Cast delay', value: `${s.delay} s` },
        { label: 'Placement', value: 'Anywhere on the arena' },
      ];
    }
    if (s.kind === 'rift') {
      return [
        { label: 'Damage', value: formatNumber(s.damage) },
        {
          label: 'Tower damage',
          value: `${percent(s.towerMultiplier)} (${formatNumber(s.damage * s.towerMultiplier)})`,
        },
        { label: 'Blast radius', value: `${s.radius} px` },
        { label: 'Cast delay', value: `${s.delay} s` },
        { label: 'Spawns', value: `1 ${getCard(s.spawnCardId).name}` },
        { label: 'Placement', value: 'Anywhere on the arena' },
      ];
    }
    return [
      { label: 'Healing', value: `${s.healPerSecond} / sec` },
      { label: 'Duration', value: `${s.duration} s` },
      { label: 'Radius', value: `${s.radius} px` },
      { label: 'Targets', value: 'Friendly units only' },
      { label: 'Stacking', value: 'Does not stack' },
      { label: 'Placement', value: 'Anywhere on the arena' },
    ];
  }

  if (card.building) {
    const b = card.building;
    return [
      { label: 'Health', value: formatNumber(b.health) },
      { label: 'Lifetime', value: `${b.lifetime} s` },
      { label: 'Taunt radius', value: `${b.tauntRadius} px` },
      { label: 'Footprint', value: `${b.radius} px` },
      { label: 'Attack', value: 'None' },
      { label: 'Placement', value: 'Your half of the arena' },
    ];
  }

  return [];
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
