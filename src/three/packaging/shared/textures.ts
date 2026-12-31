/**
 * 包装样机共享：纯程序化 CanvasTexture 生成器（模块级缓存）
 *
 * 全部纹理由 2D Canvas 现场绘制，零外部图片资源。
 * 注意：缓存的纹理为进程级共享资源，模型组件 **不要** 对其调用 dispose()。
 * Three.js 约定：alphaMap 读取绿色通道，因此遮罩统一用「白图黑底」灰度绘制。
 */

import * as THREE from 'three';

const cache = new Map<string, THREE.CanvasTexture>();

/** 确定性伪随机数（mulberry32），保证每次生成的纹理一致 */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  return { canvas, ctx };
}

function toTexture(
  canvas: HTMLCanvasElement,
  opts: { srgb?: boolean; repeat?: [number, number]; wrap?: boolean } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (opts.wrap !== false) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** 由高度图画布经 Sobel 算子生成切线空间法线贴图 */
function heightCanvasToNormal(heightCanvas: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d');
  if (!src) throw new Error('Canvas 2D context unavailable');
  const data = src.getImageData(0, 0, w, h).data;
  const { canvas, ctx } = createCanvas(w, h);
  const out = ctx.createImageData(w, h);
  const sample = (x: number, y: number): number => {
    const xx = (x + w) % w;
    const yy = (y + h) % h;
    return data[(yy * w + xx) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * w + x) * 4;
      out.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}

function cached(key: string, build: () => THREE.CanvasTexture): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const tex = build();
  cache.set(key, tex);
  return tex;
}

/** 细腻纸张颗粒（凹凸 / 粗糙度贴图），用于纸盒、卡纸、标签 */
export function getPaperGrainTexture(size = 512): THREE.CanvasTexture {
  return cached(`paper-grain-${size}`, () => {
    const { canvas, ctx } = createCanvas(size, size);
    const rng = makeRng(1337);
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const v = 128 + (rng() - 0.5) * 46;
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // 短纤维
    ctx.lineWidth = 1;
    for (let i = 0; i < size * 1.6; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const a = rng() * Math.PI * 2;
      const len = 3 + rng() * 9;
      const bright = rng() > 0.5;
      ctx.strokeStyle = bright ? 'rgba(210,210,210,0.35)' : 'rgba(70,70,70,0.28)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
    return toTexture(canvas, { repeat: [3, 3] });
  });
}

/** 牛皮纸 / 卡纸底色（sRGB 颜色贴图），带云絮与植物纤维 */
export function getFiberPaperTexture(baseHex: string, fiberHex: string, size = 512): THREE.CanvasTexture {
  return cached(`fiber-${baseHex}-${fiberHex}-${size}`, () => {
    const { canvas, ctx } = createCanvas(size, size);
    const rng = makeRng(baseHex.length * 977 + size);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    // 云状色斑
    for (let i = 0; i < 180; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 12 + rng() * 48;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = rng() > 0.5;
      g.addColorStop(0, dark ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.05)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 植物纤维丝
    ctx.strokeStyle = fiberHex;
    for (let i = 0; i < 520; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const a = rng() * Math.PI * 2;
      const len = 4 + rng() * 16;
      ctx.globalAlpha = 0.1 + rng() * 0.28;
      ctx.lineWidth = 0.6 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(a + 0.4) * len * 0.5,
        y + Math.sin(a + 0.4) * len * 0.5,
        x + Math.cos(a) * len,
        y + Math.sin(a) * len,
      );
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return toTexture(canvas, { srgb: true, repeat: [2, 2] });
  });
}

/**
 * 瓦楞纸切口纹理（灰度，供材质 color 染色）：
 * 上下两条面纸 + 中间正弦波形瓦楞芯，贴在飞机盒侧壁的裁切边上。
 */
export function getPaperRoughnessTexture(size = 256): THREE.CanvasTexture {
  return cached('paper-rough-' + size, () => {
    const { canvas, ctx } = createCanvas(size, size);
    const rng = makeRng(55231);
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const v = Math.round(226 + rng() * 28);
      img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return toTexture(canvas, { repeat: [4, 4] });
  });
}

export function getWoodNormalTexture(key: string): THREE.CanvasTexture {
  return cached('wood-normal-' + key, () => {
    const size = 256;
    const { canvas, ctx } = createCanvas(size, size);
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, size, size);
    const rng = makeRng(7719);
    for (let i = 0; i < 180; i++) {
      const y0 = (i / 180) * size, v = rng() > 0.5 ? 175 : 82;
      ctx.strokeStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.35)';
      ctx.lineWidth = 0.7 + rng() * 1.8;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 4) {
        const y = y0 + Math.sin((x / size) * Math.PI * 4 + i) * 2.2;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    return toTexture(heightCanvasToNormal(canvas, 1.5), { repeat: [1, 1] });
  });
}

export function getCorrugatedEdgeTexture(): THREE.CanvasTexture {
  return cached('corrugated-edge', () => {
    const w = 512;
    const h = 64;
    const { canvas, ctx } = createCanvas(w, h);
    ctx.fillStyle = '#2e2620';
    ctx.fillRect(0, 0, w, h);
    // 上下两层面纸
    ctx.fillStyle = '#d8d2c8';
    ctx.fillRect(0, 0, w, 9);
    ctx.fillRect(0, h - 9, w, 9);
    // 瓦楞芯正弦波
    ctx.strokeStyle = '#bdb5a8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    const waves = 16;
    for (let x = 0; x <= w; x++) {
      const y = h / 2 + Math.sin((x / w) * Math.PI * 2 * waves) * (h / 2 - 12);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    return toTexture(canvas, { srgb: true, repeat: [1, 1] });
  });
}

/** 软管封口压纹法线：细密横向热封条 + 顶部纵向齿纹 */
export function getTubeCrimpNormalTexture(): THREE.CanvasTexture {
  return cached('tube-crimp-normal', () => {
    const w = 256;
    const h = 256;
    const { canvas, ctx } = createCanvas(w, h);
    for (let y = 0; y < h; y++) {
      const t = y / h;
      let v: number;
      if (t > 0.74) {
        // 顶部 1/4 为纵向齿纹（高频竖条）
        v = 128;
      } else {
        // 下部为横向热封压条
        v = 128 + Math.sin(t * Math.PI * 2 * 13) * 96;
      }
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, w, 1);
    }
    // 顶部纵向滚花齿
    for (let x = 0; x < w; x++) {
      const v = 128 + Math.sin((x / w) * Math.PI * 2 * 40) * 105;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, h * 0.74, 1, h * 0.26);
    }
    const nrm = heightCanvasToNormal(canvas, 2.2);
    return toTexture(nrm, { repeat: [1, 1] });
  });
}

/** 滴管盖竖向防滑棱纹法线（配合几何棱纹增加微表面细节） */
export function getRibbedNormalTexture(ribs = 48): THREE.CanvasTexture {
  return cached(`ribbed-normal-${ribs}`, () => {
    const w = 512;
    const h = 32;
    const { canvas, ctx } = createCanvas(w, h);
    for (let x = 0; x < w; x++) {
      const v = 128 + Math.cos((x / w) * Math.PI * 2 * ribs) * 110;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, 0, 1, h);
    }
    return toTexture(heightCanvasToNormal(canvas, 2.6), { repeat: [1, 1] });
  });
}

