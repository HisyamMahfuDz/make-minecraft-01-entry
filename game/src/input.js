// Keyboard, mouse and pointer-lock wiring. This file translates hardware into
// game intents (move axes, break, place, plant, hotbar) and owns mouse look.

export class Input {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    this.keys = new Set();
    this.sensitivity = 0.0022;
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onMouseDown = this.onMouseDown.bind(this);
    this.onWheel = this.onWheel.bind(this);
    this.onBlur = this.onBlur.bind(this);
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      this.game.onPointerLockChange(locked);
    });
  }

  get locked() {
    return document.pointerLockElement === this.canvas;
  }

  movement() {
    if (!this.game.canControl()) return { forward: 0, strafe: 0, jump: false };
    const k = this.keys;
    const forward = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const strafe = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    return { forward, strafe, jump: k.has('Space') };
  }

  onKeyDown(event) {
    const code = event.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) {
      event.preventDefault();
    }
    if (this.keys.has(code)) return;
    this.keys.add(code);
    const game = this.game;

    if (code === 'Enter' && game.state === 'title') {
      game.start();
      return;
    }
    if (code === 'KeyR' && (game.state === 'won' || game.state === 'lost')) {
      game.restart();
      return;
    }
    if (code === 'KeyE' && game.state === 'play' && !game.paused) {
      game.plantSeed();
      return;
    }
    if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4' || code === 'Digit5' || code === 'Digit6') {
      game.selectSlot(Number(code.slice(5)) - 1);
      return;
    }
    if (code === 'Escape' && game.state === 'play' && this.locked) {
      document.exitPointerLock();
    }
    if (code === 'KeyM') {
      game.audio.muted = !game.audio.muted;
      game.toast(game.audio.muted ? 'Sound off' : 'Sound on');
    }
  }

  onKeyUp(event) {
    this.keys.delete(event.code);
  }

  onMouseMove(event) {
    if (!this.locked || this.game.state !== 'play' || this.game.shotMode) return;
    const player = this.game.player;
    player.yaw -= event.movementX * this.sensitivity;
    player.pitch -= event.movementY * this.sensitivity;
    const limit = Math.PI / 2 - 0.02;
    player.pitch = Math.max(-limit, Math.min(limit, player.pitch));
  }

  onMouseDown(event) {
    const game = this.game;
    if (game.state !== 'play' || game.shotMode) return;
    if (!this.locked) {
      game.requestLock();
      return;
    }
    if (event.button === 0) game.breakBlock();
    else if (event.button === 2) game.placeBlock();
    else if (event.button === 1) event.preventDefault();
  }

  onWheel(event) {
    if (this.game.state !== 'play' || this.game.shotMode) return;
    event.preventDefault();
    const dir = Math.sign(event.deltaY);
    this.game.selectSlot((this.game.slot + dir + 6) % 6);
  }

  onBlur() {
    this.keys.clear();
  }
}
