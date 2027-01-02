# Kaiju Gauntlet: game plan

This file is the plan for the project. Keep it in the GitHub repo.
Any coding agent that works on the game must read this file first and follow it.
Update this file when a decision changes.

Last update: December 2026. Status: playable browser demo built (single-player vs a built-in opponent).

---

## 1. Goal

Build **Kaiju Gauntlet**: a free-to-play **real-time multiplayer strategy game** for PC
(browser first, Steam later). Kaiju means giant monsters. A gauntlet is a hard trial.

The game must be fun and competitive. It must be **fair**: no player can buy power.
Players can earn card levels and rewards by playing. Money, later, comes only from
optional looks.

The promise to players: **completely free, competitive, honest and fun.**
People will support the game because of this promise and because the gameplay is good.
Gameplay comes first. Prices and shop details come later, before release.

## 2. The genre we compete in

Clash Royale is a mix of four genres:

- **Real-time strategy (RTS):** both players act at the same time.
- **Card game:** each player builds a small deck before the match and draws from it.
- **Tower defense:** each player defends their own towers and attacks the enemy towers.
- **Lane battler:** units walk down lanes toward the towers.

Store tags for this mix: "Real-Time Strategy, Card Game, Tower Defense, PvP".
The closest PC game today is **Minion Masters** (free on Steam). That is our main rival on PC.

Format facts to copy (the format, not the content):

- A match is 1v1 and lasts about 3 to 4 minutes.
- Each player has a small deck (Clash Royale uses 8 cards).
- A resource refills over time and pays for each card played.
- A short overtime decides a draw.

## 3. Our promise

- **No buying power. No paid card levels. No paid card packs.**
- Card levels exist in the full game (see section 4). A player earns them by playing.
  A player can never buy a level, a card, or an advantage with real money.
- All cards and all levels can be earned by playing. No random paid packs.
- Money, later, comes only from cosmetics (skins, emotes, visuals) and maybe a battle pass
  that gives looks only.
- The promise must be true in the code, not only in the marketing.

## 4. Full game plans (not in the demo yet)

These features are part of the full game. Do **not** build them in the demo.

- **Card levels:** a card gains experience when it is used in matches. Higher levels need
  more experience. The player earns a currency by playing and spends it to pay for a level.
  A level also needs a goal (for example, win matches with the card, or finish a story chapter).
  Details (numbers, currency name, amounts, goals) are open.
- **Team-up moves:** when two different cards are on the battlefield at the same time, they
  can do a special move together. The move starts by a button, or by itself when an enemy
  comes near. Wait until the demo is playable and tested before deciding the pairs.
- **Story campaign:** a cool short story played in bot matches. It teaches the game and
  gives rewards (skins, badges, titles) that the player can show to opponents.

## 5. The demo (built scope)

**Engine: Phaser** (see section 7). **Current build: single-player demo against a built-in opponent.**

The full demo is planned as an online friend match for two players on different computers.
For this playable browser build, the match starts straight from the Battle tab with no lobby or
room code. A built-in opponent, **Vex, the Cinder Maw**, takes the second player's seat so one
person can test the full match loop offline. The online friend match stays the next milestone.

1. One arena. Each player has 3 towers: 1 main tower and 2 side towers. Units and spells
   can attack a side tower at any time. The main tower is shielded and can be attacked only
   after at least one side tower falls.
2. **8 cards** (see section 6). Both sides play with all 8 cards. Each card has one unique
   color, kept in the deck builder, the hand and on the battlefield.
3. **All cards are level 1.** Both sides see the same numbers on the same card.
   No card upgrades.
4. **No currency, no card levels, no team-ups, no story, no accounts, no shop** in the demo.
   The built-in opponent is the one addition for offline single-player play.
5. Resource: a bar called **Energy**. It starts at 5, refills over time, up to 10. Each card
   costs Energy, paid when the card is played. Energy earns 1 point every 2.8 seconds in
   regular time, 2× from 2:00 remaining, and 3× during overtime.
