// Tiny pixel-art textures and HUD graphics, all drawn in code so there is
// nothing extra to download. Textures are small (32 px) and use nearest
// filtering for the chunky retro look.

import * as THREE from 'three';

// Seeded random so textures look the same every time.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function px(g, x, y, color, w = 1, h = 1) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function toTexture(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapNearestFilter;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Fill with a base colour plus random speckles from a palette. */
function speckle(g, size, base, palette, amount, rand) {
  px(g, 0, 0, base, size, size);
  for (let i = 0; i < size * size * amount; i++) {
    px(g, Math.floor(rand() * size), Math.floor(rand() * size), palette[Math.floor(rand() * palette.length)]);
  }
}

export function snowTexture() {
  const [c, g] = canvas(32);
  const r = rng(1);
  speckle(g, 32, '#e6edf6', ['#d8e2ee', '#f3f7fb', '#cfd9e7', '#eef3f9'], 0.45, r);
  for (let i = 0; i < 6; i++) px(g, Math.floor(r() * 32), Math.floor(r() * 32), '#ffffff');
  return toTexture(c);
}

export function brickTexture() {
  const [c, g] = canvas(32);
  const r = rng(2);
  px(g, 0, 0, '#4a3a37', 32, 32); // mortar
  const reds = ['#8e2f25', '#9b3a2c', '#7d2a22', '#a3442f'];
  for (let row = 0; row < 4; row++) {
    const off = row % 2 ? 8 : 0;
    for (let col = -1; col < 3; col++) {
      const x = col * 16 + off;
      const y = row * 8;
      px(g, x + 1, y + 1, reds[Math.floor(r() * reds.length)], 15, 7);
      px(g, x + 1, y + 1, 'rgba(255,255,255,0.12)', 15, 1); // top highlight
      px(g, x + 1, y + 7, 'rgba(0,0,0,0.18)', 15, 1); // bottom shade
    }
  }
  for (let i = 0; i < 90; i++) px(g, Math.floor(r() * 32), Math.floor(r() * 32), 'rgba(0,0,0,0.12)');
  return toTexture(c);
}

export function woodTexture() {
  const [c, g] = canvas(32);
  const r = rng(3);
  const browns = ['#8a5a32', '#7a4e2a', '#956339'];
  for (let row = 0; row < 4; row++) {
    px(g, 0, row * 8, browns[row % 3], 32, 8);
    px(g, 0, row * 8 + 7, '#4e3018', 32, 1);
    const joint = Math.floor(r() * 32);
    px(g, joint, row * 8, '#4e3018', 1, 7);
  }
  for (let i = 0; i < 70; i++) px(g, Math.floor(r() * 32), Math.floor(r() * 32), 'rgba(60,30,10,0.25)', 2, 1);
  return toTexture(c);
}

export function hedgeTexture() {
  const [c, g] = canvas(32);
  const r = rng(4);
  speckle(g, 32, '#1f5a2c', ['#174a23', '#2a6e37', '#235f30', '#33803f', '#123d1c'], 0.7, r);
  for (let i = 0; i < 7; i++) {
    const x = Math.floor(r() * 30);
    const y = Math.floor(r() * 30);
    px(g, x, y, '#c8202b', 2, 2);
    px(g, x, y, '#ff7b7b');
  }
  return toTexture(c);
}

export function candyTexture() {
  const [c, g] = canvas(32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const red = (x + y) % 16 < 7;
      let col = red ? '#d4202c' : '#f4f1ec';
      if (x < 3) col = red ? '#a8151f' : '#d6d2cc'; // rounded-edge shading
      px(g, x, y, col);
    }
  }
  return toTexture(c);
}

export function presentTexture(paper, ribbon, seed) {
  const [c, g] = canvas(32);
  const r = rng(seed);
  px(g, 0, 0, paper, 32, 32);
  for (let i = 0; i < 24; i++) px(g, Math.floor(r() * 16) * 2, Math.floor(r() * 16) * 2, 'rgba(255,255,255,0.35)');
  px(g, 13, 0, ribbon, 6, 32);
  px(g, 0, 13, ribbon, 32, 6);
  px(g, 13, 0, 'rgba(0,0,0,0.2)', 1, 32);
  px(g, 0, 18, 'rgba(0,0,0,0.2)', 32, 1);
  px(g, 0, 0, 'rgba(0,0,0,0.25)', 32, 1);
  px(g, 0, 0, 'rgba(0,0,0,0.25)', 1, 32);
  return toTexture(c, false);
}

/** Dusk sky for a sphere: deep blue overhead, warm glow at the horizon, stars. */
export function skyTexture() {
  const [c, g] = canvas(256, 128);
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#060b1f');
  grad.addColorStop(0.35, '#16224a');
  grad.addColorStop(0.47, '#4a3a6b');
  grad.addColorStop(0.5, '#a3667a');
  grad.addColorStop(0.53, '#2a2a40');
  grad.addColorStop(1, '#15151f');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 128);
  const r = rng(5);
  for (let i = 0; i < 160; i++) {
    const y = Math.floor(r() * r() * 56); // more stars higher up
    px(g, Math.floor(r() * 256), y, r() < 0.2 ? '#ffffff' : 'rgba(255,255,255,0.55)');
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

export function moonTexture() {
  const [c, g] = canvas(32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x - 15.5, y - 15.5);
      if (d < 12) px(g, x, y, d > 10 ? '#d9dcc8' : (x * 7 + y * 3) % 11 === 0 ? '#e0e2cf' : '#f4f3e4');
      else if (d < 15) px(g, x, y, `rgba(240,240,220,${(15 - d) / 15 * 0.35})`);
    }
  }
  return toTexture(c, false);
}

