// Everything Three.js: the festive arena, player avatars, falling snow,
// fairy lights and short-lived effects (tracers, sparks).
// The first-person handgun is a 3D model on its own canvas (see gun.js).

import * as THREE from 'three';
import { BOXES, ARENA_HALF } from '/shared/arena.js';
import { EYE_HEIGHT, PLAYER_HEIGHT, MAX_HEALTH } from '/shared/constants.js';
import {
  snowTexture, brickTexture, woodTexture, hedgeTexture, candyTexture, presentTexture, skyTexture, moonTexture,
} from './pixelart.js';
import { Particles, glowTexture } from './fx.js';

const RETRO_HEIGHT = 480; // internal render height in "chunky pixels" mode
const TILE = 2; // metres per texture repeat on walls and floors
const LIGHT_COLORS = [0xff3b3b, 0x3bff6e, 0x3b8bff, 0xffd23b];
const GLOW = glowTexture();

/** Soft additive halos around light bulbs, one Points object per colour. */
function halos(positions, color, size) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions.flatMap((v) => [v.x, v.y, v.z]), 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({
    color, size, map: GLOW, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.8,
  }));
}

const PRESENTS = [
  ['#c62828', '#ffd54f'], ['#2e7d32', '#e53935'], ['#1565c0', '#f5f5f5'],
  ['#f9a825', '#c62828'], ['#6a1b9a', '#ffd54f'], ['#00838f', '#f5f5f5'],
];

/**
 * Scale a BoxGeometry's UVs so textures tile at a fixed world size instead of
 * stretching across each face.
 */
function worldUVs(geo, sx, sy, sz) {
  const uv = geo.attributes.uv;
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]]; // +x -x +y -y +z -z
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * dims[f][0] / TILE, uv.getY(i) * dims[f][1] / TILE);
    }
  }
  return geo;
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
    map: tex, depthTest: true, transparent: true, sizeAttenuation: false, fog: false,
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

    // Health bar: same colours as the status bar.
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

/** Small pistol held by other players' avatars. */
function pistolModel() {
  const g = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2f36 });
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.28), dark);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.07), dark);
  grip.position.set(0, -0.1, 0.09);
  grip.rotation.x = -0.25;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.02, 0.28), new THREE.MeshBasicMaterial({ color: 0xd4202c }));
  stripe.position.y = 0.03;
  g.add(slide, grip, stripe);
  return g;
}

// Same handwritten-sign look on Macs and iPads, with sensible fallbacks.
export const SIGN_FONT = '"Marker Felt", "Chalkboard SE", "Trebuchet MS", system-ui, sans-serif';

