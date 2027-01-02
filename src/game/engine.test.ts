import { describe, expect, it } from 'vitest';
import {
  ALL_CARD_IDS,
  ARENA,
  CARDS,
  CARDS_BY_ID,
  ENERGY,
  MATCH,
  TILE,
  TOWERS,
  UNIT_HITBOX_SCALE,
  getCardStatLines,
  getTowerStatLines,
  isCompleteDeck,
  type CardId,
  type Team,
  type TowerSlot,
} from './data';
import { MatchEngine, type BattleEvent } from './engine';
import {
  arenaHalfAt,
  canPlaceCardAt,
  distanceToSquare,
  laneRoutePath,
  nextWaypoint,
} from './pathing';

const DECK: CardId[] = [...ALL_CARD_IDS];

function makeEngine(seed = 20261228, enableBot = false): MatchEngine {
  return new MatchEngine({ playerDeck: DECK, seed, enableBot });
}

function stepFor(engine: MatchEngine, seconds: number, dt = 0.05): void {
  let remaining = seconds;
  while (remaining > 1e-9 && engine.phase !== 'ended') {
    const step = Math.min(dt, remaining);
    engine.step(step);
    remaining -= step;
  }
}

function getTower(engine: MatchEngine, team: Team, slot: TowerSlot) {
  const tower = engine.towers.find((candidate) => candidate.team === team && candidate.slot === slot);
  if (!tower) throw new Error(`Missing tower ${team}-${slot}`);
  return tower;
}

function forceHand(engine: MatchEngine, team: Team, cardId: CardId, energy = 10): void {
  engine.energy[team] = energy;
  const rest = engine.hands[team].filter((id) => id !== cardId).slice(0, 3);
  while (rest.length < 3) {
    rest.push(engine.decks[team].find((id) => id !== cardId && !rest.includes(id))!);
  }
  engine.hands[team] = [cardId, ...rest];
}

describe('card data and deck rules', () => {
  it('has the 8 demo cards with matching types, costs and unique colors', () => {
    expect(CARDS).toHaveLength(8);
    expect(CARDS.filter((card) => card.type === 'unit')).toHaveLength(4);
    expect(CARDS.filter((card) => card.type === 'offense')).toHaveLength(2);
    expect(CARDS.filter((card) => card.type === 'support')).toHaveLength(1);
    expect(CARDS.filter((card) => card.type === 'building')).toHaveLength(1);
    expect(CARDS_BY_ID['decoy-totem'].type).toBe('building');
    expect(new Set(CARDS.map((card) => card.color)).size).toBe(8);
    expect(new Set(CARDS.map((card) => card.id)).size).toBe(8);

    const costs = Object.fromEntries(CARDS.map((card) => [card.name, card.cost]));
    expect(costs).toEqual({
      'Ember Hatchling': 2,
      'Ironhide Calf': 3,
      'Spore Sniper': 3,
      'Shellback Brute': 4,
      'Meteor Call': 4,
      'Rift Toss': 3,
      'Mending Spring': 3,
      'Decoy Totem': 3,
    });

    for (const card of CARDS) {
      const rgb = card.color.match(/\w\w/g)!.map((part) => parseInt(part, 16));
      expect(rgb).toHaveLength(3);
      expect(getCardStatLines(card).length).toBeGreaterThanOrEqual(5);
    }
  });

  it('uses red shades for offense cards and green shades for support cards', () => {
    for (const card of CARDS) {
      const [r, g, b] = card.color.match(/\w\w/g)!.map((part) => parseInt(part, 16));
      if (card.type === 'offense') {
        expect(r).toBeGreaterThan(g);
        expect(r).toBeGreaterThan(b);
      }
      if (card.type === 'support' || card.type === 'building') {
        expect(g).toBeGreaterThan(r);
        expect(g).toBeGreaterThan(b);
      }
    }
  });

  it('shows tower stats without the Guard row on side towers or the Unlocks row on the main tower', () => {
    const sideLabels = getTowerStatLines('side').map((line) => line.label);
    const mainLabels = getTowerStatLines('main').map((line) => line.label);
    expect(sideLabels).not.toContain('Guard');
    expect(mainLabels).not.toContain('Unlocks');
    expect(mainLabels).toContain('Awakens');
  });

  it('only accepts a complete deck of 8 different cards', () => {
    expect(isCompleteDeck(ALL_CARD_IDS)).toBe(true);
    expect(isCompleteDeck(ALL_CARD_IDS.slice(0, 7))).toBe(false);
    expect(isCompleteDeck([...ALL_CARD_IDS.slice(0, 7), ALL_CARD_IDS[0]])).toBe(false);
    expect(isCompleteDeck([...ALL_CARD_IDS.slice(0, 7), 'not-a-card'])).toBe(false);
    expect(() => new MatchEngine({ playerDeck: ALL_CARD_IDS.slice(0, 7) })).toThrow();
  });
});

describe('tile grid arena', () => {
  it('uses an 18 x 32 tile grid with wide tower and bridge spacing', () => {
    expect(ARENA.cols).toBe(18);
    expect(ARENA.rows).toBe(32);
    expect(ARENA.width).toBe(18 * TILE);
    expect(ARENA.height).toBe(32 * TILE);

    const [leftBridge, rightBridge] = ARENA.bridges;
    const centerX = ARENA.width / 2;
    expect(centerX - leftBridge.x).toBeCloseTo(rightBridge.x - centerX, 5);

    const towers = ARENA.towerPositions.player;
    expect(centerX - towers.left.x).toBeCloseTo(towers.right.x - centerX, 5);
    // Side towers line up with the bridges on both sides.
    for (const team of ['player', 'enemy'] as Team[]) {
      const side = ARENA.towerPositions[team];
      expect(side.left.x).toBeCloseTo(leftBridge.x, 5);
      expect(side.right.x).toBeCloseTo(rightBridge.x, 5);
    }
    // Side towers are 3 x 3 tiles, 2 tiles from the left and right edges,
    // 7 tiles from the river, range 6.5 tiles, and their asset edge touches the
    // main tower asset.
    expect(TOWERS.side.sizeTiles).toBe(3);
    expect(TOWERS.side.radius).toBe(TILE * 1.5);
    expect(TOWERS.side.visualRadius).toBe(TILE * 1.5);
    expect(TOWERS.side.range).toBe(TILE * 6.5);
    const enemy = ARENA.towerPositions.enemy;
    for (const team of ['player', 'enemy'] as Team[]) {
      const side = ARENA.towerPositions[team];
      expect(side.left.x - TOWERS.side.radius).toBe(TILE * 2);
      expect(ARENA.width - (side.right.x + TOWERS.side.radius)).toBe(TILE * 2);
    }
    expect(towers.left.y - TOWERS.side.radius - ARENA.riverBottom).toBe(TILE * 7);
    expect(ARENA.riverTop - (enemy.left.y + TOWERS.side.radius)).toBe(TILE * 7);

    // River is 2 tiles tall; each bridge is 1.5 tiles wide and 2 tiles tall.
    expect(ARENA.riverBottom - ARENA.riverTop).toBe(TILE * 2);
    expect(ARENA.bridgeHalfWidth * 2).toBe(TILE * 1.5);

    // Main tower assets are 4 x 4 tiles, 1 tile from the bottom and top edges,
    // while the hit box is 3.5 x 3.5 tiles.
    expect(TOWERS.main.sizeTiles).toBe(3.5);
    expect(TOWERS.main.radius).toBe(TILE * 1.75);
    expect(TOWERS.main.visualRadius).toBe(TILE * 2);
    expect(ARENA.height - (towers.main.y + TOWERS.main.visualRadius)).toBe(TILE);
    expect(enemy.main.y - TOWERS.main.visualRadius).toBe(TILE);
    // Side tower assets touch the main tower asset on both halves.
    expect(
      towers.main.y - TOWERS.main.visualRadius - (towers.left.y + TOWERS.side.visualRadius),
    ).toBe(0);
    expect(
      enemy.left.y - TOWERS.side.visualRadius - (enemy.main.y + TOWERS.main.visualRadius),
    ).toBe(0);
  });
});

describe('opening hand and hidden four-card cycle', () => {
  it('deals 4 cards to hand and 4 unseen cards to the cycle', () => {
    const engine = makeEngine();
    for (const team of ['player', 'enemy'] as Team[]) {
      expect(engine.hands[team]).toHaveLength(MATCH.handSize);
      expect(engine.cycles[team]).toHaveLength(MATCH.cycleSize);
      expect(new Set([...engine.hands[team], ...engine.cycles[team]]).size).toBe(8);
      for (const cardId of engine.cycles[team]) {
        expect(engine.hands[team]).not.toContain(cardId);
      }
    }
    expect(engine.energy.player).toBe(ENERGY.start);
    expect(engine.energy.enemy).toBe(ENERGY.start);
  });

  it('moves the played card to the back of the hidden cycle and draws the front card', () => {
    const engine = makeEngine(77);
    // Keep a known hand and cycle to follow the draw order.
    engine.cycles.player = ['meteor-call', 'rift-toss', 'mending-spring', 'decoy-totem'];
    engine.hands.player = ['ember-hatchling', 'ironhide-calf', 'spore-sniper', 'shellback-brute'];
    engine.energy.player = 10;

    const result = engine.playCard('player', 0, 288, 700);
    expect(result.ok).toBe(true);
    expect(engine.hands.player).toEqual([
      'ironhide-calf',
      'spore-sniper',
      'shellback-brute',
      'meteor-call',
    ]);
    expect(engine.hands.player).toHaveLength(MATCH.handSize);
    expect(engine.cycles.player).toEqual([
      'rift-toss',
      'mending-spring',
      'decoy-totem',
      'ember-hatchling',
    ]);
    expect(engine.cycles.player).toHaveLength(MATCH.cycleSize);

    // Play the other seven cards once. Hand and cycle must stay 4 + 4, disjoint,
    // with all eight cards accounted for and no duplicate in hand.
    for (let play = 2; play <= 8; play += 1) {
      engine.energy.player = 10;
      const played = engine.playCard('player', 0, 288, 700);
      expect(played.ok).toBe(true);
      expect(engine.hands.player).toHaveLength(MATCH.handSize);
      expect(engine.cycles.player).toHaveLength(MATCH.cycleSize);
      expect(new Set(engine.hands.player).size).toBe(MATCH.handSize);
      for (const cardId of engine.cycles.player) {
        expect(engine.hands.player).not.toContain(cardId);
      }
      expect(new Set([...engine.hands.player, ...engine.cycles.player]).size).toBe(8);
    }

    // After all eight cards are played once, the hand and cycle are back to their start.
    expect(engine.hands.player).toEqual([
      'ember-hatchling',
      'ironhide-calf',
      'spore-sniper',
      'shellback-brute',
    ]);
    expect(engine.cycles.player).toEqual([
      'meteor-call',
      'rift-toss',
      'mending-spring',
      'decoy-totem',
    ]);
  });
});

