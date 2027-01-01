import {
  CARDS,
  CARD_TYPE_LABEL,
  MATCH,
  getCard,
  getCardQuickStats,
  getCardStatLines,
  getTowerStatLines,
  isCardId,
  isCompleteDeck,
  type CardDefinition,
  type CardId,
} from './game/data';
import { BattleSession, type BattleCallbacks } from './ui/battle';
import { cardArt } from './ui/card-art';
import { arenaMapSvg } from './ui/illustrations';
import { icon } from './ui/icons';

type TabId = 'battle' | 'decks';

interface AppState {
  tab: TabId;
  slot1: CardId[];
  /** True while the game-mode page (Practice / PvP / Ranked PvP) is open. */
  modePage: boolean;
  /** Card whose small dropdown (Add/Remove + Info) is open in the deck tab. */
  openCardId: CardId | null;
}

const STORAGE_KEY = 'kaiju-gauntlet-demo-v1';

/** Locked placeholder cards shown after the real cards in the Cards panel. */
const LOCKED_CARD_COUNT = 20;

function loadSavedDeck(): CardId[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return [];
    const slot = (parsed as { slot1?: unknown }).slot1;
    if (!Array.isArray(slot)) return [];
    const unique: CardId[] = [];
    for (const value of slot) {
      if (isCardId(value) && !unique.includes(value) && unique.length < MATCH.deckSize) {
        unique.push(value);
      }
    }
    return unique;
  } catch {
    return [];
  }
}

function saveDeck(slot1: CardId[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ slot1 }));
  } catch {
    // The game still works when storage is blocked.
  }
}

export class App {
  private readonly root: HTMLElement;
  private state: AppState;
  private battle: BattleSession | null = null;

  private modalOpen = false;
  private modalReturnFocus: HTMLElement | null = null;
  private shellToastTimer: number | null = null;

  /** Card tile that currently shows its hover stats; null when hidden. */
  private quickTile: HTMLElement | null = null;
  /** True after a key press, so keyboard focus may show the hover stats. */
  private keyboardNav = false;
  /** True while a pointer button is held down: hover stats wait for a new move. */
  private suppressQuick = false;

  private readonly onRootClick = (event: MouseEvent): void => {
    this.handleRootClick(event);
  };
  private readonly onRootPointerMove = (event: PointerEvent): void => {
    this.handleRootPointerMove(event);
  };
  private readonly onRootPointerDown = (): void => {
    this.suppressQuick = true;
    this.keyboardNav = false;
    this.hideQuick();
  };
  private readonly onRootPointerLeave = (): void => {
    this.hideQuick();
  };
  private readonly onWindowPointerUp = (): void => {
    this.suppressQuick = false;
  };
  private readonly onWindowBlur = (): void => {
    this.suppressQuick = false;
  };
  private readonly onRootFocusIn = (event: FocusEvent): void => {
    this.handleRootFocusIn(event);
  };
  private readonly onRootWheel = (event: WheelEvent): void => {
    // The mouse wheel never scrolls any tab, panel or interface. Ctrl or Meta
    // wheel still zooms the page in the browser.
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
  };
  private readonly onWindowKeyDown = (event: KeyboardEvent): void => {
    this.handleWindowKeyDown(event);
  };