6. Match flow: **Battle tab** (main tab on start) shows a raised panel with the arena
   picture, the battle deck and two buttons: **Start Battle** (needs all 8 cards in Deck
   Slot 1) and **Mode**. Mode opens the Game Mode page: **Practice** is selected, while
   **PvP** and **Ranked PvP** are locked for later. The **Deck** tab holds the deck slots,
   a Towers panel and a Cards panel that lists the cards not in the deck followed by 20
   blacked-out locked cards with a `?` name and a `?` Energy cost. The Towers panel under
   the Deck shows the Side Tower and Main Tower stats (health, damage, hit speed, range,
   footprint, and only the Awakens rule on the main tower) with a large blue tower badge.
   Every tab and panel scrolls with the mouse wheel, touch or keys, and no scroll bar is
   shown anywhere in the UI. Slot 1 is the battle deck; Slots 2–4
   are locked. Slot 1 starts empty on first run. Hovering a card shows a vertical stat list
   that follows the mouse pointer; clicking a card opens a dropdown flush under it (no gap,
   flat touching edges, seamless dark transition), the same width as the card, holding only
   **Add/Remove** and **Info** (no name, type or cost). After a click the hover stats stay
   hidden until the mouse moves again. Info opens a modal with full stats, a card type pill
   colored by type (Unit blue, Offense red, Support green, Building orange), an X to close
   and an Add/Remove button. Each card face is filled with simple built-in vector art, plus
   its name and cost. The result screen offers **Rematch** and **Back to Menu**.
   A tutorial will be added later; the old rule chips on the Battle tab were removed.
   UI rules (updated December 2026): keep wording short; the shell looks like a phone app
   on small screens and widens to a square frame (up to 860 px wide) on desktop. Five big
   square tabs sit at the bottom, left to right: locked, **Deck**, **Battle**, locked,
   locked, so Battle is in the middle. A top bar on the Battle tab shows three areas for
   the player's **Level**, **Gold** and **Name**; all three are locked for now. Locked
   tabs, locked slots, locked areas and locked game modes all show a “Work in progress”
   popup. The Battle menu card fills the space down to the bottom nav, and on the menu the
   bottom nav sits inside the menu card so one seamless card background wraps around it.
   The arena picture on the menu uses the real in-game arena layout: 3 × 3 side towers with
   6.5 tile range over 3.5 × 3.5 tile plazas, 4 × 4 main tower assets with a 3.5 × 3.5 tile
   hit box over 4.5 × 4.5 tile plazas, lane roads that leave each main tower on its second
   tile row, rocks on the grid corners, riverside corners and both rows behind the main
   towers (6 tiles open right behind each main tower), and unit hit boxes at 70% of the
   asset radius while the art keeps its full size. On the Deck tab, the
   hover stats are a vertical list that follows the mouse pointer and change with the card
   under it; the card dropdown floats over the grid under the selected card, is the same
   width as the card and does not move other cards; the card info modal is 560 px wide on
   desktop with larger text. Card controls in battle: **1–4** selects a hand card,
   **left-click** on the arena places the selected card, and **left-click drag** from a
   hand card to the arena selects and places it in one move. While the dragged card is
   over the arena it hides. In both modes the same tile placement cursor follows the
   pointer, and the legal tiles darken for unit and building cards. Right-click or Esc
   cancels the selection.
7. Match end: a match ends when either main tower is destroyed, or when overtime ends.
   If overtime ends, the side that dealt the most tower damage wins; equal damage is a draw.
   Regular time is 3:00, overtime is 1:00.
8. The planned online server (home PC first, then Cloudflare: sections 8–9) is not part of
   this local build.

Do **not** build yet: accounts, shops, ranks, clans, seasons, 3D card art, mobile apps,
real-money purchases, story, team-ups, card levels, in-game currency.

