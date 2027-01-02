import Phaser from 'phaser';
import {
  ARENA,
  CARDS,
  UNIT_ATTACK_FLASH,
  getCard,
  type CardId,
  type Team,
} from '../game/data';
import type {
  BattleEvent,
  MatchEngine,
  PendingSpell,
  TowerEntity,
  UnitEntity,
} from '../game/engine';
import { laneRoutePath, snapToTile } from '../game/pathing';
import { createRng } from '../game/rng';
import { cardCharacterSvg } from './card-art';

export interface ArenaBridge {
  engine: MatchEngine;
  onArenaClick(x: number, y: number, button: 'left' | 'right'): void;
  onFrame(): void;
  onEvent(event: BattleEvent): void;
}

interface TeamPalette {
  primary: number;
  light: number;
  deep: number;
  base: number;
  baseTop: number;
  line: number;
  primaryCss: string;
  lightCss: string;
}

const TEAM_PALETTES: Record<Team, TeamPalette> = {
  player: {
    primary: 0x2563eb,
    light: 0x93c5fd,
    deep: 0x0f2f6b,
    base: 0x1d4ed8,
    baseTop: 0x3b82f6,
    line: 0xbfdbfe,
    primaryCss: '#2563EB',
    lightCss: '#93C5FD',
  },
  enemy: {
    primary: 0xdc2626,
    light: 0xfca5a5,
    deep: 0x5c1010,
    base: 0xb91c1c,
    baseTop: 0xef4444,
    line: 0xfecaca,
    primaryCss: '#DC2626',
    lightCss: '#FCA5A5',
  },
};

/** Both halves share a checkerboard of light blue and slightly darker blue tiles. */
const FIELD_LIGHT = 0xd2ecf8;
const FIELD_DARK = 0xb9def2;
const GRID_LINE = 0x1d4e89;
const ROAD = 0xeaf6fd;
const ROAD_EDGE = 0x5b93c4;
const GOLD = 0xfde68a;
const CREAM = 0xfff3d6;
const TAU = Math.PI * 2;

function colorNumber(css: string): number {
  return Number.parseInt(css.replace('#', ''), 16);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function fillPoly(
  g: Phaser.GameObjects.Graphics,
  points: Array<[number, number]>,
  color: number,
  alpha = 1,
): void {
  g.fillStyle(color, alpha);
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) g.lineTo(points[i][0], points[i][1]);
  g.closePath();
  g.fillPath();
}

function strokePoly(
  g: Phaser.GameObjects.Graphics,
  points: Array<[number, number]>,
  color: number,
  alpha = 1,
  width = 1,
  close = true,
): void {
  g.lineStyle(width, color, alpha);
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) g.lineTo(points[i][0], points[i][1]);
  if (close) g.closePath();
  g.strokePath();
}

interface RingFx {
  x: number;
  y: number;
  age: number;
  life: number;
  r0: number;
  r1: number;
  color: number;
  width: number;
  fillAlpha: number;
}

interface ParticleFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: number;
  gravity: number;
  diamond: boolean;
}

interface ProjectileFx {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  age: number;
  life: number;
  color: number;
  width: number;
}

interface FloaterFx {
  obj: Phaser.GameObjects.Text;
  age: number;
  life: number;
  startY: number;
  rise: number;
}

interface TowerTextEntry {
  hp: Phaser.GameObjects.Text;
}

interface TowerBarLayout {
  barW: number;
  barH: number;
  barX: number;
  barY: number;
}

/** Shared health bar layout for a tower, used by the bar and the health text. */
function towerBarLayout(tower: TowerEntity): TowerBarLayout {
  const isMain = tower.slot === 'main';
  // Bar width matches the tower asset: 3 tiles for side towers, 4 for main.
  const barW = tower.visualRadius * 2;
  const barH = isMain ? 12 : 11;
  const barX = tower.x - barW / 2;
  // The player's towers keep their bar on the bottom edge. The enemy's towers
  // show their bar on the top edge, as seen from the player's side.
  const barY =
    tower.team === 'player'
      ? tower.y + tower.visualRadius - barH
      : tower.y - tower.visualRadius;
  return { barW, barH, barX, barY };
}

interface HoverState {
  x: number;
  y: number;
  inside: boolean;
}

export class ArenaScene extends Phaser.Scene {
  private readonly bridge: ArenaBridge;
  private readonly rng = createRng(0x51a7);

  private baseG!: Phaser.GameObjects.Graphics;
  private waterG!: Phaser.GameObjects.Graphics;
  private detailG!: Phaser.GameObjects.Graphics;
  private fieldG!: Phaser.GameObjects.Graphics;
  private towerG!: Phaser.GameObjects.Graphics;
  private unitG!: Phaser.GameObjects.Graphics;
  private unitOverG!: Phaser.GameObjects.Graphics;
  private wardG!: Phaser.GameObjects.Graphics;
  private fxG!: Phaser.GameObjects.Graphics;

  private unitSprites = new Map<number, Phaser.GameObjects.Image>();
  private towerTexts = new Map<string, TowerTextEntry>();
  private rings: RingFx[] = [];
  private particles: ParticleFx[] = [];
  private projectiles: ProjectileFx[] = [];
  private floaters: FloaterFx[] = [];

  private selectedCardId: CardId | null = null;
  private draggingCard = false;
  private hover: HoverState = { x: 0, y: 0, inside: false };
  private clock = 0;
  private leaveHandler: (() => void) | null = null;

  constructor(bridge: ArenaBridge) {
    super();
    this.bridge = bridge;
  }

  private get engine(): MatchEngine {
    return this.bridge.engine;
  }

  /** Card characters are loaded as unit and building art. */
  preload(): void {
    for (const card of CARDS) {
      if (!card.unit && !card.building) continue;
      const svg = cardCharacterSvg(card);
      this.load.image(`char-${card.id}`, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    }
  }

  create(): void {
    this.baseG = this.add.graphics().setDepth(0);
    this.waterG = this.add.graphics().setDepth(1);
    this.detailG = this.add.graphics().setDepth(2);
    this.fieldG = this.add.graphics().setDepth(3);
    this.towerG = this.add.graphics().setDepth(6);
    this.unitG = this.add.graphics().setDepth(8);
    this.unitOverG = this.add.graphics().setDepth(11);
    this.wardG = this.add.graphics().setDepth(10);
    this.fxG = this.add.graphics().setDepth(12);

    this.drawStaticArena();
    this.drawStaticDetails();
    this.createTowerTexts();
    this.setupInput();
  }

  setSelection(cardId: CardId | null): void {
    this.selectedCardId = cardId;
    if (this.game?.canvas) {
      this.game.canvas.style.cursor = cardId ? 'crosshair' : 'default';
    }
  }

  /** True while a hand card is held and dragged; gates the building distract preview. */
  setDragging(dragging: boolean): void {
    this.draggingCard = dragging;
  }

  /**
   * Placement cursor position while a hand card is dragged over the arena.
   * Phaser does not track the pointer during a drag that starts on a hand card,
   * so BattleSession feeds the arena point here on every pointer move.
   */
  setDragHover(point: { x: number; y: number } | null): void {
    if (point && point.x >= 0 && point.x <= ARENA.width && point.y >= 0 && point.y <= ARENA.height) {
      this.hover.x = point.x;
      this.hover.y = point.y;
      this.hover.inside = true;
    } else {
      this.hover.inside = false;
    }
  }

  private setupInput(): void {
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.hover.x = pointer.worldX;
      this.hover.y = pointer.worldY;
      this.hover.inside =
        this.hover.x >= 0 &&
        this.hover.x <= ARENA.width &&
        this.hover.y >= 0 &&
        this.hover.y <= ARENA.height;
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const x = pointer.worldX;
      const y = pointer.worldY;
      if (pointer.rightButtonDown()) {
        this.bridge.onArenaClick(x, y, 'right');
      } else {
        this.hover.x = x;
        this.hover.y = y;
        this.hover.inside = true;
        this.bridge.onArenaClick(x, y, 'left');
      }
    });