describe('Energy and match timer', () => {
  it('starts at 3:00, fills from 5, and caps at 10 Energy', () => {
    const engine = makeEngine();
    expect(engine.timeLeft).toBe(180);
    expect(engine.energyMultiplier).toBe(1);
    engine.step(1.4);
    expect(engine.energy.player).toBeCloseTo(5.5, 5);
    stepFor(engine, 30);
    expect(engine.energy.player).toBe(ENERGY.max);
    expect(engine.energy.enemy).toBe(ENERGY.max);
  });

  it('switches to 2x Energy at 2:00 remaining and 3x Energy in overtime', () => {
    const engine = makeEngine();
    engine.energy.player = 0;
    engine.energy.enemy = 0;
    stepFor(engine, 59.95, 0.05);
    expect(engine.phase).toBe('regular');
    expect(engine.timeLeft).toBeGreaterThan(120);
    expect(engine.energyMultiplier).toBe(1);

    // Cross the 2:00 boundary: energy before the boundary is earned at 1x, after at 2x.
    engine.timeLeft = 120.5;
    engine.energy.player = 0;
    engine.step(1);
    expect(engine.timeLeft).toBeCloseTo(119.5, 5);
    expect(engine.energyMultiplier).toBe(2);
    expect(engine.energy.player).toBeGreaterThan((0.5 + 1) / ENERGY.secondsPerPoint - 0.02);
    expect(engine.energy.player).toBeLessThan((0.5 + 1) / ENERGY.secondsPerPoint + 0.03);

    // Cross into overtime: remaining regular time is 2x, overtime is 3x.
    engine.timeLeft = 0.25;
    engine.energy.player = 0;
    engine.step(1);
    expect(engine.phase).toBe('overtime');
    expect(engine.timeLeft).toBeCloseTo(59.25, 5);
    expect(engine.energyMultiplier).toBe(3);
    expect(engine.energy.player).toBeGreaterThan((0.25 * 2 + 0.75 * 3) / ENERGY.secondsPerPoint - 0.03);
    expect(engine.energy.player).toBeLessThan((0.25 * 2 + 0.75 * 3) / ENERGY.secondsPerPoint + 0.04);
  });

  it('emits phase events at 2:00 and at overtime', () => {
    const engine = makeEngine();
    stepFor(engine, 60.1, 0.05);
    let events = engine.drainEvents();
    expect(events.some((event) => event.type === 'phase-changed' && event.phase === 'surge')).toBe(true);

    engine.timeLeft = 0.1;
    engine.step(0.25);
    events = engine.drainEvents();
    expect(engine.phase).toBe('overtime');
    expect(events.some((event) => event.type === 'phase-changed' && event.phase === 'overtime')).toBe(true);
  });

  it('ends after 3:00 + 1:00 overtime and resolves by tower damage', () => {
    const engine = makeEngine();
    stepFor(engine, 179.9, 0.2);
    expect(engine.phase).toBe('regular');
    stepFor(engine, 0.2, 0.05);
    expect(engine.phase).toBe('overtime');

    engine.damageDealt.player = 340;
    engine.damageDealt.enemy = 210;
    stepFor(engine, 61, 0.25);
    expect(engine.phase).toBe('ended');
    expect(engine.result).toEqual({ winner: 'player', reason: 'overtime-damage' });
    expect(engine.elapsedSeconds).toBeGreaterThan(239.9);
    expect(engine.elapsedSeconds).toBeLessThan(240.2);
  });

  it('awards a draw when overtime ends with equal tower damage', () => {
    const engine = makeEngine();
    engine.phase = 'overtime';
    engine.timeLeft = 0.1;
    engine.damageDealt.player = 500;
    engine.damageDealt.enemy = 500;
    engine.step(0.2);
    expect(engine.result).toEqual({ winner: 'draw', reason: 'overtime-tie' });
  });

  it('awards overtime to the enemy when the enemy dealt more tower damage', () => {
    const engine = makeEngine();
    engine.phase = 'overtime';
    engine.timeLeft = 0.1;
    engine.damageDealt.player = 100;
    engine.damageDealt.enemy = 450;
    engine.step(0.2);
    expect(engine.result).toEqual({ winner: 'enemy', reason: 'overtime-damage' });
  });
});

describe('card placement and Energy cost', () => {
  it('lets spells go anywhere but keeps units and buildings on the caster half', () => {
    const meteor = CARDS_BY_ID['meteor-call'];
    const unit = CARDS_BY_ID['ember-hatchling'];
    const totem = CARDS_BY_ID['decoy-totem'];

    expect(canPlaceCardAt(meteor, 'player', 288, 150)).toBe(true);
    expect(canPlaceCardAt(meteor, 'player', 288, 400)).toBe(true);
    expect(canPlaceCardAt(meteor, 'enemy', 400, 800)).toBe(true);
    expect(canPlaceCardAt(unit, 'player', 288, 700)).toBe(true);
    expect(canPlaceCardAt(unit, 'player', 288, 300)).toBe(false);
    expect(canPlaceCardAt(unit, 'player', 112, 512)).toBe(false);
    expect(canPlaceCardAt(unit, 'enemy', 288, 300)).toBe(true);
    expect(canPlaceCardAt(unit, 'enemy', 288, 700)).toBe(false);
    expect(canPlaceCardAt(totem, 'player', 288, 512)).toBe(false);
    expect(canPlaceCardAt(totem, 'enemy', 288, 300)).toBe(true);
    expect(canPlaceCardAt(unit, 'player', 288, 1100)).toBe(false);

    // Openings: a destroyed side tower opens that side of the opponent's half,
    // but only up to 4 tiles from the river.
    const leftOpen = { left: true, right: false };
    expect(canPlaceCardAt(unit, 'player', 112, 400, leftOpen)).toBe(true);
    expect(canPlaceCardAt(unit, 'player', 280, 400, leftOpen)).toBe(true);
    expect(canPlaceCardAt(unit, 'player', 288, 400, leftOpen)).toBe(false);
    expect(canPlaceCardAt(unit, 'player', 464, 400, leftOpen)).toBe(false);
    expect(canPlaceCardAt(unit, 'player', 112, 300, leftOpen)).toBe(false);
    expect(canPlaceCardAt(unit, 'player', 112, 512, leftOpen)).toBe(false);
    expect(canPlaceCardAt(unit, 'player', 464, 400, { left: true, right: true })).toBe(true);
    expect(canPlaceCardAt(unit, 'player', 464, 300, { left: true, right: true })).toBe(false);
    expect(canPlaceCardAt(unit, 'enemy', 112, 640, leftOpen)).toBe(true);
    expect(canPlaceCardAt(unit, 'enemy', 112, 700, leftOpen)).toBe(false);
    expect(canPlaceCardAt(unit, 'enemy', 464, 640, leftOpen)).toBe(false);
  });

  it('blocks the grid corners, riverside corners and both back rows with rocks, leaving 6 tiles open behind each main tower', () => {
    const engine = makeEngine(58);
    const rock = CARDS_BY_ID['ember-hatchling'];
    const spell = CARDS_BY_ID['meteor-call'];
    expect(ARENA.rocks).toHaveLength(28);
    for (const corner of ARENA.rocks) {
      expect(engine.canPlaceCard(rock, 'player', corner.x, corner.y)).toBe(false);
      expect(engine.canPlaceCard(rock, 'enemy', corner.x, corner.y)).toBe(false);
      expect(engine.canPlaceCard(spell, 'player', corner.x, corner.y)).toBe(true);
    }
    // Rows 0 and 31 behind the main towers hold rocks on columns 0-5 and
    // 12-17; columns 6-11 stay open. The four riverside corners sit on rows 14
    // and 17 of the 18 x 32 grid.
    const rockTiles = ARENA.rocks.map((c) => `${Math.floor(c.x / TILE)},${Math.floor(c.y / TILE)}`);
    const expected = ['0,14', '0,17', '17,14', '17,17'];
    for (const row of [0, 31]) {
      for (const col of [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17]) expected.push(`${col},${row}`);
    }
    expect(rockTiles.sort()).toEqual(expected.sort());
    for (const row of [0, 31]) {
      for (let col = 6; col <= 11; col += 1) {
        const x = (col + 0.5) * TILE;
        const y = (row + 0.5) * TILE;
        expect(engine.canPlaceCard(rock, 'player', x, y), `player open tile col ${col} row ${row}`).toBe(
          row === 31,
        );
        expect(engine.canPlaceCard(rock, 'enemy', x, y), `enemy open tile col ${col} row ${row}`).toBe(
          row === 0,
        );
      }
    }
  });

  it('pays the card cost and refuses a play without enough Energy', () => {
    const engine = makeEngine();
    forceHand(engine, 'player', 'shellback-brute', 5);

    const played = engine.playCard('player', 0, 288, 700);
    expect(played.ok).toBe(true);
    expect(engine.energy.player).toBe(1);
    expect(engine.units.some((unit) => unit.team === 'player' && unit.kind === 'brute')).toBe(true);

    forceHand(engine, 'player', 'ember-hatchling', 1.9);
    const handBeforeFail = [...engine.hands.player];
    const cycleBeforeFail = [...engine.cycles.player];
    const failed = engine.playCard('player', 0, 288, 700);
    expect(failed).toEqual({ ok: false, reason: 'not-enough-energy' });
    expect(engine.hands.player).toEqual(handBeforeFail);
    expect(engine.cycles.player).toEqual(cycleBeforeFail);
    expect(engine.energy.player).toBeCloseTo(1.9, 5);
  });

  it('rejects a bad placement without spending Energy or changing the hand', () => {
    const engine = makeEngine();
    forceHand(engine, 'player', 'ember-hatchling', 5);
    const handBefore = [...engine.hands.player];
    const result = engine.playCard('player', 0, 288, 300);
    expect(result).toEqual({ ok: false, reason: 'invalid-placement' });
    expect(engine.energy.player).toBe(5);
    expect(engine.hands.player).toEqual(handBefore);
    expect(engine.units).toHaveLength(0);
  });
});

