import Phaser from 'phaser';
import {
  ARENA,
  ENERGY,
  MATCH,
  OPPONENT,
  getCard,
  type CardDefinition,
  type CardId,
  type Team,
} from '../game/data';
import { MatchEngine, type BattleEvent, type EndReason } from '../game/engine';
import { snapToTile } from '../game/pathing';
import { createRng, randomSeed } from '../game/rng';
import { createArenaSceneClass, type ArenaBridge, type ArenaScene } from './arena-scene';
import { cardArt } from './card-art';
import { icon } from './icons';

export interface BattleCallbacks {
  onExit: () => void;
  onRematch: () => void;
}

type BannerTone = 'neutral' | 'energy' | 'overtime' | 'player' | 'enemy';

interface HandDrag {
  index: number;
  pointerId: number;
  startX: number;
  startY: number;
  dragging: boolean;
  wasSelected: boolean;
  button: HTMLElement;
  ghost: HTMLElement | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}


function energySegmentsMarkup(): string {
  return Array.from({ length: ENERGY.max }, () => {
    return '<span class="energy-segment"><span class="energy-segment__fill"></span></span>';
  }).join('');
}

/** Scattered visual-only rocks for the ground around the arena (seeded, so they never move). */
function groundRocksMarkup(): string {
  const rng = createRng(0x51a7c0de);
  const rocks: string[] = [];
  for (let i = 0; i < 26; i += 1) {
    const x = (3 + rng() * 94).toFixed(2);
    const y = (2 + rng() * 96).toFixed(2);
    const size = (17 + rng() * 25).toFixed(1);
    const rotate = (-30 + rng() * 60).toFixed(1);
    const tone = i % 3;
    const main = tone === 0 ? '#76878f' : tone === 1 ? '#6b7c85' : '#5f7079';
    const light = tone === 2 ? '#94a6ae' : '#9fb0b8';
    const dark = tone === 1 ? '#44535c' : '#4b5a63';
    rocks.push(
      `<svg class="ground-rock" viewBox="0 0 48 42" aria-hidden="true" style="left:${x}%;top:${y}%;width:${size}px;transform:translate(-50%,-50%) rotate(${rotate}deg)">` +
        `<ellipse cx="26" cy="36" rx="19" ry="6" fill="#0b2a45" opacity=".28"/>` +
        `<path d="M5 28 8 14 16 5 31 3 42 12 46 27 37 37 13 38Z" fill="${main}" stroke="#2c3a42" stroke-width="2" stroke-linejoin="round"/>` +
        `<path d="M8 14 16 5 31 3 42 12 26 17 14 18Z" fill="${light}" opacity=".85"/>` +
        `<path d="M26 17 42 12 46 27 37 37 25 31Z" fill="${dark}" opacity=".9"/>` +
        `</svg>`,
    );
  }
  return rocks.join('');
}

interface KaijuDevWindow {
  __kaijuBattle?: { engine: MatchEngine; session: BattleSession };
}

export class BattleSession {
  private readonly root: HTMLElement;
  private readonly callbacks: BattleCallbacks;
  private readonly engine: MatchEngine;

  private view!: HTMLElement;
  private stage!: HTMLElement;
  private arenaFrame!: HTMLElement;
  private arenaShell!: HTMLElement;
  private arenaHost!: HTMLElement;
  private handRow!: HTMLElement;
  private energyRow!: HTMLElement;
  private energyValue!: HTMLElement;
  private energyMeter!: HTMLElement;
  private segmentFills: HTMLElement[] = [];
  private timerChip!: HTMLElement;
  private timerPhase!: HTMLElement;
  private timerValue!: HTMLElement;
  private banner!: HTMLElement;
  private bannerTitle!: HTMLElement;
  private toast!: HTMLElement;
  private resultLayer!: HTMLElement;

