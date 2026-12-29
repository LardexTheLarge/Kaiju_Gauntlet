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

- **Bottom tabs:** six square tabs sit at the bottom. Left to right: locked, **Deck**, **Battle**, locked, locked, locked. Locked tabs show a "Work in progress" popup.
- **Battle tab:** a raised panel holds the arena picture, the battle deck and two buttons. **Start Battle** starts a match only when Deck Slot 1 has all 8 cards. **Mode** opens the Game Mode page: **Practice** is selected, and **PvP** and **Ranked PvP** are locked for now.
- **Deck tab:** the Deck panel holds the 8 deck slots and the Cards panel lists only the cards not in the deck. Hover a card to see a small stat line. Click a card to open a dropdown under it with **Add**/ **Remove** and **Info**. Info opens a full stat card with an X to close and an Add/Remove button. When no cards are left, the Cards panel says "More cards coming soon.". Deck Slots 2–4 are locked.
- **Battle:** the arena is a tall 18 × 32 tile grid. Select a card and click a tile, or drag a hand card to a tile; the card snaps to that tile.
  - Press **1–4** to select the card in that hand slot.
  - **Left-click** the arena to place the selected card on the tile under the cursor. **Right-click** or **Esc** cancels.
  - Or **drag** a hand card with the left mouse button and drop it on the arena to select and place it in one move.
- Spells can go anywhere; units and Decoy Totem go on your own half.
- Each card has one color: offense is red, support is green, units use other colors. Card faces use built-in vector art with the name and cost on top.
- Units, attacks and spells are intentionally slow. Ranges and speeds are shown in tiles on the card info screens.

The UI keeps a phone layout on small screens and widens to a square frame on desktop (up to 860 px wide).

See [PLAN.md](PLAN.md) for the full game plan and the decisions behind the demo.