## 6. The 8 demo cards (level 1, placeholder numbers)

The owner will design the real cards later. These 8 cards are placeholders so the demo can
be built and tested. The numbers are starting values. **Keep all card numbers in one data
file**, so they are easy to change.

Card types:

- **Unit card:** puts a fighter on the field.
- **Offensive card:** a spell. It does damage at a chosen spot, or drops a unit there.
- **Support card:** a spell that helps friendly units.
- **Building card:** a card that places a building on the field. Every future building card uses this type.

| # | Card | Type | Color | Cost | What it does |
| --- | --- | --- | --- | --- | --- |
| 1 | Ember Hatchling | Unit | Orange `#FF8A4C` | 2 | Fast, small melee fighter. Low health, medium damage. Attacks ground units, buildings and towers. |
| 2 | Ironhide Calf | Unit | Sky blue `#38BDF8` | 3 | Basic all-rounder. Medium health, medium damage, medium speed. Attacks ground units, buildings and towers. |
| 3 | Spore Sniper | Unit | Violet `#A78BFA` | 3 | Ranged attacker. Low health, medium damage, long reach. Attacks ground units, buildings and towers. |
| 4 | Shellback Brute | Unit | Gold `#F5C518` | 4 | Slow tank. High health, low damage. Attacks **towers and buildings only**. Goes to an enemy Decoy Totem when it is inside its sight range. |
| 5 | Meteor Call | Offensive | Red `#D92D3A` | 4 | A meteor falls on a chosen spot after a short delay. Big damage in a small circle. Deals less damage to towers. |
| 6 | Rift Toss | Offensive | Deep red `#B4234F` | 3 | Opens a rift on a chosen spot. Small damage in a small circle, and drops one Ember Hatchling on the nearest legal unit tile to the cast spot. |
| 7 | Mending Spring | Support | Green `#2FBF71` | 3 | Places a healing circle on a chosen spot for a few seconds. Friendly units inside get health back each second. Does not heal towers. |
| 8 | Decoy Totem | Building | Lime green `#A3E635` | 3 | Places a building on your half. It does not attack. It pulls enemy units in its 6 tile distraction range onto itself when the totem is closer than their current target. Medium health, expires after 15 seconds. |

Color rule: offense cards use shades of red, support and building cards use shades of green, and unit
cards use the other colors. Every card also stores its own text color (`ink`) for contrast.
Cards show their built-in art across the card face, with only their name and cost on top,
in the deck builder, the battle hand and the hand drag ghost.

Rules for the support and building cards:

- **Decoy Totem** is a **Building** card. It draws enemy attention and has a **distraction
  range** stat of 6 tiles. An enemy unit inside that range switches to the totem even past
  its own 5.5 tile sight range, but only when the totem is closer to the unit than the
  unit's current target (or the first target it would pick). This includes units that
  attack **towers and buildings only** (like Shellback Brute): a brute less than a tile
  from a tower keeps hitting the tower when the totem is 5 tiles away.
- **Mending Spring** heals only friendly units, not towers. It does not stack on itself.

Rules for spells:

- **Meteor Call** and **Rift Toss** can be placed anywhere on the field. Both players see
  the target circle before the effect lands, so the other player can react.
- Spells can hit towers, but for less damage than units.

Implemented level-1 demo numbers. All of these live in `src/game/data.ts`, not in the
drawing or UI code:

