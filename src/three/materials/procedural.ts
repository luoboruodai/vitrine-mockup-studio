/**
 * 程序化贴图库（纯 Canvas2D 生成，无外部图片/网络依赖，全部可无缝平铺并按 kind+size+colorSpace 缓存）
 */

import * as THREE from 'three';

export type ProceduralTextureKind =
  | 'fabric'
  | 'paper'
  | 'concrete'
  | 'brushed'
  | 'noise'
  | 'ribbed';

export interface ProceduralTextureOptions {
  /**
   * 纹理色彩空间：
   * - 法线 / 凹凸 / 粗糙度等数据贴图必须使用 `THREE.NoColorSpace`（默认）
   * - 直接作为彩色漫反射 `map` 时传 `THREE.SRGBColorSpace`
   */
  colorSpace?: THREE.ColorSpace;
}

const TEXTURE_CACHE = new Map<string, THREE.CanvasTexture>();

/** 创建 2D 画布（浏览器 / Electron 渲染进程优先 HTMLCanvasElement，兜底 OffscreenCanvas） */
export function createCanvas2D(width: number, height = width): HTMLCanvasElement {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height) as unknown as HTMLCanvasElement;
  }
  throw new Error('[materials] 当前运行环境无 Canvas2D，无法生成程序化贴图');
}

export function get2DContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null;
  if (!ctx) {
    throw new Error('[materials] 无法获取 Canvas 2D 上下文');
  }
  return ctx;
}

function normalizeSize(size: number): number {
  if (!Number.isFinite(size)) return 512;
  return Math.max(16, Math.min(2048, Math.round(size)));
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function toByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}

/** 确定性 Mulberry32 伪随机数发生器（保证每次运行/导出纹理一致） */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 2D 整数格点哈希 → [0, 1) */
function hash2D(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 五次 Perlin 缓动（C2 连续，避免 Sobel 求法线时出现网格折痕） */
function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** 周期性格点值噪声：在 [0, periodX) × [0, periodY) 上严格无缝平铺 */
function periodicValueNoise(
  x: number,
  y: number,
  periodX: number,
  periodY: number,
  seed: number,
): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);

  const ix0 = ((x0 % periodX) + periodX) % periodX;
  const ix1 = (ix0 + 1) % periodX;
  const iy0 = ((y0 % periodY) + periodY) % periodY;
  const iy1 = (iy0 + 1) % periodY;

  const v00 = hash2D(ix0, iy0, seed);
  const v10 = hash2D(ix1, iy0, seed);
  const v01 = hash2D(ix0, iy1, seed);
  const v11 = hash2D(ix1, iy1, seed);

  const vx0 = v00 + (v10 - v00) * fx;
  const vx1 = v01 + (v11 - v01) * fx;
  return vx0 + (vx1 - vx0) * fy;
}

/** 周期性多倍频分形噪声（u, v ∈ [0, 1)，baseFreq 为整数保证无缝） */
function periodicFbm(
  u: number,
  v: number,
  baseFreq: number,
  octaves: number,
  seed: number,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * periodicValueNoise(u * freq, v * freq, freq, freq, seed + o * 1013);
    norm += amp;
    amp *= gain;
    freq *= 2;
  }
  return sum / norm;
}

function configureTexture(tex: THREE.CanvasTexture, colorSpace: THREE.ColorSpace): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** 克隆缓存纹理并设置独立 UV 重复次数（共享底层 Source，不重复占显存，避免污染全局缓存） */
export function cloneTextureWithRepeat<T extends THREE.Texture>(
  source: T,
  repeatX: number,
  repeatY = repeatX,
): T {
  const cloned = source.clone() as T;
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.RepeatWrapping;
  cloned.repeat.set(repeatX, repeatY);
  return cloned;
}

/** 在跨越边界时于 9 个平铺偏移处绘制，确保 Canvas2D 笔触无缝衔接 */
function drawWrapped(
  size: number,
  x: number,
  y: number,
  margin: number,
  drawAt: (ox: number, oy: number) => void,
): void {
  for (let ox = -size; ox <= size; ox += size) {
    const px = x + ox;
    if (px < -margin || px > size + margin) continue;
    for (let oy = -size; oy <= size; oy += size) {
      const py = y + oy;
      if (py < -margin || py > size + margin) continue;
      drawAt(ox, oy);
    }
  }
}

// ───────────────────────── 各纹理生成器 ─────────────────────────

