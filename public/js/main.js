// Client entry point: menus, input, the frame loop and the HUD.

import { World } from './world.js';
import { LocalTransport, NetTransport } from './transports.js';
import * as sfx from './audio.js';
import { Gun } from './gun.js';
import { drawPixelText, drawWreath } from './pixelart.js';
import { initHost, hearts } from './host.js';
import { isTouchDevice, TouchControls } from './touch.js';
import { runSplash } from './splash.js';
import {
  createBody, moveBody, viewDirection, eyePosition, raycastWorld, rayAabb, playerHitBox, hasLineOfSight,
} from '/shared/physics.js';
import { FIRE_INTERVAL, WEAPON_RANGE } from '/shared/constants.js';

const $ = (id) => document.getElementById(id);
const TEST_MODE = new URLSearchParams(location.search).has('test'); // automated tests: always active

// ---------- settings (remembered per browser; storage may be unavailable) ----------
function load(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* ignore */ }
}
$('name').value = load('xs-name', '');
$('sens').value = load('xs-sens', '0.0022');
$('sens').addEventListener('input', () => save('xs-sens', $('sens').value));
$('turn').value = load('xs-turn', '2.4');
$('turn').addEventListener('input', () => save('xs-turn', $('turn').value));
for (const id of ['solo-diff', 'lobby-diff']) {
  $(id).value = load('xs-skill', 'easy');
  $(id).addEventListener('change', () => save('xs-skill', $(id).value));
}
const playerName = () => $('name').value.trim();

// Everyone must pick a real name: not blank, and not the generic "Player"
// (or "Player 2", "player1"...), so the scoreboard says who's who.
function nameProblem(name) {
  if (!name) return 'Type your name first.';
  if (/^player\s*\d*$/i.test(name)) return 'Pick your own name, not "Player".';
  return '';
}
function checkName() {
  const problem = nameProblem(playerName());
  $('name-error').textContent = problem;
  $('name').classList.toggle('invalid', !!problem);
  if (problem) $('name').focus();
  return !problem;
}
$('name').addEventListener('input', () => {
  if ($('name-error').textContent && !nameProblem(playerName())) checkName();
});

// The host can turn solo play off (npm start -- --family-only). The host's
// own page keeps it, once the server has accepted the host link.
let familyOnly = false;
let hostConfirmed = false;
const updateSolo = () => { $('solo-card').hidden = familyOnly && !hostConfirmed; };

