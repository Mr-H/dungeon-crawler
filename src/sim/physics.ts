import { DungeonFloor, isPointWalkable } from '../dungeon/generator';

export const GRAVITY = 26.0; // m/s^2

export interface PhysicsBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  mass: number;
  grounded: boolean;
  restitution: number; // wall bounce factor (0 = pure slide)
}

export function createPhysicsBody(
  x: number,
  z: number,
  radius = 0.45,
  mass = 1.0
): PhysicsBody {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    radius,
    mass,
    grounded: true,
    restitution: 0,
  };
}

/** Applies an instantaneous momentum impulse (J = m * deltaV) */
export function applyImpulse(body: PhysicsBody, ix: number, iy: number, iz: number): void {
  const invMass = 1 / Math.max(0.1, body.mass);
  body.vx += ix * invMass;
  body.vy += iy * invMass;
  body.vz += iz * invMass;
  if (iy > 0.1) {
    body.grounded = false;
  }
}

export interface StepBodyOptions {
  /** Desired horizontal movement velocity when grounded (or subtle air nudge) */
  desiredVx: number;
  desiredVz: number;
  /** Whether a combat roll / dash is active (lowers friction, preserves momentum) */
  isRolling?: boolean;
  /** Ground acceleration (m/s^2) */
  groundAccel?: number;
  /** Ground friction damping (1/s) */
  groundFriction?: number;
  /** Subtle air steering authority (0 = pure ballistic parabola, 0.08 = tiny nudge) */
  airControl?: number;
}

export interface StepBodyResult {
  movedDist: number;
  justLanded: boolean;
  hitWall: boolean;
}

/**
 * Integrates a 3D kinematic/dynamic PhysicsBody with:
 * - True ballistic parabolic arcs in mid-air (preserves diagonal jump momentum!)
 * - Ground acceleration & friction damping
 * - Sub-stepped circle-vs-dungeon-wall collision with smooth tangent sliding
 */
export function stepPhysicsBody(
  body: PhysicsBody,
  floor: DungeonFloor,
  dt: number,
  opts: StepBodyOptions
): StepBodyResult {
  const startX = body.x;
  const startZ = body.z;
  const wasGrounded = body.grounded;
  let hitWall = false;

  if (body.grounded) {
    if (opts.isRolling) {
      // Combat roll conserves forward momentum with gentle rolling friction
      const rollDrag = Math.exp(-2.2 * dt);
      body.vx *= rollDrag;
      body.vz *= rollDrag;
    } else {
      const hasInput = Math.hypot(opts.desiredVx, opts.desiredVz) > 0.05;
      const accel = opts.groundAccel ?? 58;
      const friction = opts.groundFriction ?? 15;

      if (hasInput) {
        // Smoothly accelerate horizontal velocity toward desired movement vector
        const dvx = opts.desiredVx - body.vx;
        const dvz = opts.desiredVz - body.vz;
        const maxDelta = accel * dt;
        const dist = Math.hypot(dvx, dvz);
        if (dist <= maxDelta) {
          body.vx = opts.desiredVx;
          body.vz = opts.desiredVz;
        } else {
          body.vx += (dvx / dist) * maxDelta;
          body.vz += (dvz / dist) * maxDelta;
        }
      } else {
        // Exponential ground friction stops character cleanly without sliding forever
        const damp = Math.exp(-friction * dt);
        body.vx *= damp;
        body.vz *= damp;
        if (Math.hypot(body.vx, body.vz) < 0.06) {
          body.vx = 0;
          body.vz = 0;
        }
      }
    }
  } else {
    // AIRBORNE: True ballistic parabolic trajectory!
    // Horizontal takeoff momentum is preserved (diagonal jumps NEVER turn sharply mid-air).
    const airDrag = Math.exp(-0.22 * dt);
    body.vx *= airDrag;
    body.vz *= airDrag;

    // Tiny optional air nudge (never overrides takeoff trajectory)
    const airControl = opts.airControl ?? 0.04;
    if (airControl > 0 && Math.hypot(opts.desiredVx, opts.desiredVz) > 0.1) {
      body.vx += (opts.desiredVx - body.vx) * airControl * dt * 2.5;
      body.vz += (opts.desiredVz - body.vz) * airControl * dt * 2.5;
    }

    // Apply gravity
    body.vy -= GRAVITY * dt;
  }

  // Sub-step horizontal integration so high-speed rolls/knockbacks never tunnel through walls
  const speed = Math.hypot(body.vx, body.vz);
  const subSteps = Math.max(1, Math.min(4, Math.ceil((speed * dt) / 0.25)));
  const subDt = dt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    const nx = body.x + body.vx * subDt;
    if (isPointWalkable(floor, nx, body.z, body.radius)) {
      body.x = nx;
    } else {
      body.vx = -body.vx * body.restitution;
      hitWall = true;
    }

    const nz = body.z + body.vz * subDt;
    if (isPointWalkable(floor, body.x, nz, body.radius)) {
      body.z = nz;
    } else {
      body.vz = -body.vz * body.restitution;
      hitWall = true;
    }
  }

  // Vertical integration & ground contact
  if (!body.grounded || body.vy > 0) {
    body.y += body.vy * dt;
    if (body.y <= 0) {
      body.y = 0;
      body.vy = 0;
      body.grounded = true;
    }
  }

  const justLanded = !wasGrounded && body.grounded;
  const movedDist = Math.hypot(body.x - startX, body.z - startZ);
  return { movedDist, justLanded, hitWall };
}

