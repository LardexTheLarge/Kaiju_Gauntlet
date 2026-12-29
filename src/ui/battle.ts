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
import { randomSeed } from '../game/rng';
import { createArenaSceneClass, type ArenaBridge, type ArenaScene } from './arena-scene';
import { icon, logoMark } from './icons';

export interface BattleCallbacks {
  onExit: () => void;
  onRematch: () => void;
}

type BannerTone = 'neutral' | 'energy' | 'overtime' | 'player' | 'enemy';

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

interface KaijuDevWindow {
  __kaijuBattle?: { engine: MatchEngine; session: BattleSession };
}

export class BattleSession {
  private readonly root: HTMLElement;
  private readonly callbacks: BattleCallbacks;
  private readonly engine: MatchEngine;

  private view!: HTMLElement;
  private stage!: HTMLElement;
  private arenaShell!: HTMLElement;
  private arenaHost!: HTMLElement;
  private handRow!: HTMLElement;
  private energyRow!: HTMLElement;
  private energyValue!: HTMLElement;
  private energyMeter!: HTMLElement;
  private segmentFills: HTMLElement[] = [];
  private rateLabel!: HTMLElement;
  private rateSub!: HTMLElement;
  private timerChip!: HTMLElement;
  private timerPhase!: HTMLElement;
  private timerValue!: HTMLElement;
  private tip!: HTMLElement;
  private banner!: HTMLElement;
  private bannerTitle!: HTMLElement;
  private bannerSub!: HTMLElement;
  private toast!: HTMLElement;
  private resultLayer!: HTMLElement;

  private game: Phaser.Game | null = null;
  private arenaScene: ArenaScene | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private selectedIndex: number | null = null;
  private lastHandSignature = '';
  private lastEnergyText = '';
  private lastTimeText = '';
  private lastPhaseKey = '';
  private endShown = false;
  private destroyed = false;

  private bannerTimer: number | null = null;
  private toastTimer: number | null = null;
  private energyPulseTimer: number | null = null;

  private readonly onResize = (): void => {
    this.fitArena();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.handleKeyDown(event);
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
    this.showBanner(
      'BATTLE START',
      'Break a side tower to expose the main tower.',
      'neutral',
      2300,
    );
  }

  // ---------------------------------------------------------------------------
  // Markup and refs
  // ---------------------------------------------------------------------------

