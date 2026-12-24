import * as THREE from 'three';

export interface DirectionalTexturePair {
  right: THREE.CanvasTexture;
  left: THREE.CanvasTexture;
  aspect: number;
}

const textureCache = new Map<string, Promise<DirectionalTexturePair | null>>();

/**
 * Loads a Nano Banana rendered character sprite on a solid magenta (#FF00FF)
 * chroma-key background, strips the background with smooth feathered alpha +
 * magenta despill, trims empty padding so feet rest flush at the bottom, and
 * returns BOTH Right-facing and pre-mirrored Left-facing Three.js CanvasTextures
 * (avoiding negative Sprite scale which causes backface culling in WebGL!).
 */
export function loadChromaKeyTexturePair(url: string): Promise<DirectionalTexturePair | null> {
  const cached = textureCache.get(url);
  if (cached) return cached;

  const promise = new Promise<DirectionalTexturePair | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        resolve(null);
        return;
      }

      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;

      const bgR = data[0];
      const bgG = data[1];
      const bgB = data[2];

      let minX = w;
      let minY = h;
      let maxX = 0;
      let maxY = 0;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const distBg = Math.hypot(r - bgR, g - bgG, b - bgB);
          const magentaExcess = Math.min(r, b) - g;

          if (distBg < 58 || (magentaExcess > 72 && r > 140 && b > 140)) {
            data[i + 3] = 0;
          } else if (distBg < 105 || (magentaExcess > 38 && r > 120 && b > 120)) {
            const t = Math.min(1, Math.max(0, (distBg - 58) / 47));
            data[i + 3] = Math.round(data[i + 3] * t);
            if (r > g && b > g) {
              const avg = Math.min(r, b);
              data[i] = Math.round(r - (avg - g) * 0.55);
              data[i + 2] = Math.round(b - (avg - g) * 0.55);
            }
          }

          if (data[i + 3] > 28) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);

      // Trim transparent margins so feet rest cleanly on y=0 in 3D space
      let rightCanvas = canvas;
      if (maxX > minX && maxY > minY) {
        const pad = 8;
        const cx = Math.max(0, minX - pad);
        const cy = Math.max(0, minY - pad);
        const cw = Math.min(w - cx, maxX - minX + pad * 2);
        const ch = Math.min(h - cy, maxY - minY + pad * 2);
        const cropped = document.createElement('canvas');
        cropped.width = cw;
        cropped.height = ch;
        const cctx = cropped.getContext('2d')!;
        cctx.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
        rightCanvas = cropped;
      }

      // Pre-mirror onto a second canvas for clean Left-facing perspective
      const leftCanvas = document.createElement('canvas');
      leftCanvas.width = rightCanvas.width;
      leftCanvas.height = rightCanvas.height;
      const lctx = leftCanvas.getContext('2d')!;
      lctx.translate(leftCanvas.width, 0);
      lctx.scale(-1, 1);
      lctx.drawImage(rightCanvas, 0, 0);

      const makeTex = (src: HTMLCanvasElement) => {
        const tex = new THREE.CanvasTexture(src);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        return tex;
      };

      resolve({
        right: makeTex(rightCanvas),
        left: makeTex(leftCanvas),
        aspect: rightCanvas.width / Math.max(1, rightCanvas.height),
      });
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });

  textureCache.set(url, promise);
  return promise;
}

export interface SpriteCharacterVisual {
  root: THREE.Group;
  sprite: THREE.Sprite;
  shadow: THREE.Mesh;
  material: THREE.SpriteMaterial;
  frontPair: DirectionalTexturePair | null;
  backPair: DirectionalTexturePair | null;
  baseHeight: number;
  aspect: number;
  lastFacingRight: boolean;
  lastFacingBack: boolean;
  ready: boolean;
}

