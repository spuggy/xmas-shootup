// Pooled particle effects (snow puffs, sparks, confetti) and soft glow
// textures. One Points object holds every particle, so bursts cost no new
// geometry or materials and never cause a hitch mid-fight.

import * as THREE from 'three';

/** Soft round dot, white in the middle, for particles and light halos. */
export function glowTexture(inner = 0.15) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(inner, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const MAX = 1500;
const GRAVITY = 9;
const tmp = new THREE.Color();

/** Little square of confetti. */
function confettiTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(3, 3, 10, 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Particles {
  /**
   * additive: glowing sparks that fade out (invisible on bright snow).
   * Otherwise solid confetti that shows on any background and simply
   * disappears at the end of its life.
   */
  constructor(scene, { additive = true, size = 0.13 } = {}) {
    this.additive = additive;
    this.pos = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 3);
    this.base = new Float32Array(MAX * 3); // colour at full life
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.max = new Float32Array(MAX);
    this.drag = new Float32Array(MAX);
    this.grav = new Float32Array(MAX);
    this.next = 0;
    this.live = 0;
    for (let i = 0; i < MAX; i++) this.pos[i * 3 + 1] = -999; // parked below the floor

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); // never culled
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size,
      map: additive ? glowTexture(0.3) : confettiTexture(),
      alphaTest: additive ? 0 : 0.5,
      vertexColors: true,
      transparent: additive,
      depthWrite: !additive,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: false,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  /**
   * Spray `count` particles from `at`. colors: array of hex numbers.
   * dir (optional): bias the spray along this unit vector.
   */
  burst(at, { count = 12, colors = [0xffffff], speed = 3, life = 0.5, up = 1, gravity = 1, drag = 2, dir = null, spread = 1 } = {}) {
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const j = i * 3;
      this.pos[j] = at.x; this.pos[j + 1] = at.y; this.pos[j + 2] = at.z;
      // Random direction on a sphere, nudged along dir and upwards.
      let x = Math.random() * 2 - 1;
      let y = Math.random() * 2 - 1;
      let z = Math.random() * 2 - 1;
      const l = Math.hypot(x, y, z) || 1;
      x = (x / l) * spread; y = (y / l) * spread; z = (z / l) * spread;
      if (dir) { x += dir.x; y += dir.y; z += dir.z; }
      y += up * 0.6;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.vel[j] = x * s; this.vel[j + 1] = y * s; this.vel[j + 2] = z * s;
      tmp.setHex(colors[Math.floor(Math.random() * colors.length)]);
      this.base[j] = tmp.r; this.base[j + 1] = tmp.g; this.base[j + 2] = tmp.b;
      const L = life * (0.6 + Math.random() * 0.8);
      this.life[i] = L;
      this.max[i] = L;
      this.drag[i] = drag;
      this.grav[i] = gravity;
    }
    this.live = MAX; // update everything until it has all faded
  }

  update(dt) {
    if (!this.live) return;
    let alive = 0;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      const j = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[j + 1] = -999;
        this.col[j] = this.col[j + 1] = this.col[j + 2] = 0;
        continue;
      }
      alive++;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[j] *= k;
      this.vel[j + 2] *= k;
      this.vel[j + 1] = this.vel[j + 1] * k - GRAVITY * this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.pos[j + 1] < 0.03) { this.pos[j + 1] = 0.03; this.vel[j + 1] *= -0.3; this.vel[j] *= 0.6; this.vel[j + 2] *= 0.6; }
      // Additive blending: fading the colour to black fades the particle out.
      const f = this.additive ? Math.min(1, (this.life[i] / this.max[i]) * 1.6) : 1;
      this.col[j] = this.base[j] * f;
      this.col[j + 1] = this.base[j + 1] * f;
      this.col[j + 2] = this.base[j + 2] * f;
    }
    this.live = alive;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}
