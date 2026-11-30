// Xmas Shootup host server: serves the game files and runs one shared Game
// over WebSockets. Start with `npm start` (or double-click start.command).

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Game } from './shared/game.js';
import { TICK_RATE, MAX_PLAYERS, BOT_DIFFICULTY } from './shared/constants.js';

const DEFAULT_PORT = 2512; // 25/12 - Christmas Day

// Secret for the host controls (giving people extra lives). Only the terminal
// that ran `npm start` sees it, so a player (even one coming in through
// Tailscale Funnel, which looks like localhost to us) can't use them.
const HOST_KEY = crypto.randomBytes(8).toString('hex');
function isHostKey(key) {
  if (typeof key !== 'string') return false;
  const a = Buffer.from(key);
  const b = Buffer.from(HOST_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Start-up options from the command line, then environment variables:
 *   port:  `npm start -- 8080`, `--port 8080` or `--port=8080`, or PORT
 *   title: `npm start -- --title "Spence Family Christmas"`, `--title=...`,
 *          plain text (`npm start -- "Spence Family Christmas"`), or TITLE.
 *          Optional; shown at the top of everyone's screen.
 *   familyOnly: `--family-only` (or FAMILY_ONLY=1) hides solo play from
 *          everyone except the host page, so the only choice is to join.
 */
function parseArgs(args) {
  let port;
  let title;
  let familyOnly = ['1', 'true', 'yes'].includes(String(process.env.FAMILY_ONLY || '').toLowerCase());
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--port' || a === '-p') port = args[++i];
    else if (a.startsWith('--port=')) port = a.slice(7);
    else if (a === '--title' || a === '-t') title = args[++i];
    else if (a.startsWith('--title=')) title = a.slice(8);
    else if (a === '--family-only' || a === '--no-solo') familyOnly = true;
    else if (/^\d+$/.test(a)) port = a;
    else if (!a.startsWith('-')) title = title === undefined ? a : `${title} ${a}`;
  }
  port ??= process.env.PORT;
  title ??= process.env.TITLE;
  return { port: checkPort(port), title: String(title ?? '').trim().slice(0, 60), familyOnly };
}

function checkPort(value) {
  if (value === undefined || value === '') return DEFAULT_PORT;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`"${value}" isn't a valid port. Use a number between 1 and 65535, e.g. npm start -- 8080`);
    process.exit(1);
  }
  return port;
}

const { port: PORT, title: TITLE, familyOnly: FAMILY_ONLY } = parseArgs(process.argv.slice(2));
const ROOT = path.dirname(fileURLToPath(import.meta.url));

