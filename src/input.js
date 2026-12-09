// One-finger controls in four directions, with free movement.
//  - Drag: the character follows your finger smoothly, anywhere in the flight
//    area, so small precise adjustments are easy.
//  - Quick flick: the character glides a full cell in that direction.
//  - Keyboard: tap an arrow / WASD to glide a cell, hold it to keep flying.
import { ROAM_X, ROAM_Y } from './config.js';

const FLICK_MS = 220; // a gesture shorter than this can be a flick

export class Input {
  constructor(el, { onStart, onDrag, onFlick, onPause }) {
    this.el = el;
    this.onStart = onStart; // () => remember where the gesture began
    this.onDrag = onDrag; // (dx, dy) in world units; +y is up
    this.onFlick = onFlick; // (dx, dy) -1/0/+1 each; dy +1 is down
    this.enabled = false;
    this.pointerId = null;
    this.held = { x: 0, y: 0 }; // keys held down
    this.keyDown = {};

    const isUi = (e) => e.target.closest && e.target.closest('button, .overlay');

    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled || isUi(e)) return;
      this.pointerId = e.pointerId;
      this.sx = this.lx = e.clientX;
      this.sy = this.ly = e.clientY;
      this.st = performance.now();
      this.onStart && this.onStart();
    });

    el.addEventListener('pointermove', (e) => {
      if (!this.enabled || e.pointerId !== this.pointerId) return;
      const { kx, ky } = this.scale();
      this.onDrag((e.clientX - this.lx) * kx, -(e.clientY - this.ly) * ky);
      this.lx = e.clientX;
      this.ly = e.clientY;
    });

    const end = (e) => {
      if (e.pointerId !== this.pointerId) return;
      this.pointerId = null;
      if (!this.enabled) return;
      const dx = e.clientX - this.sx;
      const dy = e.clientY - this.sy;
      const quick = performance.now() - this.st < FLICK_MS;
      const far = Math.max(Math.abs(dx), Math.abs(dy)) > this.flickMin();
      if (quick && far) {
        // Flicks move along the dominant axis only, so a slightly diagonal
        // swipe doesn't drift into the wrong cell.
        if (Math.abs(dx) > Math.abs(dy)) this.onFlick(Math.sign(dx), 0);
        else this.onFlick(0, Math.sign(dy));
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    // Stop the page from scrolling / bouncing on mobile.
    el.addEventListener('touchmove', (e) => {
      if (!(e.target.closest && e.target.closest('.scroll'))) e.preventDefault();
    }, { passive: false });

    const keys = {
      ArrowUp: [0, -1], w: [0, -1], W: [0, -1],
      ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
      ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0],
      ArrowRight: [1, 0], d: [1, 0], D: [1, 0],
    };
    const refreshHeld = () => {
      this.held.x = 0;
      this.held.y = 0;
      for (const k of Object.keys(this.keyDown)) {
        this.held.x += keys[k][0];
        this.held.y -= keys[k][1];
      }
    };
    window.addEventListener('keydown', (e) => {
      const k = keys[e.key];
      if (k && this.enabled) {
        e.preventDefault();
        if (e.repeat || this.keyDown[e.key]) return;
        this.keyDown[e.key] = performance.now();
        refreshHeld();
        this.onStart && this.onStart();
        this.onFlick(k[0], k[1]);
      } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        onPause && onPause();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (keys[e.key]) {
        delete this.keyDown[e.key];
        refreshHeld();
      }
    });
    window.addEventListener('blur', () => {
      this.keyDown = {};
      refreshHeld();
    });
  }

  // Keys held longer than a tap keep the character flying in that direction.
  heldGlide() {
    const now = performance.now();
    const long = Object.values(this.keyDown).some((t) => now - t > 180);
    return long ? this.held : null;
  }

  // Finger pixels -> world units. Sweeping ~45% of the screen height covers
  // the full height of the flight area; the width is scaled the same way.
  scale() {
    const h = this.el.clientHeight || 800;
    const w = this.el.clientWidth || 450;
    return { ky: (ROAM_Y * 2) / (h * 0.45), kx: (ROAM_X * 2) / (w * 0.7) };
  }

  flickMin() {
    return Math.max(18, Math.min(40, this.el.clientHeight * 0.035));
  }
}
