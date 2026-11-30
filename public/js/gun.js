// First-person handgun drawn as a 2D pixel-art sprite at the bottom of the
// screen, classic-shooter style. Two frames (idle / firing), bobbing as you
// walk and kicking down when fired.

import { drawGun } from './pixelart.js';

export class Gun {
  constructor(canvas) {
    this.canvas = canvas;
    this.canvas.width = this.canvas.height = 64;
    this.g = canvas.getContext('2d');
    this.flash = 0;
    this.bob = 0;
    this.frame = null;
    this._draw(false);
  }

  _draw(firing) {
    if (this.frame === firing) return;
    this.frame = firing;
    drawGun(this.g, firing);
  }

  kick() {
    this.flash = 0.07;
  }

  update(dt, visible, moving) {
    this.canvas.hidden = !visible;
    if (!visible) return;
    this.flash -= dt;
    this._draw(this.flash > 0);
    if (moving) this.bob += dt * 9;
    // Sway in a figure-of-eight while walking, settle when standing still.
    const x = moving ? Math.sin(this.bob * 0.5) * 3 : 0;
    const y = moving ? Math.abs(Math.cos(this.bob * 0.5)) * 2.5 : 0;
    this.canvas.style.transform = `translate(calc(-50% + ${x}%), ${y}%)`;
  }
}