/**
 * Soft elastic body-to-body separation so monsters & heroes don't stack inside each other.
 */
export function resolveBodySeparation(
  a: PhysicsBody,
  b: PhysicsBody,
  floor: DungeonFloor,
  strength = 0.45
): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const minDist = a.radius + b.radius;
  const distSq = dx * dx + dz * dz;
  if (distSq <= 0.0001 || distSq >= minDist * minDist) return;

  const dist = Math.sqrt(distSq);
  const overlap = (minDist - dist) * strength;
  const nx = dx / dist;
  const nz = dz / dist;

  const totalMass = a.mass + b.mass;
  const aShare = b.mass / totalMass;
  const bShare = a.mass / totalMass;

  const ax = a.x - nx * overlap * aShare;
  const az = a.z - nz * overlap * aShare;
  if (isPointWalkable(floor, ax, az, a.radius)) {
    a.x = ax;
    a.z = az;
  }

  const bx = b.x + nx * overlap * bShare;
  const bz = b.z + nz * overlap * bShare;
  if (isPointWalkable(floor, bx, bz, b.radius)) {
    b.x = bx;
    b.z = bz;
  }
}

export interface CharacterCollisionResult {
  collided: boolean;
  heroRebounded: boolean;
  otherKnocked: boolean;
}

/**
 * Mass-based character-vs-character collision:
 * - Light targets (other.mass < hero.mass * 1.35) get knocked back smoothly.
 * - If the target has nowhere to go (pinned against a wall), they stop cleanly and block the hero.
 * - Heavy targets (other.mass >= hero.mass * 1.35) rebound/knock the HERO back!
 */
