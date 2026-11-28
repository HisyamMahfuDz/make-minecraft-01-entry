// Pointer-lock and keyboard input. This module only collects intent; main.js
// decides what a click or a key does in the current game state.

export class Input {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.keys = new Set();
    this.forward = 0;
    this.strafe = 0;
    this.jump = false;
    this.sprint = false;
    this.lookX = 0;
    this.lookY = 0;
    this.locked = false;

    this.onKeyDown = (event) => {
      if (event.repeat) {
        if (event.code === 'Space' || event.code === 'KeyE') event.preventDefault();
        return;
      }
      this.keys.add(event.code);
      this.readAxes();
      const slot = /^Digit([1-6])$/.exec(event.code);
      if (slot) this.handlers.onSelect?.(Number(slot[1]) - 1);
      if (event.code === 'KeyE') this.handlers.onPlant?.();
      if (event.code === 'KeyR') this.handlers.onRestart?.();
      if (event.code === 'Space') event.preventDefault();
      if (event.code === 'Escape') document.exitPointerLock?.();
      if (event.code === 'KeyP') this.handlers.onToggleHud?.();
    };

    this.onKeyUp = (event) => {
      this.keys.delete(event.code);
      this.readAxes();
    };

    this.onMouseMove = (event) => {
      if (document.pointerLockElement !== this.canvas) return;
      this.lookX += event.movementX || 0;
      this.lookY += event.movementY || 0;
    };

    this.onMouseDown = (event) => {
      if (document.pointerLockElement !== this.canvas) {
        if (this.handlers.canPlay?.()) this.requestLock();
        else return;
      }
      if (event.button === 0) this.handlers.onBreak?.();
      if (event.button === 2) this.handlers.onPlace?.();
    };

    this.onContext = (event) => event.preventDefault();

    this.onLockChange = () => {
      this.locked = document.pointerLockElement === this.canvas;
      this.handlers.onLockChange?.(this.locked);
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.readAxes();
    });
    document.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('mousedown', this.onMouseDown);
    canvas.addEventListener('contextmenu', this.onContext);
    document.addEventListener('pointerlockchange', this.onLockChange);
  }

  readAxes() {
    this.forward = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    this.strafe = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    this.jump = this.keys.has('Space');
    this.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  requestLock() {
    try {
      const result = this.canvas.requestPointerLock?.();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // pointer lock can be refused (headless browsers, iFrames); the game still runs
    }
  }

  takeLook(sensitivity = 0.0024) {
    const look = { x: this.lookX * sensitivity, y: this.lookY * sensitivity };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  clearLook() {
    this.lookX = 0;
    this.lookY = 0;
  }
}