  private game: Phaser.Game | null = null;
  private arenaScene: ArenaScene | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private selectedIndex: number | null = null;
  private drag: HandDrag | null = null;
  private lastHandSignature = '';
  private lastEnergyText = '';
  private lastTimeText = '';
  private lastPhaseKey = '';
  private endShown = false;
  private resultScheduled = false;
  private destroyed = false;

  private bannerTimer: number | null = null;
  private toastTimer: number | null = null;
  private energyPulseTimer: number | null = null;
  private resultTimer: number | null = null;

  private readonly onResize = (): void => {
    this.fitArena();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.handleKeyDown(event);
  };

  private readonly onHandPointerDown = (event: PointerEvent): void => {
    this.handleHandPointerDown(event);
  };

  private readonly onHandPointerMove = (event: PointerEvent): void => {
    this.handleHandPointerMove(event);
  };

  private readonly onHandPointerUp = (event: PointerEvent): void => {
    this.handleHandPointerUp(event);
  };

  private readonly onHandPointerCancel = (): void => {
    this.endDrag();
  };

  private readonly onWindowBlur = (): void => {
    this.endDrag();
  };

  /** Keyboard activation (Enter / Space) on a focused hand card. Pointer clicks are handled above. */
  private readonly onHandClick = (event: MouseEvent): void => {
    if (event.detail !== 0) return;
    const button = (event.target as HTMLElement).closest<HTMLElement>('.hand-card');
    if (!button) return;
    const index = Number(button.dataset.handIndex);
    if (Number.isInteger(index)) this.toggleSelection(index);
  };

  constructor(root: HTMLElement, deck: CardId[], callbacks: BattleCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.engine = new MatchEngine({ playerDeck: deck, seed: randomSeed() });

    this.root.innerHTML = this.template();
    this.collectRefs();
    this.attachEvents();
    this.fitArena();
    this.setupGame();
    this.syncFromEngine(true);
    if (import.meta.env.DEV) {
      (window as unknown as KaijuDevWindow).__kaijuBattle = { engine: this.engine, session: this };
    }
    this.showBanner('BATTLE START', 'neutral', 1600);
  }

  // ---------------------------------------------------------------------------
  // Markup and refs
  // ---------------------------------------------------------------------------

  private template(): string {
    return `
      <div class="battle-view" id="battle-view">
        <div class="battle-ground" aria-hidden="true">${groundRocksMarkup()}</div>
        <div class="battle-stage" id="battle-stage">
          <div class="arena-frame" id="arena-frame">
            <div class="arena-shell" id="arena-shell">
              <div class="arena-host" id="arena-host"></div>
              <div class="arena-hud">
                <div class="opponent-chip">
                  <span class="opponent-sigil" aria-hidden="true">${icon('claw')}</span>
                  <strong><span class="opp-name-full">${OPPONENT.name}</span><span class="opp-name-short">${OPPONENT.shortName}</span></strong>
                </div>
                <div class="timer-chip" id="timer-chip" aria-live="off">
                  <span class="timer-phase" id="timer-phase"></span>
                  <span class="timer-value" id="timer-value">3:00</span>
                </div>
                <div class="arena-banner" id="arena-banner" aria-live="polite">
                  <span class="arena-banner__title" id="arena-banner-title"></span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="battle-dock">
          <div class="battle-toast" id="battle-toast" role="status" aria-live="polite"></div>
          <div class="hand-row" id="hand-row" role="group" aria-label="Your hand"></div>
          <div class="energy-row" id="energy-row">
            <span class="energy-value" id="energy-value">5.0</span>
            <div class="energy-segments" id="energy-segments" role="meter" aria-label="Energy" aria-valuemin="0" aria-valuemax="${ENERGY.max}" aria-valuenow="${ENERGY.start}">
              ${energySegmentsMarkup()}
            </div>
          </div>
        </div>

        <div class="result-layer" id="result-layer" hidden></div>
      </div>
    `;
  }

