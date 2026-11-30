// Film-trailer intro shown while the game loads: a tagline, then the host's
// title slams in over the arena. Any key or tap goes into the game, with a
// boom and sleigh bells (browsers only allow sound after a key or tap).

import * as sfx from './audio.js';

const ENTER_AFTER = 3.4; // seconds before the "press any key" prompt shows

/**
 * @param {HTMLElement} el      the #splash overlay
 * @param {Promise<string>} titlePromise  the host's title ('' for none)
 * @param {() => void} onDone   called once the splash has gone
 */
export function runSplash(el, titlePromise, onDone = () => {}) {
  document.body.classList.add('splashing'); // already set in the HTML so nothing shows early
  const stopSnow = snowfall(el.querySelector('.splash-snow'));
  const title = el.querySelector('.splash-title span');
  const sub = el.querySelector('.splash-sub');
  let leaving = false;

  // Wait briefly for the title so the slam shows the right words.
  const timeout = new Promise((r) => setTimeout(() => r(''), 1200));
  Promise.race([titlePromise, timeout]).then((text) => {
    if (text) {
      title.textContent = text; // the host's text: never innerHTML
    } else {
      title.textContent = 'Xmas Shootup';
      sub.hidden = true;
    }
    el.classList.add('go');
  });

  function leave(e) {
    if (leaving) return;
    if (e) { e.preventDefault(); e.stopPropagation(); }
    leaving = true;
    sfx.unlockAudio(); // inside the key/tap, so the browser allows sound
    sfx.playSplash();
    el.classList.add('out');
    document.body.classList.remove('splashing'); // the menu appears as the splash fades
    removeEventListener('keydown', leave, true);
    el.removeEventListener('click', leave);
    setTimeout(() => { el.hidden = true; stopSnow(); onDone(); }, 900);
  }
  addEventListener('keydown', leave, true);
  el.addEventListener('click', leave);
  el.style.setProperty('--enter-after', `${ENTER_AFTER}s`);
}

/** Gently drifting snowflakes on a canvas. Returns a function that stops it. */
function snowfall(canvas) {
  const g = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let w = 0;
  let h = 0;
  const flakes = [];
  function size() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  size();
  addEventListener('resize', size);
  for (let i = 0; i < 220; i++) {
    const depth = Math.random();
    flakes.push({
      x: Math.random() * w, y: Math.random() * h, r: 0.6 + depth * 2.2,
      speed: 18 + depth * 70, drift: Math.random() * Math.PI * 2, a: 0.35 + depth * 0.6,
    });
  }
  let last = performance.now();
  let running = true;
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    g.clearRect(0, 0, w, h);
    for (const f of flakes) {
      f.y += f.speed * dt;
      f.drift += dt;
      f.x += Math.sin(f.drift) * f.r * 8 * dt;
      if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
      g.globalAlpha = f.a;
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      g.fill();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return () => { running = false; removeEventListener('resize', size); };
}