export function createSpriteCharacter(params: {
  frontUrl: string;
  backUrl?: string;
  height: number;
  ringColor: string;
  ringRadius?: number;
  fallbackMesh: THREE.Group;
}): SpriteCharacterVisual {
  const root = new THREE.Group();

  // Soft dark contact shadow on the stone floor
  const shadowGeo = new THREE.CircleGeometry((params.ringRadius ?? 0.65) * 0.9, 20);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      color: '#05060a',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    })
  );
  shadow.position.y = 0.025;
  root.add(shadow);

  // Diablo-style glowing ground ring
  const r = params.ringRadius ?? 0.62;
  const ringGeo = new THREE.RingGeometry(r * 0.84, r, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({
      color: params.ringColor,
      transparent: true,
      opacity: 0.6,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.position.y = 0.04;
  root.add(ring);

  root.add(params.fallbackMesh);

  const material = new THREE.SpriteMaterial({
    transparent: true,
    alphaTest: 0.12,
    depthWrite: true,
    side: THREE.DoubleSide,
    color: '#ffffff',
  });
  const sprite = new THREE.Sprite(material);
  sprite.center.set(0.5, 0.04);
  sprite.visible = false;
  root.add(sprite);

  const vis: SpriteCharacterVisual = {
    root,
    sprite,
    shadow,
    material,
    frontPair: null,
    backPair: null,
    baseHeight: params.height,
    aspect: 1,
    lastFacingRight: true,
    lastFacingBack: false,
    ready: false,
  };

  loadChromaKeyTexturePair(params.frontUrl).then((pair) => {
    if (!pair) return;
    vis.frontPair = pair;
    vis.aspect = pair.aspect;
    vis.material.map = pair.right;
    vis.material.needsUpdate = true;
    vis.sprite.scale.set(vis.baseHeight * vis.aspect, vis.baseHeight, 1);
    vis.sprite.visible = true;
    params.fallbackMesh.visible = false;
    vis.ready = true;
  });

  if (params.backUrl) {
    loadChromaKeyTexturePair(params.backUrl).then((pair) => {
      if (pair) vis.backPair = pair;
    });
  }

  return vis;
}

/**
 * Updates 8-way isometric orientation (Front-Right, Front-Left, Back-Right, Back-Left +
 * smooth diagonal lean), distance-driven 2-phase walking stride (step lift, squash-and-stretch,
 * alternating gait sway, contact shadow pulse), attack lunge, and hit flash.
 */
export function updateSpriteCharacter(
  vis: SpriteCharacterVisual,
  params: {
    yaw: number;
    time: number;
    isMoving: boolean;
    strideDist?: number;
    attackAnim: number;
    hitFlash: number;
    isProne?: boolean;
    windup?: number;
  }
): void {
  if (!vis.ready || !vis.frontPair) return;

  // Isometric camera sits at (+X, +Y, +Z) looking toward (-X, 0, -Z).
  // Forward in world space for yaw is (sin(yaw), cos(yaw)).
  const fx = Math.sin(params.yaw);
  const fz = Math.cos(params.yaw);

  // Dot with toward-camera (+0.707, +0.707): > 0 = Front (S/SE/SW), < 0 = Back (N/NE/NW)
  const towardCam = (fx + fz) * 0.7071;
  // Dot with screen-right (+0.707, -0.707): > 0 = Right (E/NE/SE), < 0 = Left (W/NW/SW)
  const towardRight = (fx - fz) * 0.7071;

  // Clean hysteresis so pure cardinal N/S/E/W movement never flickers between quadrants
  if (towardRight > 0.12) vis.lastFacingRight = true;
  else if (towardRight < -0.12) vis.lastFacingRight = false;

  if (towardCam < -0.12) vis.lastFacingBack = true;
  else if (towardCam > 0.12) vis.lastFacingBack = false;

  const useBack = vis.lastFacingBack && vis.backPair !== null;
  const activePair = useBack ? vis.backPair! : vis.frontPair;
  const targetTex = vis.lastFacingRight ? activePair.right : activePair.left;

  if (vis.material.map !== targetTex) {
    vis.material.map = targetTex;
    vis.aspect = activePair.aspect;
    vis.material.needsUpdate = true;
  }

  const dirSign = vis.lastFacingRight ? 1 : -1;
  const lunge = params.attackAnim > 0 ? 1 + Math.sin((params.attackAnim / 0.24) * Math.PI) * 0.16 : 1;

  // Distance-driven 2-phase walking gait cycle (responsive to WASD, Click-to-Move, and Diagonals!)
  let bobY = Math.sin(params.time * 2.8) * 0.025;
  let squashX = 1;
  let squashY = 1;
  let gaitTilt = 0;
  let shadowScale = 1;

  if (params.isMoving) {
    const phase = (params.strideDist ?? params.time * 5) * 2.35;
    const stepArc = Math.abs(Math.sin(phase)); // 0 at footplant, 1 at stride apex
    const altStep = Math.sin(phase);           // alternates -1 .. +1 left/right foot

    bobY = stepArc * 0.24;
    // Squash on footplant, stretch at stride apex
    squashX = 1.055 - stepArc * 0.09;
    squashY = 0.945 + stepArc * 0.1;
    // Diagonal forward lean + lively alternating footfall sway
    const diagonalLean = -towardRight * 0.095;
    gaitTilt = diagonalLean + altStep * 0.075;
    // Contact shadow shrinks slightly as boots lift off flagstones
    shadowScale = 1.05 - stepArc * 0.18;
  }

  vis.sprite.position.y = bobY;
  vis.shadow.scale.setScalar(shadowScale);
  // Strictly POSITIVE scale.x and scale.y so WebGL never backface-culls!
  vis.sprite.scale.set(
    vis.baseHeight * vis.aspect * lunge * squashX,
    vis.baseHeight * lunge * squashY,
    1
  );

  if (params.isProne) {
    vis.material.rotation = 1.2 * dirSign;
  } else if (params.attackAnim > 0) {
    vis.material.rotation = -0.18 * dirSign * Math.sin((params.attackAnim / 0.24) * Math.PI);
  } else {
    vis.material.rotation = gaitTilt;
  }

  if (params.hitFlash > 0) {
    vis.material.color.set('#ff6666');
  } else if ((params.windup ?? 0) > 0) {
    vis.material.color.set('#ffaa88');
  } else {
    vis.material.color.set('#ffffff');
  }
}