/** The face of a billboard: red board, candy-cane border, holly and gold lettering. */
function drawSign(c, text) {
  const W = c.width;
  const H = c.height;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);

  // Candy-cane border
  g.save();
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();
  g.fillStyle = '#f5f5f5';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#d4202c';
  for (let x = -H; x < W + H; x += 40) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 20, 0);
    g.lineTo(x + 20 - H, H);
    g.lineTo(x - H, H);
    g.fill();
  }
  g.restore();

  // Board with a gold inner line
  const b = 22;
  const grad = g.createLinearGradient(0, b, 0, H - b);
  grad.addColorStop(0, '#b3192a');
  grad.addColorStop(1, '#6e0c16');
  g.fillStyle = grad;
  g.fillRect(b, b, W - 2 * b, H - 2 * b);
  g.strokeStyle = '#e8b931';
  g.lineWidth = 5;
  g.strokeRect(b + 10, b + 10, W - 2 * b - 20, H - 2 * b - 20);

  // A sprinkle of snowflakes on the board
  g.fillStyle = 'rgba(255, 255, 255, 0.18)';
  for (let i = 0; i < 40; i++) {
    const x = b + 20 + ((i * 137) % (W - 2 * b - 40));
    const y = b + 20 + ((i * 59) % (H - 2 * b - 40));
    g.beginPath();
    g.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
    g.fill();
  }

  // Holly in both corners
  const holly = (x, y, flip) => {
    g.save();
    g.translate(x, y);
    g.scale(flip ? -1 : 1, 1);
    g.fillStyle = '#1f7a35';
    for (const [rx, rot] of [[-26, -0.5], [26, 0.5]]) {
      g.save();
      g.translate(rx * 0.9, 4);
      g.rotate(rot);
      g.beginPath();
      g.ellipse(0, 0, 30, 13, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.fillStyle = '#e0232f';
    for (const [bx, by] of [[-8, -6], [8, -6], [0, 6]]) {
      g.beginPath();
      g.arc(bx, by, 9, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
  holly(b + 70, H / 2, false);
  holly(W - b - 70, H / 2, true);

  // Gold lettering, as big as fits between the holly
  const maxW = W - 2 * b - 260;
  let size = 130;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  do {
    g.font = `bold ${size}px ${SIGN_FONT}`;
    size -= 4;
  } while (size > 30 && g.measureText(text).width > maxW);
  g.lineJoin = 'round';
  g.lineWidth = 12;
  g.strokeStyle = '#3a0509';
  g.strokeText(text, W / 2, H / 2 + 6, maxW);
  const gold = g.createLinearGradient(0, H / 2 - size / 2, 0, H / 2 + size / 2);
  gold.addColorStop(0, '#fff3b0');
  gold.addColorStop(0.5, '#ffd54f');
  gold.addColorStop(1, '#e0a21c');
  g.fillStyle = gold;
  g.fillText(text, W / 2, H / 2 + 6, maxW);
}

function santaHat() {
  const g = new THREE.Group();
  const red = new THREE.MeshLambertMaterial({ color: 0xd4202c });
  const white = new THREE.MeshLambertMaterial({ color: 0xf5f5f5 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 8), red);
  cone.position.set(0, 0.24, 0.04);
  cone.rotation.x = 0.35; // floppy tip leans back
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.09, 10), white);
  brim.position.y = 0.04;
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), white);
  pom.position.set(0, 0.42, 0.18);
  g.add(cone, brim, pom);
  g.position.y = 0.18;
  return g;
}