export function resolveCharacterCollision(
  hero: PhysicsBody,
  other: PhysicsBody,
  floor: DungeonFloor,
  impactBoost = 1.0
): CharacterCollisionResult {
  const dx = other.x - hero.x;
  const dz = other.z - hero.z;
  const minDist = hero.radius + other.radius;
  const distSq = dx * dx + dz * dz;
  if (distSq <= 0.0001 || distSq >= minDist * minDist) {
    return { collided: false, heroRebounded: false, otherKnocked: false };
  }

  const dist = Math.sqrt(distSq);
  const nx = dx / dist; // hero -> other
  const nz = dz / dist;
  const overlap = minDist - dist;

  // Relative velocity of hero moving into other
  const rvx = hero.vx - other.vx;
  const rvz = hero.vz - other.vz;
  const closingSpeed = rvx * nx + rvz * nz;

  const isHeavyOther = other.mass >= hero.mass * 1.35;
  let heroRebounded = false;
  let otherKnocked = false;

  // Check whether `other` actually has room behind them to be pushed
  const otherPushTestX = other.x + nx * Math.max(overlap, 0.12);
  const otherPushTestZ = other.z + nz * Math.max(overlap, 0.12);
  const otherCanMove = isPointWalkable(floor, otherPushTestX, otherPushTestZ, other.radius);

  if (isHeavyOther || !otherCanMove) {
    // Heavy target OR target pinned against a wall: push hero back out!
    const hx = hero.x - nx * (overlap + 0.02);
    const hz = hero.z - nz * (overlap + 0.02);
    if (isPointWalkable(floor, hx, hz, hero.radius)) {
      hero.x = hx;
      hero.z = hz;
    }

    if (closingSpeed > 0.5) {
      if (isHeavyOther) {
        // Heavy target knocks the hero back!
        const rebound = Math.max(4.5, closingSpeed * 0.85 * impactBoost);
        hero.vx = hero.vx - nx * (closingSpeed + rebound);
        hero.vz = hero.vz - nz * (closingSpeed + rebound);
        heroRebounded = true;
      } else {
        // Target is pinned against a wall -> both come to a clean stop along the normal!
        hero.vx -= nx * closingSpeed;
        hero.vz -= nz * closingSpeed;
        other.vx = 0;
        other.vz = 0;
      }
    }
  } else {
    // Light / medium target with open space behind them: knock them back proportionally to mass!
    const totalMass = hero.mass + other.mass;
    const otherShare = hero.mass / totalMass;
    const heroShare = other.mass / totalMass;

    const ox = other.x + nx * overlap * otherShare;
    const oz = other.z + nz * overlap * otherShare;
    if (isPointWalkable(floor, ox, oz, other.radius)) {
      other.x = ox;
      other.z = oz;
    }
    const hx = hero.x - nx * overlap * heroShare;
    const hz = hero.z - nz * overlap * heroShare;
    if (isPointWalkable(floor, hx, hz, hero.radius)) {
      hero.x = hx;
      hero.z = hz;
    }

    if (closingSpeed > 0.8) {
      const knockSpeed = Math.min(11, closingSpeed * (hero.mass / other.mass) * 0.9 * impactBoost);
      other.vx += nx * knockSpeed;
      other.vz += nz * knockSpeed;
      // Slight momentum transfer slows hero down realistically
      hero.vx -= nx * closingSpeed * heroShare * 0.65;
      hero.vz -= nz * closingSpeed * heroShare * 0.65;
      otherKnocked = knockSpeed > 2.2;
    }
  }

  return { collided: true, heroRebounded, otherKnocked };
}

// === 3D RIGID-BODY STACKABLE PHYSICS BLOCKS ===
export interface PhysicsBlock {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  avx: number;
  avy: number;
  avz: number;
  halfSize: number;
  color: string;
  trimColor: string;
  sleeping: boolean;
}

