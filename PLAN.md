# Xmas Shootup: plan

A lightweight first-person arena shooter for 2–4 players on the home Wi-Fi,
plus a solo mode against bots. It runs in the browser on any Mac with nothing
to install, except on the one Mac that hosts the game.

## Decisions (from the grilling)

| Topic | Decision |
|---|---|
| Platform | Browser game (Three.js). Safari or Chrome, no install for players |
| Network | Same house, same Wi-Fi |
| Hosting | One Mac runs a tiny Node server; others open `http://<mac-name>.local:2512` |
| Look | Low-poly 3D, true 3D with jumping and height |
| Players | 2–4, teens and adults, no gore |
| Win rule | Last survivor wins; everyone has 3 lives |
| Controls | Keyboard only (arrows turn, WASD move, Space shoots, E jumps) with Doom-style auto-aim; a mouse is optional. Key guide always on screen |
| Weapon | One hitscan blaster: 25 damage to the body, 50 to the head, about 4.5 shots per second, no ammo or pickups |
| Solo | Same arena and rules against 3–5 bots; bots can also fill empty multiplayer slots |
| Arena | One hand-built arena |
| Code | Separate public repo (`xmas-shootup`), kept apart from yo-family |

## Architecture

```
shared/        pure JS game logic, runs in BOTH browser and Node
  constants.js   tuning numbers (speed, damage, lives…)
  arena.js       the map: boxes, spawn points, bot navigation grid
  physics.js     player movement/collision, ray casts
  bot.js         bot AI (see / chase / strafe / shoot, A* pathing)
  game.js        Game: players, damage, lives, respawn, round state, events
server.js      static file server + WebSocket; runs one Game at 30 Hz
public/        the browser client (Three.js renderer, HUD, input, audio)
  js/local.js    LocalTransport: runs Game in the browser for solo play
  js/net.js      NetTransport: talks to server.js for multiplayer
start.command  double-click on the host Mac to install deps and start
```

**One simulation, two transports.** `Game` doesn't care whether it runs in the
browser (solo) or in Node (multiplayer). The client talks to a *transport*
with the same interface either way, so bots and rules behave identically.

**Movement is client-authoritative and hits are server-authoritative.** Each
client simulates its own movement with `shared/physics.js` and sends its
position to the server about 60 times a second, so movement has zero lag. When
a player fires, the server casts the ray against its own copy of the world and
decides hits, damage and kills. Players could cheat by sending fake positions,
which is fine for a family game on home Wi-Fi.

**Rounds:** lobby → 3-second countdown → playing → winner screen → lobby. A
player who joins mid-round watches until the next round.

## Milestones

1. **Solo prototype** *(built now)*: arena, movement, blaster, bots, lives,
   HUD, sounds, win/lose screen.
2. **LAN multiplayer** *(built now)*: Node server, lobby with names, bots to
   fill slots, snapshot sync, remote player smoothing.
3. **Playtest polish**: tune bot difficulty, damage and speed after a family
   test; mouse sensitivity setting; scoreboard (Tab).
4. **Arena polish**: festive retro skin *(done: snow, fairy lights, tree,
   snowmen, presents, pixel-art handgun and status bar)*. Still to do: a
   second ramp to the high ground, and bots that climb to the platform.
5. **Zero-install host (optional)**: package the server as a single Mac
   executable so the host Mac doesn't need Node.

## Hosting on Christmas Day

1. On the host Mac, install Node.js once from nodejs.org (or `brew install node`).
2. Double-click `start.command` (or run `npm start`).
3. The terminal prints the address, for example `http://dads-macbook.local:2512`.
   Everyone opens it in Safari or Chrome, types a name and joins.

## Risks and open questions

- **Bots and the platform:** prototype bots stay on the ground floor. They
  can still shoot up at players on the platform, but they won't climb the
  stairs until milestone 4.
- **Safari pointer lock:** it works, but Safari shows a banner the first time.
  Players click once to capture the mouse and press Esc to release it.
- **Older Macs:** shadows are on by default. If a machine stutters, add a
  "low graphics" toggle.
- **Firewall:** macOS may ask to "allow incoming connections" for `node` the
  first time it runs. Click Allow.
