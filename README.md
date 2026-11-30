# Xmas Shootup

A lightweight first-person arena shooter for the family, played in the browser
on the home Wi-Fi. Last one standing wins, and everyone gets three lives. You
can also play solo against bots.

## Host a game (one Mac)

1. Install Node.js once from https://nodejs.org (the LTS version).
2. Double-click `start.command` (or run `npm install` and then `npm start`).
   If macOS asks whether to allow incoming connections for `node`, click **Allow**.
3. The window shows an address like `http://dads-macbook.local:2512`.
   To use a different port, start it with `npm start -- 8080`.

## Join (everyone else)

Open that address in Safari or Chrome, type your name and click **Join family
game**. Anyone in the lobby can press **Start round**, and you can add bots to
fill out the numbers.

## Controls

No mouse needed, and the keys are shown on screen the whole time.

| | |
|---|---|
| W / S or ↑ / ↓ | Move forward / back |
| A / D | Step sideways |
| ← / → | Turn |
| Space (hold) | Shoot |
| E | Jump |
| Tab | Scores |
| Esc / Enter | Pause / resume |

Keyboard players get Doom-style auto-aim: shots lock onto an enemy who is
roughly in front of you. If you have a mouse, click the game to aim with it.

## Development

```
npm install
npm start              # http://localhost:2512 (25/12!)
npm start -- 8080      # use a different port
PORT=8080 npm start    # same thing, via an environment variable
npm test       # game-logic tests
```

`PLAN.md` has the design decisions and roadmap.