- **Arena grid (updated December 2026):** a tall portrait arena of **18 columns by 32
  rows** (the same tile count as Clash Royale), drawn as arena pixels with `TILE = 32`
  (576 × 1024). All ranges, radii, speeds and tower distances are defined in tiles in
  `src/game/data.ts`, and stat lines show them in tiles. Both halves use a checkerboard
  of light blue and slightly darker blue tiles (one square per tile) with even thin dark
  blue grid lines, so there are no visible 4 × 4 chunks, with no frame or rounded canvas
  edge. The white lane roads (the same path that links the bridges to the main tower) run
  in straight horizontal and vertical runs with **90 degree turns** where the side tower
  center column meets the second tile row from the top edge of each main tower, and paint
  a **full 3.5 × 3.5 tile white plaza centered under each side tower** and a **full
  4.5 × 4.5 tile white plaza centered under each main tower**. There is no separate brown
  or wooden path. The plazas stay painted after a tower falls and the rubble sits inside
  them, so no part of the path looks missing. River: rows 15–16 (**2 tiles tall**).
  Bridges: columns 3.5 and 14.5 (far apart), each **2 tiles tall and 1.5 tiles wide**,
  spanning the river exactly. 28 tiles hold a small rock and are blocked for units and
  buildings: the four grid corners, the four riverside corners (left and right edge, rows
  14 and 17), and both back rows behind the main towers (row 0 on the enemy side and row
  31 on the player side) on columns 0–5 and 12–17, so only the 6 centre tiles (columns
  6–11) right behind each main tower stay open. Side towers are **3 × 3 tiles**, line up
  with the bridges at columns 3.5 and 14.5 and stay **2 tiles from the left and right
  edges** (columns 2–4 and 13–15); they sit on rows 5–7 (enemy) and 24–26 (player): **7
  tiles clear of the river** so their **6.5 tile range** cannot reach the bridge, and
  their asset edge touches the main tower. Main tower assets are **4 × 4 tiles** on
  column 9, rows 1–4 (enemy) and 27–30 (player), **1 tile from the top and bottom
  edges**; the main tower hit box is **3.5 × 3.5 tiles** so a unit can pass beside it to
  the open tiles behind it. Player towers are blue, enemy towers are red.
  Tower text labels and the shielded label are gone. Tower health bars match the tower
  width: the player's towers (side and main) sit on the tower's bottom edge, and the
  enemy's towers (side and main) sit on the tower's top edge as seen from the player's
  side; the bar number overlaps the bar's bottom edge. The main tower shows its health
  only after one side tower is destroyed. Placement snaps to the center of the tile under
  the cursor, and the legal tiles darken while a unit or building card is selected.
  Unplaceable tiles turn a darker transparent red only while the pointer is over a tile
  where the card cannot go, and the river keeps its normal water color; locked areas have
  no color otherwise. Open enemy sides are marked with one thin blue outline across the open sides
  only, with no blue fill that could look like the river; the outline meets the river bank
  at the bottom and has no line in the middle when both sides are open. The canvas is the
  same width as the hand and Energy bar. The background around the arena and behind the
  hand and Energy bar is the same light blue checkerboard ground as the arena, with
  scattered visual-only rocks, and a rock wall frame separates the playable arena from
  that outer ground; nothing can be placed on the outer ground. The timer is large and
  has no background box.
- **Pacing (updated December 2026):** unit names, spell names, health and damage stay the
  same, but movement, attack speed and tower attack speed are much slower. Energy gain is
  unchanged.
- **Towers:** side tower 2000 health, 58 damage, 1.6 s hit speed, 6.5 tile range, 3 × 3
  tile body; main tower 3000 health, 42 damage, 2 s hit speed, 6 tile range, 4 × 4 tile
  asset with a 3.5 × 3.5 tile hit box. Side towers do more damage. Every tower is a solid body: units and buildings
  cannot be placed in its footprint and cannot be pushed into it. Placement checks the
  tile: a tile that does not overlap a standing tower footprint is legal, so the tiles
  exactly 1 tile away from a side or main tower can hold units and buildings (the body
  is pushed clear of the tower on spawn). Units (and the built-in opponent)
  can target the main tower only after at least one side tower falls, but spells can
  damage it at any time. A main tower that takes damage from any source wakes up and
  shoots anything in its range; it also wakes when a side tower falls. A tower locks the
  nearest enemy in its range (unit or building, with no preference) and keeps it until it
  dies, leaves range, or a closer Decoy Totem pulls the tower onto itself. A tower never
  switches just because an enemy unit touches it. When a main tower falls, the losing
  side's remaining side towers fall with it before the result screen, and their full
  health counts as tower damage for the winner, so a win with all three towers gives the
  full 7000 damage; the result screen waits a moment so the collapsing side towers are
  seen first. A tower projectile is larger and slightly slower than a unit shot so it is
  easy to follow.
