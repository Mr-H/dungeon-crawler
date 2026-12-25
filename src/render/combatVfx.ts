import * as THREE from 'three';
import { ProjectileEntity, VfxEvent } from '../sim/engine';

let slashArcTex: THREE.CanvasTexture | null = null;
let radialGlowTex: THREE.CanvasTexture | null = null;

/** Procedural razor-edged crescent slash texture (bright leading edge, feathered motion tail) */
function getSlashArcTexture(): THREE.CanvasTexture {
  if (slashArcTex) return slashArcTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  // Horizontal sweep gradient: fades smoothly from tail (left) to razor-bright leading edge (right)
  const gradX = ctx.createLinearGradient(0, 0, 256, 0);
  gradX.addColorStop(0.0, 'rgba(255,255,255,0)');
  gradX.addColorStop(0.45, 'rgba(255,255,255,0.28)');
  gradX.addColorStop(0.85, 'rgba(255,255,255,0.88)');
  gradX.addColorStop(0.96, 'rgba(255,255,255,1.0)');
  gradX.addColorStop(1.0, 'rgba(255,255,255,0)');

  ctx.fillStyle = gradX;
  ctx.fillRect(0, 0, 256, 128);

  // Vertical edge feathering so outer blade edge is razor-sharp and inner edge fades softly
  ctx.globalCompositeOperation = 'destination-in';
  const gradY = ctx.createLinearGradient(0, 0, 0, 128);
  gradY.addColorStop(0.0, 'rgba(255,255,255,0)');
  gradY.addColorStop(0.18, 'rgba(255,255,255,1)');
  gradY.addColorStop(0.42, 'rgba(255,255,255,0.65)');
  gradY.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradY;
  ctx.fillRect(0, 0, 256, 128);

  slashArcTex = new THREE.CanvasTexture(c);
  slashArcTex.colorSpace = THREE.SRGBColorSpace;
  return slashArcTex;
}

/** Soft radial fireball / arcane glow texture */
function getRadialGlowTexture(): THREE.CanvasTexture {
  if (radialGlowTex) return radialGlowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,235,200,0.85)');
  g.addColorStop(0.7, 'rgba(255,160,80,0.35)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  radialGlowTex = new THREE.CanvasTexture(c);
  radialGlowTex.colorSpace = THREE.SRGBColorSpace;
  return radialGlowTex;
}

/**
 * Builds a realistic 3D projectile:
 * - Piercing arrows: wooden shaft + steel broadhead + feathered fletching + wind streak
 * - Cold spells: jagged faceted ice lance crystal
 * - Fire / Radiant / Force spells: blazing multi-layered core + translucent aura + dynamic light
 */
