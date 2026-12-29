import {
  ALL_CARD_IDS,
  CARDS,
  CARD_TYPE_HINT,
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
import { arenaMapSvg, previewHudMarkup } from './ui/illustrations';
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
    return `
      <div class="app-shell" data-tab="${this.state.tab}">
        ${this.railMarkup(count, ready)}
        <main class="main" id="main">
          ${this.state.tab === 'battle' ? this.battleMenuMarkup() : this.decksViewMarkup()}
        </main>
        <div class="shell-toast" id="shell-toast" role="status" aria-live="polite"></div>
        <div class="modal-layer" id="modal-layer" hidden></div>
      </div>
    `;
  }

  private railMarkup(count: number, ready: boolean): string {
    const tab = this.state.tab;
    const deckSub = ready ? 'Deck ready · 8 / 8' : `Deck ${count} / ${MATCH.deckSize}`;
    return `
      <aside class="rail">
        <button type="button" class="brand" data-action="tab" data-tab="battle" aria-label="Kaiju Gauntlet — Battle menu">
          ${logoMark(42)}
          <span class="brand-copy">
            <strong>KAIJU</strong>
            <span>GAUNTLET</span>
          </span>
        </button>

        <nav class="rail-nav" aria-label="Primary">
          <button type="button" class="nav-tab ${tab === 'battle' ? 'is-active' : ''}" data-action="tab" data-tab="battle" ${tab === 'battle' ? 'aria-current="page"' : ''}>
            <span class="nav-icon">${icon('flame')}</span>
            <span class="nav-copy">
              <span class="nav-label">Battle</span>
              <span class="nav-sub">Main menu</span>
            </span>
            <span class="nav-chevron">${icon('chevron-right')}</span>
          </button>
          <button type="button" class="nav-tab ${tab === 'decks' ? 'is-active' : ''}" data-action="tab" data-tab="decks" ${tab === 'decks' ? 'aria-current="page"' : ''}>
            <span class="nav-icon">${icon('cards')}</span>
            <span class="nav-copy">
              <span class="nav-label">Cards &amp; Decks</span>
              <span class="nav-sub" data-nav-sub="decks">${deckSub}</span>
            </span>
            <span class="nav-dot ${ready ? 'is-ready' : ''}" data-nav-dot="decks" aria-hidden="true"></span>
            <span class="nav-chevron">${icon('chevron-right')}</span>
          </button>
        </nav>

        <div class="rail-footer">
          <div class="promise-card">
            <span class="promise-icon">${icon('shield')}</span>
            <span class="promise-copy">
              <strong>Fair to the core.</strong>
              <span>No paid power. No paid levels.</span>
            </span>
          </div>
          <span class="build-tag">DEMO BUILD 0.1</span>
        </div>
      </aside>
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
    const deckClass = ready ? 'is-ready' : count > 0 ? 'is-partial' : 'is-empty';
    const deckStatus = ready
      ? `${icon('check')} Selected for battle`
      : count > 0
        ? `${count} / ${MATCH.deckSize} cards`
        : 'No deck selected';
    const deckCopy = ready
      ? `Deck Slot 1 · ${MATCH.deckSize} of ${MATCH.deckSize} cards. This is your selected battle deck.`
      : count > 0
        ? `Deck Slot 1 · ${MATCH.deckSize - count} more card${MATCH.deckSize - count === 1 ? '' : 's'} needed to finish your battle deck.`
        : 'Deck Slot 1 is empty. Build it with your 8 cards to select it for battle.';

    return `
      <section class="view menu-view" aria-labelledby="menu-title">
        <div class="menu-grid">
          <div class="hero-copy">
            <div class="eyebrow"><span class="eyebrow-line"></span>DEMO ARENA · SOLO MATCH</div>
            <h1 class="hero-title" id="menu-title">
              <span class="hero-title-line">Enter the</span>
              <span class="hero-title-accent">Gauntlet.</span>
            </h1>
            <p class="hero-lede">
              Build your deck. Defend your towers. Break the enemy main tower before time runs out.
            </p>

            <div class="deck-summary ${deckClass}">
              <div class="deck-summary-top">
                <span class="mini-label">YOUR BATTLE DECK</span>
                <span class="status-pill ${ready ? 'is-ready' : count > 0 ? 'is-partial' : 'is-empty'}">${deckStatus}</span>
              </div>
              <div class="deck-summary-main">
                <div class="deck-summary-info">
                  <strong>${ready ? 'Demo Deck' : count > 0 ? 'Unfinished deck' : 'No deck selected'}</strong>
                  <span>${deckCopy}</span>
                </div>
                <div class="deck-pips" aria-hidden="true">${this.deckPipsMarkup()}</div>
              </div>
              <div class="deck-summary-foot">
                <button type="button" class="text-link" data-action="tab" data-tab="decks">
                  ${count > 0 ? 'Edit deck' : 'Build deck'} ${icon('arrow-right')}
                </button>
                <span class="deck-summary-note">Deck Slot 1 is the only slot in the demo.</span>
              </div>
            </div>

            <div class="start-row">
              <button
                type="button"
                class="btn btn-primary btn-start"
                data-action="start-battle"
                ${ready ? '' : 'disabled aria-disabled="true"'}
              >
                <span class="btn-start-main">
                  ${icon(ready ? 'play' : 'lock')}
                  <span>Start Battle</span>
                </span>
                <span class="btn-start-meta">${ready ? `vs ${OPPONENT.shortName}` : 'Deck needed'}</span>
              </button>
              <p class="start-note">
                ${
                  ready
                    ? `<strong>${OPPONENT.name}</strong> is waiting in the arena. Press Start Battle to go straight in.`
                    : 'Finish Deck Slot 1 in <button type="button" class="inline-link" data-action="tab" data-tab="decks">Cards &amp; Decks</button> to unlock battle.'
                }
              </p>
            </div>
          </div>

          <ul class="rules-strip" aria-label="Match rules">
              <li>
                <span class="rule-icon">${icon('clock')}</span>
                <div>
                  <strong>3:00 + 1:00 overtime</strong>
                  <span>2× Energy at 2:00 remaining. 3× Energy in overtime.</span>
                </div>
              </li>
              <li>
                <span class="rule-icon">${icon('target')}</span>
                <div>
                  <strong>Two bridges. Three towers.</strong>
                  <span>Units only cross at the bridges. Break a side tower to expose the main tower.</span>
                </div>
              </li>
              <li>
                <span class="rule-icon">${icon('trophy')}</span>
                <div>
                  <strong>Break the main tower to win.</strong>
                  <span>If overtime ends, the side with the most tower damage wins.</span>
                </div>
              </li>
          </ul>

          <div class="hero-art">
            <div class="hero-art__halo" aria-hidden="true"></div>
            <div class="preview-frame">
              ${arenaMapSvg()}
              ${previewHudMarkup(OPPONENT.name)}
            </div>
            <div class="preview-caption">
              <span class="preview-caption__dot"></span>
              Blue towers are yours. Red towers belong to Vex.
            </div>
          </div>
        </div>
      </section>
    `;
  }

  // ---------------------------------------------------------------------------
  // Cards & Decks tab
  // ---------------------------------------------------------------------------

  private decksViewMarkup(): string {
    const count = this.state.slot1.length;
    const ready = this.isDeckReady();
    const inspected = getCard(this.state.inspectedCardId);
    return `
      <section class="view decks-view" aria-labelledby="decks-title">
        <header class="page-head">
          <div class="page-head__copy">
            <div class="eyebrow"><span class="eyebrow-line"></span>COLLECTION · ALL CARDS LEVEL 1</div>
            <h1 id="decks-title">Cards &amp; <span class="accent-text">Decks.</span></h1>
            <p>Study every card. Add all eight to Deck Slot 1 — it is the only slot you can use in the demo, and it becomes your battle deck.</p>
          </div>
          <div class="page-head__meta">
            <span class="meta-chip">${icon('cards')} 8 cards owned</span>
            <span class="meta-chip meta-chip--soft">${icon('shield')} All cards level 1</span>
          </div>
        </header>

        <div class="deck-slots" role="group" aria-label="Deck slots">
          <button
            type="button"
            class="slot-card slot-main is-selected ${ready ? 'is-ready' : ''}"
            id="slot-main"
            data-action="focus-builder"
            aria-pressed="true"
            aria-label="${this.slot1AriaLabel()}"
          >
            ${this.slotMainInnerMarkup()}
          </button>
          ${[2, 3, 4].map((slot) => this.lockedSlotMarkup(slot)).join('')}
        </div>

        <div class="builder-grid" id="builder">
          <div class="builder-left">
            <section class="panel deck-panel" id="deck-panel" tabindex="-1" aria-labelledby="deck-panel-title">
              <div class="panel-head">
                <div>
                  <h2 id="deck-panel-title">Battle deck</h2>
                  <p>Deck Slot 1 · <span id="deck-helper">${this.deckHelperText()}</span></p>
                </div>
                <div class="panel-head-actions">
                  <span class="count-badge" id="deck-count">${count} / ${MATCH.deckSize}</span>
                  <button type="button" class="text-btn" data-action="clear-deck" ${count === 0 ? 'disabled' : ''}>
                    ${icon('trash')} Clear
                  </button>
                </div>
              </div>
              <div class="deck-grid" id="deck-grid">${this.deckGridMarkup()}</div>
              <p class="panel-footnote">Click a card in this deck to remove it. Changes save automatically.</p>
            </section>

            <section class="panel collection-panel" aria-labelledby="collection-title">
              <div class="panel-head">
                <div>
                  <h2 id="collection-title">Your cards</h2>
                  <p>Click a card to add or remove it. Hover or focus to inspect its stats.</p>
                </div>
                <span class="count-badge" id="collection-count">${count} in deck</span>
              </div>
              <div class="collection-grid">
                ${CARDS.map((card) => this.collectionItemMarkup(card)).join('')}
              </div>
            </section>
          </div>

          <aside class="panel inspector" id="inspector" style="--card-color:${inspected.color}" aria-label="Card details" aria-live="polite">
            ${this.inspectorMarkup(inspected)}
          </aside>
        </div>
      </section>
    `;
  }

  private slot1AriaLabel(): string {
    const count = this.state.slot1.length;
    if (this.isDeckReady()) {
      return 'Deck Slot 1, Demo Deck, 8 of 8 cards, selected for battle. Go to the deck builder.';
    }
    if (count === 0) {
      return 'Deck Slot 1, empty slot with 0 of 8 cards. Go to the deck builder.';
    }
    return `Deck Slot 1, Demo Deck, ${count} of 8 cards, in progress. Go to the deck builder.`;
  }

  private slotMainInnerMarkup(): string {
    const count = this.state.slot1.length;
    const ready = this.isDeckReady();
    const status = ready
      ? `${icon('check')} SELECTED`
      : count > 0
        ? `${count} / ${MATCH.deckSize}`
        : 'EMPTY';
    const title = ready ? 'Battle ready' : count > 0 ? 'Deck in progress' : 'Empty deck';
    const sub = ready
      ? 'Selected for battle'
      : count > 0
        ? `${MATCH.deckSize - count} card${MATCH.deckSize - count === 1 ? '' : 's'} to go`
        : 'Add all 8 cards below';
    return `
      <span class="slot-top">
        <span class="slot-label">SLOT 1 · DEMO DECK</span>
        <span class="slot-status ${ready ? 'is-ready' : ''}">${status}</span>
      </span>
      <span class="slot-main-body">
        <span class="slot-main-copy">
          <strong class="slot-title">${title}</strong>
          <span class="slot-sub">${sub}</span>
        </span>
        <span class="slot-pips" aria-hidden="true">${this.deckPipsMarkup()}</span>
      </span>
      <span class="slot-progress" aria-hidden="true">
        <span style="width:${(count / MATCH.deckSize) * 100}%"></span>
      </span>
    `;
  }

  private lockedSlotMarkup(slot: number): string {
    return `
      <button
        type="button"
        class="slot-card slot-card--locked"
        data-action="locked-slot"
        data-slot="${slot}"
        aria-label="Deck Slot ${slot}, locked in the demo. Open details."
      >
        <span class="slot-top">
          <span class="slot-label">SLOT ${slot}</span>
          <span class="slot-lock">${icon('lock')}</span>
        </span>
        <span class="locked-body">
          <span class="locked-icon">${icon('lock')}</span>
          <span class="locked-copy">
            <strong>Locked</strong>
            <small>Not available in demo</small>
          </span>
        </span>
      </button>
    `;
  }

  private deckHelperText(): string {
    const count = this.state.slot1.length;
    if (count === 0) return 'Empty — add all 8 cards to select it for battle.';
    if (count < MATCH.deckSize) {
      return `${count} of ${MATCH.deckSize} added — add ${MATCH.deckSize - count} more to complete it.`;
    }
    return 'Complete — selected for battle.';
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
          aria-label="Remove ${card.name} from deck"
          title="Click to remove ${card.name}"
        >
          <span class="game-card__name">${card.name}</span>
          <span class="game-card__cost" aria-hidden="true">${card.cost}</span>
          <span class="deck-card__remove" aria-hidden="true">${icon('close')}</span>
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
        aria-label="${action} ${card.name} ${preposition} your deck. ${CARD_TYPE_LABEL[card.type]}, costs ${card.cost} Energy."
      >
        <span class="game-card collection-card" style="--card-color:${card.color};--card-ink:${card.ink}" aria-hidden="true">
          <span class="game-card__name">${card.name}</span>
          <span class="game-card__cost">${card.cost}</span>
        </span>
        <span class="collection-badge" aria-hidden="true">${icon('check')}</span>
      </button>
    `;
  }

  private inspectorMarkup(card: CardDefinition): string {
    const stats = getCardStatLines(card)
      .map(
        (line) =>
          `<div class="stat-cell"><dt>${line.label}</dt><dd>${line.value}</dd></div>`,
      )
      .join('');
    return `
      <span class="inspector-accent" style="--card-color:${card.color}" aria-hidden="true"></span>
      <div class="inspector-head">
        <span class="mini-label">CARD DETAILS</span>
        <span class="type-pill type-pill--${card.type}" style="--card-color:${card.color}">
          <i aria-hidden="true"></i>${CARD_TYPE_LABEL[card.type]}
        </span>
      </div>
      <div class="inspector-title-row">
        <h2 id="inspector-name">${card.name}</h2>
        <span class="inspector-cost" aria-label="Costs ${card.cost} Energy">
          <small>COST</small>
          <strong>${card.cost}</strong>
        </span>
      </div>
      <p class="inspector-sub">${CARD_TYPE_LABEL[card.type]} · ${CARD_TYPE_HINT[card.type]}</p>
      <p class="inspector-desc">${card.description}</p>
      <dl class="stats-grid">
        ${stats}
      </dl>
      <p class="inspector-note">
        <span class="color-dot" style="background:${card.color}"></span>
        Each card keeps this color in your deck and on the battlefield.
      </p>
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
        this.focusBuilder(false);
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
        this.focusBuilder(true);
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
    const tab = this.root.querySelector<HTMLElement>('.nav-tab.is-active');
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

  private focusBuilder(fromModal: boolean): void {
    const scrollAndFocus = (): void => {
      const panel = this.root.querySelector<HTMLElement>('#deck-panel');
      if (!panel) return;
      panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      panel.focus({ preventScroll: true });
      panel.classList.remove('is-flashing');
      void panel.offsetWidth;
      panel.classList.add('is-flashing');
    };
    if (fromModal) window.requestAnimationFrame(scrollAndFocus);
    else scrollAndFocus();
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
      if (slot.length >= MATCH.deckSize) {
        this.showShellToast('Deck Slot 1 is full. Remove a card first.');
        return;
      }
      slot.push(id);
    }

    this.state.slot1 = slot;
    this.state.inspectedCardId = id;
    this.persist();
    this.refreshDeckUi();

    const ready = this.isDeckReady();
    if (ready && !wasReady) {
      this.showShellToast('Deck ready — Deck Slot 1 is selected for battle.');
    } else if (!ready && wasReady) {
      this.showShellToast('Deck incomplete — add all 8 cards to unlock battle again.');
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
        `${inDeck ? 'Remove' : 'Add'} ${card.name} ${inDeck ? 'from' : 'to'} your deck. ${CARD_TYPE_LABEL[card.type]}, costs ${card.cost} Energy.`,
      );
    });

    const deckGrid = this.root.querySelector<HTMLElement>('#deck-grid');
    if (deckGrid) deckGrid.innerHTML = this.deckGridMarkup();

    const deckCount = this.root.querySelector<HTMLElement>('#deck-count');
    if (deckCount) deckCount.textContent = `${count} / ${MATCH.deckSize}`;

    const helper = this.root.querySelector<HTMLElement>('#deck-helper');
    if (helper) helper.textContent = this.deckHelperText();

    const clearButton = this.root.querySelector<HTMLButtonElement>('[data-action="clear-deck"]');
    if (clearButton) clearButton.disabled = count === 0;

    const collectionCount = this.root.querySelector<HTMLElement>('#collection-count');
    if (collectionCount) collectionCount.textContent = `${count} in deck`;

    const navSub = this.root.querySelector<HTMLElement>('[data-nav-sub="decks"]');
    if (navSub) navSub.textContent = ready ? `Deck ready · ${MATCH.deckSize} / ${MATCH.deckSize}` : `Deck ${count} / ${MATCH.deckSize}`;

    const navDot = this.root.querySelector<HTMLElement>('[data-nav-dot="decks"]');
    if (navDot) navDot.classList.toggle('is-ready', ready);

    this.refreshInspector();
    this.refreshInspectHighlights();
  }

  private refreshInspector(): void {
    const inspector = this.root.querySelector<HTMLElement>('#inspector');
    if (!inspector) return;
    const card = getCard(this.state.inspectedCardId);
    inspector.style.setProperty('--card-color', card.color);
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
          <button type="button" class="modal-close" data-action="modal-close" aria-label="Close dialog">
            ${icon('close')}
          </button>
          <span class="modal-icon" aria-hidden="true">${icon('lock')}</span>
          <span class="modal-kicker">DEMO LIMIT</span>
          <h2 id="modal-title">Deck Slot ${slot} is locked</h2>
          <p id="modal-body">
            Deck Slots 2–4 cannot be used in the demo. Deck Slot 1 is the only slot you can use,
            and it is the slot selected for your battle deck. Add all 8 cards there to unlock the arena.
          </p>
          <button type="button" class="btn btn-primary modal-action" data-action="use-slot-1">
            <span>Go to Deck Slot 1</span>
            ${icon('arrow-right')}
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
    }, 2600);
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
      this.showShellToast('Select a complete deck before you start a battle.');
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
