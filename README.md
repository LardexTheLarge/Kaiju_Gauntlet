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

- **Top bar (Battle tab):** three locked areas show the player's **Level**, **Gold** and **Name**. They show a "Work in progress" popup for now.
- **Bottom tabs:** five square tabs sit at the bottom. Left to right: locked, **Deck**, **Battle**, locked, locked, so Battle is in the middle. Locked tabs show a "Work in progress" popup. On the Battle menu the bottom nav sits inside the menu card, so one seamless card background wraps around it.
- **Battle tab:** a raised panel fills the space down to the bottom nav and holds the arena picture, the battle deck and two buttons. The arena picture uses the real in-game arena layout: the 18 × 32 tile field, river, 1 tile wide bridges, 3 × 3 side towers over white road squares, 4 × 4 main towers, four corner rocks and the 90 degree lane roads. **Start Battle** starts a match only when Deck Slot 1 has all 8 cards. **Mode** opens the Game Mode page: **Practice** is selected, and **PvP** and **Ranked PvP** are locked for now.
- **Deck tab:** the Deck panel holds the 8 deck slots, a **Towers** panel under it shows the Side Tower and Main Tower stats (health, damage, hit speed, range, footprint and rules), and the Cards panel lists the cards not in the deck followed by 20 blacked-out locked cards with a `?` name and a `?` Energy cost. Hover a card to see a vertical stat list that follows the mouse pointer. Click a card to open a dropdown that floats over the grid under it, the same width as the card, holding only **Add**/**Remove** and **Info**, without moving the other cards. After a click the hover stats stay hidden until the mouse moves again. Info opens a large full stat card with an X to close and an Add/Remove button. Deck Slots 2–4 are locked.
- **Battle:** the arena is a tall 18 × 32 tile grid, light blue on both halves with dark blue grid lines, unpadded and without rounded edges. The canvas is the same width as the hand and Energy bar. Select a card and click a tile, or drag a hand card to a tile; the card snaps to that tile.
  - Press **1–4** to select the card in that hand slot.
  - **Left-click** the arena to place the selected card on the tile under the cursor. **Right-click** or **Esc** cancels.
  - Or **drag** a hand card with the left mouse button and drop it on the arena to select and place it in one move. Over the arena the dragged card hides.
  - In both modes the same tile placement cursor follows the pointer the whole time, and the legal tiles light up while a card is selected.
- Spells can go anywhere. Units and Decoy Totem go on your own half, or on the enemy half on a side whose side tower is destroyed (both sides when both are down), but only up to 4 tiles from the river. Units and buildings cannot be placed in the river, on a bridge, in a standing tower, on another building or on a corner rock; this rule applies to both the player and the bot. The tiles 1 tile away from a side or main tower (touching the tower's edge) are legal spots; the tile itself must not overlap the tower footprint. While a card is selected, legal tiles glow blue. When the pointer is over a tile where the card cannot go, every unplaceable land tile turns transparent red; the river keeps its normal water color and locked areas have no color otherwise. The card simply cannot be placed in the river.
- Towers: side towers are 3 × 3 tiles and sit 2 tiles from the left and right edges on the lanes, 6 tiles clear of the river (so they cannot shoot onto the bridge); main towers are 4 × 4 tiles and sit 1 tile from the top and bottom edges. Every tower and building is a solid body: units and buildings cannot be placed inside one and cannot be pushed into one; a Rift Toss cast onto a tower drops its unit on the nearest free ground. Tower health bars match the tower width: the player's towers (side and main) show their bar on the bottom edge, and the enemy's towers show their bar on the top edge as seen from the player's side. The main tower shows its health only after one side tower is destroyed. A main tower wakes up and shoots anything in its range when it takes damage from any source (for example a spell) or when a side tower falls; units can target it only after a side tower falls.
- The white lane roads run in straight horizontal and vertical runs with 90 degree turns where the side tower center column meets the main tower center row, and make a 3.5 × 3.5 tile square centered under each side tower. There is no separate brown path. The road is only a suggestion: units head straight for their tower, cross by the nearest useful bridge, and walk around tower footprints and other bodies on the way (fast units run around slow allies). Units can cut straight through a fallen side tower's spot only after that tower is destroyed.
- River: rows 15–16 (2 tiles tall). Bridges: 2 tiles tall and 1 tile wide, at columns 3.5 and 14.5. The four grid corners hold a small rock and cannot hold units or buildings.
- Every unit has a 5.5 tile sight range, locks the first target it sees until that target dies or leaves that range, and keeps to the lane it was placed on unless its target pulls it to the other side. A unit switches target to an enemy unit that is right next to it (almost touching), even when it already locked onto a tower or a farther unit. Decoy Totem is a building card with a 6 tile distraction range: a unit inside that range switches to the totem only when the totem is closer to it than its current target (or the first target it would pick), even past the unit's own sight range. A unit next to a tower does not walk away to a farther totem.
- Units and buildings are solid bodies with mass: a heavy body such as Shellback Brute pushes lighter bodies out of its way, so it can push through a choke point like a bridge. Buildings are heavy bodies too.
- On the battlefield each unit and building shows its card character and a team-colored hit-box ring. Tower text labels are hidden.
- Each card has one color: offense is red, support and building cards are green, units use other colors. Card faces use built-in vector art with the name and cost on top.
- Units, attacks and spells are intentionally slow. Ranges and speeds are shown in tiles on the card info screens.

The UI keeps a phone layout on small screens and widens to a square frame on desktop (up to 860 px wide).

See [PLAN.md](PLAN.md) for the full game plan and the decisions behind the demo.