// Optional title the host chose (npm start -- --title "..."). Only the
// host's server has one; solo games opened from it show it too.
const config = fetch('/config.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
if (TEST_MODE) { $('splash').remove(); document.body.classList.remove('splashing'); }
else runSplash($('splash'), config.then((c) => c.title || ''));
config.then(({ title, familyOnly: fo }) => {
  familyOnly = !!fo;
  updateSolo();
  if (!title) return;
  for (const el of document.querySelectorAll('.event-title')) {
    const span = document.createElement('span');
    span.textContent = title; // the host's text: never innerHTML
    el.replaceChildren(span);
    el.hidden = false;
  }
  document.title = `${title} · Xmas Shootup`;
  world.setSignText(title);
}).catch(updateSolo);

// The host's page (the link `npm start` prints) also gets the host controls.
const hostKey = new URLSearchParams(location.search).get('host');
if (hostKey) initHost(hostKey, $('host-panel'), () => { hostConfirmed = true; updateSolo(); });

// ---------- world and state ----------
const world = new World($('game'));
const gun = new Gun($('game'));
$('retro').checked = load('xs-retro', '1') === '1';
world.setRetro($('retro').checked);
$('retro').addEventListener('change', () => {
  save('xs-retro', $('retro').checked ? '1' : '0');
  world.setRetro($('retro').checked);
});
let transport = null;
let mode = null; // 'solo' | 'multi'
let soloOpts = null;
let snap = null;
let myInfo = null; // my entry in the latest snapshot
const me = { body: null, yaw: 0, pitch: 0, seq: 0, lastFire: -Infinity, diedAt: 0 };
const keys = new Set();
let mouseFiring = false;
let active = false; // false = paused behind the "press Enter" screen
let lastMouseAim = -Infinity; // when the mouse last moved the view
let turnHeld = 0;
let clock = 0;
let lastCountdown = null;
const flashes = []; // {text, until}
let damageFlash = 0;
let hitFlash = 0;
let streak = 0; // my kills since I last died
const damageMarks = []; // {x, z, born}: where recent hits on me came from
const STREAKS = ['', '', 'Double Jingle!', 'Triple Jingle!', 'Sleigh Ride!', 'Unstoppable Santa!'];

const isActive = () => TEST_MODE || active;
const mouseLocked = () => document.pointerLockElement === world.canvas;
const nameOf = (id) => snap?.players.find((p) => p.id === id)?.name ?? '?';
const colorOf = (id) => snap?.players.find((p) => p.id === id)?.color ?? '#fff';

// ---------- input ----------
// iPads get on-screen controls; everyone else never sees them.
let pausedAt = -Infinity;
const touch = isTouchDevice()
  ? new TouchControls($('touch'), {
    turnSpeed: () => Number($('turn').value),
    onPause: () => { active = false; pausedAt = clock; },
  })
  : null;
document.body.classList.toggle('touch', !!touch);
if (touch) document.addEventListener('gesturestart', (e) => e.preventDefault()); // no pinch-zoom mid-game

// Keyboard-only play is the default; a mouse (pointer lock) is optional.
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'Space', 'Tab',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (transport && GAME_KEYS.has(e.code)) e.preventDefault(); // no page scrolling / button presses
  if (e.code === 'Escape') active = false;
  if (e.code === 'Enter' && transport && !active && !$('click-to-play').hidden) activate(false);
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseFiring = false; });
addEventListener('mousedown', (e) => { if (e.button === 0 && isActive() && mouseLocked()) mouseFiring = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) mouseFiring = false; });
addEventListener('mousemove', (e) => {
  if (!mouseLocked()) return;
  const s = Number($('sens').value);
  me.yaw -= e.movementX * s;
  me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - e.movementY * s));
  lastMouseAim = clock;
});
// Releasing the mouse with Esc pauses, the same as Esc for keyboard players.
document.addEventListener('pointerlockchange', () => { if (!mouseLocked()) active = false; });

/** Start (or resume) playing. withMouse: also capture the mouse for aiming. */
function activate(withMouse) {
  sfx.unlockAudio();
  active = true;
  // A focused button would be "pressed" again by Space, which is the fire key.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (withMouse && !TEST_MODE) {
    const req = world.canvas.requestPointerLock?.();
    if (req && req.catch) req.catch(() => {}); // e.g. relocking too soon after Esc
  }
}

function moveInput() {
  const has = (...c) => c.some((k) => keys.has(k));
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  return {
    forward: clamp((has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0) + (touch?.forward ?? 0)),
    strafe: clamp((has('KeyD') ? 1 : 0) - (has('KeyA') ? 1 : 0) + (touch?.strafe ?? 0)),
    jump: has('KeyE') || !!touch?.jump,
  };
}

/** Arrow-key turning; speeds up the longer the key is held so small taps aim finely. */
function keyboardTurn(dt) {
  const dir = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
  turnHeld = dir ? turnHeld + dt : 0;
  if (!dir) return;
  const speed = Number($('turn').value) * (0.45 + 0.55 * Math.min(turnHeld / 0.35, 1));
  me.yaw += dir * speed * dt;
}

const keyboardAiming = () => clock - lastMouseAim > 3;

// ---------- menus ----------
function show(id, on) { $(id).hidden = !on; }

function startSolo() {
  if (!checkName()) return;
  save('xs-name', playerName());
  soloOpts = { bots: Number($('solo-bots').value), difficulty: $('solo-diff').value };
  setTransport(new LocalTransport(playerName()), 'solo');
  transport.start(soloOpts);
  activate(false);
}

async function joinMulti() {
  if (!checkName()) return;
  save('xs-name', playerName());
  $('join-error').textContent = '';
  try {
    const t = await NetTransport.connect(playerName());
    t.onClose = () => { if (transport === t) { quitToMenu(); $('join-error').textContent = 'Lost connection to the host.'; } };
    setTransport(t, 'multi');
    sfx.unlockAudio();
  } catch (err) {
    $('join-error').textContent = err.message;
  }
}

function setTransport(t, m) {
  transport?.close();
  transport = t;
  mode = m;
  snap = null;
  me.body = null;
  transport.onMessage = onMessage;
  $('feed').replaceChildren();
}

