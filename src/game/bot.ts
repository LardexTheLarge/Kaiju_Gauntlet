import {
  AI_TUNING,
  ARENA,
  TILE,
  getCard,
  type CardDefinition,
  type CardId,
  type UnitKind,
} from './data';
import { clamp, distance } from './pathing';
import type { Rng } from './rng';
import type { MatchEngine, TowerEntity, UnitEntity } from './engine';

interface HandEntry {
  handIndex: number;
  card: CardDefinition;
}

interface BotMove {
  handIndex: number;
  x: number;
  y: number;
}

interface BlastSpot {
  x: number;
  y: number;
  count: number;
  value: number;
  singleHp: number;
}

interface HealSpot {
  x: number;
  y: number;
  hurtCount: number;
  missing: number;
  healable: number;
}

interface RiftCluster {
  x: number;
  y: number;
  count: number;
}

type DefenderChoice = 'unit' | 'sniper' | 'totem';

function meteorConfig() {
  const spell = getCard('meteor-call').spell;
  if (!spell || spell.kind !== 'meteor') throw new Error('Meteor Call data is missing.');
  return spell;
}

function riftConfig() {
  const spell = getCard('rift-toss').spell;
  if (!spell || spell.kind !== 'rift') throw new Error('Rift Toss data is missing.');
  return spell;
}

function mendingConfig() {
  const spell = getCard('mending-spring').spell;
  if (!spell || spell.kind !== 'mending') throw new Error('Mending Spring data is missing.');
  return spell;
}

/**
 * Demo opponent. It uses the same Energy, hand, four-card cycle and placement
 * rules as the player. It only reads the public battlefield state.
 */
export class BattleBot {
  private timer: number = AI_TUNING.initialThinkDelay;

  constructor(
    private readonly engine: MatchEngine,
    private readonly rng: Rng,
  ) {}

  update(h: number): void {
    if (this.engine.phase === 'ended') return;
    this.timer -= h;
    if (this.timer > 0) return;

    const move = this.decide();
    if (!move) {
      this.timer = AI_TUNING.idleRetry;
      return;
    }

    const cardId = this.engine.hands.enemy[move.handIndex];
    const spot = cardId ? this.placeableSpot(cardId, move.x, move.y) : null;
    if (!spot) {
      this.timer = AI_TUNING.idleRetry;
      return;
    }
    const result = this.engine.playCard('enemy', move.handIndex, spot.x, spot.y);
    this.timer = result.ok ? this.nextThinkDelay() : AI_TUNING.idleRetry;
  }

