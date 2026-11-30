// Everything Three.js: the arena, player avatars, the first-person blaster
// and short-lived effects (tracers, sparks, muzzle flash).

import * as THREE from 'three';
import { BOXES, ARENA_HALF } from '/shared/arena.js';
import { EYE_HEIGHT, PLAYER_HEIGHT, MAX_HEALTH } from '/shared/constants.js';

const KIND_COLORS = {
  floor: 0x8c9a86,
  wall: 0x5d6b7a,
  platform: 0xb08b5a,
  stairs: 0xc29a66,
  cover: 0x7d8a99,
  pillar: 0x6c5f8a,
  crate: 0xb5793a,
};

function gridTexture(base, line, size = 64, cells = 4) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  g.strokeStyle = line;
  g.lineWidth = 2;
  for (let i = 0; i <= cells; i++) {
    const p = (i * size) / cells;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, size); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(size, p); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function crateTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#b5793a';
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#7a4a1e';
  g.lineWidth = 6;
  g.strokeRect(3, 3, 58, 58);
  g.beginPath(); g.moveTo(6, 6); g.lineTo(58, 58); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Name tag with a health bar underneath. It stays the same size on screen at
 * any distance (sizeAttenuation off) but is still hidden behind walls, so it
 * can't be used to see where people are hiding. Call draw(hp) when health
 * changes.
 */
function nameTag(name, color) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 176;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, depthTest: true, transparent: true, sizeAttenuation: false,
  }));
  sprite.scale.set(0.3, 0.3 * (176 / 512), 1); // about 7% of the screen height
  sprite.center.set(0.5, 0); // anchor the bottom edge just above the head
  sprite.renderOrder = 10;

  const pill = (x, y, w, h, r) => {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r);
    else g.rect(x, y, w, h);
  };

  function draw(hp) {
    g.clearRect(0, 0, 512, 176);
    g.font = 'bold 64px system-ui, -apple-system, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const w = Math.min(500, g.measureText(name).width + 48);
    // Dark pill outlined in the player's colour; white text reads on any colour.
    g.fillStyle = 'rgba(10, 14, 20, 0.7)';
    g.strokeStyle = color;
    g.lineWidth = 10;
    pill(256 - w / 2, 8, w, 100, 50);
    g.fill();
    g.stroke();
    g.fillStyle = '#ffffff';
    g.fillText(name, 256, 60, 440);

    // Health bar: same colours as your own health bar in the HUD.
    const frac = Math.max(0, Math.min(1, hp / MAX_HEALTH));
    g.fillStyle = 'rgba(10, 14, 20, 0.75)';
    pill(106, 124, 300, 40, 12);
    g.fill();
    g.fillStyle = frac > 0.5 ? '#4ad66d' : frac > 0.25 ? '#ffb52e' : '#ff5a4a';
    if (frac > 0) {
      pill(112, 130, 288 * frac, 28, 8);
      g.fill();
    }
    tex.needsUpdate = true;
  }

  draw(MAX_HEALTH);
  return { sprite, draw };
}

function blasterModel(color) {
  const g = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2f36 });
  const glow = new THREE.MeshBasicMaterial({ color });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.5), dark);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.35, 8), dark);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -0.4);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.03, 0.36), glow);
  strip.position.set(0, 0.06, -0.02);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.1), dark);
  grip.position.set(0, -0.13, 0.12);
  grip.rotation.x = -0.3;
  g.add(body, barrel, strip, grip);
  return g;
}

