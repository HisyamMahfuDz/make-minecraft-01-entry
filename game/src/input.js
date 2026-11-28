// Keyboard and mouse, kept apart from what they mean: the page's keys become a small movement state,
// the locked pointer becomes look deltas, and clicks and hotbar keys are passed to the game's handlers.

export class Input {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.keys = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.locked = false;
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      this.keys.add(event.code);
      if (event.code === 'KeyE') this.handlers.plant?.();
      if (event.code === 'KeyR') this.handlers.restart?.();
      if (event.code === 'Enter' && this.handlers.enter) this.handlers.enter();
      if (event.code.startsWith('Digit')) {
        const n = Number(event.code.slice(5));
        if (n >= 1 && n <= 6) this.handlers.slot?.(n - 1);
      }
      if (event.code === 'Space' && this.locked) event.preventDefault();
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      this.handlers.lockChange?.(this.locked);
    });

    window.addEventListener('mousemove', (event) => {
      if (!this.locked) return;
      this.lookX += event.movementX;
      this.lookY += event.movementY;
    });

    this.canvas.addEventListener('mousedown', (event) => {
      if (!this.locked) return;
      if (event.button === 0) this.handlers.breakBlock?.();
      if (event.button === 2) this.handlers.placeBlock?.();
      if (event.button === 1) this.handlers.plant?.();
    });
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    window.addEventListener('wheel', (event) => {
      if (!this.locked) return;
      this.handlers.cycleSlot?.(Math.sign(event.deltaY));
    }, { passive: true });
  }

  requestLock() {
    if (document.pointerLockElement !== this.canvas) {
      const result = this.canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    }
  }

  releaseLock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  /** Take this frame's accumulated look, leaving the counters empty for the next frame. */
  takeLook() {
    const out = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  /** Movement for a frame: forward/right in [-1, 1], plus jump and sprint. */
  move() {
    const down = (code) => this.keys.has(code);
    const forward = (down('KeyW') || down('ArrowUp') ? 1 : 0) - (down('KeyS') || down('ArrowDown') ? 1 : 0);
    const right = (down('KeyD') || down('ArrowRight') ? 1 : 0) - (down('KeyA') || down('ArrowLeft') ? 1 : 0);
    return {
      forward,
      right,
      jump: down('Space'),
      sprint: down('ShiftLeft') || down('ShiftRight'),
    };
  }

  clear() {
    this.keys.clear();
    this.lookX = 0;
    this.lookY = 0;
  }
}