export interface CondensationMaps {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const condensationCache = new Map<number, CondensationMaps>();

/**
 * 易拉罐冷凝水珠：球形水珠高度场 → 法线贴图；粗糙度贴图在水珠处极低（镜面）、
 * 干燥罐身保持金属拉丝粗糙度，配合 clearcoat 形成真实湿润感。
 */
export function getCondensationMaps(size = 512): CondensationMaps {
  const hit = condensationCache.get(size);
  if (hit) return hit;

  const { canvas: heightCanvas, ctx } = createCanvas(size, size);
  const { canvas: roughCanvas, ctx: rctx } = createCanvas(size, size);
  const rng = makeRng(20240426);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#ffffff';
  rctx.fillRect(0, 0, size, size);

  const drawDrop = (x: number, y: number, r: number, stretchY: number): void => {
    ctx.save();
    rctx.save();
    ctx.translate(x, y);
    rctx.translate(x, y);
    ctx.scale(1, stretchY);
    rctx.scale(1, stretchY);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.65, 'rgba(190,190,190,0.92)');
    g.addColorStop(0.9, 'rgba(70,70,70,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    const rg = rctx.createRadialGradient(0, 0, 0, 0, 0, r);
    rg.addColorStop(0, 'rgba(42,42,42,1)');
    rg.addColorStop(0.78, 'rgba(70,70,70,0.95)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    rctx.fillStyle = rg;
    rctx.beginPath();
    rctx.arc(0, 0, r, 0, Math.PI * 2);
    rctx.fill();
    ctx.restore();
    rctx.restore();
  };

  // 细密水雾
  for (let i = 0; i < 900; i++) {
    drawDrop(rng() * size, rng() * size, 1.1 + rng() * 2.2, 1);
  }
  // 中等水珠
  for (let i = 0; i < 190; i++) {
    drawDrop(rng() * size, rng() * size, 3 + rng() * 5.5, 1 + rng() * 0.25);
  }
  // 重力下垂的大水滴
  for (let i = 0; i < 34; i++) {
    drawDrop(rng() * size, rng() * size, 6 + rng() * 6, 1.25 + rng() * 0.55);
  }

  const maps: CondensationMaps = {
    normalMap: toTexture(heightCanvasToNormal(heightCanvas, 3.4), { repeat: [2, 1.4] }),
    roughnessMap: toTexture(roughCanvas, { repeat: [2, 1.4] }),
  };
  condensationCache.set(size, maps);
  return maps;
}

/** 木纹（sRGB 颜色贴图）：原木 / 胡桃木盖 */
export function getWoodTexture(baseHex: string, grainHex: string, size = 512): THREE.CanvasTexture {
  return cached(`wood-${baseHex}-${grainHex}-${size}`, () => {
    const { canvas, ctx } = createCanvas(size, size);
    const rng = makeRng(8811 + size);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = grainHex;
    for (let i = 0; i < 150; i++) {
      const y0 = (i / 150) * size + (rng() - 0.5) * 3;
      const amp = 2 + rng() * 7;
      const freq = 1 + rng() * 2.5;
      const phase = rng() * Math.PI * 2;
      ctx.globalAlpha = 0.08 + rng() * 0.26;
      ctx.lineWidth = 0.6 + rng() * 2.4;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 6) {
        const y = y0 + Math.sin((x / size) * Math.PI * 2 * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return toTexture(canvas, { srgb: true, repeat: [1, 1] });
  });
}

/** 粗陶 / 陶土颗粒斑点（sRGB 颜色贴图） */
export function getSpeckleTexture(baseHex: string, size = 512): THREE.CanvasTexture {
  return cached(`speckle-${baseHex}-${size}`, () => {
    const { canvas, ctx } = createCanvas(size, size);
    const rng = makeRng(4242 + size);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 1400; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 0.4 + rng() * 1.5;
      const dark = rng() > 0.32;
      ctx.fillStyle = dark ? 'rgba(72,58,46,0.32)' : 'rgba(255,250,240,0.3)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return toTexture(canvas, { srgb: true, repeat: [2, 2] });
  });
}

/** 铝箔细微褶皱法线 */
export function getCrinkleNormalTexture(size = 512): THREE.CanvasTexture {
  return cached(`crinkle-${size}`, () => {
    const { canvas, ctx } = createCanvas(size, size);
    const rng = makeRng(9901 + size);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 260; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const a = rng() * Math.PI * 2;
      const len = 20 + rng() * 70;
      ctx.strokeStyle = rng() > 0.5 ? 'rgba(210,210,210,0.35)' : 'rgba(60,60,60,0.35)';
      ctx.lineWidth = 1 + rng() * 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
    return toTexture(heightCanvasToNormal(canvas, 1.4), { repeat: [2, 2] });
  });
}

/** 缎带斜纹编织法线 */
export function getSatinNormalTexture(): THREE.CanvasTexture {
  return cached('satin-normal', () => {
    const size = 128;
    const { canvas, ctx } = createCanvas(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x += 2) {
        const v = 128 + Math.sin(((x + y) / size) * Math.PI * 2 * 16) * 80;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 1);
      }
    }
    return toTexture(heightCanvasToNormal(canvas, 1.1), { repeat: [6, 2] });
  });
}

/**
 * 烫金遮罩（白图黑底，供 alphaMap 使用）：
 * 细双线边框 + 居中几何徽记，用于天地盖礼盒的烫金工艺。
 */
export function getFoilStampMask(size = 512): THREE.CanvasTexture {
  return cached(`foil-mask-${size}`, () => {
    const { canvas, ctx } = createCanvas(size, size);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    // 外框双线
    const m = size * 0.07;
    ctx.lineWidth = size * 0.008;
    ctx.strokeRect(m, m, size - m * 2, size - m * 2);
    ctx.lineWidth = size * 0.003;
    const m2 = size * 0.095;
    ctx.strokeRect(m2, m2, size - m2 * 2, size - m2 * 2);
    // 居中徽记：同心圆 + 菱形
    const cx = size / 2;
    const cy = size / 2;
    ctx.lineWidth = size * 0.006;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.085, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = size * 0.003;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.105, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    const d = size * 0.05;
    ctx.moveTo(cx, cy - d);
    ctx.lineTo(cx + d, cy);
    ctx.lineTo(cx, cy + d);
    ctx.lineTo(cx - d, cy);
    ctx.closePath();
    ctx.fill();
    // 底部装饰细线
    ctx.lineWidth = size * 0.004;
    ctx.beginPath();
    ctx.moveTo(size * 0.34, size * 0.78);
    ctx.lineTo(size * 0.66, size * 0.78);
    ctx.stroke();
    return toTexture(canvas, { wrap: false });
  });
}

/** 平面槽位圆角遮罩（白图黑底，供 alphaMap 使用） */
export function getRoundedRectAlpha(radiusFrac: number, aspect: number, size = 256): THREE.CanvasTexture {
  const key = `rounded-${radiusFrac.toFixed(3)}-${aspect.toFixed(3)}-${size}`;
  return cached(key, () => {
    const w = aspect >= 1 ? size : Math.max(16, Math.round(size * aspect));
    const h = aspect >= 1 ? Math.max(16, Math.round(size / aspect)) : size;
    const { canvas, ctx } = createCanvas(w, h);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const r = Math.min(w, h) * radiusFrac;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(w - r, 0);
    ctx.quadraticCurveTo(w, 0, w, r);
    ctx.lineTo(w, h - r);
    ctx.quadraticCurveTo(w, h, w - r, h);
    ctx.lineTo(r, h);
    ctx.quadraticCurveTo(0, h, 0, h - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();
    return toTexture(canvas, { wrap: false });
  });
}
