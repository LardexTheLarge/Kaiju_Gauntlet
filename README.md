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
- **Battle tab:** a raised panel fills the space down to the bottom nav and holds the arena picture, the battle deck and two buttons. The arena picture uses the real in-game arena layout: the 18 × 32 checkerboard field (light blue and slightly darker blue), river, 1.5 tile wide bridges, 3 × 3 side towers over 3.5 × 3.5 tile white plazas, 4 × 4 main towers over 4.5 × 4.5 tile white plazas, 28 rocks (four grid corners, four riverside corners and both rows behind the main towers with 6 tiles open right behind each main tower) and the 90 degree lane roads that leave each main tower on its second tile row. **Start Battle** starts a match only when Deck Slot 1 has all 8 cards. **Mode** opens the Game Mode page: **Practice** is selected, and **PvP** and **Ranked PvP** are locked for now.
- **Deck tab:** every tab and panel scrolls with the mouse wheel, touch or keys, and no scroll bar is shown anywhere in the UI. The Deck panel holds the 8 deck slots, a **Towers** panel under it shows the Side Tower and Main Tower stats (health, damage, hit speed, range, footprint, and only the Awakens rule on the main tower) with a large blue tower badge, and the Cards panel lists the cards not in the deck followed by 20 blacked-out locked cards with a `?` name and a `?` Energy cost. Hover a card to see a vertical stat list that follows the mouse pointer. Click a card to open a dropdown that sits flush under the card with no gap: the touching edges are flat and join with a seamless dark transition, the dropdown is the same width as the card and floats over the grid holding only **Add**/**Remove** and **Info**, without moving the other cards. After a click the hover stats stay hidden until the mouse moves again. Info opens a large full stat card with an X to close, a card type pill colored by type (Unit blue, Offense red, Support green, Building orange) and an Add/Remove button. Deck Slots 2–4 are locked.
- **Battle:** the arena is a tall 18 × 32 checkerboard grid of light blue and slightly darker blue tiles (one square per tile, so there are no visible 4 × 4 chunks), with even thin dark blue grid lines, unpadded and without rounded edges. The canvas is the same width as the hand and Energy bar. The background around the arena and behind the hand and Energy bar is the same light blue checkerboard ground as the arena, with scattered rocks that are for looks only. A rock wall frame separates the playable arena from that outer ground; nothing can be placed on the outer ground. Select a card and click a tile, or drag a hand card to a tile; the card snaps to that tile.
  - Press **1–4** to select the card in that hand slot.
  - **Left-click** the arena to place the selected card on the tile under the cursor. **Right-click** or **Esc** cancels.
  - Or **drag** a hand card with the left mouse button and drop it on the arena to select and place it in one move. Over the arena the dragged card hides.
  - In both modes the same tile placement cursor follows the pointer the whole time, and the legal tiles darken while a unit or building card is selected.
- Spells can go anywhere. Units and Decoy Totem go on your own half, or on the enemy half on a side whose side tower is destroyed (both sides when both are down), but only up to 4 tiles from the river. Units and buildings cannot be placed in the river, on a bridge, in a standing tower, on another building or on a rock; this rule applies to both the player and the bot. The tiles 1 tile away from a side or main tower (touching the tower's edge) are legal spots; the tile itself must not overlap the tower footprint. While a unit or building card is selected, the legal tiles are darkened so the placeable area stands out. When the pointer is over a tile where the card cannot go, every unplaceable land tile turns a darker transparent red; the river keeps its normal water color and locked areas have no color otherwise. An open enemy side only gets one thin blue outline across the open sides, with no blue fill that could look like the river; the bottom of the outline meets the river bank, and when both sides are open there is no line in the middle. The card simply cannot be placed in the river. While you drag Decoy Totem over a legal tile, enemy units it would distract from that tile show a red glow on them and a `!` mark above them; the mark appears only while dragging in range, not before or after the building is placed.
- Towers: side towers are 3 × 3 tiles and sit 2 tiles from the left and right edges on the lanes, 7 tiles clear of the river, with a 6.5 tile range (so they cannot shoot onto the bridge). Their asset edge touches the main tower asset. Main towers are 4 × 4 assets that sit 1 tile from the top and bottom edges; the main tower hit box is 3.5 × 3.5 tiles, so a unit can pass beside the main tower to reach the 6 open tiles behind it. Every tower and building is a solid body: units and buildings cannot be placed inside one and cannot be pushed into one. A unit spawned by a spell (the Rift Toss hatchling) is treated like a unit selected and placed from hand: it appears on the nearest tile that is legal for that unit card to the cast spot (the caster's half, or an open enemy side up to 4 tiles from the river, never on a tower, rock, river or standing building). The spell itself still deals its damage anywhere, and while Rift Toss is selected the tile where its hatchling will appear is marked. Tower health bars match the tower asset width: the player's towers (side and main) show their bar on the bottom edge, and the enemy's towers show their bar on the top edge as seen from the player's side. The main tower shows its health only after one side tower is destroyed. A main tower wakes up and shoots anything in its range when it takes damage from any source (for example a spell) or when a side tower falls; units can target it only after a side tower falls. A tower locks the nearest enemy in its range, with no preference for units over buildings, and keeps that target until it dies, leaves range, or a Decoy Totem closer than its current target pulls the tower onto itself. A tower never switches just because an enemy touches it. When a main tower falls, the losing side's remaining side towers fall with it before the result screen, and their full health counts as tower damage for the winner, so a win with all three towers gives the full 7000 damage. The result screen waits a moment after the main tower falls so the collapsing side towers are seen first. A tower projectile is larger and a little slower than a unit shot, so tower fire is easy to follow.
- The white lane roads run in straight horizontal and vertical runs with 90 degree turns where the side tower center column meets the second tile row from the top edge of each main tower, and paint a full 3.5 × 3.5 tile white plaza centered under each side tower and a full 4.5 × 4.5 tile white plaza centered under each main tower. There is no separate brown path. The plazas stay painted after a tower falls, and the destroyed tower rubble sits inside the plaza so no part of the path looks missing. The road is only a suggestion: units head straight for their tower, cross by the nearest useful bridge, and walk around tower footprints and enemy bodies on the way. Units are not steered around allied units: a unit keeps walking forward and slips past the ally in front with body collision, so allies do not get stuck at choke points like a bridge.
- River: rows 15–16 (2 tiles tall). Bridges: 2 tiles tall and 1.5 tiles wide, at columns 3.5 and 14.5. 28 rocks block tiles for units and buildings: the four grid corners, the four corners next to the river (left and right edge, one on each half), and the rows behind both main towers (row 0 on the enemy side and row 31 on the player side) on columns 0–5 and 12–17. Columns 6–11 stay open, so 6 tiles right behind each main tower can hold a unit.
- Every unit has a 5.5 tile sight range, locks the first target it sees until that target dies or leaves that range (a locked target keeps a small extra reach, so a unit walking around a tower does not lose and re-acquire it every step), and keeps to the lane it was placed on unless its target pulls it to the other side. A melee unit switches target to an enemy unit that is right next to it (almost touching), even when it already locked onto a tower or a farther unit; a ranged unit keeps its first target and only changes it when that target dies, leaves range, or a totem pulls it. Decoy Totem is a building card with a 6 tile distraction range: a unit inside that range switches to the totem only when the totem is closer to it than its current target (or the first target it would pick), even past the unit's own sight range. A unit next to a tower does not walk away to a farther totem.
- Units and buildings are solid bodies with mass: a heavy body such as Shellback Brute pushes lighter bodies out of its way, so it can push through a choke point like a bridge. Allied bodies also slide sideways on contact, so a unit behind an ally slips past it. On a bridge deck a unit is clamped to the bridge edge instead of snapping to the center, so jammed allies do not jump across the deck or swap places. Buildings are heavy bodies too.
- Each unit's hit box is 70% of its asset radius, while the card art keeps its full asset size. Units that touch do not squash or stretch. On every attack the attacking unit lunges toward its target (ranged units kick back a little) and a hit spark shows on the target, so it is easy to see which unit is attacking.
- On the battlefield each unit and building shows its card character and a team-colored hit-box ring. Tower text labels are hidden.
- Each card has one color: offense is red, support and building cards are green, units use other colors. Card faces use built-in vector art with the name and cost on top.
- Units, attacks and spells are intentionally slow. Ranges and speeds are shown in tiles on the card info screens.

The UI keeps a phone layout on small screens and widens to a square frame on desktop (up to 860 px wide).

See [PLAN.md](PLAN.md) for the full game plan and the decisions behind the demo.