export class World {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;
    this.canvas.style.imageRendering = 'pixelated';
    this.retro = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x15151f);
    this.scene.fog = new THREE.Fog(0x232a45, 30, 95);

    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 200);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Dusk: cool moonlight plus a bright-ish sky fill so it never gets gloomy.
    this.scene.add(new THREE.HemisphereLight(0xb8c8ff, 0x5a4a5a, 1.35));
    const moon = new THREE.DirectionalLight(0xdfe8ff, 1.3);
    moon.position.set(-20, 30, -14);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    const sc = moon.shadow.camera;
    sc.left = sc.bottom = -ARENA_HALF - 2;
    sc.right = sc.top = ARENA_HALF + 2;
    sc.near = 1;
    sc.far = 90;
    this.scene.add(moon);

    this._buildSky();
    this._buildArena();
    this._buildLights();
    this._buildSigns();
    this._buildSnow();

    // Muzzle flash light: always in the scene (intensity 0 when idle) so
    // turning it on never forces the shaders to recompile.
    this.muzzleLight = new THREE.PointLight(0xffc070, 0, 9, 1.6);
    this.scene.add(this.muzzleLight);
    this.fx = new Particles(this.scene);
    this.confetti = new Particles(this.scene, { additive: false, size: 0.16 });
    this.shakeAmt = 0;
    this.landDip = 0;

    this.avatars = new Map();
    this.effects = [];
    this.bob = 0;
    this.time = 0;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // ---------- scenery ----------

  _add(obj) {
    this.scene.add(obj);
    return obj;
  }

  _buildSky() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(150, 24, 12),
      new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }),
    );
    this.scene.add(sky);
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTexture(), fog: false, depthWrite: false }));
    moon.position.set(-80, 70, -60);
    moon.scale.set(16, 16, 1);
    this.scene.add(moon);
  }

  _buildArena() {
    const mat = (map) => new THREE.MeshLambertMaterial({ map });
    const snow = mat(snowTexture());
    const kinds = {
      wall: mat(brickTexture()),
      platform: mat(woodTexture()),
      stairs: mat(woodTexture()),
      cover: mat(hedgeTexture()),
      pillar: mat(candyTexture()),
    };
    const presents = PRESENTS.map(([paper, ribbon], i) => mat(presentTexture(paper, ribbon, 10 + i)));
    let presentIndex = 0;

    for (const b of BOXES) {
      const sx = b.max[0] - b.min[0];
      const sy = b.max[1] - b.min[1];
      const sz = b.max[2] - b.min[2];
      const cx = (b.min[0] + b.max[0]) / 2;
      const cy = (b.min[1] + b.max[1]) / 2;
      const cz = (b.min[2] + b.max[2]) / 2;

      if (b.kind === 'tree') { this._addTree(cx, b.min[1], cz); continue; }
      if (b.kind === 'snowman') { this._addSnowman(cx, b.min[1], cz); continue; }

      let geo = new THREE.BoxGeometry(sx, sy, sz);
      let material;
      if (b.kind === 'crate') {
        material = presents[presentIndex++ % presents.length]; // one picture per face
      } else {
        worldUVs(geo, sx, sy, sz);
        const side = kinds[b.kind] || snow;
        // Snow settles on top of everything except the floor (already snow) and pillars.
        const top = b.kind === 'pillar' ? side : snow;
        material = b.kind === 'floor' ? snow : [side, side, top, side, side, side];
      }
      const m = new THREE.Mesh(geo, material);
      m.position.set(cx, cy, cz);
      m.castShadow = b.kind !== 'floor' && b.kind !== 'wall';
      m.receiveShadow = true;
      this.scene.add(m);

      if (b.kind === 'crate') {
        // Bow on top of each present
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 4, 8), new THREE.MeshLambertMaterial({ color: 0xffd54f }));
        bow.position.set(cx, b.max[1] + 0.08, cz);
        bow.rotation.y = Math.PI / 4;
        this.scene.add(bow);
      }
      geo = null;
    }
  }

  _addTree(x, y, z) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 1, 6), new THREE.MeshLambertMaterial({ color: 0x5b3a1e }));
    trunk.position.y = 0.5;
    g.add(trunk);
    const green = new THREE.MeshLambertMaterial({ color: 0x1f6b2e, flatShading: true });
    const tiers = [[2.1, 2.2, 1.6], [1.7, 1.9, 2.9], [1.25, 1.6, 4.0], [0.8, 1.3, 5.0]];
    const baubles = [0xd4202c, 0xffd23b, 0x3b8bff, 0xf5f5f5, 0xc23bff];
    let n = 0;
    for (const [r, h, ty] of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), green);
      cone.position.y = ty;
      cone.castShadow = true;
      g.add(cone);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + ty;
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 4), new THREE.MeshBasicMaterial({ color: baubles[n++ % baubles.length] }));
        b.position.set(Math.sin(a) * r * 0.85, ty - h / 2 + 0.15, Math.cos(a) * r * 0.85);
        g.add(b);
      }
    }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
    star.position.y = 5.9;
    g.add(star);
    this.star = star;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: GLOW, color: 0xffd36b, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
    }));
    glow.scale.setScalar(3.2);
    glow.position.y = 5.9;
    g.add(glow);
    this.starGlow = glow;
    // Warm glow from the tree lights onto the snow around it.
    const warm = new THREE.PointLight(0xffb45a, 6, 11, 1.5);
    warm.position.y = 2.5;
    g.add(warm);
    this.treeLight = warm;
    g.position.set(x, y, z);
    this.scene.add(g);
  }

  _addSnowman(x, y, z) {
    const g = new THREE.Group();
    const white = new THREE.MeshLambertMaterial({ color: 0xf2f5fa, flatShading: true });
    const black = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });
    for (const [r, h] of [[0.55, 0.5], [0.4, 1.15], [0.28, 1.6]]) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), white);
      s.position.y = h;
      s.castShadow = true;
      g.add(s);
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.25, 5), new THREE.MeshLambertMaterial({ color: 0xff7a1a }));
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.6, 0.32);
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.3, 8), black);
    hat.position.y = 1.95;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 8), black);
    rim.position.y = 1.82;
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 4, 10), new THREE.MeshLambertMaterial({ color: 0xd4202c }));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.38;
    g.add(nose, hat, rim, scarf);
    g.position.set(x, y, z);
    g.lookAt(0, y, 0); // face the middle
    this.scene.add(g);
  }

  /** Strings of fairy lights along the top of the outer walls; they twinkle in turn. */
  _buildLights() {
    const H = ARENA_HALF;
    const spots = [];
    for (let t = -H + 0.6; t < H; t += 1.1) {
      spots.push([t, -H + 0.1], [t, H - 0.1], [-H + 0.1, t], [H - 0.1, t]);
    }
    const geo = new THREE.SphereGeometry(0.11, 6, 4);
    this.bulbs = LIGHT_COLORS.map((c) => {
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: c, fog: false }), spots.length);
      mesh.count = 0;
      this.scene.add(mesh);
      return mesh;
    });
    const m = new THREE.Matrix4();
    const glowSpots = LIGHT_COLORS.map(() => []);
    spots.forEach(([x, z], i) => {
      // Gentle sag between nail points
      const y = 5.75 - Math.abs(Math.sin((x + z) * 1.4)) * 0.18;
      const bulb = this.bulbs[i % LIGHT_COLORS.length];
      bulb.setMatrixAt(bulb.count++, m.makeTranslation(x, y, z));
      glowSpots[i % LIGHT_COLORS.length].push(new THREE.Vector3(x, y, z));
    });
    this.halos = glowSpots.map((p, i) => this._add(halos(p, LIGHT_COLORS[i], 0.9)));
  }

  /**
   * A Christmas billboard on top of each outer wall, facing into the arena.
   * Purely scenery: nothing collides with them. Text set by setSignText().
   */
  _buildSigns() {
    const H = ARENA_HALF;
    const SW = 12; // board width (m)
    const SH = 3; // board height (m)
    const LIFT = 6.7; // board bottom (wall tops are at 6 m)

    this.signCanvas = document.createElement('canvas');
    this.signCanvas.width = 1024;
    this.signCanvas.height = 256;
    drawSign(this.signCanvas, 'Merry Christmas!');
    this.signTexture = new THREE.CanvasTexture(this.signCanvas);
    this.signTexture.colorSpace = THREE.SRGBColorSpace;
    this.signTexture.anisotropy = 4;

    const face = new THREE.MeshBasicMaterial({ map: this.signTexture, fog: false });
    const back = new THREE.MeshLambertMaterial({ map: woodTexture() });
    const boardGeo = new THREE.BoxGeometry(SW, SH, 0.25);
    const candy = new THREE.MeshLambertMaterial({ map: candyTexture() });
    const postGeo = new THREE.CylinderGeometry(0.16, 0.16, LIFT - 6 + SH * 0.6, 8);
    const snow = new THREE.MeshLambertMaterial({ color: 0xf4f8ff });
    const lumpGeo = new THREE.SphereGeometry(0.32, 8, 6);
    const bulbGeo = new THREE.SphereGeometry(0.12, 6, 4);
    const bulbSpots = [];

    const placements = [
      [0, -H - 0.5, 0], [0, H + 0.5, Math.PI], [-H - 0.5, 0, Math.PI / 2], [H + 0.5, 0, -Math.PI / 2],
    ];
    for (const [x, z, rotY] of placements) {
      const sign = new THREE.Group();
      // BoxGeometry face order: +x -x +y -y +z -z. +z faces the arena.
      const board = new THREE.Mesh(boardGeo, [back, back, back, back, face, back]);
      board.position.y = LIFT + SH / 2;
      sign.add(board);
      for (const px of [-SW / 2 + 1.2, SW / 2 - 1.2]) {
        const post = new THREE.Mesh(postGeo, candy);
        post.position.set(px, 6 + postGeo.parameters.height / 2, -0.25);
        sign.add(post);
      }
      // Lumpy snow along the top
      const cap = new THREE.Mesh(new THREE.BoxGeometry(SW + 0.2, 0.22, 0.5), snow);
      cap.position.y = LIFT + SH + 0.1;
      sign.add(cap);
      for (let i = 0; i < 14; i++) {
        const lump = new THREE.Mesh(lumpGeo, snow);
        lump.position.set(-SW / 2 + 0.4 + i * (SW - 0.8) / 13, LIFT + SH + 0.15, 0);
        lump.scale.set(1.2 + (i % 3) * 0.25, 0.55 + ((i * 7) % 4) * 0.1, 0.8);
        sign.add(lump);
      }
      sign.position.set(x, 0, z);
      sign.rotation.y = rotY;
      sign.updateMatrixWorld(true);
      // Fairy lights along the bottom edge, in world space for the shared twinkle.
      for (let i = 0; i < 17; i++) {
        const v = new THREE.Vector3(-SW / 2 + 0.4 + i * (SW - 0.8) / 16, LIFT - 0.12, 0.2);
        bulbSpots.push(sign.localToWorld(v));
      }
      this.scene.add(sign);
    }

    // Same colours and twinkle as the wall lights (see _animateScenery).
    this.signBulbs = LIGHT_COLORS.map((c) => {
      const mesh = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: c, fog: false }), bulbSpots.length);
      mesh.count = 0;
      this.scene.add(mesh);
      return mesh;
    });
    const m = new THREE.Matrix4();
    const glowSpots = LIGHT_COLORS.map(() => []);
    bulbSpots.forEach((v, i) => {
      const bulb = this.signBulbs[i % LIGHT_COLORS.length];
      bulb.setMatrixAt(bulb.count++, m.makeTranslation(v.x, v.y, v.z));
      glowSpots[i % LIGHT_COLORS.length].push(v);
    });
    this.signHalos = glowSpots.map((p, i) => this._add(halos(p, LIGHT_COLORS[i], 0.9)));
  }

  /** What the billboards say: the host's title, or a festive default. */
  setSignText(text) {
    drawSign(this.signCanvas, text || 'Merry Christmas!');
    this.signTexture.needsUpdate = true;
  }

  _buildSnow() {
    const N = 1400;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * (ARENA_HALF + 4);
      pos[i * 3 + 1] = Math.random() * 18;
      pos[i * 3 + 2] = (Math.random() * 2 - 1) * (ARENA_HALF + 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snow = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.9 }));
    this.scene.add(this.snow);
  }

  _animateScenery(dt) {
    this.time += dt;
    const pos = this.snow.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * (1.1 + (i % 5) * 0.15);
      if (y < 0) y += 18;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(this.time * 0.7 + i) * dt * 0.25);
    }
    pos.needsUpdate = true;

    // Each colour of fairy light dims in turn.
    const phase = Math.floor(this.time * 1.6) % LIGHT_COLORS.length;
    this.bulbs.forEach((b, i) => {
      b.material.color.set(LIGHT_COLORS[i]).multiplyScalar(i === phase ? 0.25 : 1);
      this.halos[i].material.opacity = i === phase ? 0.12 : 0.75;
    });
    this.signBulbs.forEach((b, i) => {
      const off = i === (phase + 2) % LIGHT_COLORS.length;
      b.material.color.set(LIGHT_COLORS[i]).multiplyScalar(off ? 0.25 : 1);
      this.signHalos[i].material.opacity = off ? 0.12 : 0.75;
    });
    if (this.star) this.star.rotation.y += dt;
    if (this.starGlow) {
      const pulse = 1 + Math.sin(this.time * 2.2) * 0.12;
      this.starGlow.scale.setScalar(3.2 * pulse);
      this.treeLight.intensity = 5.5 + Math.sin(this.time * 3.1) * 0.6 + Math.sin(this.time * 7.3) * 0.3;
    }
  }

  // ---------- display ----------

  /** Chunky pixels: render at low resolution and scale up without smoothing. */
  setRetro(on) {
    this.retro = on;
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const ratio = this.retro ? Math.min(1, RETRO_HEIGHT / h) : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h);
    this.canvas.style.imageRendering = this.retro ? 'pixelated' : 'auto';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- players ----------

  _createAvatar(p) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color: p.color });
    const dark = new THREE.MeshLambertMaterial({ color: 0x33363d });
    const skin = new THREE.MeshLambertMaterial({ color: 0xf0c8a0 });
    const shadowed = (m) => { m.castShadow = true; return m; };

    // Legs pivot at the hip, so shift the geometry down by half its height.
    const legGeo = new THREE.BoxGeometry(0.22, 0.8, 0.25).translate(0, -0.4, 0);
    const legL = shadowed(new THREE.Mesh(legGeo, dark));
    const legR = shadowed(new THREE.Mesh(legGeo, dark));
    legL.position.set(-0.14, 0.8, 0);
    legR.position.set(0.14, 0.8, 0);
    const torso = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.6, 0.34), mat));
    torso.position.y = 1.1;
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.36), dark);
    belt.position.y = 0.88;
    const head = new THREE.Group();
    head.position.y = 1.55;
    const skull = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), skin));
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.02), new THREE.MeshBasicMaterial({ color: 0x111111 }));
    eyes.position.set(0, 0.04, -0.175);
    const beard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.04), new THREE.MeshLambertMaterial({ color: 0xf5f5f5 }));
    beard.position.set(0, -0.11, -0.18);
    head.add(skull, eyes, beard, santaHat());
    const arm = new THREE.Group();
    arm.position.set(0.3, 1.3, -0.1);
    const gun = pistolModel();
    gun.position.set(0, -0.05, -0.2);
    arm.add(gun);
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    shield.position.y = PLAYER_HEIGHT / 2;
    const tag = nameTag(p.name, p.color);
    tag.sprite.position.y = PLAYER_HEIGHT + 0.4;
    g.add(legL, legR, torso, belt, head, arm, shield, tag.sprite);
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
    const v = new THREE.Vector3(0, -0.02, -0.38);
    a.arm.localToWorld(v);
    return v;
  }

  /** Where my shots appear to leave from: roughly the handgun's barrel (see gun.js). */
  myMuzzle() {
    return this.camera.localToWorld(new THREE.Vector3(0.13, -0.06, -0.75));
  }

  // ---------- effects ----------

  /**
   * A shot: a bright tracer with a coloured glow, a flash of light at the
   * muzzle and a spray of particles where it lands. hitPlayer: it struck
   * someone (red and gold sparks instead of a puff of snow).
   */
  addTracer(from, to, color = 0xfff0a0, hitPlayer = false) {
    const a = from.clone ? from : new THREE.Vector3(...from);
    const b = to.clone ? to : new THREE.Vector3(...to);
    const len = a.distanceTo(b);
    if (len < 0.01) return;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.025, len),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, fog: false }),
    );
    const glow = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.11, len),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, fog: false, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    for (const m of [core, glow]) {
      m.position.copy(mid);
      m.lookAt(b);
      this.scene.add(m);
    }
    this.effects.push({ mesh: core, life: 0.08, max: 0.08 });
    this.effects.push({ mesh: glow, life: 0.16, max: 0.16, thin: true });

    // Light the surroundings for a moment, like a real muzzle flash.
    this.muzzleLight.position.copy(a);
    this.muzzleLight.intensity = 14;

    const back = a.clone().sub(b).normalize();
    if (hitPlayer) {
      this.fx.burst(b, { count: 18, colors: [0xff3b3b, 0xffd23b, 0xffffff], speed: 4, life: 0.45, dir: back, gravity: 0.8 });
    } else {
      // Snow kicked up where the shot lands, plus a few hot sparks.
      this.fx.burst(b, { count: 14, colors: [0x6c7890, 0x8a94a8, 0x5a6680], speed: 2.4, life: 0.7, dir: back, gravity: 0.5, drag: 3 });
      this.fx.burst(b, { count: 5, colors: [0xffd27a, 0xffaa44], speed: 5, life: 0.22, dir: back, gravity: 1.5 });
    }
  }

  /** Someone was knocked out: a burst of festive confetti and a puff of snow. */
  knockoutBurst(id, fallback, color) {
    const a = this.avatars.get(id);
    const p = a && a.group.visible ? a.pos.clone() : new THREE.Vector3(...fallback);
    p.y += 1;
    const c = new THREE.Color(color).getHex();
    this.confetti.burst(p, { count: 110, colors: [c, c, 0xffd23b, 0xe0232f, 0x1f9a45, 0xffffff], speed: 6, life: 2.2, up: 1.6, gravity: 0.6, drag: 1.6 });
    this.fx.burst(p, { count: 30, colors: [0xffe08a, 0xffffff], speed: 7, life: 0.5, gravity: 0.2 });
    this.fx.burst(p.setY(p.y - 0.6), { count: 40, colors: [0x8a94a8, 0x6c7890], speed: 3, life: 1.1, up: 0.4, gravity: 0.2, drag: 2.5, spread: 1.4 });
  }

  /** Camera shake (0..1), e.g. when hurt. */
  shake(amount) {
    this.shakeAmt = Math.min(1, Math.max(this.shakeAmt, amount));
  }

  /** Dip the view a little after landing from a jump. */
  land(speed) {
    this.landDip = Math.min(0.18, speed * 0.018);
  }

  updateEffects(dt) {
    this._animateScenery(dt);
    this.fx.update(dt);
    this.confetti.update(dt);
    this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 160);
    this.effects = this.effects.filter((e) => {
      e.life -= dt;
      if (e.life <= 0) {
        this.scene.remove(e.mesh);
        e.mesh.geometry.dispose();
        e.mesh.material.dispose();
        return false;
      }
      e.mesh.material.opacity = e.life / e.max;
      if (e.grow) e.mesh.scale.setScalar(1 + (1 - e.life / e.max) * 2.5);
      if (e.thin) e.mesh.scale.set(e.life / e.max, e.life / e.max, 1);
      return true;
    });
  }

  // ---------- cameras ----------

  /** First-person camera at the player's eye. */
  setFirstPerson(body, yaw, pitch, moving, dt) {
    this.bob += moving ? dt * 10 : 0;
    const bobY = moving ? Math.sin(this.bob) * 0.03 : 0;
    this.landDip = Math.max(0, this.landDip - dt * 0.6);
    const dip = Math.sin(Math.min(1, this.landDip / 0.18) * Math.PI) * this.landDip;
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 3);
    const s = this.shakeAmt * this.shakeAmt * 0.05;
    const rx = (Math.random() - 0.5) * s;
    const ry = (Math.random() - 0.5) * s;
    this.camera.position.set(body.x, body.y + EYE_HEIGHT + bobY * 0.5 - dip, body.z);
    this.camera.rotation.set(pitch + rx, yaw + ry, Math.sin(this.bob * 0.5) * (moving ? 0.004 : 0));
  }

  /** Lying on the floor after being shot. */
  setDeathCam(body, yaw, t) {
    const drop = Math.min(t * 2, 1);
    this.camera.position.set(body.x, body.y + EYE_HEIGHT - drop * 1.25, body.z);
    this.camera.rotation.set(-0.2 * drop, yaw, drop * 0.6);
  }

  /** Slowly orbiting overview for lobbies and spectators. */
  setOverview(time) {
    const a = time * 0.08;
    this.camera.position.set(Math.sin(a) * 30, 22, Math.cos(a) * 30);
    this.camera.rotation.set(-0.6, a, 0);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