describe('bridges and lanes', () => {
  it('routes a unit around the river and only crosses on a bridge', () => {
    const engine = makeEngine(5);
    forceHand(engine, 'player', 'ironhide-calf', 10);
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    const unit = engine.units[0];
    let sawWater = false;
    let reachedEnemyHalf = false;
    let damagedTower = false;

    for (let i = 0; i < 2400 && engine.units.includes(unit); i += 1) {
      engine.step(0.05);
      if (arenaHalfAt(unit.y) === 'water') {
        sawWater = true;
        const bridge = ARENA.bridges.find(
          (candidate) => Math.abs(unit.x - candidate.x) <= ARENA.bridgeHalfWidth,
        );
        expect(bridge, `unit at (${unit.x.toFixed(1)}, ${unit.y.toFixed(1)}) left the bridge`).toBeDefined();
      }
      if (unit.y < ARENA.riverTop) reachedEnemyHalf = true;
      if (getTower(engine, 'enemy', 'right').health < TOWERS.side.health) damagedTower = true;
    }

    expect(sawWater).toBe(true);
    expect(reachedEnemyHalf).toBe(true);
    expect(damagedTower).toBe(true);
    // Placed on the right side, the unit stays on the right lane and never hits the left tower.
    expect(getTower(engine, 'enemy', 'left').health).toBe(TOWERS.side.health);
  });

  it('keeps a unit on the lane it was placed on until a target pulls it elsewhere', () => {
    const engine = makeEngine(21);
    forceHand(engine, 'player', 'shellback-brute', 10);
    expect(engine.playCard('player', 0, 80, 600).ok).toBe(true);
    const brute = engine.units.find((unit) => unit.kind === 'brute')!;
    expect(brute.lane).toBe('left');

    const leftBridge = ARENA.bridges[0];
    let crossedLeftBridge = false;
    for (let i = 0; i < 600 && engine.units.includes(brute) && !brute.targetId; i += 1) {
      engine.step(0.05);
      if (arenaHalfAt(brute.y) === 'water') {
        expect(Math.abs(brute.x - leftBridge.x)).toBeLessThanOrEqual(4);
        crossedLeftBridge = true;
      }
    }
    expect(crossedLeftBridge).toBe(true);
    // The brute walks to its lane tower and only targets it when inside sight range.
    expect(brute.targetId).toBe('t:enemy-left');
    expect(getTower(engine, 'enemy', 'left').health).toBe(TOWERS.side.health);
  });

  it('never returns a waypoint into water outside a bridge', () => {
    const starts = [
      { x: 288, y: 700 },
      { x: 520, y: 620 },
      { x: 60, y: 640 },
      { x: 112, y: 560 },
    ];
    for (const start of starts) {
      for (const target of [
        { x: 288, y: 200 },
        { x: 464, y: 300 },
        { x: 80, y: 300 },
      ]) {
        let pos = { ...start };
        for (let step = 0; step < 500; step += 1) {
          const waypoint = nextWaypoint(pos, target);
          const dx = waypoint.x - pos.x;
          const dy = waypoint.y - pos.y;
          const len = Math.hypot(dx, dy);
          if (len < 1e-6) break;
          const move = Math.min(len, 8.5);
          pos = { x: pos.x + (dx / len) * move, y: pos.y + (dy / len) * move };
          if (arenaHalfAt(pos.y) === 'water') {
            const onBridge = ARENA.bridges.some(
              (bridge) => Math.abs(pos.x - bridge.x) <= ARENA.bridgeHalfWidth + 1e-6,
            );
            expect(onBridge).toBe(true);
          }
        }
        expect(Math.hypot(pos.x - target.x, pos.y - target.y)).toBeLessThan(3);
      }
    }
  });

  it('walks a unit placed behind its own side tower around the tower to the bridge', () => {
    for (const cardId of ['ember-hatchling', 'shellback-brute'] as CardId[]) {
      const engine = makeEngine(61);
      forceHand(engine, 'player', cardId, 10);
      // Directly below the left side tower, between the tower and the bottom edge.
      expect(engine.playCard('player', 0, 112, 880).ok).toBe(true);
      const unit = engine.units[0];
      const leftBridge = ARENA.bridges[0];
      let sawWater = false;
      let onBridge = true;
      let insideTower = 0;
      const sideTower = ARENA.towerPositions.player.left;
      for (let i = 0; i < 1400 && engine.units.includes(unit) && !unit.targetId; i += 1) {
        engine.step(0.05);
        if (arenaHalfAt(unit.y) === 'water') {
          sawWater = true;
          if (Math.abs(unit.x - leftBridge.x) > ARENA.bridgeHalfWidth) onBridge = false;
        }
        if (
          distanceToSquare(unit.x, unit.y, sideTower.x, sideTower.y, TOWERS.side.radius) <
          unit.radius - 0.5
        ) {
          insideTower += 1;
        }
      }
      expect(unit.targetId).toBe('t:enemy-left');
      expect(sawWater).toBe(true);
      expect(onBridge).toBe(true);
      expect(insideTower).toBe(0);
    }
  });

  it('walks every unit kind placed on the 6 open tiles behind the player main tower out to the bridge', () => {
    for (const cardId of ['ember-hatchling', 'ironhide-calf', 'spore-sniper', 'shellback-brute'] as CardId[]) {
      for (const col of [6, 7, 8, 9, 10, 11]) {
        const engine = makeEngine(73);
        forceHand(engine, 'player', cardId, 10);
        const x = (col + 0.5) * TILE;
        const y = ARENA.height - TILE * 0.5;
        expect(engine.playCard('player', 0, x, y).ok, `${cardId} at (${x}, ${y})`).toBe(true);
        const unit = engine.units[0];
        let reached = false;
        for (let i = 0; i < 1600 && engine.units.includes(unit); i += 1) {
          engine.step(0.05);
          if (unit.targetId || unit.y < ARENA.riverTop) {
            reached = true;
            break;
          }
        }
        expect(
          reached,
          `${cardId} behind the main tower at col ${col} stalled at (${unit.x.toFixed(1)}, ${unit.y.toFixed(1)})`,
        ).toBe(true);
      }
    }
  });

  it('keeps unit hit boxes 70% of the asset radius and stops collisions at the hit box edge', () => {
    for (const card of CARDS) {
      if (!card.unit) continue;
      expect(card.unit.radius).toBeCloseTo(card.unit.visualRadius * UNIT_HITBOX_SCALE, 5);
    }
    const engine = makeEngine(72);
    forceHand(engine, 'player', 'ironhide-calf', 10);
    expect(engine.playCard('player', 0, 280, 700).ok).toBe(true);
    forceHand(engine, 'player', 'ironhide-calf', 10);
    expect(engine.playCard('player', 0, 290, 700).ok).toBe(true);
    const [a, b] = engine.units;
    a.speed = 0;
    b.speed = 0;
    for (let i = 0; i < 5; i += 1) engine.step(0.05);
    const gap = Math.hypot(a.x - b.x, a.y - b.y);
    expect(gap).toBeCloseTo(a.radius + b.radius, 1);
    expect(gap).toBeLessThan(a.visualRadius + b.visualRadius);
  });

  it('lets a fast unit slip past a slow allied Shellback Brute instead of steering around it', () => {
    const engine = makeEngine(56);
    forceHand(engine, 'player', 'shellback-brute', 10);
    expect(engine.playCard('player', 0, 288, 640).ok).toBe(true);
    const brute = engine.units.find((unit) => unit.kind === 'brute')!;
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 288, 710).ok).toBe(true);
    const hatchling = engine.units.find((unit) => unit.kind === 'hatchling')!;
    expect(hatchling.speed).toBeGreaterThan(brute.speed);

    let passed = false;
    let crossed = false;
    for (let i = 0; i < 400 && engine.units.includes(hatchling) && !(passed && crossed); i += 1) {
      engine.step(0.05);
      if (hatchling.y < brute.y - 20) passed = true;
      if (arenaHalfAt(hatchling.y) === 'water') crossed = true;
    }
    expect(passed).toBe(true);
    expect(crossed).toBe(true);
    // The brute stays on its own lane: the fast unit did not push it away.
    expect(brute.lane).toBe('right');
  });

  it('sends a Shellback Brute to the remaining side tower when it is closer than the main tower', () => {
    const engine = makeEngine(62);
    getTower(engine, 'enemy', 'left').health = 0;
    forceHand(engine, 'player', 'shellback-brute', 10);
    // New open area on the left, the tile closest to the enemy right side tower.
    expect(engine.playCard('player', 0, 272, 368).ok).toBe(true);
    const brute = engine.units.find((unit) => unit.kind === 'brute')!;
    let targeted: string | null = null;
    for (let i = 0; i < 200 && !targeted; i += 1) {
      engine.step(0.05);
      if (brute.targetId) targeted = brute.targetId;
    }
    // The right side tower is nearer than the main tower, so the brute walks
    // toward it and locks onto it instead of heading for the main tower.
    expect(targeted).toBe('t:enemy-right');
    expect(brute.x).toBeGreaterThan(272);
  });

  it('lets a fast allied unit slip past a slow ally and cross the bridge', () => {
    const engine = makeEngine(63);
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 464, 640).ok).toBe(true);
    const front = engine.units[0];
    front.speed = TILE * 0.7;
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 464, 592).ok).toBe(true);
    const back = engine.units[1];

    for (let i = 0; i < 400 && engine.units.includes(front) && engine.units.includes(back); i += 1) {
      engine.step(0.05);
      if (front.y < ARENA.riverTop && back.y < ARENA.riverTop) break;
    }
    expect(engine.units).toContain(front);
    expect(engine.units).toContain(back);
    expect(front.y).toBeLessThan(ARENA.riverTop);
    expect(back.y).toBeLessThan(ARENA.riverTop);
  });

  it('never slides an allied Decoy Totem when a friendly unit walks into it', () => {
    const engine = makeEngine(64);
    forceHand(engine, 'player', 'decoy-totem', 10);
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    const totem = engine.units.find((unit) => unit.kind === 'totem')!;
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 288, 750).ok).toBe(true);
    const hatchling = engine.units.find((unit) => unit.kind === 'hatchling')!;
    const startX = totem.x;
    const startY = totem.y;
    for (let i = 0; i < 60; i += 1) engine.step(0.05);
    // The hatchling reaches the totem; the building body barely moves and is
    // never slid sideways.
    expect(hatchling.health).toBeGreaterThan(0);
    expect(totem.x).toBeCloseTo(startX, 5);
    expect(totem.y).toBeCloseTo(startY, 5);
  });

  it('draws lane roads from the second main tower tile row with 3.5 and 4.5 tile plazas', () => {
    for (const lane of ['left', 'right'] as const) {
      const route = laneRoutePath(lane);
      // Every segment is a straight horizontal or vertical run (90 degree turns).
      for (let i = 1; i < route.length; i += 1) {
        const dx = Math.abs(route[i].x - route[i - 1].x);
        const dy = Math.abs(route[i].y - route[i - 1].y);
        expect(dx < 1e-6 || dy < 1e-6).toBe(true);
      }
      // The lane road runs straight through the center of every side tower on
      // both halves, so the full plaza under a fallen tower stays on the road.
      for (const team of ['player', 'enemy'] as Team[]) {
        const tower = ARENA.towerPositions[team][lane];
        const crossesTower = route.some((point, index) => {
          if (index === 0) return false;
          const prev = route[index - 1];
          const sameX = Math.abs(prev.x - tower.x) < 1e-6 && Math.abs(point.x - tower.x) < 1e-6;
          const minY = Math.min(prev.y, point.y);
          const maxY = Math.max(prev.y, point.y);
          return sameX && tower.y >= minY && tower.y <= maxY;
        });
        expect(crossesTower).toBe(true);
      }
    }
    // The white plaza under each side tower is 3.5 x 3.5 tiles, 0.25 tile wider
    // than the 3 x 3 tower footprint on every side.
    expect(ARENA.sideRoadHalf * 2).toBe(TILE * 3.5);
    expect(ARENA.sideRoadHalf - TOWERS.side.radius).toBeCloseTo(TILE * 0.25, 5);
    // The white plaza under each main tower is 4.5 x 4.5 tiles, 0.25 tile wider
    // than the 4 x 4 asset on every side.
    expect(ARENA.mainRoadHalf * 2).toBe(TILE * 4.5);
    expect(ARENA.mainRoadHalf - TOWERS.main.visualRadius).toBeCloseTo(TILE * 0.25, 5);
    // The road leaves each main tower on the center of the second tile row
    // from its top edge.
    for (const lane of ['left', 'right'] as const) {
      const route = laneRoutePath(lane);
      for (const [team, start, end] of [
        ['player', 0, 1],
        ['enemy', 4, 5],
      ] as const) {
        const main = ARENA.towerPositions[team].main;
        const secondRowY = main.y - TOWERS.main.visualRadius + TILE * 1.5;
        expect(secondRowY).toBeCloseTo(main.y - TILE * 0.5, 5);
        expect(route[start].y).toBeCloseTo(secondRowY, 5);
        expect(route[end].y).toBeCloseTo(secondRowY, 5);
      }
    }
  });
});

