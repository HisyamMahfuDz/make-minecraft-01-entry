// The first-person body. Feet-centred AABB, per-axis block collision, and the
// one special power of the world: bloomwood trunks can be climbed.

import { PHYSICS, RULES } from './config.js';
import { isClimbable, isSolid } from './blocks.js';

const EPS = 0.0015;

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = { x: 0.5, y: 50, z: 0.5 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = -0.08;
    this.onGround = false;
    this.climbing = false;
    this.walkPhase = 0;
    this.hurtFlash = 0;
    this.reset(world.spawn);
  }

  reset(spawn) {
    this.pos = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = Math.PI * 0.18;
    this.pitch = -0.06;
    this.onGround = false;
    this.climbing = false;
    this.hurtFlash = 0;
  }

  get eye() {
    return { x: this.pos.x, y: this.pos.y + PHYSICS.eye, z: this.pos.z };
  }

  forwardVector() {
    const cp = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cp,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cp,
    };
  }

  boxCollides(x, y, z) {
    const r = PHYSICS.radius;
    const h = PHYSICS.height;
    const x0 = Math.floor(x - r + EPS);
    const x1 = Math.floor(x + r - EPS);
    const z0 = Math.floor(z - r + EPS);
    const z1 = Math.floor(z + r - EPS);
    const y0 = Math.floor(y + EPS);
    const y1 = Math.floor(y + h - EPS);
    for (let by = y0; by <= y1; by++) {
      for (let bz = z0; bz <= z1; bz++) {
        for (let bx = x0; bx <= x1; bx++) {
          if (isSolid(this.world.get(bx, by, bz))) return true;
        }
      }
    }
    return false;
  }

  touchesClimbable() {
    const r = PHYSICS.radius + 0.16;
    const x0 = Math.floor(this.pos.x - r);
    const x1 = Math.floor(this.pos.x + r);
    const z0 = Math.floor(this.pos.z - r);
    const z1 = Math.floor(this.pos.z + r);
    const y0 = Math.floor(this.pos.y + 0.25);
    const y1 = Math.floor(this.pos.y + PHYSICS.height - 0.15);
    for (let by = y0; by <= y1; by++) {
      for (let bz = z0; bz <= z1; bz++) {
        for (let bx = x0; bx <= x1; bx++) {
          if (isClimbable(this.world.get(bx, by, bz))) return true;
        }
      }
    }
    return false;
  }

  // Resolve one axis against the blocks the player's box now overlaps.
  collideAxis(axis, delta) {
    const r = PHYSICS.radius;
    const h = PHYSICS.height;
    const x0 = Math.floor(this.pos.x - r + EPS);
    const x1 = Math.floor(this.pos.x + r - EPS);
    const z0 = Math.floor(this.pos.z - r + EPS);
    const z1 = Math.floor(this.pos.z + r - EPS);
    const y0 = Math.floor(this.pos.y + EPS);
    const y1 = Math.floor(this.pos.y + h - EPS);
    let hit = false;

    for (let by = y0; by <= y1; by++) {
      for (let bz = z0; bz <= z1; bz++) {
        for (let bx = x0; bx <= x1; bx++) {
          if (!isSolid(this.world.get(bx, by, bz))) continue;
          hit = true;
          if (axis === 'x') {
            if (delta > 0) this.pos.x = Math.min(this.pos.x, bx - r - EPS);
            else this.pos.x = Math.max(this.pos.x, bx + 1 + r + EPS);
            this.vel.x = 0;
          } else if (axis === 'z') {
            if (delta > 0) this.pos.z = Math.min(this.pos.z, bz - r - EPS);
            else this.pos.z = Math.max(this.pos.z, bz + 1 + r + EPS);
            this.vel.z = 0;
          } else if (delta > 0) {
            this.pos.y = Math.min(this.pos.y, by - h - EPS);
            this.vel.y = 0;
          } else {
            this.pos.y = Math.max(this.pos.y, by + 1);
            this.vel.y = 0;
            this.onGround = true;
          }
        }
      }
    }
    return hit;
  }

  update(dt, input) {
    const step = Math.min(dt, 0.06);
    const forward = (input.forward ?? 0);
    const strafe = (input.strafe ?? 0);
    const speed = input.sprint ? PHYSICS.sprint : PHYSICS.walk;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let dx = -sin * forward + cos * strafe;
    let dz = -cos * forward - sin * strafe;
    const len = Math.hypot(dx, dz);
    if (len > 1) {
      dx /= len;
      dz /= len;
    }

    const climbTouch = this.touchesClimbable();
    this.climbing = climbTouch && forward > 0.1;
    this.vel.x = dx * speed;
    this.vel.z = dz * speed;

    if (input.jump && this.onGround) {
      this.vel.y = PHYSICS.jump;
      this.onGround = false;
    }

    if (this.climbing) {
      this.vel.y = PHYSICS.climb;
      this.onGround = false;
    } else {
      this.vel.y = Math.max(-PHYSICS.terminal, this.vel.y - PHYSICS.gravity * step);
    }

    const substeps = Math.max(1, Math.ceil(step / (1 / 120)));
    const sub = step / substeps;
    for (let i = 0; i < substeps; i++) {
      this.pos.x += this.vel.x * sub;
      this.collideAxis('x', this.vel.x);
      this.pos.z += this.vel.z * sub;
      this.collideAxis('z', this.vel.z);
      this.pos.y += this.vel.y * sub;
      const landed = this.collideAxis('y', this.vel.y);
      if (landed && this.vel.y < 0) this.onGround = true;
    }

    if (this.vel.y < -0.5) this.onGround = false;
    if (!this.onGround && !this.climbing && this.vel.y <= 0.01) {
      this.onGround = this.boxCollides(this.pos.x, this.pos.y - 0.06, this.pos.z);
    }

    this.walkPhase += Math.hypot(this.vel.x, this.vel.z) * step * 2.2;
    this.hurtFlash = Math.max(0, this.hurtFlash - step);
    return this.pos.y < RULES.fallY;
  }
}