export function buildProjectileVisual(pr: ProjectileEntity): THREE.Group {
  const g = new THREE.Group();

  if (pr.damageType === 'piercing') {
    // Realistic 3D Arrow pointing along +Z
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.024, 0.92, 6),
      new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.85 })
    );
    shaft.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.22, 4),
      new THREE.MeshStandardMaterial({ color: '#dce6f2', metalness: 0.9, roughness: 0.2 })
    );
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.52;

    // Crossed feather fletchings at tail
    const fletchMat = new THREE.MeshStandardMaterial({
      color: pr.fromPlayer ? '#e8e2d5' : '#b83227',
      side: THREE.DoubleSide,
      roughness: 0.9,
    });
    const f1 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.22), fletchMat);
    f1.rotation.x = Math.PI / 2;
    f1.position.z = -0.38;
    const f2 = f1.clone();
    f2.rotation.z = Math.PI / 2;

    // Subtle crisp air-streak trail behind the arrow
    const streak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.05, 1.05, 6),
      new THREE.MeshBasicMaterial({
        color: '#e8eef7',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );
    streak.rotation.x = Math.PI / 2;
    streak.position.z = -0.82;

    g.add(shaft, head, f1, f2, streak);
    return g;
  }

  if (pr.damageType === 'cold') {
    // Faceted Jagged Ice Lance Crystal
    const lance = new THREE.Mesh(
      new THREE.ConeGeometry(0.13, 0.95, 5),
      new THREE.MeshStandardMaterial({
        color: '#a8f0ff',
        emissive: '#33ccff',
        emissiveIntensity: 1.5,
        roughness: 0.12,
        transparent: true,
        opacity: 0.9,
      })
    );
    lance.rotation.x = Math.PI / 2;
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.65, 5),
      new THREE.MeshBasicMaterial({
        color: '#66e0ff',
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      })
    );
    tail.rotation.x = -Math.PI / 2;
    tail.position.z = -0.58;
    g.add(lance, tail);
    return g;
  }

  // Multi-layered Volumetric Magic Bolt (Fire Bolt, Guiding Bolt, Magic Missile)
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(pr.radius * 0.42, 1),
    new THREE.MeshBasicMaterial({ color: '#ffffff' })
  );
  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(pr.radius * 0.72, 1),
    new THREE.MeshBasicMaterial({
      color: pr.color,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const cometTail = new THREE.Mesh(
    new THREE.ConeGeometry(pr.radius * 0.62, 1.35, 8),
    new THREE.MeshBasicMaterial({
      color: pr.color,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  cometTail.rotation.x = -Math.PI / 2;
  cometTail.position.z = -0.7;

  // Dynamic traveling spell glow light on the flagstones!
  const glowLight = new THREE.PointLight(pr.color, 6.5, 8, 1.6);
  g.add(core, shell, cometTail, glowLight);
  return g;
}

/**
 * Builds rich, layered 3D combat VFX:
 * - Melee 'slash': Curved 3D sweeping crescent blade ribbon at torso height (y=1.15)
 * - 'aoe' / 'boss_nova': Expanding fiery/radiant sphere plume + shockwave ring + ground scorch
 * - 'cone': Layered flame/dagger fan + glowing ground cone
 * - 'ring' / 'heal' / 'levelup': Ascending radiant pillar + spinning energy ring
 */
export function buildVfxVisual(v: VfxEvent): THREE.Group {
  const g = new THREE.Group();

  if (v.kind === 'slash') {
    const r = v.radius ?? 2.4;
    const style = v.style ?? 'slash';

    if (style === 'thrust') {
      // Piercing needle thrust streak + crossed steel glint shooting straight forward (+Z)
      const spear = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, r * 1.12, 6),
        new THREE.MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      spear.rotation.x = Math.PI / 2;
      spear.position.set(0, 1.15, r * 0.55);

      const aura = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, r * 1.05, 8),
        new THREE.MeshBasicMaterial({
          color: v.color,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      aura.rotation.x = Math.PI / 2;
      aura.position.set(0, 1.15, r * 0.48);

      const glint = new THREE.Mesh(
        new THREE.RingGeometry(0.08, 0.45, 4),
        new THREE.MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glint.position.set(0, 1.15, r * 0.95);
      const flash = new THREE.PointLight(v.color, 9, 5.5, 1.6);
      flash.position.set(0, 1.2, r * 0.6);
      g.add(spear, aura, glint, flash);
      return g;
    }

    if (style === 'slam') {
      // Vertical overhead smash arc + ground impact shockwave ring!
      const vertArcGeo = new THREE.RingGeometry(r * 0.48, r * 1.05, 22, 1, -0.3, 1.95);
      const vertArc = new THREE.Mesh(
        vertArcGeo,
        new THREE.MeshBasicMaterial({
          map: getSlashArcTexture(),
          color: v.color,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      vertArc.rotation.y = Math.PI / 2;
      vertArc.position.set(0, 1.05, 0.25);

      const groundRingGeo = new THREE.RingGeometry(0.25, r * 0.65, 24);
      groundRingGeo.rotateX(-Math.PI / 2);
      const groundRing = new THREE.Mesh(
        groundRingGeo,
        new THREE.MeshBasicMaterial({
          color: '#ffe0a3',
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      groundRing.position.set(0, 0.1, r * 0.7);
      groundRing.name = 'slamRing';

      const flash = new THREE.PointLight('#ffbb66', 12, 6.5, 1.6);
      flash.position.set(0, 0.8, r * 0.7);
      g.add(vertArc, groundRing, flash);
      return g;
    }

    // Layered Steel-Edge Forehand ('slash') / Backhand ('backhand') Crescent + Spark Streaks + Dynamic Light
    const tilt = style === 'backhand' ? -0.28 : 0.28;
    const arcGeo = new THREE.RingGeometry(r * 0.36, r * 1.08, 26, 1, -1.15, 2.3);
    arcGeo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: getSlashArcTexture(),
      color: v.color,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ribbon = new THREE.Mesh(arcGeo, mat);
    ribbon.position.y = 1.16;
    ribbon.rotation.z = tilt;

    // Razor-bright metallic outer steel glint edge
    const edgeGeo = new THREE.RingGeometry(r * 0.92, r * 1.09, 26, 1, -1.15, 2.3);
    edgeGeo.rotateX(-Math.PI / 2);
    const edge = new THREE.Mesh(
      edgeGeo,
      new THREE.MeshBasicMaterial({
        map: getSlashArcTexture(),
        color: '#ffffff',
        transparent: true,
        opacity: 0.98,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    edge.position.y = 1.18;
    edge.rotation.z = tilt;

    // 3 metallic spark streaks flying off the blade rim
    for (let s = 0; s < 3; s++) {
      const ang = -0.6 + s * 0.65;
      const spark = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.04, 0.42),
        new THREE.MeshBasicMaterial({
          color: '#fff0c2',
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      spark.position.set(Math.cos(ang) * r * 1.05, 1.18 + (s - 1) * 0.14, Math.sin(ang) * r * 1.05);
      spark.rotation.y = -ang;
      g.add(spark);
    }

    const flash = new THREE.PointLight(v.color, 9, 5.5, 1.6);
    flash.position.set(r * 0.55, 1.25, 0);
    g.add(ribbon, edge, flash);
    return g;
  }

  if (v.kind === 'aoe' || v.kind === 'boss_nova') {
    const r = v.radius ?? 3.5;
    // Expanding shockwave ground ring
    const ringGeo = new THREE.RingGeometry(r * 0.72, r, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: v.color,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.position.y = 0.14;
    ring.name = 'shockwave';

    // Volumetric fiery dome / radiant pillar
    const isRadiant = v.color === '#ffe37a' || v.color === '#fff2a6';
    const core = new THREE.Mesh(
      isRadiant
        ? new THREE.CylinderGeometry(r * 0.55, r * 0.75, 5.5, 16, 1, true)
        : new THREE.SphereGeometry(r * 0.65, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({
        color: v.color,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    core.position.y = isRadiant ? 2.75 : 0.05;
    core.name = 'plume';

    const flash = new THREE.PointLight(v.color, 18, r * 4, 1.5);
    flash.position.y = 1.6;
    flash.name = 'flash';

    g.add(ring, core, flash);
    return g;
  }

  if (v.kind === 'cone') {
    const r = v.radius ?? 5;
    const rad = ((v.angleDeg ?? 80) * Math.PI) / 180;
    const coneGeo = new THREE.CircleGeometry(r, 18, -rad / 2, rad);
    coneGeo.rotateX(-Math.PI / 2);
    const base = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({
        map: getRadialGlowTexture(),
        color: v.color,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    base.position.y = 0.75;
    const upper = base.clone();
    upper.position.y = 1.15;
    upper.scale.setScalar(0.85);
    const light = new THREE.PointLight(v.color, 12, r * 2.5, 1.5);
    light.position.y = 1.2;
    g.add(base, upper, light);
    return g;
  }

  if (v.kind === 'ring' || v.kind === 'levelup' || v.kind === 'heal') {
    const r = v.radius ?? 2.2;
    const ringGeo = new THREE.RingGeometry(r * 0.65, r, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: v.color,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.position.y = 0.95;
    ring.name = 'spinRing';

    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.85, r * 0.92, 1.8, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: v.color,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    cyl.position.y = 0.9;
    g.add(ring, cyl);
    return g;
  }

  // Hit spark / blink / step dust puff
  const diskGeo = new THREE.CircleGeometry(v.radius ?? 0.6, 16);
  diskGeo.rotateX(-Math.PI / 2);
  const disk = new THREE.Mesh(
    diskGeo,
    new THREE.MeshBasicMaterial({
      map: getRadialGlowTexture(),
      color: v.color,
      transparent: true,
      opacity: v.kind === 'step' ? 0.38 : 0.9,
      side: THREE.DoubleSide,
      blending: v.kind === 'step' ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  disk.position.y = v.kind === 'hit' ? 1.15 : 0.08;
  g.add(disk);
  return g;
}

export function updateVfxVisual(g: THREE.Group, v: VfxEvent): void {
  const t = Math.min(1, v.age / Math.max(0.01, v.duration));
  g.position.set(v.wx, v.kind === 'step' ? t * 0.16 : v.kind === 'levelup' ? t * 1.2 : 0, v.wz);

  if (v.kind === 'slash') {
    const style = v.style ?? 'slash';
    if (style === 'thrust') {
      g.rotation.y = v.yaw ?? 0;
      const extend = 0.45 + Math.min(1, t * 2.4) * 0.72;
      g.scale.set(1, 1, extend);
    } else if (style === 'slam') {
      g.rotation.y = v.yaw ?? 0;
      const ring = g.getObjectByName('slamRing');
      if (ring) ring.scale.setScalar(0.35 + t * 1.25);
      g.scale.setScalar(0.9 + t * 0.18);
    } else {
      // Forehand sweeps right-to-left; Backhand whips left-to-right!
      const sweep = style === 'backhand' ? 0.75 - t * 1.55 : -0.75 + t * 1.55;
      g.rotation.y = (v.yaw ?? 0) - Math.PI / 2 + sweep;
      g.scale.setScalar(0.84 + t * 0.26);
    }
  } else if (v.kind === 'cone') {
    g.rotation.y = (v.yaw ?? 0) - Math.PI / 2;
    g.scale.setScalar(0.35 + Math.min(1, t * 2.2) * 0.72);
  } else if (v.kind === 'ring') {
    g.rotation.y = t * Math.PI * 2.4;
    g.scale.setScalar(0.65 + t * 0.45);
  } else if (v.kind === 'aoe' || v.kind === 'boss_nova') {
    const burst = 0.35 + (1 - Math.pow(1 - t, 3)) * 0.85;
    g.scale.setScalar(burst);
  } else if (v.kind === 'step') {
    g.scale.setScalar(0.55 + t * 0.95);
  } else {
    g.scale.setScalar(0.6 + t * 0.65);
  }

  const alpha = Math.max(0, 1 - t * t);
  g.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const m = obj.material as THREE.MeshBasicMaterial;
      if (m.transparent) {
        m.opacity = (v.kind === 'step' ? 0.32 : 0.92) * alpha;
      }
    } else if (obj instanceof THREE.PointLight) {
      obj.intensity = 16 * alpha;
    }
  });
}
