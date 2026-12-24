import * as THREE from 'three';

function createCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

// Painterly Diablo III Gothic Flagstone Floor Texture
export function createCryptFloorTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256);

  // Cool slate-blue gothic stone base (Blizzard figure-ground contrast)
  ctx.fillStyle = '#333b4d';
  ctx.fillRect(0, 0, 256, 256);

  // Hand-brushed flagstone tiles
  const rows = 4;
  const cols = 4;
  const tw = 256 / cols;
  const th = 256 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ox = (r % 2) * (tw * 0.5);
      const x = (c * tw + ox) % 256;
      const y = r * th;
      const shade = 56 + Math.floor(Math.random() * 22);
      const blue = shade + 16;
      ctx.fillStyle = `rgb(${shade}, ${shade + 6}, ${blue})`;
      ctx.fillRect(x + 2, y + 2, tw - 4, th - 4);

      // Painterly bevel highlight on top/left edge
      ctx.fillStyle = 'rgba(165, 185, 220, 0.22)';
      ctx.fillRect(x + 3, y + 3, tw - 6, 4);
      ctx.fillRect(x + 3, y + 3, 4, th - 6);

      // Subtle cracks & weathered speckles
      ctx.strokeStyle = 'rgba(12, 14, 20, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, tw - 2, th - 2);
    }
  }

  // Mossy / dusty organic dabs
  for (let i = 0; i < 140; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const rad = 2 + Math.random() * 7;
    ctx.fillStyle =
      Math.random() < 0.25 ? 'rgba(52, 74, 62, 0.16)' : 'rgba(15, 18, 26, 0.18)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Painterly Gothic Stone Masonry Wall Texture
export function createCryptWallTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256);

  ctx.fillStyle = '#262c3b';
  ctx.fillRect(0, 0, 256, 256);

  const brickRows = 8;
  const bh = 256 / brickRows;
  for (let r = 0; r < brickRows; r++) {
    const cols = 4;
    const bw = 256 / cols;
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + offset;
      const y = r * bh;
      const v = 64 + Math.floor(Math.random() * 24);
      ctx.fillStyle = `rgb(${v}, ${v + 5}, ${v + 16})`;
      ctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      ctx.fillStyle = 'rgba(180, 195, 225, 0.2)';
      ctx.fillRect(x + 3, y + 3, bw - 6, 3);
    }
  }

  // Dark cathedral grime gradient at bottom
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(10, 12, 18, 0.15)');
  grad.addColorStop(0.7, 'rgba(10, 12, 18, 0.05)');
  grad.addColorStop(1, 'rgba(8, 10, 14, 0.65)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a procedural Gothic Cathedral PMREM Environment Map (Image-Based Lighting)
 * with cool moonlit vaulted skylight above and warm torchlit amber bands at the horizon,
 * giving metallic steel & gold armor rich Diablo III reflections without washing out shadows.
 */
export function createGothicEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Vertical cathedral light gradient: cool indigo ceiling -> moody mid -> dark floor
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#2a3d66');
  grad.addColorStop(0.28, '#4e6c9e');
  grad.addColorStop(0.48, '#202638');
  grad.addColorStop(0.62, '#16141d');
  grad.addColorStop(1.0, '#07080d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Cool clerestory cathedral window highlights (upper hemisphere)
  for (let i = 0; i < 4; i++) {
    const x = 64 + i * 128;
    const wGrad = ctx.createRadialGradient(x, 62, 6, x, 62, 48);
    wGrad.addColorStop(0, 'rgba(180, 215, 255, 0.95)');
    wGrad.addColorStop(0.5, 'rgba(110, 150, 220, 0.35)');
    wGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = wGrad;
    ctx.fillRect(x - 50, 12, 100, 100);
  }

  // Warm torchlight reflection bands along the horizon
  for (let i = 0; i < 6; i++) {
    const x = 42 + i * 86;
    const tGrad = ctx.createRadialGradient(x, 140, 4, x, 140, 42);
    tGrad.addColorStop(0, 'rgba(255, 190, 95, 0.95)');
    tGrad.addColorStop(0.45, 'rgba(255, 115, 35, 0.45)');
    tGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = tGrad;
    ctx.fillRect(x - 45, 95, 90, 90);
  }

  const eqTex = new THREE.CanvasTexture(c);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTex = pmrem.fromEquirectangular(eqTex).texture;
  eqTex.dispose();
  pmrem.dispose();
  return envTex;
}

export interface PbrTextureSet {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const pbrCache = new Map<string, PbrTextureSet>();

/**
 * Procedural PBR micro-detail texture sets (bump + roughness) for Hammered Steel Plate,
 * Overlapping Scale/Chainmail, Stitched Leather, and Woven Gothic Cloth.
 */
export function getArmorTextureSet(kind: 'plate' | 'scale' | 'leather' | 'cloth'): PbrTextureSet {
  const cached = pbrCache.get(kind);
  if (cached) return cached;

  const [bCanvas, bCtx] = createCanvas(256);
  const [rCanvas, rCtx] = createCanvas(256);

  if (kind === 'plate') {
    // Hammered steel with brushed grain, armor plate seams, and battle scratches
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, 256, 256);
    rCtx.fillStyle = '#525252';
    rCtx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 220; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const rad = 4 + Math.random() * 14;
      const v = 112 + Math.floor(Math.random() * 32);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.beginPath();
      bCtx.arc(x, y, rad, 0, Math.PI * 2);
      bCtx.fill();

      const rv = 60 + Math.floor(Math.random() * 55);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.beginPath();
      rCtx.arc(x, y, rad * 0.8, 0, Math.PI * 2);
      rCtx.fill();
    }
    // Fine battle scratches
    bCtx.strokeStyle = 'rgba(40,40,40,0.45)';
    bCtx.lineWidth = 1.2;
    rCtx.strokeStyle = 'rgba(180,180,180,0.5)';
    for (let s = 0; s < 35; s++) {
      const sx = Math.random() * 256;
      const sy = Math.random() * 256;
      const len = 10 + Math.random() * 36;
      const ang = Math.random() * Math.PI;
      bCtx.beginPath();
      bCtx.moveTo(sx, sy);
      bCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
      bCtx.stroke();
      rCtx.beginPath();
      rCtx.moveTo(sx, sy);
      rCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
      rCtx.stroke();
    }
  } else if (kind === 'scale') {
    // Overlapping gothic scale / chainmail rings
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, 0, 256, 256);
    rCtx.fillStyle = '#a8a8a8';
    rCtx.fillRect(0, 0, 256, 256);

    const step = 22;
    for (let row = 0; row < 14; row++) {
      const ox = (row % 2) * (step / 2);
      for (let col = -1; col < 13; col++) {
        const cx = col * step + ox;
        const cy = row * (step * 0.78);
        const g = bCtx.createRadialGradient(cx, cy - 3, 2, cx, cy, step * 0.65);
        g.addColorStop(0, '#e8e8e8');
        g.addColorStop(0.7, '#999999');
        g.addColorStop(1, '#262626');
        bCtx.fillStyle = g;
        bCtx.beginPath();
        bCtx.arc(cx, cy, step * 0.56, 0, Math.PI * 2);
        bCtx.fill();

        rCtx.fillStyle = '#686868';
        rCtx.beginPath();
        rCtx.arc(cx, cy - 2, step * 0.42, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  } else if (kind === 'leather') {
    // Pebbled dark leather grain + stitched seam lines
    bCtx.fillStyle = '#787878';
    bCtx.fillRect(0, 0, 256, 256);
    rCtx.fillStyle = '#c8c8c8';
    rCtx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 900; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const v = 90 + Math.floor(Math.random() * 65);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.fillRect(x, y, 3, 3);
    }
    bCtx.strokeStyle = '#303030';
    bCtx.setLineDash([5, 4]);
    bCtx.lineWidth = 2;
    bCtx.strokeRect(8, 8, 240, 240);
  } else {
    // Woven gothic robe / cloak cloth cross-hatch
    bCtx.fillStyle = '#787878';
    bCtx.fillRect(0, 0, 256, 256);
    rCtx.fillStyle = '#e0e0e0';
    rCtx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 4) {
      bCtx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)';
      bCtx.fillRect(0, y, 256, 2);
    }
    for (let x = 0; x < 256; x += 4) {
      bCtx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)';
      bCtx.fillRect(x, 0, 2, 256);
    }
  }

  const wrap = (canvas: HTMLCanvasElement) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  };

  const set: PbrTextureSet = {
    bumpMap: wrap(bCanvas),
    roughnessMap: wrap(rCanvas),
  };
  pbrCache.set(kind, set);
  return set;
}