- **Units:** every unit has a **5.5 tile sight range** from its center. Each unit's hit
  box (body) radius is 70% of its asset radius, while the card art keeps its full asset
  size. Units that touch do not squash or stretch; there is no squish effect in the
  movement or drawing logic.
  Ember Hatchling
  420 HP / 72 damage / 1.35 s hit speed / 1.7 tiles per second; Ironhide Calf 860 HP /
  96 damage / 1.7 s / 1.1 tiles per second; Spore Sniper 390 HP / 88 damage / 2 s with a
  3.25 tile ranged attack / 0.95 tiles per second; Shellback Brute 1900 HP / 115 damage /
  2.6 s / 0.6 tiles per second, attacks towers and buildings only. On the battlefield each
  unit and building is drawn with its card character and a team-colored hit-box ring.
  Units and buildings are solid bodies with **mass** (Ember Hatchling 1, Spore Sniper
  1.2, Ironhide Calf 2.2, Shellback Brute 7, Decoy Totem 60): in a collision the lighter
  body moves more, so the heavy Shellback Brute can push lighter bodies out of a choke
  point such as a bridge.
- **Offense spells:** Meteor Call 540 damage, 2.5 tile radius, 35% damage to towers, 1.4 s
  delay. Rift Toss 130 damage, 2 tile radius, 50% damage to towers, 0.8 s delay, and spawns
  one Ember Hatchling on the nearest legal unit tile to the cast spot, using the same rule
  as a unit played from hand. Both show a telegraph on the target spot first and can
  be placed anywhere in the arena. While Rift Toss is selected, the tile where its
  hatchling will appear is marked on the field.
- **Decoy Totem:** a **Building** card. 720 health, 15 s lifetime, **6 tile distraction
  range** (the range in which it pulls enemy units onto itself when the totem is closer
  than their current target), cannot attack. Must be placed on the caster's half of the
  arena unless an enemy side is open.
- **Support spell:** Mending Spring heals 85 health per second for 6 s in a 3 tile circle.
  It heals friendly units only, does not heal towers, does not stack, and can be placed
  anywhere in the arena.
