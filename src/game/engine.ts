import {
  ALL_CARD_IDS,
  ARENA,
  ENERGY,
  MATCH,
  OPPONENT,
  TOWERS,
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
  nextWaypoint,
  toPlayableGround,
  type Bridge,
  type DeploymentOpenings,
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
  radius: number;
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
  tauntRadius: number;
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
  radius: number;
  health: number;
  maxHealth: number;
  damage: number;
  hitSpeed: number;
  range: number;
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
  | { type: 'shield-blocked'; team: Team; towerId: string; x: number; y: number }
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

const OTHER_TEAM: Record<Team, Team> = { player: 'enemy', enemy: 'player' };
const TICK_CHUNK = 0.05;
const MAX_STEP = 5;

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
          health: cfg.health,
          maxHealth: cfg.health,
          damage: cfg.damage,
          hitSpeed: cfg.hitSpeed,
          range: cfg.range,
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
    if (!canPlaceCardAt(card, team, x, y, this.deploymentOpenings(team))) {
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
      radius: cfg.radius,
      health: cfg.health,
      maxHealth: cfg.health,
      damage: cfg.damage,
      hitSpeed: cfg.hitSpeed,
      range: cfg.range,
      speed: cfg.speed,
      aggroRange: cfg.aggroRange,
      lane: x < ARENA.width / 2 ? 'left' : 'right',
      buildingOnly: cfg.targets === 'buildingsAndTowers',
      isBuilding: false,
      tauntRadius: 0,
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
      radius: unit.radius,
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
      radius: cfg.radius,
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
      tauntRadius: cfg.tauntRadius,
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
      radius: totem.radius,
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

    // Snapshot valid tower targets before any damage, so one spell cannot
    // break a side tower and the still-shielded main tower at the same moment.
    const towersInReach = this.towers.filter(
      (tower) =>
        tower.team !== spell.team &&
        tower.health > 0 &&
        reach(tower.x, tower.y, tower.radius),
    );
    const hitTowers = towersInReach.filter((tower) => this.isTowerTargetable(tower));
    const shieldedTowers = towersInReach.filter((tower) => !this.isTowerTargetable(tower));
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

    for (const tower of shieldedTowers) {
      this.emit({
        type: 'shield-blocked',
        team: tower.team,
        towerId: tower.id,
        x: tower.x,
        y: tower.y,
      });
    }

    for (const unit of hitUnits) {
      this.damageUnit(unit, spell.damage, 'spell');
    }

    for (const tower of hitTowers) {
      if (this.phase === 'ended') return;
      this.damageTower(tower, spell.damage * spell.towerMultiplier, 'spell');
    }
    if (this.phase === 'ended') return;

    if (spell.kind === 'rift' && spell.spawnCardId) {
      const spawn = toPlayableGround(spell.x, spell.y, 10);
      this.spawnUnit(spell.team, spell.spawnCardId, spawn.x, spawn.y);
    }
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
        target = this.chooseTarget(unit);
        unit.targetId = target ? target.refId : null;
      }
      if (!target) {
        // Nothing in sight: march up the unit's lane toward the next tower.
        const march = this.marchGoal(unit);
        if (!march) {
          unit.moving = false;
          continue;
        }
        this.moveUnitToward(unit, march.x, march.y, h, march.bridge);
        continue;
      }

      const dx = target.x - unit.x;
      const dy = target.y - unit.y;
      const dist = Math.hypot(dx, dy);
      const edgeDistance = Math.max(0, dist - target.radius);

      if (edgeDistance <= unit.range + 0.5) {
        unit.moving = false;
        if (dist > 0.001) {
          unit.facingX = dx / dist;
          unit.facingY = dy / dist;
        }
        if (unit.attackCooldown <= 0) {
          unit.attackCooldown = unit.hitSpeed;
          unit.attackFlash = 0.18;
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

      this.moveUnitToward(unit, target.x, target.y, h);
    }
  }

  /** Moves a unit toward a point, routing around the river. */
  private moveUnitToward(
    unit: UnitEntity,
    targetX: number,
    targetY: number,
    h: number,
    preferredBridge?: Bridge,
  ): void {
    const waypoint = nextWaypoint(unit, { x: targetX, y: targetY }, preferredBridge);
    const wx = waypoint.x - unit.x;
    const wy = waypoint.y - unit.y;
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

  /** A unit target is dropped when it leaves the unit's sight range; towers stay locked. */
  private targetStillInSight(unit: UnitEntity, target: ResolvedTarget): boolean {
    if (target.kind === 'tower') return true;
    return distance(unit.x, unit.y, target.x, target.y) <= unit.aggroRange;
  }

  private laneBridge(unit: UnitEntity): Bridge {
    return ARENA.bridges.find((bridge) => bridge.id === unit.lane) ?? ARENA.bridges[0];
  }

  /**
   * Where a unit with nothing in sight walks: its own lane tower while it stands,
   * then the main tower or the last tower still open. The march keeps the lane
   * bridge so the unit stays on the side of the map it was placed on.
   */
  private marchGoal(unit: UnitEntity): { x: number; y: number; bridge?: Bridge } | null {
    const enemyTeam = otherTeam(unit.team);
    const towers = this.towers.filter(
      (tower) => tower.team === enemyTeam && this.isTowerTargetable(tower),
    );
    if (towers.length === 0) return null;
    const sameLane = towers.find((tower) => tower.slot === unit.lane);
    const main = towers.find((tower) => tower.slot === 'main');
    const pick = sameLane ?? main ?? towers[0];
    const bridge =
      pick.slot === 'main' || pick.slot === unit.lane ? this.laneBridge(unit) : undefined;
    return { x: pick.x, y: pick.y, bridge };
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

  /** Picks the first thing this unit sees inside its sight range (5.5 tiles from its center). */
  private chooseTarget(unit: UnitEntity): ResolvedTarget | null {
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
      const d = distance(unit.x, unit.y, candidate.x, candidate.y);
      if (d > unit.aggroRange) continue;
      if (unit.buildingOnly) {
        // Brutes only see buildings.
        if (candidate.kind !== 'totem') continue;
      } else if (candidate.kind === 'totem' && d > Math.min(candidate.tauntRadius, unit.aggroRange)) {
        continue;
      }
      if (d < bestUnitDistance) {
        bestUnit = candidate;
        bestUnitDistance = d;
      }
    }
    if (bestUnit) return this.unitTarget(bestUnit);

    // No unit in sight: a tower is seen only inside sight range, and the lane
    // tower wins when both are in sight so units do not drift across lanes.
    let bestTower: TowerEntity | null = null;
    let bestTowerDistance = Number.POSITIVE_INFINITY;
    for (const tower of towers) {
      const d = distance(unit.x, unit.y, tower.x, tower.y);
      if (d > unit.aggroRange) continue;
      if (tower.slot === unit.lane) return this.towerTarget(tower);
      if (d < bestTowerDistance) {
        bestTower = tower;
        bestTowerDistance = d;
      }
    }
    return bestTower ? this.towerTarget(bestTower) : null;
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

  private updateTowers(h: number): void {
    for (const tower of this.towers) {
      tower.hitFlash = Math.max(0, tower.hitFlash - h);
      tower.attackFlash = Math.max(0, tower.attackFlash - h);
      if (tower.attackCooldown > 0) tower.attackCooldown -= h;
      if (tower.health <= 0) continue;

      let nearestUnit: UnitEntity | null = null;
      let nearestUnitDistance = Number.POSITIVE_INFINITY;
      let nearestBuilding: UnitEntity | null = null;
      let nearestBuildingDistance = Number.POSITIVE_INFINITY;

      for (const unit of this.units) {
        if (unit.team === tower.team || unit.health <= 0) continue;
        const d = distance(tower.x, tower.y, unit.x, unit.y);
        if (d > tower.range + unit.radius) continue;
        if (unit.isBuilding) {
          if (d < nearestBuildingDistance) {
            nearestBuilding = unit;
            nearestBuildingDistance = d;
          }
        } else if (d < nearestUnitDistance) {
          nearestUnit = unit;
          nearestUnitDistance = d;
        }
      }

      // Towers defend against fighting units first and only then hit buildings.
      const target = nearestUnit ?? nearestBuilding;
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
      this.damageUnit(target, tower.damage, 'tower');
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

    if (tower.slot === 'main' && !this.isMainExposed(tower.team)) {
      tower.hitFlash = Math.max(tower.hitFlash, 0.08);
      this.emit({
        type: 'shield-blocked',
        team: tower.team,
        towerId: tower.id,
        x: tower.x,
        y: tower.y,
      });
      return 0;
    }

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
        radius: unit.radius,
      });
    }
  }

  private emit(event: BattleEvent): void {
    this.events.push(event);
  }
}
