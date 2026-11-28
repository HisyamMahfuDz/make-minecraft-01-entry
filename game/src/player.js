// First-person walker: AABB collision against the voxel grid, gravity, jumping,
// and the twist's traversal rule — living wood (wood, leaf, bloom) can be climbed
// by holding forward while jumping against it.

import { GAME } from './config.js';
import { isSolid } from './blocks.js';

const EPS = 0.001;

export class Player {
  constructor(world, spawn) {
    this.world = world;
    this.reset(spawn);
  }

  reset(spawn) {
    this.x = spawn.x;
    this.y = spawn.y;
    this.z = spawn.z;
    this.yaw = spawn.yaw ?? 0;
    this.pitch = spawn.pitch ?? 0;
    this.vy = 0;
    this.onGround = false;
    this.climbing = false;
    this.bob = 0;
    this.bobOffset = 0;
    this.walked = 0;
  }

  setPosition(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vy = 0;
  }

  collides(x, y, z) {
    const half = GAME.playerHalf;
    const x0 = Math.floor(x - half);
    const x1 = Math.floor(x + half);
    const z0 = Math.floor(z - half);
    const z1 = Math.floor(z + half);
    const y0 = Math.floor(y + 0.02);
    const y1 = Math.floor(y + GAME.playerHeight - 0.02);
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        for (let zz = z0; zz <= z1; zz++) {
          if (isSolid(this.world.getBlock(xx, yy, zz))) return true;
        }
      }
    }
    return false;
  }

  update(dt, move, world) {
    const forward = move.forward || 0;
    const strafe = move.strafe || 0;
    const jump = !!move.jump;
    const speed = GAME.walkSpeed;

    let ax = 0;
    let az = 0;
    if (forward !== 0 || strafe !== 0) {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      ax = -sin * forward + cos * strafe;
      az = -cos * forward - sin * strafe;
      const len = Math.hypot(ax, az) || 1;
      ax = (ax / len) * speed;
      az = (az / len) * speed;
    }

    const wasGrounded = this.onGround;
    this.onGround = false;

    // Grip living wood: pressing jump at a trunk (or pressing forward once
    // airborne against one) turns the fall into a climb.
    const nearWood = world.livingNear(this.x, this.y + 0.2, this.z, 1.0);
    const wantsGrip = nearWood && (jump || (!wasGrounded && forward !== 0));
    if (wantsGrip) {
      this.climbing = true;
      this.vy = Math.min(GAME.climbSpeed, this.vy + 26 * dt);
      // Gentle lateral drift toward the trunk is not needed; the player steers.
    } else {
      this.climbing = false;
      if (jump && wasGrounded) {
        this.vy = GAME.jumpSpeed;
      }
      this.vy -= GAME.gravity * dt;
      if (this.vy < -34) this.vy = -34;
    }

    // Horizontal axes are resolved one at a time so walls slide.
    const nx = this.x + ax * dt;
    if (!this.collides(nx, this.y, this.z)) {
      this.x = nx;
      this.walked += Math.abs(ax * dt);
    }
    const nz = this.z + az * dt;
    if (!this.collides(this.x, this.y, nz)) {
      this.z = nz;
      this.walked += Math.abs(az * dt);
    }

    // Vertical movement in small steps, so a fast fall never tunnels a block.
    const dy = this.vy * dt;
    const steps = Math.max(1, Math.ceil(Math.abs(dy) / 0.22));
    const stepY = dy / steps;
    let landed = false;
    for (let i = 0; i < steps; i++) {
      const ny = this.y + stepY;
      if (!this.collides(this.x, ny, this.z)) {
        this.y = ny;
      } else {
        if (stepY < 0) {
          // Snap feet to the top of the block that stopped us.
          this.y = Math.floor(ny) + 1;
          landed = true;
        }
        this.vy = 0;
        break;
      }
    }

    if (landed) {
      this.onGround = true;
      this.climbing = false;
    } else if (this.vy === 0 && this.collides(this.x, this.y - 0.12, this.z)) {
      this.onGround = true;
    }

    if (this.onGround && (ax !== 0 || az !== 0)) {
      this.bob += dt * 9.6;
      this.bobOffset = Math.sin(this.bob) * 0.045;
    } else {
      this.bobOffset *= Math.max(0, 1 - dt * 8);
    }
  }

  lookDirection() {
    const cp = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cp,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cp,
    };
  }

  eyePosition() {
    return {
      x: this.x,
      y: this.y + GAME.eyeHeight + this.bobOffset,
      z: this.z,
    };
  }

  pose() {
    const eye = this.eyePosition();
    return { x: eye.x, y: eye.y, z: eye.z, yaw: this.yaw, pitch: this.pitch };
  }
}
