// On-screen controls for iPads (and other touch screens). Only switched on
// when the device is detected as one, so Mac players never see them.
//
//   left half:   a thumb joystick wherever you put your thumb (move / strafe)
//   right half:  drag to turn
//   FIRE:        hold to shoot; drag while holding to turn at the same time
//   JUMP, ↻ (spin round 180° to face behind you), pause and scores buttons
//
// Aiming up/down is left to the same auto-aim keyboard players get.

const STICK_RADIUS = 60; // px the knob can travel from the centre
const DEAD_ZONE = 0.15;

/**
 * iPads, including iPadOS Safari pretending to be a Mac ("Request Desktop
 * Website", the default), plus iPhones and Android tablets. Macs report no
 * touch points, so they never match. Override with ?touch=1 or ?touch=0.
 */
export function isTouchDevice() {
  const q = new URLSearchParams(location.search).get('touch');
  if (q === '1') return true;
  if (q === '0') return false;
  const ua = navigator.userAgent;
  const touchPoints = navigator.maxTouchPoints || 0;
  if (/iPad|iPhone|iPod|Android/.test(ua)) return true;
  return /Macintosh/.test(ua) && touchPoints > 1;
}

export class TouchControls {
  /**
   * @param {HTMLElement} root   the #touch layer
   * @param {object} opts
   *   turnSpeed(): the turn-speed setting (same slider as the arrow keys)
   *   onPause():  the pause button was tapped
   */
  constructor(root, { turnSpeed, onPause }) {
    this.root = root;
    this.turnSpeed = turnSpeed;
    this.forward = 0;
    this.strafe = 0;
    this.jump = false;
    this.fire = false;
    this.scores = false;
    this.turn = 0; // radians of turning waiting to be applied
    this.spin = 0; // what's left of a 180° turn-around, played out over a few frames
    this.pointers = new Map(); // pointerId -> { role, x, y, ox, oy }

    this.base = root.querySelector('.stick-base');
    this.knob = root.querySelector('.stick-knob');
    const fireBtn = root.querySelector('.t-fire');
    const jumpBtn = root.querySelector('.t-jump');
    const scoresBtn = root.querySelector('.t-scores');
    const pauseBtn = root.querySelector('.t-pause');
    const spinBtn = root.querySelector('.t-spin');

    root.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const t = e.target;
      let role;
      if (fireBtn.contains(t)) role = 'fire';
      else if (jumpBtn.contains(t)) role = 'jump';
      else if (scoresBtn.contains(t)) role = 'scores';
      else if (pauseBtn.contains(t)) role = 'pause';
      else if (spinBtn.contains(t)) {
        if (!this.spin) this.spin = Math.PI;
        spinBtn.classList.add('down');
        setTimeout(() => spinBtn.classList.remove('down'), 150);
        return;
      }
      else role = e.clientX < window.innerWidth * 0.45 ? 'stick' : 'look';
      // Only one thumb on the joystick at a time.
      if (role === 'stick' && [...this.pointers.values()].some((p) => p.role === 'stick')) role = 'look';
      try { root.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      this.pointers.set(e.pointerId, { role, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY });
      if (role === 'stick') this._showStick(e.clientX, e.clientY);
      this._sync();
    });
    root.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      e.preventDefault();
      if (p.role === 'look' || p.role === 'fire') {
        // Same feel as the arrow keys' turn-speed slider (default 2.4).
        this.turn -= (e.clientX - p.x) * 0.0042 * (this.turnSpeed() / 2.4);
      }
      p.x = e.clientX;
      p.y = e.clientY;
      if (p.role === 'stick') this._moveStick(p);
    });
    const end = (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      this.pointers.delete(e.pointerId);
      this._sync();
      if (p.role === 'pause' && e.type === 'pointerup') onPause();
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('lostpointercapture', end);
    // No long-press menu or text selection on the controls.
    root.addEventListener('contextmenu', (e) => e.preventDefault());

    this.fireBtn = fireBtn;
    this.jumpBtn = jumpBtn;
  }

  /** Turning since the last call, in radians. */
  takeTurn(dt) {
    let t = this.turn;
    this.turn = 0;
    if (this.spin > 0) {
      const step = Math.min(this.spin, 13 * dt); // 180° in about a quarter of a second
      this.spin -= step;
      t += step;
    }
    return t;
  }

  /** Show or hide the controls; hiding lets go of everything. */
  setVisible(on) {
    if (this.root.hidden === !on) return;
    this.root.hidden = !on;
    if (!on) {
      this.pointers.clear();
      this.turn = 0;
      this.spin = 0;
      this._sync();
    }
  }

  _showStick(x, y) {
    this.base.style.left = `${x}px`;
    this.base.style.top = `${y}px`;
    this.knob.style.transform = 'translate(-50%, -50%)';
  }

  _moveStick(p) {
    let dx = p.x - p.ox;
    let dy = p.y - p.oy;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) { dx *= STICK_RADIUS / len; dy *= STICK_RADIUS / len; }
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    const mag = Math.min(1, len / STICK_RADIUS);
    if (mag < DEAD_ZONE) { this.forward = 0; this.strafe = 0; return; }
    this.forward = -dy / STICK_RADIUS;
    this.strafe = dx / STICK_RADIUS;
  }

  _sync() {
    const roles = new Set([...this.pointers.values()].map((p) => p.role));
    this.fire = roles.has('fire');
    this.jump = roles.has('jump');
    this.scores = roles.has('scores');
    if (!roles.has('stick')) { this.forward = 0; this.strafe = 0; }
    this.base.hidden = !roles.has('stick');
    this.fireBtn.classList.toggle('down', this.fire);
    this.jumpBtn.classList.toggle('down', this.jump);
  }
}