describe('tower bodies, placement and mass', () => {
  it('rejects unit and building placement on tower bodies and accepts a fallen tower spot', () => {
    const engine = makeEngine(51);
    forceHand(engine, 'player', 'ember-hatchling', 10);
    const ownMain = ARENA.towerPositions.player.main;
    const ownSide = ARENA.towerPositions.player.left;
    const enemyMain = ARENA.towerPositions.enemy.main;
    const enemySide = ARENA.towerPositions.enemy.left;
    // Own main tower and own left side tower.
    expect(engine.playCard('player', 0, ownMain.x, ownMain.y)).toEqual({
      ok: false,
      reason: 'invalid-placement',
    });
    expect(engine.playCard('player', 0, ownSide.x, ownSide.y)).toEqual({
      ok: false,
      reason: 'invalid-placement',
    });
    // An enemy main tower is a body too, even when the left side is open.
    getTower(engine, 'enemy', 'left').health = 0;
    expect(engine.playCard('player', 0, enemyMain.x, enemyMain.y)).toEqual({
      ok: false,
      reason: 'invalid-placement',
    });
    // A Decoy Totem cannot be placed on a tower either.
    forceHand(engine, 'player', 'decoy-totem', 10);
    expect(engine.playCard('player', 0, ownMain.x, ownMain.y)).toEqual({
      ok: false,
      reason: 'invalid-placement',
    });
    // The fallen enemy left tower opens only the 4 tiles next to the river.
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, enemySide.x, enemySide.y).ok).toBe(false);
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 112, 400).ok).toBe(true);
    // The enemy bot cannot play units or buildings on its own towers either.
    forceHand(engine, 'enemy', 'ironhide-calf', 10);
    expect(engine.playCard('enemy', 0, ARENA.towerPositions.enemy.right.x, ARENA.towerPositions.enemy.right.y)).toEqual({
      ok: false,
      reason: 'invalid-placement',
    });
    forceHand(engine, 'enemy', 'decoy-totem', 10);
    expect(engine.playCard('enemy', 0, ARENA.towerPositions.enemy.main.x, ARENA.towerPositions.enemy.main.y)).toEqual({
      ok: false,
      reason: 'invalid-placement',
    });
  });

  it('allows placement on the tiles 1 tile away from the side and main towers, but not on a tower tile', () => {
    const engine = makeEngine(54);
    // Tile directly above the player main tower (col 8, row 26).
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 272, 848).ok).toBe(true);
    // Tile directly above the player left side tower (col 3, row 22).
    forceHand(engine, 'player', 'shellback-brute', 10);
    expect(engine.playCard('player', 0, 112, 720).ok).toBe(true);
    // Tiles that overlap a tower footprint are still rejected.
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 272, 880)).toEqual({
      ok: false,
      reason: 'invalid-placement',
    });
    expect(engine.playCard('player', 0, 112, 784)).toEqual({
      ok: false,
      reason: 'invalid-placement',
    });
    // Left side of the arena: tile 1 tile away from the right side tower.
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 432, 720).ok).toBe(true);

    // After a step every body is pushed clear of the tower footprints.
    engine.step(0.05);
    for (const unit of engine.units) {
      for (const tower of engine.towers) {
        if (tower.health <= 0) continue;
        expect(distanceToSquare(unit.x, unit.y, tower.x, tower.y, tower.radius)).toBeGreaterThanOrEqual(
          unit.radius - 0.5,
        );
      }
    }
  });

  it('walks every unit kind placed on a tile 1 tile away from a tower out to the enemy towers', () => {
    // Every tile touching the player left side tower, the player main tower and
    // the player right side tower footprint (including the narrow gap tiles).
    const tiles: Array<[number, number]> = [
      [80, 720], [112, 720], [144, 720],
      [80, 752], [112, 752], [144, 752],
      [48, 752], [48, 784], [48, 816], [48, 848],
      [176, 752], [176, 784], [176, 816], [176, 848],
      [240, 848], [272, 848], [304, 848], [336, 848],
      [208, 1008], [240, 1008], [272, 1008], [304, 1008], [336, 1008], [368, 1008],
      [208, 880], [208, 912], [208, 944], [208, 976],
      [368, 880], [368, 912], [368, 944], [368, 976],
      [432, 752], [464, 752], [496, 752],
      [432, 880], [464, 880], [496, 880],
      [80, 880], [112, 880], [144, 880], [112, 912], [112, 976],
    ];
    for (const cardId of ['ember-hatchling', 'ironhide-calf', 'spore-sniper', 'shellback-brute'] as CardId[]) {
      for (const [tx, ty] of tiles) {
        const engine = makeEngine(71);
        forceHand(engine, 'player', cardId, 10);
        expect(engine.playCard('player', 0, tx, ty).ok, `${cardId} at (${tx}, ${ty})`).toBe(true);
        const unit = engine.units[0];
        let reached = false;
        for (let i = 0; i < 1400 && engine.units.includes(unit); i += 1) {
          engine.step(0.05);
          if (unit.targetId || unit.y < ARENA.riverTop) {
            reached = true;
            break;
          }
        }
        expect(
          reached,
          `${cardId} placed at (${tx}, ${ty}) stalled at (${unit.x.toFixed(1)}, ${unit.y.toFixed(1)})`,
        ).toBe(true);
      }
    }
  });

  it('keeps bodies out of tower footprints', () => {
    const engine = makeEngine(52);
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    const unit = engine.units[0];
    const tower = ARENA.towerPositions.player.left;
    // Put the unit inside its own side tower footprint.
    unit.x = tower.x;
    unit.y = tower.y;
    engine.step(0.05);
    const gap = distanceToSquare(unit.x, unit.y, tower.x, tower.y, TOWERS.side.radius);
    expect(gap).toBeGreaterThanOrEqual(unit.radius - 0.01);
  });

  it('lets the heavy Shellback Brute push a lighter body through a bridge choke point', () => {
    const engine = makeEngine(53);
    forceHand(engine, 'enemy', 'ember-hatchling', 10);
    expect(engine.playCard('enemy', 0, 112, 360).ok).toBe(true);
    const blocker = engine.units.find((unit) => unit.team === 'enemy')!;
    // Park the light blocker on the left bridge deck, in the brute's way.
    blocker.x = 112;
    blocker.y = 500;
    blocker.speed = 0;
    blocker.health = 100000;
    blocker.maxHealth = 100000;

    forceHand(engine, 'player', 'shellback-brute', 10);
    expect(engine.playCard('player', 0, 112, 600).ok).toBe(true);
    const brute = engine.units.find((unit) => unit.kind === 'brute')!;
    expect(brute.mass).toBeGreaterThan(blocker.mass);

    const startY = blocker.y;
    let passed = false;
    for (let i = 0; i < 600 && !passed; i += 1) {
      engine.step(0.05);
      // The brute gets past the blocker's old spot and drives the blocker ahead of it.
      if (brute.y < startY - TILE * 0.25) passed = true;
    }
    expect(passed).toBe(true);
    expect(blocker.y).toBeLessThan(startY - TILE * 0.25);
  });
});

