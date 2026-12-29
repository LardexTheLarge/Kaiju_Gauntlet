# Kaiju Gauntlet

Playable browser demo of Kaiju Gauntlet: build a deck, defend your towers, and break the enemy main tower. Single-player against the built-in opponent Vex.

## Start in VS Code with Live Server

The game uses TypeScript and Vite, so build it once first. Live Server then serves the built `dist` folder.

1. Open the project folder in VS Code.
2. In the terminal run:

   ```bash
   npm install
   npm run build
   ```

3. Install the **Live Server** extension by Ritwick Dey, if you do not have it yet.
4. Click **Go Live** in the bottom status bar, or right-click `dist/index.html` and choose **Open with Live Server**.
5. Open the URL that Live Server shows (default `http://127.0.0.1:5500/`). The `.vscode/settings.json` in this repo sets the Live Server root to `dist`, so Live Server serves `dist/index.html`. If port 5500 is busy, Live Server picks the next free port.

After you change code, run `npm run build` again, then reload the page.

## Start with the Vite dev server

```bash
npm install
npm run dev
```

Open the URL that Vite prints (default port 3000). The page reloads when you save a file.

```bash
npm run test       # rules tests (Vitest)
npm run typecheck  # TypeScript check
npm run build      # production build (also needed before Live Server)
```

## How to play

- **Battle** is the main tab. **Start Battle** starts a match only when Deck Slot 1 has all 8 cards.
- **Deck** holds the 8 cards and Deck Slot 1. Tap a card to add or remove it. Hover or focus a card to see its details in the bottom panel. Slots 2–4 are locked in the demo.
- In battle:
  - Press **1–4** to select the card in that hand slot.
  - **Left-click** the arena to place the selected card. **Right-click** or **Esc** cancels.
  - Or **drag** a hand card with the left mouse button and drop it on the arena to select and place it in one move.
- Spells can go anywhere; units and Decoy Totem go on your half.
- Each card has one color: offense is red, support is green, units use other colors.

The UI keeps a phone layout on small screens and widens to a square frame on desktop (up to 860 px wide).

See [PLAN.md](PLAN.md) for the full game plan and the decisions behind the demo.
