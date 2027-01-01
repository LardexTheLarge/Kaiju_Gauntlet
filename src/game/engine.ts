import {
  ALL_CARD_IDS,
  ARENA,
  ENERGY,
  MATCH,
  OPPONENT,
  TOWERS,
  UNIT_ATTACK_FLASH,
  getCard,
  getUnitConfig,
  isCompleteDeck,
  isCardId,
  type CardDefinition,
  type CardId,
  type Team,
  type TowerSlot,
  type UnitKind,
} from './data';
import {
  arenaHalfAt,
  canPlaceCardAt,
  clamp,
  distance,
  distanceToSquare,
  insideRock,
  isInWaterOffBridge,
  nextWaypoint,
  segmentHitsSquare,
  toPlayableGround,
  type DeploymentOpenings,
  type Point,
} from './pathing';
import { createRng, randomSeed, shuffleCopy, type Rng } from './rng';
import { BattleBot } from './bot';

export type MatchPhase = 'regular' | 'overtime' | 'ended';
export type EntityKind = UnitKind | 'totem';
export type EndReason = 'main-tower' | 'overtime-damage' | 'overtime-tie';
export type DamageCause = 'unit' | 'tower' | 'spell';

export interface UnitEntity {
  id: number;
  team: Team;
  cardId: CardId;
  kind: EntityKind;
  x: number;
  y: number;
  /** Body (hit box) radius in pixels. */
  radius: number;
  /** Asset radius in pixels, used to draw the card character and its ring. */
  visualRadius: number;
  /** Body mass: in a collision the lighter body moves more. */
  mass: number;
  health: number;
  maxHealth: number;
  damage: number;
  hitSpeed: number;
  /** Edge-to-edge attack reach in pixels. */
  range: number;
  speed: number;
  aggroRange: number;
  /** Lane the unit was placed on. It stays on this lane unless a target pulls it. */
  lane: 'left' | 'right';
  buildingOnly: boolean;
  isBuilding: boolean;
  /** Distraction range in pixels: a building pulls closer enemy units in range; 0 for units. */
  distractionRange: number;
  lifetime: number | null;
  maxLifetime: number | null;
  targetId: string | null;
  attackCooldown: number;
  hitFlash: number;
  attackFlash: number;
  moving: boolean;
  facingX: number;
  facingY: number;
  spawnedAt: number;
}

export interface TowerEntity {
  id: string;
  team: Team;
  slot: TowerSlot;
  x: number;
  y: number;
  /** Hit box half-size in pixels. */
  radius: number;
  /** Asset half-size in pixels, used for drawing and the health bar. */
  visualRadius: number;
  health: number;
  maxHealth: number;
  damage: number;
  hitSpeed: number;
  range: number;
  /** Ref id of the current target, kept until it dies or leaves range. */
  targetId: string | null;
  attackCooldown: number;
  hitFlash: number;
  attackFlash: number;
}

export interface PendingSpell {
  id: number;
  kind: 'meteor' | 'rift';
  team: Team;
  cardId: CardId;
  x: number;
  y: number;
  radius: number;
  remaining: number;
  delay: number;
  damage: number;
  towerMultiplier: number;
  spawnCardId?: CardId;
}

export interface HealZone {
  id: number;
  team: Team;
  cardId: CardId;
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
  healPerSecond: number;
}

export interface MatchResult {
  winner: Team | 'draw';
  reason: EndReason;
}

export type BattleEvent =
  | { type: 'card-played'; team: Team; cardId: CardId; x: number; y: number }
  | {
      type: 'unit-spawned';
      team: Team;
      cardId: CardId;
      kind: EntityKind;
      unitId: number;
      x: number;
      y: number;
      radius: number;
    }
  | {
      type: 'unit-damaged';
      team: Team;
      cardId: CardId;
      kind: EntityKind;
      unitId: number;
      x: number;
      y: number;
      amount: number;
      cause: DamageCause;
    }
  | {
      type: 'unit-died';
      team: Team;
      cardId: CardId;
      kind: EntityKind;
      unitId: number;
      x: number;
      y: number;
      radius: number;
    }
  | {
      type: 'unit-attack';
      team: Team;
      unitId: number;
      cardId: CardId;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      ranged: boolean;
    }
  | {
      type: 'tower-attack';
      team: Team;
      towerId: string;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
    }
  | {
      type: 'tower-damaged';
      team: Team;
      towerId: string;
      slot: TowerSlot;
      x: number;
      y: number;
      amount: number;
      source: 'unit' | 'spell';
    }
  | { type: 'tower-destroyed'; team: Team; towerId: string; slot: TowerSlot; x: number; y: number }
  | { type: 'main-exposed'; team: Team; towerId: string; x: number; y: number }
  | {
      type: 'spell-cast';
      kind: 'meteor' | 'rift';
      team: Team;
      cardId: CardId;
      x: number;
      y: number;
      radius: number;
      delay: number;
    }
  | {
      type: 'spell-impact';
      kind: 'meteor' | 'rift';
      team: Team;
      cardId: CardId;
      x: number;
      y: number;
      radius: number;
      hitUnits: number;
      hitTowers: number;
    }
  | { type: 'phase-changed'; phase: 'surge' | 'overtime'; multiplier: number }
  | { type: 'game-over'; winner: Team | 'draw'; reason: EndReason };

export type PlayFailureReason =
  | 'match-ended'
  | 'invalid-hand'
  | 'not-enough-energy'
  | 'invalid-placement';

export type PlayResult =
  | { ok: true; card: CardDefinition }
  | { ok: false; reason: PlayFailureReason };

export interface MatchOptions {
  playerDeck: string[];
  enemyDeck?: string[];
  seed?: number;
  /** Set false to control both sides from code (tests or future hot-seat). */
  enableBot?: boolean;
}

interface ResolvedTarget {
  refId: string;
  kind: 'unit' | 'tower';
  entity: UnitEntity | TowerEntity;
  x: number;
  y: number;
  radius: number;
}

/** Position and team shared by units and towers when they pick a target. */
type TargetingBody = Pick<UnitEntity, 'team' | 'x' | 'y' | 'radius'>;

const OTHER_TEAM: Record<Team, Team> = { player: 'enemy', enemy: 'player' };
const TICK_CHUNK = 0.05;
const MAX_STEP = 5;
/** Extra sight reach a locked unit target keeps before it is dropped (half a tile). */
const SIGHT_DROP_MARGIN = ARENA.tile * 0.5;

export function otherTeam(team: Team): Team {
  return OTHER_TEAM[team];
}

export class MatchEngine {
  readonly opponentName = OPPONENT.name;
  readonly rng: Rng;

  phase: MatchPhase = 'regular';
  timeLeft: number = MATCH.regularDuration;
  elapsed = 0;
  endedAt: number | null = null;
  result: MatchResult | null = null;

  readonly energy: Record<Team, number> = {
    player: ENERGY.start,
    enemy: ENERGY.start,
  };
  readonly decks: Record<Team, CardId[]>;
  readonly hands: Record<Team, CardId[]>;
  readonly cycles: Record<Team, CardId[]>;
  readonly damageDealt: Record<Team, number> = { player: 0, enemy: 0 };

  towers: TowerEntity[] = [];
  units: UnitEntity[] = [];
  pendingSpells: PendingSpell[] = [];
  healZones: HealZone[] = [];

  private nextEntityId = 1;
  private events: BattleEvent[] = [];
  private surgeAnnounced = false;
  private readonly bot: BattleBot | null;

