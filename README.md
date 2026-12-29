# Kaiju Gauntlet

Kaiju Gauntlet: a free-to-play real-time multiplayer strategy game for PC.
This repository holds the playable browser demo (single-player vs the built-in opponent Vex).

## Run the demo

```bash
npm install
npm run dev
```

Open the local URL that Vite prints (default port 3000).

```bash
npm run test       # rules tests (Vitest)
npm run typecheck  # TypeScript check
npm run build      # production build
```

## How to play

- **Battle** is the main tab. **Start Battle** starts a match only when Deck Slot 1 has all 8 cards.
- **Cards & Decks** shows every card's description and stats. Hover or focus a card to inspect it;
  click it to add or remove it from Deck Slot 1 (starts empty). Slots 2–4 are locked in the demo.
- In battle, click a card in hand (or press 1–4), then click the arena to play it. Right-click or
  Esc cancels. Spells can go anywhere; units and Decoy Totem go on your half. The next card in the
  cycle stays hidden until it is drawn.
- Each card has one color: offense is red, support is green, units use other colors.

See [PLAN.md](PLAN.md) for the full game plan and the decisions behind the demo.
