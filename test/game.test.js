import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBody, moveBody, raycastWorld, viewDirection } from '../shared/physics.js';
import { findPath } from '../shared/bot.js';
import { Game } from '../shared/game.js';

const still = { forward: 0, strafe: 0, jump: false };

test('a body falls onto the floor and stays there', () => {
  const b = createBody(0, 5, 18);
  for (let i = 0; i < 120; i++) moveBody(b, still, 0, 1 / 60);
  assert.ok(Math.abs(b.y) < 1e-6, `y=${b.y}`);
  assert.equal(b.onGround, true);
});

test('walls stop movement', () => {
  const b = createBody(0, 0, 18);
  // yaw 0 faces -z; walk backwards (+z) into the north wall at z=22
  for (let i = 0; i < 240; i++) moveBody(b, { forward: -1, strafe: 0, jump: false }, 0, 1 / 60);
  assert.ok(b.z < 22 && b.z > 21, `z=${b.z}`);
});

test('players can climb the stairs onto the platform', () => {
  const b = createBody(0, 0, 12);
  for (let i = 0; i < 90; i++) moveBody(b, { forward: 1, strafe: 0, jump: false }, 0, 1 / 60);
  assert.ok(Math.abs(b.y - 3) < 1e-6, `y=${b.y} z=${b.z}`);
});

test('rays hit the outer wall', () => {
  const t = raycastWorld([0, 1.5, 18], viewDirection(Math.PI, 0)); // facing +z
  assert.ok(Math.abs(t - 4) < 1e-6, `t=${t}`);
});

test('pathfinding goes around the platform', () => {
  const path = findPath(0, 15, 0, -15);
  assert.ok(path.length >= 25);
  for (const [x, z] of path) {
    const inPlatform = Math.abs(x) < 4 && Math.abs(z) < 4;
    const onStairs = Math.abs(x) < 1.5 && Math.abs(z) < 9;
    assert.ok(!inPlatform && !onStairs, `through platform at ${x},${z}`);
  }
  const end = path[path.length - 1];
  assert.ok(Math.hypot(end[0], end[1] + 15) < 1.5);
});

test('a solo round with bots ends with a single winner', () => {
  const g = new Game();
  g.addPlayer('me', 'Tester');
  g.startRound({ bots: 4, difficulty: 'hard' });
  // The human never moves or shoots; bots should eventually finish the round.
  for (let i = 0; i < 30 * 600 && g.state !== 'ended'; i++) g.tick(1 / 30);
  assert.equal(g.state, 'ended');
  const winners = g.snapshot().players.filter((p) => p.lives > 0);
  assert.equal(winners.length, 1);
  assert.equal(g.winnerId, winners[0].id);
});

test('a headshot does double damage and stale position updates are ignored', () => {
  const g = new Game();
  const a = g.addPlayer('a', 'A');
  const b = g.addPlayer('b', 'B');
  g.startRound({ bots: 0 });
  g.tick(4); // past countdown
  g.time += 5; // past spawn protection
  // Put them facing each other on open ground.
  g.setPlayerState('a', { x: 0, y: 0, z: 18, yaw: Math.PI / 2, pitch: 0, seq: a.spawnSeq });
  g.setPlayerState('b', { x: -10, y: 0, z: 18, yaw: 0, pitch: 0, seq: b.spawnSeq });
  assert.equal(a.body.x, 0);
  g.setPlayerState('a', { x: 5, y: 0, z: 18, yaw: 0, pitch: 0, seq: a.spawnSeq - 1 });
  assert.equal(a.body.x, 0, 'stale update applied');

  // yaw PI/2 faces -x. Aim at B's head height (eye 1.55 -> head ~1.6).
  assert.equal(g.fire('a', Math.PI / 2, 0), true);
  assert.equal(b.hp, 50);
  assert.equal(g.fire('a', Math.PI / 2, 0), false, 'fire rate limit');
});

test('the round returns to the lobby if every human leaves', () => {
  const g = new Game();
  g.addPlayer('a', 'A');
  g.startRound({ bots: 2 });
  g.tick(4);
  assert.equal(g.state, 'playing');
  g.removePlayer('a');
  g.tick(0.1);
  assert.equal(g.state, 'lobby');
  assert.equal(g.players.size, 0, 'bots removed');
});

test('the host can give a player extra lives, which stick if they rejoin', () => {
  const g = new Game();
  g.addPlayer('mum', 'Mum');
  g.addPlayer('b', 'B');
  assert.equal(g.setStartLives('mum', 10), true);
  assert.equal(g.setStartLives('mum', 500), true);
  assert.equal(g.players.get('mum').startLives, 99, 'capped');
  g.setStartLives('mum', 10);
  g.startRound({ bots: 1 });
  assert.equal(g.players.get('mum').lives, 10);
  assert.equal(g.players.get('b').lives, 3);
  const bot = [...g.players.values()].find((p) => p.isBot);
  assert.equal(g.setStartLives(bot.id, 10), false, 'bots are not adjustable');

  // Never below the normal number; mid-round changes apply straight away.
  assert.equal(g.setStartLives('b', 1), true);
  assert.equal(g.players.get('b').startLives, 3);
  g.tick(4);
  g.setStartLives('mum', 12);
  assert.equal(g.players.get('mum').lives, 12);

  // Rejoining under the same name keeps the setting.
  g.removePlayer('mum');
  assert.equal(g.addPlayer('mum3', 'MUM').startLives, 12);
  assert.equal(g.snapshot({ reveal: true }).players.find((p) => p.id === 'mum3').startLives, 12);
});

test('players never see the extra lives', () => {
  const g = new Game();
  const mum = g.addPlayer('mum', 'Mum');
  g.addPlayer('b', 'B');
  g.setStartLives('mum', 99);
  g.startRound({ bots: 0 });
  const shown = () => g.snapshot().players.find((p) => p.id === 'mum');
  assert.equal(shown().lives, 3);
  assert.equal('startLives' in shown(), false);
  const seen = [];
  for (let i = 0; i < 10; i++) {
    g.time += 10; // past spawn protection
    mum.alive = true;
    g._damage(mum, 100, g.players.get('b'), false);
    seen.push(shown().lives);
  }
  assert.deepEqual(seen, [2, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  assert.equal(mum.lives, 89);
  assert.equal(g.snapshot({ reveal: true }).players.find((p) => p.id === 'mum').lives, 89);
  const kills = g.drainEvents().filter((e) => e.type === 'kill');
  assert.ok(kills.every((e) => e.livesLeft >= 1 && e.livesLeft <= 2), 'kill events leak real lives');
  assert.ok(!kills.some((e) => e.type === 'eliminated'));
});
