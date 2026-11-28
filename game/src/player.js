// The walker in the sky: a small box body, voxel collision, a jump, a step up onto ledges and a slow
// climb up bloomwood. It holds only the body and the view angles; the game owns lives and the clock.

import { LEAVES, WOOD } from './blocks.js';
import { PLAYER } from './config.js';

export class Player {
  constructor(world) {
    this.world = world;
    this.position = { x: 0, y: 30, z: 0 };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.climbing = false;
    this.walked = 0;
    this.spawn = { x: 0, y: 30, z: 0 };
  }

  reset(spawn, yaw = Math.PI) {
    this.spawn = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.position = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.yaw = yaw;
    this.pitch = -0.04;
    this.onGround = false;
    this.climbing = false;
  }

  /** Put the player exactly at a spot, for a respawn or a staged screenshot. */
  teleport(x, y, z, yaw = this.yaw, pitch = this.pitch) {
    this.position = { x, y, z };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.yaw = yaw;
    this.pitch = pitch;
    this.onGround = false;
  }

  eye() {
    return { x: this.position.x, y: this.position.y + PLAYER.eye, z: this.position.z };
  }

  /** Full look direction from yaw and pitch (three.js convention: -z at yaw 0). */
  look() {
    const cp = Math.cos(this.pitch);
    return { x: -Math.sin(this.yaw) * cp, y: Math.sin(this.pitch), z: -Math.cos(this.yaw) * cp };
  }

  /** Whether the body box overlaps a solid voxel at the given feet position. */
  collides(px = this.position.x, py = this.position.y, pz = this.position.z) {
    const h = PLAYER.half;
    const eps = 1e-4;
    const x0 = Math.floor(px - h + eps);
    const x1 = Math.floor(px + h - eps);
    const y0 = Math.floor(py + eps);
    const y1 = Math.floor(py + PLAYER.height - eps);
    const z0 = Math.floor(pz - h + eps);
    const z1 = Math.floor(pz + h - eps);
    for (let y = y0; y <= y1; y += 1) {
      for (let z = z0; z <= z1; z += 1) {
        for (let x = x0; x <= x1; x += 1) {
          if (this.world.solid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  /** Whether a bloomwood trunk or leafy canopy is within reach of the body: the climbable living blocks. */
  nearLivingWood() {
    const p = this.position;
    const h = PLAYER.half + 0.18;
    for (const y of [p.y + 0.25, p.y + 1.15]) {
      for (let z = Math.floor(p.z - h); z <= Math.floor(p.z + h); z += 1) {
        for (let x = Math.floor(p.x - h); x <= Math.floor(p.x + h); x += 1) {
          const b = this.world.get(x, Math.floor(y), z);
          if (b === WOOD || b === LEAVES) return true;
        }
      }
    }
    return false;
  }

  /** Move along one axis in small steps, stopping at the first solid cell. */
  moveAxis(axis, delta) {
    if (delta === 0) return false;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.18));
    const step = delta / steps;
    for (let i = 0; i < steps; i += 1) {
      this.position[axis] += step;
      if (this.collides()) {
        this.position[axis] -= step;
        return true;
      }
    }
    return false;
  }

  /** If a single block-high ledge blocks a horizontal step, lift the body onto it and let it walk on. */
  tryStepUp(axis, sign) {
    if (!this.onGround) return false;
    const before = this.position.y;
    this.position.y += PLAYER.stepUp;
    const blocked = this.collides();
    if (!blocked) {
      this.position[axis] += sign * 0.06;
      if (!this.collides()) return true;
      this.position[axis] -= sign * 0.06;
    }
    this.position.y = before;
    return false;
  }

  /** One fixed slice of play: input is {forward, right, jump, sprint, lookX, lookY}. */
  update(dt, input) {
    this.yaw -= input.lookX * PLAYER.sensitivity;
    this.pitch -= input.lookY * PLAYER.sensitivity;
    const limit = Math.PI / 2 - 0.015;
    if (this.pitch > limit) this.pitch = limit;
    if (this.pitch < -limit) this.pitch = -limit;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wishX = -sin * input.forward + cos * input.right;
    let wishZ = -cos * input.forward - sin * input.right;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const speed = input.sprint ? PLAYER.sprint : PLAYER.walk;
    const accel = this.onGround ? 16 : 4.5;
    const blend = 1 - Math.exp(-accel * dt);
    this.velocity.x += (wishX * speed - this.velocity.x) * blend;
    this.velocity.z += (wishZ * speed - this.velocity.z) * blend;
    if (wishLen < 0.01 && this.onGround) {
      this.velocity.x *= Math.exp(-12 * dt);
      this.velocity.z *= Math.exp(-12 * dt);
    }

    const canClimb = this.nearLivingWood();
    this.climbing = canClimb && input.jump;
    if (this.climbing) {
      this.velocity.y = PLAYER.climbSpeed;
      this.onGround = false;
    } else {
      if (input.jump && this.onGround) {
        this.velocity.y = PLAYER.jump;
        this.onGround = false;
      }
      this.velocity.y -= PLAYER.gravity * dt;
      if (this.velocity.y < -PLAYER.maxFall) this.velocity.y = -PLAYER.maxFall;
    }

    const blockedX = this.moveAxis('x', this.velocity.x * dt);
    if (blockedX) this.tryStepUp('x', Math.sign(this.velocity.x) || 1);
    const blockedZ = this.moveAxis('z', this.velocity.z * dt);
    if (blockedZ) this.tryStepUp('z', Math.sign(this.velocity.z) || 1);

    const wasFalling = this.velocity.y < -0.1;
    this.onGround = false;
    this.moveAxis('y', this.velocity.y * dt);
    if (this.collides(undefined, this.position.y - 0.04, undefined)) this.onGround = true;
    if (this.onGround && wasFalling) this.velocity.y = 0;
    if (this.velocity.y > 0 && this.collides(undefined, this.position.y + 0.02, undefined)) this.velocity.y = 0;

    this.walked += Math.hypot(this.velocity.x, this.velocity.z) * dt;
  }
}
