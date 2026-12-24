import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { DungeonFloor, TILE_SIZE, TileType, tileToWorld } from '../dungeon/generator';
import { GameEngine } from '../sim/engine';
import { CLASSES } from '../srd/compendium';
import { ItemRarity } from '../srd/types';
import { buildProjectileVisual, buildVfxVisual, updateVfxVisual } from './combatVfx';
import { createMonsterMesh } from './meshes';
import { ParticleSystem } from './particles';
import {
  ArticulatedRig,
  createArticulatedHeroRig,
  createArticulatedHirelingRig,
  createArticulatedMonsterRig,
  equipRigArmor,
  equipRigWeapons,
  updateArticulatedRig,
} from './riggedMesh';
import { createCryptFloorTexture, createCryptWallTexture, createGothicEnvMap } from './textures';

interface EnemyVisual {
  root: THREE.Group;
  body: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  hpBarFill: THREE.Mesh;
  rig?: ArticulatedRig;
}

export class IsometricRenderer {
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;

  private floorGroup = new THREE.Group();
  private propMeshes = new Map<string, THREE.Object3D>();
  private torchLights: { light: THREE.PointLight; baseIntensity: number; phase: number; x: number; y: number; z: number }[] = [];
  private wallInst: THREE.InstancedMesh | null = null;
  private wallCoords: { x: number; z: number; curScaleY: number }[] = [];
  private wallDummy = new THREE.Object3D();
  private particles: ParticleSystem;
  private emberTimer = 0;
  private instructorRig: ArticulatedRig | null = null;
  private instructorMarker: THREE.Mesh | null = null;
  private heroRig: ArticulatedRig | null = null;
  private heroLight: THREE.PointLight;
  private heroOrb: THREE.Group;
  private hirelingRig: ArticulatedRig | null = null;
  private enemyVisuals = new Map<number, EnemyVisual>();
  private projectileMeshes = new Map<number, THREE.Group>();
  private lootMeshes = new Map<number, THREE.Group>();
  private vfxMeshes = new Map<number, THREE.Group>();
  private blockMeshes = new Map<number, THREE.Group>();
  private telegraphMeshes = new Map<number, THREE.Mesh>();
  private concRing: THREE.Mesh;
  private targetReticle: THREE.Group;

  private floorTex: THREE.CanvasTexture;
  private wallTex: THREE.CanvasTexture;

  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private targetZoom = 1.0;
  private currentZoom = 1.0;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private time = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#07080e');
    this.scene.fog = new THREE.FogExp2('#080a12', 0.02);
    // Gothic Cathedral PMREM Environment Map for realistic metallic armor & weapon reflections!
    this.scene.environment = createGothicEnvMap(this.renderer);
    this.scene.environmentIntensity = 0.88;

