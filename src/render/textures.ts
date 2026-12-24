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
