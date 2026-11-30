# Family Arena

A lightweight first-person arena shooter for the family, played in the browser
on the home Wi-Fi. Last one standing wins, and everyone gets three lives. You
can also play solo against bots.

## Host a game (one Mac)

1. Install Node.js once from https://nodejs.org (the LTS version).
2. Double-click `start.command` (or run `npm install` and then `npm start`).
   If macOS asks whether to allow incoming connections for `node`, click **Allow**.
3. The window shows an address like `http://dads-macbook.local:3000`.

## Join (everyone else)

Open that address in Safari or Chrome, type your name and click **Join family
game**. Anyone in the lobby can press **Start round**, and you can add bots to
fill out the numbers.

## Controls

| | |
|---|---|
| WASD / arrows | Move |
| Mouse | Aim |
| Click (hold) | Shoot |
| Space | Jump |
| Tab | Scores |
| Esc | Release the mouse |

## Development

```
npm install
npm start      # http://localhost:3000
npm test       # game-logic tests
```

`PLAN.md` has the design decisions and roadmap.
