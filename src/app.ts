import {
  ALL_CARD_IDS,
  CARDS,
  CARD_TYPE_LABEL,
  MATCH,
  OPPONENT,
  getCard,
  getCardStatLines,
  isCardId,
  isCompleteDeck,
  type CardDefinition,
  type CardId,
} from './game/data';
import { BattleSession, type BattleCallbacks } from './ui/battle';
import { arenaMapSvg } from './ui/illustrations';
import { icon, logoMark } from './ui/icons';

type TabId = 'battle' | 'decks';

interface AppState {
  tab: TabId;
  slot1: CardId[];
  inspectedCardId: CardId;
}

const STORAGE_KEY = 'kaiju-gauntlet-demo-v1';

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

  private readonly onRootClick = (event: MouseEvent): void => {
    this.handleRootClick(event);
  };
  private readonly onRootPointerOver = (event: Event): void => {
    this.handleInspectEvent(event);
  };
  private readonly onRootFocusIn = (event: FocusEvent): void => {
    this.handleInspectEvent(event);
  };
  private readonly onWindowKeyDown = (event: KeyboardEvent): void => {
    this.handleWindowKeyDown(event);
  };

  constructor(root: HTMLElement) {
    this.root = root;
    this.state = {
      tab: 'battle',
      slot1: loadSavedDeck(),
      inspectedCardId: ALL_CARD_IDS[0],
    };

    this.root.addEventListener('click', this.onRootClick);
    this.root.addEventListener('pointerover', this.onRootPointerOver);
    this.root.addEventListener('focusin', this.onRootFocusIn);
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
    this.root.innerHTML = this.shellTemplate();
  }

  private shellTemplate(): string {
    const ready = this.isDeckReady();
    const count = this.state.slot1.length;
    const tab = this.state.tab;
    return `
      <div class="app-shell" data-tab="${tab}">
        <header class="app-bar">
          <button type="button" class="brand" data-action="tab" data-tab="battle" aria-label="Kaiju Gauntlet — Battle">
            ${logoMark(30)}
            <span class="brand-name">Kaiju Gauntlet</span>
          </button>
          <nav class="tabs" aria-label="Main">
            <button type="button" class="tab ${tab === 'battle' ? 'is-active' : ''}" data-action="tab" data-tab="battle" ${tab === 'battle' ? 'aria-current="page"' : ''}>Battle</button>
            <button type="button" class="tab ${tab === 'decks' ? 'is-active' : ''}" data-action="tab" data-tab="decks" ${tab === 'decks' ? 'aria-current="page"' : ''}>
              Deck
              <span class="tab-count ${ready ? 'is-ready' : ''}" data-tab-count>${count}/${MATCH.deckSize}</span>
            </button>
          </nav>
        </header>
        <main class="main" id="main">
          ${tab === 'battle' ? this.battleMenuMarkup() : this.decksViewMarkup()}
        </main>
        <div class="shell-toast" id="shell-toast" role="status" aria-live="polite"></div>
        <div class="modal-layer" id="modal-layer" hidden></div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // Battle menu tab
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
    const state = ready ? 'Ready' : `${count}/${MATCH.deckSize}`;
    return `
      <section class="view menu-view" aria-labelledby="menu-title">
        <div class="menu-head">
          <h1 class="menu-title" id="menu-title">Kaiju <span>Gauntlet</span></h1>
          <p class="menu-sub">Solo match · vs ${OPPONENT.shortName}</p>
        </div>

        <div class="menu-art">${arenaMapSvg()}</div>

        <div class="battle-deck ${ready ? 'is-ready' : ''}">
          <div class="battle-deck__row">
            <span class="battle-deck__label">Battle Deck</span>
            <span class="battle-deck__state">${state}</span>
          </div>
          <div class="deck-pips" aria-hidden="true">${this.deckPipsMarkup()}</div>
          <button type="button" class="btn btn-ghost btn-sm" data-action="tab" data-tab="decks">
            ${icon('cards')}
            <span>${ready ? 'Edit Deck' : 'Build Deck'}</span>
          </button>
        </div>

        <button
          type="button"
          class="btn btn-primary btn-start"
          data-action="start-battle"
          ${ready ? '' : 'disabled aria-disabled="true"'}
        >
          ${icon(ready ? 'play' : 'lock')}
          <span>Start Battle</span>
        </button>

        <div class="rule-chips" aria-label="Match rules">
          <span class="chip">${icon('clock')} 3:00 + 1:00</span>
          <span class="chip">${icon('bolt')} 2× at 2:00</span>
          <span class="chip">${icon('bolt')} 3× overtime</span>
          <span class="chip">${icon('target')} Break main tower</span>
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
    const inspected = getCard(this.state.inspectedCardId);
    return `
      <section class="view decks-view" aria-labelledby="decks-title">
        <header class="view-head">
          <h1 id="decks-title">Deck Builder</h1>
          <span class="count-badge" id="deck-count">${count}/${MATCH.deckSize}</span>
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

        <section class="panel" id="deck-panel" tabindex="-1" aria-labelledby="deck-panel-title">
          <div class="panel-head">
            <h2 id="deck-panel-title">Deck Slot 1</h2>
            <button type="button" class="btn-ghost btn-sm" data-action="clear-deck" ${count === 0 ? 'disabled' : ''}>
              ${icon('trash')}
              <span>Clear</span>
            </button>
          </div>
          <div class="deck-grid" id="deck-grid">${this.deckGridMarkup()}</div>
        </section>

        <section class="panel" aria-labelledby="cards-title">
          <div class="panel-head">
            <h2 id="cards-title">Cards</h2>
            <span class="panel-note">Tap to add or remove</span>
          </div>
          <div class="collection-grid">
            ${CARDS.map((card) => this.collectionItemMarkup(card)).join('')}
          </div>
        </section>

        <aside class="inspector" id="inspector" style="--card-color:${inspected.color};--card-ink:${inspected.ink}" aria-label="Card details" aria-live="polite">
          ${this.inspectorMarkup(inspected)}
        </aside>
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
    const count = this.state.slot1.length;
    const ready = this.isDeckReady();
    return `
      <span class="slot-tile__top">
        <span>Slot 1</span>
        <span class="slot-tile__state">${ready ? icon('check') : `${count}/${MATCH.deckSize}`}</span>
      </span>
      <span class="slot-pips" aria-hidden="true">${this.deckPipsMarkup()}</span>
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

  private deckGridMarkup(): string {
    const slots: string[] = [];
    for (let index = 0; index < MATCH.deckSize; index += 1) {
      const cardId = this.state.slot1[index];
      if (!cardId) {
        slots.push(
          `<div class="deck-slot deck-slot--empty" aria-label="Empty deck slot ${index + 1}"><span>${index + 1}</span></div>`,
        );
        continue;
      }
      const card = getCard(cardId);
      const inspected = this.state.inspectedCardId === card.id;
      slots.push(
        `<button
          type="button"
          class="game-card deck-card ${inspected ? 'is-inspected' : ''}"
          data-action="remove-card"
          data-card-id="${card.id}"
          data-inspect-id="${card.id}"
          style="--card-color:${card.color};--card-ink:${card.ink}"
          aria-label="Remove ${card.name} from the deck"
        >
          <span class="deck-card__remove" aria-hidden="true">${icon('close')}</span>
          <span class="game-card__cost" aria-hidden="true">${card.cost}</span>
          <span class="game-card__name">${card.name}</span>
        </button>`,
      );
    }
    return slots.join('');
  }

  private collectionItemMarkup(card: CardDefinition): string {
    const inDeck = this.state.slot1.includes(card.id);
    const inspected = this.state.inspectedCardId === card.id;
    const action = inDeck ? 'Remove' : 'Add';
    const preposition = inDeck ? 'from' : 'to';
    return `
      <button
        type="button"
        class="collection-item ${inDeck ? 'is-in-deck' : ''} ${inspected ? 'is-inspected' : ''}"
        data-action="toggle-card"
        data-card-id="${card.id}"
        data-inspect-id="${card.id}"
        aria-pressed="${inDeck}"
        aria-label="${action} ${card.name} ${preposition} the deck. ${CARD_TYPE_LABEL[card.type]}, costs ${card.cost} Energy."
      >
        <span class="game-card collection-card" style="--card-color:${card.color};--card-ink:${card.ink}" aria-hidden="true">
          <span class="collection-badge">${icon('check')}</span>
          <span class="game-card__cost">${card.cost}</span>
          <span class="game-card__name">${card.name}</span>
        </span>
      </button>
    `;
  }

  private inspectorMarkup(card: CardDefinition): string {
    const stats = getCardStatLines(card)
      .map((line) => `<div class="stat-cell"><dt>${line.label}</dt><dd>${line.value}</dd></div>`)
      .join('');
    return `
      <div class="inspector-head">
        <span class="type-pill">
          <i aria-hidden="true"></i>${CARD_TYPE_LABEL[card.type]}
        </span>
        <h2 id="inspector-name">${card.name}</h2>
        <span class="inspector-cost" aria-label="Costs ${card.cost} Energy">${card.cost}</span>
      </div>
      <p class="inspector-desc">${card.description}</p>
      <dl class="stats-grid">
        ${stats}
      </dl>
    `;
  }

  // ---------------------------------------------------------------------------
  // Interaction handlers
  // ---------------------------------------------------------------------------

  private handleRootClick(event: MouseEvent): void {
    if (this.battle) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const actionElement = target.closest<HTMLElement>('[data-action]');
    if (!actionElement) return;
    const action = actionElement.dataset.action;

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
      case 'toggle-card': {
        const id = actionElement.dataset.cardId;
        if (isCardId(id)) this.toggleCard(id);
        break;
      }
      case 'remove-card': {
        const id = actionElement.dataset.cardId;
        if (isCardId(id)) {
          this.toggleCard(id);
          this.focusCollectionCard(id);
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
      case 'locked-slot': {
        const slot = Number(actionElement.dataset.slot ?? '2');
        this.openLockedModal(slot);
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
      case 'use-slot-1': {
        this.closeModal();
        this.focusBuilder();
        break;
      }
      default:
        break;
    }
  }

  private handleInspectEvent(event: Event): void {
    if (this.battle || this.state.tab !== 'decks') return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const cardElement = target.closest<HTMLElement>('[data-inspect-id]');
    if (!cardElement) return;
    const id = cardElement.dataset.inspectId;
    if (isCardId(id)) this.inspectCard(id);
  }

  private selectTab(tab: TabId): void {
    if (this.battle) return;
    this.closeModal();
    this.state.tab = tab;
    this.renderShell();
    const main = this.root.querySelector<HTMLElement>('#main');
    if (main) main.scrollTop = 0;
    window.requestAnimationFrame(() => this.focusActiveTab());
  }

  private focusActiveTab(): void {
    const tab = this.root.querySelector<HTMLElement>('.tab.is-active');
    tab?.focus({ preventScroll: true });
  }

  private focusCollectionCard(cardId: CardId): void {
    window.requestAnimationFrame(() => {
      const button = this.root.querySelector<HTMLElement>(
        `.collection-item[data-card-id="${cardId}"]`,
      );
      button?.focus({ preventScroll: true });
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

  private inspectCard(id: CardId): void {
    if (this.state.inspectedCardId === id) return;
    this.state.inspectedCardId = id;
    this.refreshInspector();
    this.refreshInspectHighlights();
  }

  private toggleCard(id: CardId): void {
    const slot = [...this.state.slot1];
    const existing = slot.indexOf(id);
    const wasReady = this.isDeckReady();

    if (existing >= 0) {
      slot.splice(existing, 1);
    } else {
      slot.push(id);
    }

    this.state.slot1 = slot;
    this.state.inspectedCardId = id;
    this.persist();
    this.refreshDeckUi();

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
    this.persist();
    this.refreshDeckUi();
    this.showShellToast('Deck cleared.');
    this.focusCollectionCard(ALL_CARD_IDS[0]);
  }

  private refreshDeckUi(): void {
    const count = this.state.slot1.length;
    const ready = this.isDeckReady();

    const slotMain = this.root.querySelector<HTMLButtonElement>('#slot-main');
    if (slotMain) {
      slotMain.classList.toggle('is-ready', ready);
      slotMain.innerHTML = this.slotMainInnerMarkup();
      slotMain.setAttribute('aria-label', this.slot1AriaLabel());
    }

    this.root.querySelectorAll<HTMLButtonElement>('.collection-item').forEach((button) => {
      const id = button.dataset.cardId;
      if (!isCardId(id)) return;
      const card = getCard(id);
      const inDeck = this.state.slot1.includes(id);
      button.classList.toggle('is-in-deck', inDeck);
      button.setAttribute('aria-pressed', String(inDeck));
      button.setAttribute(
        'aria-label',
        `${inDeck ? 'Remove' : 'Add'} ${card.name} ${inDeck ? 'from' : 'to'} the deck. ${CARD_TYPE_LABEL[card.type]}, costs ${card.cost} Energy.`,
      );
    });

    const deckGrid = this.root.querySelector<HTMLElement>('#deck-grid');
    if (deckGrid) deckGrid.innerHTML = this.deckGridMarkup();

    const deckCount = this.root.querySelector<HTMLElement>('#deck-count');
    if (deckCount) deckCount.textContent = `${count}/${MATCH.deckSize}`;

    const clearButton = this.root.querySelector<HTMLButtonElement>('[data-action="clear-deck"]');
    if (clearButton) clearButton.disabled = count === 0;

    const tabCount = this.root.querySelector<HTMLElement>('[data-tab-count]');
    if (tabCount) {
      tabCount.textContent = `${count}/${MATCH.deckSize}`;
      tabCount.classList.toggle('is-ready', ready);
    }

    this.refreshInspector();
    this.refreshInspectHighlights();
  }

  private refreshInspector(): void {
    const inspector = this.root.querySelector<HTMLElement>('#inspector');
    if (!inspector) return;
    const card = getCard(this.state.inspectedCardId);
    inspector.style.setProperty('--card-color', card.color);
    inspector.style.setProperty('--card-ink', card.ink);
    inspector.innerHTML = this.inspectorMarkup(card);
  }

  private refreshInspectHighlights(): void {
    this.root.querySelectorAll<HTMLElement>('[data-inspect-id]').forEach((element) => {
      element.classList.toggle(
        'is-inspected',
        element.dataset.inspectId === this.state.inspectedCardId,
      );
    });
  }

  // ---------------------------------------------------------------------------
  // Locked slot modal
  // ---------------------------------------------------------------------------

  private openLockedModal(slot: number): void {
    const layer = this.root.querySelector<HTMLElement>('#modal-layer');
    if (!layer) return;
    this.modalReturnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    layer.innerHTML = `
      <div class="modal-backdrop" data-action="modal-backdrop">
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-body">
          <button type="button" class="modal-close" data-action="modal-close" aria-label="Close">
            ${icon('close')}
          </button>
          <span class="modal-icon" aria-hidden="true">${icon('lock')}</span>
          <h2 id="modal-title">Slot ${slot} is locked</h2>
          <p id="modal-body">The demo uses Slot 1 only.</p>
          <button type="button" class="btn btn-primary modal-action" data-action="use-slot-1">
            <span>Go to Slot 1</span>
          </button>
        </div>
      </div>
    `;
    layer.hidden = false;
    this.modalOpen = true;
    window.requestAnimationFrame(() => {
      if (!this.modalOpen) return;
      layer.classList.add('is-visible');
      const primary = layer.querySelector<HTMLButtonElement>('[data-action="use-slot-1"]');
      primary?.focus({ preventScroll: true });
    });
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
    if (!this.modalOpen) return;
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
      this.showShellToast('Deck needs 8 cards.');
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
    this.renderShell();
    window.requestAnimationFrame(() => this.focusActiveTab());
  }
}