export function createTrainingBlockStacks(originX: number, originZ: number): PhysicsBlock[] {
  const blocks: PhysicsBlock[] = [];
  let id = 1;
  const hs = 0.27;
  const spacing = hs * 2.04;

  const pushBlock = (x: number, y: number, z: number, isCapstone = false) => {
    blocks.push({
      id: id++,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: (Math.random() - 0.5) * 0.08,
      rz: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      halfSize: hs,
      color: isCapstone ? '#8c6239' : '#6b472a',
      trimColor: isCapstone ? '#e0b84c' : '#3a3e4a',
      sleeping: true,
    });
  };

  // Stack 1: 10-Block 3-Tier Pyramid (4 -> 3 -> 2 -> 1)
  const pyX = originX - 2.4;
  const pyZ = originZ - 2.4;
  for (let row = 0; row < 4; row++) {
    const count = 4 - row;
    const y = hs + row * (hs * 2.01);
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * spacing;
      pushBlock(pyX + offset, y, pyZ, row === 3);
    }
  }

  // Stack 2: 2x2x3 Crate Tower right beside it
  const twX = originX - 2.6;
  const twZ = originZ + 0.4;
  for (let tier = 0; tier < 3; tier++) {
    const y = hs + tier * (hs * 2.01);
    pushBlock(twX - hs * 1.02, y, twZ - hs * 1.02, tier === 2);
    pushBlock(twX + hs * 1.02, y, twZ + hs * 1.02, tier === 2);
  }

  return blocks;
}

export function impulseBlocksInRadius(
  blocks: PhysicsBlock[],
  cx: number,
  cz: number,
  radius: number,
  force: number,
  upward = 4.5
): boolean {
  let hitAny = false;
  for (const b of blocks) {
    const dx = b.x - cx;
    const dz = b.z - cz;
    const d = Math.hypot(dx, dz);
    if (d <= radius + b.halfSize) {
      hitAny = true;
      b.sleeping = false;
      const nx = d > 0.01 ? dx / d : (Math.random() - 0.5);
      const nz = d > 0.01 ? dz / d : (Math.random() - 0.5);
      const falloff = Math.max(0.35, 1 - d / (radius + b.halfSize + 0.5));
      b.vx += nx * force * falloff + (Math.random() - 0.5) * 1.2;
      b.vy += (upward + Math.random() * 2.5) * falloff;
      b.vz += nz * force * falloff + (Math.random() - 0.5) * 1.2;
      b.avx += (Math.random() - 0.5) * 14 * falloff;
      b.avy += (Math.random() - 0.5) * 12 * falloff;
      b.avz += (Math.random() - 0.5) * 14 * falloff;
    }
  }
  return hitAny;
}

