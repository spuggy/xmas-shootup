// Xmas Shootup host server: serves the game files and runs one shared Game
// over WebSockets. Start with `npm start` (or double-click start.command).

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Game } from './shared/game.js';
import { TICK_RATE, MAX_PLAYERS, BOT_DIFFICULTY } from './shared/constants.js';

const DEFAULT_PORT = 2512; // 25/12 - Christmas Day

/**
 * Port from the command line (`npm start -- 8080`, `node server.js --port 8080`
 * or `--port=8080`), then the PORT environment variable, then the default.
 */
function choosePort(args) {
  let value;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--port' || a === '-p') value = args[i + 1];
    else if (a.startsWith('--port=')) value = a.slice(7);
    else if (/^\d+$/.test(a)) value = a;
  }
  value ??= process.env.PORT;
  if (value === undefined || value === '') return DEFAULT_PORT;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`"${value}" isn't a valid port. Use a number between 1 and 65535, e.g. npm start -- 8080`);
    process.exit(1);
  }
  return port;
}

const PORT = choosePort(process.argv.slice(2));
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
let nextId = 1;

const wss = new WebSocketServer({ server, maxPayload: 4096 });
// Listen errors (e.g. port in use) are reported by server.on('error') below.
wss.on('error', () => {});
wss.on('connection', (ws) => {
  let id = null;
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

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
  const msg = JSON.stringify({ t: 'snap', snap: game.snapshot(), events: game.drainEvents() });
  for (const ws of sockets.values()) if (ws.readyState === 1) ws.send(msg);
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
  const host = os.hostname().replace(/\.local$/, '');
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
  console.log('\n  Xmas Shootup is running!\n');
  console.log(`  On this Mac:      http://localhost:${PORT}`);
  console.log(`  Everyone else:    http://${host}.local:${PORT}`);
  for (const ip of ips) console.log(`                    http://${ip}:${PORT}`);
  console.log('\n  Press Ctrl+C to stop.\n');
});