  constructor(options: MatchOptions) {
    if (!isCompleteDeck(options.playerDeck)) {
      throw new Error(`A battle deck must hold ${MATCH.deckSize} different cards.`);
    }
    const enemyDeck = options.enemyDeck ?? ALL_CARD_IDS;
    if (!isCompleteDeck(enemyDeck)) {
      throw new Error(`The enemy deck must hold ${MATCH.deckSize} different cards.`);
    }

    this.rng = createRng(options.seed ?? randomSeed());
    this.decks = {
      player: options.playerDeck.filter(isCardId),
      enemy: enemyDeck.filter(isCardId),
    };
    this.hands = { player: [], enemy: [] };
    this.cycles = { player: [], enemy: [] };
    this.dealOpeningHands();
    this.createTowers();

    this.bot =
      options.enableBot === false ? null : new BattleBot(this, this.rng);
  }

  // ---------------------------------------------------------------------------
  // Public read helpers
  // ---------------------------------------------------------------------------

  get energyMultiplier(): number {
    if (this.phase === 'overtime') return MATCH.overtimeMultiplier;
    if (this.phase === 'regular' && this.timeLeft <= MATCH.surgeAtRemaining) {
      return MATCH.surgeMultiplier;
    }
    return 1;
  }

  get energyPerSecond(): number {
    return (1 / ENERGY.secondsPerPoint) * this.energyMultiplier;
  }

  get elapsedSeconds(): number {
    return this.phase === 'ended' ? (this.endedAt ?? this.elapsed) : this.elapsed;
  }

  /** True when a team's main tower can be attacked (at least one side tower fell). */
  isMainExposed(team: Team): boolean {
    return this.towers.some(
      (tower) => tower.team === team && tower.slot !== 'main' && tower.health <= 0,
    );
  }

  /**
   * Sides of the opponent's half that are open to this team. A side opens when
   * the opponent's side tower on that lane is destroyed.
   */
  deploymentOpenings(team: Team): DeploymentOpenings {
    const enemyTeam = otherTeam(team);
    const fell = (slot: TowerSlot): boolean =>
      this.towers.some(
        (tower) => tower.team === enemyTeam && tower.slot === slot && tower.health <= 0,
      );
    return { left: fell('left'), right: fell('right') };
  }

  isTowerTargetable(tower: TowerEntity): boolean {
    if (tower.health <= 0) return false;
    return tower.slot !== 'main' || this.isMainExposed(tower.team);
  }

  /**
   * A tower shoots when it is a side tower, or when its main tower is exposed
   * or has taken damage from any source.
   */
  isTowerAwake(tower: TowerEntity): boolean {
    if (tower.slot !== 'main') return true;
    return this.isMainExposed(tower.team) || tower.health < tower.maxHealth;
  }

  towersStanding(team: Team): number {
    return this.towers.filter((tower) => tower.team === team && tower.health > 0).length;
  }

  towerHealth(team: Team): number {
    return this.towers
      .filter((tower) => tower.team === team)
      .reduce((sum, tower) => sum + Math.max(0, tower.health), 0);
  }