function quitToMenu() {
  const t = transport;
  transport = null;
  mode = null;
  snap = null;
  me.body = null;
  t?.close();
  if (document.pointerLockElement) document.exitPointerLock();
  world.syncPlayers([], null, 0);
}

$('play-solo').onclick = startSolo;
$('join').onclick = joinMulti;
$('again').onclick = () => { transport.start(soloOpts); activate(false); };
$('to-menu').onclick = quitToMenu;
$('quit').onclick = (e) => { e.stopPropagation(); quitToMenu(); };
$('click-to-play').onclick = () => {
  if (clock - pausedAt < 0.4) return; // the tap on the pause button itself
  activate(!touch); // no mouse on an iPad
};
$('lobby-leave').onclick = quitToMenu;
$('lobby-start').onclick = () => {
  transport.start({ bots: Number($('lobby-bots').value), difficulty: $('lobby-diff').value });
  activate(false);
};
$('lobby-url').textContent = location.host.startsWith('localhost')
  ? `this Mac's address (shown in the host's terminal)`
  : `http://${location.host}`;

// ---------- events from the game ----------
function feed(parts, cls) {
  const div = document.createElement('div');
  if (cls) div.className = cls;
  for (const [text, color] of parts) {
    const s = document.createElement('span');
    s.textContent = text; // names are user input: never use innerHTML
    if (color) s.style.color = color;
    div.append(s);
  }
  $('feed').prepend(div);
  while ($('feed').children.length > 6) $('feed').lastChild.remove();
  setTimeout(() => div.remove(), 6000);
}

function flash(text, seconds = 1.5) {
  flashes.push({ text, until: clock + seconds });
}

function onMessage(s, events) {
  snap = s;
  myInfo = s.players.find((p) => p.id === transport.myId) || null;
  const myId = transport.myId;

  for (const e of events) {
    switch (e.type) {
      case 'spawn':
        if (e.id === myId) {
          me.body = createBody(e.x, e.y, e.z);
          me.yaw = e.yaw;
          me.pitch = 0;
          me.seq = e.seq;
          streak = 0;
        }
        break;
      case 'shot':
        if (e.id !== myId) {
          world.addTracer(world.avatarMuzzle(e.id, e.from), e.to, colorOf(e.id), e.hit);
          const d = Math.hypot(e.from[0] - world.camera.position.x, e.from[2] - world.camera.position.z);
          sfx.playShot(Math.max(0.12, 1 - d / 50), Math.min(1, d / 35));
        }
        break;
      case 'hit':
        if (e.id === myId) {
          damageFlash = 1;
          sfx.playHurt();
          world.shake(e.head ? 0.9 : 0.6);
          const by = snap.players.find((p) => p.id === e.by);
          if (by) damageMarks.push({ x: by.x, z: by.z, born: clock });
        }
        if (e.by === myId) {
          hitFlash = 0.15;
          $('hitmarker').classList.remove('kill');
          $('hitmarker').classList.toggle('head', e.head);
          sfx.playHitMarker(e.head);
        }
        break;
      case 'kill':
        feed([[nameOf(e.killer), colorOf(e.killer)], [e.head ? '  ◎ headshot  ' : '  ✕  '], [nameOf(e.victim), colorOf(e.victim)]]);
        {
          const v = snap.players.find((p) => p.id === e.victim);
          if (v && e.victim !== myId) world.knockoutBurst(e.victim, [v.x, v.y, v.z], v.color);
        }
        if (e.victim === myId) { me.diedAt = clock; streak = 0; sfx.playDeath(); }
        if (e.killer === myId) {
          streak++;
          sfx.playKill();
          hitFlash = 0.35;
          $('hitmarker').classList.add('kill');
          const call = STREAKS[Math.min(streak, STREAKS.length - 1)];
          if (call) { sfx.playJingle(streak); flash(`${call}\nYou got ${nameOf(e.victim)}!`, 1.6); }
          else flash(e.head ? `Headshot! You got ${nameOf(e.victim)}!` : `You got ${nameOf(e.victim)}!`, 1.2);
        }
        break;
      case 'eliminated':
        if (e.id !== myId) feed([[nameOf(e.id), colorOf(e.id)], [' is out']], 'sys');
        break;
      case 'go':
        flash('GO!', 0.8);
        sfx.playBeep(true);
        break;
      case 'join':
        if (mode === 'multi' && e.id !== myId) feed([[e.name], [' joined']], 'sys');
        break;
      case 'leave':
        if (mode === 'multi') feed([[e.name], [' left']], 'sys');
        break;
      default:
    }
  }
}