  constructor(root: HTMLElement) {
    this.root = root;
    this.state = {
      tab: 'battle',
      slot1: loadSavedDeck(),
      modePage: false,
      openCardId: null,
    };

    this.root.addEventListener('click', this.onRootClick);
    this.root.addEventListener('pointermove', this.onRootPointerMove);
    this.root.addEventListener('pointerdown', this.onRootPointerDown);
    this.root.addEventListener('pointerleave', this.onRootPointerLeave);
    this.root.addEventListener('focusin', this.onRootFocusIn);
    this.root.addEventListener('wheel', this.onRootWheel, { passive: false });
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('pointercancel', this.onWindowPointerUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('keydown', this.onWindowKeyDown);

    this.renderShell();
  }

  // ---------------------------------------------------------------------------
  // State helpers
  // ---------------------------------------------------------------------------

  private isDeckReady(): boolean {
    return isCompleteDeck(this.state.slot1);
  }

  private persist(): void {
    saveDeck(this.state.slot1);
  }

  // ---------------------------------------------------------------------------
  // Shell
  // ---------------------------------------------------------------------------

  private renderShell(): void {
    this.modalOpen = false;
    this.modalReturnFocus = null;
    this.quickTile = null;
    this.root.innerHTML = this.shellTemplate();
  }

  private shellTemplate(): string {
    const tab = this.state.tab;
    const menu = tab === 'battle' && !this.state.modePage;
    return `
      <div class="app-shell" data-tab="${tab}">
        ${tab === 'battle' ? this.topNavMarkup() : ''}
        <main class="main ${menu ? 'main--menu' : ''}" id="main">
          ${tab === 'battle' ? (this.state.modePage ? this.modePageMarkup() : this.battleMenuMarkup()) : this.decksViewMarkup()}
        </main>
        ${menu ? '' : this.bottomNavMarkup()}
        <div class="shell-toast" id="shell-toast" role="status" aria-live="polite"></div>
        <div class="modal-layer" id="modal-layer" hidden></div>
      </div>
    `;
  }

  /** Top bar on the Battle tab: level, gold and player name. All locked for now. */
  private topNavMarkup(): string {
    return `
      <header class="top-nav" aria-label="Player profile">
        <button type="button" class="top-slot top-slot--level" data-action="locked" aria-label="Level, locked">
          ${icon('lock')}
          <span class="top-slot__text"><small>Level</small><strong>Locked</strong></span>
        </button>
        <button type="button" class="top-slot top-slot--gold" data-action="locked" aria-label="Gold, locked">
          ${icon('lock')}
          <span class="top-slot__text"><small>Gold</small><strong>Locked</strong></span>
        </button>
        <button type="button" class="top-slot top-slot--name" data-action="locked" aria-label="Name, locked">
          ${icon('lock')}
          <span class="top-slot__text"><small>Name</small><strong>Locked</strong></span>
        </button>
      </header>
    `;
  }

  private bottomNavMarkup(): string {
    const tab = this.state.tab;
    const lockedTab = `
      <button type="button" class="nav-tab nav-tab--locked" data-action="locked" aria-label="Locked tab">
        ${icon('lock')}
      </button>`;
    return `
      <nav class="bottom-nav" aria-label="Main">
        ${lockedTab}
        <button type="button" class="nav-tab ${tab === 'decks' ? 'is-active' : ''}" data-action="tab" data-tab="decks" ${tab === 'decks' ? 'aria-current="page"' : ''} aria-label="Deck">
          ${icon('cards')}
          <span>Deck</span>
        </button>
        <button type="button" class="nav-tab ${tab === 'battle' ? 'is-active' : ''}" data-action="tab" data-tab="battle" ${tab === 'battle' ? 'aria-current="page"' : ''} aria-label="Battle">
          ${icon('swords')}
          <span>Battle</span>
        </button>
        ${lockedTab}
        ${lockedTab}
      </nav>
    `;
  }

  // ---------------------------------------------------------------------------
  // Battle tab: menu and game-mode page
  // ---------------------------------------------------------------------------

  private deckPipsMarkup(): string {
    const pips: string[] = [];
    for (let i = 0; i < MATCH.deckSize; i += 1) {
      const cardId = this.state.slot1[i];
      if (cardId) {
        const card = getCard(cardId);
        pips.push(
          `<span class="deck-pip" style="--pip-color:${card.color}" title="${card.name}"></span>`,
        );
      } else {
        pips.push('<span class="deck-pip deck-pip--empty"></span>');
      }
    }
    return pips.join('');
  }

  private battleMenuMarkup(): string {
    const ready = this.isDeckReady();
    const count = this.state.slot1.length;
    return `
      <section class="view menu-view" aria-label="Battle">
        <div class="menu-card">
          <div class="menu-art">${arenaMapSvg()}</div>

          <div class="battle-deck ${ready ? 'is-ready' : ''}">
            <div class="battle-deck__row">
              <span class="battle-deck__label">Battle Deck</span>
              <span class="battle-deck__state">${ready ? 'Ready' : `${count}/${MATCH.deckSize}`}</span>
            </div>
            <div class="deck-pips" aria-hidden="true">${this.deckPipsMarkup()}</div>
            <button type="button" class="btn btn-ghost btn-sm" data-action="tab" data-tab="decks">
              ${icon('cards')}
              <span>${ready ? 'Edit Deck' : 'Build Deck'}</span>
            </button>
          </div>

          <div class="menu-actions">
            <button
              type="button"
              class="btn btn-primary btn-start"
              data-action="start-battle"
              ${ready ? '' : 'disabled aria-disabled="true"'}
            >
              ${icon(ready ? 'play' : 'lock')}
              <span>Start Battle</span>
            </button>
            <button type="button" class="btn btn-mode" data-action="open-modes" aria-label="Game mode: Practice">
              ${icon('swords')}
              <span class="btn-mode__text"><small>Mode</small><strong>Practice</strong></span>
            </button>
          </div>

          ${this.bottomNavMarkup()}
        </div>
      </section>
    `;
  }

  private modePageMarkup(): string {
    return `
      <section class="view modes-view" aria-labelledby="modes-title">
        <header class="view-head">
          <button type="button" class="btn btn-ghost btn-sm btn-back" data-action="close-modes" aria-label="Back to Battle">
            ${icon('arrowLeft')}
            <span>Back</span>
          </button>
          <h1 id="modes-title">Game Mode</h1>
        </header>

        <div class="mode-list" role="group" aria-label="Game modes">
          <button type="button" class="mode-card mode-card--active" data-action="close-modes" aria-pressed="true">
            <span class="mode-card__icon">${icon('swords')}</span>
            <span class="mode-card__text"><strong>Practice</strong><small>Selected</small></span>
            <span class="mode-card__mark">${icon('check')}</span>
          </button>
          <button type="button" class="mode-card mode-card--locked" data-action="locked" aria-label="PvP, locked">
            <span class="mode-card__icon">${icon('lock')}</span>
            <span class="mode-card__text"><strong>PvP</strong></span>
          </button>
          <button type="button" class="mode-card mode-card--locked" data-action="locked" aria-label="Ranked PvP, locked">
            <span class="mode-card__icon">${icon('lock')}</span>
            <span class="mode-card__text"><strong>Ranked PvP</strong></span>
          </button>
        </div>
      </section>
    `;
  }

  // ---------------------------------------------------------------------------
  // Deck tab
  // ---------------------------------------------------------------------------

  private decksViewMarkup(): string {
    const count = this.state.slot1.length;
    const ready = this.isDeckReady();
    return `
      <section class="view decks-view" aria-labelledby="decks-title">
        <header class="view-head">
          <h1 id="decks-title">Deck Builder</h1>
        </header>

        <div class="slot-row" role="group" aria-label="Deck slots">
          <button
            type="button"
            class="slot-tile slot-tile--main ${ready ? 'is-ready' : ''}"
            id="slot-main"
            data-action="focus-builder"
            aria-pressed="true"
            aria-label="${this.slot1AriaLabel()}"
          >
            ${this.slotMainInnerMarkup()}
          </button>
          ${[2, 3, 4].map((slot) => this.lockedSlotMarkup(slot)).join('')}
        </div>

        <section class="panel panel--deck" id="deck-panel" tabindex="-1" aria-labelledby="deck-panel-title">
          <div class="panel-head">
            <h2 id="deck-panel-title">${icon('cards')}<span>Deck</span></h2>
            <button type="button" class="btn btn-ghost btn-sm" data-action="clear-deck" ${count === 0 ? 'disabled' : ''}>
              ${icon('trash')}
              <span>Clear</span>
            </button>
          </div>
          <div class="deck-grid" id="deck-grid">${this.deckGridMarkup()}</div>
        </section>

        <section class="panel panel--towers" aria-labelledby="towers-title">
          <div class="panel-head">
            <h2 id="towers-title"><span>Towers</span></h2>
          </div>
          <div class="tower-stats">
            ${this.towerStatMarkup('side')}
            ${this.towerStatMarkup('main')}
          </div>
        </section>

        <section class="panel panel--cards" aria-labelledby="cards-title">
          <div class="panel-head">
            <h2 id="cards-title"><span>Cards</span></h2>
          </div>
          <div class="collection-grid" id="cards-grid">${this.collectionMarkup()}</div>
        </section>
      </section>
    `;
  }

  private slot1AriaLabel(): string {
    const count = this.state.slot1.length;
    if (this.isDeckReady()) {
      return 'Deck Slot 1, 8 of 8 cards, ready for battle. Go to the deck.';
    }
    if (count === 0) {
      return 'Deck Slot 1, empty, 0 of 8 cards. Go to the deck.';
    }
    return `Deck Slot 1, ${count} of 8 cards. Go to the deck.`;
  }

  private slotMainInnerMarkup(): string {
    const ready = this.isDeckReady();
    return `
      <span class="slot-tile__top">
        <span>Slot 1</span>
        <span class="slot-tile__state">${ready ? icon('check') : ''}</span>
      </span>
      <span class="slot-pips" aria-hidden="true">${this.deckPipsMarkup()}</span>
    `;
  }

  /** Side tower or main tower stats in the Tower area under the Deck panel. */
  private towerStatMarkup(kind: 'side' | 'main'): string {
    const name = kind === 'main' ? 'Main Tower' : 'Side Tower';
    const rows = getTowerStatLines(kind)
      .map((line) => `<div><dt>${line.label}</dt><dd>${line.value}</dd></div>`)
      .join('');
    // Large blue badge shows the tower shape: a 4 x 4 square or a 3 x 3 square.
    const badge =
      kind === 'main'
        ? '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="0.6" y="0.6" width="10.8" height="10.8" rx="2.2" fill="#3b82f6" stroke="#0f2f6b" stroke-width="1"/><rect x="3.2" y="3.2" width="5.6" height="5.6" rx="1.2" fill="#93c5fd"/></svg>'
        : '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.6" y="1.6" width="8.8" height="8.8" rx="1.8" fill="#3b82f6" stroke="#0f2f6b" stroke-width="1"/><rect x="4.2" y="4.2" width="3.6" height="3.6" rx=".9" fill="#93c5fd"/></svg>';
    return `
      <article class="tower-stat tower-stat--${kind}" aria-label="${name} stats">
        <header class="tower-stat__head">
          ${badge}
          <strong>${name}</strong>
        </header>
        <dl class="tower-stat__rows">${rows}</dl>
      </article>
    `;
  }

  private lockedSlotMarkup(slot: number): string {
    return `
      <button
        type="button"
        class="slot-tile slot-tile--locked"
        data-action="locked-slot"
        data-slot="${slot}"
        aria-label="Slot ${slot}, locked."
      >
        <span class="slot-tile__top">
          <span>Slot ${slot}</span>
          ${icon('lock')}
        </span>
        <span class="slot-tile__locked">Locked</span>
      </button>
    `;
  }

  private cardFaceMarkup(card: CardDefinition): string {
    return `
      <span class="game-card card-face" style="--card-color:${card.color};--card-ink:${card.ink}" aria-hidden="true">
        ${cardArt(card)}
        <span class="card-face__shade" aria-hidden="true"></span>
        <span class="game-card__cost">${card.cost}</span>
        <span class="game-card__name">${card.name}</span>
      </span>
    `;
  }

  private cardTileMarkup(card: CardDefinition): string {
    const open = this.state.openCardId === card.id;
    const quick = getCardQuickStats(card)
      .map((stat) => `<span><b>${stat.label}</b> ${stat.value}</span>`)
      .join('');
    // The dropdown lives in the same cell and floats over the grid, so the
    // other cards never move when it opens.
    return `
      <div class="card-cell">
        <button
          type="button"
          class="card-tile ${open ? 'is-open' : ''}"
          data-action="card-menu"
          data-card-id="${card.id}"
          aria-expanded="${open}"
          aria-label="${card.name}, ${CARD_TYPE_LABEL[card.type]}, costs ${card.cost} Energy. Open options."
        >
          ${this.cardFaceMarkup(card)}
          <span class="card-quick" aria-hidden="true">${quick}</span>
        </button>
        ${open ? this.cardDropdownMarkup(card) : ''}
      </div>
    `;
  }

  private cardDropdownMarkup(card: CardDefinition): string {
    const inDeck = this.state.slot1.includes(card.id);
    // The dropdown has the same width as the card and holds only the two actions.
    return `
      <div class="card-dropdown" role="group" aria-label="${card.name} options">
        <button
          type="button"
          class="btn btn-sm ${inDeck ? 'btn-danger' : 'btn-primary'}"
          data-action="toggle-card"
          data-card-id="${card.id}"
        >
          ${icon(inDeck ? 'trash' : 'plus')}
          <span>${inDeck ? 'Remove' : 'Add'}</span>
        </button>
        <button type="button" class="btn btn-sm btn-ghost" data-action="card-info" data-card-id="${card.id}">
          ${icon('info')}
          <span>Info</span>
        </button>
      </div>
    `;
  }

  private deckGridMarkup(): string {
    const parts: string[] = [];
    for (let index = 0; index < MATCH.deckSize; index += 1) {
      const cardId = this.state.slot1[index];
      if (!cardId) {
        parts.push(
          `<div class="deck-slot deck-slot--empty" aria-label="Empty deck slot ${index + 1}"><span>${index + 1}</span></div>`,
        );
        continue;
      }
      const card = getCard(cardId);
      parts.push(this.cardTileMarkup(card));
    }
    return parts.join('');
  }

  private collectionMarkup(): string {
    const available = CARDS.filter((card) => !this.state.slot1.includes(card.id));
    const parts: string[] = available.map((card) => this.cardTileMarkup(card));
    for (let index = 0; index < LOCKED_CARD_COUNT; index += 1) {
      parts.push(this.lockedCardMarkup(index));
    }
    return parts.join('');
  }

  /** Blacked-out placeholder card with a ? name and a ? Energy cost. */
  private lockedCardMarkup(index: number): string {
    return `
      <div class="card-cell">
        <div class="game-card card-face card-face--locked" role="img" aria-label="Locked card ${index + 1}">
          <span class="card-face__locked-art" aria-hidden="true">${icon('lock')}</span>
          <span class="game-card__cost">?</span>
          <span class="game-card__name">?</span>
        </div>
      </div>
    `;
  }

  /** Hides the hover stats until the pointer moves onto a card again. */
  private hideQuick(): void {
    if (this.quickTile) {
      this.quickTile.classList.remove('is-quick');
      this.quickTile = null;
    }
  }

  /** Moves a card's hover stats with the mouse pointer and keeps them on screen. */
  private handleRootPointerMove(event: PointerEvent): void {
    if (this.battle || this.state.tab !== 'decks') return;
    // A release outside the window clears the hold without a pointerup event.
    if (event.buttons === 0) this.suppressQuick = false;
    // Wait for a fresh move after a click, and ignore touch drags.
    if (this.suppressQuick || event.pointerType === 'touch' || this.modalOpen) return;
    const target = event.target as HTMLElement | null;
    const cell = target?.closest?.<HTMLElement>('.card-cell');
    const tile = cell?.querySelector<HTMLElement>('.card-tile') ?? null;
    // Over the dropdown, a locked card or an open card: stay hidden.
    if (!cell || !tile || target?.closest('.card-dropdown') || tile.classList.contains('is-open')) {
      this.hideQuick();
      return;
    }
    const quick = tile.querySelector<HTMLElement>('.card-quick');
    if (!quick) return;
    if (this.quickTile !== tile) {
      this.hideQuick();
      this.quickTile = tile;
      tile.classList.add('is-quick');
    }
    const pad = 8;
    const gap = 14;
    const width = quick.offsetWidth;
    const height = quick.offsetHeight;
    let x = event.clientX + gap;
    let y = event.clientY + gap;
    if (x + width + pad > window.innerWidth) x = event.clientX - width - gap;
    if (y + height + pad > window.innerHeight) y = event.clientY - height - gap;
    quick.style.left = `${Math.max(pad, x)}px`;
    quick.style.top = `${Math.max(pad, y)}px`;
  }

  /** Keyboard focus: show the stats right above the focused card instead of at the corner. */
  private handleRootFocusIn(event: FocusEvent): void {
    if (this.battle || this.state.tab !== 'decks' || !this.keyboardNav) return;
    const target = event.target as HTMLElement | null;
    if (!target?.classList?.contains('card-tile') || target.classList.contains('is-open')) return;
    const cell = target.closest<HTMLElement>('.card-cell');
    const quick = target.querySelector<HTMLElement>('.card-quick');
    if (!cell || !quick) return;
    const pad = 8;
    const rect = cell.getBoundingClientRect();
    const width = quick.offsetWidth;
    const height = quick.offsetHeight;
    let x = rect.left + rect.width / 2 - width / 2;
    let y = rect.top - height - 6;
    if (y < pad) y = rect.bottom + 6;
    x = Math.min(Math.max(pad, x), Math.max(pad, window.innerWidth - width - pad));
    quick.style.left = `${x}px`;
    quick.style.top = `${y}px`;
    this.hideQuick();
    this.quickTile = target;
    target.classList.add('is-quick');
  }

  // ---------------------------------------------------------------------------
  // Interaction handlers
  // ---------------------------------------------------------------------------

  private handleRootClick(event: MouseEvent): void {
    if (this.battle) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const actionElement = target.closest<HTMLElement>('[data-action]');
    const action = actionElement?.dataset.action;

    // Clicking anywhere else closes an open card dropdown.
    const insideDropdown = Boolean(target.closest('.card-dropdown'));
    if (
      this.state.tab === 'decks' &&
      this.state.openCardId !== null &&
      !insideDropdown &&
      action !== 'card-menu'
    ) {
      this.closeCardDropdown(false);
    }

    if (!actionElement) return;

    switch (action) {
      case 'tab': {
        const tab = actionElement.dataset.tab;
        if (tab === 'battle' || tab === 'decks') this.selectTab(tab);
        break;
      }
      case 'start-battle': {
        this.startBattle();
        break;
      }
      case 'open-modes': {
        this.openModePage();
        break;
      }
      case 'close-modes': {
        this.closeModePage();
        break;
      }
      case 'card-menu': {
        const id = actionElement.dataset.cardId;
        if (isCardId(id)) this.toggleCardMenu(id);
        break;
      }
      case 'toggle-card': {
        const id = actionElement.dataset.cardId;
        if (isCardId(id)) {
          this.state.openCardId = null;
          this.toggleCard(id);
        }
        break;
      }
      case 'card-info': {
        const id = actionElement.dataset.cardId;
        if (isCardId(id)) this.openInfoModal(getCard(id));
        break;
      }
      case 'modal-toggle-card': {
        const id = actionElement.dataset.cardId;
        this.closeModal();
        if (isCardId(id)) {
          this.state.openCardId = null;
          this.toggleCard(id);
        }
        break;
      }
      case 'clear-deck': {
        this.clearDeck();
        break;
      }
      case 'focus-builder': {
        this.focusBuilder();
        break;
      }
      case 'locked':
      case 'locked-slot': {
        this.openWipModal();
        break;
      }
      case 'modal-close': {
        this.closeModal();
        break;
      }
      case 'modal-backdrop': {
        if (target === actionElement) this.closeModal();
        break;
      }
      default:
        break;
    }
  }

  private selectTab(tab: TabId): void {
    if (this.battle) return;
    this.closeModal();
    this.state.tab = tab;
    this.state.modePage = false;
    this.state.openCardId = null;
    this.renderShell();
    const main = this.root.querySelector<HTMLElement>('#main');
    if (main) main.scrollTop = 0;
    window.requestAnimationFrame(() => this.focusActiveTab());
  }

  private focusActiveTab(): void {
    const tab = this.root.querySelector<HTMLElement>('.nav-tab.is-active');
    tab?.focus({ preventScroll: true });
  }

  private focusCardTile(cardId: CardId): void {
    window.requestAnimationFrame(() => {
      const button = this.root.querySelector<HTMLElement>(`.card-tile[data-card-id="${cardId}"]`);
      button?.focus({ preventScroll: true });
    });
  }

  private openModePage(): void {
    this.state.modePage = true;
    this.state.openCardId = null;
    this.renderShell();
    window.requestAnimationFrame(() => {
      const practice = this.root.querySelector<HTMLElement>('.mode-card--active');
      practice?.focus({ preventScroll: true });
    });
  }

  private closeModePage(): void {
    this.state.modePage = false;
    this.renderShell();
    window.requestAnimationFrame(() => {
      const tab = this.root.querySelector<HTMLElement>('.nav-tab.is-active');
      tab?.focus({ preventScroll: true });
    });
  }

  private focusBuilder(): void {
    const panel = this.root.querySelector<HTMLElement>('#deck-panel');
    if (!panel) return;
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    panel.focus({ preventScroll: true });
    panel.classList.remove('is-flashing');
    void panel.offsetWidth;
    panel.classList.add('is-flashing');
  }

  private toggleCardMenu(id: CardId): void {
    this.state.openCardId = this.state.openCardId === id ? null : id;
    this.hideQuick();
    this.refreshDeckView();
    if (this.state.openCardId === id) {
      window.requestAnimationFrame(() => {
        const button = this.root.querySelector<HTMLElement>(
          `.card-dropdown [data-action="toggle-card"]`,
        );
        button?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        button?.focus({ preventScroll: true });
      });
    } else {
      this.focusCardTile(id);
    }
  }

  private closeCardDropdown(restoreFocus: boolean): void {
    const id = this.state.openCardId;
    if (id === null) return;
    this.state.openCardId = null;
    this.refreshDeckView();
    if (!restoreFocus) return;
    window.requestAnimationFrame(() => {
      const button = this.root.querySelector<HTMLElement>(
        `.card-tile[data-card-id="${id}"]`,
      );
      button?.focus({ preventScroll: true });
    });
  }

  private toggleCard(id: CardId): void {
    const slot = [...this.state.slot1];
    const existing = slot.indexOf(id);
    const wasReady = this.isDeckReady();

    if (existing >= 0) {
      slot.splice(existing, 1);
    } else if (slot.length < MATCH.deckSize) {
      slot.push(id);
    } else {
      return;
    }

    this.state.slot1 = slot;
    this.persist();
    this.refreshDeckView();
    this.focusCardTile(id);

    const ready = this.isDeckReady();
    if (ready && !wasReady) {
      this.showShellToast('Deck ready.');
    } else if (!ready && wasReady) {
      this.showShellToast(`Deck needs ${MATCH.deckSize} cards.`);
    }
  }

  private clearDeck(): void {
    if (this.state.slot1.length === 0) return;
    this.state.slot1 = [];
    this.state.openCardId = null;
    this.persist();
    this.refreshDeckView();
    window.requestAnimationFrame(() => {
      this.root
        .querySelector<HTMLElement>('#cards-grid .card-tile')
        ?.focus({ preventScroll: true });
    });
    this.showShellToast('Deck cleared.');
  }

  private refreshDeckView(): void {
    this.quickTile = null;
    const ready = this.isDeckReady();
    const count = this.state.slot1.length;

    const slotMain = this.root.querySelector<HTMLButtonElement>('#slot-main');
    if (slotMain) {
      slotMain.classList.toggle('is-ready', ready);
      slotMain.innerHTML = this.slotMainInnerMarkup();
      slotMain.setAttribute('aria-label', this.slot1AriaLabel());
    }

    const deckGrid = this.root.querySelector<HTMLElement>('#deck-grid');
    if (deckGrid) deckGrid.innerHTML = this.deckGridMarkup();

    const cardsGrid = this.root.querySelector<HTMLElement>('#cards-grid');
    if (cardsGrid) cardsGrid.innerHTML = this.collectionMarkup();

    const clearButton = this.root.querySelector<HTMLButtonElement>('[data-action="clear-deck"]');
    if (clearButton) clearButton.disabled = count === 0;
  }

  // ---------------------------------------------------------------------------
  // Modals: card info and "Work in progress" for locked buttons
  // ---------------------------------------------------------------------------

  private showModal(inner: string, focusSelector: string): void {
    const layer = this.root.querySelector<HTMLElement>('#modal-layer');
    if (!layer) return;
    this.modalReturnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    layer.innerHTML = `
      <div class="modal-backdrop" data-action="modal-backdrop">
        ${inner}
      </div>
    `;
    layer.hidden = false;
    this.modalOpen = true;
    window.requestAnimationFrame(() => {
      if (!this.modalOpen) return;
      layer.classList.add('is-visible');
      const target = layer.querySelector<HTMLButtonElement>(focusSelector);
      target?.focus({ preventScroll: true });
    });
  }

  private openWipModal(): void {
    this.showModal(
      `
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-body">
          <button type="button" class="modal-close" data-action="modal-close" aria-label="Close">
            ${icon('close')}
          </button>
          <span class="modal-icon" aria-hidden="true">${icon('lock')}</span>
          <h2 id="modal-title">Work in progress</h2>
          <p id="modal-body">This feature is not ready yet.</p>
          <button type="button" class="btn btn-primary modal-action" data-action="modal-close">
            <span>OK</span>
          </button>
        </div>
      `,
      '.modal-action',
    );
  }

  private openInfoModal(card: CardDefinition): void {
    const inDeck = this.state.slot1.includes(card.id);
    const stats = getCardStatLines(card)
      .map((line) => `<div class="stat-cell"><dt>${line.label}</dt><dd>${line.value}</dd></div>`)
      .join('');
    this.showModal(
      `
        <div class="modal-card modal-card--info" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button type="button" class="modal-close" data-action="modal-close" aria-label="Close">
            ${icon('close')}
          </button>
          <div class="info-hero" style="--card-color:${card.color};--card-ink:${card.ink}">
            ${cardArt(card)}
            <span class="card-face__shade" aria-hidden="true"></span>
            <span class="game-card__cost" aria-hidden="true">${card.cost}</span>
            <span class="game-card__name" id="modal-title">${card.name}</span>
          </div>
          <div class="info-head">
            <span class="type-pill type-pill--${card.type}">${CARD_TYPE_LABEL[card.type]}</span>
          </div>
          <p class="info-desc">${card.description}</p>
          <dl class="stats-grid">
            ${stats}
          </dl>
          <button
            type="button"
            class="btn ${inDeck ? 'btn-danger' : 'btn-primary'} modal-action"
            data-action="modal-toggle-card"
            data-card-id="${card.id}"
          >
            ${icon(inDeck ? 'trash' : 'plus')}
            <span>${inDeck ? 'Remove' : 'Add'}</span>
          </button>
        </div>
      `,
      '.modal-action',
    );
  }

  private closeModal(): void {
    if (!this.modalOpen) return;
    this.modalOpen = false;
    const layer = this.root.querySelector<HTMLElement>('#modal-layer');
    if (layer) {
      layer.classList.remove('is-visible');
      layer.hidden = true;
      layer.innerHTML = '';
    }
    const previous = this.modalReturnFocus;
    this.modalReturnFocus = null;
    if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
  }

  private handleWindowKeyDown(event: KeyboardEvent): void {
    this.keyboardNav = true;
    if (!this.modalOpen) {
      if (event.key === 'Escape' && this.state.openCardId !== null) {
        event.preventDefault();
        this.closeCardDropdown(true);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeModal();
      return;
    }
    if (event.key !== 'Tab') return;

    const layer = this.root.querySelector<HTMLElement>('#modal-layer');
    if (!layer) return;
    const focusable = Array.from(layer.querySelectorAll<HTMLButtonElement>('button')).filter(
      (button) => !button.disabled,
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const inside = active instanceof Node && layer.contains(active);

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

  private showShellToast(message: string): void {
    const toast = this.root.querySelector<HTMLElement>('#shell-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    if (this.shellToastTimer !== null) window.clearTimeout(this.shellToastTimer);
    this.shellToastTimer = window.setTimeout(() => {
      toast.classList.remove('is-visible');
      this.shellToastTimer = null;
    }, 2200);
  }

  // ---------------------------------------------------------------------------
  // Battle lifecycle
  // ---------------------------------------------------------------------------

  private battleCallbacks(): BattleCallbacks {
    return {
      onExit: () => this.exitBattle(),
      onRematch: () => this.rematchBattle(),
    };
  }

  private createBattle(deck: CardId[]): void {
    window.clearTimeout(this.shellToastTimer ?? undefined);
    this.battle?.destroy();
    this.battle = new BattleSession(this.root, deck, this.battleCallbacks());
  }

  private startBattle(): void {
    if (!this.isDeckReady()) {
      this.showShellToast(`Deck needs ${MATCH.deckSize} cards.`);
      return;
    }
    this.createBattle([...this.state.slot1]);
  }

  private rematchBattle(): void {
    if (!isCompleteDeck(this.state.slot1)) {
      this.exitBattle();
      return;
    }
    this.createBattle([...this.state.slot1]);
  }

  private exitBattle(): void {
    this.battle?.destroy();
    this.battle = null;
    this.state.tab = 'battle';
    this.state.modePage = false;
    this.state.openCardId = null;
    this.renderShell();
    window.requestAnimationFrame(() => this.focusActiveTab());
  }
}
