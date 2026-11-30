// Player movement, collision and ray casting against the arena boxes.
// Players are treated as upright boxes (radius x height); good enough for a
// fast arena shooter and far cheaper than capsules.

import { BOXES } from './arena.js';
import {
  PLAYER_RADIUS, PLAYER_HEIGHT, EYE_HEIGHT, MOVE_SPEED, GROUND_ACCEL,
  AIR_CONTROL, GRAVITY, JUMP_SPEED, STEP_HEIGHT,
} from './constants.js';

const EPS = 0.001;
const HIT_RADIUS = 0.45; // slightly generous so shots feel fair

/** Unit view direction for a yaw/pitch (Three.js camera convention, Euler 'YXZ'). */
export function viewDirection(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

export function createBody(x, y, z) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, onGround: false };
}

function overlapsBox(x, y, z, b) {
  return (
    x + PLAYER_RADIUS > b.min[0] && x - PLAYER_RADIUS < b.max[0] &&
    z + PLAYER_RADIUS > b.min[2] && z - PLAYER_RADIUS < b.max[2] &&
    y + PLAYER_HEIGHT > b.min[1] + EPS && y < b.max[1] - EPS
  );
}

/** True if a player standing at (x,y,z) would be inside any solid box. */
export function bodyBlocked(x, y, z, boxes = BOXES) {
  for (const b of boxes) if (overlapsBox(x, y, z, b)) return true;
  return false;
}

function moveHorizontal(body, axis, delta, boxes) {
  const i = axis === 'x' ? 0 : 2;
  const v = axis === 'x' ? 'vx' : 'vz';
  body[axis] += delta;
  for (const b of boxes) {
    if (!overlapsBox(body.x, body.y, body.z, b)) continue;
    // Walk up stairs and small ledges instead of stopping dead.
    const rise = b.max[1] - body.y;
    if (body.onGround && rise > 0 && rise <= STEP_HEIGHT && !bodyBlocked(body.x, b.max[1], body.z, boxes)) {
      body.y = b.max[1];
      continue;
    }
    body[axis] = delta > 0 ? b.min[i] - PLAYER_RADIUS - EPS : b.max[i] + PLAYER_RADIUS + EPS;
    body[v] = 0;
  }
}

function moveVertical(body, delta, boxes) {
  body.y += delta;
  body.onGround = false;
  for (const b of boxes) {
    if (!overlapsBox(body.x, body.y, body.z, b)) continue;
    if (delta <= 0) {
      body.y = b.max[1];
      body.onGround = true;
    } else {
      body.y = b.min[1] - PLAYER_HEIGHT - EPS;
    }
    body.vy = 0;
  }
}

/**
 * Advance a body by dt seconds.
 * @param input {forward:-1..1, strafe:-1..1, jump:boolean}
 */
export function moveBody(body, input, yaw, dt, boxes = BOXES) {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  let wx = -sin * input.forward + cos * input.strafe;
  let wz = -cos * input.forward - sin * input.strafe;
  const len = Math.hypot(wx, wz);
  if (len > 1) { wx /= len; wz /= len; }
  wx *= MOVE_SPEED;
  wz *= MOVE_SPEED;

  // Accelerate toward the wished velocity, capped per frame.
  const accel = GROUND_ACCEL * (body.onGround ? 1 : AIR_CONTROL) * dt;
  let dvx = wx - body.vx;
  let dvz = wz - body.vz;
  const dl = Math.hypot(dvx, dvz);
  if (dl > accel) { dvx *= accel / dl; dvz *= accel / dl; }
  body.vx += dvx;
  body.vz += dvz;

  if (input.jump && body.onGround) {
    body.vy = JUMP_SPEED;
    body.onGround = false;
  }
  body.vy -= GRAVITY * dt;

  // Sub-step so fast movement can't tunnel through thin walls.
  const travel = Math.max(Math.abs(body.vx), Math.abs(body.vy), Math.abs(body.vz)) * dt;
  const steps = Math.max(1, Math.ceil(travel / 0.2));
  const h = dt / steps;
  for (let s = 0; s < steps; s++) {
    moveHorizontal(body, 'x', body.vx * h, boxes);
    moveHorizontal(body, 'z', body.vz * h, boxes);
    moveVertical(body, body.vy * h, boxes);
  }
}

/** Ray vs axis-aligned box (slab method). Returns hit distance or Infinity. */
export function rayAabb(o, d, min, max) {
  let tmin = 0;
  let tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < min[i] || o[i] > max[i]) return Infinity;
      continue;
    }
    let t1 = (min[i] - o[i]) / d[i];
    let t2 = (max[i] - o[i]) / d[i];
    if (t1 > t2) [t1, t2] = [t2, t1];
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}

/** Distance along the ray to the nearest arena box, or Infinity. */
export function raycastWorld(o, d, maxDist = Infinity, boxes = BOXES) {
  let best = maxDist;
  for (const b of boxes) {
    const t = rayAabb(o, d, b.min, b.max);
    if (t < best) best = t;
  }
  return best;
}

/** Hit box of a player standing at p (feet position). */
export function playerHitBox(p) {
  return {
    min: [p.x - HIT_RADIUS, p.y, p.z - HIT_RADIUS],
    max: [p.x + HIT_RADIUS, p.y + PLAYER_HEIGHT, p.z + HIT_RADIUS],
  };
}

export function eyePosition(p) {
  return [p.x, p.y + EYE_HEIGHT, p.z];
}

/** True if nothing solid lies between points a and b. */
export function hasLineOfSight(a, b, boxes = BOXES) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const dist = Math.hypot(d[0], d[1], d[2]);
  if (dist < 1e-6) return true;
  d[0] /= dist; d[1] /= dist; d[2] /= dist;
  return raycastWorld(a, d, dist, boxes) >= dist;
}
