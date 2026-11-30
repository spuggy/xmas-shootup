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

const PORT = Number(process.env.PORT) || 3000;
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