// ---------- shooting ----------
const AIM_CONE = 0.07; // radians either side of the crosshair

/**
 * Doom-style auto-aim for keyboard players, who can't aim up/down or make
 * fine turns: if a visible enemy is roughly in front, the shot goes to their
 * chest. Mouse players aim for themselves (and can still get headshots).
 */
function aimFor(o) {
  if (!keyboardAiming()) return [me.yaw, me.pitch];
  let best = null;
  let bestScore = 1;
  for (const p of snap.players) {
    if (p.id === transport.myId || !p.alive || !p.inRound) continue;
    const target = [p.x, p.y + 1.1, p.z];
    const dx = target[0] - o[0];
    const dz = target[2] - o[2];
    const horiz = Math.hypot(dx, dz);
    if (horiz < 0.3) continue;
    const yaw = Math.atan2(-dx, -dz);
    const off = Math.abs(Math.atan2(Math.sin(yaw - me.yaw), Math.cos(yaw - me.yaw)));
    // Close enemies are wide on screen, so widen the cone for them.
    const score = off / Math.max(AIM_CONE, Math.atan(0.6 / horiz));
    if (score < bestScore && hasLineOfSight(o, target)) {
      bestScore = score;
      best = [yaw, Math.atan2(target[1] - o[1], horiz)];
    }
  }
  return best || [me.yaw, me.pitch];
}

function tryFire() {
  const wantFire = mouseFiring || keys.has('Space') || !!touch?.fire;
  if (!wantFire || !isActive() || !myInfo?.alive || snap?.state !== 'playing' || !me.body) return;
  if (clock - me.lastFire < FIRE_INTERVAL) return;
  me.lastFire = clock;

  const o = eyePosition(me.body);
  const [yaw, pitch] = aimFor(o);
  transport.fire(yaw, pitch);

  // Local effects straight away; the game decides hits and damage.
  const d = viewDirection(yaw, pitch);
  let t = raycastWorld(o, d, WEAPON_RANGE);
  let hitPlayer = false;
  for (const p of snap.players) {
    if (p.id === transport.myId || !p.alive || !p.inRound) continue;
    const hb = playerHitBox(p);
    const tp = rayAabb(o, d, hb.min, hb.max);
    if (tp < t) { t = tp; hitPlayer = true; }
  }
  gun.kick();
  world.addTracer(world.myMuzzle(), o.map((v, i) => v + d[i] * t), myInfo.color, hitPlayer);
  sfx.playShot(1);
}

// ---------- HUD ----------
function setStatus(id, text, color) {
  const c = $(id);
  const key = text + color;
  if (c.dataset.k === key) return;
  c.dataset.k = key;
  drawPixelText(c, text, color);
}

let lastUiKey = '';

/** The host panel sits on the start screen, or in the lobby once the host joins. */
function placeHostPanel(where) {
  const panel = $('host-panel');
  panel.hidden = !where;
  if (where === 'menu' && panel.previousElementSibling !== document.querySelector('#menu .tagline')) {
    document.querySelector('#menu .tagline').after(panel);
  } else if (where === 'lobby' && panel.nextElementSibling !== $('lobby-leave')) {
    $('lobby-leave').before(panel);
  }
}

function renderTable(table, rows) {
  const head = document.createElement('tr');
  for (const h of ['', 'Player', 'Kills', 'Lives']) {
    const th = document.createElement('th');
    th.textContent = h;
    if (h === 'Kills' || h === 'Lives') th.className = 'num';
    head.append(th);
  }
  const trs = rows.map((p, i) => {
    const tr = document.createElement('tr');
    const cells = [
      p.place ? `#${p.place}` : `${i + 1}`,
      p.name + (p.id === transport.myId ? ' (you)' : '') + (p.isBot ? ' 🤖' : ''),
      String(p.kills),
      p.lives > 0 ? hearts(p.lives) : 'out',
    ];
    cells.forEach((c, j) => {
      const td = document.createElement('td');
      td.textContent = c;
      if (j === 1) td.style.color = p.color;
      if (j >= 2) td.className = 'num';
      tr.append(td);
    });
    return tr;
  });
  table.replaceChildren(head, ...trs);
}

