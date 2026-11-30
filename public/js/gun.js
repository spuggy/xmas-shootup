// First-person handgun: a small 3D model (pistol, gloved hand, fur-trimmed
// Santa sleeve) drawn on its own transparent canvas over the game view.
// Having its own canvas keeps it smooth and sharp even when the world is
// rendered with chunky retro pixels, and it can never clip into walls.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function flashTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,240,1)');
  grad.addColorStop(0.25, 'rgba(255,220,120,0.95)');
  grad.addColorStop(0.6, 'rgba(255,140,40,0.5)');
  grad.addColorStop(1, 'rgba(255,100,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildPistol() {
  const gun = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x30343b, metalness: 0.7, roughness: 0.35 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1c1f24, metalness: 0.6, roughness: 0.5 });
  const red = new THREE.MeshStandardMaterial({ color: 0xc4161f, roughness: 0.5 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a3d22, roughness: 0.7 });

  const slide = new THREE.Mesh(new RoundedBoxGeometry(0.034, 0.04, 0.2, 3, 0.007), metal);
  slide.position.set(0, 0.02, -0.02);
  const frame = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.022, 0.16, 3, 0.006), darkMetal);
  frame.position.set(0, -0.009, -0.005);
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 12), darkMetal);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, 0.022, -0.123);
  // A festive red stripe along each side of the slide
  for (const s of [1, -1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.008, 0.17), red);
    stripe.position.set(s * 0.0171, 0.024, -0.02);
    gun.add(stripe);
  }
  const rear = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.008, 0.008), darkMetal);
  rear.position.set(0, 0.044, 0.07);
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.009, 0.008), darkMetal);
  front.position.set(0, 0.044, -0.11);
  const grip = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.11, 0.045, 3, 0.008), wood);
  grip.position.set(0, -0.06, 0.055);
  grip.rotation.x = -0.28;
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.003, 6, 12, Math.PI), darkMetal);
  guard.rotation.set(0, Math.PI / 2, Math.PI);
  guard.position.set(0, -0.02, 0.0);
  gun.add(slide, frame, muzzle, rear, front, grip, guard);
  return { gun, slide };
}

function buildHand() {
  const hand = new THREE.Group();
  const glove = new THREE.MeshStandardMaterial({ color: 0x4a2a18, roughness: 0.8 });
  // Palm wraps the back of the grip; fingers curl round the front.
  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.075, 0.05, 3, 0.018), glove);
  palm.position.set(0.004, -0.065, 0.075);
  palm.rotation.x = -0.28;
  hand.add(palm);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.03, 4, 8), glove);
    f.rotation.z = Math.PI / 2;
    f.position.set(-0.004, -0.035 - i * 0.02, 0.028 + i * 0.006);
    hand.add(f);
  }
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.045, 4, 8), glove);
  thumb.rotation.set(-1.2, 0, 0.3);
  thumb.position.set(-0.022, -0.022, 0.045);
  hand.add(thumb);

  // Red sleeve with a fluffy white cuff, running back toward the camera.
  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.05, 0.3, 14),
    new THREE.MeshStandardMaterial({ color: 0xb3161f, roughness: 0.85 }),
  );
  sleeve.rotation.x = Math.PI / 2 - 0.28;
  sleeve.position.set(0.01, -0.13, 0.28);
  const cuff = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.06, 2),
    new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 1, flatShading: true }),
  );
  cuff.scale.set(1, 1, 0.75);
  cuff.position.set(0.008, -0.1, 0.14);
  hand.add(sleeve, cuff);
  return hand;
}

export class Gun {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.canvas = this.renderer.domElement;
    this.canvas.id = 'gun';
    container.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 5);
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a2a2a, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-1, 2, 1.5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xffd9a0, 1.2);
    rim.position.set(2, 0.5, -1);
    this.scene.add(rim);

    this.rig = new THREE.Group();
    const { gun, slide } = buildPistol();
    this.slide = slide;
    this.rig.add(gun, buildHand());
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    }));
    this.flash.position.set(0, 0.022, -0.17);
    this.flash.scale.setScalar(0.13);
    this.flash.visible = false;
    this.rig.add(this.flash);
    this.scene.add(this.rig);

    this.recoil = 0;
    this.flashTime = 0;
    this.bob = 0;
    this.visible = true;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  kick() {
    this.recoil = 1;
    this.flashTime = 0.06;
    this.flash.material.rotation = Math.random() * Math.PI;
  }

  update(dt, visible, moving) {
    this.canvas.style.visibility = visible ? 'visible' : 'hidden';
    if (!visible) return;
    if (this.canvas.width === 0 || this.lastH !== this.canvas.clientHeight) {
      this.lastH = this.canvas.clientHeight;
      this.resize();
    }
    this.recoil = Math.max(0, this.recoil - dt * 7);
    this.flashTime -= dt;
    this.flash.visible = this.flashTime > 0;
    if (moving) this.bob += dt * 9;
    const bx = moving ? Math.sin(this.bob * 0.5) * 0.008 : 0;
    const by = moving ? -Math.abs(Math.cos(this.bob * 0.5)) * 0.008 : 0;
    const r = this.recoil;
    // Sitting low and right of centre, angled in slightly so its side shows.
    this.rig.position.set(0.1 + bx, -0.115 + by - r * 0.004, -0.42 + r * 0.035);
    this.rig.rotation.set(0.05 + r * 0.28, 0.16, 0);
    this.slide.position.z = -0.02 + r * 0.03; // slide racks back on each shot
    this.renderer.render(this.scene, this.camera);
  }
}