/** 多倍频平滑分形噪点（陶土/皮革/磨砂颗粒/塑料微纹基底） */
function renderNoise(ctx: CanvasRenderingContext2D, size: number): void {
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = periodicFbm(u, v, 4, 5, 1337, 0.52);
      const byte = toByte(clamp01((n - 0.5) * 1.55 + 0.5));
      const idx = (y * size + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** 经纬交织平纹棉麻（含纱线弧形截面、上下交叠与竹节粗细抖动） */
function renderFabric(ctx: CanvasRenderingContext2D, size: number): void {
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const threads = 32;
  const finePeriod = threads * 2;

  for (let y = 0; y < size; y++) {
    const v = (y / size) * threads;
    const iy = Math.floor(v);
    const fy = v - iy;
    const weftCrown = Math.pow(Math.sin(Math.PI * fy), 0.62);
    const weftTone = 0.88 + 0.24 * hash2D(23, iy, 4201);
    const weftArch = Math.sin(Math.PI * fy);

    for (let x = 0; x < size; x++) {
      const u = (x / size) * threads;
      const ix = Math.floor(u);
      const fx = u - ix;
      const warpCrown = Math.pow(Math.sin(Math.PI * fx), 0.62);
      const warpTone = 0.88 + 0.24 * hash2D(ix, 17, 4101);
      const warpArch = Math.sin(Math.PI * fx);

      const warpOnTop = ((ix + iy) & 1) === 0;
      let h: number;
      let striation: number;
      if (warpOnTop) {
        const top = (0.62 * warpCrown + 0.22 + 0.12 * weftArch) * warpTone;
        const under = (0.38 * weftCrown + 0.06) * weftTone;
        h = Math.max(top, under);
        striation = Math.sin(fx * Math.PI * 9 + v * 1.5);
      } else {
        const top = (0.62 * weftCrown + 0.22 + 0.12 * warpArch) * weftTone;
        const under = (0.38 * warpCrown + 0.06) * warpTone;
        h = Math.max(top, under);
        striation = Math.sin(fy * Math.PI * 9 + u * 1.5);
      }

      h += 0.032 * striation;
      h += 0.05 * (periodicValueNoise(u * 2, v * 2, finePeriod, finePeriod, 4301) - 0.5);

      const byte = toByte(clamp01(h));
      const idx = (y * size + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** 纸张纤维 + 细微纸浆杂点（艺术纸 / 牛皮卡纸颗粒） */
function renderPaper(ctx: CanvasRenderingContext2D, size: number): void {
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const base = periodicFbm(u, v, 8, 4, 5101, 0.52);
      const micro = periodicValueNoise(u * 64, v * 64, 64, 64, 5201);
      const h = 0.72 + 0.18 * (base - 0.5) + 0.07 * (micro - 0.5);
      const byte = toByte(clamp01(h));
      const idx = (y * size + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const rng = createRng(5301);
  const fiberCount = Math.round(size * 1.4);
  ctx.lineCap = 'round';

  for (let i = 0; i < fiberCount; i++) {
    const x0 = rng() * size;
    const y0 = rng() * size;
    const len = 4 + rng() * 16;
    const angle = rng() * Math.PI * 2;
    const bend = (rng() - 0.5) * 0.85;
    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;
    const cx = x0 + dx * 0.5 - Math.sin(angle) * len * bend * 0.35;
    const cy = y0 + dy * 0.5 + Math.cos(angle) * len * bend * 0.35;
    const isLight = rng() < 0.65;
    const alpha = isLight ? 0.12 + rng() * 0.18 : 0.08 + rng() * 0.14;
    ctx.strokeStyle = isLight
      ? `rgba(255,255,255,${alpha.toFixed(3)})`
      : `rgba(88,82,74,${alpha.toFixed(3)})`;
    ctx.lineWidth = 0.5 + rng() * 0.9;

    drawWrapped(size, x0, y0, len + 4, (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(x0 + ox, y0 + oy);
      ctx.quadraticCurveTo(cx + ox, cy + oy, x0 + dx + ox, y0 + dy + oy);
      ctx.stroke();
    });
  }

  const speckCount = Math.round(size * 0.9);
  for (let i = 0; i < speckCount; i++) {
    const sx = rng() * size;
    const sy = rng() * size;
    const r = 0.4 + rng() * 0.9;
    const isDark = rng() < 0.55;
    const alpha = 0.08 + rng() * 0.16;
    ctx.fillStyle = isDark
      ? `rgba(70,64,56,${alpha.toFixed(3)})`
      : `rgba(255,255,255,${alpha.toFixed(3)})`;

    drawWrapped(size, sx, sy, r + 2, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(sx + ox, sy + oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

/** 清水混凝土（多频分形云斑 + 砂石骨料 + 气孔凹坑） */
function renderConcrete(ctx: CanvasRenderingContext2D, size: number): void {
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const low = periodicFbm(u, v, 3, 3, 6101, 0.55);
      const mid = periodicFbm(u, v, 14, 3, 6201, 0.5);
      const grit = periodicValueNoise(u * 96, v * 96, 96, 96, 6301);
      const h = 0.6 + 0.22 * (low - 0.5) + 0.16 * (mid - 0.5) + 0.08 * (grit - 0.5);
      const byte = toByte(clamp01(h));
      const idx = (y * size + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const rng = createRng(6401);

  // 砂石骨料斑点
  const aggregateCount = Math.round(size * 0.7);
  for (let i = 0; i < aggregateCount; i++) {
    const ax = rng() * size;
    const ay = rng() * size;
    const r = 0.8 + rng() * 2.1;
    const isLight = rng() < 0.48;
    const alpha = 0.14 + rng() * 0.18;
    ctx.fillStyle = isLight
      ? `rgba(242,240,235,${alpha.toFixed(3)})`
      : `rgba(52,50,46,${alpha.toFixed(3)})`;

    drawWrapped(size, ax, ay, r + 2, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ax + ox, ay + oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // 模板气孔（凹坑 + 细微受光边缘）
  const poreCount = Math.round(size * 0.085);
  for (let i = 0; i < poreCount; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const r = 1.2 + rng() * 3.1;
    const rimOffset = r * 0.45;

    drawWrapped(size, px, py, r + 3, (ox, oy) => {
      const cx = px + ox;
      const cy = py + oy;
      const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      grad.addColorStop(0, 'rgba(18,18,18,0.82)');
      grad.addColorStop(0.65, 'rgba(38,38,38,0.42)');
      grad.addColorStop(1, 'rgba(60,60,60,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(245,245,245,0.20)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(cx + rimOffset * 0.4, cy + rimOffset * 0.4, r * 0.85, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    });
  }
}

/** 水平拉丝金属纹（X/Y 双向无缝，含细微发丝划痕） */
function renderBrushed(ctx: CanvasRenderingContext2D, size: number): void {
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const rowTone = new Float32Array(size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    rowTone[y] =
      0.52 * periodicValueNoise(0, v * 128, 1, 128, 7101) +
      0.3 * periodicValueNoise(0, v * 32, 1, 32, 7201) +
      0.18 * hash2D(0, y, 7301);
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rt = rowTone[y] ?? 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const alongX = periodicValueNoise(u * 12, v * 96, 12, 96, 7401);
      const broad = periodicValueNoise(u * 2, v * 20, 2, 20, 7501);
      const h = 0.54 + 0.26 * (rt - 0.5) + 0.14 * (alongX - 0.5) + 0.08 * (broad - 0.5);
      const byte = toByte(clamp01(h));
      const idx = (y * size + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // 叠加极细水平发丝划痕
  const rng = createRng(7601);
  const scratchCount = Math.round(size * 0.35);
  for (let i = 0; i < scratchCount; i++) {
    const sy = rng() * size;
    const isLight = rng() < 0.5;
    const alpha = 0.05 + rng() * 0.14;
    ctx.strokeStyle = isLight
      ? `rgba(255,255,255,${alpha.toFixed(3)})`
      : `rgba(20,20,20,${alpha.toFixed(3)})`;
    ctx.lineWidth = 0.4 + rng() * 0.7;

    drawWrapped(size, 0, sy, 2, (_ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(0, sy + oy);
      ctx.lineTo(size, sy + oy);
      ctx.stroke();
    });
  }
}

/** 竖向棱纹（长虹玻璃 / 波纹板：圆柱凸棱 + 窄凹槽） */
function renderRibbed(ctx: CanvasRenderingContext2D, size: number): void {
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const ribs = 16;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const phase = u * ribs * Math.PI * 2;
      const s = 0.5 + 0.5 * Math.cos(phase);
      const reed = Math.pow(s, 0.52);
      const grain = periodicValueNoise(u * 96, v * 4, 96, 4, 8101);
      const h = 0.1 + 0.82 * reed + 0.05 * (grain - 0.5);
      const byte = toByte(clamp01(h));
      const idx = (y * size + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** 黑胶唱片同心圆沟槽（含中心标签、锁圈、4 段曲目间隔带、外缘凸起） */
function renderVinylGrooves(ctx: CanvasRenderingContext2D, size: number): void {
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = size * 0.5;
  const trackGaps = [0.445, 0.585, 0.725, 0.855];
  const gapHalfWidth = 0.0072;

  for (let y = 0; y < size; y++) {
    const dy = y + 0.5 - half;
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - half;
      const r = Math.sqrt(dx * dx + dy * dy) / half;
      let h: number;

      if (r < 0.032) {
        // 中心圆孔
        h = 0.04;
      } else if (r < 0.046) {
        // 圆孔倒角边
        h = 0.72;
      } else if (r < 0.335) {
        // 纸质中心标签区域
        const labelNoise = periodicValueNoise((x / size) * 32, (y / size) * 32, 32, 32, 9001);
        h = 0.55 + 0.05 * (labelNoise - 0.5);
      } else if (r < 0.349) {
        // 标签外缘凸筋
        h = 0.78;
      } else if (r < 0.374) {
        // 光滑引出区 + 锁圈（locked groove）
        const d = (r - 0.361) / 0.0018;
        h = 0.62 - 0.18 * Math.exp(-d * d);
      } else if (r <= 0.982) {
        // 音乐沟槽区
        let inGap = false;
        for (let g = 0; g < trackGaps.length; g++) {
          const gapCenter = trackGaps[g];
          if (gapCenter !== undefined && Math.abs(r - gapCenter) < gapHalfWidth) {
            inGap = true;
            break;
          }
        }
        const grooveWave = 0.5 + 0.5 * Math.sin(r * 210 * Math.PI * 2);
        const dynamic = periodicValueNoise(r * 28, 0, 28, 1, 9101);
        const amp = inGap ? 0.12 : 0.55 + 0.42 * dynamic;
        const base = inGap ? 0.47 : 0.55;
        h = base + (grooveWave - 0.5) * 0.38 * amp;
      } else {
        // 外缘保护唇边
        h = 0.74;
      }

      const byte = toByte(clamp01(h));
      const idx = (y * size + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

const GENERATORS: Record<ProceduralTextureKind, (ctx: CanvasRenderingContext2D, size: number) => void> = {
  fabric: renderFabric,
  paper: renderPaper,
  concrete: renderConcrete,
  brushed: renderBrushed,
  noise: renderNoise,
  ribbed: renderRibbed,
};

// ───────────────────────── 对外 API ─────────────────────────

/**
 * 获取程序化 CanvasTexture（按 kind + size + colorSpace 缓存复用）。
 *
 * 注意：返回的是共享缓存实例，若需单独修改 `repeat` / `offset` / `rotation`，
 * 请使用 `cloneTextureWithRepeat(tex, rx, ry)`，切勿直接改写缓存实例。
 */
export function getProceduralTexture(
  kind: ProceduralTextureKind,
  size = 512,
  options?: ProceduralTextureOptions,
): THREE.CanvasTexture {
  const s = normalizeSize(size);
  const colorSpace = options?.colorSpace ?? THREE.NoColorSpace;
  const key = `proc:${kind}:${s}:${colorSpace}`;

  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const generator = GENERATORS[kind];
  if (!generator) {
    throw new Error(`[materials] 未知程序化贴图类型: ${String(kind)}`);
  }

  const canvas = createCanvas2D(s, s);
  const ctx = get2DContext(canvas);
  generator(ctx, s);

  const tex = configureTexture(new THREE.CanvasTexture(canvas), colorSpace);
  tex.name = `procedural:${kind}:${s}`;
  TEXTURE_CACHE.set(key, tex);
  return tex;
}

/** 黑胶唱片沟槽专用高度图（缓存复用，供 vinyl 预设及唱片模型直接使用） */
export function getVinylGrooveTexture(
  size = 512,
  colorSpace: THREE.ColorSpace = THREE.NoColorSpace,
): THREE.CanvasTexture {
  const s = normalizeSize(size);
  const key = `proc:vinyl-groove:${s}:${colorSpace}`;

  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const canvas = createCanvas2D(s, s);
  const ctx = get2DContext(canvas);
  renderVinylGrooves(ctx, s);

  const tex = configureTexture(new THREE.CanvasTexture(canvas), colorSpace);
  tex.name = `procedural:vinyl-groove:${s}`;
  TEXTURE_CACHE.set(key, tex);
  return tex;
}

/** 释放全部程序化贴图缓存（主要用于热更新或测试清理） */
export function disposeProceduralTextureCache(): void {
  for (const tex of TEXTURE_CACHE.values()) {
    tex.dispose();
  }
  TEXTURE_CACHE.clear();
}