describe('towers, main tower and spells', () => {
  it('lets spells damage the main tower anytime and wakes it up, and exposes it when a side tower falls', () => {
    const engine = makeEngine(3);
    const main = getTower(engine, 'enemy', 'main');
    expect(engine.isTowerAwake(main)).toBe(false);

    forceHand(engine, 'player', 'meteor-call', 10);
    expect(engine.playCard('player', 0, main.x, main.y).ok).toBe(true);
    engine.step(1.5);
    const afterHit = TOWERS.main.health - 540 * 0.35;
    expect(main.health).toBeCloseTo(afterHit, 5);
    expect(engine.damageDealt.player).toBeCloseTo(189, 5);
    // A damaged main tower wakes up, even while both side towers stand.
    expect(engine.isMainExposed('enemy')).toBe(false);
    expect(engine.isTowerAwake(main)).toBe(true);

    // It still cannot be targeted by units until a side tower falls.
    expect(engine.isTowerTargetable(main)).toBe(false);
    getTower(engine, 'enemy', 'left').health = 0;
    expect(engine.isMainExposed('enemy')).toBe(true);
    expect(engine.isTowerTargetable(main)).toBe(true);

    forceHand(engine, 'player', 'meteor-call', 10);
    expect(engine.playCard('player', 0, main.x, main.y).ok).toBe(true);
    engine.step(1.5);
    expect(main.health).toBeCloseTo(afterHit - 540 * 0.35, 5);
  });

  it('shoots with the main tower only after it wakes up from damage', () => {
    const engine = makeEngine(31);
    const main = getTower(engine, 'enemy', 'main');
    forceHand(engine, 'player', 'ironhide-calf', 10);
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    const calf = engine.units.find((unit) => unit.team === 'player')!;
    calf.x = 288;
    calf.y = 300;
    calf.speed = 0;

    // Asleep: the main tower does not fire even with a unit inside its range.
    main.attackCooldown = 0;
    engine.step(0.05);
    expect(calf.health).toBe(calf.maxHealth);

    // Damaged by a spell: the main tower wakes up and shoots the unit in range.
    forceHand(engine, 'player', 'meteor-call', 10);
    expect(engine.playCard('player', 0, main.x, main.y).ok).toBe(true);
    engine.step(1.5);
    const before = calf.health;
    main.attackCooldown = 0;
    engine.step(0.05);
    expect(calf.health).toBeCloseTo(before - TOWERS.main.damage, 5);
  });

  it('deals full spell damage to units and reduced damage to side towers', () => {
    const engine = makeEngine(4);
    forceHand(engine, 'enemy', 'ember-hatchling', 10);
    engine.playCard('enemy', 0, 288, 300);
    const hatchling = engine.units.find((unit) => unit.team === 'enemy')!;
    // Move the target to a quiet corner away from towers and hold it still so the delayed blast is deterministic.
    hatchling.x = 200;
    hatchling.y = 470;
    hatchling.speed = 0;

    forceHand(engine, 'player', 'meteor-call', 10);
    expect(engine.playCard('player', 0, 200, 470).ok).toBe(true);
    engine.step(1.0);
    expect(hatchling.health).toBe(420); // still inside the visible delay
    engine.step(0.5);
    expect(hatchling.health).toBeLessThanOrEqual(0);
    expect(engine.damageDealt.player).toBe(0);
    expect(engine.units.some((unit) => unit.team === 'enemy')).toBe(false);

    // Also verify reduced damage to an enemy side tower.
    forceHand(engine, 'player', 'meteor-call', 10);
    const enemyLeft = getTower(engine, 'enemy', 'left');
    expect(engine.playCard('player', 0, enemyLeft.x, enemyLeft.y).ok).toBe(true);
    engine.step(1.5);
    expect(enemyLeft.health).toBeCloseTo(TOWERS.side.health - 189, 5);
    expect(engine.damageDealt.player).toBeCloseTo(189, 5);
  });

  it('ends the match when a main tower falls', () => {
    const engine = makeEngine(3);
    const main = getTower(engine, 'enemy', 'main');
    main.health = 120;
    getTower(engine, 'enemy', 'left').health = 0;
    forceHand(engine, 'player', 'meteor-call', 10);
    engine.playCard('player', 0, main.x, main.y);
    engine.step(1.5);
    expect(main.health).toBe(0);
    expect(engine.phase).toBe('ended');
    expect(engine.result).toEqual({ winner: 'player', reason: 'main-tower' });
    // No more card plays are accepted after the match ends.
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 288, 700)).toEqual({ ok: false, reason: 'match-ended' });
  });

  it('collapses the losing side remaining side towers and awards the full 7000 tower damage', () => {
    const engine = makeEngine(60);
    const left = getTower(engine, 'enemy', 'left');
    const right = getTower(engine, 'enemy', 'right');
    const main = getTower(engine, 'enemy', 'main');

    // Destroy the left side tower first.
    for (let i = 0; i < 30 && left.health > 0; i += 1) {
      forceHand(engine, 'player', 'meteor-call', 10);
      expect(engine.playCard('player', 0, left.x, left.y).ok).toBe(true);
      engine.step(1.5);
    }
    expect(left.health).toBe(0);
    expect(engine.damageDealt.player).toBeCloseTo(TOWERS.side.health, 5);

    // Destroy the main tower while the right side tower still stands.
    const events: BattleEvent[] = [];
    engine.drainEvents();
    expect(right.health).toBe(TOWERS.side.health);
    for (let i = 0; i < 40 && engine.phase !== 'ended'; i += 1) {
      forceHand(engine, 'player', 'meteor-call', 10);
      expect(engine.playCard('player', 0, main.x, main.y).ok).toBe(true);
      engine.step(1.5);
      events.push(...engine.drainEvents());
    }

    expect(main.health).toBe(0);
    expect(right.health).toBe(0);
    expect(engine.phase).toBe('ended');
    expect(engine.result).toEqual({ winner: 'player', reason: 'main-tower' });
    // Full damage: 2000 left + 3000 main + 2000 right.
    expect(engine.damageDealt.player).toBeCloseTo(7000, 5);

    // The remaining right side tower falls after the main tower and before game-over.
    const mainDown = events.findIndex(
      (event) => event.type === 'tower-destroyed' && event.slot === 'main' && event.team === 'enemy',
    );
    const rightDown = events.findIndex(
      (event) => event.type === 'tower-destroyed' && event.slot === 'right' && event.team === 'enemy',
    );
    const gameOver = events.findIndex((event) => event.type === 'game-over');
    expect(mainDown).toBeGreaterThanOrEqual(0);
    expect(rightDown).toBeGreaterThan(mainDown);
    expect(gameOver).toBeGreaterThan(rightDown);
  });

  it('Rift Toss damages a small circle and drops one Ember Hatchling', () => {
    const engine = makeEngine(8);
    forceHand(engine, 'player', 'rift-toss', 10);
    engine.drainEvents();
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    expect(engine.pendingSpells).toHaveLength(1);
    engine.step(1.0);
    const hatchling = engine.units.find((unit) => unit.team === 'player');
    expect(hatchling?.kind).toBe('hatchling');
    expect(hatchling?.cardId).toBe('ember-hatchling');
    const spawnEvent = engine
      .drainEvents()
      .find((event) => event.type === 'unit-spawned' && event.team === 'player');
    // The hatchling lands on the nearest legal unit tile to the cast spot.
    expect(spawnEvent && spawnEvent.type === 'unit-spawned' ? spawnEvent.x : -1).toBeCloseTo(272, 5);
    expect(spawnEvent && spawnEvent.type === 'unit-spawned' ? spawnEvent.y : -1).toBeCloseTo(688, 5);
    expect(Math.hypot((hatchling?.x ?? 0) - 288, (hatchling?.y ?? 0) - 700)).toBeLessThan(60);

    // A Rift cast in the river still drops its hatchling on playable ground.
    forceHand(engine, 'player', 'rift-toss', 10);
    expect(engine.playCard('player', 0, 288, 512).ok).toBe(true);
    engine.step(1.0);
    const riftHatchlings = engine.units.filter(
      (unit) => unit.team === 'player' && unit.kind === 'hatchling',
    );
    expect(riftHatchlings).toHaveLength(2);
    const second = riftHatchlings[1];
    expect(arenaHalfAt(second.y)).not.toBe('water');
  });

  it('places a Rift Toss hatchling like a unit from hand, not on an enemy tower', () => {
    const engine = makeEngine(47);
    const tower = getTower(engine, 'enemy', 'left');
    forceHand(engine, 'player', 'rift-toss', 10);
    expect(engine.playCard('player', 0, tower.x, tower.y).ok).toBe(true);
    engine.drainEvents();
    engine.step(1.0);
    const spawn = engine
      .drainEvents()
      .find((event) => event.type === 'unit-spawned' && event.team === 'player');
    expect(spawn && spawn.type === 'unit-spawned' ? spawn.kind : null).toBe('hatchling');
    if (!spawn || spawn.type !== 'unit-spawned') return;
    // The cast spot is on an enemy tower, so the hatchling goes to the nearest
    // legal hand-placement tile: the caster's half, clear of the tower.
    expect(spawn.y).toBeGreaterThanOrEqual(ARENA.riverBottom + ARENA.deployRiverPadding);
    expect(engine.canPlaceCard(CARDS_BY_ID['ember-hatchling'], 'player', spawn.x, spawn.y)).toBe(true);
    expect(distanceToSquare(spawn.x, spawn.y, tower.x, tower.y, tower.radius)).toBeGreaterThanOrEqual(
      CARDS_BY_ID['ember-hatchling'].unit!.radius - 0.01,
    );
    expect(arenaHalfAt(spawn.y)).not.toBe('water');
  });

  it('places a Rift Toss hatchling on an open enemy side only inside the open zone', () => {
    const engine = makeEngine(49);
    const tower = getTower(engine, 'enemy', 'left');
    tower.health = 0;
    forceHand(engine, 'player', 'rift-toss', 10);
    expect(engine.playCard('player', 0, tower.x, tower.y).ok).toBe(true);
    engine.drainEvents();
    engine.step(1.0);
    const spawn = engine
      .drainEvents()
      .find((event) => event.type === 'unit-spawned' && event.team === 'player');
    expect(spawn && spawn.type === 'unit-spawned' ? spawn.kind : null).toBe('hatchling');
    if (!spawn || spawn.type !== 'unit-spawned') return;
    expect(spawn.x).toBeLessThan(ARENA.width / 2);
    expect(spawn.y).toBeGreaterThanOrEqual(ARENA.riverTop - ARENA.openDeployDepth);
    expect(spawn.y).toBeLessThanOrEqual(ARENA.riverTop - ARENA.deployRiverPadding);
    expect(engine.canPlaceCard(CARDS_BY_ID['ember-hatchling'], 'player', spawn.x, spawn.y)).toBe(true);
  });

  it('keeps allied melee units on the bridge deck without jumping or swapping', () => {
    const engine = makeEngine(1);
    forceHand(engine, 'enemy', 'shellback-brute');
    expect(engine.playCard('enemy', 0, 112, 464).ok).toBe(true);
    for (let i = 0; i < 3; i += 1) {
      forceHand(engine, 'player', 'ironhide-calf');
      expect(engine.playCard('player', 0, 112, 592).ok).toBe(true);
    }
    const brute = engine.units.find((unit) => unit.team === 'enemy')!;
    const allies = engine.units.filter((unit) => unit.team === 'player');
    allies.forEach((unit, index) => {
      unit.x = 112;
      unit.y = 560 + index * 22;
    });
    const bridge = ARENA.bridges[0];
    let previous = new Map<number, { x: number; y: number }>();
    let previousGap = new Map<number, number>();
    let maxStep = 0;
    let suddenSwaps = 0;
    for (let tick = 0; tick < 200; tick += 1) {
      engine.step(0.05);
      const alive = allies.filter((unit) => unit.health > 0);
      for (const unit of alive) {
        const old = previous.get(unit.id);
        if (old) maxStep = Math.max(maxStep, Math.hypot(unit.x - old.x, unit.y - old.y));
        if (arenaHalfAt(unit.y) === 'water') {
          expect(Math.abs(unit.x - bridge.x)).toBeLessThanOrEqual(ARENA.bridgeHalfWidth + 1e-6);
        }
      }
      const gaps = new Map(
        alive.map((unit) => [unit.id, Math.hypot(unit.x - brute.x, unit.y - brute.y)]),
      );
      for (const a of alive) {
        for (const b of alive) {
          if (a.id >= b.id) continue;
          const before = previousGap.get(a.id);
          const otherBefore = previousGap.get(b.id);
          if (before === undefined || otherBefore === undefined) continue;
          const gapBefore = before - otherBefore;
          const gapAfter = gaps.get(a.id)! - gaps.get(b.id)!;
          if (gapBefore * gapAfter < 0 && Math.abs(gapAfter - gapBefore) > 8) suddenSwaps += 1;
        }
      }
      previous = new Map(alive.map((unit) => [unit.id, { x: unit.x, y: unit.y }]));
      previousGap = gaps;
    }
    // A bridge-center snap is 24 px in one tick; normal walking is under 4 px.
    expect(maxStep).toBeLessThan(6);
    expect(suddenSwaps).toBe(0);
    expect(brute.health).toBeGreaterThan(0);
  });

  it('tower attacks use the side-tower damage values', () => {
    const engine = makeEngine(9);
    forceHand(engine, 'player', 'ironhide-calf', 10);
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    const calf = engine.units.find((unit) => unit.team === 'player')!;
    // Move the calf next to an enemy side tower to check the tower's damage.
    calf.x = 80;
    calf.y = 420;
    const side = getTower(engine, 'enemy', 'left');
    side.attackCooldown = 0;
    const before = calf.health;
    engine.step(0.05);
    expect(side.attackCooldown).toBeCloseTo(TOWERS.side.hitSpeed, 5);
    // Enemy side tower is at (112, 208): inside its 6.5 tile (208 px) range.
    expect(calf.health).toBeCloseTo(before - TOWERS.side.damage, 5);
  });

  it('locks a tower onto the first enemy in range with no unit preference and no touching switch', () => {
    const engine = makeEngine(56);
    const side = getTower(engine, 'enemy', 'left');

    // Player brute inside the enemy side tower's range locks as the first target.
    forceHand(engine, 'player', 'shellback-brute', 10);
    expect(engine.playCard('player', 0, 112, 560).ok).toBe(true);
    const brute = engine.units.find((unit) => unit.team === 'player' && unit.kind === 'brute')!;
    brute.x = 112;
    brute.y = 360;
    brute.speed = 0;
    engine.step(0.05);
    expect(side.targetId).toBe(`u:${brute.id}`);

    // A closer player unit appears in range: the tower keeps its first target.
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 200, 560).ok).toBe(true);
    const hatchling = engine.units.find(
      (unit) => unit.team === 'player' && unit.kind === 'hatchling',
    )!;
    hatchling.x = 112;
    hatchling.y = 300;
    hatchling.speed = 0;
    engine.step(0.05);
    expect(side.targetId).toBe(`u:${brute.id}`);

    // A unit touching the tower does not pull the tower off its locked target.
    hatchling.y = 270;
    engine.step(0.05);
    expect(side.targetId).toBe(`u:${brute.id}`);

    // The locked target leaves range: the tower picks the next unit it sees.
    brute.x = 112;
    brute.y = 700;
    engine.step(0.05);
    expect(side.targetId).toBe(`u:${hatchling.id}`);

    // A Decoy Totem closer to the tower than the locked unit pulls the tower onto itself.
    forceHand(engine, 'player', 'decoy-totem', 10);
    expect(engine.playCard('player', 0, 300, 560).ok).toBe(true);
    const totem = engine.units.find((unit) => unit.kind === 'totem')!;
    hatchling.y = 320;
    totem.x = 112;
    totem.y = 280;
    engine.step(0.05);
    expect(side.targetId).toBe(`u:${totem.id}`);
  });

  it('lets a tower target a building first when it is the nearest enemy in range', () => {
    const engine = makeEngine(57);
    const tower = getTower(engine, 'enemy', 'right');

    forceHand(engine, 'player', 'decoy-totem', 10);
    expect(engine.playCard('player', 0, 300, 560).ok).toBe(true);
    const totem = engine.units.find((unit) => unit.kind === 'totem')!;
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 360, 560).ok).toBe(true);
    const hatchling = engine.units.find((unit) => unit.kind === 'hatchling')!;

    // Right side tower is at (464, 208). The totem is closer than the hatchling.
    totem.x = 464;
    totem.y = 350;
    hatchling.x = 464;
    hatchling.y = 420;
    hatchling.speed = 0;
    engine.step(0.05);
    // The tower takes the nearest enemy, the building, even with a unit in range.
    expect(tower.targetId).toBe(`u:${totem.id}`);

    // The building falls: the tower locks the next enemy in range.
    totem.health = 0;
    engine.step(0.05);
    expect(tower.targetId).toBe(`u:${hatchling.id}`);
  });

  it('keeps side towers 7 tiles from the river so their 6.5 tile range cannot shoot onto the bridge', () => {
    const engine = makeEngine(55);
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 112, 560).ok).toBe(true);
    const unit = engine.units[0];
    // Put the unit on the bridge deck near the enemy bank.
    unit.x = 112;
    unit.y = ARENA.riverTop;
    unit.speed = 0;
    const side = getTower(engine, 'enemy', 'left');
    side.attackCooldown = 0;
    const before = unit.health;
    engine.step(0.05);
    engine.step(0.4);
    expect(unit.health).toBe(before);
    // Closer to the tower on its own half, the side tower does shoot.
    unit.x = 112;
    unit.y = 400;
    side.attackCooldown = 0;
    engine.step(0.05);
    expect(unit.health).toBeLessThan(before);
  });
});