- **Placement and lanes:** units and buildings must be placed on the caster's half, or on
  the opponent's half on a side whose side tower is destroyed (both sides when both side
  towers are destroyed), but only within **4 tiles of the river**; the area near the main
  tower stays locked. Units and buildings cannot be placed in the river, on a bridge, in
  a standing tower or another building, or on a rock. This holds for the player and
  for the bot. A unit spawned by a spell (the Rift Toss hatchling) is treated like a unit
  selected and placed from hand: it appears on the nearest tile that is legal for that
  unit card to the cast spot, so it never lands on a tower or in the enemy half unless
  that side is open. The spell itself still deals its damage anywhere. There are only two bridges, one on the left and one on the right (2 tiles tall,
  1.5 tiles wide); units cross the river only at those bridges. A unit keeps to the lane it
  was placed on and only moves to the other lane when its target is there (an enemy unit
  inside its sight range, or a building a building-only unit targets). A unit locks onto
  the first thing it sees inside its sight range and keeps that target until the target
  dies, leaves sight range, or (for the main tower) is no longer attackable. A locked
  target keeps a small extra reach (half a tile) before it is dropped, so a unit walking
  around a tower does not lose and re-acquire the same target every step at the edge of
  its sight range. A melee enemy unit that is right next to a unit (body gap of 0.75 tile
  or less) pulls that unit's target onto itself, even when the unit is locked on a tower
  or a farther unit. Ranged units keep their first target and only change it when the
  target dies, leaves range, or a Decoy Totem pulls them. A Decoy Totem changes a unit's
  target only when the totem is closer to the unit than the current target (or the first
  target it would pick), so a unit next to a tower does not leave for a farther totem.
  While a building card is dragged over a legal tile, enemy units a building there would
  distract show a red glow on them with a `!` mark above them; the mark shows only while
  dragging in range, not before or after the building is placed. The lane road is only a suggestion: a unit with nothing in
  sight heads straight for its next tower (its lane tower while it stands, otherwise the
  nearest targetable tower, so a unit in a newly opened area goes to the nearer remaining
  side tower before the main tower) and crosses by the bridge that keeps its walk short;
  it does not walk road corners like a robot. Steering turns a unit around standing tower
  footprints by aiming for the nearer visible corner, and around enemy bodies by heading
  for a point beside and past the body on the shorter side. Allied bodies are never
  steered around: a unit keeps walking forward and slips past the ally in front with body
  collision (allied bodies also slide sideways on contact), so two allies do not get stuck
  at a choke point such as a bridge. On a bridge deck a unit is clamped to the bridge edge,
  never snapped to the center, so jammed allies do not jump across the deck or swap places.
  Detours that would need water or the arena edge are
  skipped, so a heavy unit in a choke point pushes through. Units can pass a fallen side
  tower's spot because its full path plaza stays painted. A unit placed on a tile
  touching a tower slides around that tower instead of stalling. Units and buildings
  cannot be placed on a standing tower tile, another building or a rock.
- **Energy:** starts at 5, max 10, 1 point every 2.8 s. It earns 2× from 2:00 remaining and
  3× during overtime. The bar has 10 light-blue segments and a decimal number on the left.
- **Match:** 3:00 regular time + 1:00 overtime. Destroying the enemy main tower wins and
  collapses the loser's remaining side towers, whose full health counts for the winner's
  tower damage (up to 7000). The result screen waits a moment after the main tower falls so
  the collapsing side towers are seen first. When overtime ends, the side with more tower
  damage wins; equal damage is a draw.
- **Deck and hand:** each match opens with 4 random cards in hand and the other 4 in a hidden
  cycle. Playing a card sends it to the back of the hidden cycle and draws the front card
  into hand. Hand and cycle always hold 4 + 4 distinct cards (all 8 cards), and the cycle
  order is never shown until a card enters the hand.
- **Opponent:** Vex, the Cinder Maw, uses a built-in heuristic opponent (`src/game/bot.ts`)
  that sees only its own hand, Energy and cycle, so it plays by the same rules as the player.

## 7. Platform and tools

**Browser game first.** A browser game needs no download, no store fee and no approval.
The same code can later go into a Steam wrapper (for example Electron or Tauri).

- **Client engine: Phaser (decided).** It is a 2D game engine for browser games. It is
  faster to build with and easier to learn. The match is seen from above, so 2D is enough.
- **Server:** Cloudflare Workers + Durable Objects. One room per match. It speaks over
  WebSockets (a live two-way connection). It sleeps when no one plays, so idle time is free.
- **Keep game rules separate from drawing code.** Cards, Energy, towers, spells and win
  rules live in plain code. Phaser only draws the field and reads the player's input.
  In this build: numbers live in `src/game/data.ts`; rules live in `src/game/engine.ts`,
  `src/game/pathing.ts`, `src/game/rng.ts` and `src/game/bot.ts`; Phaser drawing lives in
  `src/ui/arena-scene.ts`; the menu, deck builder and battle HUD live in `src/app.ts`,
  `src/ui/battle.ts`, `src/ui/illustrations.ts` and `src/styles.css`. Unit tests are in
  `src/game/engine.test.ts`. Stack: Vite, TypeScript, Phaser 4, Vitest. The build uses
  relative asset paths (`base: './'`), so `dist/index.html` also runs from VS Code Live
  Server (see `README.md`).
