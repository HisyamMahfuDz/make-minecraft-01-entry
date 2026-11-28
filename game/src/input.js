// Keyboard, mouse and pointer lock. Input only reports what happened; the game
// decides what breaking, placing, planting and hotbar keys mean.

export class Input {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.keys = new Set();
    this.locked = false;
    this.enabled = true;
    this.mouseX = 0;
    this.mouseY = 0;

    this.onKeyDown = (event) => this.handleKeyDown(event);
    this.onKeyUp = (event) => this.keys.delete(event.code);
    this.onMouseDown = (event) => this.handleMouseDown(event);
    this.onMouseMove = (event) => this.handleMouseMove(event);
    this.onPointerLockChange = () => this.handleLockChange();
    this.onContextMenu = (event) => event.preventDefault();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  handleKeyDown(event) {
    if (event.repeat) {
      this.keys.add(event.code);
      return;
    }
    this.keys.add(event.code);
    const h = this.handlers;
    if (event.code === 'KeyR') h.onRestart?.();
    if (event.code === 'KeyE') h.onPlant?.();
    if (event.code === 'KeyM') h.onMute?.();
    if (event.code === 'Escape') h.onEscape?.();
    if (event.code === 'Space') event.preventDefault();
    if (/^Digit[1-6]$/.test(event.code)) {
      h.onHotbar?.(Number(event.code.slice(5)) - 1);
    }
    if (event.code === 'ArrowUp' || event.code === 'ArrowDown') event.preventDefault();
  }

  handleMouseDown(event) {
    if (!this.enabled) return;
    if (!this.locked) {
      this.requestLock();
      return;
    }
    if (event.button === 0) this.handlers.onBreak?.();
    if (event.button === 2) {
      event.preventDefault();
      this.handlers.onPlace?.();
    }
    if (event.button === 1) {
      event.preventDefault();
      this.handlers.onPick?.();
    }
  }

  handleMouseMove(event) {
    if (!this.locked) return;
    this.mouseX += event.movementX || 0;
    this.mouseY += event.movementY || 0;
    this.handlers.onLook?.(event.movementX || 0, event.movementY || 0);
  }

  handleLockChange() {
    this.locked = document.pointerLockElement === this.canvas;
    this.handlers.onLockChange?.(this.locked);
  }

  requestLock() {
    if (document.pointerLockElement !== this.canvas) {
      const request = this.canvas.requestPointerLock?.();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    }
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  // Movement intent, read every frame by the game.
  movement() {
    const k = this.keys;
    return {
      forward: k.has('KeyW') || k.has('ArrowUp'),
      back: k.has('KeyS') || k.has('ArrowDown'),
      left: k.has('KeyA') || k.has('ArrowLeft'),
      right: k.has('KeyD') || k.has('ArrowRight'),
      jump: k.has('Space'),
      sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
    };
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }
}