export class World {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9cc8e8);
    this.scene.fog = new THREE.Fog(0x9cc8e8, 40, 110);

    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 200);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x5a5040, 0.9));
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.6);
    sun.position.set(18, 30, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -ARENA_HALF - 2;
    sc.right = sc.top = ARENA_HALF + 2;
    sc.near = 1;
    sc.far = 80;
    this.scene.add(sun);

    this._buildArena();

    this.avatars = new Map();
    this.effects = [];

    // First-person blaster lives in its own little scene, drawn after the
    // world with a cleared depth buffer so it never clips into walls.
    this.renderer.autoClear = false;
    this.viewScene = new THREE.Scene();
    this.viewScene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 1.2));
    const key = new THREE.DirectionalLight(0xffffff, 1);
    key.position.set(1, 2, 1);
    this.viewScene.add(key);
    this.viewCamera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    this.viewScene.add(this.viewCamera);
    this.viewmodel = blasterModel(0xffffff);
    this.viewmodel.scale.setScalar(0.7);
    this.viewCamera.add(this.viewmodel);
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.02, -0.6);
    this.viewmodel.add(this.muzzle);
    this.flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff3a0, transparent: true, opacity: 0.9 }),
    );
    this.flash.position.copy(this.muzzle.position);
    this.flash.visible = false;
    this.viewmodel.add(this.flash);
    this.recoil = 0;
    this.bob = 0;
    this.flashTime = 0;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  _buildArena() {
    const floorTex = gridTexture('#8c9a86', '#7b8a75');
    floorTex.repeat.set(ARENA_HALF, ARENA_HALF);
    const wallTex = gridTexture('#5d6b7a', '#52606e', 64, 2);
    const crate = crateTexture();
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 });

    for (const b of BOXES) {
      const sx = b.max[0] - b.min[0];
      const sy = b.max[1] - b.min[1];
      const sz = b.max[2] - b.min[2];
      const geo = new THREE.BoxGeometry(sx, sy, sz);
      let mat;
      if (b.kind === 'floor') mat = new THREE.MeshLambertMaterial({ map: floorTex });
      else if (b.kind === 'wall') {
        const t = wallTex.clone();
        t.needsUpdate = true;
        t.repeat.set(Math.max(sx, sz) / 2, sy / 2);
        mat = new THREE.MeshLambertMaterial({ map: t });
      } else if (b.kind === 'crate') mat = new THREE.MeshLambertMaterial({ map: crate });
      else mat = new THREE.MeshLambertMaterial({ color: KIND_COLORS[b.kind] ?? 0x888888 });
      const m = new THREE.Mesh(geo, mat);
      m.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
      m.castShadow = b.kind !== 'floor' && b.kind !== 'wall';
      m.receiveShadow = true;
      this.scene.add(m);
      if (b.kind !== 'floor') m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat));
    }
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    for (const c of [this.camera, this.viewCamera]) {
      c.aspect = w / h;
      c.updateProjectionMatrix();
    }
  }

  setViewmodelColor(color) {
    this.viewmodel.children[2].material.color.set(color);
  }

  _createAvatar(p) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color: p.color });
    const dark = new THREE.MeshLambertMaterial({ color: 0x33363d });
    const shadowed = (m) => { m.castShadow = true; return m; };

    // Legs pivot at the hip, so shift the geometry down by half its height.
    const legGeo = new THREE.BoxGeometry(0.22, 0.8, 0.25).translate(0, -0.4, 0);
    const legL = shadowed(new THREE.Mesh(legGeo, dark));
    const legR = shadowed(new THREE.Mesh(legGeo, dark));
    legL.position.set(-0.14, 0.8, 0);
    legR.position.set(0.14, 0.8, 0);
    const torso = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.6, 0.34), mat));
    torso.position.y = 1.1;
    const head = new THREE.Group();
    head.position.y = 1.55;
    const skull = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), mat));
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.05), new THREE.MeshBasicMaterial({ color: 0x111111 }));
    visor.position.set(0, 0.03, -0.18);
    head.add(skull, visor);
    const arm = new THREE.Group();
    arm.position.set(0.3, 1.3, -0.1);
    const gun = blasterModel(p.color);
    gun.position.set(0, -0.05, -0.25);
    arm.add(gun);
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    shield.position.y = PLAYER_HEIGHT / 2;
    const tag = nameTag(p.name, p.color);
    tag.sprite.position.y = PLAYER_HEIGHT + 0.15;
    g.add(legL, legR, torso, head, arm, shield, tag.sprite);
    this.scene.add(g);
    return { group: g, head, arm, legL, legR, shield, tag, hp: MAX_HEALTH, walk: 0, pos: new THREE.Vector3(p.x, p.y, p.z), yaw: p.yaw, init: false };
  }

  /** Sync avatars with a snapshot. `hideId` is the local player (first person). */
  syncPlayers(players, hideId, dt) {
    const seen = new Set();
    const k = 1 - Math.exp(-dt * 18);
    for (const p of players) {
      seen.add(p.id);
      let a = this.avatars.get(p.id);
      if (!a) { a = this._createAvatar(p); this.avatars.set(p.id, a); }
      const visible = p.alive && p.inRound && p.id !== hideId;
      a.group.visible = visible;
      if (!visible) { a.init = false; continue; }
      if (!a.init) { a.pos.set(p.x, p.y, p.z); a.yaw = p.yaw; a.init = true; }
      const before = a.pos.clone();
      a.pos.lerp(new THREE.Vector3(p.x, p.y, p.z), k);
      let dy = p.yaw - a.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      a.yaw += dy * k;
      a.group.position.copy(a.pos);
      a.group.rotation.y = a.yaw;
      a.head.rotation.x = p.pitch * 0.6;
      a.arm.rotation.x = p.pitch;
      const speed = before.distanceTo(a.pos) / Math.max(dt, 1e-3);
      a.walk += speed * dt * 2.2;
      const swing = Math.min(speed / 7, 1) * Math.sin(a.walk) * 0.7;
      a.legL.rotation.x = swing;
      a.legR.rotation.x = -swing;
      a.shield.visible = p.shielded;
      if (a.hp !== p.hp) { a.hp = p.hp; a.tag.draw(p.hp); }
    }
    for (const [id, a] of this.avatars) {
      if (!seen.has(id)) { this.scene.remove(a.group); this.avatars.delete(id); }
    }
  }

  /** Approximate muzzle position of another player's avatar. */
  avatarMuzzle(id, fallback) {
    const a = this.avatars.get(id);
    if (!a || !a.group.visible) return new THREE.Vector3(...fallback);
    const v = new THREE.Vector3(0, -0.05, -0.65);
    a.arm.localToWorld(v);
    return v;
  }

  myMuzzle() {
    // The view camera sits at the origin, so this is camera-space; map it
    // into the world through the main camera.
    const v = new THREE.Vector3();
    this.muzzle.getWorldPosition(v);
    return this.camera.localToWorld(v);
  }

  addTracer(from, to, color = 0xfff0a0) {
    const a = from.clone ? from : new THREE.Vector3(...from);
    const b = to.clone ? to : new THREE.Vector3(...to);
    const len = a.distanceTo(b);
    if (len < 0.01) return;
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.035, len),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
    );
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.lookAt(b);
    this.scene.add(m);
    this.effects.push({ mesh: m, life: 0.12, max: 0.12 });

    const spark = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 6, 4),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }),
    );
    spark.position.copy(b);
    this.scene.add(spark);
    this.effects.push({ mesh: spark, life: 0.2, max: 0.2, grow: true });
  }

  /** Called when the local player fires. */
  kick() {
    this.recoil = 1;
    this.flashTime = 0.05;
  }

  updateEffects(dt) {
    this.effects = this.effects.filter((e) => {
      e.life -= dt;
      if (e.life <= 0) {
        this.scene.remove(e.mesh);
        e.mesh.geometry.dispose();
        e.mesh.material.dispose();
        return false;
      }
      e.mesh.material.opacity = e.life / e.max;
      if (e.grow) e.mesh.scale.setScalar(1 + (1 - e.life / e.max) * 2);
      return true;
    });

    this.recoil = Math.max(0, this.recoil - dt * 8);
    this.flashTime -= dt;
    this.flash.visible = this.flashTime > 0;
  }

  /** First-person camera at the player's eye. */
  setFirstPerson(body, yaw, pitch, moving, dt) {
    this.bob += moving ? dt * 10 : 0;
    const bobY = moving ? Math.sin(this.bob) * 0.03 : 0;
    this.camera.position.set(body.x, body.y + EYE_HEIGHT + bobY * 0.5, body.z);
    this.camera.rotation.set(pitch, yaw, 0);
    this.viewmodel.visible = true;
    this.viewmodel.position.set(
      0.2 + (moving ? Math.cos(this.bob * 0.5) * 0.01 : 0),
      -0.18 + bobY * 0.4,
      -0.42 + this.recoil * 0.06,
    );
    this.viewmodel.rotation.x = this.recoil * 0.15;
  }

  /** Lying on the floor after being shot. */
  setDeathCam(body, yaw, t) {
    const drop = Math.min(t * 2, 1);
    this.camera.position.set(body.x, body.y + EYE_HEIGHT - drop * 1.25, body.z);
    this.camera.rotation.set(-0.2 * drop, yaw, drop * 0.6);
    this.viewmodel.visible = false;
  }

  /** Slowly orbiting overview for lobbies and spectators. */
  setOverview(time) {
    const a = time * 0.08;
    this.camera.position.set(Math.sin(a) * 30, 22, Math.cos(a) * 30);
    this.camera.rotation.set(-0.6, a, 0);
    this.viewmodel.visible = false;
  }

  render() {
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.viewmodel.visible) {
      this.renderer.clearDepth();
      this.renderer.render(this.viewScene, this.viewCamera);
    }
  }
}
