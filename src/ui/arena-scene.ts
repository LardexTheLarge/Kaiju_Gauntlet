import Phaser from 'phaser';
import { ARENA, getCard, type CardId, type Team } from '../game/data';
import type {
  BattleEvent,
  MatchEngine,
  PendingSpell,
  TowerEntity,
  UnitEntity,
} from '../game/engine';
import { canPlaceCardAt, snapToTile } from '../game/pathing';
import { createRng } from '../game/rng';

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
    primary: 0x38bdf8,
    light: 0xbae6fd,
    deep: 0x0c4a6e,
    base: 0x132b36,
    baseTop: 0x254656,
    line: 0x7dd3fc,
    primaryCss: '#38BDF8',
    lightCss: '#BAE6FD',
  },
  enemy: {
    primary: 0xf87171,
    light: 0xfecaca,
    deep: 0x7f1d1d,
    base: 0x3a2022,
    baseTop: 0x5c3136,
    line: 0xfca5a5,
    primaryCss: '#F87171',
    lightCss: '#FECACA',
  },
};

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
  label: Phaser.GameObjects.Text;
  status: Phaser.GameObjects.Text;
  hp: Phaser.GameObjects.Text;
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
  private wardG!: Phaser.GameObjects.Graphics;
  private fxG!: Phaser.GameObjects.Graphics;

  private towerTexts = new Map<string, TowerTextEntry>();
  private rings: RingFx[] = [];
  private particles: ParticleFx[] = [];
  private projectiles: ProjectileFx[] = [];
  private floaters: FloaterFx[] = [];

  private selectedCardId: CardId | null = null;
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

  create(): void {
    this.baseG = this.add.graphics().setDepth(0);
    this.waterG = this.add.graphics().setDepth(1);
    this.detailG = this.add.graphics().setDepth(2);
    this.fieldG = this.add.graphics().setDepth(3);
    this.towerG = this.add.graphics().setDepth(6);
    this.unitG = this.add.graphics().setDepth(8);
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

    g.fillStyle(0x040a0c, 1);
    g.fillRect(0, 0, W, H);

    // Rounded arena floor.
    g.fillStyle(0x0a171a, 1);
    g.fillRoundedRect(6, 6, W - 12, H - 12, 28);

    // Enemy half: warm ember-stained stone. Player half: cool ocean-stained stone.
    g.fillStyle(0x2a171a, 1);
    g.fillRoundedRect(9, 9, W - 18, ARENA.riverTop - 9, { tl: 23, tr: 23, bl: 0, br: 0 });
    g.fillStyle(0x0d222c, 1);
    g.fillRoundedRect(9, ARENA.riverBottom, W - 18, H - ARENA.riverBottom - 9, {
      tl: 0,
      tr: 0,
      bl: 23,
      br: 23,
    });

    // Soft territory glows under the towers.
    const tile = ARENA.tile;
    const tp = ARENA.towerPositions;
    for (const team of ['enemy', 'player'] as Team[]) {
      const mainPos = tp[team].main;
      g.fillStyle(team === 'enemy' ? 0x4c2427 : 0x12384a, team === 'enemy' ? 0.32 : 0.36);
      g.fillEllipse(mainPos.x, mainPos.y, W * 0.82, tile * 7.5);
      for (const slot of ['left', 'right'] as const) {
        const pos = tp[team][slot];
        g.fillStyle(team === 'enemy' ? 0x421f22 : 0x103447, team === 'enemy' ? 0.26 : 0.28);
        g.fillEllipse(pos.x, pos.y, tile * 8.5, tile * 5.2);
      }
    }

    // Faint ward rings around main towers.
    for (const team of ['enemy', 'player'] as Team[]) {
      const p = TEAM_PALETTES[team];
      const mainPos = tp[team].main;
      g.lineStyle(1.5, p.primary, team === 'enemy' ? 0.08 : 0.09);
      g.strokeCircle(mainPos.x, mainPos.y, tile * 4.2);
      g.lineStyle(1, p.primary, 0.05);
      g.strokeCircle(mainPos.x, mainPos.y, tile * 4.9);
    }

    // Placement grid: one line per tile, a little stronger every 4 tiles.
    for (let col = 0; col <= ARENA.cols; col += 1) {
      const x = col * tile;
      g.lineStyle(1, 0xbfe6ee, col % 4 === 0 ? 0.075 : 0.04);
      g.lineBetween(x, 10, x, H - 10);
    }
    for (let row = 0; row <= ARENA.rows; row += 1) {
      const y = row * tile;
      g.lineStyle(1, 0xbfe6ee, row % 4 === 0 ? 0.075 : 0.04);
      g.lineBetween(10, y, W - 10, y);
    }

    // Scattered stone etchings, kept away from tower bases and bridge mouths.
    const towerPoints: Array<{ x: number; y: number }> = [
      ...Object.values(ARENA.towerPositions.enemy),
      ...Object.values(ARENA.towerPositions.player),
    ];
    const rng = createRng(0x0c0ffee);
    for (let i = 0; i < 90; i += 1) {
      const x = 24 + rng() * (W - 48);
      const topHalf = i % 2 === 0;
      const y = topHalf
        ? 22 + rng() * (ARENA.riverTop - 44)
        : ARENA.riverBottom + 22 + rng() * (H - ARENA.riverBottom - 44);
      const nearTower = towerPoints.some((p) => Math.hypot(p.x - x, p.y - y) < 70);
      if (nearTower) continue;
      const length = 8 + rng() * 18;
      const angle = (rng() - 0.5) * 1.1;
      const x2 = x + Math.cos(angle) * length;
      const y2 = y + Math.sin(angle) * length;
      g.lineStyle(1.3, topHalf ? 0xffb39a : 0x8bd6ff, 0.045 + rng() * 0.035);
      g.lineBetween(x, y, x2, y2);
      if (rng() > 0.55) {
        g.lineBetween(x + 4, y + 4, x + length * 0.55, y + 7);
      }
    }

    // Lava cracks on the enemy half and tide cracks on the player half.
    const crackRng = createRng(0x5eedc0de);
    for (let i = 0; i < 10; i += 1) {
      const team: Team = i % 2 === 0 ? 'enemy' : 'player';
      const minY = team === 'enemy' ? 24 : ARENA.riverBottom + 24;
      const maxY = team === 'enemy' ? ARENA.riverTop - 24 : H - 24;
      let cx = 28 + crackRng() * (W - 56);
      let cy = minY + crackRng() * (maxY - minY);
      const nearTower = towerPoints.some((p) => Math.hypot(p.x - cx, p.y - cy) < 66);
      if (nearTower) continue;
      const points: Array<[number, number]> = [[cx, cy]];
      const segments = 3 + Math.floor(crackRng() * 3);
      for (let s = 0; s < segments; s += 1) {
        cx = clamp(cx + (crackRng() - 0.5) * 44, 16, W - 16);
        cy = clamp(cy + (crackRng() - 0.5) * 40, minY, maxY);
        points.push([cx, cy]);
      }
      const glowColor = team === 'enemy' ? 0xff7a45 : 0x38bdf8;
      strokePoly(g, points, 0x070d0f, 0.65, 4, false);
      strokePoly(g, points, glowColor, team === 'enemy' ? 0.34 : 0.22, 1.4, false);
    }
  }

  private drawStaticDetails(): void {
    const g = this.detailG;
    const W = ARENA.width;
    const H = ARENA.height;
    const riverTop = ARENA.riverTop;
    const riverBottom = ARENA.riverBottom;

    // Stone river banks.
    g.fillStyle(0x1d3034, 1);
    g.fillRect(8, riverTop - 6, W - 16, 6);
    g.fillRect(8, riverBottom, W - 16, 6);
    g.lineStyle(1.5, 0x8fb6b9, 0.28);
    g.lineBetween(10, riverTop, W - 10, riverTop);
    g.lineBetween(10, riverBottom, W - 10, riverBottom);
    g.lineStyle(1, 0x03090b, 0.55);
    g.lineBetween(10, riverTop + 3, W - 10, riverTop + 3);
    g.lineBetween(10, riverBottom - 3, W - 10, riverBottom - 3);

    this.drawRiverWardStones(g);

    // Bridges: the only safe crossings.
    for (const bridge of ARENA.bridges) {
      const x = bridge.x;
      const hw = ARENA.bridgeHalfWidth;
      const top = riverTop - 14;
      const bottom = riverBottom + 14;
      const height = bottom - top;

      g.fillStyle(0x030708, 0.5);
      g.fillRoundedRect(x - hw, top + 5, hw * 2, height, 12);

      // Stone landings at both banks.
      g.fillStyle(0x21363a, 1);
      g.fillRoundedRect(x - hw - 12, top - 10, hw * 2 + 24, 15, 6);
      g.fillRoundedRect(x - hw - 12, bottom - 5, hw * 2 + 24, 15, 6);
      g.lineStyle(1.2, 0x7fa3a7, 0.28);
      g.strokeRoundedRect(x - hw - 12, top - 10, hw * 2 + 24, 15, 6);
      g.strokeRoundedRect(x - hw - 12, bottom - 5, hw * 2 + 24, 15, 6);

      // Deck.
      g.fillStyle(0x2a1d17, 1);
      g.fillRoundedRect(x - hw + 3, top, hw * 2 - 6, height, 9);
      g.fillStyle(0x4a3427, 1);
      g.fillRoundedRect(x - hw + 8, top + 3, hw * 2 - 16, height - 6, 7);

      // Planks.
      for (let y = top + 13; y < bottom - 5; y += 9) {
        g.lineStyle(1.4, 0x1b120d, 0.55);
        g.lineBetween(x - hw + 10, y, x + hw - 10, y);
        g.lineStyle(1, 0xf0c896, 0.18);
        g.lineBetween(x - hw + 12, y + 2, x + hw - 12, y + 2);
      }

      // Rails and caps.
      g.fillStyle(0x1a120e, 1);
      g.fillRoundedRect(x - hw + 1, top + 3, 7, height - 6, 3);
      g.fillRoundedRect(x + hw - 8, top + 3, 7, height - 6, 3);
      g.lineStyle(1.4, 0xe8c08f, 0.55);
      g.lineBetween(x - hw + 4.5, top + 8, x - hw + 4.5, bottom - 8);
      g.lineBetween(x + hw - 4.5, top + 8, x + hw - 4.5, bottom - 8);

      // Corner posts.
      for (const py of [top + 4, bottom - 4]) {
        for (const px of [x - hw + 4.5, x + hw - 4.5]) {
          g.fillStyle(0x2d2118, 1);
          g.fillCircle(px, py, 5);
          g.lineStyle(1.3, 0xe8c08f, 0.45);
          g.strokeCircle(px, py, 5);
        }
      }

      // Small lane chevrons on the approaches, tinted for each side.
      for (let i = 0; i < 3; i += 1) {
        const bottomY = bottom + 10 + i * 8;
        g.lineStyle(2, TEAM_PALETTES.player.primary, 0.35 - i * 0.08);
        g.lineBetween(x - 9, bottomY + 4, x, bottomY);
        g.lineBetween(x + 9, bottomY + 4, x, bottomY);

        const topY = top - 16 - i * 8;
        g.lineStyle(2, TEAM_PALETTES.enemy.primary, 0.35 - i * 0.08);
        g.lineBetween(x - 9, topY - 4, x, topY);
        g.lineBetween(x + 9, topY - 4, x, topY);
      }
    }

    // Arena frame.
    g.lineStyle(3, 0x3d5a5f, 0.95);
    g.strokeRoundedRect(6, 6, W - 12, H - 12, 28);
    g.lineStyle(1, 0xa7d2d6, 0.14);
    g.strokeRoundedRect(11, 11, W - 22, H - 22, 23);
  }

  private drawRiverWardStones(g: Phaser.GameObjects.Graphics): void {
    const W = ARENA.width;
    const H = ARENA.height;
    const clusters: Array<{ x: number; y: number; team: Team; flip: number }> = [
      { x: 36, y: ARENA.riverTop - 44, team: 'enemy', flip: 1 },
      { x: W - 36, y: ARENA.riverTop - 44, team: 'enemy', flip: -1 },
      { x: 36, y: ARENA.riverBottom + 46, team: 'player', flip: 1 },
      { x: W - 36, y: ARENA.riverBottom + 46, team: 'player', flip: -1 },
      { x: 58, y: H - 40, team: 'player', flip: 1 },
      { x: W - 58, y: H - 40, team: 'player', flip: -1 },
    ];
    for (const c of clusters) {
      const p = TEAM_PALETTES[c.team];
      const f = c.flip;
      g.fillStyle(0x050b0d, 0.35);
      g.fillEllipse(c.x + 4, c.y + 14, 64, 22);
      fillPoly(
        g,
        [
          [c.x - 24, c.y + 12],
          [c.x - 16, c.y - 2],
          [c.x - 4, c.y - 10],
          [c.x + 8, c.y - 2],
          [c.x + 24, c.y + 12],
        ],
        0x1b2c30,
      );
      strokePoly(
        g,
        [
          [c.x - 24, c.y + 12],
          [c.x - 16, c.y - 2],
          [c.x - 4, c.y - 10],
          [c.x + 8, c.y - 2],
          [c.x + 24, c.y + 12],
        ],
        0x395459,
        0.8,
        1.4,
      );
      // Tiny crystal shard.
      g.fillStyle(p.primary, 0.14);
      g.fillCircle(c.x + 9 * f, c.y - 10, 20);
      fillPoly(
        g,
        [
          [c.x + 9 * f, c.y - 30],
          [c.x + 16 * f, c.y - 12],
          [c.x + 9 * f, c.y + 3],
          [c.x + 2 * f, c.y - 12],
        ],
        p.light,
        0.9,
      );
      fillPoly(
        g,
        [
          [c.x + 9 * f, c.y - 30],
          [c.x + 2 * f, c.y - 12],
          [c.x + 9 * f, c.y - 12],
        ],
        p.primary,
        0.8,
      );
      fillPoly(
        g,
        [
          [c.x - 12 * f, c.y - 16],
          [c.x - 6 * f, c.y - 4],
          [c.x - 12 * f, c.y + 8],
          [c.x - 18 * f, c.y - 4],
        ],
        p.primary,
        0.65,
      );
    }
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

    g.fillStyle(0x041c26, 1);
    g.fillRect(8, top, ARENA.width - 16, h);
    g.fillStyle(0x0c3b49, 0.72);
    g.fillRect(8, top + 2, ARENA.width - 16, 9);
    g.fillStyle(0x0a3442, 0.66);
    g.fillRect(8, top + 15, ARENA.width - 16, 15);
    g.fillStyle(0x03161e, 0.55);
    g.fillRect(8, top + 38, ARENA.width - 16, 12);

    // Drifting wave strokes.
    for (let i = 0; i < 18; i += 1) {
      const lane = i % 4;
      const baseY = top + 8 + lane * 11;
      const speed = 16 + lane * 7;
      const x = ((i * 127 + this.clock * speed) % (ARENA.width + 120)) - 70;
      const length = 22 + (i % 3) * 16;
      const y = baseY + Math.sin(this.clock * 1.7 + i * 1.9) * 2;
      g.lineStyle(1.4, 0x7dd3fc, 0.13 + (i % 3) * 0.035);
      g.lineBetween(x, y, x + length, y);
      g.fillStyle(0xa5f3fc, 0.16);
      g.fillCircle(x + length + 3, y, 1.3);
    }

    // Ripple arcs on the open water in the middle, between the two bridges.
    for (let i = 0; i < 4; i += 1) {
      const rx = ARENA.width / 2 - 60 + i * 40 + Math.sin(this.clock * 0.6 + i) * 6;
      const ry = top + 22 + (i % 2) * 18;
      const radius = 8 + ((this.clock * 8 + i * 14) % 17);
      g.lineStyle(1, 0x7dd3fc, 0.12 - ((this.clock + i) % 2) * 0.02);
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

    // Stronger tile grid while a card is selected, with the legal tiles lit.
    for (let row = 0; row < ARENA.rows; row += 1) {
      for (let col = 0; col < ARENA.cols; col += 1) {
        const cx = (col + 0.5) * tile;
        const cy = (row + 0.5) * tile;
        const inBounds = cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom;
        if (!inBounds || !canPlaceCardAt(card, 'player', cx, cy)) continue;
        g.fillStyle(TEAM_PALETTES.player.primary, 0.05 + pulse * 0.02);
        g.fillRect(col * tile, row * tile, tile, tile);
      }
    }
    for (let col = 0; col <= ARENA.cols; col += 1) {
      const x = col * tile;
      g.lineStyle(1, TEAM_PALETTES.player.line, 0.1 + pulse * 0.03);
      g.lineBetween(x, 10, x, H - 10);
    }
    for (let row = 0; row <= ARENA.rows; row += 1) {
      const y = row * tile;
      g.lineStyle(1, TEAM_PALETTES.player.line, 0.1 + pulse * 0.03);
      g.lineBetween(10, y, W - 10, y);
    }

    // Shade the river band so the placement limit is clear.
    g.fillStyle(0x030b0e, 0.3);
    g.fillRect(8, ARENA.riverTop, W - 16, ARENA.riverBottom - ARENA.riverTop);

    if (!this.hover.inside) return;

    // Snap the hover point to the center of the tile under the cursor.
    const snapped = snapToTile(this.hover.x, this.hover.y);
    const col = Math.floor(snapped.x / tile);
    const row = Math.floor(snapped.y / tile);
    const hx = snapped.x;
    const hy = snapped.y;
    const valid = canPlaceCardAt(card, 'player', hx, hy);
    const cardColor = colorNumber(card.color);

    // Highlight the target tile.
    g.fillStyle(valid ? cardColor : 0xf87171, 0.18);
    g.fillRect(col * tile, row * tile, tile, tile);
    g.lineStyle(2, valid ? cardColor : 0xf87171, 0.95);
    g.strokeRect(col * tile + 1, row * tile + 1, tile - 2, tile - 2);
    g.lineStyle(1.2, valid ? 0xffffff : 0xfecaca, 0.45);
    g.strokeRect(col * tile + 4, row * tile + 4, tile - 8, tile - 8);

    if (spell) {
      if (!valid) {
        g.lineStyle(2.5, 0xf87171, 0.9);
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
      g.lineStyle(1.4, 0xffffff, 0.32);
      g.strokeCircle(hx, hy, radius - 6);

      // Rotating dashed inner ring.
      for (let i = 0; i < 10; i += 1) {
        const start = time * 0.7 + (i / 10) * TAU;
        g.lineStyle(2, 0xffffff, 0.5);
        g.beginPath();
        g.arc(hx, hy, Math.min(radius * 0.45, 30), start, start + 0.35, false);
        g.strokePath();
      }
      g.lineStyle(2, 0xffffff, 0.8);
      g.lineBetween(hx - 10, hy, hx + 10, hy);
      g.lineBetween(hx, hy - 10, hx, hy + 10);
      g.fillStyle(0xffffff, 0.92);
      g.fillCircle(hx, hy, 2.5);
      return;
    }

    const radius = card.building?.radius ?? card.unit?.radius ?? tile * 0.75;
    if (!valid) {
      g.lineStyle(2.5, 0xf87171, 0.9);
      g.strokeCircle(hx, hy, radius + 6);
      return;
    }

    g.fillStyle(0x061013, 0.4);
    g.fillCircle(hx, hy, radius + 7);
    g.fillStyle(cardColor, 0.36);
    g.fillCircle(hx, hy, radius + 1);
    g.lineStyle(2.5, TEAM_PALETTES.player.primary, 0.95);
    g.strokeCircle(hx, hy, radius + 6);
    g.lineStyle(1.5, 0xffffff, 0.8);
    g.strokeCircle(hx, hy, radius + 11);
    g.fillStyle(0xffffff, 0.92);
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
    const r = tower.radius;
    const pulse = 0.5 + 0.5 * Math.sin(this.clock * 2.2 + x * 0.02 + y * 0.013);

    // Ground aura.
    g.fillStyle(p.primary, 0.055 + pulse * 0.022);
    g.fillCircle(x, y + 6, r + 34);
    g.lineStyle(1.5, p.primary, 0.16 + pulse * 0.06);
    g.strokeCircle(x, y + 6, r + 28);

    // Shadow.
    g.fillStyle(0x020607, 0.5);
    g.fillEllipse(x, y + r * 0.82, r * 2.8, r * 0.95);

    // Plinth.
    const ph = r * 1.14;
    const plinth: Array<[number, number]> = [
      [x - ph, y + r * 0.42],
      [x - r * 0.78, y + r * 0.82],
      [x + r * 0.78, y + r * 0.82],
      [x + ph, y + r * 0.42],
      [x + r * 0.78, y + r * 0.12],
      [x - r * 0.78, y + r * 0.12],
    ];
    fillPoly(g, plinth, p.base);
    strokePoly(g, plinth, p.deep, 1, 2);
    g.lineStyle(1.4, p.line, 0.22);
    g.lineBetween(x - ph + 6, y + r * 0.42, x - r * 0.78 + 4, y + r * 0.73);
    g.lineBetween(x + ph - 6, y + r * 0.42, x + r * 0.78 - 4, y + r * 0.73);

    // Side spires on the main tower.
    if (isMain) {
      for (const side of [-1, 1]) {
        const tx = x + side * r * 0.86;
        const ty = y - r * 0.02;
        g.fillStyle(p.base, 1);
        g.fillRoundedRect(tx - r * 0.2, ty - r * 0.25, r * 0.4, r * 0.64, 4);
        g.lineStyle(1.5, p.deep, 1);
        g.strokeRoundedRect(tx - r * 0.2, ty - r * 0.25, r * 0.4, r * 0.64, 4);
        fillPoly(
          g,
          [
            [tx - r * 0.25, ty - r * 0.25],
            [tx + r * 0.25, ty - r * 0.25],
            [tx, ty - r * 0.64],
          ],
          p.baseTop,
        );
        strokePoly(
          g,
          [
            [tx - r * 0.25, ty - r * 0.25],
            [tx + r * 0.25, ty - r * 0.25],
            [tx, ty - r * 0.64],
          ],
          p.deep,
          1,
          1.4,
        );
        g.fillStyle(p.light, 0.82 + pulse * 0.18);
        g.fillCircle(tx, ty - r * 0.39, r * 0.085);
      }
    }

    // Body.
    const bodyTopW = isMain ? r * 0.52 : r * 0.5;
    const bodyBottomW = isMain ? r * 0.68 : r * 0.64;
    const bodyTop = isMain ? y - r * 0.86 : y - r * 0.74;
    const bodyBottom = y + r * 0.28;

    fillPoly(
      g,
      [
        [x - bodyBottomW, bodyBottom],
        [x - bodyTopW, bodyTop],
        [x + bodyTopW, bodyTop],
        [x + bodyBottomW, bodyBottom],
      ],
      p.base,
    );
    fillPoly(
      g,
      [
        [x - bodyBottomW + 4, bodyBottom],
        [x - bodyTopW + 4, bodyTop],
        [x - bodyTopW + 10, bodyTop],
        [x - bodyBottomW + 10, bodyBottom],
      ],
      p.baseTop,
      0.7,
    );

    // Brick seams.
    for (let k = 1; k <= 2; k += 1) {
      const t = k / 3;
      const halfW = bodyTopW + (bodyBottomW - bodyTopW) * t + 2;
      const yy = bodyTop + (bodyBottom - bodyTop) * t;
      g.lineStyle(1.2, p.deep, 0.75);
      g.lineBetween(x - halfW, yy, x + halfW, yy);
    }

    // Glowing rune slit.
    g.lineStyle(2.4, p.primary, 0.45 + pulse * 0.35);
    g.lineBetween(x, bodyTop + r * 0.24, x, bodyBottom - r * 0.16);
    g.fillStyle(p.light, 0.82);
    g.fillCircle(x, bodyTop + (bodyBottom - bodyTop) * 0.48, r * 0.085);

    // Battlements.
    const count = isMain ? 4 : 3;
    const crenW = r * 0.26;
    const crenH = r * 0.28;
    const crenGap = r * 0.14;
    const totalW = count * crenW + (count - 1) * crenGap;
    const crenY = bodyTop - r * 0.25;
    for (let i = 0; i < count; i += 1) {
      const cx = x - totalW / 2 + i * (crenW + crenGap);
      g.fillStyle(p.base, 1);
      g.fillRoundedRect(cx, crenY, crenW, crenH, 3);
      g.lineStyle(1.4, p.deep, 0.95);
      g.strokeRoundedRect(cx, crenY, crenW, crenH, 3);
      g.fillStyle(p.baseTop, 0.85);
      g.fillRect(cx + 2, crenY + 2, crenW - 4, 3);
    }

    // Crystal.
    const cy = isMain ? y - r * 1.08 : y - r * 1.1;
    const ch = isMain ? r * 0.46 : r * 0.42;
    const cw = isMain ? r * 0.3 : r * 0.25;
    const glowBoost = tower.attackFlash > 0 ? 0.25 + (tower.attackFlash / 0.2) * 0.75 : 0;

    g.fillStyle(p.primary, 0.085 + pulse * 0.045 + glowBoost * 0.2);
    g.fillCircle(x, cy, cw * 3.4 + glowBoost * 8);
    g.fillStyle(p.primary, 0.15 + pulse * 0.06 + glowBoost * 0.28);
    g.fillCircle(x, cy, cw * 2.1 + glowBoost * 4);

    const crystal: Array<[number, number]> = [
      [x, cy - ch],
      [x + cw, cy],
      [x, cy + ch],
      [x - cw, cy],
    ];
    fillPoly(g, crystal, p.light);
    fillPoly(
      g,
      [
        [x, cy - ch],
        [x - cw, cy],
        [x, cy],
        [x + cw * 0.2, cy - ch * 0.4],
      ],
      0xffffff,
      0.34,
    );
    fillPoly(
      g,
      [
        [x - cw, cy],
        [x, cy + ch],
        [x, cy],
        [x + cw * 0.1, cy + ch * 0.35],
      ],
      p.primary,
      0.68,
    );
    strokePoly(g, crystal, 0xffffff, 0.72, 1.4);

    if (tower.attackFlash > 0) {
      g.fillStyle(0xffffff, clamp(tower.attackFlash / 0.2, 0, 1) * 0.78);
      g.fillCircle(x, cy, cw * 0.9);
    }
    if (tower.hitFlash > 0) {
      g.fillStyle(0xffffff, clamp(tower.hitFlash / 0.16, 0, 1) * 0.24);
      g.fillCircle(x, y - 4, r * 1.08);
    }
  }

  private drawRubble(g: Phaser.GameObjects.Graphics, tower: TowerEntity): void {
    const x = tower.x;
    const y = tower.y;
    const r = tower.radius;
    const p = TEAM_PALETTES[tower.team];
    const isMain = tower.slot === 'main';

    g.fillStyle(0x020607, 0.48);
    g.fillEllipse(x, y + r * 0.62, r * 2.4, r * 0.86);
    g.fillStyle(0x172124, 1);
    g.fillEllipse(x, y + r * 0.45, r * 1.6, r * 0.62);
    g.lineStyle(1.5, 0x2e3e42, 0.9);
    g.strokeEllipse(x, y + r * 0.45, r * 1.6, r * 0.62);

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
      const p = TEAM_PALETTES[tower.team];
      const isMain = tower.slot === 'main';
      const barW = tower.radius * (isMain ? 2.9 : 2.7);
      const barY = tower.y - (isMain ? tower.radius * 1.95 : tower.radius * 2.05);
      const labelY = Math.max(8, barY - 14);

      const label = this.add
        .text(tower.x - barW / 2, labelY, isMain ? 'MAIN' : 'SIDE TOWER', {
          fontFamily: 'Manrope Variable, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: p.lightCss,
        })
        .setOrigin(0, 0.5)
        .setDepth(16)
        .setLetterSpacing(0.4);
      label.setShadow(0, 1, '#020607', 2, false, true);

      const status = this.add
        .text(tower.x + barW / 2, labelY, '', {
          fontFamily: 'Manrope Variable, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#FDE68A',
        })
        .setOrigin(1, 0.5)
        .setDepth(16)
        .setLetterSpacing(0.4);
      status.setShadow(0, 1, '#020607', 2, false, true);

      const hp = this.add
        .text(tower.x, barY + 7, String(tower.maxHealth), {
          fontFamily: 'Manrope Variable, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#F8FAFC',
          stroke: '#061013',
          strokeThickness: 2.5,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(17);

      this.towerTexts.set(tower.id, { label, status, hp });
    }
  }

  private updateTowerTexts(): void {
    for (const tower of this.engine.towers) {
      const ui = this.towerTexts.get(tower.id);
      if (!ui) continue;
      const alive = tower.health > 0;
      ui.label.setVisible(alive);
      ui.hp.setVisible(alive);
      if (!alive) {
        ui.status.setVisible(false);
        continue;
      }
      const hpText = String(Math.max(0, Math.ceil(tower.health)));
      if (ui.hp.text !== hpText) ui.hp.setText(hpText);

      if (tower.slot === 'main') {
        const exposed = this.engine.isMainExposed(tower.team);
        const statusText = exposed ? 'EXPOSED' : 'SHIELDED';
        if (ui.status.text !== statusText) ui.status.setText(statusText);
        ui.status.setColor(exposed ? '#FCA5A5' : '#FDE68A');
        ui.status.setVisible(true);
      } else {
        ui.status.setVisible(false);
      }
    }
  }

  private drawWards(): void {
    const g = this.wardG;
    g.clear();
    const time = this.clock;

    for (const tower of this.engine.towers) {
      if (tower.health <= 0) continue;
      const p = TEAM_PALETTES[tower.team];
      const isMain = tower.slot === 'main';
      const barW = tower.radius * (isMain ? 2.9 : 2.7);
      const barY = tower.y - (isMain ? tower.radius * 1.95 : tower.radius * 2.05);
      const barX = tower.x - barW / 2;
      const barH = 13;
      const ratio = clamp(tower.health / tower.maxHealth, 0, 1);

      // Main tower shield dome while both side towers stand.
      if (isMain && !this.engine.isMainExposed(tower.team)) {
        const sx = tower.x;
        const sy = tower.y - 4;
        const sr = tower.radius + 24;
        const pulse = 0.5 + 0.5 * Math.sin(time * 2.6);
        const flash = tower.hitFlash > 0 ? clamp(tower.hitFlash / 0.16, 0, 1) : 0;
        g.fillStyle(GOLD, 0.035 + flash * 0.08);
        g.fillCircle(sx, sy, sr);
        g.lineStyle(1.4, GOLD, 0.2 + pulse * 0.08);
        g.strokeCircle(sx, sy, sr);
        for (let i = 0; i < 14; i += 1) {
          const start = time * 0.32 + (i / 14) * TAU;
          g.lineStyle(2.2, GOLD, 0.5 + pulse * 0.12 + flash * 0.3);
          g.beginPath();
          g.arc(sx, sy, sr, start, start + (TAU / 14) * 0.62, false);
          g.strokePath();
        }
        // Tiny lock glyph at the top of the dome.
        g.lineStyle(2, GOLD, 0.8);
        g.beginPath();
        g.arc(tower.x, sy - sr + 12, 5, Math.PI, TAU, false);
        g.strokePath();
        g.fillStyle(GOLD, 0.85);
        g.fillRoundedRect(tower.x - 7, sy - sr + 12, 14, 11, 3);
      }

      // Health bar track.
      g.fillStyle(0x050c0e, 0.82);
      g.fillRoundedRect(barX - 2, barY - 2, barW + 4, barH + 4, 6);
      g.fillStyle(0x0b181b, 0.95);
      g.fillRoundedRect(barX, barY, barW, barH, 4);

      // Health fill.
      const fillWidth = Math.max(ratio > 0 ? 5 : 0, barW * ratio);
      if (fillWidth > 0) {
        g.fillStyle(p.primary, 1);
        g.fillRoundedRect(barX, barY, fillWidth, barH, 4);
        g.fillStyle(p.light, 0.3);
        g.fillRoundedRect(barX + 2, barY + 2, Math.max(0, fillWidth - 4), 3, 2);
      }

      // Bar border.
      g.lineStyle(1.2, p.primary, 0.55);
      g.strokeRoundedRect(barX - 0.5, barY - 0.5, barW + 1, barH + 1, 4.5);

      if (tower.hitFlash > 0) {
        g.fillStyle(0xffffff, clamp(tower.hitFlash / 0.16, 0, 1) * 0.28);
        g.fillRoundedRect(barX, barY, barW, barH, 4);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Units
  // ---------------------------------------------------------------------------

  private drawUnits(): void {
    const g = this.unitG;
    g.clear();
    for (const unit of this.engine.units) {
      if (unit.health > 0) this.drawUnit(g, unit);
    }
  }

  private drawUnit(g: Phaser.GameObjects.Graphics, unit: UnitEntity): void {
    const card = getCard(unit.cardId);
    const p = TEAM_PALETTES[unit.team];
    const bodyColor = colorNumber(card.color);
    const x = unit.x;
    const y = unit.y;
    const r = unit.radius;
    const fx = unit.facingX || 0;
    const fy = unit.facingY || (unit.team === 'player' ? -1 : 1);

    // Shadow.
    g.fillStyle(0x020506, 0.42);
    g.fillEllipse(x, y + r * 0.84, r * 2.15, r * 0.78);

    // Soft pulsing taunt aura for Decoy Totem.
    if (unit.kind === 'totem') {
      const pulse = (this.clock * 0.75 + unit.id * 0.31) % 1;
      g.lineStyle(2, bodyColor, (1 - pulse) * 0.34);
      g.strokeCircle(x, y, r + 10 + pulse * 20);
      g.lineStyle(1.2, bodyColor, (1 - pulse) * 0.16);
      g.strokeCircle(x, y, r + 22 + pulse * 20);
    }

    // Team-colored silhouette behind the card-colored body.
    this.drawUnitSilhouette(g, unit, x, y, r + 3.2, p.primary);
    this.drawUnitSilhouette(g, unit, x, y, r, bodyColor);

    if (unit.kind !== 'totem') {
      // Body shading.
      g.fillStyle(0xffffff, 0.16);
      g.fillCircle(x - r * 0.3, y - r * 0.34, r * 0.26);
      g.fillStyle(0x000000, 0.1);
      g.fillEllipse(x, y + r * 0.42, r * 1.25, r * 0.55);
    }

    this.drawUnitFace(g, unit, x, y, r, fx, fy);

    // Attack flash and hit flash.
    if (unit.attackFlash > 0 && !unit.isBuilding) {
      const alpha = clamp(unit.attackFlash / 0.18, 0, 1);
      if (unit.range >= ARENA.rangedAttackMin) {
        g.fillStyle(0xffffff, alpha * 0.65);
        g.fillCircle(x + fx * r * 0.9, y + fy * r * 0.9, 3.4);
      } else {
        const angle = Math.atan2(fy, fx);
        g.lineStyle(3.4, CREAM, alpha * 0.9);
        g.beginPath();
        g.arc(x, y, r + 9, angle - 0.62, angle + 0.62, false);
        g.strokePath();
        g.lineStyle(2, p.light, alpha * 0.75);
        g.beginPath();
        g.arc(x, y, r + 14, angle - 0.42, angle + 0.42, false);
        g.strokePath();
      }
    }
    if (unit.hitFlash > 0) {
      g.fillStyle(0xffffff, clamp(unit.hitFlash / 0.14, 0, 1) * 0.42);
      g.fillCircle(x, y, r * 0.92);
    }

    // Health bar.
    const barW = unit.kind === 'totem' ? 42 : Math.max(32, r * 2.2);
    const barH = 5;
    const barX = x - barW / 2;
    const barY = y - (unit.kind === 'totem' ? r * 1.55 : r * 1.28) - 9;
    const ratio = clamp(unit.health / unit.maxHealth, 0, 1);
    g.fillStyle(0x040c0e, 0.88);
    g.fillRoundedRect(barX - 1.5, barY - 1.5, barW + 3, barH + 3, 3);
    g.fillStyle(p.primary, 1);
    if (ratio > 0) {
      g.fillRoundedRect(barX, barY, Math.max(3, barW * ratio), barH, 2);
    }

    // Small green plus when a unit is being healed.
    if (this.isUnitBeingHealed(unit)) {
      const px = x + barW / 2 + 7;
      const py = barY + 2;
      g.lineStyle(2, 0x86efac, 0.95);
      g.lineBetween(px - 3.5, py, px + 3.5, py);
      g.lineBetween(px, py - 3.5, px, py + 3.5);
    }
  }

  private drawUnitSilhouette(
    g: Phaser.GameObjects.Graphics,
    unit: UnitEntity,
    x: number,
    y: number,
    r: number,
    color: number,
  ): void {
    g.fillStyle(color, 1);
    switch (unit.kind) {
      case 'hatchling': {
        g.fillCircle(x, y, r);
        g.fillTriangle(
          x - r * 0.84,
          y - r * 0.5,
          x - r * 0.36,
          y - r * 0.9,
          x - r * 0.25,
          y - r * 0.3,
        );
        g.fillTriangle(
          x + r * 0.84,
          y - r * 0.5,
          x + r * 0.36,
          y - r * 0.9,
          x + r * 0.25,
          y - r * 0.3,
        );
        break;
      }
      case 'calf': {
        g.fillRoundedRect(x - r * 0.82, y - r * 0.74, r * 1.64, r * 1.52, r * 0.5);
        g.fillTriangle(
          x - r * 0.72,
          y - r * 0.64,
          x - r * 0.96,
          y - r * 1.0,
          x - r * 0.3,
          y - r * 0.72,
        );
        g.fillTriangle(
          x + r * 0.72,
          y - r * 0.64,
          x + r * 0.96,
          y - r * 1.0,
          x + r * 0.3,
          y - r * 0.72,
        );
        break;
      }
      case 'sniper': {
        fillPoly(
          g,
          [
            [x, y - r * 1.07],
            [x + r * 0.92, y],
            [x, y + r * 0.95],
            [x - r * 0.92, y],
          ],
          color,
        );
        g.fillTriangle(x - r * 0.22, y - r * 0.86, x + r * 0.22, y - r * 0.86, x, y - r * 1.32);
        break;
      }
      case 'brute': {
        fillPoly(
          g,
          [
            [x - r, y],
            [x - r * 0.54, y - r * 0.84],
            [x + r * 0.54, y - r * 0.84],
            [x + r, y],
            [x + r * 0.54, y + r * 0.84],
            [x - r * 0.54, y + r * 0.84],
          ],
          color,
        );
        break;
      }
      case 'totem': {
        g.fillRoundedRect(x - r * 0.9, y + r * 0.34, r * 1.8, r * 0.58, r * 0.2);
        fillPoly(
          g,
          [
            [x - r * 0.56, y + r * 0.4],
            [x - r * 0.34, y - r * 0.78],
            [x + r * 0.34, y - r * 0.78],
            [x + r * 0.56, y + r * 0.4],
          ],
          color,
        );
        fillPoly(
          g,
          [
            [x, y - r * 1.24],
            [x + r * 0.43, y - r * 0.72],
            [x, y - r * 0.2],
            [x - r * 0.43, y - r * 0.72],
          ],
          color,
        );
        break;
      }
    }
  }

  private drawUnitFace(
    g: Phaser.GameObjects.Graphics,
    unit: UnitEntity,
    x: number,
    y: number,
    r: number,
    fx: number,
    fy: number,
  ): void {
    // Perpendicular vector for placing two eyes side by side.
    const sx = -fy;
    const sy = fx;
    const forward = r * 0.25;
    const spread = r * 0.27;

    if (unit.kind === 'sniper') {
      const ex = x + fx * r * 0.24;
      const ey = y + fy * r * 0.24;
      g.fillStyle(0x160b28, 0.95);
      g.fillCircle(ex, ey, r * 0.36);
      g.fillStyle(0xf5f3ff, 0.94);
      g.fillCircle(ex + fx * r * 0.1, ey + fy * r * 0.1, r * 0.14);
      // Shoulder plate marks.
      g.lineStyle(2, 0x3b2468, 0.5);
      g.lineBetween(x - r * 0.42, y + r * 0.34, x + r * 0.42, y + r * 0.34);
      return;
    }

    if (unit.kind === 'brute') {
      g.lineStyle(2.2, 0x6b5205, 0.5);
      g.lineBetween(x - r * 0.46, y + r * 0.48, x + r * 0.46, y + r * 0.48);
      g.lineBetween(x - r * 0.34, y + r * 0.3, x + r * 0.34, y + r * 0.3);
      g.lineStyle(2, 0x6b5205, 0.4);
      g.lineBetween(x - r * 0.5, y + r * 0.06, x - r * 0.2, y + r * 0.2);
      g.lineBetween(x + r * 0.5, y + r * 0.06, x + r * 0.2, y + r * 0.2);
    }

    if (unit.kind === 'totem') {
      const cy = y - r * 0.5;
      g.fillStyle(0x26340a, 0.92);
      g.fillCircle(x, cy, r * 0.28);
      g.fillStyle(0xf7ffe2, 0.92);
      g.fillCircle(x, cy, r * 0.11);
      g.lineStyle(2.2, 0x34470d, 0.55);
      g.lineBetween(x - r * 0.3, y + r * 0.65, x + r * 0.3, y + r * 0.65);
      return;
    }

    if (unit.kind === 'calf') {
      g.lineStyle(2, 0x0b4f68, 0.42);
      g.lineBetween(x - r * 0.42, y - r * 0.12, x + r * 0.42, y - r * 0.12);
    }

    const eye1x = x + fx * forward + sx * spread;
    const eye1y = y + fy * forward + sy * spread;
    const eye2x = x + fx * forward - sx * spread;
    const eye2y = y + fy * forward - sy * spread;
    g.fillStyle(0x150d0a, 0.9);
    g.fillCircle(eye1x, eye1y, r * 0.11);
    g.fillCircle(eye2x, eye2y, r * 0.11);
    g.fillStyle(0xffffff, 0.55);
    g.fillCircle(eye1x + r * 0.03, eye1y - r * 0.03, r * 0.035);
    g.fillCircle(eye2x + r * 0.03, eye2y - r * 0.03, r * 0.035);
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
        if (event.ranged) {
          const color = colorNumber(getCard(event.cardId).color);
          this.addProjectile(event.fromX, event.fromY, event.toX, event.toY, color, 0.16, 4);
          this.addRing(event.fromX, event.fromY, 8, 18, 0.18, color, 2, 0.1);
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
        this.addProjectile(event.fromX, event.fromY - 32, event.toX, event.toY, p.primary, 0.14, 4.5);
        this.addRing(event.fromX, event.fromY - 32, 10, 28, 0.2, p.light, 2, 0.1);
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
      case 'shield-blocked': {
        this.addRing(event.x, event.y, 52, 86, 0.4, GOLD, 3, 0.12);
        this.addFloater(event.x, event.y - 58, 'SHIELDED', '#FDE68A', 15, 0.85);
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
      if (this.projectiles[i].age >= this.projectiles[i].life) this.projectiles.splice(i, 1);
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

      g.lineStyle(proj.width + 4, proj.color, 0.22 * alpha);
      g.lineBetween(tailX, tailY, headX, headY);
      g.lineStyle(proj.width, proj.color, 0.95 * alpha);
      g.lineBetween(tailX, tailY, headX, headY);
      g.fillStyle(0xffffff, 0.8 * alpha);
      g.fillCircle(headX, headY, proj.width * 0.55);
      g.fillStyle(proj.color, 0.28 * alpha);
      g.fillCircle(headX, headY, proj.width * 1.6);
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
