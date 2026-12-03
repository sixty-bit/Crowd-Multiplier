import * as THREE from 'three';

export function createRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Warm concrete / asphalt base
  ctx.fillStyle = '#c8c3ba';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle surface grain
  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(60,55,50,0.06)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle expansion seams across bridge deck
  ctx.fillStyle = 'rgba(70, 68, 65, 0.14)';
  ctx.fillRect(0, 0, 512, 4);
  ctx.fillRect(0, 256, 512, 3);

  // Side shoulder stripes
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.fillRect(20, 0, 6, 512);
  ctx.fillRect(486, 0, 6, 512);

  // Faint center dashed divider
  ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.fillRect(253, 24, 6, 96);
  ctx.fillRect(253, 152, 6, 96);
  ctx.fillRect(253, 280, 6, 96);
  ctx.fillRect(253, 408, 6, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createOceanTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#0284c7');
  grad.addColorStop(0.5, '#0369a1');
  grad.addColorStop(1, '#0284c7');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Rippling caustic highlights
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 12 + Math.random() * 34;
    const h = 3 + Math.random() * 7;
    ctx.fillStyle =
      Math.random() > 0.35 ? 'rgba(125, 211, 252, 0.22)' : 'rgba(255, 255, 255, 0.26)';
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, (Math.random() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createWoodBarrelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b86f2c';
  ctx.fillRect(0, 0, 256, 256);

  const plankCount = 10;
  const plankW = 256 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const shade = (i % 2 === 0 ? 10 : -8) + (Math.random() * 12 - 6);
    ctx.fillStyle = `rgb(${184 + shade}, ${111 + shade * 0.7}, ${44 + shade * 0.4})`;
    ctx.fillRect(i * plankW + 2, 0, plankW - 3, 256);

    // Wood grain streaks
    ctx.fillStyle = 'rgba(78, 40, 12, 0.22)';
    for (let g = 0; g < 6; g++) {
      const gx = i * plankW + 4 + Math.random() * (plankW - 8);
      ctx.fillRect(gx, 0, 1.5, 256);
    }

    // Dark stave seam
    ctx.fillStyle = '#4a250b';
    ctx.fillRect(i * plankW, 0, 2.5, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createTireTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#27272a';
  ctx.fillRect(0, 0, 256, 128);

  // Diagonal tread blocks
  ctx.fillStyle = '#18181b';
  for (let x = -32; x < 280; x += 20) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 12, 0);
    ctx.lineTo(x + 32, 64);
    ctx.lineTo(x + 20, 64);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x + 20, 64);
    ctx.lineTo(x + 32, 64);
    ctx.lineTo(x + 12, 128);
    ctx.lineTo(x, 128);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(10, 18, 35, 0.55)');
  grad.addColorStop(0.6, 'rgba(10, 18, 35, 0.24)');
  grad.addColorStop(1, 'rgba(10, 18, 35, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSunGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0, 'rgba(255, 253, 235, 1)');
  grad.addColorStop(0.2, 'rgba(254, 240, 138, 0.85)');
  grad.addColorStop(0.5, 'rgba(253, 224, 71, 0.25)');
  grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface DynamicLabel {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  draw: (text: string) => void;
}

export function createOutlinedLabel(
  initialText: string,
  opts: {
    width?: number;
    height?: number;
    fontSize?: number;
    fill?: string;
    stroke?: string;
    pillBg?: string;
    pillStroke?: string;
  } = {},
): DynamicLabel {
  const width = opts.width ?? 256;
  const height = opts.height ?? 128;
  const fontSize = opts.fontSize ?? 74;
  const fill = opts.fill ?? '#ffffff';
  const stroke = opts.stroke ?? '#0f172a';

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;

  const draw = (text: string) => {
    ctx.clearRect(0, 0, width, height);

    if (opts.pillBg) {
      const padX = 16;
      const padY = 14;
      const rw = width - padX * 2;
      const rh = height - padY * 2;
      const r = rh / 2;
      ctx.beginPath();
      ctx.roundRect(padX, padY, rw, rh, r);
      ctx.fillStyle = opts.pillBg;
      ctx.fill();
      if (opts.pillStroke) {
        ctx.lineWidth = 6;
        ctx.strokeStyle = opts.pillStroke;
        ctx.stroke();
      }
    }

    ctx.font = `900 ${fontSize}px "Outfit", "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(8, Math.round(fontSize * 0.16));
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, width / 2, height / 2 + 2);
    ctx.fillStyle = fill;
    ctx.fillText(text, width / 2, height / 2 + 2);

    texture.needsUpdate = true;
  };

  draw(initialText);

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  return { sprite, canvas, ctx, texture, draw };
}