  private template(): string {
    return `
      <div class="battle-view" id="battle-view" data-phase="regular">
        <header class="battle-topline">
          <div class="battle-brand">
            ${logoMark(24)}
            <span>KAIJU GAUNTLET</span>
          </div>
          <p class="battle-tip" id="battle-tip">Pick a card from your hand, then click the arena to play it.</p>
          <span class="battle-mode-chip">DEMO MATCH</span>
        </header>

        <div class="battle-stage" id="battle-stage">
          <div class="arena-shell" id="arena-shell">
            <div class="arena-host" id="arena-host"></div>
            <div class="arena-hud">
              <div class="opponent-chip">
                <span class="opponent-sigil" aria-hidden="true">${icon('claw')}</span>
                <span class="opponent-copy">
                  <span class="hud-label">OPPONENT</span>
                  <strong>${OPPONENT.name}</strong>
                </span>
              </div>
              <div class="timer-chip" id="timer-chip" aria-live="off">
                <span class="timer-phase" id="timer-phase">REGULAR TIME</span>
                <span class="timer-value" id="timer-value">3:00</span>
              </div>
              <div class="arena-banner" id="arena-banner" aria-live="polite">
                <span class="arena-banner__title" id="arena-banner-title"></span>
                <span class="arena-banner__sub" id="arena-banner-sub"></span>
              </div>
            </div>
          </div>
        </div>

        <div class="battle-dock">
          <div class="hand-row" id="hand-row" role="group" aria-label="Your hand"></div>
          <div class="energy-row" id="energy-row">
            <div class="energy-readout" aria-hidden="true">
              <span class="energy-caption">ENERGY</span>
              <div class="energy-value-wrap">
                <span class="energy-value" id="energy-value">5.0</span>
                <span class="energy-cap">/ ${ENERGY.max}</span>
              </div>
            </div>
            <div class="energy-bar-wrap">
              <div class="energy-segments" id="energy-segments" role="meter" aria-label="Energy" aria-valuemin="0" aria-valuemax="${ENERGY.max}" aria-valuenow="${ENERGY.start}">
                ${energySegmentsMarkup()}
              </div>
              <div class="energy-meta">
                <span class="energy-rate" id="energy-rate-label">Standard Energy rate</span>
                <span class="energy-next" id="energy-rate-sub">2× Energy at 2:00 remaining</span>
              </div>
            </div>
          </div>
        </div>

        <div class="battle-toast" id="battle-toast" role="status" aria-live="polite"></div>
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
    this.arenaShell = q('arena-shell');
    this.arenaHost = q('arena-host');
    this.handRow = q('hand-row');
    this.energyRow = q('energy-row');
    this.energyValue = q('energy-value');
    this.energyMeter = q('energy-segments');
    this.rateLabel = q('energy-rate-label');
    this.rateSub = q('energy-rate-sub');
    this.timerChip = q('timer-chip');
    this.timerPhase = q('timer-phase');
    this.timerValue = q('timer-value');
    this.tip = q('battle-tip');
    this.banner = q('arena-banner');
    this.bannerTitle = q('arena-banner-title');
    this.bannerSub = q('arena-banner-sub');
    this.toast = q('battle-toast');
    this.resultLayer = q('result-layer');
    this.segmentFills = Array.from(
      this.energyMeter.querySelectorAll<HTMLElement>('.energy-segment__fill'),
    );
  }

  private attachEvents(): void {
    this.handRow.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-hand-index]');
      if (!button) return;
      const index = Number(button.dataset.handIndex);
      if (Number.isInteger(index)) this.handleHandClick(index);
    });

    this.resultLayer.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-result-action]');
      if (!button) return;
      const action = button.dataset.resultAction;
      if (action === 'rematch') this.callbacks.onRematch();
      else if (action === 'menu') this.callbacks.onExit();
    });

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('resize', this.onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.fitArena());
      this.resizeObserver.observe(this.stage);
    }
  }

  // ---------------------------------------------------------------------------
  // Arena sizing and Phaser setup
  // ---------------------------------------------------------------------------

  private fitArena(): void {
    if (this.destroyed || !this.stage || !this.arenaShell) return;
    const availableWidth = this.stage.clientWidth;
    const availableHeight = this.stage.clientHeight;
    if (availableWidth < 10 || availableHeight < 10) return;

    const scale = Math.min(availableWidth / ARENA.width, availableHeight / ARENA.height);
    const width = Math.max(1, Math.floor(ARENA.width * scale));
    const height = Math.max(1, Math.floor(ARENA.height * scale));
    this.arenaShell.style.width = `${width}px`;
    this.arenaShell.style.height = `${height}px`;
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
  // Hand and card selection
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
          aria-label="${card.name}, costs ${card.cost} Energy"
          aria-pressed="false"
        >
          <span class="game-card__name">${card.name}</span>
          <span class="game-card__cost" aria-hidden="true">${card.cost}</span>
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
      button.title = affordable
        ? `Play ${card.name} (${card.cost} Energy)`
        : `${card.name} needs ${card.cost} Energy`;
    });
  }

  private updateTip(): void {
    const card = this.selectedCard();
    if (!card) {
      this.tip.textContent = 'Pick a card from your hand, then click the arena to play it.';
      this.tip.classList.remove('is-active');
      return;
    }
    this.tip.textContent = card.spell
      ? `Placing ${card.name} — click anywhere in the arena. Right-click or Esc to cancel.`
      : `Placing ${card.name} — click your half of the arena. Right-click or Esc to cancel.`;
    this.tip.classList.add('is-active');
  }

  private handleHandClick(index: number): void {
    if (this.endShown || this.engine.phase === 'ended') return;
    const hand = this.engine.hands.player;
    if (index < 0 || index >= hand.length) return;
    const card = getCard(hand[index]);
    const energy = this.engine.energy.player;

    if (this.selectedIndex === index) {
      this.clearSelection();
      return;
    }

    if (energy + 1e-9 < card.cost) {
      this.showToast(
        `${card.name} needs ${card.cost} Energy — ${(card.cost - energy).toFixed(1)} more.`,
      );
      this.pulseEnergy();
      return;
    }

    this.selectedIndex = index;
    this.arenaScene?.setSelection(card.id);
    this.updateTip();
    this.updateHandStates(energy);
  }

  private clearSelection(): void {
    if (this.selectedIndex === null) return;
    this.selectedIndex = null;
    this.arenaScene?.setSelection(null);
    this.updateTip();
    this.updateHandStates(this.engine.energy.player);
  }

  private handleArenaClick(x: number, y: number, button: 'left' | 'right'): void {
    if (this.endShown || this.destroyed) return;
    if (button === 'right') {
      if (this.selectedIndex !== null) this.clearSelection();
      return;
    }
    if (this.engine.phase === 'ended' || this.selectedIndex === null) return;

    const index = this.selectedIndex;
    const cardId = this.engine.hands.player[index];
    if (!cardId) return;
    const card = getCard(cardId);
    const result = this.engine.playCard('player', index, x, y);

    if (result.ok) {
      this.selectedIndex = null;
      this.arenaScene?.setSelection(null);
      this.updateTip();
      this.syncFromEngine(false);
      return;
    }

    if (result.reason === 'not-enough-energy') {
      this.showToast(`Not enough Energy for ${card.name}.`);
      this.pulseEnergy();
    } else if (result.reason === 'invalid-placement') {
      this.showToast(
        card.spell
          ? `Place ${card.name} inside the arena.`
          : `${card.name} must be placed on your half of the arena.`,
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
        this.handleHandClick(index);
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
      this.view.dataset.phase = phaseKey;
      this.timerChip.classList.toggle('is-surge', phaseKey === 'surge');
      this.timerChip.classList.toggle('is-overtime', phaseKey === 'overtime');
      this.timerChip.classList.toggle('is-ended', phaseKey === 'ended');

      if (phaseKey === 'regular') {
        this.timerPhase.textContent = 'REGULAR TIME';
        this.rateLabel.textContent = 'Standard Energy rate';
        this.rateSub.textContent = '2× Energy at 2:00 remaining';
      } else if (phaseKey === 'surge') {
        this.timerPhase.textContent = '2× ENERGY SURGE';
        this.rateLabel.textContent = '2× Energy rate';
        this.rateSub.textContent = 'Overtime begins at 0:00';
      } else if (phaseKey === 'overtime') {
        this.timerPhase.textContent = 'OVERTIME · 3× ENERGY';
        this.rateLabel.textContent = '3× Overtime rate';
        this.rateSub.textContent = 'Most tower damage wins at 0:00';
      } else {
        this.timerPhase.textContent = 'MATCH ENDED';
        this.rateLabel.textContent = 'Match complete';
        this.rateSub.textContent = 'Tower damage decides overtime ties';
      }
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

    if (engine.phase === 'ended' && !this.endShown) {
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
          this.showBanner(
            '2× ENERGY SURGE',
            'Both sides now earn Energy twice as fast.',
            'energy',
            2300,
          );
        } else {
          this.showBanner(
            'OVERTIME',
            '3× Energy. Most tower damage wins when time runs out.',
            'overtime',
            2700,
          );
        }
        break;
      }
      case 'main-exposed': {
        if (event.team === 'enemy') {
          this.showBanner(
            `${OPPONENT.shortName.toUpperCase()}’S MAIN TOWER IS EXPOSED`,
            'Break it to win the match.',
            'player',
            2400,
          );
        } else {
          this.showBanner(
            'YOUR MAIN TOWER IS EXPOSED',
            'Defend it — one more push could end the match.',
            'enemy',
            2400,
          );
        }
        break;
      }
      case 'game-over': {
        this.showResult();
        break;
      }
      default:
        break;
    }
  }

  private showBanner(title: string, subtitle: string, tone: BannerTone, duration: number): void {
    if (this.destroyed) return;
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = subtitle;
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
    }, 2100);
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
      return playerWon
        ? `${OPPONENT.shortName}’s main tower fell. The arena is yours.`
        : 'Your main tower fell.';
    }
    if (reason === 'overtime-damage') {
      return playerWon
        ? 'Overtime ended with you ahead on tower damage.'
        : `Overtime ended with ${OPPONENT.shortName} ahead on tower damage.`;
    }
    return 'Overtime ended with equal tower damage.';
  }

  private showResult(): void {
    if (this.endShown || this.destroyed) return;
    const result = this.engine.result;
    if (!result) return;

    this.endShown = true;
    this.selectedIndex = null;
    this.arenaScene?.setSelection(null);
    this.handRow.classList.add('is-locked');
    this.updateTip();
    this.syncFromEngine(true);

    const playerWon = result.winner === 'player';
    const draw = result.winner === 'draw';
    const tone = playerWon ? 'win' : draw ? 'draw' : 'lose';
    const title = playerWon ? 'VICTORY' : draw ? 'DRAW' : 'DEFEAT';
    const kicker = playerWon
      ? 'THE GAUNTLET IS YOURS'
      : draw
        ? 'EVENLY MATCHED'
        : 'THE GAUNTLET WINS THIS ROUND';
    const reason = this.resultReasonText(result.reason, result.winner);

    const yourDamage = Math.round(this.engine.damageDealt.player);
    const theirDamage = Math.round(this.engine.damageDealt.enemy);
    const maxDamage = Math.max(1, yourDamage, theirDamage);
    const yourBar = ((yourDamage / maxDamage) * 100).toFixed(1);
    const theirBar = ((theirDamage / maxDamage) * 100).toFixed(1);
    const yourTowers = this.engine.towersStanding('player');
    const theirTowers = this.engine.towersStanding('enemy');
    const timePlayed = formatClock(Math.round(this.engine.elapsedSeconds));

    this.resultLayer.innerHTML = `
      <div class="result-backdrop">
        <section class="result-card result-card--${tone}" role="dialog" aria-modal="true" aria-labelledby="result-title" aria-describedby="result-reason">
          <div class="result-aura" aria-hidden="true"></div>
          <div class="result-crest" aria-hidden="true">${icon(playerWon ? 'trophy' : 'swords')}</div>
          <span class="result-kicker">${kicker}</span>
          <h2 class="result-title" id="result-title">${title}</h2>
          <p class="result-reason" id="result-reason">${reason}</p>

          <div class="result-stats">
            <div class="result-stat result-stat--wide">
              <div class="result-stat-head">
                <span>Tower damage</span>
                <span class="result-stat-tag">YOU vs ${OPPONENT.shortName.toUpperCase()}</span>
              </div>
              <div class="damage-compare">
                <div class="damage-side damage-side--you">
                  <strong>${yourDamage.toLocaleString('en-US')}</strong>
                  <span>You</span>
                </div>
                <div class="damage-bars" aria-hidden="true">
                  <div class="damage-bar damage-bar--you"><span style="width:${yourBar}%"></span></div>
                  <div class="damage-bar damage-bar--them"><span style="width:${theirBar}%"></span></div>
                </div>
                <div class="damage-side damage-side--them">
                  <strong>${theirDamage.toLocaleString('en-US')}</strong>
                  <span>${OPPONENT.shortName}</span>
                </div>
              </div>
            </div>
            <div class="result-stat">
              <span>Towers left</span>
              <strong>${yourTowers} <small>vs</small> ${theirTowers}</strong>
            </div>
            <div class="result-stat">
              <span>Match time</span>
              <strong>${timePlayed}</strong>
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

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('resize', this.onResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.bannerTimer !== null) window.clearTimeout(this.bannerTimer);
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    if (this.energyPulseTimer !== null) window.clearTimeout(this.energyPulseTimer);

    if (this.game) {
      this.game.destroy(true);
      this.game = null;
    }
    this.arenaScene = null;
  }
}
