import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  age: number;
  life: number;
  spin: number;
  baseScale: number;
}

export class ParticleSystem {
  private group = new THREE.Group();
  private particles: Particle[] = [];
  private boxGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private emberGeo = new THREE.OctahedronGeometry(0.06, 0);

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  public clear(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
  }

  /** Floating glowing amber ember rising from torches & braziers */
  public spawnEmber(wx: number, wy: number, wz: number, color = '#ff9933'): void {
    if (this.particles.length > 180) return;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.emberGeo, mat);
    mesh.position.set(wx + (Math.random() - 0.5) * 0.35, wy, wz + (Math.random() - 0.5) * 0.35);
    this.group.add(mesh);
    this.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 0.45,
      vy: 1.1 + Math.random() * 1.1,
      vz: (Math.random() - 0.5) * 0.45,
      gravity: -0.15,
      age: 0,
      life: 0.9 + Math.random() * 0.7,
      spin: 3,
      baseScale: 0.7 + Math.random() * 0.6,
    });
  }

  /** Explosive debris burst (shattering urns, bone shards, hit sparks) */
  public spawnBurst(
    wx: number,
    wy: number,
    wz: number,
    color: string,
    count = 8,
    speed = 4.2
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 220) break;
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.55,
        roughness: 0.6,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.boxGeo, mat);
      mesh.position.set(wx, wy, wz);
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.85);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 2.2 + Math.random() * 3.8,
        vz: Math.sin(ang) * spd,
        gravity: 13.5,
        age: 0,
        life: 0.45 + Math.random() * 0.35,
        spin: 8 + Math.random() * 6,
        baseScale: 0.65 + Math.random() * 0.75,
      });
    }
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.y += p.spin * 0.8 * dt;

      const t = p.age / p.life;
      p.mesh.scale.setScalar(p.baseScale * (1 - t * 0.65));
      (p.mesh.material as THREE.Material & { opacity: number }).opacity = Math.max(0, 1 - t);
    }
  }
}