// URL prefix -> directory on disk. Nothing outside these is served.
const MOUNTS = [
  ['/shared/', path.join(ROOT, 'shared')],
  ['/vendor/', path.join(ROOT, 'node_modules', 'three', 'build')],
  ['/addons/', path.join(ROOT, 'node_modules', 'three', 'examples', 'jsm')],
  ['/', path.join(ROOT, 'public')],
];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); res.end(); return; }
  if (url === '/config.json') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
    res.end(JSON.stringify({ title: TITLE, familyOnly: FAMILY_ONLY }));
    return;
  }
  for (const [prefix, dir] of MOUNTS) {
    if (!url.startsWith(prefix)) continue;
    let file = path.join(dir, url.slice(prefix.length) || 'index.html');
    if (!file.startsWith(dir + path.sep) && file !== dir) break; // no ../ escapes
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const game = new Game();
const sockets = new Map(); // id -> ws
const hostSockets = new Set(); // host control pages: they watch but don't play
let nextId = 1;

/** Addresses other people can use to reach this machine. */
function shareAddresses() {
  const host = os.hostname().replace(/\.local$/, '');
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
  return [`http://${host}.local:${PORT}`, ...ips.map((ip) => `http://${ip}:${PORT}`)];
}

const wss = new WebSocketServer({ server, maxPayload: 4096 });
// Listen errors (e.g. port in use) are reported by server.on('error') below.
wss.on('error', () => {});
wss.on('connection', (ws) => {
  let id = null;
  let isHost = false;
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.t === 'host' && id === null && !isHost) {
      if (!isHostKey(msg.key)) { ws.send(JSON.stringify({ t: 'badkey' })); ws.close(); return; }
      isHost = true;
      hostSockets.add(ws);
      ws.send(JSON.stringify({ t: 'hostok', addresses: shareAddresses() }));
      return;
    }
    if (isHost) {
      if (msg.t === 'setLives' && typeof msg.id === 'string' && game.setStartLives(msg.id, msg.lives)) {
        const p = game.players.get(msg.id);
        console.log(`Host set ${p.name} to ${p.startLives} lives`);
      }
      return;
    }

    if (msg.t === 'join' && id === null) {
      if (game.humanCount >= MAX_PLAYERS) { ws.send(JSON.stringify({ t: 'full' })); ws.close(); return; }
      id = `p${nextId++}`;
      sockets.set(id, ws);
      const p = game.addPlayer(id, typeof msg.name === 'string' && msg.name.trim() ? msg.name.trim() : `Player ${id.slice(1)}`);
      ws.send(JSON.stringify({ t: 'welcome', id }));
      console.log(`${p.name} joined`);
      return;
    }
    if (id === null) return;

    if (msg.t === 'state') game.setPlayerState(id, msg);
    else if (msg.t === 'fire') game.fire(id, msg.yaw, msg.pitch);
    else if (msg.t === 'start' && game.state === 'lobby') {
      const bots = Number.isInteger(msg.bots) ? Math.max(0, Math.min(6, msg.bots)) : 0;
      const difficulty = BOT_DIFFICULTY[msg.difficulty] ? msg.difficulty : 'normal';
      game.startRound({ bots, difficulty });
    }
  });
  ws.on('close', () => {
    hostSockets.delete(ws);
    if (id === null) return;
    const p = game.players.get(id);
    if (p) console.log(`${p.name} left`);
    sockets.delete(id);
    game.removePlayer(id);
  });
});

// Fixed-rate simulation; every client gets the full snapshot plus the
// events since the last tick (tiny for <= 8 players).
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  game.tick(dt);
  const events = game.drainEvents();
  // Players never see extra lives the host has handed out; only the host does.
  const msg = JSON.stringify({ t: 'snap', snap: game.snapshot(), events });
  for (const ws of sockets.values()) if (ws.readyState === 1) ws.send(msg);
  if (hostSockets.size) {
    const hostMsg = JSON.stringify({ t: 'snap', snap: game.snapshot({ reveal: true }), events });
    for (const ws of hostSockets) if (ws.readyState === 1) ws.send(hostMsg);
  }
}, 1000 / TICK_RATE);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  Port ${PORT} is already in use (is the game already running in another window?).`);
    console.error(`  Pick another one, e.g.:  npm start -- ${PORT + 1}\n`);
  } else if (err.code === 'EACCES') {
    console.error(`\n  Not allowed to use port ${PORT}. Ports below 1024 need admin rights; try e.g. npm start -- 8080\n`);
  } else {
    console.error(err);
  }
  process.exit(1);
});

server.listen(PORT, () => {
  const [first, ...rest] = shareAddresses();
  console.log('\n  Xmas Shootup is running!\n');
  if (TITLE) console.log(`  Title:            ${TITLE}`);
  if (FAMILY_ONLY) console.log('  Solo play:        off (players can only join the family game)');
  if (TITLE || FAMILY_ONLY) console.log('');
  console.log(`  On this Mac:      http://localhost:${PORT}`);
  console.log(`  Everyone else:    ${first}`);
  for (const a of rest) console.log(`                    ${a}`);
  console.log('\n  Host controls (watch people join and give them extra lives).');
  console.log('  Just for you, don\'t share it:');
  console.log(`                    http://localhost:${PORT}/?host=${HOST_KEY}`);
  console.log('\n  Press Ctrl+C to stop.\n');
});