function standings() {
  return snap.players.filter((p) => p.inRound).sort((a, b) =>
    (a.place || 99) - (b.place || 99) || b.lives - a.lives || b.kills - a.kills);
}

function updateUi(dt) {
  const state = snap?.state;
  const inGame = !!transport;
  const playingish = state === 'countdown' || state === 'playing';
  const meIn = !!myInfo?.inRound;

  show('menu', !inGame);
  show('lobby', mode === 'multi' && state === 'lobby');
  // Solo results stay up after the game drops back to its lobby state.
  show('results', inGame && (state === 'ended' || (mode === 'solo' && state === 'lobby')));
  show('hud', inGame && (playingish || state === 'ended'));
  show('click-to-play', inGame && playingish && meIn && !isActive());
  touch?.setVisible(inGame && playingish && meIn && isActive());
  show('results-solo', mode === 'solo');
  show('results-multi', mode === 'multi');
  if (hostKey) placeHostPanel(!inGame ? 'menu' : mode === 'multi' && state === 'lobby' ? 'lobby' : null);
  if (transport instanceof LocalTransport) transport.paused = !isActive() && playingish;

  if (!snap) return;

  // Rebuild lists only when something they show has changed.
  const uiKey = JSON.stringify([state, snap.players.map((p) => [p.id, p.name, p.lives, p.kills, p.place])]);
  if (uiKey !== lastUiKey) {
    lastUiKey = uiKey;
    if (mode === 'multi' && state === 'lobby') {
      const lis = snap.players.filter((p) => !p.isBot).map((p) => {
        const li = document.createElement('li');
        const sw = document.createElement('span');
        sw.className = 'swatch';
        sw.style.background = p.color;
        const n = document.createElement('span');
        n.textContent = p.name;
        li.append(sw, n);
        if (p.id === transport.myId) {
          const y = document.createElement('span');
          y.className = 'you';
          y.textContent = '(you)';
          li.append(y);
        }
        return li;
      });
      $('lobby-players').replaceChildren(...lis);
    }
    if (state === 'ended') {
      const w = snap.players.find((p) => p.id === snap.winnerId);
      $('results-title').textContent = !w ? 'Draw!' : w.id === transport.myId ? 'You win! 🏆' : `${w.name} wins!`;
      renderTable($('results-table'), standings());
    }
  }
  if (state === 'ended' && mode === 'multi') {
    $('results-multi').textContent = `Back to the lobby in ${Math.ceil(snap.timer)}…`;
  }

  // Scoreboard (hold Tab)
  const sb = $('scoreboard');
  sb.hidden = !((keys.has('Tab') || touch?.scores) && playingish);
  if (!sb.hidden) {
    let t = sb.querySelector('table');
    if (!t) { t = document.createElement('table'); sb.append(t); }
    renderTable(t, standings());
  }

  // Status bar (only redrawn when a number changes)
  const hp = myInfo?.alive ? myInfo.hp : 0;
  const left = snap.players.filter((p) => p.inRound && p.lives > 0).length;
  const hpColor = hp > 50 ? '#ff4a3d' : hp > 25 ? '#ffb52e' : '#ff2020';
  setStatus('sb-health', `${hp}%`, hpColor);
  setStatus('sb-lives', String(myInfo?.lives ?? 0), '#ff4a3d');
  setStatus('sb-kills', String(myInfo?.kills ?? 0), '#ff4a3d');
  setStatus('sb-left', String(left), '#ff4a3d');
  const emblem = $('sb-emblem');
  if (myInfo && emblem.dataset.c !== myInfo.color) { emblem.dataset.c = myInfo.color; drawWreath(emblem, myInfo.color); }
  show('statusbar', meIn);
  show('crosshair', !!myInfo?.alive);

  // Centre message: countdown, then flashes, then death/spectator info.
  const center = $('center');
  let text = '';
  let big = false;
  if (state === 'countdown') {
    const n = Math.ceil(snap.timer);
    text = String(n);
    big = true;
    if (n !== lastCountdown) { lastCountdown = n; sfx.playBeep(false); }
  } else {
    lastCountdown = null;
    while (flashes.length && flashes[0].until < clock) flashes.shift();
    if (flashes.length) text = flashes[flashes.length - 1].text;
    else if (state === 'playing' && !meIn) text = 'Round in progress. You\'ll join the next one.';
    else if (state === 'playing' && myInfo && !myInfo.alive && myInfo.lives > 0) {
      text = `Respawning in ${Math.ceil(myInfo.respawnIn)}…`;
    } else if (state === 'playing' && myInfo && myInfo.lives === 0) {
      text = `You're out! (#${myInfo.place})\nWatching the rest of the round…`;
    }
  }
  if (center.textContent !== text) {
    center.textContent = text;
    // Countdown numbers, kills and callouts pop in; status lines don't.
    center.classList.remove('pop');
    if (big || flashes.length) { void center.offsetWidth; center.classList.add('pop'); }
  }
  center.classList.toggle('big', big);

  damageFlash = Math.max(0, damageFlash - dt * 2.5);
  // Low health: the red edge throbs like a heartbeat.
  const low = myInfo?.alive && playingish && hp <= 25 ? 0.35 + 0.2 * Math.max(0, Math.sin(clock * 7)) : 0;
  $('vignette').style.opacity = String(Math.max(damageFlash, low));
  updateDamageMarks();
  hitFlash = Math.max(0, hitFlash - dt);
  $('hitmarker').style.opacity = hitFlash > 0 ? '1' : '0';
}