    const canvas = this.game.canvas;
    this.leaveHandler = () => {
      this.hover.inside = false;
    };
    canvas.addEventListener('pointerleave', this.leaveHandler);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.leaveHandler) canvas.removeEventListener('pointerleave', this.leaveHandler);
    });
  }

  // ---------------------------------------------------------------------------
  // Static arena
  // ---------------------------------------------------------------------------

  private drawStaticArena(): void {
    const g = this.baseG;
    const W = ARENA.width;
    const H = ARENA.height;
    const tile = ARENA.tile;

    // Checkerboard field of light blue and a slightly darker blue, one square
    // per tile, so the grid has no visible 4 x 4 chunk pattern.
    for (let row = 0; row < ARENA.rows; row += 1) {
      for (let col = 0; col < ARENA.cols; col += 1) {
        g.fillStyle((col + row) % 2 === 0 ? FIELD_LIGHT : FIELD_DARK, 1);
        g.fillRect(col * tile, row * tile, tile, tile);
      }
    }

    // A full 3.5 x 3.5 tile white plaza is painted under each side tower and a
    // full 4.5 x 4.5 tile plaza under each main tower. The plazas stay painted
    // after a tower falls, so the rubble sits on the path.
    for (const team of ['player', 'enemy'] as const) {
      for (const lane of ['left', 'right'] as const) {
        const pos = ARENA.towerPositions[team][lane];
        this.drawPlaza(g, pos.x, pos.y, ARENA.sideRoadHalf);
      }
      const main = ARENA.towerPositions[team].main;
      this.drawPlaza(g, main.x, main.y, ARENA.mainRoadHalf);
    }

    // Visible white lane roads: they leave each main tower on the second tile
    // row from its top edge, turn 90 degrees where the side tower center
    // column meets that row and run straight through the plaza under each side
    // tower.
    for (const lane of ['left', 'right'] as const) {
      const route = laneRoutePath(lane);
      this.drawRoad(
        g,
        route.map((point) => [point.x, point.y] as [number, number]),
      );
    }

    // Even dark blue tile grid across the whole field, with no chunk borders.
    for (let col = 0; col <= ARENA.cols; col += 1) {
      const x = col * tile;
      g.lineStyle(1.2, GRID_LINE, 0.22);
      g.lineBetween(x, 0, x, H);
    }
    for (let row = 0; row <= ARENA.rows; row += 1) {
      const y = row * tile;
      g.lineStyle(1.2, GRID_LINE, 0.22);
      g.lineBetween(0, y, W, y);
    }
  }

  /** White lane plaza with a darker edge, centered on a tower. */
  private drawPlaza(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    half: number,
  ): void {
    g.fillStyle(ROAD_EDGE, 1);
    g.fillRoundedRect(x - half - 2, y - half - 2, half * 2 + 4, half * 2 + 4, 8);
    g.fillStyle(ROAD, 1);
    g.fillRoundedRect(x - half, y - half, half * 2, half * 2, 6);
  }

  /**
   * Draws a pale road with a dark edge. Every lane road segment is horizontal
   * or vertical, so each run is a filled strip and the 90 degree turns come out
   * as clean square corners.
   */
  private drawRoad(g: Phaser.GameObjects.Graphics, points: Array<[number, number]>): void {
    const layers: Array<[number, number, number]> = [
      [36, ROAD_EDGE, 0.9],
      [28, ROAD, 1],
    ];
    for (const [width, color, alpha] of layers) {
      const hw = width / 2;
      g.fillStyle(color, alpha);
      for (let i = 1; i < points.length; i += 1) {
        const [ax, ay] = points[i - 1];
        const [bx, by] = points[i];
        const minX = Math.min(ax, bx) - hw;
        const maxX = Math.max(ax, bx) + hw;
        const minY = Math.min(ay, by) - hw;
        const maxY = Math.max(ay, by) + hw;
        g.fillRect(minX, minY, maxX - minX, maxY - minY);
      }
    }
  }

  private drawStaticDetails(): void {
    const g = this.detailG;
    const W = ARENA.width;
    const riverTop = ARENA.riverTop;
    const riverBottom = ARENA.riverBottom;

    // River banks.
    g.fillStyle(0x0f3e63, 1);
    g.fillRect(0, riverTop - 5, W, 5);
    g.fillRect(0, riverBottom, W, 5);
    g.lineStyle(1.6, 0x0b2a45, 0.85);
    g.lineBetween(0, riverTop, W, riverTop);
    g.lineBetween(0, riverBottom, W, riverBottom);

    // Bridges: the only safe crossings. Each bridge is 1.5 tiles wide and 2
    // tiles tall, so it spans exactly from the top bank to the bottom bank.
    for (const bridge of ARENA.bridges) {
      const x = bridge.x;
      const hw = ARENA.bridgeHalfWidth;
      const top = riverTop;
      const bottom = riverBottom;
      const height = bottom - top;

      // Shadow under the deck.
      g.fillStyle(0x0b2a45, 0.35);
      g.fillRoundedRect(x - hw, top + 4, hw * 2, height, 8);

      // Dark curb and wooden deck.
      g.fillStyle(0x2f1d12, 1);
      g.fillRoundedRect(x - hw, top, hw * 2, height, 7);
      g.fillStyle(0x5b3f2c, 1);
      g.fillRoundedRect(x - hw + 2, top + 1, hw * 2 - 4, height - 2, 6);
      g.fillStyle(0x8a6244, 1);
      g.fillRoundedRect(x - hw + 5, top + 4, hw * 2 - 10, height - 8, 4);

      // Planks.
      for (let y = top + 8; y < bottom - 3; y += 8) {
        g.lineStyle(1.2, 0x3a2417, 0.5);
        g.lineBetween(x - hw + 6, y, x + hw - 6, y);
        g.lineStyle(1, 0xf0c896, 0.2);
        g.lineBetween(x - hw + 8, y + 2, x + hw - 8, y + 2);
      }

      // Rails along both edges.
      g.fillStyle(0x3a2417, 1);
      g.fillRoundedRect(x - hw, top + 1, 4, height - 2, 2);
      g.fillRoundedRect(x + hw - 4, top + 1, 4, height - 2, 2);
      g.lineStyle(1.2, 0xf0c896, 0.5);
      g.lineBetween(x - hw + 1.5, top + 6, x - hw + 1.5, bottom - 6);
      g.lineBetween(x + hw - 1.5, top + 6, x + hw - 1.5, bottom - 6);

      // Corner posts.
      for (const py of [top + 3, bottom - 3]) {
        for (const px of [x - hw + 2, x + hw - 2]) {
          g.fillStyle(0x5b3f2c, 1);
          g.fillCircle(px, py, 3.4);
          g.lineStyle(1.1, 0xf0c896, 0.55);
          g.strokeCircle(px, py, 3.4);
        }
      }
    }

    // Small rocks block the grid corners, the riverside corners and both back
    // rows behind the main towers.
    for (const rock of ARENA.rocks) {
      this.drawRock(g, rock.x, rock.y);
    }
  }

  /** Small boulder blocking one tile, drawn from above. */
  private drawRock(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
    const r = ARENA.rockHalf;
    g.fillStyle(0x0b2a45, 0.3);
    g.fillEllipse(x + 2, y + r * 0.62, r * 2.1, r * 0.75);
    fillPoly(
      g,
      [
        [x - r, y + r * 0.2],
        [x - r * 0.72, y - r * 0.62],
        [x - r * 0.05, y - r],
        [x + r * 0.7, y - r * 0.55],
        [x + r, y + r * 0.18],
        [x + r * 0.5, y + r * 0.74],
        [x - r * 0.45, y + r * 0.72],
      ],
      0x6b7c85,
    );
    fillPoly(
      g,
      [
        [x - r * 0.72, y - r * 0.62],
        [x - r * 0.05, y - r],
        [x + r * 0.7, y - r * 0.55],
        [x + r * 0.1, y - r * 0.12],
        [x - r * 0.5, y - r * 0.08],
      ],
      0x9fb0b8,
    );
    fillPoly(
      g,
      [
        [x + r * 0.1, y - r * 0.12],
        [x + r * 0.7, y - r * 0.55],
        [x + r, y + r * 0.18],
        [x + r * 0.5, y + r * 0.74],
        [x + r * 0.08, y + r * 0.38],
      ],
      0x4b5a63,
    );
    g.lineStyle(1.2, 0x2c3a42, 0.85);
    g.beginPath();
    g.moveTo(x - r, y + r * 0.2);
    g.lineTo(x - r * 0.72, y - r * 0.62);
    g.lineTo(x - r * 0.05, y - r);
    g.lineTo(x + r * 0.7, y - r * 0.55);
    g.lineTo(x + r, y + r * 0.18);
    g.lineTo(x + r * 0.5, y + r * 0.74);
    g.lineTo(x - r * 0.45, y + r * 0.72);
    g.closePath();
    g.strokePath();
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------

  update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.1);
    this.clock += dt;

    if (this.engine.phase !== 'ended') {
      this.engine.step(dt);
    }

    const events = this.engine.drainEvents();
    for (const event of events) {
      this.handleEvent(event);
      this.bridge.onEvent(event);
    }

    this.updateFx(dt);
    this.drawWater();
    this.drawField();
    this.drawTowers();
    this.drawUnits();
    this.drawWards();
    this.drawFx();
    this.updateTowerTexts();

    this.bridge.onFrame();
  }

  private drawWater(): void {
    const g = this.waterG;
    g.clear();

    const top = ARENA.riverTop;
    const bottom = ARENA.riverBottom;
    const h = bottom - top;
    const W = ARENA.width;

    g.fillStyle(0x1b6a9c, 1);
    g.fillRect(0, top, W, h);
    g.fillStyle(0x2a80b8, 0.75);
    g.fillRect(0, top + 2, W, 11);
    g.fillStyle(0x155a87, 0.62);
    g.fillRect(0, top + 18, W, 14);
    g.fillStyle(0x0f4a73, 0.55);
    g.fillRect(0, top + 40, W, 12);

    // Drifting wave strokes.
    for (let i = 0; i < 18; i += 1) {
      const lane = i % 4;
      const baseY = top + 8 + lane * 11;
      const speed = 16 + lane * 7;
      const x = ((i * 127 + this.clock * speed) % (W + 120)) - 70;
      const length = 22 + (i % 3) * 16;
      const y = baseY + Math.sin(this.clock * 1.7 + i * 1.9) * 2;
      g.lineStyle(1.6, 0xcdeeff, 0.3 + (i % 3) * 0.06);
      g.lineBetween(x, y, x + length, y);
      g.fillStyle(0xe6f7ff, 0.32);
      g.fillCircle(x + length + 3, y, 1.3);
    }

    // Ripple arcs on the open water in the middle, between the two bridges.
    for (let i = 0; i < 4; i += 1) {
      const rx = W / 2 - 60 + i * 40 + Math.sin(this.clock * 0.6 + i) * 6;
      const ry = top + 22 + (i % 2) * 18;
      const radius = 8 + ((this.clock * 8 + i * 14) % 17);
      g.lineStyle(1.2, 0xcdeeff, 0.22 - ((this.clock + i) % 2) * 0.04);
      g.beginPath();
      g.arc(rx, ry, radius, 0.15, 1.25, false);
      g.strokePath();
    }
  }

  // ---------------------------------------------------------------------------
  // Field overlays: heal zones, spell telegraphs, placement preview
  // ---------------------------------------------------------------------------

  private drawField(): void {
    const g = this.fieldG;
    g.clear();
    const time = this.clock;

    // Open deployment sides stay marked after an enemy side tower is destroyed
    // with one outline only, so the open zone never looks like river water. An
    // open enemy side only reaches 4 tiles from the river. When both sides are
    // open the outline runs across the whole width with no line in the middle.
    const openings = this.engine.deploymentOpenings('player');
    if (openings.left || openings.right) {
      const halfW = ARENA.width / 2;
      const x0 = openings.left ? 1.5 : halfW + 1.5;
      const x1 = openings.right ? ARENA.width - 1.5 : halfW - 1.5;
      const zoneTop = ARENA.riverTop - ARENA.openDeployDepth;
      g.lineStyle(3, TEAM_PALETTES.player.primary, 0.7);
      g.strokeRect(x0, zoneTop + 1.5, x1 - x0, ARENA.openDeployDepth - 3);
    }

    // Active Mending Spring zones.
    for (const zone of this.engine.healZones) {
      const card = getCard(zone.cardId);
      const color = colorNumber(card.color);
      const fade = clamp(zone.remaining / 0.8, 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.2 + zone.id * 1.3);

      g.fillStyle(color, (0.11 + pulse * 0.04) * fade);
      g.fillCircle(zone.x, zone.y, zone.radius);
      g.lineStyle(2.5, color, 0.8 * fade);
      g.strokeCircle(zone.x, zone.y, zone.radius);
      g.lineStyle(1.2, 0xeafff4, 0.22 * fade);
      g.strokeCircle(zone.x, zone.y, zone.radius - 6);

      for (let i = 0; i < 5; i += 1) {
        const angle = i * 2.15 + time * 0.55;
        const radius = zone.radius * (0.24 + 0.14 * i);
        const px = zone.x + Math.cos(angle * 1.2 + i) * radius;
        const py = zone.y + Math.sin(angle + i * 1.7) * radius * 0.68;
        const rise = (time * 0.5 + i * 0.37) % 1;
        const alpha = Math.sin(rise * Math.PI) * 0.6 * fade;
        const s = 4.2;
        const yy = py - rise * 14;
        g.lineStyle(2, 0xe7fff2, alpha);
        g.lineBetween(px - s, yy, px + s, yy);
        g.lineBetween(px, yy - s, px, yy + s);
      }
    }

    // Visible telegraphs for spells that have not landed yet.
    for (const pending of this.engine.pendingSpells) {
      this.drawSpellTelegraph(g, pending, time);
    }

    // Placement preview for the selected hand card.
    if (this.selectedCardId) {
      this.drawPlacementPreview(g, this.selectedCardId, time);
    }
  }

  private drawSpellTelegraph(g: Phaser.GameObjects.Graphics, p: PendingSpell, time: number): void {
    const card = getCard(p.cardId);
    const color = colorNumber(card.color);
    const progress = clamp(1 - p.remaining / p.delay, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(time * 12 + p.id);

    g.fillStyle(color, 0.11 + pulse * 0.04);
    g.fillCircle(p.x, p.y, p.radius);
    g.fillStyle(0xffffff, 0.04 + progress * 0.07);
    g.fillCircle(p.x, p.y, p.radius * (1 - progress * 0.55));

    g.lineStyle(2.5, color, 0.95);
    g.strokeCircle(p.x, p.y, p.radius);
    g.lineStyle(1.2, 0xffffff, 0.22);
    g.strokeCircle(p.x, p.y, p.radius - 5);

    // Rotating dashed warning ring.
    for (let i = 0; i < 12; i += 1) {
      const start = time * 0.85 + (i / 12) * TAU;
      g.lineStyle(2, 0xffffff, 0.5);
      g.beginPath();
      g.arc(p.x, p.y, p.radius - 9, start, start + 0.25, false);
      g.strokePath();
    }

    // Countdown arc around the outside.
    if (progress > 0.004) {
      g.lineStyle(4.5, CREAM, 0.92);
      g.beginPath();
      g.arc(p.x, p.y, p.radius + 4.5, -Math.PI / 2, -Math.PI / 2 + TAU * progress, false);
      g.strokePath();
    }

    // Crosshair.
    g.lineStyle(2, 0xffffff, 0.7);
    g.lineBetween(p.x - 11, p.y, p.x + 11, p.y);
    g.lineBetween(p.x, p.y - 11, p.x, p.y + 11);
    g.fillStyle(0xffffff, 0.92);
    g.fillCircle(p.x, p.y, 2.6);
  }

  private drawPlacementPreview(
    g: Phaser.GameObjects.Graphics,
    cardId: CardId,
    time: number,
  ): void {
    const card = getCard(cardId);
    const spell = card.spell;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.2);
    const tile = ARENA.tile;
    const W = ARENA.width;
    const H = ARENA.height;
    const b = ARENA.bounds;

    // Legal tiles for units and buildings are darkened, so the placeable area
    // stands out. Spells go everywhere, so they get no darkened legal area.
    if (!spell) {
      for (let row = 0; row < ARENA.rows; row += 1) {
        for (let col = 0; col < ARENA.cols; col += 1) {
          const cx = (col + 0.5) * tile;
          const cy = (row + 0.5) * tile;
          const inBounds = cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom;
          if (!inBounds) continue;
          if (this.engine.canPlaceCard(card, 'player', cx, cy)) {
            g.fillStyle(0x0b2a45, 0.24 + pulse * 0.05);
            g.fillRect(col * tile, row * tile, tile, tile);
          }
        }
      }
    }
    for (let col = 0; col <= ARENA.cols; col += 1) {
      const x = col * tile;
      g.lineStyle(1.2, GRID_LINE, 0.22 + pulse * 0.08);
      g.lineBetween(x, 0, x, H);
    }
    for (let row = 0; row <= ARENA.rows; row += 1) {
      const y = row * tile;
      g.lineStyle(1.2, GRID_LINE, 0.22 + pulse * 0.08);
      g.lineBetween(0, y, W, y);
    }

    if (!this.hover.inside) return;

    // Snap the hover point to the center of the tile under the cursor.
    const snapped = snapToTile(this.hover.x, this.hover.y);
    const col = Math.floor(snapped.x / tile);
    const row = Math.floor(snapped.y / tile);
    const hx = snapped.x;
    const hy = snapped.y;
    const valid = this.engine.canPlaceCard(card, 'player', hx, hy);
    const cardColor = colorNumber(card.color);

    // Hovering an unplaceable tile marks every land tile where this card cannot
    // go in transparent red (enemy half, towers, buildings and rocks). The
    // river keeps its normal water color; it just cannot hold the card.
    if (!valid) {
      for (let r = 0; r < ARENA.rows; r += 1) {
        for (let c = 0; c < ARENA.cols; c += 1) {
          const cx = (c + 0.5) * tile;
          const cy = (r + 0.5) * tile;
          const inBounds = cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom;
          if (!inBounds) continue;
          if (cy > ARENA.riverTop && cy < ARENA.riverBottom) continue;
          if (this.engine.canPlaceCard(card, 'player', cx, cy)) continue;
          g.fillStyle(0x991b1b, 0.42 + pulse * 0.05);
          g.fillRect(c * tile, r * tile, tile, tile);
        }
      }
    }

    // Highlight the target tile.
    g.fillStyle(valid ? cardColor : 0xdc2626, valid ? 0.28 : 0.34);
    g.fillRect(col * tile, row * tile, tile, tile);
    g.lineStyle(2.4, valid ? 0x0b2a45 : 0xdc2626, 0.95);
    g.strokeRect(col * tile + 1, row * tile + 1, tile - 2, tile - 2);
    g.lineStyle(1.2, valid ? 0xffffff : 0xfecaca, 0.6);
    g.strokeRect(col * tile + 4, row * tile + 4, tile - 8, tile - 8);

    if (spell) {
      if (!valid) {
        g.lineStyle(2.5, 0xdc2626, 0.9);
        g.strokeCircle(hx, hy, 14);
        g.lineBetween(hx - 7, hy - 7, hx + 7, hy + 7);
        g.lineBetween(hx + 7, hy - 7, hx - 7, hy + 7);
        return;
      }
      const radius = spell.radius;
      g.fillStyle(cardColor, 0.12);
      g.fillCircle(hx, hy, radius);
      g.lineStyle(2.5, cardColor, 0.95);
      g.strokeCircle(hx, hy, radius);
      g.lineStyle(1.4, 0x0b2a45, 0.45);
      g.strokeCircle(hx, hy, radius - 6);

      // Rotating dashed inner ring.
      for (let i = 0; i < 10; i += 1) {
        const start = time * 0.7 + (i / 10) * TAU;
        g.lineStyle(2, 0x0b2a45, 0.55);
        g.beginPath();
        g.arc(hx, hy, Math.min(radius * 0.45, 30), start, start + 0.35, false);
        g.strokePath();
      }
      g.lineStyle(2, 0x0b2a45, 0.85);
      g.lineBetween(hx - 10, hy, hx + 10, hy);
      g.lineBetween(hx, hy - 10, hx, hy + 10);
      g.fillStyle(0x0b2a45, 0.92);
      g.fillCircle(hx, hy, 2.5);

      // Spell-spawned units follow hand placement, so mark the tile where the
      // unit will appear (the nearest legal unit tile to the cast spot).
      if (spell.kind === 'rift' && spell.spawnCardId) {
        const spawnCard = getCard(spell.spawnCardId);
        const spawn = this.engine.spellSpawnPoint(spell.spawnCardId, 'player', hx, hy);
        if (spawn) {
          const spawnColor = colorNumber(spawnCard.color);
          const sc = Math.floor(spawn.x / tile);
          const sr = Math.floor(spawn.y / tile);
          const hr = spawnCard.unit?.visualRadius ?? tile * 0.55;
          g.fillStyle(spawnColor, 0.3);
          g.fillRect(sc * tile, sr * tile, tile, tile);
          g.lineStyle(2.2, spawnColor, 0.95);
          g.strokeRect(sc * tile + 1, sr * tile + 1, tile - 2, tile - 2);
          g.fillStyle(0x0b2a45, 0.32);
          g.fillCircle(spawn.x, spawn.y, hr + 6);
          g.fillStyle(spawnColor, 0.45);
          g.fillCircle(spawn.x, spawn.y, hr + 1);
          g.lineStyle(2.2, 0x2563eb, 0.95);
          g.strokeCircle(spawn.x, spawn.y, hr + 5);
        }
      }
      return;
    }

    const radius = card.building?.radius ?? card.unit?.visualRadius ?? tile * 0.75;
    if (!valid) {
      g.lineStyle(2.5, 0xdc2626, 0.9);
      g.strokeCircle(hx, hy, radius + 6);
      return;
    }

    g.fillStyle(0x0b2a45, 0.35);
    g.fillCircle(hx, hy, radius + 7);
    g.fillStyle(cardColor, 0.4);
    g.fillCircle(hx, hy, radius + 1);
    g.lineStyle(2.5, 0x2563eb, 0.95);
    g.strokeCircle(hx, hy, radius + 6);
    g.lineStyle(1.5, 0x0b2a45, 0.75);
    g.strokeCircle(hx, hy, radius + 11);
    g.fillStyle(0x0b2a45, 0.9);
    g.fillTriangle(hx - 6, hy - radius - 21, hx + 6, hy - radius - 21, hx, hy - radius - 13);
  }

  // ---------------------------------------------------------------------------
  // Towers and wards
  // ---------------------------------------------------------------------------

  private drawTowers(): void {
    const g = this.towerG;
    g.clear();
    for (const tower of this.engine.towers) {
      if (tower.health > 0) this.drawTower(g, tower);
      else this.drawRubble(g, tower);
    }
  }

  private drawTower(g: Phaser.GameObjects.Graphics, tower: TowerEntity): void {
    const p = TEAM_PALETTES[tower.team];
    const isMain = tower.slot === 'main';
    const x = tower.x;
    const y = tower.y;
    // The tower asset keeps its size; tower.radius is the smaller hit box.
    const r = tower.visualRadius;
    const flash = tower.hitFlash > 0 ? clamp(tower.hitFlash / 0.16, 0, 1) : 0;

    // Shadow.
    g.fillStyle(0x0b2a45, 0.28);
    g.fillEllipse(x, y + r * 0.62, r * 2.5, r * 0.9);

    if (!isMain) {
      // Side towers: a short, 3 x 3 tile square keep seen from above.
      const s = r * 0.97;
      g.fillStyle(p.deep, 1);
      g.fillRoundedRect(x - s - 4, y - s - 4, (s + 4) * 2, (s + 4) * 2, 10);
      g.fillStyle(p.base, 1);
      g.fillRoundedRect(x - s, y - s, s * 2, s * 2, 8);
      g.fillStyle(p.baseTop, 1);
      g.fillRoundedRect(x - s + 6, y - s + 6, (s - 6) * 2, (s - 6) * 2, 6);
      g.fillStyle(p.primary, 0.55);
      g.fillRoundedRect(x - s + 15, y - s + 15, (s - 15) * 2, (s - 15) * 2, 5);
      g.fillStyle(p.light, 0.55);
      g.fillRoundedRect(x - s + 22, y - s + 22, (s - 22) * 2, (s - 22) * 2, 4);
      // Corner battlements.
      const cw = s * 0.34;
      for (const cx of [x - s, x + s - cw]) {
        for (const cy of [y - s, y + s - cw]) {
          g.fillStyle(p.base, 1);
          g.fillRoundedRect(cx, cy, cw, cw, 4);
          g.lineStyle(1.4, p.deep, 0.9);
          g.strokeRoundedRect(cx, cy, cw, cw, 4);
        }
      }
      // Team gem in the middle.
      const gm = s * 0.26;
      fillPoly(g, [[x, y - gm], [x + gm, y], [x, y + gm], [x - gm, y]], p.primary);
      fillPoly(g, [[x, y - gm], [x - gm, y], [x, y]], p.light, 0.85);
      strokePoly(g, [[x, y - gm], [x + gm, y], [x, y + gm], [x - gm, y]], 0xffffff, 0.75, 1.6);
      if (flash > 0) {
        g.fillStyle(0xffffff, flash * 0.4);
        g.fillRoundedRect(x - s, y - s, s * 2, s * 2, 8);
      }
      return;
    }

    // Main tower: a large 4 x 4 tile square keep that stays inside its
    // footprint, with flat colors and no glow effects.
    const s = r * 0.94;
    g.fillStyle(p.deep, 1);
    g.fillRoundedRect(x - s - 4, y - s - 4, (s + 4) * 2, (s + 4) * 2, 16);
    g.fillStyle(p.base, 1);
    g.fillRoundedRect(x - s, y - s, s * 2, s * 2, 13);
    g.fillStyle(p.baseTop, 1);
    g.fillRoundedRect(x - s + 10, y - s + 10, (s - 10) * 2, (s - 10) * 2, 10);
    g.fillStyle(p.primary, 0.55);
    g.fillRoundedRect(x - s + 24, y - s + 24, (s - 24) * 2, (s - 24) * 2, 8);
    g.fillStyle(p.light, 0.5);
    g.fillRoundedRect(x - s + 34, y - s + 34, (s - 34) * 2, (s - 34) * 2, 6);
    g.lineStyle(2, p.deep, 0.5);
    g.strokeRoundedRect(x - s + 17, y - s + 17, (s - 17) * 2, (s - 17) * 2, 8);

    // Corner battlements.
    const cw = s * 0.32;
    for (const cx of [x - s, x + s - cw]) {
      for (const cy of [y - s, y + s - cw]) {
        g.fillStyle(p.base, 1);
        g.fillRoundedRect(cx, cy, cw, cw, 7);
        g.lineStyle(2, p.deep, 0.9);
        g.strokeRoundedRect(cx, cy, cw, cw, 7);
        g.fillStyle(p.baseTop, 0.8);
        g.fillRect(cx + 4, cy + 4, cw - 8, 5);
      }
    }

    // Gate stones on the four sides.
    const gateOffset = s * 0.44;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const gx = x + dx * gateOffset;
      const gy = y + dy * gateOffset;
      g.fillStyle(p.base, 1);
      g.fillRoundedRect(gx - 9, gy - 9, 18, 18, 5);
      g.lineStyle(1.6, p.deep, 0.9);
      g.strokeRoundedRect(gx - 9, gy - 9, 18, 18, 5);
    }

    // Crystal in the middle.
    const cg = r * 0.34;
    const crystal: Array<[number, number]> = [
      [x, y - cg],
      [x + cg * 0.72, y],
      [x, y + cg],
      [x - cg * 0.72, y],
    ];
    fillPoly(g, crystal, p.light);
    fillPoly(g, [[x, y - cg], [x - cg * 0.72, y], [x, y], [x + cg * 0.14, y - cg * 0.4]], 0xffffff, 0.34);
    fillPoly(g, [[x - cg * 0.72, y], [x, y + cg], [x, y], [x + cg * 0.07, y + cg * 0.35]], p.primary, 0.75);
    strokePoly(g, crystal, p.deep, 0.85, 2.2);
    if (flash > 0) {
      g.fillStyle(0xffffff, flash * 0.35);
      g.fillRoundedRect(x - s, y - s, s * 2, s * 2, 13);
    }
  }

  private drawRubble(g: Phaser.GameObjects.Graphics, tower: TowerEntity): void {
    const x = tower.x;
    const y = tower.y;
    const r = tower.visualRadius;
    const p = TEAM_PALETTES[tower.team];
    const isMain = tower.slot === 'main';

    // A side tower's rubble stays inside its 3.5 x 3.5 tile path plaza, with a
    // soft shadow so the white path around it keeps its color.
    g.fillStyle(0x020607, isMain ? 0.42 : 0.24);
    g.fillEllipse(x, y + r * 0.45, isMain ? r * 2.2 : r * 1.55, isMain ? r * 0.8 : r * 0.52);
    g.fillStyle(0x172124, 1);
    g.fillEllipse(x, y + r * 0.35, isMain ? r * 1.5 : r * 1.2, isMain ? r * 0.58 : r * 0.46);
    g.lineStyle(1.5, 0x2e3e42, 0.9);
    g.strokeEllipse(x, y + r * 0.35, isMain ? r * 1.5 : r * 1.2, isMain ? r * 0.58 : r * 0.46);

    const chunks: Array<[number, number, number, number, number]> = isMain
      ? [
          [-22, 12, 14, 11, 0.3],
          [6, 18, 12, 8, -0.4],
          [22, 4, 11, 12, 0.1],
          [-4, -4, 10, 9, 0.7],
          [-26, 24, 9, 7, -0.2],
        ]
      : [
          [-14, 8, 11, 8, 0.35],
          [6, 12, 9, 7, -0.3],
          [16, 2, 8, 9, 0.2],
          [-2, -3, 8, 7, 0.6],
        ];
    for (const [dx, dy, w, h, angle] of chunks) {
      const cx = x + dx;
      const cy = y + dy;
      fillPoly(
        g,
        [
          [cx - w, cy],
          [cx - w * 0.3, cy - h],
          [cx + w * 0.8, cy - h * 0.5],
          [cx + w, cy + h * 0.4],
          [cx - w * 0.4, cy + h * 0.7],
        ],
        0x263438,
      );
      strokePoly(
        g,
        [
          [cx - w, cy],
          [cx - w * 0.3, cy - h],
          [cx + w * 0.8, cy - h * 0.5],
          [cx + w, cy + h * 0.4],
          [cx - w * 0.4, cy + h * 0.7],
        ],
        0x43575c,
        0.7,
        1.2,
      );
      g.lineStyle(1, 0x0e1517, 0.6);
      g.lineBetween(cx - w * 0.3, cy - h * 0.2, cx + w * 0.2 + angle * 4, cy + h * 0.3);
    }

    // Dying ember and broken glint.
    g.fillStyle(p.primary, 0.16);
    g.fillCircle(x, y + r * 0.3, r * 0.52);
    g.fillStyle(0xff8a4c, 0.36 + 0.22 * Math.sin(this.clock * 5 + x * 0.03));
    g.fillCircle(x - 5, y + r * 0.28, 2.4);
    g.fillStyle(p.light, 0.55);
    g.fillCircle(x + 9, y + r * 0.42, 1.8);
  }

  private createTowerTexts(): void {
    for (const tower of this.engine.towers) {
      const layout = towerBarLayout(tower);
      const isMain = tower.slot === 'main';
      const hp = this.add
        .text(tower.x, layout.barY + layout.barH, String(tower.maxHealth), {
          fontFamily: "'Bricolage Grotesque Variable', 'Bricolage Grotesque', sans-serif",
          fontSize: isMain ? '17px' : '15px',
          fontStyle: '800',
          color: '#FFFFFF',
          stroke: '#0b2a45',
          strokeThickness: 4,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(17);
      this.towerTexts.set(tower.id, { hp });
    }
  }

  private updateTowerTexts(): void {
    for (const tower of this.engine.towers) {
      const ui = this.towerTexts.get(tower.id);
      if (!ui) continue;
      const alive = tower.health > 0;
      // The main tower shows its health only after one side tower is destroyed.
      const visible = alive && (tower.slot !== 'main' || this.engine.isMainExposed(tower.team));
      ui.hp.setVisible(visible);
      if (!visible) continue;
      const hpText = String(Math.max(0, Math.ceil(tower.health)));
      if (ui.hp.text !== hpText) ui.hp.setText(hpText);
      const layout = towerBarLayout(tower);
      ui.hp.setPosition(tower.x, layout.barY + layout.barH);
    }
  }

  private drawWards(): void {
    const g = this.wardG;
    g.clear();

    for (const tower of this.engine.towers) {
      if (tower.health <= 0) continue;
      const isMain = tower.slot === 'main';
      // The main tower health bar stays hidden while the shield is up.
      if (isMain && !this.engine.isMainExposed(tower.team)) continue;
      const p = TEAM_PALETTES[tower.team];
      const { barW, barH, barX, barY } = towerBarLayout(tower);
      const ratio = clamp(tower.health / tower.maxHealth, 0, 1);

      // Health bar track.
      g.fillStyle(0x0b2a45, 0.9);
      g.fillRoundedRect(barX - 2, barY - 2, barW + 4, barH + 4, 5);
      g.fillStyle(0x123a5c, 1);
      g.fillRoundedRect(barX, barY, barW, barH, 4);

      // Health fill.
      const fillWidth = Math.max(ratio > 0 ? 5 : 0, barW * ratio);
      if (fillWidth > 0) {
        g.fillStyle(p.primary, 1);
        g.fillRoundedRect(barX, barY, fillWidth, barH, 4);
        g.fillStyle(p.light, 0.4);
        g.fillRoundedRect(barX + 2, barY + 2, Math.max(0, fillWidth - 4), 3, 2);
      }

      // Bar border.
      g.lineStyle(1.4, 0x0b2a45, 0.85);
      g.strokeRoundedRect(barX - 1, barY - 1, barW + 2, barH + 2, 5);

      if (tower.hitFlash > 0) {
        g.fillStyle(0xffffff, clamp(tower.hitFlash / 0.16, 0, 1) * 0.3);
        g.fillRoundedRect(barX, barY, barW, barH, 4);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Units
  // ---------------------------------------------------------------------------

  /**
   * Building placement preview under the pointer. Returns null unless a
   * building card is being dragged over a legal tile, so the distract
   * indicator only shows while dragging the building in range.
   */
  private buildingPreview(): {
    x: number;
    y: number;
    radius: number;
    distractionRange: number;
  } | null {
    if (!this.selectedCardId || !this.draggingCard || !this.hover.inside) return null;
    const card = getCard(this.selectedCardId);
    const building = card.building;
    if (!building) return null;
    const snapped = snapToTile(this.hover.x, this.hover.y);
    if (!this.engine.canPlaceCard(card, 'player', snapped.x, snapped.y)) return null;
    return {
      x: snapped.x,
      y: snapped.y,
      radius: building.radius,
      distractionRange: building.distractionRange,
    };
  }

  private drawUnits(): void {
    this.syncUnitSprites();

    const g = this.unitG;
    g.clear();
    const over = this.unitOverG;
    over.clear();
    // Enemy units a dragged building would distract get a red glow and an !
    // mark above them, only while a building card is being dragged in range.
    const preview = this.buildingPreview();
    const distracted = preview
      ? new Set(
          this.engine
            .buildingDistractionTargets(
              'player',
              preview.x,
              preview.y,
              preview.radius,
              preview.distractionRange,
            )
            .map((unit) => unit.id),
        )
      : null;
    for (const unit of this.engine.units) {
      if (unit.health > 0) this.drawUnit(g, over, unit, Boolean(distracted?.has(unit.id)));
    }
  }

  /** Creates, moves and removes the card-character sprite for each unit and building. */
  private syncUnitSprites(): void {
    const alive = new Set<number>();
    for (const unit of this.engine.units) {
      if (unit.health <= 0) continue;
      alive.add(unit.id);
      const key = `char-${unit.cardId}`;
      if (!this.textures.exists(key)) continue;
      let sprite = this.unitSprites.get(unit.id);
      if (!sprite) {
        sprite = this.add.image(unit.x, unit.y, key).setDepth(9);
        this.unitSprites.set(unit.id, sprite);
      }
      const r = unit.visualRadius;
      const height = unit.isBuilding ? r * 2.9 : r * 2.65;
      // Attack lunge: melee units push forward and ranged units kick back
      // briefly on each hit, so it is clear which unit is attacking.
      let lunge = 0;
      if (!unit.isBuilding && unit.attackFlash > 0) {
        const t = clamp(1 - unit.attackFlash / UNIT_ATTACK_FLASH, 0, 1);
        const swing = Math.sin(t * Math.PI);
        lunge = unit.range >= ARENA.rangedAttackMin ? -r * 0.3 * swing : r * 0.6 * swing;
      }
      const dirX = unit.facingX || 0;
      const dirY = unit.facingY || (unit.team === 'player' ? -1 : 1);
      // The card art keeps its full asset size; the hit box is the smaller body.
      sprite.setDisplaySize(height * 0.75, height);
      sprite.setPosition(unit.x + dirX * lunge, unit.y - r * 0.18 + dirY * lunge);
      sprite.setFlipX(!unit.isBuilding && unit.facingX < -0.15);
      if (unit.hitFlash > 0) sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else sprite.clearTint();
    }
    for (const [id, sprite] of this.unitSprites) {
      if (!alive.has(id)) {
        sprite.destroy();
        this.unitSprites.delete(id);
      }
    }
  }

  private drawUnit(
    g: Phaser.GameObjects.Graphics,
    over: Phaser.GameObjects.Graphics,
    unit: UnitEntity,
    distracted = false,
  ): void {
    const p = TEAM_PALETTES[unit.team];
    const bodyColor = colorNumber(getCard(unit.cardId).color);
    const x = unit.x;
    const y = unit.y;
    // The card art keeps its asset size; the hit box is the smaller body.
    const r = unit.visualRadius;
    const hit = unit.radius;
    const fx = unit.facingX || 0;
    const fy = unit.facingY || (unit.team === 'player' ? -1 : 1);

    // Ground shadow and team disc behind the card character.
    g.fillStyle(0x0b2a45, 0.3);
    g.fillEllipse(x, y + r * 0.82, r * 2.05, r * 0.72);
    g.fillStyle(p.primary, 0.22);
    g.fillCircle(x, y, r + 1);

    // Soft pulsing taunt aura for Decoy Totem.
    if (unit.kind === 'totem') {
      const pulse = (this.clock * 0.75 + unit.id * 0.31) % 1;
      g.lineStyle(2, bodyColor, (1 - pulse) * 0.5);
      g.strokeCircle(x, y, r + 10 + pulse * 20);
    }

    // Red glow on an enemy unit that the dragged building would distract.
    if (distracted) {
      const pulse = 0.5 + 0.5 * Math.sin(this.clock * 9);
      over.fillStyle(0xdc2626, 0.2 + pulse * 0.12);
      over.fillCircle(x, y, r + 10 + pulse * 2);
      over.lineStyle(3, 0xdc2626, 0.88);
      over.strokeCircle(x, y, r + 8 + pulse * 2);
      over.lineStyle(1.6, 0xfecaca, 0.8);
      over.strokeCircle(x, y, r + 13 + pulse * 2);
    }

    // Visible hit box: a team-colored ring around the smaller body.
    over.lineStyle(4.5, 0x0b2a45, 0.85);
    over.strokeCircle(x, y, hit + 1.5);
    over.lineStyle(2.4, unit.team === 'player' ? 0x2563eb : 0xdc2626, 1);
    over.strokeCircle(x, y, hit + 0.5);
    if (unit.attackFlash > 0 && !unit.isBuilding) {
      const alpha = clamp(unit.attackFlash / UNIT_ATTACK_FLASH, 0, 1);
      if (unit.range >= ARENA.rangedAttackMin) {
        over.fillStyle(0xffffff, alpha * 0.8);
        over.fillCircle(x + fx * r * 0.9, y + fy * r * 0.9, 3.4);
      } else {
        const angle = Math.atan2(fy, fx);
        over.lineStyle(3.4, CREAM, alpha * 0.95);
        over.beginPath();
        over.arc(x, y, r + 9, angle - 0.62, angle + 0.62, false);
        over.strokePath();
        over.lineStyle(2, p.light, alpha * 0.85);
        over.beginPath();
        over.arc(x, y, r + 14, angle - 0.42, angle + 0.42, false);
        over.strokePath();
      }
    }

    // Health bar, above the card character.
    const barW = unit.kind === 'totem' ? 44 : Math.max(34, r * 2.3);
    const barH = 6;
    const barX = x - barW / 2;
    const barY = y - r * (unit.isBuilding ? 1.85 : 1.75) - 8;
    const ratio = clamp(unit.health / unit.maxHealth, 0, 1);
    over.fillStyle(0x0b2a45, 0.9);
    over.fillRoundedRect(barX - 1.5, barY - 1.5, barW + 3, barH + 3, 3.5);
    over.fillStyle(p.primary, 1);
    if (ratio > 0) {
      over.fillRoundedRect(barX, barY, Math.max(3, barW * ratio), barH, 3);
    }

    // ! mark above an enemy unit that the dragged building would distract.
    if (distracted) {
      const bx = x;
      const by = barY - 16;
      over.fillStyle(0x7f1d1d, 0.95);
      over.fillCircle(bx, by, 10.5);
      over.fillStyle(0xdc2626, 1);
      over.fillCircle(bx, by, 8.5);
      over.lineStyle(1.6, 0xffffff, 0.9);
      over.strokeCircle(bx, by, 8.5);
      over.fillStyle(0xffffff, 1);
      over.fillRoundedRect(bx - 1.8, by - 5.4, 3.6, 6.6, 1.6);
      over.fillCircle(bx, by + 4.1, 1.9);
    }

    // Small green plus when a unit is being healed.
    if (this.isUnitBeingHealed(unit)) {
      const px = x + barW / 2 + 7;
      const py = barY + 2;
      over.lineStyle(2.4, 0x16a34a, 0.95);
      over.lineBetween(px - 3.5, py, px + 3.5, py);
      over.lineBetween(px, py - 3.5, px, py + 3.5);
    }
  }

  private isUnitBeingHealed(unit: UnitEntity): boolean {
    if (unit.health >= unit.maxHealth || unit.isBuilding) return false;
    return this.engine.healZones.some(
      (zone) =>
        zone.team === unit.team &&
        Math.hypot(zone.x - unit.x, zone.y - unit.y) <= zone.radius + unit.radius * 0.35,
    );
  }

  // ---------------------------------------------------------------------------
  // VFX
  // ---------------------------------------------------------------------------

  private handleEvent(event: BattleEvent): void {
    switch (event.type) {
      case 'unit-spawned': {
        const card = getCard(event.cardId);
        const color = colorNumber(card.color);
        this.addRing(event.x, event.y, event.radius + 2, event.radius + 32, 0.38, color, 3, 0.16);
        this.addRing(
          event.x,
          event.y,
          event.radius + 4,
          event.radius + 20,
          0.3,
          TEAM_PALETTES[event.team].primary,
          2,
          0,
        );
        break;
      }
      case 'unit-died': {
        const color = colorNumber(getCard(event.cardId).color);
        this.addRing(event.x, event.y, event.radius * 0.6, event.radius + 26, 0.4, color, 2.5, 0.08);
        this.spawnBurst(
          event.x,
          event.y,
          8,
          [color, TEAM_PALETTES[event.team].primary],
          70,
          170,
          0.45,
          2.6,
        );
        this.addFloater(
          event.x,
          event.y - event.radius - 14,
          event.kind === 'totem' ? 'TOTEM DOWN' : 'DOWN',
          '#FDE68A',
          12,
          0.7,
        );
        break;
      }
      case 'unit-attack': {
        const color = colorNumber(getCard(event.cardId).color);
        if (event.ranged) {
          // The hit spark for a ranged shot fires when the shot lands.
          this.addProjectile(event.fromX, event.fromY, event.toX, event.toY, color, 0.16, 4);
          this.addRing(event.fromX, event.fromY, 8, 18, 0.18, color, 2, 0.1);
        } else {
          // Melee hit: a bright spark and a small burst on the target so it is
          // easy to see which unit just landed a hit.
          this.addRing(event.toX, event.toY, 4, 19, 0.2, CREAM, 2.6, 0);
          this.spawnBurst(
            event.toX,
            event.toY,
            6,
            [color, CREAM, 0xffffff],
            45,
            140,
            0.3,
            2.5,
          );
        }
        break;
      }
      case 'unit-damaged': {
        if (event.cause === 'spell') {
          this.addFloater(
            event.x + (this.rng() - 0.5) * 14,
            event.y - 18,
            `-${Math.round(event.amount)}`,
            '#FFF3D6',
            14,
            0.7,
          );
        }
        break;
      }
      case 'tower-attack': {
        const p = TEAM_PALETTES[event.team];
        // Slightly slower and larger than a unit shot, so tower fire is easy to follow.
        this.addProjectile(event.fromX, event.fromY - 32, event.toX, event.toY, p.primary, 0.19, 6);
        this.addRing(event.fromX, event.fromY - 32, 12, 30, 0.24, p.light, 2.4, 0.12);
        break;
      }
      case 'tower-damaged': {
        const p = TEAM_PALETTES[event.team];
        if (event.source === 'spell') {
          this.addFloater(
            event.x + (this.rng() - 0.5) * 16,
            event.y - 46,
            `-${Math.round(event.amount)}`,
            event.team === 'enemy' ? '#FFE4A8' : '#FFB4B4',
            22,
            0.95,
          );
        }
        this.spawnBurst(
          event.x,
          event.y - 8,
          event.source === 'spell' ? 7 : 3,
          [p.primary, CREAM],
          40,
          140,
          0.35,
          2.2,
        );
        break;
      }
      case 'tower-destroyed': {
        const p = TEAM_PALETTES[event.team];
        this.addRing(event.x, event.y, 20, 155, 0.7, p.primary, 5, 0.16);
        this.addRing(event.x, event.y, 12, 92, 0.5, CREAM, 3, 0.2);
        this.spawnBurst(
          event.x,
          event.y,
          28,
          [p.primary, p.light, 0xffd166, 0x3a2a21],
          80,
          300,
          0.85,
          4.5,
          160,
        );
        this.addFloater(
          event.x,
          event.y - 72,
          event.slot === 'main' ? 'MAIN TOWER DOWN' : 'TOWER DOWN',
          '#FFF3D6',
          18,
          1.4,
        );
        this.cameras.main.shake(
          event.slot === 'main' ? 420 : 220,
          event.slot === 'main' ? 0.011 : 0.006,
        );
        break;
      }
      case 'main-exposed': {
        const p = TEAM_PALETTES[event.team];
        this.addRing(event.x, event.y, 30, 132, 0.8, GOLD, 4, 0.14);
        this.addRing(event.x, event.y, 20, 86, 0.55, p.primary, 3, 0.1);
        break;
      }
      case 'spell-impact': {
        const color = colorNumber(getCard(event.cardId).color);
        if (event.kind === 'meteor') {
          this.addRing(event.x, event.y, 18, event.radius * 1.28, 0.55, color, 8, 0.34);
          this.addRing(event.x, event.y, 10, event.radius * 0.95, 0.42, CREAM, 4, 0.36);
          this.addRing(event.x, event.y, event.radius * 0.65, event.radius, 1.5, 0x190d0b, 5, 0.2);
          this.spawnBurst(
            event.x,
            event.y,
            28,
            [color, 0xff8a4c, 0xffd166, CREAM],
            70,
            290,
            0.8,
            5,
            140,
          );
          this.cameras.main.shake(170, 0.006);
        } else {
          this.addRing(event.x, event.y, 12, event.radius * 1.2, 0.48, color, 6, 0.28);
          this.addRing(event.x, event.y, 8, event.radius * 0.85, 0.36, 0xffe4ec, 3, 0.3);
          this.spawnBurst(
            event.x,
            event.y,
            14,
            [color, 0xff8fb3, CREAM],
            50,
            200,
            0.6,
            4,
          );
          this.cameras.main.shake(100, 0.003);
        }
        break;
      }
      case 'card-played': {
        const card = getCard(event.cardId);
        if (card.spell?.kind === 'mending') {
          this.addRing(event.x, event.y, 20, 104, 0.45, colorNumber(card.color), 4, 0.12);
        }
        break;
      }
      default:
        break;
    }
  }

  private addRing(
    x: number,
    y: number,
    r0: number,
    r1: number,
    life: number,
    color: number,
    width: number,
    fillAlpha: number,
  ): void {
    this.rings.push({ x, y, age: 0, life, r0, r1, color, width, fillAlpha });
  }

  private addProjectile(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    color: number,
    life: number,
    width: number,
  ): void {
    this.projectiles.push({ fromX, fromY, toX, toY, age: 0, life, color, width });
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    colors: number[],
    minSpeed: number,
    maxSpeed: number,
    life: number,
    size: number,
    gravity = 0,
  ): void {
    for (let i = 0; i < count; i += 1) {
      const angle = this.rng() * TAU;
      const speed = minSpeed + this.rng() * (maxSpeed - minSpeed);
      const color = colors[Math.floor(this.rng() * colors.length)];
      this.particles.push({
        x: x + (this.rng() - 0.5) * 10,
        y: y + (this.rng() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - speed * 0.15,
        age: 0,
        life: life * (0.65 + this.rng() * 0.55),
        size: size * (0.55 + this.rng() * 0.8),
        color,
        gravity,
        diamond: this.rng() > 0.55,
      });
    }
    if (this.particles.length > 280) {
      this.particles.splice(0, this.particles.length - 280);
    }
  }

  private addFloater(
    x: number,
    y: number,
    text: string,
    color: string,
    fontSize: number,
    life: number,
  ): void {
    const obj = this.add
      .text(x, y, text, {
        fontFamily: 'Manrope Variable, sans-serif',
        fontSize: `${fontSize}px`,
        fontStyle: 'bold',
        color,
        stroke: '#061013',
        strokeThickness: 4,
        align: 'center',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(22);
    this.floaters.push({ obj, age: 0, life, startY: y, rise: 26 + fontSize });
    if (this.floaters.length > 36) {
      const oldest = this.floaters.shift();
      oldest?.obj.destroy();
    }
  }

  private updateFx(dt: number): void {
    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      this.rings[i].age += dt;
      if (this.rings[i].age >= this.rings[i].life) this.rings.splice(i, 1);
    }
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      this.projectiles[i].age += dt;
      if (this.projectiles[i].age >= this.projectiles[i].life) {
        const proj = this.projectiles[i];
        this.projectiles.splice(i, 1);
        // Hit spark on arrival, so it lands with the shot instead of at launch.
        const big = proj.width >= 6;
        this.addRing(proj.toX, proj.toY, big ? 5 : 3, big ? 22 : 15, 0.2, proj.color, 2.2, 0);
        this.spawnBurst(
          proj.toX,
          proj.toY,
          big ? 6 : 4,
          [proj.color, CREAM],
          40,
          big ? 140 : 120,
          0.28,
          big ? 2.8 : 2.2,
        );
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= 1 - 2.2 * dt;
      p.vy *= 1 - 0.6 * dt;
    }
    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const f = this.floaters[i];
      f.age += dt;
      const t = clamp(f.age / f.life, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      f.obj.y = f.startY - f.rise * eased;
      f.obj.setAlpha(clamp(1 - Math.pow(t, 2.4), 0, 1));
      if (f.age >= f.life) {
        f.obj.destroy();
        this.floaters.splice(i, 1);
      }
    }
  }

  private drawFx(): void {
    const g = this.fxG;
    g.clear();

    // Expanding rings.
    for (const ring of this.rings) {
      const t = clamp(ring.age / ring.life, 0, 1);
      const eased = 1 - Math.pow(1 - t, 2.4);
      const radius = ring.r0 + (ring.r1 - ring.r0) * eased;
      const alpha = 1 - t;
      if (ring.fillAlpha > 0) {
        g.fillStyle(ring.color, ring.fillAlpha * Math.pow(1 - t, 2.2));
        g.fillCircle(ring.x, ring.y, radius);
      }
      g.lineStyle(Math.max(0.8, ring.width * (1 - t * 0.6)), ring.color, alpha * 0.92);
      g.strokeCircle(ring.x, ring.y, radius);
    }

    // Projectiles (tower bolts and Spore Sniper shots).
    for (const proj of this.projectiles) {
      const t = clamp(proj.age / proj.life, 0, 1);
      const eased = 1 - Math.pow(1 - t, 2);
      const headX = proj.fromX + (proj.toX - proj.fromX) * eased;
      const headY = proj.fromY + (proj.toY - proj.fromY) * eased;
      const tailT = Math.max(0, eased - 0.32);
      const tailX = proj.fromX + (proj.toX - proj.fromX) * tailT;
      const tailY = proj.fromY + (proj.toY - proj.fromY) * tailT;
      const alpha = 1 - Math.pow(t, 3);

      g.lineStyle(proj.width + 5, proj.color, 0.26 * alpha);
      g.lineBetween(tailX, tailY, headX, headY);
      g.lineStyle(proj.width, proj.color, 0.98 * alpha);
      g.lineBetween(tailX, tailY, headX, headY);
      g.fillStyle(proj.color, 0.3 * alpha);
      g.fillCircle(headX, headY, proj.width * 1.75);
      g.lineStyle(1.6, 0xffffff, 0.6 * alpha);
      g.strokeCircle(headX, headY, proj.width * 1.1);
      g.fillStyle(0xffffff, 0.92 * alpha);
      g.fillCircle(headX, headY, proj.width * 0.7);
    }

    // Impact particles.
    for (const p of this.particles) {
      const t = clamp(p.age / p.life, 0, 1);
      const alpha = 1 - Math.pow(t, 2);
      const size = p.size * (1 - t * 0.55);
      g.fillStyle(p.color, alpha);
      if (p.diamond) {
        fillPoly(
          g,
          [
            [p.x, p.y - size * 1.4],
            [p.x + size, p.y],
            [p.x, p.y + size * 1.4],
            [p.x - size, p.y],
          ],
          p.color,
          alpha,
        );
      } else {
        g.fillCircle(p.x, p.y, size);
      }
    }
  }
}

/** Builds a Phaser scene class bound to one battle session. */
export function createArenaSceneClass(
  bridge: ArenaBridge,
  onReady?: (scene: ArenaScene) => void,
): new () => Phaser.Scene {
  return class ConfiguredArenaScene extends ArenaScene {
    constructor() {
      super(bridge);
    }

    create(): void {
      super.create();
      onReady?.(this);
    }
  };
}
