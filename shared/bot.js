// Bot AI: look for the nearest visible enemy, turn toward them, strafe and
// shoot. When nobody is visible, walk (A* on a 1 m grid) toward where an
// enemy was last seen, or toward the nearest one, so rounds never stall.
// Prototype bots stay on the ground floor; they don't climb the stairs.

import { BOXES, ARENA_HALF } from './arena.js';
import { hasLineOfSight, eyePosition } from './physics.js';
import { BOT_DIFFICULTY, PLAYER_RADIUS, FIRE_INTERVAL } from './constants.js';

const N = ARENA_HALF * 2; // grid cells per side (1 m cells)
const NAV_MARGIN = PLAYER_RADIUS + 0.2;

function cellCenter(i) {
  return -ARENA_HALF + i + 0.5;
}

function cellIndex(v) {
  return Math.max(0, Math.min(N - 1, Math.floor(v + ARENA_HALF)));
}

// Walkable means a bot standing on the ground at the cell centre (plus a
// margin) touches no solid box. Stairs and the platform count as solid.
const walkable = new Uint8Array(N * N);
for (let gz = 0; gz < N; gz++) {
  for (let gx = 0; gx < N; gx++) {
    const x = cellCenter(gx);
    const z = cellCenter(gz);
    let ok = true;
    for (const b of BOXES) {
      if (b.max[1] <= 0.05) continue; // the floor
      if (x + NAV_MARGIN > b.min[0] && x - NAV_MARGIN < b.max[0] &&
          z + NAV_MARGIN > b.min[2] && z - NAV_MARGIN < b.max[2]) { ok = false; break; }
    }
    walkable[gz * N + gx] = ok ? 1 : 0;
  }
}

function nearestWalkable(gx, gz) {
  if (walkable[gz * N + gx]) return [gx, gz];
  for (let r = 1; r < N; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = gx + dx;
        const z = gz + dz;
        if (x >= 0 && z >= 0 && x < N && z < N && walkable[z * N + x]) return [x, z];
      }
    }
  }
  return [gx, gz];
}

/** A* over the walkable grid. Returns world-space waypoints [[x,z],...]. */
export function findPath(fromX, fromZ, toX, toZ) {
  const [sx, sz] = nearestWalkable(cellIndex(fromX), cellIndex(fromZ));
  const [tx, tz] = nearestWalkable(cellIndex(toX), cellIndex(toZ));
  const start = sz * N + sx;
  const goal = tz * N + tx;
  const g = new Float32Array(N * N).fill(Infinity);
  const came = new Int32Array(N * N).fill(-1);
  const closed = new Uint8Array(N * N);
  const open = [start];
  g[start] = 0;
  const h = (i) => Math.hypot((i % N) - tx, Math.floor(i / N) - tz);

  while (open.length) {
    // Grid is tiny (44x44) so a linear scan beats a heap here.
    let bi = 0;
    for (let k = 1; k < open.length; k++) {
      if (g[open[k]] + h(open[k]) < g[open[bi]] + h(open[bi])) bi = k;
    }
    const cur = open[bi];
    open.splice(bi, 1);
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % N;
    const cz = Math.floor(cur / N);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const ni = nz * N + nx;
        if (!walkable[ni] || closed[ni]) continue;
        // No cutting corners past walls.
        if (dx && dz && (!walkable[cz * N + nx] || !walkable[nz * N + cx])) continue;
        const cost = g[cur] + (dx && dz ? Math.SQRT2 : 1);
        if (cost < g[ni]) {
          g[ni] = cost;
          came[ni] = cur;
          open.push(ni);
        }
      }
    }
  }

  if (start !== goal && came[goal] === -1) return [];
  const path = [];
  for (let c = goal; c !== -1 && c !== start; c = came[c]) {
    path.push([cellCenter(c % N), cellCenter(Math.floor(c / N))]);
  }
  return path.reverse();
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Yaw that faces from (x,z) toward (tx,tz), matching viewDirection(). */
export function yawToward(x, z, tx, tz) {
  return Math.atan2(-(tx - x), -(tz - z));
}

function turnToward(current, target, maxStep) {
  const d = wrapAngle(target - current);
  return current + Math.max(-maxStep, Math.min(maxStep, d));
}

export function createBotBrain(difficulty = 'normal') {
  return {
    difficulty,
    think: 0,
    targetId: null,
    visible: false,
    reaction: 0,
    lastSeen: null,
    lastSeenAt: -Infinity,
    path: [],
    repath: 0,
    strafe: Math.random() < 0.5 ? 1 : -1,
    strafeTimer: 0,
    stuckTimer: 0,
    nextShot: 0,
    lastPos: null,
  };
}

/**
 * Decide what a bot does this frame.
 * Returns { input, yaw, pitch, fire, fireYaw, firePitch }.
 */
