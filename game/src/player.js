// The walker: first-person movement, voxel collision, jumping, and the bloomtree
// climb. Living blocks (bough, canopy, petal bloom) can be gripped: hold forward
// against one and you rise, which is how the sky is meant to be travelled.

import { CONFIG } from './config.js';
import { isSolid, isClimbable } from './blocks.js';

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = { x: 0.5, y: 40, z: 0.5 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.climbing = false;
    this.walkPhase = 0;
    this.speed = 0;
  }

  setWorld(world) {
    this.world = world;
  }

  spawnAt(point) {
    this.pos = { x: point.x, y: point.y, z: point.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.onGround = false;
    this.climbing = false;
  }

  get eye() {
    return { x: this.pos.x, y: this.pos.y + CONFIG.eyeHeight, z: this.pos.z };
  }

  get center() {
    return { x: this.pos.x, y: this.pos.y + CONFIG.playerHeight * 0.5, z: this.pos.z };
  }

  forwardVector() {
    const cp = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cp,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cp,
    };
  }

  lookAt(x, y, z) {
    const eye = this.eye;
    const dx = x - eye.x;
    const dy = y - eye.y;
    const dz = z - eye.z;
    const flat = Math.hypot(dx, dz);
    this.yaw = Math.atan2(-dx, -dz);
    this.pitch = Math.max(-CONFIG.maxPitch, Math.min(CONFIG.maxPitch, Math.atan2(dy, flat || 0.0001)));
  }

  turn(dx, dy) {
    this.yaw -= dx * CONFIG.sensitivity;
    this.pitch -= dy * CONFIG.sensitivity;
    this.pitch = Math.max(-CONFIG.maxPitch, Math.min(CONFIG.maxPitch, this.pitch));
  }

  update(dt, input) {
    const world = this.world;

    // Desired horizontal velocity in the direction the camera faces.
    const forward = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const strafe = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    let wishX = -sy * forward + cy * strafe;
    let wishZ = -cy * forward - sy * strafe;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.001) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }
    const maxSpeed = input.sprint ? CONFIG.sprintSpeed : CONFIG.walkSpeed;
    const control = 1 - Math.exp(-16 * dt);
    this.vel.x += (wishX * maxSpeed - this.vel.x) * control;
    this.vel.z += (wishZ * maxSpeed - this.vel.z) * control;
    if (wishLen === 0 && this.onGround) {
      const friction = 1 - Math.exp(-14 * dt);
      this.vel.x -= this.vel.x * friction;
      this.vel.z -= this.vel.z * friction;
    }

    // Grip: standing against a living block and pushing into it lets you climb.
    const gripping = this.touchingClimbable();
    this.climbing = gripping && (input.forward || input.jump || forward !== 0 || strafe !== 0);
    if (this.climbing) {
      const up = input.forward || input.jump ? 1 : 0;
      const down = input.back && !up ? 1 : 0;
      const target = up ? CONFIG.climbSpeed : down ? -CONFIG.climbSpeed * 1.2 : 0;
      this.vel.y += (target - this.vel.y) * (1 - Math.exp(-14 * dt));
      this.onGround = false;
    } else {
      this.vel.y -= CONFIG.gravity * dt;
      if (this.vel.y < -42) this.vel.y = -42;
    }

    if (input.jump && this.onGround && !this.climbing) {
      this.vel.y = CONFIG.jumpSpeed;
      this.onGround = false;
    }

    this.move(this.vel.x * dt, this.vel.y * dt, this.vel.z * dt);

    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && this.speed > 0.4) this.walkPhase += dt * this.speed * 1.9;
  }

  touchingClimbable() {
    const world = this.world;
    const pad = 0.14;
    const minX = Math.floor(this.pos.x - CONFIG.playerHalf - pad);
    const maxX = Math.floor(this.pos.x + CONFIG.playerHalf + pad);
    const minZ = Math.floor(this.pos.z - CONFIG.playerHalf - pad);
    const maxZ = Math.floor(this.pos.z + CONFIG.playerHalf + pad);
    const minY = Math.floor(this.pos.y + 0.05);
    const maxY = Math.floor(this.pos.y + CONFIG.playerHeight - 0.05);
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          if (isClimbable(world.get(x, y, z))) return true;
        }
      }
    }
    return false;
  }

  collidesAt(x, y, z) {
    const world = this.world;
    const pad = 0.001;
    const x0 = Math.floor(x - CONFIG.playerHalf + pad);
    const x1 = Math.floor(x + CONFIG.playerHalf - pad);
    const y0 = Math.floor(y + pad);
    const y1 = Math.floor(y + CONFIG.playerHeight - pad);
    const z0 = Math.floor(z - CONFIG.playerHalf + pad);
    const z1 = Math.floor(z + CONFIG.playerHalf - pad);
    for (let bx = x0; bx <= x1; bx++) {
      for (let by = y0; by <= y1; by++) {
        for (let bz = z0; bz <= z1; bz++) {
          if (isSolid(world.get(bx, by, bz))) return true;
        }
      }
    }
    return false;
  }

  move(dx, dy, dz) {
    const maxComponent = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
    const steps = Math.min(24, Math.max(1, Math.ceil(maxComponent / 0.2)));
    const sx = dx / steps;
    const sy = dy / steps;
    const sz = dz / steps;
    this.onGround = false;
    for (let i = 0; i < steps; i++) {
      if (sx !== 0) {
        this.pos.x += sx;
        if (this.collidesAt(this.pos.x, this.pos.y, this.pos.z)) {
          this.pos.x -= sx;
          this.vel.x = 0;
        }
      }
      if (sz !== 0) {
        this.pos.z += sz;
        if (this.collidesAt(this.pos.x, this.pos.y, this.pos.z)) {
          this.pos.z -= sz;
          this.vel.z = 0;
        }
      }
      if (sy !== 0) {
        this.pos.y += sy;
        if (this.collidesAt(this.pos.x, this.pos.y, this.pos.z)) {
          this.pos.y -= sy;
          if (sy < 0) this.onGround = true;
          this.vel.y = 0;
        }
      }
    }
  }

  // Can the block at (bx,by,bz) be squeezed between the player's feet and head?
  intersectsBlock(bx, by, bz) {
    const e = 1e-4;
    return (
      this.pos.x + CONFIG.playerHalf > bx + e &&
      this.pos.x - CONFIG.playerHalf < bx + 1 - e &&
      this.pos.z + CONFIG.playerHalf > bz + e &&
      this.pos.z - CONFIG.playerHalf < bz + 1 - e &&
      this.pos.y + CONFIG.playerHeight > by + e &&
      this.pos.y < by + 1 - e
    );
  }
}