describe('support cards', () => {
  it('Mending Spring heals friendly units, ignores towers, and does not stack', () => {
    const engine = makeEngine(11);
    forceHand(engine, 'player', 'ironhide-calf', 10);
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    const calf = engine.units.find((unit) => unit.team === 'player')!;
    calf.health = 300;
    calf.speed = 0; // Keep the test unit inside the healing circle.

    const side = getTower(engine, 'player', 'left');
    side.health = 1500;

    forceHand(engine, 'player', 'mending-spring', 10);
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    // Second spring overlapping the first, with a different point as its center.
    forceHand(engine, 'player', 'mending-spring', 10);
    expect(engine.playCard('player', 0, 298, 695).ok).toBe(true);
    expect(engine.healZones).toHaveLength(2);

    engine.step(1.0);
    // 85 healing once, not 170, and no damage source touched the calf.
    expect(calf.health).toBeCloseTo(300 + 85, 1);
    expect(side.health).toBe(1500);

    engine.step(5.5);
    expect(engine.healZones).toHaveLength(0);
    expect(calf.health).toBeCloseTo(Math.min(calf.maxHealth, 300 + 85 * 6), 1);
  });

  it('Decoy Totem is a building with a 6 tile distraction range and draws nearby units and building-only brutes', () => {
    const engine = makeEngine(12);
    // Player totem on the player half, near the right bridge.
    forceHand(engine, 'player', 'decoy-totem', 10);
    expect(engine.playCard('player', 0, 400, 600).ok).toBe(true);
    const totem = engine.units.find((unit) => unit.kind === 'totem')!;
    expect(totem.isBuilding).toBe(true);
    expect(totem.damage).toBe(0);
    expect(totem.distractionRange).toBe(TILE * 6);
    expect(CARDS_BY_ID['decoy-totem'].type).toBe('building');
    expect(CARDS_BY_ID['decoy-totem'].building?.distractionRange).toBe(TILE * 6);
    expect(
      getCardStatLines(CARDS_BY_ID['decoy-totem']).some(
        (line) => line.label === 'Distraction range' && line.value === '6 tiles',
      ),
    ).toBe(true);

    // Enemy brute inside the totem's distraction range chooses the totem over towers.
    forceHand(engine, 'enemy', 'shellback-brute', 10);
    expect(engine.playCard('enemy', 0, 400, 450).ok).toBe(true);
    const brute = engine.units.find((unit) => unit.kind === 'brute')!;
    engine.step(0.06);
    expect(brute.targetId).toBe(`u:${totem.id}`);

    // An enemy hatchling spawned near the totem also turns on it.
    forceHand(engine, 'enemy', 'rift-toss', 10);
    expect(engine.playCard('enemy', 0, 390, 590).ok).toBe(true);
    engine.drainEvents();
    engine.step(1.0);
    const hatchling = engine.units.find(
      (unit) => unit.team === 'enemy' && unit.kind === 'hatchling',
    )!;
    const spawnEvent = engine
      .drainEvents()
      .find((event) => event.type === 'unit-spawned' && event.team === 'enemy' && event.kind === 'hatchling');
    // A spell-spawned unit follows hand placement, so it starts on the enemy
    // half and walks down to the totem inside the distraction range.
    expect(spawnEvent && spawnEvent.type === 'unit-spawned' ? spawnEvent.y : -1).toBeLessThanOrEqual(
      ARENA.riverTop - ARENA.deployRiverPadding,
    );
    expect(hatchling.targetId).toBe(`u:${totem.id}`);
    const totemHealth = totem.health;
    engine.step(2.5);
    expect(hatchling.targetId).toBe(`u:${totem.id}`);
    expect(totem.health).toBeLessThan(totemHealth);
  });

  it('changes the target of a unit that already locked onto something else', () => {
    const engine = makeEngine(43);
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    const hatchling = engine.units.find((unit) => unit.team === 'player')!;
    hatchling.x = 288;
    hatchling.y = 700;
    hatchling.speed = 0;

    forceHand(engine, 'enemy', 'ironhide-calf', 10);
    expect(engine.playCard('enemy', 0, 288, 360).ok).toBe(true);
    const calf = engine.units.find((unit) => unit.team === 'enemy')!;
    calf.x = 288;
    calf.y = 560;
    calf.speed = 0;
    engine.step(0.05);
    // The calf locked onto the hatchling inside its sight range.
    expect(calf.targetId).toBe(`u:${hatchling.id}`);

    // A Decoy Totem placed inside its 6 tile distraction range pulls the calf off it.
    forceHand(engine, 'player', 'decoy-totem', 10);
    expect(engine.playCard('player', 0, 400, 600).ok).toBe(true);
    const totem = engine.units.find((unit) => unit.kind === 'totem')!;
    engine.step(0.05);
    expect(calf.targetId).toBe(`u:${totem.id}`);
  });

  it('switches to an enemy unit placed right next to a unit locked on a tower', () => {
    const engine = makeEngine(44);
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 464, 700).ok).toBe(true);
    const hero = engine.units.find((unit) => unit.team === 'player')!;
    // Stand in sight range of the enemy right side tower and lock onto it.
    hero.x = 464;
    hero.y = 360;
    engine.step(0.05);
    expect(hero.targetId).toBe('t:enemy-right');

    // An enemy hatchling placed right beside the hero pulls it off the tower.
    forceHand(engine, 'enemy', 'ember-hatchling', 10);
    expect(engine.playCard('enemy', 0, 464, 400).ok).toBe(true);
    const rival = engine.units.find((unit) => unit.team === 'enemy')!;
    rival.speed = 0;
    engine.step(0.05);
    expect(hero.targetId).toBe(`u:${rival.id}`);
  });

  it('keeps a ranged unit on its first target when an enemy unit touches it', () => {
    const engine = makeEngine(58);
    forceHand(engine, 'enemy', 'ironhide-calf', 10);
    expect(engine.playCard('enemy', 0, 256, 320).ok).toBe(true);
    const calf = engine.units.find((unit) => unit.team === 'enemy')!;
    calf.x = 288;
    calf.y = 400;
    calf.speed = 0;

    forceHand(engine, 'player', 'spore-sniper', 10);
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    const sniper = engine.units.find((unit) => unit.kind === 'sniper')!;
    sniper.x = 288;
    sniper.y = 560;
    engine.step(0.05);
    expect(sniper.targetId).toBe(`u:${calf.id}`);

    // An enemy hatchling right next to the sniper does not pull its target.
    forceHand(engine, 'enemy', 'ember-hatchling', 10);
    expect(engine.playCard('enemy', 0, 350, 320).ok).toBe(true);
    const rival = engine.units.find((unit) => unit.kind === 'hatchling')!;
    rival.x = 288;
    rival.y = 530;
    rival.speed = 0;
    engine.step(0.05);
    expect(sniper.targetId).toBe(`u:${calf.id}`);
  });

  it('does not let a ranged unit lose and re-acquire its target at sight range while walking around a tower', () => {
    const engine = makeEngine(59, false);
    getTower(engine, 'player', 'left').health = 0;
    getTower(engine, 'player', 'right').health = 0;
    const main = getTower(engine, 'player', 'main');
    main.health = 100000;
    main.maxHealth = 100000;
    main.damage = 0;
    for (const tower of engine.towers) if (tower.team === 'enemy') tower.damage = 0;

    forceHand(engine, 'enemy', 'ironhide-calf', 10);
    expect(engine.playCard('enemy', 0, 256, 320).ok).toBe(true);
    const enemy = engine.units.find((unit) => unit.team === 'enemy')!;
    enemy.x = 416;
    enemy.y = 896;
    enemy.health = 100000;
    enemy.maxHealth = 100000;

    forceHand(engine, 'player', 'spore-sniper', 10);
    expect(engine.playCard('player', 0, 7.5 * TILE, 31.5 * TILE).ok).toBe(true);
    const sniper = engine.units.find((unit) => unit.kind === 'sniper')!;
    sniper.health = 100000;
    sniper.maxHealth = 100000;

    let reversals = 0;
    let prevDx = 0;
    let prevDy = 0;
    let lastX = sniper.x;
    let lastY = sniper.y;
    let dropped = 0;
    let locked = false;
    for (let i = 0; i < 200; i += 1) {
      engine.step(0.05);
      const dx = sniper.x - lastX;
      const dy = sniper.y - lastY;
      if (Math.hypot(dx, dy) > 0.04) {
        if (prevDx !== 0 || prevDy !== 0) {
          const dot = dx * prevDx + dy * prevDy;
          const mag = Math.hypot(dx, dy) * Math.hypot(prevDx, prevDy);
          if (dot / mag < -0.5) reversals += 1;
        }
        prevDx = dx;
        prevDy = dy;
      }
      if (sniper.targetId) locked = true;
      else if (locked) dropped += 1;
      lastX = sniper.x;
      lastY = sniper.y;
    }
    expect(locked).toBe(true);
    expect(dropped).toBe(0);
    expect(reversals).toBeLessThan(3);
  });

  it('pulls enemy units from its 6 tile distraction range even past their 5.5 tile sight range', () => {
    const engine = makeEngine(41);
    forceHand(engine, 'player', 'decoy-totem', 10);
    expect(engine.playCard('player', 0, 288, 560).ok).toBe(true);
    const totem = engine.units.find((unit) => unit.kind === 'totem')!;

    // 188 px from the totem: past the 176 px (5.5 tile) sight range, inside the 192 px distraction range.
    forceHand(engine, 'enemy', 'ironhide-calf', 10);
    expect(engine.playCard('enemy', 0, 288, 372).ok).toBe(true);
    const calf = engine.units.find((unit) => unit.team === 'enemy' && unit.kind === 'calf')!;
    // 208 px (6.5 tiles) from the totem: outside the distraction range.
    forceHand(engine, 'enemy', 'ember-hatchling', 10);
    expect(engine.playCard('enemy', 0, 224, 368).ok).toBe(true);
    const hatchling = engine.units.find(
      (unit) => unit.team === 'enemy' && unit.kind === 'hatchling',
    )!;
    expect(Math.hypot(calf.x - totem.x, calf.y - totem.y)).toBeLessThan(TILE * 6);
    expect(Math.hypot(calf.x - totem.x, calf.y - totem.y)).toBeGreaterThan(TILE * 5.5);
    expect(Math.hypot(hatchling.x - totem.x, hatchling.y - totem.y)).toBeGreaterThan(TILE * 6);

    engine.step(0.05);
    expect(calf.targetId).toBe(`u:${totem.id}`);
    expect(hatchling.targetId).not.toBe(`u:${totem.id}`);
  });

  it('keeps a unit on a closer enemy unit when the decoy totem is farther away', () => {
    const engine = makeEngine(46);
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 288, 560).ok).toBe(true);
    const hero = engine.units.find((unit) => unit.team === 'player')!;
    hero.speed = 0;

    forceHand(engine, 'enemy', 'ironhide-calf', 10);
    expect(engine.playCard('enemy', 0, 288, 460).ok).toBe(true);
    const calf = engine.units.find((unit) => unit.team === 'enemy')!;
    calf.speed = 0;
    engine.step(0.05);
    expect(hero.targetId).toBe(`u:${calf.id}`);

    // Totem inside its 6 tile range but farther from the hero than the calf.
    forceHand(engine, 'player', 'decoy-totem', 10);
    expect(engine.playCard('player', 0, 288, 680).ok).toBe(true);
    const totem = engine.units.find((unit) => unit.kind === 'totem')!;
    expect(Math.hypot(hero.x - totem.x, hero.y - totem.y)).toBeLessThan(TILE * 6);
    engine.step(0.05);
    expect(hero.targetId).toBe(`u:${calf.id}`);
    expect(hero.targetId).not.toBe(`u:${totem.id}`);
  });

  it('keeps a unit on its tower when the tower is closer than the decoy totem', () => {
    const engine = makeEngine(45);
    // Enemy brute stands less than a tile from the player left side tower.
    forceHand(engine, 'enemy', 'shellback-brute', 10);
    expect(engine.playCard('enemy', 0, 288, 440).ok).toBe(true);
    const brute = engine.units.find((unit) => unit.kind === 'brute')!;
    brute.x = 112;
    brute.y = 700;
    brute.speed = 0;

    // Player totem about 3.4 tiles from the brute: inside the 6 tile range,
    // but farther than the tower (less than 1 tile from the brute).
    forceHand(engine, 'player', 'decoy-totem', 10);
    expect(engine.playCard('player', 0, 112, 590).ok).toBe(true);
    const totem = engine.units.find((unit) => unit.kind === 'totem')!;
    const gapToTotem = Math.hypot(brute.x - totem.x, brute.y - totem.y);
    expect(gapToTotem).toBeLessThan(TILE * 6);
    engine.step(0.05);
    expect(brute.targetId).toBe('t:player-left');
    expect(brute.targetId).not.toBe(`u:${totem.id}`);
  });

  it('gives every unit a 5.5 tile sight range and locks the first target seen', () => {
    for (const card of CARDS) {
      if (card.unit) expect(card.unit.aggroRange).toBe(ARENA.tile * 5.5);
    }

    const engine = makeEngine(22);
    forceHand(engine, 'enemy', 'ironhide-calf', 10);
    expect(engine.playCard('enemy', 0, 288, 300).ok).toBe(true);
    const enemyCalf = engine.units.find((unit) => unit.team === 'enemy')!;
    enemyCalf.x = 288;
    enemyCalf.y = 300;
    enemyCalf.speed = 0;

    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 288, 700).ok).toBe(true);
    const hatchling = engine.units.find((unit) => unit.team === 'player')!;
    hatchling.x = 288;
    hatchling.y = 450;
    engine.step(0.05);
    expect(hatchling.targetId).toBe(`u:${enemyCalf.id}`);

    // A second, closer enemy unit appears: the hatchling keeps its first target.
    forceHand(engine, 'enemy', 'spore-sniper', 10);
    expect(engine.playCard('enemy', 0, 288, 300).ok).toBe(true);
    const sniper = engine.units.find((unit) => unit.kind === 'sniper')!;
    sniper.x = 288;
    sniper.y = 380;
    sniper.speed = 0;
    engine.step(0.05);
    expect(hatchling.targetId).toBe(`u:${enemyCalf.id}`);

    // The first target leaves sight range: the hatchling picks the next thing it sees.
    enemyCalf.x = 536;
    enemyCalf.y = 900;
    engine.step(0.05);
    expect(hatchling.targetId).toBe(`u:${sniper.id}`);
  });

  it('opens only 4 tiles from the river on a side where the side tower is destroyed', () => {
    const engine = makeEngine(23);
    getTower(engine, 'enemy', 'left').health = 0;
    expect(engine.deploymentOpenings('player')).toEqual({ left: true, right: false });
    expect(engine.deploymentOpenings('enemy')).toEqual({ left: false, right: false });

    // Left lane, 4 tiles from the river: open. Farther up: locked.
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 112, 400).ok).toBe(true);
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 112, 300)).toEqual({ ok: false, reason: 'invalid-placement' });
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 464, 400)).toEqual({ ok: false, reason: 'invalid-placement' });

    // Both enemy side towers destroyed: both 4 tile strips are open, the main
    // tower area stays locked.
    getTower(engine, 'enemy', 'right').health = 0;
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 464, 400).ok).toBe(true);
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 464, 300)).toEqual({ ok: false, reason: 'invalid-placement' });
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 464, 320)).toEqual({ ok: false, reason: 'invalid-placement' });

    // The enemy gets the same rule on the player's half.
    getTower(engine, 'player', 'right').health = 0;
    expect(engine.deploymentOpenings('enemy')).toEqual({ left: false, right: true });
    forceHand(engine, 'enemy', 'ember-hatchling', 10);
    expect(engine.playCard('enemy', 0, 464, 640).ok).toBe(true);
    forceHand(engine, 'enemy', 'ember-hatchling', 10);
    expect(engine.playCard('enemy', 0, 464, 700)).toEqual({ ok: false, reason: 'invalid-placement' });
  });

  it('previews which enemy units a dragged building would distract', () => {
    const engine = makeEngine(61);
    forceHand(engine, 'enemy', 'ironhide-calf', 10);
    expect(engine.playCard('enemy', 0, 256, 320).ok).toBe(true);
    const calf = engine.units.find((unit) => unit.team === 'enemy')!;
    calf.x = 400;
    calf.y = 400;
    calf.speed = 0;

    const building = CARDS_BY_ID['decoy-totem'].building!;
    const preview = (x: number, y: number) =>
      engine
        .buildingDistractionTargets('player', x, y, building.radius, building.distractionRange)
        .map((unit) => unit.id);

    // Out of distraction range: no indicator. In range with no target: distracted.
    expect(preview(400, 400 + building.distractionRange + 1)).toEqual([]);
    expect(preview(400, 500)).toContain(calf.id);

    // Calf locks a closer player unit: a farther totem does not distract it.
    forceHand(engine, 'player', 'ember-hatchling', 10);
    expect(engine.playCard('player', 0, 400, 560).ok).toBe(true);
    const ally = engine.units.find((unit) => unit.team === 'player')!;
    ally.x = 400;
    ally.y = 430;
    ally.speed = 0;
    engine.step(0.05);
    expect(calf.targetId).toBe(`u:${ally.id}`);
    expect(preview(400, 500)).not.toContain(calf.id);
    // A closer totem would distract it.
    expect(preview(400, 420)).toContain(calf.id);
    // The calf is not distracted once the building is actually placed far away.
    expect(preview(200, 400)).toEqual([]);
  });

  it('Decoy Totem expires after its lifetime', () => {
    const engine = makeEngine(13);
    forceHand(engine, 'player', 'decoy-totem', 10);
    expect(engine.playCard('player', 0, 288, 760).ok).toBe(true);
    const totem = engine.units.find((unit) => unit.kind === 'totem')!;
    const lifetime = totem.maxLifetime!;
    stepFor(engine, lifetime - 0.2, 0.05);
    expect(engine.units).toContain(totem);
    stepFor(engine, 0.4, 0.05);
    expect(engine.units).not.toContain(totem);
  });

  it('Mending Spring only heals units on its own team, and does not heal Decoy Totem', () => {
    const engine = makeEngine(14);
    forceHand(engine, 'player', 'ironhide-calf', 10);
    engine.playCard('player', 0, 288, 700);
    forceHand(engine, 'enemy', 'ironhide-calf', 10);
    expect(engine.playCard('enemy', 0, 288, 300).ok).toBe(true);
    const playerUnit = engine.units.find((unit) => unit.team === 'player')!;
    const enemyUnit = engine.units.find((unit) => unit.team === 'enemy')!;
    playerUnit.speed = 0;
    enemyUnit.speed = 0;
    playerUnit.health = 400;
    enemyUnit.health = 400;

    forceHand(engine, 'player', 'decoy-totem', 10);
    engine.playCard('player', 0, 268, 690);
    const totem = engine.units.find((unit) => unit.kind === 'totem')!;
    totem.health = 300;

    forceHand(engine, 'player', 'mending-spring', 10);
    engine.playCard('player', 0, 278, 695);
    engine.step(1.0);
    expect(playerUnit.health).toBeCloseTo(485, 1);
    expect(enemyUnit.health).toBe(400);
    expect(totem.health).toBe(300);
  });
});