export function stepPhysicsBlocks(
  blocks: PhysicsBlock[],
  hero: PhysicsBody,
  floor: DungeonFloor,
  dt: number,
  extraBodies: PhysicsBody[] = []
): boolean {
  let impactHappened = false;

  // 1. Hero & companion bodies pushing / rolling / jumping through blocks
  const movers = extraBodies.length > 0 ? [hero, ...extraBodies] : [hero];
  for (const mover of movers) {
    const moverSpeed = Math.hypot(mover.vx, mover.vz);
    for (const b of blocks) {
      const dx = b.x - mover.x;
      const dz = b.z - mover.z;
      const dy = b.y - (mover.y + 0.75);
      const minDist = mover.radius + b.halfSize * 1.15;
      const dist = Math.hypot(dx, dz);
      if (dist < minDist && Math.abs(dy) < 1.15) {
        b.sleeping = false;
        const nx = dist > 0.001 ? dx / dist : 1;
        const nz = dist > 0.001 ? dz / dist : 0;
        const pushMag = Math.max(1.6, moverSpeed * 0.52);
        b.vx = nx * pushMag + mover.vx * 0.25;
        b.vz = nz * pushMag + mover.vz * 0.25;
        b.vy = Math.max(b.vy, 0.75 + moverSpeed * 0.12);
        b.avx += nz * pushMag * 1.2;
        b.avz -= nx * pushMag * 1.2;
        b.avy += (Math.random() - 0.5) * 3.5;
        // Push block cleanly outside character cylinder
        const pushOut = minDist - dist;
        b.x += nx * pushOut;
        b.z += nz * pushOut;
        impactHappened = true;
      }
    }
  }

  // 2. Wake unsupported upper blocks if any block below them moved away
  for (const b of blocks) {
    if (!b.sleeping || b.y <= b.halfSize + 0.05) continue;
    let supported = false;
    for (const other of blocks) {
      if (other.id === b.id) continue;
      const dy = b.y - other.y;
      if (dy > b.halfSize * 1.5 && dy < b.halfSize * 2.35) {
        if (Math.hypot(b.x - other.x, b.z - other.z) < b.halfSize * 1.85) {
          supported = true;
          break;
        }
      }
    }
    if (!supported) b.sleeping = false;
  }

  // 3. Integrate active blocks (gravity, floor bounce, wall bounce, angular tumble)
  for (const b of blocks) {
    if (b.sleeping) continue;

    b.vy -= GRAVITY * dt;
    const nx = b.x + b.vx * dt;
    if (isPointWalkable(floor, nx, b.z, b.halfSize * 0.9)) {
      b.x = nx;
    } else {
      b.vx = -b.vx * 0.45;
      b.avy += (Math.random() - 0.5) * 6;
    }

    const nz = b.z + b.vz * dt;
    if (isPointWalkable(floor, b.x, nz, b.halfSize * 0.9)) {
      b.z = nz;
    } else {
      b.vz = -b.vz * 0.45;
      b.avy += (Math.random() - 0.5) * 6;
    }

    b.y += b.vy * dt;
    if (b.y < b.halfSize) {
      b.y = b.halfSize;
      if (Math.abs(b.vy) > 1.8) {
        b.vy = -b.vy * 0.22;
        impactHappened = true;
      } else {
        b.vy = 0;
      }
      // Heavier crate floor friction so blocks tumble realistically and settle nearby
      const floorDamp = Math.exp(-9.5 * dt);
      b.vx *= floorDamp;
      b.vz *= floorDamp;
      b.avx *= floorDamp;
      b.avy *= floorDamp;
      b.avz *= floorDamp;

      // Gently snap roll/pitch to nearest 90° when nearly stopped
      if (Math.hypot(b.vx, b.vz) < 0.6) {
        const snapX = Math.round(b.rx / (Math.PI / 2)) * (Math.PI / 2);
        const snapZ = Math.round(b.rz / (Math.PI / 2)) * (Math.PI / 2);
        b.rx += (snapX - b.rx) * Math.min(1, dt * 9);
        b.rz += (snapZ - b.rz) * Math.min(1, dt * 9);
      }
    }

    b.rx += b.avx * dt;
    b.ry += b.avy * dt;
    b.rz += b.avz * dt;
  }

  // 4. Block-vs-Block 3D elastic collisions
  for (let i = 0; i < blocks.length; i++) {
    const a = blocks[i];
    for (let j = i + 1; j < blocks.length; j++) {
      const b = blocks[j];
      if (a.sleeping && b.sleeping) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const minD = (a.halfSize + b.halfSize) * 0.98;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq <= 0.0001 || distSq >= minD * minD) continue;

      a.sleeping = false;
      b.sleeping = false;
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;
      const pen = (minD - dist) * 0.5;

      a.x -= nx * pen;
      a.y = Math.max(a.halfSize, a.y - ny * pen);
      a.z -= nz * pen;
      b.x += nx * pen;
      b.y = Math.max(b.halfSize, b.y + ny * pen);
      b.z += nz * pen;

      // Relative velocity along normal
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const rvz = b.vz - a.vz;
      const velAlongNormal = rvx * nx + rvy * ny + rvz * nz;
      if (velAlongNormal < 0) {
        const jImp = -0.45 * velAlongNormal;
        a.vx -= jImp * nx;
        a.vy -= jImp * ny;
        a.vz -= jImp * nz;
        b.vx += jImp * nx;
        b.vy += jImp * ny;
        b.vz += jImp * nz;
        b.avx += (Math.random() - 0.5) * 4;
        b.avz += (Math.random() - 0.5) * 4;
      }
    }
  }

  return impactHappened;
}