  /**
   * A legal spot for the card: the wanted point when it is legal, otherwise
   * the nearest legal point within a few tiles. So the bot never plays a unit
   * or building inside a tower, another building or a corner rock.
   */
  private placeableSpot(cardId: CardId, x: number, y: number): { x: number; y: number } | null {
    const card = getCard(cardId);
    if (this.engine.canPlaceCard(card, 'enemy', x, y)) return { x, y };
    const tile = ARENA.tile;
    const b = ARENA.bounds;
    let best: { x: number; y: number } | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let dy = -6; dy <= 6; dy += 1) {
      for (let dx = -6; dx <= 6; dx += 1) {
        const px = clamp(x + dx * tile, b.left + tile * 0.6, b.right - tile * 0.6);
        const py = clamp(y + dy * tile, b.top + tile * 0.6, b.bottom - tile * 0.6);
        const d = Math.hypot(px - x, py - y);
        if (d >= bestDist) continue;
        if (!this.engine.canPlaceCard(card, 'enemy', px, py)) continue;
        bestDist = d;
        best = { x: px, y: py };
      }
    }
    return best;
  }

  private nextThinkDelay(): number {
    const base =
      AI_TUNING.thinkMin + this.rng() * (AI_TUNING.thinkMax - AI_TUNING.thinkMin);
    const multiplier = this.engine.energyMultiplier;
    const speedUp =
      multiplier >= 3
        ? AI_TUNING.overtimeSpeedUp
        : multiplier >= 2
          ? AI_TUNING.surgeSpeedUp
          : 1;
    return base / speedUp;
  }

  private get ownUnits(): UnitEntity[] {
    return this.engine.units.filter((unit) => unit.team === 'enemy' && unit.health > 0);
  }

  private get enemyUnits(): UnitEntity[] {
    return this.engine.units.filter((unit) => unit.team === 'player' && unit.health > 0);
  }

  /** Player units that are close to the river, on a bridge, or already on our half. */
  private threats(playerUnits: UnitEntity[]): UnitEntity[] {
    return playerUnits
      .filter((unit) => unit.kind !== 'totem' && unit.y < ARENA.riverBottom + TILE * 2)
      .sort((a, b) => a.y - b.y);
  }

  private decide(): BotMove | null {
    const energy = this.engine.energy.enemy;
    const hand: HandEntry[] = this.engine.hands.enemy
      .map((cardId, handIndex) => ({ handIndex, card: getCard(cardId) }))
      .filter((entry) => entry.card.cost <= energy + 1e-9);
    if (hand.length === 0) return null;

    const own = this.ownUnits;
    const enemies = this.enemyUnits;
    const threats = this.threats(enemies);

    if (threats.length > 0) {
      return this.defend(hand, energy, threats, enemies, own);
    }
    return this.attack(hand, energy, enemies, own);
  }

  // ---------------------------------------------------------------------------
  // Defense
  // ---------------------------------------------------------------------------

  private defend(
    hand: HandEntry[],
    energy: number,
    threats: UnitEntity[],
    enemies: UnitEntity[],
    own: UnitEntity[],
  ): BotMove | null {
    const primary = threats[0];
    const meteor = hand.find((entry) => entry.card.spell?.kind === 'meteor');
    const rift = hand.find((entry) => entry.card.spell?.kind === 'rift');
    const mending = hand.find((entry) => entry.card.spell?.kind === 'mending');

    // 1. Meteor a cluster, or a single unit that it can kill outright.
    if (meteor) {
      const spot = this.findBlastSpot(threats, enemies, meteorConfig().radius);
      if (spot) {
        const worthIt =
          spot.count >= 2 ||
          (spot.count === 1 && spot.singleHp <= meteorConfig().damage);
        if (worthIt) return { handIndex: meteor.handIndex, x: spot.x, y: spot.y };
      }
    }

    // 2. Heal a group of hurt defenders or one badly hurt large unit.
    if (mending) {
      const spot = this.findHealSpot(own, mendingConfig().radius);
      if (spot && this.isHealWorthIt(spot)) {
        return { handIndex: mending.handIndex, x: spot.x, y: spot.y };
      }
    }

    // 3. Drop a fighting unit in front of the threat.
    const defenderOrder: UnitKind[] = ['calf', 'sniper', 'hatchling'];
    for (const kind of defenderOrder) {
      const pick = hand.find((entry) => entry.card.unit?.kind === kind);
      if (pick) {
        return this.defensePosition(pick, primary, kind === 'sniper' ? 'sniper' : 'unit');
      }
    }

    // 4. A Decoy Totem pulls nearby attackers onto itself, under tower fire.
    const totem = hand.find((entry) => entry.card.building);
    const totemAlive = own.some((unit) => unit.kind === 'totem');
    if (totem && !totemAlive) {
      return this.defensePosition(totem, primary, 'totem');
    }

    // 5. Rift Toss on a cluster: chip damage plus an extra defender.
    if (rift) {
      const cluster = this.findRiftCluster(threats, enemies, AI_TUNING.riftDefenseMinTargets);
      if (cluster) return { handIndex: rift.handIndex, x: cluster.x, y: cluster.y };
    }

    // 6. If Energy is high, use leftover spells on the biggest threat.
    if (meteor && energy >= AI_TUNING.meteorSurgeEnergy) {
      const spot = this.findBlastSpot(threats, enemies, meteorConfig().radius);
      if (spot) return { handIndex: meteor.handIndex, x: spot.x, y: spot.y };
    }
    if (rift) {
      return { handIndex: rift.handIndex, x: primary.x, y: primary.y };
    }

    // 7. A Shellback Brute cannot fight units, but it can soak damage.
    const brute = hand.find((entry) => entry.card.unit?.kind === 'brute');
    if (brute) return this.defensePosition(brute, primary, 'unit');

    return null;
  }

  // ---------------------------------------------------------------------------
  // Attack
  // ---------------------------------------------------------------------------

  private attack(
    hand: HandEntry[],
    energy: number,
    enemies: UnitEntity[],
    own: UnitEntity[],
  ): BotMove | null {
    const meteor = hand.find((entry) => entry.card.spell?.kind === 'meteor');
    const rift = hand.find((entry) => entry.card.spell?.kind === 'rift');
    const mending = hand.find((entry) => entry.card.spell?.kind === 'mending');

    // 1. Keep a push alive when several units are hurt.
    if (mending && energy >= 5.5) {
      const spot = this.findHealSpot(own, mendingConfig().radius);
      if (spot && this.isHealWorthIt(spot)) {
        return { handIndex: mending.handIndex, x: spot.x, y: spot.y };
      }
    }

    const tower = this.pickEnemyTower();

    // 2. Use offensive spells when enough Energy has banked up.
    if (meteor && energy >= 7.2) {
      const cluster = this.findBlastSpot(enemies, enemies, meteorConfig().radius);
      if (cluster && cluster.count >= 2 && cluster.value >= 500) {
        return { handIndex: meteor.handIndex, x: cluster.x, y: cluster.y };
      }
      if (tower) return { handIndex: meteor.handIndex, x: tower.x, y: tower.y };
    }
    if (rift && energy >= 6.2) {
      if (tower) {
        return { handIndex: rift.handIndex, x: this.riftTowerX(tower), y: tower.y - 14 };
      }
    }

    // 3. Push with the strongest affordable unit.
    const units = hand.filter((entry) => entry.card.unit);
    if (units.length > 0) {
      const sorted = [...units].sort((a, b) => b.card.cost - a.card.cost);
      return this.attackMove(sorted[0]);
    }

    // 4. No troops in hand: still spend Energy on spells rather than sit at 10.
    if (meteor && tower && energy >= 6.4) {
      const cluster = this.findBlastSpot(enemies, enemies, meteorConfig().radius);
      if (cluster && cluster.count >= 2) {
        return { handIndex: meteor.handIndex, x: cluster.x, y: cluster.y };
      }
      return { handIndex: meteor.handIndex, x: tower.x, y: tower.y };
    }
    if (rift && tower && energy >= 5.4) {
      return { handIndex: rift.handIndex, x: this.riftTowerX(tower), y: tower.y - 14 };
    }

    return null;
  }

  // ---------------------------------------------------------------------------
  // Placement helpers
  // ---------------------------------------------------------------------------

  private defensePosition(
    entry: HandEntry,
    primary: UnitEntity,
    style: DefenderChoice,
  ): BotMove {
    const offset = style === 'sniper' ? TILE * 2 : style === 'totem' ? TILE * 0.75 : TILE * 1.1;
    const yMax = ARENA.riverTop - ARENA.deployRiverPadding;
    const x = clamp(primary.x, ARENA.bounds.left + TILE * 0.75, ARENA.bounds.right - TILE * 0.75);
    const y = clamp(primary.y - offset, ARENA.bounds.top + TILE * 0.75, yMax);
    return { handIndex: entry.handIndex, x, y };
  }

  private attackMove(entry: HandEntry): BotMove {
    const lane = this.chooseAttackLane();
    const bridge = ARENA.bridges.find((candidate) => candidate.id === lane) ?? ARENA.bridges[0];
    const kind = entry.card.unit?.kind;
    const jitter = (this.rng() - 0.5) * TILE * 0.75;
    const x = clamp(bridge.x + jitter, ARENA.bounds.left + TILE * 0.9, ARENA.bounds.right - TILE * 0.9);
    const y = kind === 'sniper' ? TILE * 13.5 : TILE * 14;
    return { handIndex: entry.handIndex, x, y };
  }

  private chooseAttackLane(): 'left' | 'right' {
    const left = this.engine.towers.find(
      (tower) => tower.team === 'player' && tower.slot === 'left',
    );
    const right = this.engine.towers.find(
      (tower) => tower.team === 'player' && tower.slot === 'right',
    );
    if (!left || !right) return 'left';
    if (left.health <= 0 && right.health > 0) return 'left';
    if (right.health <= 0 && left.health > 0) return 'right';

    const leftRatio = left.health / left.maxHealth;
    const rightRatio = right.health / right.maxHealth;
    if (Math.abs(leftRatio - rightRatio) < 0.05) {
      return this.rng() < 0.5 ? 'left' : 'right';
    }
    return leftRatio < rightRatio ? 'left' : 'right';
  }

  private pickEnemyTower(): TowerEntity | null {
    const towers = this.engine.towers.filter(
      (tower) => tower.team === 'player' && this.engine.isTowerTargetable(tower),
    );
    towers.sort((a, b) => a.health - b.health);
    return towers[0] ?? null;
  }

  private riftTowerX(tower: TowerEntity): number {
    const offset = tower.slot === 'left' ? TILE * 0.5 : tower.slot === 'right' ? -TILE * 0.5 : 0;
    return clamp(tower.x + offset, ARENA.bounds.left + TILE * 0.6, ARENA.bounds.right - TILE * 0.6);
  }

  // ---------------------------------------------------------------------------
  // Target scoring
  // ---------------------------------------------------------------------------

  private predictPosition(unit: UnitEntity, leadSeconds: number): { x: number; y: number } {
    // Player units advance up the arena (toward smaller y).
    const y = unit.y - unit.speed * leadSeconds;
    return {
      x: clamp(unit.x, ARENA.bounds.left + TILE * 0.45, ARENA.bounds.right - TILE * 0.45),
      y: clamp(y, ARENA.bounds.top + TILE * 0.45, ARENA.bounds.bottom - TILE * 0.45),
    };
  }

  private findBlastSpot(
    anchors: UnitEntity[],
    targets: UnitEntity[],
    radius: number,
  ): BlastSpot | null {
    if (anchors.length === 0 || targets.length === 0) return null;
    const meteor = meteorConfig();
    const predicted = targets.map((unit) => ({
      unit,
      point: this.predictPosition(unit, 0.45),
    }));

    let best: BlastSpot | null = null;
    for (const anchor of anchors) {
      const anchorPoint =
        predicted.find((entry) => entry.unit.id === anchor.id)?.point ??
        this.predictPosition(anchor, 0.45);
      let count = 0;
      let value = 0;
      let singleHp = 0;

      for (const { unit, point } of predicted) {
        if (distance(anchorPoint.x, anchorPoint.y, point.x, point.y) > radius + unit.radius * 0.2) {
          continue;
        }
        count += 1;
        singleHp = unit.health;
        if (unit.kind === 'totem') {
          value += 220;
        } else {
          value += Math.min(unit.health, meteor.damage) + (unit.health > meteor.damage ? 140 : 80);
        }
      }

      if (count === 0) continue;
      if (!best || value > best.value || (value === best.value && count > best.count)) {
        best = {
          x: anchorPoint.x,
          y: anchorPoint.y,
          count,
          value,
          singleHp,
        };
      }
    }
    return best;
  }

  private findRiftCluster(
    anchors: UnitEntity[],
    targets: UnitEntity[],
    minCount: number,
  ): RiftCluster | null {
    if (anchors.length === 0 || targets.length === 0) return null;
    const radius = riftConfig().radius;
    const predicted = targets.map((unit) => ({
      unit,
      point: this.predictPosition(unit, 0.2),
    }));

    let best: RiftCluster | null = null;
    for (const anchor of anchors) {
      const anchorPoint =
        predicted.find((entry) => entry.unit.id === anchor.id)?.point ??
        this.predictPosition(anchor, 0.2);
      const inside = predicted.filter(
        ({ unit, point }) =>
          distance(anchorPoint.x, anchorPoint.y, point.x, point.y) <= radius + unit.radius * 0.2,
      );
      if (inside.length < minCount) continue;
      if (best && inside.length <= best.count) continue;

      const sum = inside.reduce(
        (acc, entry) => ({ x: acc.x + entry.point.x, y: acc.y + entry.point.y }),
        { x: 0, y: 0 },
      );
      best = {
        x: clamp(sum.x / inside.length, ARENA.bounds.left + TILE * 0.6, ARENA.bounds.right - TILE * 0.6),
        y: clamp(sum.y / inside.length, ARENA.bounds.top + TILE * 0.6, ARENA.bounds.bottom - TILE * 0.6),
        count: inside.length,
      };
    }
    return best;
  }

  private findHealSpot(units: UnitEntity[], radius: number): HealSpot | null {
    if (units.length === 0) return null;
    const mending = mendingConfig();
    const maxHealPerUnit = mending.healPerSecond * mending.duration * 0.85;

    let best: HealSpot | null = null;
    for (const anchor of units) {
      let hurtCount = 0;
      let missing = 0;
      let healable = 0;
      for (const unit of units) {
        if (distance(anchor.x, anchor.y, unit.x, unit.y) > radius + unit.radius * 0.2) continue;
        const lost = unit.maxHealth - unit.health;
        if (lost <= 1) continue;
        if (lost >= unit.maxHealth * 0.12) hurtCount += 1;
        missing += lost;
        healable += Math.min(lost, maxHealPerUnit);
      }
      if (hurtCount === 0) continue;
      if (!best || healable > best.healable) {
        best = {
          x: clamp(anchor.x, ARENA.bounds.left + TILE * 0.6, ARENA.bounds.right - TILE * 0.6),
          y: clamp(anchor.y, ARENA.bounds.top + TILE * 0.6, ARENA.bounds.bottom - TILE * 0.6),
          hurtCount,
          missing,
          healable,
        };
      }
    }
    return best;
  }

  private isHealWorthIt(spot: HealSpot): boolean {
    if (spot.hurtCount >= AI_TUNING.mendingMinAllies && spot.healable >= 180) return true;
    return spot.hurtCount >= 1 && spot.missing >= 380;
  }
}