export function updateBot(game, p, dt) {
  const brain = p.brain;
  const skill = BOT_DIFFICULTY[brain.difficulty] || BOT_DIFFICULTY.normal;
  const body = p.body;
  const eye = eyePosition(body);
  const input = { forward: 0, strafe: 0, jump: false };
  let yaw = p.yaw;
  let pitch = p.pitch;
  let fire = false;

  brain.think -= dt;
  if (brain.think <= 0) {
    brain.think = 0.2;
    let best = null;
    let bestDist = Infinity;
    for (const q of game.players.values()) {
      if (q === p || !q.alive || !q.inRound) continue;
      const chest = [q.body.x, q.body.y + 1.2, q.body.z];
      const d = Math.hypot(chest[0] - eye[0], chest[1] - eye[1], chest[2] - eye[2]);
      if (d < bestDist && hasLineOfSight(eye, chest)) { best = q; bestDist = d; }
    }
    if (best) {
      if (brain.targetId !== best.id || !brain.visible) brain.reaction = skill.reaction;
      brain.targetId = best.id;
      brain.visible = true;
      brain.lastSeen = [best.body.x, best.body.z];
      brain.lastSeenAt = game.time;
    } else {
      brain.visible = false;
    }
  }

  const target = brain.targetId != null ? game.players.get(brain.targetId) : null;

  if (brain.visible && target && target.alive) {
    const tx = target.body.x;
    const ty = target.body.y + 1.2;
    const tz = target.body.z;
    const horiz = Math.hypot(tx - body.x, tz - body.z);
    const wantYaw = yawToward(body.x, body.z, tx, tz);
    const wantPitch = Math.atan2(ty - eye[1], horiz);
    yaw = turnToward(yaw, wantYaw, skill.turnRate * dt);
    pitch = turnToward(pitch, wantPitch, skill.turnRate * dt);
    brain.reaction -= dt;
    const aimed = Math.abs(wrapAngle(wantYaw - yaw)) < 0.1 && Math.abs(wantPitch - pitch) < 0.12;
    if (brain.reaction <= 0 && aimed && game.time >= brain.nextShot) {
      fire = true;
      // Weaker bots pause between shots (with some randomness).
      brain.nextShot = game.time + FIRE_INTERVAL * skill.fireDelay * (0.8 + Math.random() * 0.4);
    }

    // Keep a comfortable distance and dodge sideways.
    input.forward = horiz > 14 ? 1 : horiz < 6 ? -1 : 0;
    brain.strafeTimer -= dt;
    if (brain.strafeTimer <= 0) {
      brain.strafe = -brain.strafe;
      brain.strafeTimer = 0.6 + Math.random() * 1.4;
    }
    input.strafe = brain.strafe;
    if (Math.random() < dt * 0.3) input.jump = true;
    brain.path = [];
  } else {
    // Hunt: path toward the last sighting, or toward the nearest enemy.
    brain.repath -= dt;
    if (brain.repath <= 0 || brain.path.length === 0) {
      brain.repath = 1 + Math.random();
      let goal = game.time - brain.lastSeenAt < 4 ? brain.lastSeen : null;
      if (!goal || Math.hypot(goal[0] - body.x, goal[1] - body.z) < 1.5) {
        let nearest = null;
        let nd = Infinity;
        for (const q of game.players.values()) {
          if (q === p || !q.alive || !q.inRound) continue;
          const d = Math.hypot(q.body.x - body.x, q.body.z - body.z);
          if (d < nd) { nd = d; nearest = q; }
        }
        goal = nearest ? [nearest.body.x, nearest.body.z] : null;
      }
      brain.path = goal ? findPath(body.x, body.z, goal[0], goal[1]) : [];
    }
    while (brain.path.length && Math.hypot(brain.path[0][0] - body.x, brain.path[0][1] - body.z) < 0.7) {
      brain.path.shift();
    }
    if (brain.path.length) {
      const [wx, wz] = brain.path[0];
      const wantYaw = yawToward(body.x, body.z, wx, wz);
      yaw = turnToward(yaw, wantYaw, 8 * dt);
      if (Math.abs(wrapAngle(wantYaw - yaw)) < 1) input.forward = 1;
    }
    pitch = turnToward(pitch, 0, 3 * dt);
  }

  // Jump if we've been trying to move but haven't gone anywhere.
  if (brain.lastPos && (input.forward || input.strafe)) {
    const moved = Math.hypot(body.x - brain.lastPos[0], body.z - brain.lastPos[1]);
    brain.stuckTimer = moved < 1 * dt ? brain.stuckTimer + dt : 0;
    if (brain.stuckTimer > 0.5) {
      input.jump = true;
      brain.path = [];
      brain.stuckTimer = 0;
    }
  }
  brain.lastPos = [body.x, body.z];
  input.forward *= skill.moveScale;
  input.strafe *= skill.moveScale;

  // Bots are deliberately imperfect: add aim error to every shot.
  const err = skill.aimError;
  return {
    input,
    yaw,
    pitch,
    fire,
    fireYaw: yaw + (Math.random() * 2 - 1) * err,
    firePitch: pitch + (Math.random() * 2 - 1) * err,
  };
}