// ---------------------------------------------------------------------------
// First-person handgun: a candy-striped pistol held in a gloved hand coming
// out of a red, fur-trimmed sleeve. 64x64 pixels, two frames.

export function drawGun(g, firing) {
  g.clearRect(0, 0, 64, 64);
  const k = firing ? 3 : 0; // recoil pushes everything down a little

  // Sleeve and fur cuff
  px(g, 19, 54 + k, '#b3161f', 26, 10);
  px(g, 19, 54 + k, '#8a0f17', 3, 10);
  px(g, 41, 54 + k, '#d42a33', 3, 10);
  px(g, 17, 47 + k, '#f2f2f2', 30, 8);
  px(g, 17, 54 + k, '#cfd5dc', 30, 1);
  for (let x = 17; x < 47; x += 3) px(g, x + (x % 2), 46 + k, '#f2f2f2', 2, 1); // fluffy edge
  for (let x = 18; x < 46; x += 4) px(g, x, 50 + k, '#dde2e8');

  // Thumb and gloved hand around the grip
  px(g, 20, 30 + k, '#5b3520', 5, 9);
  px(g, 20, 30 + k, '#7a4a2e', 5, 1);
  px(g, 22, 33 + k, '#5b3520', 21, 14);
  px(g, 22, 35 + k, '#7a4a2e', 21, 1);
  for (const x of [26, 30, 34, 38]) px(g, x, 36 + k, '#3e2414', 1, 9);
  px(g, 22, 46 + k, '#3e2414', 21, 1);

  // Slide, seen from behind
  px(g, 26, 12 + k, '#3a3f47', 13, 22);
  for (let y = 12; y < 34; y++) {
    for (let x = 26; x < 39; x++) if ((x + y) % 6 === 0) px(g, x, y + k, '#b71c1c'); // candy stripes
  }
  px(g, 26, 12 + k, '#262a30', 1, 22);
  px(g, 38, 12 + k, '#5a616b', 1, 22);
  px(g, 26, 12 + k, '#6b737e', 13, 1);
  for (const y of [25, 27, 29]) px(g, 28, y + k, '#22262b', 9, 1); // serrations
  px(g, 30, 30 + k, '#1c1f24', 5, 4); // hammer

  // Sights
  px(g, 26, 9 + k, '#2a2e34', 3, 3);
  px(g, 36, 9 + k, '#2a2e34', 3, 3);
  px(g, 31, 6 + k, '#4d545e', 3, 6);
  px(g, 32, 7 + k, '#ffffff');

  if (firing) {
    // Muzzle flash: a chunky star above the front sight
    const cx = 32;
    const cy = 5;
    for (let y = -10; y <= 10; y++) {
      for (let x = -10; x <= 10; x++) {
        const m = Math.abs(x) + Math.abs(y);
        const ray = (Math.abs(x) <= 1 && Math.abs(y) <= 10) || (Math.abs(y) <= 1 && Math.abs(x) <= 10);
        if (cy + y < 0 || (m > 7 && !ray)) continue;
        const col = m <= 2 ? '#ffffff' : m <= 5 ? '#ffe066' : '#ff9a1f';
        px(g, cx + x, cy + y, col);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Chunky 3x5 pixel digits for the status bar.

const GLYPHS = {
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111',
  4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001001001',
  8: '111101111101111', 9: '111101111001111', '%': '101001010100101', '-': '000000111000000',
};

/** Draw text (digits, %, -) into a canvas sized to fit, 1 canvas px per font px. */
export function drawPixelText(c, text, color) {
  const w = text.length * 4 + 1;
  if (c.width !== w) c.width = w;
  c.height = 7;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  [...text].forEach((ch, i) => {
    const bits = GLYPHS[ch];
    if (!bits) return;
    for (let b = 0; b < 15; b++) {
      if (bits[b] !== '1') continue;
      const x = i * 4 + (b % 3);
      const y = Math.floor(b / 3);
      px(g, x + 1, y + 1, 'rgba(0,0,0,0.6)'); // drop shadow
      px(g, x, y, color);
    }
  });
}

/** Little holly wreath with a bow in the player's colour (status bar centre). */
export function drawWreath(c, bow) {
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 16, 16);
  const r = rng(6);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d >= 4 && d <= 7.2) px(g, x, y, r() < 0.5 ? '#1f6b2e' : '#2e8a3e');
    }
  }
  for (const [x, y] of [[3, 4], [11, 3], [13, 9], [2, 10], [7, 1]]) px(g, x, y, '#e0262f');
  px(g, 5, 12, bow, 6, 3);
  px(g, 7, 12, '#ffffff', 2, 2);
}