- **Useful repos:**
  - `marginsystems/threejs-game-rendering`: skills for making a three.js browser game look good.
    Not needed for the demo. Use it later only if we move to 3D.
  - `gamedev-skills/awesome-gamedev-agent-skills`: 82 skills for the whole job: build, test,
    art, publish to itch.io, publish to Steam. Start with its `router` skill and its `game-loop` skill.

### Why Phaser, and not three.js

| | three.js | Phaser |
| --- | --- | --- |
| What it is | A 3D graphics library (draws 3D scenes, not a full game engine) | A 2D game engine (built for 2D games) |
| View | 3D. Good for big monsters with real depth and camera moves | 2D. Top-down view, flat pictures and animation |
| Built-in game tools | Few. You add your own tools for input, sound, scenes, physics, UI | Many. Sprites, animation, input, sound, scenes, physics and UI are ready |
| Speed to a first playable match | Slower | Faster |

The demo uses **Phaser**. We can move to three.js later if 3D kaiju visuals become a key
part of how the game looks.

## 8. Hosting options

| Option | Cost | Good for | Weak point |
| --- | --- | --- | --- |
| Cloudflare Workers + Durable Objects | Free plan: 100,000 requests and 13,000 GB-seconds a day | First choice for public players. Real 1v1 matches, world-wide, no server to keep on | Code must run on Cloudflare. Free limits end when the game grows |
| Home PC as server (see section 9) | $0, but the PC must stay on | Playtests with 1 friend, early demos | Your home network and IP are exposed. Not for many players |
| Render free tier | Free | Web pages and a database | Free apps go to sleep after a short time and wake slowly. Bad for live matches |
| Colyseus (open-source game server kit) | Free to run yourself; hosted from $15 a month | Later, when Cloudflare limits are reached | You must manage servers |

Website hosting: Cloudflare Pages or itch.io. Both are free for a browser game.

Be realistic: free hosting works for playtests and early players. With many players at
the same time, hosting will cost something. Cloudflare's paid plan is cheap to start.

## 9. Can my own PC be the server for one friend 1 to 5 miles away?

**Yes.** At 1 to 5 miles, network delay is small (about 5 to 20 ms). The distance is not the problem.
The problem is that your friend is on a different network, so their computer cannot see yours.
You must open a way in. There are four ways, from safest to most open:

1. **Same Wi-Fi (no setup).** Both players on your home network use your PC's local address.
   Use this for the first test only.
2. **A private virtual network (easiest for a friend).** Tools: Tailscale, ZeroTier, or Radmin VPN.
   Both computers join the same private group. Your friend gets a private address for your PC.
   No router change and no public IP. The connection is encrypted and not public.
   **This is the recommended way for a friend 1 to 5 miles away.**
   Free plan limits (checked December 2026):
   - Tailscale Personal: free for up to 6 users. You install it on your PC and share only that PC.
   - ZeroTier Personal: free for 10 devices on 1 network.
   - Both free plans are for **personal, non-commercial use**. When the game sells anything,
     move the server to Cloudflare or buy a paid plan.
3. **A tunnel (no router change).** Tools: Cloudflare Tunnel, ngrok, or playit.gg.
   Your PC runs a small program that makes a public address that points to your PC.
   - Cloudflare Tunnel: free, good for a web page or browser game on a domain you own.
   - ngrok: free plan gives 1 GB of data a month and 20,000 web requests. A game server
     on a plain TCP port needs a payment method on file.
   - playit.gg: made for game servers. Free plan gives 4 ports, but traffic goes through a
     far data center, which can add delay.
   The address is public, so add a password or room code.
4. **Port forwarding (fastest, most open).** You open one port on your home router and send it
   to your PC's local address. Your friend connects to your home's public IP address.
   Risks:
   - Your home IP address is visible.
   - Many home internet plans share public IP addresses with other homes (this is called CGNAT).
     On such a plan, port forwarding does not work. Ask your internet provider.
   - Your home IP address can change.
   - An open port is a door into your network. Open only the game port and use a password.
   If the router allows it, only open the port while you play.