  private collectRefs(): void {
    const q = <T extends HTMLElement>(id: string): T => {
      const element = this.root.querySelector<T>(`#${id}`);
      if (!element) throw new Error(`Battle markup is missing #${id}.`);
      return element;
    };

    this.view = q('battle-view');
    this.stage = q('battle-stage');
    this.arenaFrame = q('arena-frame');
    this.arenaShell = q('arena-shell');
    this.arenaHost = q('arena-host');
    this.handRow = q('hand-row');
    this.energyRow = q('energy-row');
    this.energyValue = q('energy-value');
    this.energyMeter = q('energy-segments');
    this.timerChip = q('timer-chip');
    this.timerPhase = q('timer-phase');
    this.timerValue = q('timer-value');
    this.banner = q('arena-banner');
    this.bannerTitle = q('arena-banner-title');
    this.toast = q('battle-toast');
    this.resultLayer = q('result-layer');
    this.segmentFills = Array.from(
      this.energyMeter.querySelectorAll<HTMLElement>('.energy-segment__fill'),
    );
  }

  private attachEvents(): void {
    // One pointer flow for both control styles:
    // - press and release on a card: select it (or deselect it);
    // - press, drag and release over the arena: play the card at the drop spot.
    this.handRow.addEventListener('pointerdown', this.onHandPointerDown);
    this.handRow.addEventListener('click', this.onHandClick);

    this.resultLayer.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-result-action]');
      if (!button) return;
      const action = button.dataset.resultAction;
      if (action === 'rematch') this.callbacks.onRematch();
      else if (action === 'menu') this.callbacks.onExit();
    });

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onWindowBlur);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.fitArena());
      this.resizeObserver.observe(this.stage);
    }
  }

  // ---------------------------------------------------------------------------
  // Arena sizing and Phaser setup
  // ---------------------------------------------------------------------------

  private fitArena(): void {
    if (this.destroyed || !this.stage || !this.arenaFrame || !this.arenaShell) return;
    // clientWidth/clientHeight include the stage padding, so subtract it to fit the content box.
    const stageStyle = window.getComputedStyle(this.stage);
    const stageWidth =
      this.stage.clientWidth -
      parseFloat(stageStyle.paddingLeft || '0') -
      parseFloat(stageStyle.paddingRight || '0');
    // Keep the canvas no wider than the hand row inside the dock padding.
    const dock = this.handRow.parentElement;
    const dockStyle = dock ? window.getComputedStyle(dock) : null;
    const dockPad = dockStyle
      ? parseFloat(dockStyle.paddingLeft || '0') + parseFloat(dockStyle.paddingRight || '0')
      : 0;
    const frameStyle = window.getComputedStyle(this.arenaFrame);
    const wallWidth =
      parseFloat(frameStyle.paddingLeft || '0') + parseFloat(frameStyle.paddingRight || '0');
    const wallHeight =
      parseFloat(frameStyle.paddingTop || '0') + parseFloat(frameStyle.paddingBottom || '0');
    const availableWidth =
      Math.min(stageWidth, Math.max(1, this.view.clientWidth - dockPad)) - wallWidth;
    const availableHeight =
      this.stage.clientHeight -
      parseFloat(stageStyle.paddingTop || '0') -
      parseFloat(stageStyle.paddingBottom || '0') -
      wallHeight;
    if (availableWidth < 10 || availableHeight < 10) return;

    const scale = Math.min(availableWidth / ARENA.width, availableHeight / ARENA.height);
    const width = Math.max(1, Math.floor(ARENA.width * scale));
    const height = Math.max(1, Math.floor(ARENA.height * scale));
    this.arenaShell.style.width = `${width}px`;
    this.arenaShell.style.height = `${height}px`;
    // The hand and Energy bar share the canvas width on every screen size.
    this.view.style.setProperty('--battle-w', `${width}px`);
    // The outer ground tiles match the scaled arena tiles.
    this.view.style.setProperty('--battle-tile', `${width / ARENA.cols}px`);
    this.game?.scale.refresh();
  }

  private setupGame(): void {
    const bridge: ArenaBridge = {
      engine: this.engine,
      onArenaClick: (x, y, button) => this.handleArenaClick(x, y, button),
      onFrame: () => this.syncFromEngine(false),
      onEvent: (event) => this.handleBattleEvent(event),
    };

    const SceneClass = createArenaSceneClass(bridge, (scene) => {
      this.arenaScene = scene;
      const selected = this.selectedCard();
      scene.setSelection(selected ? selected.id : null);
    });

    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: this.arenaHost,
      width: ARENA.width,
      height: ARENA.height,
      backgroundColor: '#071316',
      transparent: false,
      banner: false,
      disableContextMenu: true,
      audio: { noAudio: true },
      render: {
        antialias: true,
        roundPixels: false,
      },
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [SceneClass],
    });
  }

  // ---------------------------------------------------------------------------
  // Hand: selection and drag
  // ---------------------------------------------------------------------------

  private selectedCard(): CardDefinition | null {
    if (this.selectedIndex === null) return null;
    const cardId = this.engine.hands.player[this.selectedIndex];
    return cardId ? getCard(cardId) : null;
  }

  private renderHand(signature: string): void {
    this.lastHandSignature = signature;
    const hand = this.engine.hands.player;
    if (this.selectedIndex !== null && this.selectedIndex >= hand.length) {
      this.selectedIndex = null;
    }

    this.handRow.innerHTML = hand
      .map((cardId, index) => {
        const card = getCard(cardId);
        return `<button
          type="button"
          class="game-card hand-card"
          data-hand-index="${index}"
          style="--card-color:${card.color};--card-ink:${card.ink}"
          aria-label="${card.name}, costs ${card.cost} Energy. Press ${index + 1} to select."
          aria-pressed="false"
        >
          <span class="hand-card__key" aria-hidden="true">${index + 1}</span>
          ${cardArt(card)}
          <span class="card-face__shade" aria-hidden="true"></span>
          <span class="game-card__cost" aria-hidden="true">${card.cost}</span>
          <span class="game-card__name">${card.name}</span>
        </button>`;
      })
      .join('');

    this.updateHandStates(this.engine.energy.player);
  }

  private updateHandStates(energy: number): void {
    const hand = this.engine.hands.player;
    const buttons = this.handRow.querySelectorAll<HTMLButtonElement>('.hand-card');
    buttons.forEach((button, index) => {
      const cardId = hand[index];
      if (!cardId) return;
      const card = getCard(cardId);
      const affordable = energy + 1e-9 >= card.cost;
      const selected = this.selectedIndex === index;
      button.classList.toggle('is-unaffordable', !affordable);
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-disabled', String(!affordable));
    });
  }

  private selectCard(index: number): void {
    const hand = this.engine.hands.player;
    const cardId = hand[index];
    if (!cardId) return;
    this.selectedIndex = index;
    this.arenaScene?.setSelection(getCard(cardId).id);
    this.updateHandStates(this.engine.energy.player);
  }

  private clearSelection(): void {
    if (this.selectedIndex === null) return;
    this.selectedIndex = null;
    this.arenaScene?.setSelection(null);
    this.updateHandStates(this.engine.energy.player);
  }

  /** Keyboard path: press 1–4 to select a card; press the same number again to deselect. */
  private toggleSelection(index: number): void {
    if (this.endShown || this.destroyed || this.engine.phase === 'ended') return;
    const hand = this.engine.hands.player;
    if (index < 0 || index >= hand.length) return;
    if (this.selectedIndex === index) {
      this.clearSelection();
      return;
    }
    const card = getCard(hand[index]);
    const energy = this.engine.energy.player;
    if (energy + 1e-9 < card.cost) {
      this.showToast(`Need ${card.cost} Energy for ${card.name}.`);
      this.pulseEnergy();
      return;
    }
    this.selectCard(index);
  }

  private handleHandPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || !event.isPrimary) return;
    if (this.endShown || this.destroyed || this.engine.phase === 'ended') return;
    const button = (event.target as HTMLElement).closest<HTMLElement>('.hand-card');
    if (!button) return;
    const index = Number(button.dataset.handIndex);
    const hand = this.engine.hands.player;
    const cardId = hand[index];
    if (!Number.isInteger(index) || !cardId) return;

    const card = getCard(cardId);
    const energy = this.engine.energy.player;
    if (energy + 1e-9 < card.cost) {
      this.showToast(`Need ${card.cost} Energy for ${card.name}.`);
      this.pulseEnergy();
      return;
    }

    event.preventDefault();
    if (this.drag) this.endDrag();

    const wasSelected = this.selectedIndex === index;
    if (!wasSelected) this.selectCard(index);

    this.drag = {
      index,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      wasSelected,
      button,
      ghost: null,
    };
    window.addEventListener('pointermove', this.onHandPointerMove);
    window.addEventListener('pointerup', this.onHandPointerUp);
    window.addEventListener('pointercancel', this.onHandPointerCancel);
  }

  private handleHandPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    // The mouse button was released outside the window: stop the drag.
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      this.endDrag();
      return;
    }

    if (!drag.dragging) {
      const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
      if (distance < 6) return;
      drag.dragging = true;
      const cardId = this.engine.hands.player[drag.index];
      if (!cardId) {
        this.endDrag();
        return;
      }
      drag.ghost = this.createGhost(getCard(cardId));
      drag.button.classList.add('is-dragging');
      this.view.classList.add('is-dragging-card');
      this.arenaScene?.setDragging(true);
    }

    // Over the arena the card hides and the tile placement cursor takes over.
    // The same cursor follows the pointer the whole time, holding or not.
    const point = this.clientToArena(event.clientX, event.clientY);
    this.arenaScene?.setDragHover(point);
    if (!drag.ghost) return;
    drag.ghost.classList.toggle('is-hidden', point !== null);
    drag.ghost.style.left = `${event.clientX}px`;
    drag.ghost.style.top = `${event.clientY}px`;
    event.preventDefault();
  }

  private handleHandPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const { dragging, index, wasSelected } = drag;
    const dropX = event.clientX;
    const dropY = event.clientY;
    this.endDrag();

    if (dragging) {
      const point = this.clientToArena(dropX, dropY);
      if (point) {
        this.placeCardAt(index, point.x, point.y);
        // A rejected drop keeps the card selected: keep the placement cursor on the spot.
        if (this.selectedIndex !== null) this.arenaScene?.setDragHover(point);
      }
      return;
    }

    // A plain click on a card that was already selected deselects it.
    if (wasSelected) this.clearSelection();
  }

  private endDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    window.removeEventListener('pointermove', this.onHandPointerMove);
    window.removeEventListener('pointerup', this.onHandPointerUp);
    window.removeEventListener('pointercancel', this.onHandPointerCancel);
    if (drag.dragging) {
      this.arenaScene?.setDragHover(null);
      this.arenaScene?.setDragging(false);
    }
    drag.ghost?.remove();
    drag.button.classList.remove('is-dragging');
    this.view.classList.remove('is-dragging-card');
    this.drag = null;
  }

  private createGhost(card: CardDefinition): HTMLElement {
    const ghost = document.createElement('div');
    ghost.className = 'game-card card-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.setProperty('--card-color', card.color);
    ghost.style.setProperty('--card-ink', card.ink);
    ghost.innerHTML = `
      ${cardArt(card)}
      <span class="card-face__shade" aria-hidden="true"></span>
      <span class="game-card__cost">${card.cost}</span>
      <span class="game-card__name">${card.name}</span>
    `;
    document.body.appendChild(ghost);
    return ghost;
  }

  /** Convert a screen position to arena coordinates. Returns null when outside the arena. */
  private clientToArena(clientX: number, clientY: number): { x: number; y: number } | null {
    const canvas = this.game?.canvas;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return null;
    }
    return {
      x: ((clientX - rect.left) / rect.width) * ARENA.width,
      y: ((clientY - rect.top) / rect.height) * ARENA.height,
    };
  }

  // ---------------------------------------------------------------------------
  // Placing cards
  // ---------------------------------------------------------------------------

  private handleArenaClick(x: number, y: number, button: 'left' | 'right'): void {
    if (this.endShown || this.destroyed) return;
    if (button === 'right') {
      if (this.selectedIndex !== null) this.clearSelection();
      return;
    }
    if (this.engine.phase === 'ended' || this.selectedIndex === null) return;
    this.placeCardAt(this.selectedIndex, x, y);
  }

  private placeCardAt(index: number, x: number, y: number): void {
    if (this.endShown || this.destroyed || this.engine.phase === 'ended') return;
    const cardId = this.engine.hands.player[index];
    if (!cardId) return;
    const card = getCard(cardId);
    const snapped = snapToTile(x, y);
    const result = this.engine.playCard('player', index, snapped.x, snapped.y);

    if (result.ok) {
      this.selectedIndex = null;
      this.arenaScene?.setSelection(null);
      this.syncFromEngine(false);
      return;
    }

    if (result.reason === 'not-enough-energy') {
      this.showToast(`Need ${card.cost} Energy for ${card.name}.`);
      this.pulseEnergy();
    } else if (result.reason === 'invalid-placement') {
      this.showToast(
        card.spell ? 'Place inside the arena.' : 'Place on your half or an open side.',
      );
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (this.destroyed) return;
    if (this.endShown) {
      if (event.key === 'Tab') this.trapResultFocus(event);
      return;
    }
    if (this.engine.phase === 'ended') return;

    if (event.key === 'Escape') {
      if (this.selectedIndex !== null) {
        event.preventDefault();
        this.clearSelection();
      }
      return;
    }

    if (event.key >= '1' && event.key <= '4') {
      const index = Number(event.key) - 1;
      if (index < this.engine.hands.player.length) {
        event.preventDefault();
        this.toggleSelection(index);
      }
    }
  }

  private trapResultFocus(event: KeyboardEvent): void {
    const focusable = Array.from(
      this.resultLayer.querySelectorAll<HTMLButtonElement>('button'),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const inside = active instanceof Node && this.resultLayer.contains(active);

    if (event.shiftKey) {
      if (!inside || active === first) {
        event.preventDefault();
        last.focus();
      }
    } else if (!inside || active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // ---------------------------------------------------------------------------
  // HUD sync
  // ---------------------------------------------------------------------------

  private syncFromEngine(force: boolean): void {
    if (this.destroyed) return;
    const engine = this.engine;

    // Energy number and 10-segment light blue bar.
    const energy = clamp(engine.energy.player, 0, ENERGY.max);
    const energyText = energy.toFixed(1);
    if (force || energyText !== this.lastEnergyText) {
      this.lastEnergyText = energyText;
      this.energyValue.textContent = energyText;
      this.energyMeter.setAttribute('aria-valuenow', energy.toFixed(2));
      this.energyMeter.setAttribute('aria-valuetext', `${energyText} of ${ENERGY.max} Energy`);
      for (let i = 0; i < this.segmentFills.length; i += 1) {
        const percent = clamp((energy - i) * 100, 0, 100);
        this.segmentFills[i].style.width = `${percent}%`;
      }
      this.energyRow.classList.toggle('is-full', energy >= ENERGY.max - 1e-6);
    }

    // Timer and Energy phase.
    const multiplier = engine.energyMultiplier;
    const phaseKey =
      engine.phase === 'ended'
        ? 'ended'
        : engine.phase === 'overtime'
          ? 'overtime'
          : multiplier >= MATCH.surgeMultiplier
            ? 'surge'
            : 'regular';

    if (force || phaseKey !== this.lastPhaseKey) {
      this.lastPhaseKey = phaseKey;
      this.timerChip.classList.toggle('is-surge', phaseKey === 'surge');
      this.timerChip.classList.toggle('is-overtime', phaseKey === 'overtime');
      this.timerChip.classList.toggle('is-ended', phaseKey === 'ended');

      this.timerPhase.textContent =
        phaseKey === 'surge'
          ? '2× ENERGY'
          : phaseKey === 'overtime'
            ? 'OVERTIME 3×'
            : phaseKey === 'ended'
              ? 'TIME UP'
              : '';
    }

    const clockText = formatClock(engine.timeLeft);
    if (force || clockText !== this.lastTimeText) {
      this.lastTimeText = clockText;
      this.timerValue.textContent = clockText;
    }

    // Hand and affordability.
    const handSignature = engine.hands.player.join('|');
    if (force || handSignature !== this.lastHandSignature) {
      this.renderHand(handSignature);
    } else {
      this.updateHandStates(energy);
    }

    if (engine.phase === 'ended' && !this.endShown && !this.resultScheduled) {
      this.showResult();
    }
  }

  // ---------------------------------------------------------------------------
  // Banners, toast, and results
  // ---------------------------------------------------------------------------

  private handleBattleEvent(event: BattleEvent): void {
    if (this.destroyed) return;
    switch (event.type) {
      case 'phase-changed': {
        if (event.phase === 'surge') {
          this.showBanner('2× ENERGY', 'energy', 1800);
        } else {
          this.showBanner('OVERTIME · 3×', 'overtime', 2000);
        }
        break;
      }
      case 'main-exposed': {
        if (event.team === 'enemy') {
          this.showBanner(`${OPPONENT.shortName.toUpperCase()} MAIN TOWER EXPOSED`, 'player', 1900);
        } else {
          this.showBanner('YOUR MAIN TOWER EXPOSED', 'enemy', 1900);
        }
        break;
      }
      case 'game-over': {
        // On a main tower win, the losing side's remaining side towers fall
        // first; wait a moment so they are seen before the result modal.
        this.scheduleResult(event.reason === 'main-tower' ? 1500 : 300);
        break;
      }
      default:
        break;
    }
  }

  private showBanner(title: string, tone: BannerTone, duration: number): void {
    if (this.destroyed) return;
    this.bannerTitle.textContent = title;
    this.banner.dataset.tone = tone;
    this.banner.classList.remove('is-visible');
    void this.banner.offsetWidth;
    this.banner.classList.add('is-visible');
    if (this.bannerTimer !== null) window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => {
      this.banner.classList.remove('is-visible');
      this.bannerTimer = null;
    }, duration);
  }

  private showToast(message: string): void {
    this.toast.textContent = message;
    this.toast.classList.add('is-visible');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.classList.remove('is-visible');
      this.toastTimer = null;
    }, 1700);
  }

  private pulseEnergy(): void {
    this.energyRow.classList.remove('is-pulsing');
    void this.energyRow.offsetWidth;
    this.energyRow.classList.add('is-pulsing');
    if (this.energyPulseTimer !== null) window.clearTimeout(this.energyPulseTimer);
    this.energyPulseTimer = window.setTimeout(() => {
      this.energyRow.classList.remove('is-pulsing');
      this.energyPulseTimer = null;
    }, 540);
  }

  private resultReasonText(reason: EndReason, winner: Team | 'draw'): string {
    const playerWon = winner === 'player';
    if (reason === 'main-tower') {
      return playerWon ? `${OPPONENT.shortName}'s main tower is down.` : 'Your main tower is down.';
    }
    if (reason === 'overtime-damage') {
      return playerWon
        ? 'Most tower damage.'
        : `${OPPONENT.shortName} dealt more tower damage.`;
    }
    return 'Equal tower damage.';
  }

  private scheduleResult(delay: number): void {
    if (this.endShown || this.destroyed || this.resultScheduled) return;
    this.resultScheduled = true;
    this.endDrag();
    this.selectedIndex = null;
    this.arenaScene?.setSelection(null);
    this.handRow.classList.add('is-locked');
    if (this.resultTimer !== null) window.clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => {
      this.resultTimer = null;
      this.resultScheduled = false;
      this.showResult();
    }, Math.max(0, delay));
  }

  private showResult(): void {
    if (this.endShown || this.destroyed) return;
    const result = this.engine.result;
    if (!result) return;

    this.endShown = true;
    if (this.resultTimer !== null) {
      window.clearTimeout(this.resultTimer);
      this.resultTimer = null;
    }
    this.resultScheduled = false;
    this.endDrag();
    this.selectedIndex = null;
    this.arenaScene?.setSelection(null);
    this.handRow.classList.add('is-locked');
    this.syncFromEngine(true);

    const playerWon = result.winner === 'player';
    const draw = result.winner === 'draw';
    const tone = playerWon ? 'win' : draw ? 'draw' : 'lose';
    const title = playerWon ? 'VICTORY' : draw ? 'DRAW' : 'DEFEAT';
    const reason = this.resultReasonText(result.reason, result.winner);

    const yourDamage = Math.round(this.engine.damageDealt.player);
    const theirDamage = Math.round(this.engine.damageDealt.enemy);
    const maxDamage = Math.max(1, yourDamage, theirDamage);
    const yourBar = ((yourDamage / maxDamage) * 100).toFixed(1);
    const theirBar = ((theirDamage / maxDamage) * 100).toFixed(1);

    this.resultLayer.innerHTML = `
      <div class="result-backdrop">
        <section class="result-card result-card--${tone}" role="dialog" aria-modal="true" aria-labelledby="result-title" aria-describedby="result-reason">
          <div class="result-crest" aria-hidden="true">${icon(playerWon ? 'trophy' : 'swords')}</div>
          <h2 class="result-title" id="result-title">${title}</h2>
          <p class="result-reason" id="result-reason">${reason}</p>

          <div class="damage-compare">
            <div class="damage-side">
              <strong>${yourDamage.toLocaleString('en-US')}</strong>
              <span>You</span>
            </div>
            <div class="damage-bars" aria-hidden="true">
              <div class="damage-bar damage-bar--you"><span style="width:${yourBar}%"></span></div>
              <div class="damage-bar damage-bar--them"><span style="width:${theirBar}%"></span></div>
            </div>
            <div class="damage-side">
              <strong>${theirDamage.toLocaleString('en-US')}</strong>
              <span>${OPPONENT.shortName}</span>
            </div>
          </div>

          <div class="result-actions">
            <button type="button" class="btn btn-primary" data-result-action="rematch">
              ${icon('refresh')}
              <span>Rematch</span>
            </button>
            <button type="button" class="btn btn-secondary" data-result-action="menu">
              ${icon('home')}
              <span>Back to Menu</span>
            </button>
          </div>
        </section>
      </div>
    `;

    this.resultLayer.hidden = false;
    requestAnimationFrame(() => {
      if (this.destroyed) return;
      this.resultLayer.classList.add('is-visible');
      const primary = this.resultLayer.querySelector<HTMLButtonElement>(
        '[data-result-action="rematch"]',
      );
      primary?.focus({ preventScroll: true });
    });
  }

  // ---------------------------------------------------------------------------
  // Teardown
  // ---------------------------------------------------------------------------

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    if (import.meta.env.DEV) {
      const devWindow = window as unknown as KaijuDevWindow;
      if (devWindow.__kaijuBattle?.session === this) delete devWindow.__kaijuBattle;
    }

    this.endDrag();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onWindowBlur);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.bannerTimer !== null) window.clearTimeout(this.bannerTimer);
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    if (this.energyPulseTimer !== null) window.clearTimeout(this.energyPulseTimer);
    if (this.resultTimer !== null) window.clearTimeout(this.resultTimer);

    if (this.game) {
      this.game.destroy(true);
      this.game = null;
    }
    this.arenaScene = null;
  }
}