  drainEvents(): BattleEvent[] {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  // ---------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------

  private dealOpeningHands(): void {
    for (const team of ['player', 'enemy'] as Team[]) {
      const pool = shuffleCopy(this.decks[team], this.rng);
      this.hands[team] = pool.slice(0, MATCH.handSize);
      this.cycles[team] = pool.slice(MATCH.handSize);
    }
  }

  private createTowers(): void {
    const order: TowerSlot[] = ['left', 'right', 'main'];
    for (const team of ['player', 'enemy'] as Team[]) {
      for (const slot of order) {
        const cfg = slot === 'main' ? TOWERS.main : TOWERS.side;
        const pos = ARENA.towerPositions[team][slot];
        this.towers.push({
          id: `${team}-${slot}`,
          team,
          slot,
          x: pos.x,
          y: pos.y,
          radius: cfg.radius,
          visualRadius: cfg.visualRadius,
          health: cfg.health,
          maxHealth: cfg.health,
          damage: cfg.damage,
          hitSpeed: cfg.hitSpeed,
          range: cfg.range,
          targetId: null,
          attackCooldown: 0.4,
          hitFlash: 0,
          attackFlash: 0,
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Playing cards
  // ---------------------------------------------------------------------------

  playCard(team: Team, handIndex: number, x: number, y: number): PlayResult {
    if (this.phase === 'ended') return { ok: false, reason: 'match-ended' };

    const hand = this.hands[team];
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= hand.length) {
      return { ok: false, reason: 'invalid-hand' };
    }

    const cardId = hand[handIndex];
    const card = getCard(cardId);
    if (this.energy[team] + 1e-9 < card.cost) {
      return { ok: false, reason: 'not-enough-energy' };
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { ok: false, reason: 'invalid-placement' };
    }
    if (!this.canPlaceCard(card, team, x, y)) {
      return { ok: false, reason: 'invalid-placement' };
    }

    this.energy[team] = Math.max(0, this.energy[team] - card.cost);
    hand.splice(handIndex, 1);
    this.advanceCycle(team, cardId);
    this.emit({ type: 'card-played', team, cardId, x, y });

    if (card.spell) {
      const spell = card.spell;
      if (spell.kind === 'meteor' || spell.kind === 'rift') {
        const pending: PendingSpell = {
          id: this.nextEntityId++,
          kind: spell.kind,
          team,
          cardId,
          x,
          y,
          radius: spell.radius,
          remaining: spell.delay,
          delay: spell.delay,
          damage: spell.damage,
          towerMultiplier: spell.towerMultiplier,
          ...(spell.kind === 'rift' ? { spawnCardId: spell.spawnCardId } : {}),
        };
        this.pendingSpells.push(pending);
        this.emit({
          type: 'spell-cast',
          kind: spell.kind,
          team,
          cardId,
          x,
          y,
          radius: spell.radius,
          delay: spell.delay,
        });
      } else {
        this.healZones.push({
          id: this.nextEntityId++,
          team,
          cardId,
          x,
          y,
          radius: spell.radius,
          remaining: spell.duration,
          duration: spell.duration,
          healPerSecond: spell.healPerSecond,
        });
      }
    } else if (card.unit) {
      this.spawnUnit(team, cardId, x, y);
    } else if (card.building) {
      this.spawnTotem(team, cardId, x, y);
    }

    return { ok: true, card };
  }

  /** Body radius of a card footprint: radius for units and buildings, null for spells. */
  private cardBodyRadius(card: CardDefinition): number | null {
    if (card.building) return card.building.radius;
    if (card.unit) return card.unit.radius;
    return null;
  }

  /**
   * True when a card may be placed at (x, y) for a team: the normal half and
   * open-side rule, then the card's tile must not overlap a standing tower
   * footprint, a rock or a standing building. This applies to both
   * teams. Tiles that touch a tower footprint (1 tile away from the tower) are
   * legal; the body is pushed clear on spawn.
   */
  canPlaceCard(card: CardDefinition, team: Team, x: number, y: number): boolean {
    if (!canPlaceCardAt(card, team, x, y, this.deploymentOpenings(team))) return false;
    const body = this.cardBodyRadius(card);
    if (body === null) return true; // spells have no body
    const tileHalf = ARENA.tile * 0.5;
    for (const tower of this.towers) {
      if (tower.health <= 0) continue;
      if (distanceToSquare(x, y, tower.x, tower.y, tower.radius) < tileHalf - 0.01) return false;
    }
    for (const rock of ARENA.rocks) {
      if (distanceToSquare(x, y, rock.x, rock.y, tileHalf) < tileHalf - 0.01) return false;
    }
    for (const unit of this.units) {
      if (!unit.isBuilding || unit.health <= 0) continue;
      if (distance(x, y, unit.x, unit.y) < tileHalf + unit.radius * 0.5) return false;
    }
    return true;
  }

  /**
   * Cycle rule: the hand plus the hidden cycle always hold all 8 cards (4 + 4).
   * A played card goes to the back of the cycle; the front card enters the hand.
   */
  private advanceCycle(team: Team, playedCardId: CardId): void {
    const hand = this.hands[team];
    const cycle = this.cycles[team];
    cycle.push(playedCardId);
    const next = cycle.shift();
    hand.push(next ?? playedCardId);
  }

  private spawnUnit(team: Team, cardId: CardId, x: number, y: number): UnitEntity {
    const card = getCard(cardId);
    const cfg = getUnitConfig(card);
    const unit: UnitEntity = {
      id: this.nextEntityId++,
      team,
      cardId,
      kind: cfg.kind,
      x,
      y,
      visualRadius: cfg.visualRadius,
      radius: cfg.radius,
      health: cfg.health,
      maxHealth: cfg.health,
      damage: cfg.damage,
      hitSpeed: cfg.hitSpeed,
      range: cfg.range,
      speed: cfg.speed,
      mass: cfg.mass,
      aggroRange: cfg.aggroRange,
      lane: x < ARENA.width / 2 ? 'left' : 'right',
      buildingOnly: cfg.targets === 'buildingsAndTowers',
      isBuilding: false,
      distractionRange: 0,
      lifetime: null,
      maxLifetime: null,
      targetId: null,
      attackCooldown: 0.3,
      hitFlash: 0,
      attackFlash: 0,
      moving: false,
      facingX: 0,
      facingY: team === 'player' ? -1 : 1,
      spawnedAt: this.elapsed,
    };
    this.units.push(unit);
    this.emit({
      type: 'unit-spawned',
      team,
      cardId,
      kind: unit.kind,
      unitId: unit.id,
      x: unit.x,
      y: unit.y,
      // FX size follows the asset, not the smaller hit box.
      radius: unit.visualRadius,
    });
    return unit;
  }

  private spawnTotem(team: Team, cardId: CardId, x: number, y: number): UnitEntity {
    const card = getCard(cardId);
    const cfg = card.building;
    if (!cfg) throw new Error(`${card.name} is not a building card.`);
    const totem: UnitEntity = {
      id: this.nextEntityId++,
      team,
      cardId,
      kind: 'totem',
      x,
      y,
      visualRadius: cfg.radius,
      radius: cfg.radius,
      mass: 60,
      health: cfg.health,
      maxHealth: cfg.health,
      damage: 0,
      hitSpeed: 0,
      range: 0,
      speed: 0,
      aggroRange: 0,
      lane: x < ARENA.width / 2 ? 'left' : 'right',
      buildingOnly: true,
      isBuilding: true,
      distractionRange: cfg.distractionRange,
      lifetime: cfg.lifetime,
      maxLifetime: cfg.lifetime,
      targetId: null,
      attackCooldown: 0,
      hitFlash: 0,
      attackFlash: 0,
      moving: false,
      facingX: 0,
      facingY: team === 'player' ? -1 : 1,
      spawnedAt: this.elapsed,
    };
    this.units.push(totem);
    this.emit({
      type: 'unit-spawned',
      team,
      cardId,
      kind: 'totem',
      unitId: totem.id,
      x: totem.x,
      y: totem.y,
      radius: totem.visualRadius,
    });
    return totem;
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------

  step(dt: number): void {
    if (this.phase === 'ended' || !Number.isFinite(dt) || dt <= 0) return;
    let remaining = Math.min(dt, MAX_STEP);
    while (remaining > 1e-9 && !this.matchIsOver()) {
      const chunk = Math.min(remaining, TICK_CHUNK);
      this.tick(chunk);
      remaining -= chunk;
    }
  }

  /** Helper so TypeScript does not assume the phase survives method calls unchanged. */
  private matchIsOver(): boolean {
    return this.phase === 'ended';
  }

  private tick(h: number): void {
    this.gainEnergy(h);
    this.elapsed += h;
    this.advanceClock(h);
    if (this.matchIsOver()) return;

    this.bot?.update(h);
    if (this.matchIsOver()) return;

    this.updatePendingSpells(h);
    if (this.matchIsOver()) return;

    this.updateHealZones(h);
    this.updateUnits(h);
    if (this.matchIsOver()) return;

    this.updateTowers(h);
    this.removeDeadUnits();
  }

  private gainEnergy(h: number): void {
    const gain = (h / ENERGY.secondsPerPoint) * this.energyMultiplier;
    for (const team of ['player', 'enemy'] as Team[]) {
      this.energy[team] = Math.min(ENERGY.max, this.energy[team] + gain);
    }
  }

  private advanceClock(h: number): void {
    if (this.phase === 'regular') {
      this.timeLeft -= h;
      if (!this.surgeAnnounced && this.timeLeft <= MATCH.surgeAtRemaining) {
        this.surgeAnnounced = true;
        this.emit({
          type: 'phase-changed',
          phase: 'surge',
          multiplier: MATCH.surgeMultiplier,
        });
      }
      if (this.timeLeft <= 0) {
        // Carry the tiny overshoot so overtime keeps its full length.
        this.timeLeft += MATCH.overtimeDuration;
        this.phase = 'overtime';
        this.emit({
          type: 'phase-changed',
          phase: 'overtime',
          multiplier: MATCH.overtimeMultiplier,
        });
      }
      return;
    }

    if (this.phase === 'overtime') {
      this.timeLeft -= h;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.resolveOvertime();
      }
    }
  }

  private resolveOvertime(): void {
    const playerDamage = this.damageDealt.player;
    const enemyDamage = this.damageDealt.enemy;
    if (playerDamage > enemyDamage) {
      this.endMatch('player', 'overtime-damage');
    } else if (enemyDamage > playerDamage) {
      this.endMatch('enemy', 'overtime-damage');
    } else {
      this.endMatch('draw', 'overtime-tie');
    }
  }

  private endMatch(winner: Team | 'draw', reason: EndReason): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.endedAt = this.elapsed;
    this.result = { winner, reason };
    this.emit({ type: 'game-over', winner, reason });
  }

  // ---------------------------------------------------------------------------
  // Spells and healing
  // ---------------------------------------------------------------------------

  private updatePendingSpells(h: number): void {
    for (let i = this.pendingSpells.length - 1; i >= 0; i -= 1) {
      const pending = this.pendingSpells[i];
      pending.remaining -= h;
      if (pending.remaining > 0) continue;
      this.pendingSpells.splice(i, 1);
      this.resolveSpell(pending);
      if (this.phase === 'ended') return;
    }
  }

  private resolveSpell(spell: PendingSpell): void {
    const reach = (x: number, y: number, radius: number) =>
      distance(spell.x, spell.y, x, y) <= spell.radius + radius * 0.55;

    // Spells can hit every enemy tower in the blast, including a main tower
    // whose side towers still stand. A damaged main tower wakes up.
    const hitTowers = this.towers.filter(
      (tower) =>
        tower.team !== spell.team &&
        tower.health > 0 &&
        distanceToSquare(spell.x, spell.y, tower.x, tower.y, tower.radius) <= spell.radius,
    );
    const hitUnits = this.units.filter(
      (unit) =>
        unit.team !== spell.team &&
        unit.health > 0 &&
        reach(unit.x, unit.y, unit.radius),
    );

    this.emit({
      type: 'spell-impact',
      kind: spell.kind,
      team: spell.team,
      cardId: spell.cardId,
      x: spell.x,
      y: spell.y,
      radius: spell.radius,
      hitUnits: hitUnits.length,
      hitTowers: hitTowers.length,
    });

    for (const unit of hitUnits) {
      this.damageUnit(unit, spell.damage, 'spell');
    }

    for (const tower of hitTowers) {
      if (this.phase === 'ended') return;
      this.damageTower(tower, spell.damage * spell.towerMultiplier, 'spell');
    }
    if (this.phase === 'ended') return;

    if (spell.kind === 'rift' && spell.spawnCardId) {
      const spawn = this.groundSpawnPoint(spell.spawnCardId, spell.x, spell.y);
      this.spawnUnit(spell.team, spell.spawnCardId, spawn.x, spawn.y);
    }
  }

  /**
   * Nearest free ground point for a unit spawned by a spell: not in water off
   * a bridge, not inside a standing tower, building or rock, and inside
   * the arena. So a Rift Toss cast onto a tower never drops a unit in it.
   */
  private groundSpawnPoint(cardId: CardId, x: number, y: number): Point {
    const radius = getCard(cardId).unit?.radius ?? 0;
    const b = ARENA.bounds;
    const blocked = (px: number, py: number): boolean => {
      if (px < b.left + radius || px > b.right - radius) return true;
      if (py < b.top + radius || py > b.bottom - radius) return true;
      if (isInWaterOffBridge(px, py)) return true;
      if (insideRock(px, py, radius)) return true;
      for (const tower of this.towers) {
        if (tower.health <= 0) continue;
        if (distanceToSquare(px, py, tower.x, tower.y, tower.radius) < radius) return true;
      }
      for (const unit of this.units) {
        if (!unit.isBuilding || unit.health <= 0) continue;
        if (distance(px, py, unit.x, unit.y) < radius + unit.radius) return true;
      }
      return false;
    };
    const start = toPlayableGround(x, y, 10);
    if (!blocked(start.x, start.y)) return start;
    let best = start;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let dy = -6; dy <= 6; dy += 1) {
      for (let dx = -6; dx <= 6; dx += 1) {
        const candidate = toPlayableGround(x + dx * ARENA.tile, y + dy * ARENA.tile, 10);
        if (blocked(candidate.x, candidate.y)) continue;
        const d = distance(candidate.x, candidate.y, x, y);
        if (d < bestDist) {
          bestDist = d;
          best = candidate;
        }
      }
    }
    return best;
  }

  private updateHealZones(h: number): void {
    if (this.healZones.length > 0) {
      for (const unit of this.units) {
        if (unit.isBuilding || unit.health <= 0 || unit.health >= unit.maxHealth) continue;
        let bestRate = 0;
        for (const zone of this.healZones) {
          if (zone.team !== unit.team) continue;
          if (distance(zone.x, zone.y, unit.x, unit.y) > zone.radius + unit.radius * 0.35) {
            continue;
          }
          // Mending Spring does not stack with itself: take the strongest rate.
          bestRate = Math.max(bestRate, zone.healPerSecond);
        }
        if (bestRate > 0) {
          unit.health = Math.min(unit.maxHealth, unit.health + bestRate * h);
        }
      }

      for (let i = this.healZones.length - 1; i >= 0; i -= 1) {
        this.healZones[i].remaining -= h;
        if (this.healZones[i].remaining <= 1e-9) {
          this.healZones.splice(i, 1);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Units
  // ---------------------------------------------------------------------------

  private updateUnits(h: number): void {
    for (const unit of this.units) {
      if (unit.health <= 0) continue;

      unit.hitFlash = Math.max(0, unit.hitFlash - h);
      unit.attackFlash = Math.max(0, unit.attackFlash - h);

      if (unit.isBuilding) {
        unit.moving = false;
        if (unit.lifetime !== null) {
          unit.lifetime -= h;
          if (unit.lifetime <= 0) {
            unit.lifetime = 0;
            unit.health = 0;
          }
        }
        continue;
      }

      if (unit.attackCooldown > 0) unit.attackCooldown -= h;

      // Keep the first target the unit saw until it dies or leaves sight range.
      let target = this.resolveTarget(unit.targetId);
      if (target && !this.targetStillInSight(unit, target)) target = null;
      if (!target) {
        // No target yet: chooseTarget already lets a Decoy Totem win only when
        // it is closer than the first unit or tower the unit sees.
        target = this.chooseTarget(unit);
        unit.targetId = target ? target.refId : null;
      } else {
        // A locked unit switches to a Decoy Totem only when the totem is closer
        // to it than its current target. A melee unit also switches to an enemy
        // unit right next to it; ranged units keep their first target and only
        // change it when it dies, leaves sight range, or a totem pulls them.
        const pull = this.totemInRange(unit);
        if (pull && this.totemBeatsTarget(unit, pull, target)) {
          if (target.refId !== `u:${pull.id}`) {
            target = this.unitTarget(pull);
            unit.targetId = target.refId;
          }
        } else if (unit.range < ARENA.rangedAttackMin) {
          const close = this.closeEnemyUnit(unit, unit.buildingOnly);
          if (close && target.refId !== `u:${close.id}`) {
            target = this.unitTarget(close);
            unit.targetId = target.refId;
          }
        }
      }
      if (!target) {
        // Nothing in sight: head for the next tower. The lane road is only a
        // suggestion, so the unit walks straight at the tower and lets the
        // steering go around other towers and bodies.
        const goal = this.marchTower(unit);
        if (!goal) {
          unit.moving = false;
          continue;
        }
        this.moveUnitToward(unit, goal.x, goal.y, h, `t:${goal.id}`);
        continue;
      }

      const dx = target.x - unit.x;
      const dy = target.y - unit.y;
      const dist = Math.hypot(dx, dy);
      // Gap between the two bodies (0 when the bodies touch).
      const gap =
        target.kind === 'tower'
          ? Math.max(
              0,
              distanceToSquare(
                unit.x,
                unit.y,
                target.x,
                target.y,
                target.radius,
              ) - unit.radius,
            )
          : Math.max(0, dist - target.radius - unit.radius);

      if (gap <= unit.range + 0.5) {
        unit.moving = false;
        if (dist > 0.001) {
          unit.facingX = dx / dist;
          unit.facingY = dy / dist;
        }
        if (unit.attackCooldown <= 0) {
          unit.attackCooldown = unit.hitSpeed;
          unit.attackFlash = UNIT_ATTACK_FLASH;
          this.emit({
            type: 'unit-attack',
            team: unit.team,
            unitId: unit.id,
            cardId: unit.cardId,
            fromX: unit.x,
            fromY: unit.y,
            toX: target.x,
            toY: target.y,
            ranged: unit.range >= ARENA.rangedAttackMin,
          });
          if (target.kind === 'unit') {
            this.damageUnit(target.entity as UnitEntity, unit.damage, 'unit');
          } else {
            this.damageTower(target.entity as TowerEntity, unit.damage, 'unit');
          }
          if (this.phase === 'ended') return;
        }
        continue;
      }

      this.moveUnitToward(unit, target.x, target.y, h, target.refId);
    }

    this.resolveBodies();
  }

  /**
   * Moves a unit toward a goal. The goal direction comes from the bridge-aware
   * waypoint (the lane road is only a suggestion; units walk straight at their
   * goal and never take road corners on purpose). Before moving, a short
   * steering step turns the unit around tower footprints and around enemy
   * bodies in its way. Allied units are never steered around: a unit keeps
   * walking forward and slips past an ally in front with the body collision,
   * so allies do not get stuck on each other at choke points such as a
   * bridge. Detours that would need water or the arena edge are skipped, so a
   * heavy unit in a choke point pushes through.
   */
  private moveUnitToward(
    unit: UnitEntity,
    targetX: number,
    targetY: number,
    h: number,
    ignoreRef: string | null = null,
  ): void {
    const waypoint = nextWaypoint(unit, { x: targetX, y: targetY });
    const steer = this.steerPoint(unit, waypoint.x, waypoint.y, ignoreRef);
    const wx = steer.x - unit.x;
    const wy = steer.y - unit.y;
    const wlen = Math.hypot(wx, wy);
    if (wlen <= 1e-6) {
      unit.moving = false;
      return;
    }
    const stepLength = Math.min(wlen, unit.speed * h);
    unit.x = clamp(unit.x + (wx / wlen) * stepLength, ARENA.bounds.left, ARENA.bounds.right);
    unit.y = clamp(unit.y + (wy / wlen) * stepLength, ARENA.bounds.top, ARENA.bounds.bottom);
    unit.facingX = wx / wlen;
    unit.facingY = wy / wlen;
    unit.moving = true;
    // Keep a ground unit from ever sliding into the river outside a bridge.
    this.keepOnGround(unit);
  }

  /** True when a point is inside the playable area and not in water off a bridge. */
  private isWalkablePoint(x: number, y: number): boolean {
    const b = ARENA.bounds;
    if (x < b.left || x > b.right || y < b.top || y > b.bottom) return false;
    if (insideRock(x, y, ARENA.tile * 0.15)) return false;
    return !isInWaterOffBridge(x, y);
  }

  /**
   * Remaining walk length from a corner of a tower's clear square to a target.
   * When the straight line to the target is clear of the tower's collision
   * square it is the plain distance; when the same tower still blocks it, the
   * cost routes around one more corner, so a corner the unit already stands
   * on is never scored as a free diagonal.
   */
  private legCost(
    cx: number,
    cy: number,
    tx: number,
    ty: number,
    tower: { x: number; y: number },
    contact: number,
    half: number,
  ): number {
    if (!segmentHitsSquare(cx, cy, tx, ty, tower.x, tower.y, contact)) {
      return distance(cx, cy, tx, ty);
    }
    let best = Number.POSITIVE_INFINITY;
    for (const rawNx of [tower.x - half, tower.x + half]) {
      for (const rawNy of [tower.y - half, tower.y + half]) {
        // Keep a corner inside the arena, so units behind a tower near the edge
        // still get a walkable corner to route around.
        const nx = clamp(rawNx, ARENA.bounds.left, ARENA.bounds.right);
        const ny = clamp(rawNy, ARENA.bounds.top, ARENA.bounds.bottom);
        if (distance(cx, cy, nx, ny) < 1) continue;
        if (!this.isWalkablePoint(nx, ny)) continue;
        if (segmentHitsSquare(cx, cy, nx, ny, tower.x, tower.y, contact)) continue;
        best = Math.min(best, distance(cx, cy, nx, ny) + distance(nx, ny, tx, ty));
      }
    }
    return best;
  }

  /**
   * Steering for one step toward a goal point. When the straight line to the
   * goal is clear, the goal itself is returned. When a standing tower footprint
   * blocks the line, the unit aims for the visible corner of the inflated tower
   * square that gives the shorter detour. When an enemy body blocks the line,
   * the unit aims for a point beside and slightly past that body, on the side
   * with the shorter detour, so it runs around the enemy. Allied bodies are
   * ignored here so the unit keeps moving forward and slips past them. The
   * goal is the unit's current target (or locked tower), so that target is
   * never avoided.
   */
  private steerPoint(
    unit: UnitEntity,
    goalX: number,
    goalY: number,
    ignoreRef: string | null,
  ): Point {
    let tx = goalX;
    let ty = goalY;

    const towers = this.towers.filter(
      (tower) => tower.health > 0 && ignoreRef !== `t:${tower.id}`,
    );
    const towerMargin = ARENA.tile * 0.2;
    for (let pass = 0; pass < 3; pass += 1) {
      let corner: Point | null = null;
      let cornerScore = Number.POSITIVE_INFINITY;
      for (const tower of towers) {
        // Collision square of the tower for this body: the footprint grown by
        // the unit radius. Corners sit a little outside it so the body clears
        // the wall while it walks around.
        const contact = tower.radius + unit.radius - 0.25;
        const half = tower.radius + unit.radius + towerMargin;
        const pressed =
          distanceToSquare(unit.x, unit.y, tower.x, tower.y, tower.radius) < unit.radius;
        // A pressed unit ignores its own overlap and only turns aside when the
        // line ahead actually enters the tower footprint.
        const blockHalf = pressed ? tower.radius : contact;
        if (!segmentHitsSquare(unit.x, unit.y, tx, ty, tower.x, tower.y, blockHalf)) continue;
        for (const rawCx of [tower.x - half, tower.x + half]) {
          for (const rawCy of [tower.y - half, tower.y + half]) {
            // Keep a corner inside the arena, so a unit behind a tower near the
            // top or bottom edge can aim straight for the tower's side corner.
            const cx = clamp(rawCx, ARENA.bounds.left, ARENA.bounds.right);
            const cy = clamp(rawCy, ARENA.bounds.top, ARENA.bounds.bottom);
            if (!this.isWalkablePoint(cx, cy)) continue;
            // The corner the unit already stands on is no steering target.
            if (distance(unit.x, unit.y, cx, cy) < 1) continue;
            // A pressed unit slides along the wall to a walkable corner; any
            // other unit only takes a corner it can walk to in a straight line.
            if (!pressed && segmentHitsSquare(unit.x, unit.y, cx, cy, tower.x, tower.y, contact)) {
              continue;
            }
            const score =
              distance(unit.x, unit.y, cx, cy) + this.legCost(cx, cy, tx, ty, tower, contact, half);
            if (score < cornerScore) {
              cornerScore = score;
              corner = { x: cx, y: cy };
            }
          }
        }
      }
      if (!corner) break;
      tx = corner.x;
      ty = corner.y;
    }

    // Closest blocking body on the way to the (possibly tower-detoured) point.
    let blocker: UnitEntity | null = null;
    let blockerClearance = 0;
    let blockerDistance = Number.POSITIVE_INFINITY;
    const segX = tx - unit.x;
    const segY = ty - unit.y;
    const segLen = Math.hypot(segX, segY);
    if (segLen > 1e-6) {
      for (const other of this.units) {
        if (other === unit || other.health <= 0 || ignoreRef === `u:${other.id}`) continue;
        // Allies are not avoided by steering: the unit walks straight on and
        // the body collision lets it slip past the ally in front.
        if (other.team === unit.team) continue;
        const clearance = unit.radius + other.radius + ARENA.tile * 0.15;
        const toX = other.x - unit.x;
        const toY = other.y - unit.y;
        const centerDistance = Math.hypot(toX, toY);
        if (centerDistance <= clearance) continue; // Already touching: let body collisions handle it.
        if (centerDistance > segLen + clearance) continue;
        const t = clamp((toX * segX + toY * segY) / (segLen * segLen), 0, 1);
        const nearX = unit.x + segX * t;
        const nearY = unit.y + segY * t;
        if (distance(nearX, nearY, other.x, other.y) >= clearance) continue;
        if (centerDistance < blockerDistance) {
          blocker = other;
          blockerDistance = centerDistance;
          blockerClearance = clearance;
        }
      }
    }

    if (blocker) {
      // Pass the blocker on the side that costs less, with a small bias to
      // keep the side the unit is already facing.
      const toGoalX = tx - blocker.x;
      const toGoalY = ty - blocker.y;
      const goalLen = Math.hypot(toGoalX, toGoalY);
      const gx = goalLen > 1e-6 ? toGoalX / goalLen : 0;
      const gy = goalLen > 1e-6 ? toGoalY / goalLen : 0;
      const r = blockerClearance;
      let best: Point | null = null;
      let bestScore = Number.POSITIVE_INFINITY;
      for (const sign of [1, -1]) {
        const sx = blocker.x - gy * r * sign + gx * r * 0.8;
        const sy = blocker.y + gx * r * sign + gy * r * 0.8;
        if (!this.isWalkablePoint(sx, sy)) continue;
        let score = distance(unit.x, unit.y, sx, sy) + distance(sx, sy, tx, ty);
        const sdx = sx - unit.x;
        const sdy = sy - unit.y;
        const slen = Math.hypot(sdx, sdy) || 1;
        score -= ((sdx * unit.facingX + sdy * unit.facingY) / slen) * 4;
        if (score < bestScore) {
          bestScore = score;
          best = { x: sx, y: sy };
        }
      }
      if (best) {
        tx = best.x;
        ty = best.y;
      }
    }
    return { x: tx, y: ty };
  }

  /**
   * Keeps a ground body inside the arena and off the water outside a bridge.
   */
  private keepOnGround(unit: UnitEntity): void {
    unit.x = clamp(unit.x, ARENA.bounds.left, ARENA.bounds.right);
    unit.y = clamp(unit.y, ARENA.bounds.top, ARENA.bounds.bottom);
    if (
      arenaHalfAt(unit.y) === 'water' &&
      !ARENA.bridges.some((bridge) => Math.abs(unit.x - bridge.x) <= ARENA.bridgeHalfWidth)
    ) {
      const nearest = ARENA.bridges.reduce((best, bridge) =>
        Math.abs(unit.x - bridge.x) < Math.abs(unit.x - best.x) ? bridge : best,
      );
      unit.x = nearest.x;
    }
  }

  /** Pushes a body out of a square tower footprint. Towers never move. */
  private pushOutOfSquare(unit: UnitEntity, cx: number, cy: number, half: number): void {
    const minX = cx - half;
    const maxX = cx + half;
    const minY = cy - half;
    const maxY = cy + half;
    const nearX = clamp(unit.x, minX, maxX);
    const nearY = clamp(unit.y, minY, maxY);
    const dx = unit.x - nearX;
    const dy = unit.y - nearY;
    const dist = Math.hypot(dx, dy);
    if (dist >= unit.radius) return;
    if (dist > 1e-6) {
      const push = unit.radius - dist;
      unit.x += (dx / dist) * push;
      unit.y += (dy / dist) * push;
      return;
    }
    // Center is inside the footprint: leave through the nearest edge.
    const left = unit.x - minX;
    const right = maxX - unit.x;
    const top = unit.y - minY;
    const bottom = maxY - unit.y;
    const min = Math.min(left, right, top, bottom);
    if (min === left) unit.x = minX - unit.radius;
    else if (min === right) unit.x = maxX + unit.radius;
    else if (min === top) unit.y = minY - unit.radius;
    else unit.y = maxY + unit.radius;
  }

  /**
   * Body collisions: units and buildings are solid circles with mass. A heavy
   * body (Shellback Brute) pushes lighter bodies out of its way, so it can
   * push through a choke point such as a bridge. Tower footprints are solid
   * and immovable, so nothing can be pushed into a tower or a building.
   */
  private resolveBodies(): void {
    const bodies = this.units.filter((unit) => unit.health > 0);
    if (bodies.length === 0) return;

    for (let pass = 0; pass < 2; pass += 1) {
      for (let i = 0; i < bodies.length; i += 1) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j += 1) {
          const b = bodies[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.radius + b.radius;
          let dist = Math.hypot(dx, dy);
          if (dist >= minDist) continue;
          let nx = dx;
          let ny = dy;
          if (dist < 1e-6) {
            nx = a.id < b.id ? 1 : -1;
            ny = 0.01;
            dist = Math.hypot(nx, ny);
          }
          nx /= dist;
          ny /= dist;
          const overlap = minDist - dist;
          const total = a.mass + b.mass;
          // Buildings are fixed bodies: only the other body moves.
          const aShare = a.isBuilding ? 0 : b.isBuilding ? 1 : b.mass / total;
          const bShare = b.isBuilding ? 0 : a.isBuilding ? 1 : a.mass / total;
          a.x -= nx * overlap * aShare;
          a.y -= ny * overlap * aShare;
          b.x += nx * overlap * bShare;
          b.y += ny * overlap * bShare;

          // Allied fighting units also slide sideways, so a unit behind an
          // ally slips past it instead of locking up in a choke point such as a
          // bridge. Buildings are solid and never slip.
          if (a.team === b.team && !a.isBuilding && !b.isBuilding) {
            this.slipAllyPast(a, b, overlap, nx, ny);
          }
        }
      }
      for (const body of bodies) {
        for (const tower of this.towers) {
          if (tower.health <= 0) continue;
          this.pushOutOfSquare(body, tower.x, tower.y, tower.radius);
        }
        for (const rock of ARENA.rocks) {
          this.pushOutOfSquare(body, rock.x, rock.y, ARENA.rockHalf);
        }
        this.keepOnGround(body);
      }
    }
  }

  /**
   * Nudges two colliding allied units sideways along the tangent of the
   * trailing unit's heading, toward the side it is already offset to. This lets
   * it slip past the ally in front without any steering around it.
   */
  private slipAllyPast(
    a: UnitEntity,
    b: UnitEntity,
    overlap: number,
    nx: number,
    ny: number,
  ): void {
    const aToward = a.moving && a.facingX * nx + a.facingY * ny > 0.2;
    const bToward = b.moving && b.facingX * -nx + b.facingY * -ny > 0.2;
    const follower = aToward ? a : bToward ? b : null;
    if (!follower) return;
    const other = follower === a ? b : a;
    const tx = -follower.facingY;
    const ty = follower.facingX;
    let side = tx * (follower.x - other.x) + ty * (follower.y - other.y);
    if (Math.abs(side) < 0.5) side = (a.id + b.id) % 2 === 0 ? 1 : -1;
    const dir = side >= 0 ? 1 : -1;
    const slip = overlap * 0.45;
    follower.x += tx * dir * slip;
    follower.y += ty * dir * slip;
    other.x -= tx * dir * slip * 0.2;
    other.y -= ty * dir * slip * 0.2;
  }

  /**
   * A unit target is dropped when it leaves the unit's sight range; towers
   * stay locked. A locked target gets a small bonus reach, so a unit walking
   * around a tower does not lose and re-acquire the same target every step at
   * the edge of its sight range.
   */
  private targetStillInSight(unit: UnitEntity, target: ResolvedTarget): boolean {
    if (target.kind === 'tower') return true;
    const other = target.entity as UnitEntity;
    // A Decoy Totem holds a unit until the unit leaves the totem's distraction range.
    const reach =
      (other.kind === 'totem' ? Math.max(unit.aggroRange, other.distractionRange) : unit.aggroRange) +
      SIGHT_DROP_MARGIN;
    return distance(unit.x, unit.y, target.x, target.y) <= reach;
  }

  /**
   * Where a unit with nothing in sight heads: its own lane tower while it
   * stands, otherwise the nearest targetable tower (the other side tower can
   * be closer than the main tower). The road is only a suggestion; the unit
   * walks straight at the tower and crosses by the nearest bridge that keeps
   * the walk short.
   */
  private marchTower(unit: UnitEntity): TowerEntity | null {
    const enemyTeam = otherTeam(unit.team);
    const towers = this.towers.filter(
      (tower) => tower.team === enemyTeam && this.isTowerTargetable(tower),
    );
    if (towers.length === 0) return null;
    const sameLane = towers.find((tower) => tower.slot === unit.lane);
    if (sameLane) return sameLane;
    let nearest = towers[0];
    let nearestGap = Number.POSITIVE_INFINITY;
    for (const tower of towers) {
      const gap = distanceToSquare(unit.x, unit.y, tower.x, tower.y, tower.radius);
      if (gap < nearestGap) {
        nearestGap = gap;
        nearest = tower;
      }
    }
    return nearest;
  }

  /**
   * Nearest enemy fighting unit whose body is right next to this unit, or
   * null. Only melee units switch to it, even when they already locked onto a
   * tower or a farther unit. Ranged units keep their first target. Shellback
   * Brute ignores units; totems are handled separately.
   */
  private closeEnemyUnit(body: TargetingBody, buildingOnly = false): UnitEntity | null {
    if (buildingOnly) return null;
    const enemyTeam = otherTeam(body.team);
    let best: UnitEntity | null = null;
    let bestGap = Number.POSITIVE_INFINITY;
    for (const candidate of this.units) {
      if (candidate.team !== enemyTeam || candidate.health <= 0 || candidate.kind === 'totem') {
        continue;
      }
      const gap =
        distance(body.x, body.y, candidate.x, candidate.y) - body.radius - candidate.radius;
      if (gap > ARENA.closeCombatGap) continue;
      if (gap < bestGap) {
        best = candidate;
        bestGap = gap;
      }
    }
    return best;
  }

  private resolveTarget(refId: string | null): ResolvedTarget | null {
    if (!refId) return null;
    if (refId.startsWith('u:')) {
      const id = Number(refId.slice(2));
      const unit = this.units.find((candidate) => candidate.id === id);
      if (!unit || unit.health <= 0) return null;
      return {
        refId,
        kind: 'unit',
        entity: unit,
        x: unit.x,
        y: unit.y,
        radius: unit.radius,
      };
    }
    if (refId.startsWith('t:')) {
      const towerId = refId.slice(2);
      const tower = this.towers.find((candidate) => candidate.id === towerId);
      if (!tower || !this.isTowerTargetable(tower)) return null;
      return {
        refId,
        kind: 'tower',
        entity: tower,
        x: tower.x,
        y: tower.y,
        radius: tower.radius,
      };
    }
    return null;
  }

  /** Nearest enemy Decoy Totem whose distraction range covers this unit, or null. */
  private totemInRange(body: TargetingBody): UnitEntity | null {
    const enemyTeam = otherTeam(body.team);
    let best: UnitEntity | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const candidate of this.units) {
      if (candidate.team !== enemyTeam || candidate.health <= 0 || candidate.kind !== 'totem') {
        continue;
      }
      const d = distance(body.x, body.y, candidate.x, candidate.y);
      if (d > candidate.distractionRange) continue;
      if (d < bestDistance) {
        best = candidate;
        bestDistance = d;
      }
    }
    return best;
  }

  /**
   * True when a Decoy Totem should pull the unit: always when the unit has no
   * target or already targets the totem, and otherwise only when the totem is
   * closer to the unit (edge to edge) than the unit's current target. So a
   * unit next to a tower does not walk away to a farther totem.
   */
  private totemBeatsTarget(
    body: TargetingBody,
    totem: { id?: number; x: number; y: number; radius: number },
    target: ResolvedTarget | null,
  ): boolean {
    if (!target) return true;
    if (totem.id !== undefined && target.refId === `u:${totem.id}`) return true;
    const totemGap = distance(body.x, body.y, totem.x, totem.y) - totem.radius - body.radius;
    const targetGap =
      target.kind === 'tower'
        ? distanceToSquare(body.x, body.y, target.x, target.y, target.radius) - body.radius
        : distance(body.x, body.y, target.x, target.y) - target.radius - body.radius;
    return totemGap < targetGap;
  }

  /** Picks the first thing this unit sees inside its sight range (5.5 tiles from its center). */
  private chooseTarget(unit: UnitEntity): ResolvedTarget | null {
    const seen = this.chooseFirstTarget(unit);
    // A Decoy Totem pulls any enemy unit onto itself from its distraction
    // range, even past the unit's sight range, but only when the totem is
    // closer than the first target the unit would pick otherwise.
    const bestTotem = this.totemInRange(unit);
    if (bestTotem && this.totemBeatsTarget(unit, bestTotem, seen)) {
      return this.unitTarget(bestTotem);
    }
    return seen;
  }

  /** First unit or tower this unit sees, before any Decoy Totem pull. */
  private chooseFirstTarget(unit: UnitEntity): ResolvedTarget | null {
    const enemyTeam = otherTeam(unit.team);
    const enemies = this.units.filter(
      (candidate) => candidate.team === enemyTeam && candidate.health > 0,
    );
    const towers = this.towers.filter(
      (tower) => tower.team === enemyTeam && this.isTowerTargetable(tower),
    );

    let bestUnit: UnitEntity | null = null;
    let bestUnitDistance = Number.POSITIVE_INFINITY;
    for (const candidate of enemies) {
      if (candidate.kind === 'totem') continue;
      if (unit.buildingOnly) continue; // Brutes only see buildings.
      const d = distance(unit.x, unit.y, candidate.x, candidate.y);
      if (d > unit.aggroRange) continue;
      if (d < bestUnitDistance) {
        bestUnit = candidate;
        bestUnitDistance = d;
      }
    }

    // No unit in sight: a tower is seen only inside sight range, and the lane
    // tower wins when both are in sight so units do not drift across lanes.
    let bestTower: TowerEntity | null = null;
    if (!bestUnit) {
      let bestTowerDistance = Number.POSITIVE_INFINITY;
      for (const tower of towers) {
        const d = distance(unit.x, unit.y, tower.x, tower.y);
        if (d > unit.aggroRange) continue;
        if (tower.slot === unit.lane) {
          bestTower = tower;
          break;
        }
        if (d < bestTowerDistance) {
          bestTower = tower;
          bestTowerDistance = d;
        }
      }
    }

    return bestUnit
      ? this.unitTarget(bestUnit)
      : bestTower
        ? this.towerTarget(bestTower)
        : null;
  }

  /**
   * Enemy units that a building of `team` placed at (x, y) would pull off
   * their current target. Used for the drag preview of a building card.
   */
  buildingDistractionTargets(
    team: Team,
    x: number,
    y: number,
    radius: number,
    distractionRange: number,
  ): UnitEntity[] {
    const enemyTeam = otherTeam(team);
    const preview = { x, y, radius };
    const targets: UnitEntity[] = [];
    for (const unit of this.units) {
      if (unit.team !== enemyTeam || unit.health <= 0 || unit.isBuilding) continue;
      if (distance(unit.x, unit.y, x, y) > distractionRange) continue;
      let target = this.resolveTarget(unit.targetId);
      if (target && !this.targetStillInSight(unit, target)) target = null;
      if (!target) target = this.chooseFirstTarget(unit);
      if (this.totemBeatsTarget(unit, preview, target)) targets.push(unit);
    }
    return targets;
  }

  private unitTarget(unit: UnitEntity): ResolvedTarget {
    return {
      refId: `u:${unit.id}`,
      kind: 'unit',
      entity: unit,
      x: unit.x,
      y: unit.y,
      radius: unit.radius,
    };
  }

  private towerTarget(tower: TowerEntity): ResolvedTarget {
    return {
      refId: `t:${tower.id}`,
      kind: 'tower',
      entity: tower,
      x: tower.x,
      y: tower.y,
      radius: tower.radius,
    };
  }

  // ---------------------------------------------------------------------------
  // Towers
  // ---------------------------------------------------------------------------

  /** True when a unit target is inside the tower's range (edge to edge). */
  private towerTargetInRange(tower: TowerEntity, target: ResolvedTarget): boolean {
    if (target.kind !== 'unit') return false;
    const other = target.entity as UnitEntity;
    return (
      distance(tower.x, tower.y, other.x, other.y) <= tower.range + other.radius
    );
  }

  /**
   * Picks the nearest enemy unit or building inside the tower's range. The
   * tower does not prefer fighting units over buildings. A Decoy Totem that
   * is closer than the chosen target still pulls the tower onto itself.
   */
  private chooseTowerTarget(tower: TowerEntity): ResolvedTarget | null {
    const enemyTeam = otherTeam(tower.team);
    let best: UnitEntity | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const candidate of this.units) {
      if (candidate.team !== enemyTeam || candidate.health <= 0) continue;
      const d = distance(tower.x, tower.y, candidate.x, candidate.y);
      if (d > tower.range + candidate.radius) continue;
      if (d < bestDistance) {
        best = candidate;
        bestDistance = d;
      }
    }

    const seen = best ? this.unitTarget(best) : null;
    const bestTotem = this.totemInRange(tower);
    if (bestTotem && this.totemBeatsTarget(tower, bestTotem, seen)) {
      return this.unitTarget(bestTotem);
    }
    return seen;
  }

  private updateTowers(h: number): void {
    for (const tower of this.towers) {
      tower.hitFlash = Math.max(0, tower.hitFlash - h);
      tower.attackFlash = Math.max(0, tower.attackFlash - h);
      if (tower.attackCooldown > 0) tower.attackCooldown -= h;
      if (tower.health <= 0 || !this.isTowerAwake(tower)) continue;

      // A tower locks the first enemy in its range (unit or building) and keeps
      // it until it dies, leaves range, or a closer Decoy Totem pulls the
      // tower onto itself. It never switches to a unit just for touching it.
      let target = this.resolveTarget(tower.targetId);
      if (target && !this.towerTargetInRange(tower, target)) target = null;
      if (!target) {
        target = this.chooseTowerTarget(tower);
        tower.targetId = target ? target.refId : null;
      } else {
        const pull = this.totemInRange(tower);
        if (pull && this.totemBeatsTarget(tower, pull, target)) {
          if (target.refId !== `u:${pull.id}`) {
            target = this.unitTarget(pull);
            tower.targetId = target.refId;
          }
        }
      }
      if (!target || tower.attackCooldown > 0) continue;

      tower.attackCooldown = tower.hitSpeed;
      tower.attackFlash = 0.2;
      this.emit({
        type: 'tower-attack',
        team: tower.team,
        towerId: tower.id,
        fromX: tower.x,
        fromY: tower.y,
        toX: target.x,
        toY: target.y,
      });
      this.damageUnit(target.entity as UnitEntity, tower.damage, 'tower');
    }
  }

  // ---------------------------------------------------------------------------
  // Damage and cleanup
  // ---------------------------------------------------------------------------

  private damageUnit(unit: UnitEntity, amount: number, cause: DamageCause): number {
    if (unit.health <= 0 || amount <= 0) return 0;
    const actual = Math.min(unit.health, amount);
    unit.health = Math.max(0, unit.health - amount);
    unit.hitFlash = 0.14;
    this.emit({
      type: 'unit-damaged',
      team: unit.team,
      cardId: unit.cardId,
      kind: unit.kind,
      unitId: unit.id,
      x: unit.x,
      y: unit.y,
      amount: actual,
      cause,
    });
    return actual;
  }

  private damageTower(tower: TowerEntity, amount: number, source: 'unit' | 'spell'): number {
    if (tower.health <= 0 || amount <= 0) return 0;

    const wasExposed = this.isMainExposed(tower.team);
    const actual = Math.min(tower.health, amount);
    tower.health -= actual;
    tower.hitFlash = 0.16;
    this.damageDealt[otherTeam(tower.team)] += actual;

    this.emit({
      type: 'tower-damaged',
      team: tower.team,
      towerId: tower.id,
      slot: tower.slot,
      x: tower.x,
      y: tower.y,
      amount: actual,
      source,
    });

    if (tower.health <= 1e-6) {
      tower.health = 0;
      this.emit({
        type: 'tower-destroyed',
        team: tower.team,
        towerId: tower.id,
        slot: tower.slot,
        x: tower.x,
        y: tower.y,
      });
      if (tower.slot === 'main') {
        this.collapseRemainingSideTowers(tower.team);
        this.endMatch(otherTeam(tower.team), 'main-tower');
      } else if (!wasExposed && this.isMainExposed(tower.team)) {
        const main = this.towers.find(
          (candidate) => candidate.team === tower.team && candidate.slot === 'main',
        );
        if (main) {
          this.emit({
            type: 'main-exposed',
            team: tower.team,
            towerId: main.id,
            x: main.x,
            y: main.y,
          });
        }
      }
    }
    return actual;
  }

  /**
   * When a main tower falls, the losing side's remaining side towers fall with
   * it before the result. Their full health counts as tower damage for the
   * winner, so a win after all three towers gives the full 7000 damage.
   */
  private collapseRemainingSideTowers(team: Team): void {
    const winner = otherTeam(team);
    for (const side of this.towers) {
      if (side.team !== team || side.slot === 'main' || side.health <= 0) continue;
      const actual = side.health;
      side.health = 0;
      this.damageDealt[winner] += actual;
      this.emit({
        type: 'tower-destroyed',
        team: side.team,
        towerId: side.id,
        slot: side.slot,
        x: side.x,
        y: side.y,
      });
    }
  }

  private removeDeadUnits(): void {
    if (!this.units.some((unit) => unit.health <= 0)) return;
    const dead = this.units.filter((unit) => unit.health <= 0);
    this.units = this.units.filter((unit) => unit.health > 0);
    for (const unit of dead) {
      this.emit({
        type: 'unit-died',
        team: unit.team,
        cardId: unit.cardId,
        kind: unit.kind,
        unitId: unit.id,
        x: unit.x,
        y: unit.y,
        radius: unit.visualRadius,
      });
    }
  }

  private emit(event: BattleEvent): void {
    this.events.push(event);
  }
}