/** Red arcs round the crosshair pointing at whoever just shot me. */
function updateDamageMarks() {
  const ring = $('dmg-ring');
  while (damageMarks.length && (clock - damageMarks[0].born > 1.6 || damageMarks.length > 4)) damageMarks.shift();
  if (!myInfo?.alive || !me.body) damageMarks.length = 0;
  while (ring.children.length < damageMarks.length) ring.append(document.createElement('div'));
  [...ring.children].forEach((el, i) => {
    const m = damageMarks[i];
    el.hidden = !m;
    if (!m) return;
    const yaw = Math.atan2(-(m.x - me.body.x), -(m.z - me.body.z));
    const rel = Math.atan2(Math.sin(yaw - me.yaw), Math.cos(yaw - me.yaw));
    el.style.transform = `rotate(${-rel}rad)`;
    el.style.opacity = String(Math.min(1, 2 * (1 - (clock - m.born) / 1.6)));
  });
}

// ---------- frame loop ----------
let last = performance.now();
let lastMoving = false;
let stepTimer = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clock += dt;

  if (transport) {
    const alive = !!(myInfo?.alive && me.body);
    const touchTurn = touch ? touch.takeTurn(dt) : 0; // drags while dead are dropped
    let moving = false;
    if (alive) {
      if (isActive()) keyboardTurn(dt);
      if (isActive()) me.yaw += touchTurn;
      // Keyboard players can't look up/down, so level the view back out.
      if (keyboardAiming()) me.pitch *= Math.exp(-dt * 4);
      const input = isActive() && snap?.state === 'playing' ? moveInput() : { forward: 0, strafe: 0, jump: false };
      moving = !!(input.forward || input.strafe) && me.body.onGround;
      const wasAirborne = !me.body.onGround;
      const fallSpeed = -me.body.vy;
      moveBody(me.body, input, me.yaw, dt);
      if (wasAirborne && me.body.onGround && fallSpeed > 4) { world.land(fallSpeed); sfx.playStep(1.4); }
      if (moving) {
        stepTimer -= dt;
        if (stepTimer <= 0) { stepTimer = 0.33; sfx.playStep(1); }
      } else stepTimer = 0.1;
      transport.sendState({ x: me.body.x, y: me.body.y, z: me.body.z, yaw: me.yaw, pitch: me.pitch, seq: me.seq });
      tryFire();
    }
    lastMoving = moving;
    transport.update(dt);

    if (snap) world.syncPlayers(snap.players, transport.myId, dt);
    if (myInfo?.alive && me.body) world.setFirstPerson(me.body, me.yaw, me.pitch, moving, dt);
    else if (myInfo?.inRound && me.body && clock - me.diedAt < 3 && snap.state !== 'lobby') {
      world.setDeathCam(me.body, me.yaw, clock - me.diedAt);
    } else world.setOverview(clock);
  } else {
    world.setOverview(clock);
  }

  gun.update(dt, !!(transport && myInfo?.alive && me.body), lastMoving);
  world.updateEffects(dt);
  updateUi(dt);
  world.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Hooks for automated browser tests.
window.__arena = {
  get snap() { return snap; },
  get myId() { return transport?.myId; },
  me,
  keys,
  touch,
  setFiring(v) { mouseFiring = v; },
};