What your PC needs to be a server:

- The PC stays on and the game server program keeps running during the match.
- Enough **upload speed** for the players. A card game sends very small data, so almost any
  home connection is enough for 1 or 2 players. Video streams would need much more.
- The game server program (for example a small Node.js server, or a local Cloudflare dev server).
- A simple lobby: host makes a room code, friend types the code.
- A firewall rule on your PC that allows the game server program.
- For Tailscale or ZeroTier: the tool installed on your PC and on your friend's computer.
  For a browser game, your friend only needs the link and the tool, not a download of the game.

Limits of a home server:

- Only good for playtests and a few friends. Not for public launch.
- Your home internet and your PC must be reliable. If your PC restarts, the match is lost.
- Never put personal files on the same open port. Run only the game server.

Plan: use a home PC for friend playtests (option 2), and use Cloudflare for public players.
Both run the **same game server code**, so the switch is easy.

## 10. Getting to Steam

Steam facts:

- **$100 per game**, paid once. You get it back after the game earns $1,000.
- Allow about **3 to 4 weeks** for signing, tax and bank checks before release.
- A public **"Coming Soon" page is needed at least 2 weeks before launch**.
  Put it up 6 to 12 months early, so players can add the game to their **wishlist**.
  Steam sends wishlist players an email when the game launches or goes on sale.
- **Steam Next Fest:** a free demo event with many players. Each game can join only once.
  Join it when the demo is strong.
- A free demo and a free-to-play base game fit our promise well.

Getting attention before Steam:

1. Put the browser demo on itch.io and share the link.
2. Short clips on TikTok and YouTube: one match, one big play, 15 to 30 seconds.
3. A Discord server for testers and feedback.
4. Send the demo to small streamers who play card games or Clash Royale.
5. Post in Clash Royale communities about a fair, no pay-to-win alternative. Be honest and polite.
6. Then open the Steam "Coming Soon" page and send all traffic there.

## 11. Rules we must follow

- Do not copy Clash Royale's name, characters, art, sounds or logos. Copy the format, not the content.
- Do not use the words "Clash" or "Royale" in the game name. The name is **Kaiju Gauntlet**.
  Check that the name is free to use before the Steam page (trademark and name search).
- Keep the fair-play promise in the code: no real-money purchase can give power or card levels.
- Card levels and in-game currency, in the full game, are earned only by playing.
- All card numbers live in one data file. No card number is hard-coded in the drawing code.
- Both players in a match have the same card levels. In the demo, all cards are level 1.

## 12. Open questions (decide later)

1. Card level details for the full game: experience numbers, currency name, currency
   amounts, and the goal for each level.
2. Team-ups: which pairs, and which ones use a button or trigger by themselves.
   Wait until the demo is tested.
3. Bot: how strong it should be. The current demo includes a built-in opponent (Vex) for
   single-player play; difficulty tuning is still open.
4. Story: the world, the player, the enemy, and the rewards (skins, badges, titles).
5. What cosmetic items we will sell, and at what price? (Later, before release.)
6. The owner's own card set to replace these 8 placeholder cards.

## 13. First steps (in order)

1. **Done in this build:** core match loop in Phaser on one PC, no network, with the 8 demo
   cards, a deck builder and a single-player match against the built-in opponent Vex.
2. Add the game server and a friend match with a room code on the same Wi-Fi. This replaces
   the built-in opponent for two-player play.
3. Test a friend match 1 to 5 miles away with a private virtual network (Tailscale or ZeroTier).
4. Playtest the 8 cards. Change the numbers. Fix what is not fun.
5. Put the same server on Cloudflare and publish the browser demo on itch.io.
6. Then add the next feature the owner picks (team-ups, levels, or story).