describe('AI opponent simulation', () => {
  it('never places units or buildings inside a tower, building or rock', () => {
    const engine = new MatchEngine({ playerDeck: DECK, seed: 42, enableBot: true });
    let checked = 0;
    for (let i = 0; i < 1400 && engine.phase !== 'ended'; i += 1) {
      engine.step(0.05);
      for (const event of engine.drainEvents()) {
        if (event.type === 'unit-spawned' && event.team === 'enemy') {
          // Every enemy unit, including Rift Toss hatchlings, starts clear of a tower.
          for (const tower of engine.towers) {
            if (tower.health <= 0) continue;
            expect(distanceToSquare(event.x, event.y, tower.x, tower.y, tower.radius)).toBeGreaterThan(TILE * 0.5 - 0.01);
          }
          checked += 1;
        }
        if (event.type === 'card-played' && event.team === 'enemy') {
          const card = CARDS_BY_ID[event.cardId];
          if (card.unit || card.building) {
            for (const tower of engine.towers) {
              if (tower.health <= 0) continue;
              expect(distanceToSquare(event.x, event.y, tower.x, tower.y, tower.radius)).toBeGreaterThan(TILE * 0.5 - 0.01);
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('plays cards and can win against an idle player', () => {
    const engine = new MatchEngine({ playerDeck: DECK, seed: 42, enableBot: true });
    let aiCardsPlayed = 0;
    let elapsed = 0;
    while (engine.phase !== 'ended' && elapsed < 245) {
      engine.step(0.05);
      elapsed += 0.05;
      for (const event of engine.drainEvents()) {
        if (event.type === 'card-played' && event.team === 'enemy') aiCardsPlayed += 1;
      }
    }
    expect(engine.phase).toBe('ended');
    expect(aiCardsPlayed).toBeGreaterThanOrEqual(5);
    expect(engine.damageDealt.enemy).toBeGreaterThan(0);
    expect(engine.result?.winner).toBe('enemy');
    expect(engine.elapsedSeconds).toBeLessThan(241);
  });
});
