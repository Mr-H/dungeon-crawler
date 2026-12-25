import './styles.css';
import { IsometricRenderer } from './render/IsometricRenderer';
import { GameEngine } from './sim/engine';
import { GameHUD } from './ui/hud';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const engine = new GameEngine();
const renderer = new IsometricRenderer(canvas);
const hud = new GameHUD(engine, renderer);

engine.onFloorChanged = () => {
  renderer.rebuildFloor(engine);
};

hud.onStartGame = (cfg) => {
  engine.startNewGame(cfg);
  hud.updateHud();
};

// Input state
const keys = new Set<string>();
let mouseClientX = window.innerWidth / 2;
let mouseClientY = window.innerHeight / 2;
let lmbDown = false;
let rmbDown = false;

window.addEventListener('mousemove', (e) => {
  mouseClientX = e.clientX;
  mouseClientY = e.clientY;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener(
  'wheel',
  (e) => {
    if (hud.isModalOpen()) return;
    e.preventDefault();
    const step = e.deltaY > 0 ? 0.1 : -0.1;
    renderer.adjustZoom(step);
  },
  { passive: false }
);

canvas.addEventListener('mousedown', (e) => {
  if (hud.isModalOpen() || !engine.player) return;
  const world = renderer.screenToWorld(e.clientX, e.clientY);
  if (!world) return;

  if (e.button === 0) {
    lmbDown = true;
    // Check if clicking directly on a visible monster, loot drop, or chest
    const clickedEnemy = engine.enemies.find(
      (en) => engine.isEnemyVisible(en) && Math.hypot(en.wx - world.x, en.wz - world.z) < en.def.size + 1.15
    );
    if (clickedEnemy) {
      engine.setLockedTarget(clickedEnemy.id);
      engine.stopMovement();
      engine.useSkill(0, clickedEnemy.wx, clickedEnemy.wz);
    } else if (keys.has('ShiftLeft') || keys.has('ShiftRight')) {
      engine.stopMovement();
      engine.useSkill(0, world.x, world.z);
    } else {
      // Check if clicking nearby loot
      const clickedLoot = engine.lootDrops.find(
        (d) => Math.hypot(d.wx - world.x, d.wz - world.z) < 1.3
      );
      if (clickedLoot && Math.hypot(clickedLoot.wx - engine.player.wx, clickedLoot.wz - engine.player.wz) < 3.5) {
        engine.pickupLoot(clickedLoot.id);
      } else {
        engine.setMoveTarget(world.x, world.z);
      }
    }
  } else if (e.button === 2) {
    rmbDown = true;
    engine.stopMovement();
    engine.useSkill(1, world.x, world.z);
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) lmbDown = false;
  if (e.button === 2) rmbDown = false;
});

window.addEventListener('keydown', (e) => {
  if (document.activeElement?.tagName === 'INPUT') return;
  keys.add(e.code);

  if (e.code === 'Escape') {
    if (hud.isModalOpen()) hud.closeModal();
    return;
  }
  if (e.code === 'KeyI' || e.code === 'KeyC') {
    hud.toggleCharacterSheet();
    return;
  }
  if (e.code === 'KeyT') {
    hud.toggleTownHub();
    return;
  }
  if (e.code === 'KeyL') {
    hud.toggleLog();
    hud.updateHud();
    return;
  }
  if (e.code === 'Tab' || e.code === 'KeyN') {
    e.preventDefault();
    if (!hud.isModalOpen() && engine.player) engine.cycleAutoTarget();
    return;
  }
  if (hud.isModalOpen() || !engine.player) return;

  const autoTarget = engine.getAutoTarget();
  const rawFacing = {
    x: engine.player.wx + Math.sin(engine.player.yaw) * 4,
    z: engine.player.wz + Math.cos(engine.player.yaw) * 4,
  };
  // If standing right beside physics blocks and no enemy is in melee reach, swing straight into the blocks!
  const nearBlock = engine.blocks.some(
    (b) => Math.hypot(b.x - engine.player.wx, b.z - engine.player.wz) <= 2.9
  );
  const enemyInMelee =
    autoTarget !== null &&
    Math.hypot(autoTarget.wx - engine.player.wx, autoTarget.wz - engine.player.wz) <= 3.4;

  const facingTarget =
    autoTarget && (!nearBlock || enemyInMelee) ? { x: autoTarget.wx, z: autoTarget.wz } : rawFacing;
  const aimPoint = autoTarget
    ? { x: autoTarget.wx, z: autoTarget.wz }
    : renderer.screenToWorld(mouseClientX, mouseClientY) ?? rawFacing;

  if (e.code === 'KeyJ' || e.code === 'KeyZ') engine.useSkill(0, facingTarget.x, facingTarget.z);
  else if (e.code === 'KeyK' || e.code === 'KeyX') engine.useSkill(1, facingTarget.x, facingTarget.z);
  else if (e.code === 'Digit1') engine.useSkill(2, aimPoint.x, aimPoint.z);
  else if (e.code === 'Digit2') engine.useSkill(3, aimPoint.x, aimPoint.z);
  else if (e.code === 'Digit3') engine.useSkill(4, aimPoint.x, aimPoint.z);
  else if (e.code === 'Digit4') engine.useSkill(5, aimPoint.x, aimPoint.z);
  else if (e.code === 'Space') {
    e.preventDefault();
    let rawForward = 0;
    let rawRight = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) rawForward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) rawForward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) rawRight += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) rawRight -= 1;

    if (rawForward !== 0 || rawRight !== 0) {
      const dx = -rawForward + rawRight;
      const dz = -rawForward - rawRight;
      engine.triggerDash(engine.player.wx + dx * 4, engine.player.wz + dz * 4);
    } else {
      engine.triggerDash(
        engine.player.wx + Math.sin(engine.player.yaw) * 4,
        engine.player.wz + Math.cos(engine.player.yaw) * 4
      );
    }
  } else if (e.code === 'KeyF') {
    let rawForward = 0;
    let rawRight = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) rawForward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) rawForward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) rawRight += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) rawRight -= 1;
    if (rawForward !== 0 || rawRight !== 0) {
      engine.triggerJump(-rawForward + rawRight, -rawForward - rawRight);
    } else {
      engine.triggerJump();
    }
  } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
    renderer.adjustZoom(-0.12);
  } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
    renderer.adjustZoom(0.12);
  } else if (e.code === 'KeyQ') {
    engine.drinkPotion();
  } else if (e.code === 'KeyE') {
    engine.interactNearby();
  } else if (e.code === 'KeyR') {
    engine.resetTrainingBlocks();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('blur', () => {
  keys.clear();
  lmbDown = false;
  rmbDown = false;
});

// Main 60Hz Loop
let lastTime = performance.now();
let hudAccum = 0;

function tick(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (engine.player && !hud.isModalOpen()) {
    // Isometric camera-aligned WASD vector (camera looks from +X,+Z toward -X,-Z)
    let rawForward = 0;
    let rawRight = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) rawForward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) rawForward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) rawRight += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) rawRight -= 1;

    // Convert screen-relative WASD to 45° isometric world axes
    const wasdX = -rawForward + rawRight;
    const wasdZ = -rawForward - rawRight;

    // Hold Space (Roll) or F (Jump) to continuously chain rolls/jumps in the held direction!
    if (keys.has('Space')) {
      if (wasdX !== 0 || wasdZ !== 0) {
        engine.triggerDash(engine.player.wx + wasdX * 4, engine.player.wz + wasdZ * 4);
      } else {
        engine.triggerDash(
          engine.player.wx + Math.sin(engine.player.yaw) * 4,
          engine.player.wz + Math.cos(engine.player.yaw) * 4
        );
      }
    } else if (keys.has('KeyF')) {
      if (wasdX !== 0 || wasdZ !== 0) {
        engine.triggerJump(wasdX, wasdZ);
      } else {
        engine.triggerJump();
      }
    }

    // Continuous hold-LMB / hold-RMB Diablo ARPG feel
    if (lmbDown) {
      const world = renderer.screenToWorld(mouseClientX, mouseClientY);
      if (world) {
        const hoverEnemy = engine.enemies.find(
          (en) => !en.dead && Math.hypot(en.wx - world.x, en.wz - world.z) < en.def.size + 1.15
        );
        if (hoverEnemy || keys.has('ShiftLeft') || keys.has('ShiftRight')) {
          engine.useSkill(0, world.x, world.z);
        } else if (rawForward === 0 && rawRight === 0) {
          engine.setMoveTarget(world.x, world.z);
        }
      }
    }
    if (rmbDown) {
      const world = renderer.screenToWorld(mouseClientX, mouseClientY);
      if (world) engine.useSkill(1, world.x, world.z);
    }

    engine.update(dt, wasdX, wasdZ);
  }

  renderer.render(engine, dt);

  hudAccum += dt;
  if (hudAccum >= 0.1 && engine.player && !hud.isModalOpen()) {
    hudAccum = 0;
    hud.updateHud();
  }

  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
