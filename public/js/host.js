// Host controls: only on the page opened from the link that `npm start`
// prints. The host can sit on the start screen (or in the lobby), watch
// people join and secretly give any of them extra lives. Players' own
// screens never show the extras (Game.shownLives).
//
// It uses its own WebSocket that watches the game without being a player,
// so the host can also join and play from the same page.

import { LIVES, MAX_LIVES } from '/shared/constants.js';

/** Hearts for small numbers, "♥ 12" for big ones. */
export const hearts = (n) => (n <= 5 ? '♥'.repeat(n) : `♥ ${n}`);

const QUICK = [[LIVES, 'Normal'], [10, '10'], [MAX_LIVES, 'Invincible']];

/** onConfirmed(): called once the server has accepted the host link. */
export function initHost(key, panel, onConfirmed = () => {}) {
  const $ = (sel) => panel.querySelector(sel);
  const list = $('.host-players');
  const status = $('.host-status');
  let ws = null;
  let snap = null;
  let lastKey = '';
  let gaveUp = false;

  function send(obj) {
    if (ws?.readyState === 1) ws.send(JSON.stringify(obj));
  }
  const setLives = (id, lives) => send({ t: 'setLives', id, lives: Math.max(LIVES, Math.min(MAX_LIVES, lives)) });

  function button(text, title, onclick, cls = '', disabled = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.title = title;
    b.className = cls;
    b.disabled = disabled;
    b.onclick = onclick;
    return b;
  }

  function render() {
    const humans = snap ? snap.players.filter((p) => !p.isBot) : [];
    const key = JSON.stringify([snap?.state, humans.map((p) => [p.id, p.name, p.startLives, p.lives, p.inRound])]);
    if (key === lastKey) return; // only rebuild when something shown changed
    lastKey = key;

    if (!humans.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'Nobody has joined yet. This list updates as people join.';
      list.replaceChildren(li);
      return;
    }
    const playing = snap.state === 'countdown' || snap.state === 'playing';
    list.replaceChildren(...humans.map((p) => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = p.color;
      const name = document.createElement('span');
      name.className = 'host-name';
      name.textContent = p.name; // user input: never innerHTML
      const now = document.createElement('span');
      now.className = 'host-now';
      if (playing && p.inRound) now.textContent = p.lives > 0 ? `really ${hearts(p.lives)}` : 'out';
      else if (playing) now.textContent = 'watching';

      const stepper = document.createElement('span');
      stepper.className = 'stepper';
      const value = document.createElement('b');
      value.textContent = `${p.startLives} ${p.startLives === 1 ? 'life' : 'lives'}`;
      stepper.append(
        button('−', 'One fewer life (never below normal)', () => setLives(p.id, p.startLives - 1), '', p.startLives <= LIVES),
        value,
        button('+', 'One more life', () => setLives(p.id, p.startLives + 1)),
      );
      const quick = document.createElement('span');
      quick.className = 'quick';
      for (const [n, label] of QUICK) {
        quick.append(button(label, `${n} lives`, () => setLives(p.id, n), p.startLives === n ? 'on' : ''));
      }
      li.append(sw, name, now, stepper, quick);
      return li;
    }));
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'host', key }));
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.t === 'hostok') {
        onConfirmed();
        status.textContent = 'Others join by opening ' + msg.addresses.join('  or  ');
        status.classList.remove('error');
      } else if (msg.t === 'badkey') {
        gaveUp = true;
        status.textContent = 'This host link is out of date. Use the one shown in the terminal window that is running the game.';
        status.classList.add('error');
      } else if (msg.t === 'snap') {
        snap = msg.snap;
        render();
      }
    };
    ws.onclose = () => {
      if (gaveUp) return;
      status.textContent = 'Lost touch with the game server. Retrying…';
      status.classList.add('error');
      setTimeout(connect, 2000);
    };
  }

  panel.hidden = false;
  render();
  connect();
}
