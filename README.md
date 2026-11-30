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
   To put your own title on Christmas billboards around the arena (and a sign
   at the top of everyone's screen), add it after `--`:
   `npm start -- --title "Spence Family Christmas 2026"` (works with a port too:
   `npm start -- 8080 --title "..."`). With `start.command`, set it in Terminal
   with `./start.command --title "..."`.
   To stop people wandering off into solo games, add `--family-only`: everyone
   except your host page then only gets **Join family game**, e.g.
   `npm start -- --family-only --title "Spenno Xmas Death Match"`.
4. The window also shows a **Host controls** link (`http://localhost:2512/?host=…`).
   Open it on the host Mac to see who has joined and secretly give anyone extra
   lives (**+**, **10**, or **Invincible** = 99 lives; **−** only goes back
   down to the normal 3). You can stay on the start screen and just watch, or
   join and play from the same page. The link is secret and changes every time
   you start the game, so don't share it.

Extra lives are hidden from the players, including the one who has them: their
hearts count down as normal and then stay on the last one. Extra lives start
from the next round. During a round, anyone still in gets them straight away.
Settings are remembered by name until the game is stopped, so they survive
someone reloading the page.

## Join (everyone else)

Open that address in Safari or Chrome. After the intro (press any key or tap
to skip it), type your name and click **Join family game**. Anyone in the lobby can press **Start round**, and you can add bots to
fill out the numbers.

## Play with family in other homes (Tailscale)

Start the game with `npm start` as usual, then pick one of these.

**Everyone has Tailscale and is on your tailnet** (or you've shared your Mac
with them). You don't run any Tailscale command. Find your address and send it
to them:

```
tailscale ip -4      # e.g. 100.101.102.103  ->  http://100.101.102.103:2512
tailscale status     # your Mac's Tailscale name is on the first line
```

**Players without Tailscale: Tailscale Funnel.** In a second Terminal window,
while `npm start` is running in the first:

```
tailscale funnel --https=8443 2512
```

It prints a public link like `https://your-mac.tail1234.ts.net:8443`. Send the
whole link, including `:8443`. Press **Ctrl+C** to stop sharing when you're
done.

- Port 8443 leaves Tailscale's usual port 443 free for anything else you
  already share. If you get `listener already exists for port 443`, that's
  the reason to use this command.
- Funnel can only use ports 443, 8443 or 10000.
- If you started the game on another port (`npm start -- 8080`), use that
  number instead of 2512.
- **Anyone with the Funnel link can join**, because the game has no passwords.
  Only share it with family, and stop Funnel when you've finished playing.

If Terminal says `command not found: tailscale` (common with the Mac App Store
version), use the full path, e.g.
`/Applications/Tailscale.app/Contents/MacOS/Tailscale funnel --https=8443 2512`,
or turn on the command-line tool in the Tailscale menu-bar app's settings.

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

**On an iPad** the game spots the iPad and shows on-screen controls instead
(Macs never see them):

| | |
|---|---|
| Left thumb, anywhere on the left half | Move and step sideways (joystick) |
| Drag on the right half | Turn |
| FIRE (hold) | Shoot; drag your thumb on it to turn while shooting |
| JUMP | Jump |
| ↻ 180° | Spin round to face behind you |
| ❚❚ / Scores | Pause / hold to see scores |

Hold the iPad sideways. To force the controls on or off on any device, add
`?touch=1` or `?touch=0` to the address.

Keyboard and iPad players get Doom-style auto-aim: shots lock onto an enemy who is
roughly in front of you. If you have a mouse, click the game to aim with it.

## Development

```
npm install
npm start              # http://localhost:2512 (25/12!)
npm start -- 8080      # use a different port
npm start -- --title "Spence Family Christmas"   # optional title on screen
npm start -- --family-only                       # players can't pick solo
PORT=8080 npm start    # same thing, via an environment variable
npm test               # game-logic tests
```

`PLAN.md` has the design decisions and roadmap.