    // Diablo III Signature Narrow-FOV Perspective Isometric Camera (~30° FOV, ~50° pitch, 45° yaw)
    this.camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.5, 140);

    // Moody Dark Dungeon Ambient + Subtle Cool Moonlight (leaves unlit areas in deep shadow!)
    const hemi = new THREE.HemisphereLight('#4a5f8a', '#100d18', 0.36);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight('#6d88ba', 0.42);
    dirLight.position.set(18, 34, 14);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 90;
    const d = 26;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    this.scene.add(dirLight);

    // Hero's Personal Light Source (Floating Magic Light Orb / Torch-Lantern Wisp!)
    this.heroLight = new THREE.PointLight('#ff9e44', 34, 19, 1.55);
    this.heroLight.castShadow = false;
    this.scene.add(this.heroLight);

    this.heroOrb = new THREE.Group();
    const orbCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 1),
      new THREE.MeshBasicMaterial({ color: '#fff5d6' })
    );
    orbCore.name = 'orbCore';
    const orbHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 10),
      new THREE.MeshBasicMaterial({
        color: '#ff9e44',
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    orbHalo.name = 'orbHalo';
    const orbRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.018, 6, 16),
      new THREE.MeshBasicMaterial({ color: '#ffd27d', transparent: true, opacity: 0.75 })
    );
    orbRing.name = 'orbRing';
    this.heroOrb.add(orbCore, orbHalo, orbRing);
    this.scene.add(this.heroOrb);

    // Concentration Spell Ring around hero
    const cGeo = new THREE.RingGeometry(1.1, 1.28, 32);
    cGeo.rotateX(-Math.PI / 2);
    this.concRing = new THREE.Mesh(
      cGeo,
      new THREE.MeshBasicMaterial({
        color: '#ffe07d',
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      })
    );
    this.concRing.visible = false;
    this.scene.add(this.concRing);

    // 3D Enemy Auto-Target Reticle Ring (pulsing crimson/gold lock-on ring!)
    this.targetReticle = new THREE.Group();
    const retOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.04, 24),
      new THREE.MeshBasicMaterial({
        color: '#ff4444',
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    retOuter.rotation.x = -Math.PI / 2;
    const retTicks = new THREE.Mesh(
      new THREE.RingGeometry(1.08, 1.24, 4),
      new THREE.MeshBasicMaterial({
        color: '#ffd740',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    retTicks.rotation.x = -Math.PI / 2;
    this.targetReticle.add(retOuter, retTicks);
    this.targetReticle.visible = false;
    this.scene.add(this.targetReticle);

    this.scene.add(this.floorGroup);
    this.particles = new ParticleSystem(this.scene);

    this.floorTex = createCryptFloorTexture();
    this.wallTex = createCryptWallTexture();

    // Post-Processing: Selective UnrealBloom for spells, eyes, torches & loot beams
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.55, // strength
      0.4,  // radius
      0.72  // threshold
    );
    this.composer.addPass(bloom);

    window.addEventListener('resize', this.onResize);
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  };

  public adjustZoom(delta: number): void {
    this.targetZoom = Math.max(0.45, Math.min(1.55, this.targetZoom + delta));
  }

  public getZoom(): number {
    return this.currentZoom;
  }

  public screenToWorld(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return { x: hit.x, z: hit.z };
    }
    return null;
  }

  public worldToScreen(wx: number, wy: number, wz: number): { x: number; y: number } {
    const v = new THREE.Vector3(wx, wy, wz);
    v.project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  public rebuildFloor(engine: GameEngine): void {
    // Clear old dungeon meshes
    while (this.floorGroup.children.length > 0) {
      this.floorGroup.remove(this.floorGroup.children[0]);
    }
    this.propMeshes.clear();
    this.torchLights = [];
    this.wallInst = null;
    this.wallCoords = [];
    this.particles.clear();
    if (this.instructorRig) {
      this.scene.remove(this.instructorRig.root);
      this.instructorRig = null;
      this.instructorMarker = null;
    }

    // Clear dynamic entity pools
    for (const v of this.enemyVisuals.values()) this.scene.remove(v.root);
    this.enemyVisuals.clear();
    for (const m of this.projectileMeshes.values()) this.scene.remove(m);
    this.projectileMeshes.clear();
    for (const m of this.lootMeshes.values()) this.scene.remove(m);
    this.lootMeshes.clear();
    for (const m of this.vfxMeshes.values()) this.scene.remove(m);
    this.vfxMeshes.clear();
    for (const m of this.blockMeshes.values()) this.scene.remove(m);
    this.blockMeshes.clear();
    for (const m of this.telegraphMeshes.values()) this.scene.remove(m);
    this.telegraphMeshes.clear();

    // Rebuild hero & hireling with full 3D articulated skeletal rigs
    if (this.heroRig) this.scene.remove(this.heroRig.root);
    this.heroRig = createArticulatedHeroRig(
      engine.player.classId,
      engine.player.speciesId,
      engine.player.equipment.weapon.defId,
      engine.player.equipment.offhand?.defId ?? null,
      engine.player.equipment.armor.defId
    );
    this.scene.add(this.heroRig.root);

    // Theme the Hero's floating light orb by class (Arcane Blue for Wizard, Radiant Gold for Cleric, Warm Torch-Amber for Fighter/Rogue)
    const orbColor =
      engine.player.classId === 'wizard'
        ? '#55d4ff'
        : engine.player.classId === 'cleric'
          ? '#ffe07d'
          : '#ff9a3c';
    this.heroLight.color.set(orbColor);
    const halo = this.heroOrb.getObjectByName('orbHalo') as THREE.Mesh | undefined;
    if (halo) (halo.material as THREE.MeshBasicMaterial).color.set(orbColor);
    const ring = this.heroOrb.getObjectByName('orbRing') as THREE.Mesh | undefined;
    if (ring) (ring.material as THREE.MeshBasicMaterial).color.set(orbColor);

    if (this.hirelingRig) {
      this.scene.remove(this.hirelingRig.root);
      this.hirelingRig = null;
    }
    if (engine.hireling) {
      this.hirelingRig = createArticulatedHirelingRig(engine.hireling.defId);
      this.scene.add(this.hirelingRig.root);
    }

    this.buildDungeonGeometry(engine.floor);

    // Place Proving Grounds Instructor Captain Veyra on Floor 0
    if (engine.floor.floorNumber === 0) {
      this.instructorRig = createArticulatedHirelingRig('vanguard');
      this.instructorRig.root.position.set(engine.floor.startWorld.x + 2.8, 0, engine.floor.startWorld.z - 2.2);
      const mark = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshStandardMaterial({ color: '#ffd740', emissive: '#ffaa00', emissiveIntensity: 2.0 })
      );
      mark.position.set(0, 2.55, 0);
      this.instructorRig.root.add(mark);
      this.instructorMarker = mark;
      this.scene.add(this.instructorRig.root);
    }

    // Snap camera immediately
    this.camLook.set(engine.player.wx, 0, engine.player.wz);
    this.camPos.set(engine.player.wx + 15, 20, engine.player.wz + 15);
  }

  private buildDungeonGeometry(floor: DungeonFloor): void {
    const floorCount: { x: number; z: number }[] = [];
    const wallCount: { x: number; z: number }[] = [];
    const pillarCount: { x: number; z: number }[] = [];

    for (let y = 0; y < floor.height; y++) {
      for (let x = 0; x < floor.width; x++) {
        const t = floor.tiles[y * floor.width + x] as TileType;
        if (t === TileType.Void) continue;
        const wpos = tileToWorld(x, y);
        if (t === TileType.Floor) floorCount.push(wpos);
        else if (t === TileType.Wall) wallCount.push(wpos);
        else if (t === TileType.Pillar) {
          floorCount.push(wpos);
          pillarCount.push(wpos);
        }
      }
    }

    const dummy = new THREE.Object3D();

    // Instanced Painterly Crypt Floors
    const floorGeo = new THREE.BoxGeometry(TILE_SIZE, 0.3, TILE_SIZE);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.floorTex,
      roughness: 0.82,
      metalness: 0.12,
    });
    const floorInst = new THREE.InstancedMesh(floorGeo, floorMat, floorCount.length);
    floorInst.receiveShadow = true;
    floorCount.forEach((p, i) => {
      dummy.position.set(p.x, -0.15, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      floorInst.setMatrixAt(i, dummy.matrix);
    });
    this.floorGroup.add(floorInst);

    // Instanced Gothic Crypt Walls (with live Diablo III foreground cutaway!)
    const wallGeo = new THREE.BoxGeometry(TILE_SIZE, 2.8, TILE_SIZE);
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.wallTex,
      roughness: 0.88,
      metalness: 0.1,
    });
    const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, wallCount.length);
    wallInst.castShadow = true;
    wallInst.receiveShadow = true;
    this.wallCoords = wallCount.map((p) => ({ x: p.x, z: p.z, curScaleY: 1 }));
    wallCount.forEach((p, i) => {
      dummy.position.set(p.x, 1.4, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wallInst.setMatrixAt(i, dummy.matrix);
    });
    this.wallInst = wallInst;
    this.floorGroup.add(wallInst);

    // Instanced Cathedral Pillars + Crimson Gothic Banners
    if (pillarCount.length > 0) {
      const pilGeo = new THREE.CylinderGeometry(0.62, 0.74, 3.6, 8);
      const pilInst = new THREE.InstancedMesh(pilGeo, wallMat, pillarCount.length);
      pilInst.castShadow = true;
      pilInst.receiveShadow = true;
      const bannerGeo = new THREE.BoxGeometry(0.68, 1.45, 0.06);
      const bannerMat = new THREE.MeshStandardMaterial({ color: '#7a1922', roughness: 0.82 });
      pillarCount.forEach((p, i) => {
        dummy.position.set(p.x, 1.8, p.z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pilInst.setMatrixAt(i, dummy.matrix);
        // Hang a gothic banner on alternating pillars
        if (i % 2 === 0) {
          const b = new THREE.Mesh(bannerGeo, bannerMat);
          b.position.set(p.x, 2.1, p.z + 0.68);
          this.floorGroup.add(b);
        }
      });
      this.floorGroup.add(pilInst);
    }

    // Build Interactive Props & Warm Flickering Torches
    let activeTorchLights = 0;
    for (const prop of floor.props) {
      if (prop.kind === 'brazier') {
        const g = new THREE.Group();
        const bowl = new THREE.Mesh(
          new THREE.CylinderGeometry(0.65, 0.42, 0.9, 8),
          new THREE.MeshStandardMaterial({ color: '#3b3530', metalness: 0.7, roughness: 0.4 })
        );
        bowl.position.y = 0.45;
        const flame = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.38, 0),
          new THREE.MeshStandardMaterial({
            color: '#ff9922',
            emissive: '#ff6600',
            emissiveIntensity: 2.2,
          })
        );
        flame.position.y = 1.15;
        flame.name = 'flame';
        g.add(bowl, flame);
        g.position.set(prop.wx, 0, prop.wz);
        this.floorGroup.add(g);
        this.propMeshes.set(prop.id, g);

        const light = new THREE.PointLight('#ff8426', 36, 16, 1.75);
        light.position.set(prop.wx, 1.85, prop.wz);
        this.floorGroup.add(light);
        this.torchLights.push({ light, baseIntensity: 36, phase: Math.random() * 10, x: prop.wx, y: 1.3, z: prop.wz });
      } else if (prop.kind === 'torch') {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.12, 1.9, 6),
          new THREE.MeshStandardMaterial({ color: '#2b241f', metalness: 0.6 })
        );
        post.position.set(prop.wx, 0.95, prop.wz);
        const ember = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 6, 6),
          new THREE.MeshStandardMaterial({ color: '#ffaa33', emissive: '#ff6611', emissiveIntensity: 2.4 })
        );
        ember.position.set(prop.wx, 2.0, prop.wz);
        this.floorGroup.add(post, ember);
        if (activeTorchLights < 16) {
          activeTorchLights++;
          const light = new THREE.PointLight('#ff7e24', 28, 13.5, 1.85);
          light.position.set(prop.wx, 2.25, prop.wz);
          this.floorGroup.add(light);
          this.torchLights.push({ light, baseIntensity: 28, phase: Math.random() * 10, x: prop.wx, y: 2.05, z: prop.wz });
        }
      } else if (prop.kind === 'chest') {
        const chest = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.72, 0.72),
          new THREE.MeshStandardMaterial({
            color: '#7a4b21',
            roughness: 0.55,
            metalness: 0.4,
            emissive: '#593b0b',
            emissiveIntensity: 0.35,
          })
        );
        chest.position.set(prop.wx, 0.36, prop.wz);
        chest.castShadow = true;
        this.floorGroup.add(chest);
        this.propMeshes.set(prop.id, chest);
      } else if (prop.kind === 'urn') {
        const urn = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.18, 0.65, 7),
          new THREE.MeshStandardMaterial({ color: '#6b5344', roughness: 0.85 })
        );
        urn.position.set(prop.wx, 0.33, prop.wz);
        urn.castShadow = true;
        this.floorGroup.add(urn);
        this.propMeshes.set(prop.id, urn);
      } else if (prop.kind === 'stairs') {
        const portalGroup = new THREE.Group();
        // Angle the portal arch cleanly toward the isometric camera (+45 deg)
        portalGroup.rotation.y = Math.PI / 4;
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(1.45, 0.24, 8, 22, Math.PI),
          new THREE.MeshStandardMaterial({ color: '#4c5368', roughness: 0.65, metalness: 0.35 })
        );
        arch.position.y = 0.2;
        const swirl = new THREE.Mesh(
          new THREE.CircleGeometry(1.3, 24),
          new THREE.MeshStandardMaterial({
            color: '#22ccff',
            emissive: '#00aaff',
            emissiveIntensity: 1.8,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.75,
          })
        );
        swirl.position.y = 0.95;
        swirl.name = 'swirl';

        // Glowing floor stepping pad
        const pad = new THREE.Mesh(
          new THREE.RingGeometry(0.4, 1.45, 28),
          new THREE.MeshBasicMaterial({
            color: '#00ffd5',
            transparent: true,
            opacity: 0.35,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = 0.06;
        pad.name = 'pad';

        // Vertical beacon light column (visible once unlocked!)
        const beacon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.65, 7.5, 12, 1, true),
          new THREE.MeshBasicMaterial({
            color: '#00ffd5',
            transparent: true,
            opacity: 0.25,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        beacon.position.y = 3.75;
        beacon.name = 'beacon';

        const pLight = new THREE.PointLight('#00ffd5', 14, 14, 1.4);
        pLight.position.y = 1.6;
        pLight.name = 'portalLight';

        portalGroup.add(arch, swirl, pad, beacon, pLight);
        portalGroup.position.set(prop.wx, 0, prop.wz);
        this.floorGroup.add(portalGroup);
        this.propMeshes.set(prop.id, portalGroup);
      }
    }
  }

  public render(engine: GameEngine, dt: number): void {
    this.time += dt;

    // Flicker gothic torches & spawn rising embers
    this.emberTimer += dt;
    const emitEmbers = this.emberTimer > 0.14;
    if (emitEmbers) this.emberTimer = 0;
    for (const t of this.torchLights) {
      t.light.intensity = t.baseIntensity + Math.sin(this.time * 9 + t.phase) * 3.8 + Math.cos(this.time * 16 + t.phase) * 1.8;
      if (emitEmbers && Math.random() < 0.35) {
        this.particles.spawnEmber(t.x, t.y, t.z);
      }
    }
    this.particles.update(dt);

    if (!engine.player || !this.heroRig) {
      this.composer.render();
      return;
    }

    const p = engine.player;

    // Diablo III Foreground Wall Cutaway: smoothly lower walls between camera (+X,+Z) and Hero!
    if (this.wallInst && this.wallCoords.length > 0) {
      let dirty = false;
      for (let i = 0; i < this.wallCoords.length; i++) {
        const wc = this.wallCoords[i];
        const dx = wc.x - p.wx;
        const dz = wc.z - p.wz;
        const inFrontOfHero = dx > -1.2 && dz > -1.2 && dx + dz > 0.6 && dx + dz < 11.5 && Math.abs(dx - dz) < 6.5;
        const targetY = inFrontOfHero ? 0.28 : 1.0;
        if (Math.abs(wc.curScaleY - targetY) > 0.008) {
          wc.curScaleY += (targetY - wc.curScaleY) * Math.min(1, dt * 10);
          this.wallDummy.position.set(wc.x, 1.4 * wc.curScaleY, wc.z);
          this.wallDummy.scale.set(1, wc.curScaleY, 1);
          this.wallDummy.updateMatrix();
          this.wallInst.setMatrixAt(i, this.wallDummy.matrix);
          dirty = true;
        }
      }
      if (dirty) this.wallInst.instanceMatrix.needsUpdate = true;
    }

    // Animate Proving Grounds Instructor
    if (this.instructorRig) {
      const dx = p.wx - this.instructorRig.root.position.x;
      const dz = p.wz - this.instructorRig.root.position.z;
      updateArticulatedRig(this.instructorRig, {
        yaw: Math.atan2(dx, dz),
        time: this.time + 0.5,
        dt,
        isMoving: false,
        strideDist: 0,
        jumpY: 0,
        jumpVy: 0,
        rollProgress: 0,
        attackProgress: 0,
        attackStyle: 'melee',
        hitFlash: 0,
      });
      if (this.instructorMarker) {
        this.instructorMarker.rotation.y = this.time * 2.5;
        this.instructorMarker.position.y = 2.55 + Math.sin(this.time * 4) * 0.14;
      }
    }

    // Sync Hero (High-Density 3D Articulated Skeletal Rig — live dynamic armor & weapon swapping!)
    equipRigArmor(this.heroRig, p.equipment.armor.defId);
    equipRigWeapons(
      this.heroRig,
      p.equipment.weapon.defId,
      p.equipment.offhand?.defId ?? null,
      CLASSES[p.classId].accentColor
    );
    this.heroRig.root.position.set(p.wx, 0, p.wz);
    const rollProgress = p.dashTimer > 0 ? 1 - p.dashTimer / Math.max(0.01, p.dashDuration) : 0;
    const attackProgress =
      p.attackAnimTimer > 0 ? 1 - p.attackAnimTimer / Math.max(0.01, p.attackAnimDuration) : 0;
    updateArticulatedRig(this.heroRig, {
      yaw: p.yaw,
      time: this.time,
      dt,
      isMoving: p.isMoving,
      strideDist: p.strideDist,
      jumpY: p.jumpY,
      jumpVy: p.jumpVy,
      rollProgress,
      attackProgress,
      attackStyle: p.attackAnimStyle,
      hitFlash: p.hitFlash,
    });

    // Position Hero's floating Light Orb / Torch-Wisp hovering gently near left shoulder
    const orbAngle = this.time * 1.35;
    const ox = p.wx + Math.cos(orbAngle) * 0.78;
    const oy = 2.05 + p.jumpY + Math.sin(this.time * 3.2) * 0.14;
    const oz = p.wz + Math.sin(orbAngle) * 0.78;
    this.heroOrb.position.set(ox, oy, oz);
    this.heroOrb.rotation.y = this.time * 2.4;
    this.heroOrb.rotation.x = Math.sin(this.time * 1.9) * 0.35;
    this.heroLight.position.set(ox, oy + 0.35, oz);
    this.heroLight.intensity = 34 + Math.sin(this.time * 11) * 2.8 + Math.cos(this.time * 17) * 1.2;
    if (emitEmbers && Math.random() < 0.45) {
      this.particles.spawnEmber(ox, oy, oz, `#${this.heroLight.color.getHexString()}`);
    }

    // Concentration ring
    if (p.concentration) {
      this.concRing.visible = true;
      this.concRing.position.set(p.wx, 0.12, p.wz);
      this.concRing.rotation.z = this.time * 2.4;
    } else {
      this.concRing.visible = false;
    }

    // Sync Hireling (Full 3D Articulated Skeletal Rig)
    if (engine.hireling && this.hirelingRig) {
      const h = engine.hireling;
      this.hirelingRig.root.visible = h.downedTimer <= 0;
      this.hirelingRig.root.position.set(h.wx, 0, h.wz);
      updateArticulatedRig(this.hirelingRig, {
        yaw: h.yaw,
        time: this.time + 1.3,
        dt,
        isMoving: h.isMoving,
        strideDist: h.strideDist,
        jumpY: 0,
        jumpVy: 0,
        rollProgress: 0,
        attackProgress: h.attackCooldown > 0.8 ? (1.05 - h.attackCooldown) / 0.25 : 0,
        attackStyle: h.defId === 'vanguard' ? 'melee' : 'cast',
        hitFlash: h.hitFlash,
      });
    }

    // Sync Interactive Props
    for (const prop of engine.floor.props) {
      const obj = this.propMeshes.get(prop.id);
      if (!obj) continue;
      if (prop.kind === 'urn' && prop.broken && obj.visible) {
        obj.visible = false;
        this.particles.spawnBurst(prop.wx, 0.45, prop.wz, '#8c6952', 10, 4.4);
      }
      if (prop.kind === 'chest' && prop.opened) obj.scale.set(1, 0.55, 1);
      if (prop.kind === 'brazier') {
        const fl = obj.getObjectByName('flame');
        if (fl) {
          fl.visible = !prop.used;
          fl.rotation.y = this.time * 3;
          fl.scale.setScalar(1 + Math.sin(this.time * 12) * 0.12);
        }
      }
      if (prop.kind === 'stairs') {
        const sw = obj.getObjectByName('swirl') as THREE.Mesh | undefined;
        const pad = obj.getObjectByName('pad') as THREE.Mesh | undefined;
        const beacon = obj.getObjectByName('beacon') as THREE.Mesh | undefined;
        const pLight = obj.getObjectByName('portalLight') as THREE.PointLight | undefined;
        if (sw) {
          sw.rotation.z = this.time * (engine.portalUnlocked ? 2.4 : 0.6);
          const mat = sw.material as THREE.MeshStandardMaterial;
          mat.emissive.set(engine.portalUnlocked ? '#00ffd5' : '#553366');
          mat.opacity = engine.portalUnlocked ? 0.9 : 0.25;
        }
        if (pad) {
          pad.rotation.z = -this.time * 1.4;
          (pad.material as THREE.MeshBasicMaterial).color.set(engine.portalUnlocked ? '#00ffd5' : '#663377');
          (pad.material as THREE.MeshBasicMaterial).opacity = engine.portalUnlocked ? 0.55 + Math.sin(this.time * 5) * 0.15 : 0.15;
        }
        if (beacon) beacon.visible = engine.portalUnlocked;
        if (pLight) pLight.intensity = engine.portalUnlocked ? 18 + Math.sin(this.time * 6) * 4 : 4;
      }
    }

    this.syncEnemies(engine, dt);

    // Sync 3D Auto-Target Lock-On Reticle (only for enemies visible in light & line of sight!)
    const autoTarget = engine.getAutoTarget();
    if (autoTarget && !autoTarget.dead) {
      this.targetReticle.visible = true;
      this.targetReticle.position.set(autoTarget.wx, 0.09, autoTarget.wz);
      this.targetReticle.rotation.y = this.time * 2.2;
      const pulse = 1 + Math.sin(this.time * 7) * 0.08;
      this.targetReticle.scale.setScalar((autoTarget.def.size / 0.6) * pulse);
    } else {
      this.targetReticle.visible = false;
    }

    this.syncProjectiles(engine);
    this.syncLoot(engine);
    this.syncBlocks(engine);
    this.syncVfx(engine);
    this.syncTelegraphs(engine);

    // Smooth Diablo III Isometric Camera Follow + Mouse-Wheel Zoom + Screen Shake
    this.currentZoom += (this.targetZoom - this.currentZoom) * Math.min(1, dt * 10);
    const z = this.currentZoom;
    const shakeX = engine.screenShake > 0 ? (Math.random() - 0.5) * engine.screenShake * 1.1 : 0;
    const shakeZ = engine.screenShake > 0 ? (Math.random() - 0.5) * engine.screenShake * 1.1 : 0;

    // Slightly raise look-at height when zoomed close so hero torso/helm stay centered!
    const lookY = 0.6 + Math.max(0, 1 - z) * 0.85;
    const targetLook = new THREE.Vector3(p.wx + shakeX, lookY, p.wz + shakeZ);
    const targetCam = new THREE.Vector3(p.wx + 15.5 * z + shakeX, 20.5 * z, p.wz + 15.5 * z + shakeZ);
    this.camLook.lerp(targetLook, Math.min(1, dt * 8));
    this.camPos.lerp(targetCam, Math.min(1, dt * 7));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.composer.render();
  }

  private syncEnemies(engine: GameEngine, dt: number): void {
    const aliveIds = new Set<number>();
    for (const e of engine.enemies) {
      if (e.dead) continue;
      aliveIds.add(e.id);
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        if (e.def.meshStyle !== 'dummy') {
          const { rig, hpBarFill } = createArticulatedMonsterRig(e.def, e.isElite);
          vis = { root: rig.root, body: rig.hips, materials: rig.materials, hpBarFill, rig };
        } else {
          vis = createMonsterMesh(e.def, e.isElite);
        }
        this.scene.add(vis.root);
        this.enemyVisuals.set(e.id, vis);
      }
      vis.root.position.set(e.wx, 0, e.wz);
      const isProne = engine.hasCondition(e.conditions, 'Prone');
      if (vis.rig) {
        updateArticulatedRig(vis.rig, {
          yaw: e.yaw,
          time: this.time + e.id * 0.7,
          dt,
          isMoving: e.isMoving && !isProne,
          strideDist: e.strideDist,
          jumpY: 0,
          jumpVy: 0,
          rollProgress: 0,
          attackProgress: e.windupTimer > 0 ? 1 - e.windupTimer / Math.max(0.05, e.windupMax) : 0,
          attackStyle: e.def.isRanged ? 'cast' : 'melee',
          hitFlash: e.hitFlash,
          isProne,
        });
        if (isProne) vis.rig.hips.rotation.x = Math.PI / 2.1;
      } else {
        vis.body.rotation.y = e.yaw;
        vis.body.rotation.x = isProne ? Math.PI / 2.2 : e.windupTimer > 0 ? -0.28 : 0;
        vis.body.position.y = isProne ? 0.35 : Math.abs(Math.sin(this.time * 9 + e.id)) * 0.06;
        for (const m of vis.materials) {
          if (e.hitFlash > 0) {
            m.emissive.set('#ffffff');
            m.emissiveIntensity = 1.4;
          } else {
            m.emissive.set('#000000');
            m.emissiveIntensity = 0;
          }
        }
      }

      // Billboard HP bar toward camera
      const hpRatio = Math.max(0.01, e.hp / e.maxHp);
      vis.hpBarFill.scale.x = hpRatio;
      vis.hpBarFill.lookAt(this.camera.position);
      vis.root.children.forEach((c) => {
        if (c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry) {
          c.lookAt(this.camera.position);
        }
      });
    }

    for (const [id, vis] of this.enemyVisuals.entries()) {
      if (!aliveIds.has(id)) {
        // Dramatic death burst when monster is slain!
        this.particles.spawnBurst(vis.root.position.x, 1.0, vis.root.position.z, '#d9cbb8', 12, 5.2);
        this.scene.remove(vis.root);
        this.enemyVisuals.delete(id);
      }
    }
  }

  private syncProjectiles(engine: GameEngine): void {
    const active = new Set<number>();
    for (const pr of engine.projectiles) {
      active.add(pr.id);
      let g = this.projectileMeshes.get(pr.id);
      if (!g) {
        g = buildProjectileVisual(pr);
        this.scene.add(g);
        this.projectileMeshes.set(pr.id, g);
      }
      g.position.set(pr.wx, 1.18, pr.wz);
      // Orient arrow / ice lance / magic bolt strictly along flight velocity!
      g.rotation.y = Math.atan2(pr.vx, pr.vz);
      if (pr.damageType !== 'piercing') {
        g.rotation.z = this.time * 9;
        // Shed sparkling spell embers/shards in flight!
        if (Math.random() < 0.45) {
          this.particles.spawnEmber(pr.wx, 1.15, pr.wz, pr.color);
        }
      }
    }
    for (const [id, g] of this.projectileMeshes.entries()) {
      if (!active.has(id)) {
        // Impact spark burst when projectile lands or hits wall
        this.particles.spawnBurst(g.position.x, 1.15, g.position.z, '#ffddaa', 5, 3.5);
        this.scene.remove(g);
        this.projectileMeshes.delete(id);
      }
    }
  }

  private syncLoot(engine: GameEngine): void {
    const rarityColors: Record<ItemRarity, string> = {
      common: '#d4d8e0',
      uncommon: '#4da6ff',
      rare: '#ffd740',
      very_rare: '#d580ff',
      legendary: '#ff8c1a',
    };
    const active = new Set<number>();
    for (const d of engine.lootDrops) {
      active.add(d.id);
      let g = this.lootMeshes.get(d.id);
      if (!g) {
        g = new THREE.Group();
        const col = d.kind === 'gold' ? '#ffd740' : d.kind === 'mote' ? '#55ccff' : rarityColors[d.rarity];
        const gem = new THREE.Mesh(
          new THREE.OctahedronGeometry(d.kind === 'gold' ? 0.2 : 0.28, 0),
          new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.6 })
        );
        gem.position.y = 0.38;
        g.add(gem);

        // Iconic Diablo III Vertical Loot Beam for magic items!
        if (d.kind === 'item' && d.rarity !== 'common') {
          const beamHeight = d.rarity === 'legendary' ? 9 : d.rarity === 'rare' ? 6.5 : 4.2;
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.22, beamHeight, 8, 1, true),
            new THREE.MeshBasicMaterial({
              color: col,
              transparent: true,
              opacity: d.rarity === 'legendary' ? 0.55 : 0.36,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          beam.position.y = beamHeight / 2;
          g.add(beam);
        }
        this.scene.add(g);
        this.lootMeshes.set(d.id, g);
      }
      g.position.set(d.wx, 0, d.wz);
      g.children[0].rotation.y = this.time * 2.5;
      g.children[0].position.y = 0.35 + Math.sin(this.time * 4 + d.id) * 0.1;
    }
    for (const [id, g] of this.lootMeshes.entries()) {
      if (!active.has(id)) {
        this.scene.remove(g);
        this.lootMeshes.delete(id);
      }
    }
  }

  private syncBlocks(engine: GameEngine): void {
    const active = new Set<number>();
    for (const b of engine.blocks) {
      active.add(b.id);
      let g = this.blockMeshes.get(b.id);
      if (!g) {
        g = new THREE.Group();
        const size = b.halfSize * 2;
        const wood = new THREE.Mesh(
          new THREE.BoxGeometry(size, size, size),
          new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.78, metalness: 0.1 })
        );
        wood.castShadow = true;
        wood.receiveShadow = true;
        const band1 = new THREE.Mesh(
          new THREE.BoxGeometry(size + 0.03, 0.08, size + 0.03),
          new THREE.MeshStandardMaterial({ color: b.trimColor, roughness: 0.4, metalness: 0.65 })
        );
        const band2 = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, size + 0.03, size + 0.03),
          new THREE.MeshStandardMaterial({ color: b.trimColor, roughness: 0.4, metalness: 0.65 })
        );
        g.add(wood, band1, band2);
        this.scene.add(g);
        this.blockMeshes.set(b.id, g);
      }
      g.position.set(b.x, b.y, b.z);
      g.rotation.set(b.rx, b.ry, b.rz);
    }
    for (const [id, g] of this.blockMeshes.entries()) {
      if (!active.has(id)) {
        this.scene.remove(g);
        this.blockMeshes.delete(id);
      }
    }
  }

  private syncVfx(engine: GameEngine): void {
    const active = new Set<number>();
    for (const v of engine.vfx) {
      active.add(v.id);
      let g = this.vfxMeshes.get(v.id);
      if (!g) {
        g = buildVfxVisual(v);
        this.scene.add(g);
        this.vfxMeshes.set(v.id, g);
        // Spawn directional sparks / fiery embers on impacts & spell explosions!
        if (v.kind === 'hit') {
          this.particles.spawnBurst(v.wx, 1.15, v.wz, v.color, 6, 4.8);
        } else if (v.kind === 'aoe' || v.kind === 'boss_nova') {
          this.particles.spawnBurst(v.wx, 0.8, v.wz, v.color, 14, 6.2);
        }
      }
      updateVfxVisual(g, v);
    }
    for (const [id, g] of this.vfxMeshes.entries()) {
      if (!active.has(id)) {
        this.scene.remove(g);
        this.vfxMeshes.delete(id);
      }
    }
  }

  private syncTelegraphs(engine: GameEngine): void {
    const active = new Set<number>();
    for (const tg of engine.telegraphs) {
      active.add(tg.id);
      let m = this.telegraphMeshes.get(tg.id);
      if (!m) {
        const geo = new THREE.RingGeometry(0.15, tg.radius, 28);
        geo.rotateX(-Math.PI / 2);
        m = new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({
            color: tg.color,
            transparent: true,
            opacity: 0.32,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        this.scene.add(m);
        this.telegraphMeshes.set(tg.id, m);
      }
      const prog = 1 - tg.remaining / tg.maxDuration;
      m.position.set(tg.wx, 0.08, tg.wz);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.22 + prog * 0.55;
    }
    for (const [id, m] of this.telegraphMeshes.entries()) {
      if (!active.has(id)) {
        this.scene.remove(m);
        this.telegraphMeshes.delete(id);
      }
    }
  }
}
