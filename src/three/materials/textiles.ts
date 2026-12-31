/**
 * Vitrine · 范样橱窗 — 写实织物 / 棉纸 / 陶土微表面程序化贴图库（three@0.187）
 *
 * 纯数学 + Uint8Array 生成 DataTexture（法线贴图 + ORM 贴图：R=AO, G=粗糙度, B=金属度0），
 * 零 Canvas / DOM / 外部图片依赖（SSR 与 Node 测试环境同样可安全导入）。
 *
 * 显存与生命周期策略：
 * 1. 基础纹理按 kind+size 在模块级缓存，所有材质通过 .clone() 共享同一个 THREE.Source，
 *    同一纹理参数组合在 WebGLTextures 中仅对应一份 GPU WebGLTexture（usedTimes 引用计数）。
 * 2. 绑定到材质的克隆纹理通过 trackMaterialTextures 登记，在 material.dispose() 时自动 dispose，
 *    最后一个引用释放时 GPU 显存随之真正回收；基础缓存亦可由 disposeTextileCache() 统一释放。
 */

import * as THREE from 'three';

export type TextileKind =
  | 'canvas'
  | 'jersey'
  | 'french-terry'
  | 'rib-knit'
  | 'twill'
  | 'brim-stitch'
  | 'thread'
  | 'embroidery'
  | 'cotton-paper'
  | 'clay-pores';

export interface TextileMaps {
  normal: THREE.DataTexture;
  orm: THREE.DataTexture;
}

export interface BindTextileOptions {
  /** UV 重复次数 [rx, ry]，默认 [1, 1] */
  repeat?: readonly [number, number];
  /** UV 偏移 [ox, oy]，默认 [0, 0] */
  offset?: readonly [number, number];
  /** 法线强度（同时写入 normalScale.x/y），默认 1 */
  normalScale?: number;
  /** AO 强度（0 关闭 aoMap），默认 0.35 */
  aoMapIntensity?: number;
  /** 是否挂 roughnessMap（G 通道），默认 true */
  roughnessMap?: boolean;
  /** 是否挂 aoMap（R 通道），默认 true */
  aoMap?: boolean;
  /** 是否使用 RepeatWrapping（压凹整张牌面贴图传 false 使用 ClampToEdge），默认 true */
  wrap?: boolean;
}

export interface DebossedPaperSpec {
  /** 当前网格面的物理宽度（cm） */
  faceW: number;
  /** 当前网格面的物理高度（cm） */
  faceH: number;
  /** 压凹边框中心线相对牌面中心的半宽（cm，同一物理值可跨不同内缩网格精确对齐） */
  borderHalfW: number;
  /** 压凹边框中心线相对牌面中心的半高（cm） */
  borderHalfH: number;
  /** 压凹边框圆角半径（cm） */
  cornerRadius: number;
  /** 压凹线槽半宽（cm），默认 0.065 */
  grooveHalfWidth?: number;
  /** 贴图像素宽度（高度按 faceH/faceW 等比推算），默认 512 */
  pixelWidth?: number;
}

const TAU = Math.PI * 2;

// ───────────────────────── 确定性随机与周期噪声 ─────────────────────────

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0 || 1e-6));
  return t * t * (3 - 2 * t);
}

/** 平滑最大值（多项式，避免两根纱线交叠处出现硬折痕） */
function smoothMax(a: number, b: number, k: number): number {
  const h = clamp01(0.5 + (0.5 * (a - b)) / k);
  return a + (b - a) * h + k * h * (1 - h);
}

function periodicValueNoise(
  x: number,
  y: number,
  periodX: number,
  periodY: number,
  seed: number,
): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx0 = x - x0;
  const fy0 = y - y0;
  const fx = fx0 * fx0 * (3 - 2 * fx0);
  const fy = fy0 * fy0 * (3 - 2 * fy0);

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

/** 双线性采样周期单元高度/属性网格（gx, gy 以格为单位） */
function samplePeriodicGrid(grid: Float32Array, n: number, gx: number, gy: number): number {
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const ix0 = ((x0 % n) + n) % n;
  const iy0 = ((y0 % n) + n) % n;
  const ix1 = (ix0 + 1) % n;
  const iy1 = (iy0 + 1) % n;
  const a = grid[iy0 * n + ix0] ?? 0;
  const b = grid[iy0 * n + ix1] ?? 0;
  const c = grid[iy1 * n + ix0] ?? 0;
  const d = grid[iy1 * n + ix1] ?? 0;
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

// ───────────────────────── 高度 → 法线 + ORM 纹理封装 ─────────────────────────

interface SurfaceField {
  width: number;
  height: number;
  /** 高度（任意单位，配合 strength 或物理像素尺寸换算斜率） */
  h: Float32Array;
  /** 粗糙度乘子 G 通道（0..1） */
  rough: Float32Array;
  /** AO 环境遮蔽 R 通道（0..1，1 为无遮蔽） */
  ao: Float32Array;
}

interface NormalBuildOptions {
  strength: number;
  /** 采样网格步长（像素对应物理 cm 时传入 dxCm 实现物理坡度），默认 1 */
  dx?: number;
  dy?: number;
  /** 是否四方连续环绕采样，默认 true */
  wrap?: boolean;
}

function makeDataTexture(
  data: Uint8Array,
  width: number,
  height: number,
  wrap: boolean,
  name: string,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.name = name;
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function buildMapsFromField(field: SurfaceField, opts: NormalBuildOptions): TextileMaps {
  const { width: w, height: h, h: height, rough, ao } = field;
  const wrap = opts.wrap !== false;
  const strength = opts.strength;
  const dxStep = opts.dx ?? 1;
  const dyStep = opts.dy ?? 1;
  // 归一化参考步长，保证默认 dx=1 时梯度公式与像素差分一致
  const gxScale = strength / dxStep;
  const gyScale = strength / dyStep;

  const normalData = new Uint8Array(w * h * 4);
  const ormW = Math.max(16, Math.floor(w / 2));
  const ormH = Math.max(16, Math.floor(h / 2));
  const ormData = new Uint8Array(ormW * ormH * 4);

  const sampleH = (x: number, y: number): number => {
    const wx = wrap ? ((x % w) + w) % w : x < 0 ? 0 : x >= w ? w - 1 : x;
    const wy = wrap ? ((y % h) + h) % h : y < 0 ? 0 : y >= h ? h - 1 : y;
    return height[wy * w + wx] ?? 0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // DataTexture flipY=false：数组行号 y+1 对应 UV 的 v+dv，故 ny = -(dH/dv)
      const gx = (sampleH(x + 1, y) - sampleH(x - 1, y)) * 0.5 * gxScale;
      const gy = (sampleH(x, y + 1) - sampleH(x, y - 1)) * 0.5 * gyScale;
      const nx = -gx;
      const ny = -gy;
      const nz = 1;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const idx = (y * w + x) * 4;
      normalData[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;
    }
  }

  // ORM 使用半分辨率（粗糙度与 AO 为低频信号，UV 平铺范围与全分辨率法线完全一致，节省一半以上显存）
  for (let oy = 0; oy < ormH; oy++) {
    const sy0 = Math.min(h - 1, oy * 2);
    const sy1 = Math.min(h - 1, sy0 + 1);
    for (let ox = 0; ox < ormW; ox++) {
      const sx0 = Math.min(w - 1, ox * 2);
      const sx1 = Math.min(w - 1, sx0 + 1);
      const r =
        ((rough[sy0 * w + sx0] ?? 0.9) +
          (rough[sy0 * w + sx1] ?? 0.9) +
          (rough[sy1 * w + sx0] ?? 0.9) +
          (rough[sy1 * w + sx1] ?? 0.9)) *
        0.25;
      const a =
        ((ao[sy0 * w + sx0] ?? 1) +
          (ao[sy0 * w + sx1] ?? 1) +
          (ao[sy1 * w + sx0] ?? 1) +
          (ao[sy1 * w + sx1] ?? 1)) *
        0.25;
      const idx = (oy * ormW + ox) * 4;
      ormData[idx] = Math.round(clamp01(a) * 255);
      ormData[idx + 1] = Math.round(clamp01(r) * 255);
      ormData[idx + 2] = 0;
      ormData[idx + 3] = 255;
    }
  }

  return {
    normal: makeDataTexture(normalData, w, h, wrap, `textile-normal`),
    orm: makeDataTexture(ormData, ormW, ormH, wrap, `textile-orm`),
  };
}

// ───────────────────────── 1. 机织面料：粗支帆布 & 3/1 斜纹棉 ─────────────────────────

/**
 * 连续纱线交织模型：
 * 不依赖离散格点相位，直接用沿纱线方向全局 C∞ 连续的余弦起伏描述经/纬浮沉，
 * 横截面为圆弧冠形，纱线边缘自然形成纱间缝隙，叠加股线捻纹、竹节不匀与棉绒微噪。
 */
function generateWoven(size: number, variant: 'canvas' | 'twill'): SurfaceField {
  const isTwill = variant === 'twill';
  const nx = isTwill ? 32 : 24;
  const ny = isTwill ? 32 : 24;
  const period = isTwill ? 4 : 2;
  const halfW = isTwill ? 0.47 : 0.47;

  const warpTone = new Float32Array(nx);
  const weftTone = new Float32Array(ny);
  for (let i = 0; i < nx; i++) warpTone[i] = 0.93 + hash2D(i, 3, isTwill ? 701 : 601) * 0.14;
  for (let i = 0; i < ny; i++) weftTone[i] = 0.93 + hash2D(5, i, isTwill ? 702 : 602) * 0.14;

  const h = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  // 周期内环绕相位距离（0..period），返回距参考点的最短距离（0..period/2）
  const wrapDist = (delta: number, p: number): number => {
    const d = ((delta % p) + p) % p;
    return d < p - d ? d : p - d;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const gy = v * ny;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const gx = u * nx;
      const ix = Math.floor(gx);
      const fx = gx - ix;
      const ixw = ((ix % nx) + nx) % nx;

      const iy = Math.floor(gy);
      const fy = gy - iy;
      const dx = fx - 0.5;
      const dy = fy - 0.5;

      // 纱线横截面：圆润纱冠（圆纱受横向挤压略扁圆）
      const wx = dx / halfW;
      const wy = dy / halfW;
      const warpCrown = wx * wx < 1 ? Math.sqrt(1 - wx * wx) : 0;
      const weftCrown = wy * wy < 1 ? Math.sqrt(1 - wy * wy) : 0;

      // 浮沉高度：沿纱长连续正弦起伏（无平顶方块），经纬在每一交叉点严格反相
      let liftW: number;
      let liftF: number;
      if (!isTwill) {
        liftW = 0.5 + 0.5 * Math.cos(Math.PI * (gy - (ix + 0.5)));
        liftF = 0.5 + 0.5 * Math.cos(Math.PI * (gx - (iy + 1.5)));
      } else {
        // 3/1 右斜纹：经纱下潜中心 gy=ix+0.5（三上一下连续浮沉），纬纱上跨中心 gx=iy+0.5
        liftW = 0.5 - 0.5 * Math.cos((TAU * (gy - (ix + 0.5))) / 4);
        liftF = 0.5 + 0.5 * Math.cos((TAU * (gx - (iy + 0.5))) / 4);
      }

      // 竹节与粗细不匀（沿纱长缓慢变化）
      const slubW = 1 + (isTwill ? 0.05 : 0.14) * (periodicValueNoise(u * 6, v * 18, 6, 18, 611) - 0.5) * 2;
      const slubF = 1 + (isTwill ? 0.05 : 0.14) * (periodicValueNoise(u * 18, v * 6, 18, 6, 612) - 0.5) * 2;

      const baseBed = 0.08;
      const hWarp = (baseBed + 0.85 * warpCrown * (0.22 + 0.78 * liftW)) * (warpTone[ixw] ?? 1) * slubW;
      const hWeft = (baseBed + 0.85 * weftCrown * (0.22 + 0.78 * liftF)) * (weftTone[iy % ny] ?? 1) * slubF;

      let height = smoothMax(hWarp, hWeft, 0.11);

      // 顺纱向捻纹（捻回角约 20–30°：沿纱长方向为主，缓慢斜向推进）
      const warpOnTop = hWarp >= hWeft;
      const crown = warpOnTop ? warpCrown : weftCrown;
      let twist: number;
      let fiberStriation: number;
      if (warpOnTop) {
        twist = Math.sin(TAU * (fx * 2 + gy * 0.5));
        fiberStriation = periodicValueNoise(u * 192, v * 48, 192, 48, 621) - 0.5;
      } else {
        twist = Math.sin(TAU * (fy * 2 + gx * 0.5));
        fiberStriation = periodicValueNoise(u * 48, v * 192, 48, 192, 622) - 0.5;
      }
      const microFuzz = periodicValueNoise(u * 112, v * 112, 112, 112, 620) - 0.5;

      height += crown * (twist * (isTwill ? 0.012 : 0.02) + fiberStriation * 0.02 + microFuzz * 0.016);

      // 粗糙度：纱冠捻合紧密略低（0.88），纱沟/绒毛处更漫散（0.98）
      const r = 0.985 - crown * 0.1 + twist * crown * 0.02 + microFuzz * 0.04;
      // AO：纱线交叉低谷与缝隙产生柔和接触遮蔽
      const aoVal = 0.44 + 0.56 * smoothstep(0.06, 0.8, height);

      const idx = y * size + x;
      h[idx] = height;
      rough[idx] = clamp01(r);
      ao[idx] = clamp01(aoVal);
    }
  }

  return { width: size, height: size, h, rough, ao };
}

// ───────────────────────── 2. 针织单元：精梳棉平纹 & 毛圈布 ─────────────────────────

interface KnitUnit {
  n: number;
  h: Float32Array;
  crown: Float32Array;
  along: Float32Array;
}

/** Catmull-Rom 闭合样条采样（单枚针织线圈的连续纱线路径） */
function buildLoopCurve(points: readonly (readonly [number, number])[], samplesPerSpan: number) {
  const pts: { x: number; y: number; s: number; z: number }[] = [];
  const count = points.length;
  let arc = 0;
  let prevX = 0;
  let prevY = 0;

  for (let i = 0; i < count; i++) {
    const p0 = points[(i - 1 + count) % count]!;
    const p1 = points[i]!;
    const p2 = points[(i + 1) % count]!;
    const p3 = points[(i + 2) % count]!;
    for (let j = 0; j < samplesPerSpan; j++) {
      const t = j / samplesPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      if (pts.length > 0) arc += Math.hypot(x - prevX, y - prevY);
      prevX = x;
      prevY = y;
      // 高度偏置：两侧线圈腿在上，顶部针编弧与底部沉降弧略低，形成真实挑针交叠
      const legMask = 1 - Math.exp(-Math.pow((x - 0.5) / 0.28, 2));
      const zBias = 0.05 * legMask - 0.04 * (1 - legMask);
      pts.push({ x, y, s: arc, z: zBias });
    }
  }
  return pts;
}

/**
 * 预计算单枚针织循环单元的周期高度场（含相邻 3×3 单元线圈的穿套重叠），
 * 后续逐像素只做双线性插值 + 捻纹/绒毛调制，生成 512² 大图极快。
 */
function buildKnitUnit(n: number, yarnRadius: number, control: readonly (readonly [number, number])[]): KnitUnit {
  const curve = buildLoopCurve(control, 5);
  const segs: { ax: number; ay: number; bx: number; by: number; len: number; s0: number; z: number }[] = [];
  for (let i = 0; i < curve.length; i++) {
    const a = curve[i]!;
    const b = curve[(i + 1) % curve.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > 1e-6) segs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, len, s0: a.s, z: (a.z + b.z) * 0.5 });
  }

  const h = new Float32Array(n * n);
  const crown = new Float32Array(n * n);
  const along = new Float32Array(n * n);

  const offsets = [-1, 0, 1];
  for (let py = 0; py < n; py++) {
    const y = (py + 0.5) / n;
    for (let px = 0; px < n; px++) {
      const x = (px + 0.5) / n;
      let bestH = 0;
      let bestCrown = 0;
      let bestAlong = 0;

      for (const oy of offsets) {
        for (const ox of offsets) {
          for (const seg of segs) {
            const ax = seg.ax + ox;
            const ay = seg.ay + oy;
            const bx = seg.bx + ox;
            const by = seg.by + oy;

            // 线段包围盒快速剔除
            const minX = (ax < bx ? ax : bx) - yarnRadius;
            if (x < minX || x > (ax > bx ? ax : bx) + yarnRadius) continue;
            const minY = (ay < by ? ay : by) - yarnRadius;
            if (y < minY || y > (ay > by ? ay : by) + yarnRadius) continue;

            const vx = bx - ax;
            const vy = by - ay;
            const l2 = vx * vx + vy * vy;
            let t = l2 > 0 ? ((x - ax) * vx + (y - ay) * vy) / l2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const cx = ax + vx * t;
            const cy = ay + vy * t;
            const d = Math.hypot(x - cx, y - cy);
            if (d >= yarnRadius) continue;

            const c = Math.sqrt(1 - (d / yarnRadius) * (d / yarnRadius));
            const tubeH = seg.z + 0.16 + c * 0.85;
            if (tubeH > bestH) {
              bestH = tubeH;
              bestCrown = c;
              bestAlong = seg.s0 + seg.len * t;
            }
          }
        }
      }
      const idx = py * n + px;
      h[idx] = bestH;
      crown[idx] = bestCrown;
      along[idx] = bestAlong;
    }
  }

  return { n, h, crown, along };
}

/** 毛圈布毛圈簇：在单元网格上叠加弧形毛圈（周期环绕写入，尺寸保持在多个纹素以上避免亚像素混叠） */
function buildTerryPile(n: number, loopCount: number, seed: number): Float32Array {
  const pile = new Float32Array(n * n);
  const rng = createRng(seed);

  const stampDot = (x: number, y: number, radius: number, amp: number) => {
    const gx = x * n;
    const gy = y * n;
    const rPix = radius * n;
    const x0 = Math.floor(gx - rPix);
    const x1 = Math.ceil(gx + rPix);
    const y0 = Math.floor(gy - rPix);
    const y1 = Math.ceil(gy + rPix);
    for (let yy = y0; yy <= y1; yy++) {
      const wy = ((yy % n) + n) % n;
      for (let xx = x0; xx <= x1; xx++) {
        const wx = ((xx % n) + n) % n;
        const d = Math.hypot(xx + 0.5 - gx, yy + 0.5 - gy) / Math.max(1, rPix);
        if (d >= 1) continue;
        const val = amp * Math.sqrt(1 - d * d);
        const idx = wy * n + wx;
        const cur = pile[idx] ?? 0;
        pile[idx] = Math.max(cur, val);
      }
    }
  };

  for (let i = 0; i < loopCount; i++) {
    const cx = rng();
    const cy = rng();
    const rx = 0.075 + rng() * 0.07;
    const ry = 0.05 + rng() * 0.06;
    const angle = rng() * Math.PI * 2;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const tubeR = 0.038 + rng() * 0.018;
    const amp = 0.32 + rng() * 0.26;
    const steps = 11;
    for (let k = 0; k <= steps; k++) {
      const a = (k / steps) * Math.PI; // 上半椭圆弧（毛圈拱起）
      const lx = Math.cos(a) * rx;
      const ly = Math.sin(a) * ry;
      const px = cx + lx * ca - ly * sa;
      const py = cy + lx * sa + ly * ca;
      stampDot(px, py, tubeR, amp);
    }
  }
  return pile;
}

const KNIT_CONTROL_JERSEY: readonly (readonly [number, number])[] = [
  [0.5, 0.08],
  [0.32, 0.18],
  [0.22, 0.54],
  [0.12, 0.88],
  [0.5, 0.96],
  [0.88, 0.88],
  [0.78, 0.54],
  [0.68, 0.18],
];

const KNIT_CONTROL_TERRY: readonly (readonly [number, number])[] = [
  [0.5, 0.07],
  [0.3, 0.18],
  [0.2, 0.54],
  [0.1, 0.87],
  [0.5, 0.97],
  [0.9, 0.87],
  [0.8, 0.54],
  [0.7, 0.18],
];

function generateKnit(size: number, variant: 'jersey' | 'french-terry'): SurfaceField {
  const isTerry = variant === 'french-terry';
  const wales = isTerry ? 20 : 28;
  const courses = isTerry ? 26 : 36;
  const unitN = 64;
  const unit = buildKnitUnit(
    unitN,
    isTerry ? 0.16 : 0.16,
    isTerry ? KNIT_CONTROL_TERRY : KNIT_CONTROL_JERSEY,
  );
  const pile = isTerry ? buildTerryPile(unitN, 46, 8401) : null;

  const h = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const gy = v * courses;
    const iy = Math.floor(gy);
    const fy = gy - iy;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const gx = u * wales;
      const ix = Math.floor(gx);
      const fx = gx - ix;

      const unitH = samplePeriodicGrid(unit.h, unitN, fx * unitN, fy * unitN);
      const crown = samplePeriodicGrid(unit.crown, unitN, fx * unitN, fy * unitN);
      const along = samplePeriodicGrid(unit.along, unitN, fx * unitN, fy * unitN);

      // 纱线粗细不匀（精梳棉较均匀，毛圈布略带竹节；周期值与整数 period 严格匹配保证四方连续）
      const slub =
        1 +
        (isTerry ? 0.08 : 0.04) *
          (periodicValueNoise(u * 20, v * 12, 20, 12, isTerry ? 910 : 920) - 0.5) *
          2;
      const yarnTone = 0.97 + 0.06 * (hash2D(((ix % wales) + wales) % wales, 7, 930) - 0.5);

      // 捻纹（沿纱线弧长方向周期变化，乘 crown 在纱线边缘归零消除接缝）
      const twist = Math.sin(TAU * along * (isTerry ? 9 : 12)) * 0.75 + Math.sin(TAU * along * 23) * 0.25;

      // 棉绒微纤维噪点（精梳棉干净细密；毛圈布蓬松明显）
      const fuzzFine = periodicValueNoise(u * 128, v * 128, 128, 128, 940) - 0.5;
      const fuzzCloud = periodicFbm(u, v, 24, 3, 950) - 0.5;
      const fiberPile = pile ? samplePeriodicGrid(pile, unitN, fx * unitN, fy * unitN) : 0;

      let height = unitH * slub * yarnTone;
      height += crown * twist * (isTerry ? 0.018 : 0.014);
      height += crown * fuzzFine * (isTerry ? 0.075 : 0.032);
      height += fuzzCloud * (isTerry ? 0.07 : 0.018);
      if (pile) {
        height = height * 0.85 + fiberPile * 0.55 + fuzzFine * 0.025;
      }

      // 粗糙度：纱冠较光洁、毛圈/缝隙更漫射
      const pileRough = pile ? clamp01(fiberPile * 1.6) : 0;
      const r =
        (isTerry ? 0.97 : 0.95) -
        crown * (isTerry ? 0.06 : 0.085) +
        pileRough * 0.05 +
        fuzzFine * (isTerry ? 0.06 : 0.035);

      // AO：线圈内部孔眼与圈间沟槽柔和压暗
      const aoVal = (isTerry ? 0.52 : 0.58) + (isTerry ? 0.48 : 0.42) * smoothstep(0.05, 0.85, height / 1.1);

      const idx = y * size + x;
      h[idx] = height;
      rough[idx] = clamp01(r);
      ao[idx] = clamp01(aoVal);
    }
  }

  return { width: size, height: size, h, rough, ao };
}

// ───────────────────────── 3. 罗纹针织（袖口 / 下摆 / 领口） ─────────────────────────

function generateRibKnit(size: number): SurfaceField {
  const ribs = 16; // 每贴图 16 条竖向罗纹（Hoodie repeat.x=8.25 → 整圈 132 条与几何罗纹谐波对齐）
  const coursesPerRib = 4; // 每条罗纹宽度内横向针目微结构周期数（整数保证无缝）
  const courses = ribs * coursesPerRib * 3; // 192 横向线圈节

  const h = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const gy = v * courses;
    const fy = gy - Math.floor(gy);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const gx = u * ribs;
      const ix = Math.floor(gx);
      const fx = gx - ix;

      // 2×2 罗纹感：主棱圆润高耸（抛物线与正弦混合避免谷底尖点），棱心有细微双股分岔
      const arch = Math.sin(Math.PI * fx);
      const para = 4 * fx * (1 - fx);
      const ribProfile = Math.pow(Math.max(0, arch * 0.45 + para * 0.55), 0.85);
      const centerSplit = Math.exp(-Math.pow((fx - 0.5) / 0.065, 2)) * 0.1;
      const valleyPurl = (1 - ribProfile) * (0.5 + 0.5 * Math.cos(TAU * fy * 1)) * 0.12;

      // 罗纹棱上的竖向针织套圈纹（线圈沿棱纵向排列）
      const loopRow = Math.sin(TAU * (fy * 1 + 0.12 * Math.sin(fx * TAU * 2)));
      const loopPhase = fx * 2; // 每条棱两道并列圈柱
      const waleLoop = Math.cos(TAU * (loopPhase + 0.18 * Math.sin(fy * TAU))) * 0.5 + 0.5;

      const slub = 1 + 0.05 * (periodicValueNoise(u * 64, v * 16, 64, 16, 3101) - 0.5) * 2;
      const twist = Math.sin(TAU * (fx * 18 + gy * 0.5)) * 0.5 + Math.sin(TAU * (fx * 31 + gy * 1)) * 0.5;
      const fuzz = periodicValueNoise(u * 128, v * 128, 128, 128, 3102) - 0.5;

      const ribMask = smoothstep(0.06, 0.3, ribProfile);
      let height = 0.14 + 0.78 * ribProfile * (0.92 + 0.08 * waleLoop) - centerSplit * ribProfile + valleyPurl;
      height += ribProfile * (loopRow * 0.016 + twist * 0.016 + fuzz * 0.035) * slub;
      height += (1 - ribMask) * fuzz * 0.04;

      const r = 0.96 - ribProfile * 0.07 + fuzz * 0.04 - waleLoop * ribProfile * 0.02;
      const aoVal = 0.46 + 0.54 * smoothstep(0.08, 0.86, height);

      const idx = y * size + x;
      h[idx] = height;
      rough[idx] = clamp01(r);
      ao[idx] = clamp01(aoVal);
    }
  }

  return { width: size, height: size, h, rough, ao };
}

// ───────────────────────── 4. 帽檐斜纹 + 六道车线 / 车线股线 / 刺绣缎面线迹 ─────────────────────────

/** 复用 twill 高度场再叠加六道锁式车线（每行含压线槽、独立线迹段与捻线纹理） */
function generateBrimStitch(size: number): SurfaceField {
  const base = generateWoven(size, 'twill');
  const rowV = [0.15, 0.29, 0.43, 0.57, 0.71, 0.85];
  const stitchCount = 56; // 整数针距保证 u 方向无缝

  for (let y = 0; y < size; y++) {
    const v = y / size;
    let bestAbsDv = 1;
    let signedDv = 0;
    for (const rv of rowV) {
      const d = v - rv;
      if (Math.abs(d) < bestAbsDv) {
        bestAbsDv = Math.abs(d);
        signedDv = d;
      }
    }

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const su = u * stitchCount;
      const fxS = su - Math.floor(su); // 针距内位置 0..1

      // 针槽压痕（线迹两侧布料被针孔轻微压陷）
      const channelMask = Math.exp(-Math.pow(bestAbsDv / 0.0085, 2));

      // 线迹段占针距 68%，两端圆弧收尖没入布面
      const segT = fxS / 0.68;
      const endTaper = fxS < 0.68 ? smoothstep(0, 0.14, segT) * smoothstep(1, 0.86, segT) : 0;
      const halfW = 0.0062 * (0.35 + 0.65 * endTaper);
      const crossPos = Math.max(-1, Math.min(1, signedDv / Math.max(1e-5, halfW)));
      const threadCrown =
        Math.abs(crossPos) < 1 ? Math.sqrt(1 - crossPos * crossPos) * endTaper : 0;

      // 线股捻纹（随线迹段局部坐标变化，crown 边缘归零）
      const localAlong = fxS * 1.6;
      const twist = Math.sin(TAU * (localAlong * 6 + crossPos * 0.6));

      let h = (base.h[idx] ?? 0) - channelMask * 0.14;
      h += threadCrown * (0.88 + twist * 0.05);
      base.h[idx] = h;

      const baseR = base.rough[idx] ?? 0.9;
      // 缝线表面较棉斜纹光洁，高光更集中；针孔槽略粗糙
      base.rough[idx] = clamp01(baseR * (1 - threadCrown) + (0.64 + twist * 0.03) * threadCrown + channelMask * 0.02 * (1 - threadCrown));

      const baseAo = base.ao[idx] ?? 0.9;
      const ao = baseAo * (1 - channelMask * 0.12 * (1 - threadCrown)) * (0.88 + 0.12 * threadCrown + (1 - threadCrown) * 0.12);
      base.ao[idx] = clamp01(ao);
    }
  }
  return base;
}

/** 3 股捻合车线/绣花线（管状 UV：x 沿绳长，y 绕截面） */
function generateThread(size: number): SurfaceField {
  const twistPeriods = 14; // 整数周期保证无缝
  const h = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // 三股螺旋：相位 = u*twistPeriods + v*3（整数系数保证 x、y 双向无缝）
      const phase = u * twistPeriods + v * 3;
      const wave = 0.5 + 0.5 * Math.cos(TAU * phase);
      const plyCrown = Math.pow(wave, 0.6);
      const fiber = Math.sin(TAU * (phase * 5 + v * 2)) * 0.5;
      const fuzz = periodicValueNoise(u * 96, v * 48, 96, 48, 4101) - 0.5;
      const height = 0.15 + 0.8 * plyCrown + plyCrown * (fiber * 0.04 + fuzz * 0.06);

      const idx = y * size + x;
      h[idx] = height;
      rough[idx] = clamp01(0.8 - plyCrown * 0.24 + fuzz * 0.05);
      ao[idx] = clamp01(0.58 + 0.42 * plyCrown);
    }
  }
  return { width: size, height: size, h, rough, ao };
}

/** 缎面刺绣针法（紧密并排丝线束，略带手绣长短针抖动，丝线光泽柔和） */
function generateEmbroidery(size: number): SurfaceField {
  const stitches = 44; // 44 根并排缎面丝线，整数无缝
  const h = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // 轻微手绣弧度与行内长短针变化
      const waveU = u + 0.005 * Math.sin(TAU * v * 2) + 0.002 * Math.sin(TAU * v * 7);
      const sx = waveU * stitches;
      const ix = ((Math.floor(sx) % stitches) + stitches) % stitches;
      const fx = sx - Math.floor(sx);
      const dx = (fx - 0.5) / 0.46;
      const crown = dx * dx < 1 ? Math.sqrt(1 - dx * dx) : 0;
      const stagger = hash2D(ix, 11, 5101);
      const alongMod = 0.92 + 0.08 * Math.sin(TAU * (v * 3 + stagger));
      const filament = Math.sin(TAU * (fx * 7 + v * 2)) * 0.5;
      const height = 0.12 + 0.82 * crown * alongMod + crown * filament * 0.035;

      const idx = y * size + x;
      h[idx] = height;
      rough[idx] = clamp01(0.86 - crown * 0.34 + filament * crown * 0.03);
      ao[idx] = clamp01(0.56 + 0.44 * crown);
    }
  }
  return { width: size, height: size, h, rough, ao };
}

// ───────────────────────── 5. 棉纸纤维（棉浆原纤 + 云状纸浆成形 + 细砂点） ─────────────────────────

/**
 * 在高度/属性网格上无缝沉积弯曲棉纤维（二次贝塞尔带状圆截面，边界环绕）。
 * 既可用于四方连续棉纸贴图，也可作为吊牌整张压凹贴图的纤维底层。
 */
function stampCottonFibers(
  h: Float32Array,
  fiberWeight: Float32Array,
  w: number,
  hh: number,
  fiberCount: number,
  seed: number,
  ampScale = 1,
  wrap = true,
): void {
  const rng = createRng(seed);

  for (let i = 0; i < fiberCount; i++) {
    const x0 = rng() * w;
    const y0 = rng() * hh;
    const angle = rng() * TAU;
    const len = w * (0.016 + Math.pow(rng(), 1.7) * 0.075);
    const bend = (rng() - 0.5) * 0.95;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const ex = x0 + ca * len;
    const ey = y0 + sa * len;
    const mx = (x0 + ex) * 0.5 - sa * len * bend * 0.4;
    const my = (y0 + ey) * 0.5 + ca * len * bend * 0.4;

    const halfWid = 0.85 + rng() * 1.1;
    const amp = (0.09 + rng() * 0.11) * ampScale;
    const steps = Math.max(8, Math.ceil(len * 1.5));

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const it = 1 - t;
      const px = it * it * x0 + 2 * it * t * mx + t * t * ex;
      const py = it * it * y0 + 2 * it * t * my + t * t * ey;
      const taper = Math.sin(Math.PI * t); // 两端自然收细至 0，无截断台阶
      const r = Math.max(0.7, halfWid * (0.45 + 0.55 * taper));
      const reach = Math.ceil(r + 1);
      const cx0 = Math.floor(px);
      const cy0 = Math.floor(py);
      for (let yy = cy0 - reach; yy <= cy0 + reach; yy++) {
        for (let xx = cx0 - reach; xx <= cx0 + reach; xx++) {
          const ddx = (xx + 0.5 - px) / r;
          const ddy = (yy + 0.5 - py) / r;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 >= 1) continue;
          let wx = xx;
          let wy = yy;
          if (wrap) {
            wx = ((xx % w) + w) % w;
            wy = ((yy % hh) + hh) % hh;
          } else if (xx < 0 || xx >= w || yy < 0 || yy >= hh) {
            continue;
          }
          const idx = wy * w + wx;
          // 纯增量抛物线截面：纤维边缘与两端均平滑归零，嵌入纸浆而非浮在表面
          const add = amp * (1 - d2) * taper;
          h[idx] = (h[idx] ?? 0) + add * (1 - Math.min(0.5, (fiberWeight[idx] ?? 0) * 0.35));
          fiberWeight[idx] = Math.max(fiberWeight[idx] ?? 0, (1 - d2) * taper);
        }
      }
    }
  }
}

function generateCottonPaper(size: number): SurfaceField {
  const h = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);
  const fiberWeight = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const formation = periodicFbm(u, v, 6, 4, 6101, 0.55);
      const micro = periodicValueNoise(u * 128, v * 128, 128, 128, 6201);
      const idx = y * size + x;
      h[idx] = 0.3 + formation * 0.2 + micro * 0.035;
      rough[idx] = 0.94 + (micro - 0.5) * 0.04;
      ao[idx] = 0.93;
    }
  }

  stampCottonFibers(h, fiberWeight, size, size, Math.round(size * 8), 6301, 1, true);

  for (let i = 0; i < size * size; i++) {
    const fw = fiberWeight[i] ?? 0;
    rough[i] = clamp01(0.965 - fw * 0.055);
    ao[i] = clamp01(0.88 + fw * 0.12);
  }

  return { width: size, height: size, h, rough, ao };
}

/** 带真实压凹边框（blind deboss）的整张棉纸贴图：物理坡度求法线，边框凹槽两侧有挤纸微凸肩 */
export function createDebossedPaperMaps(spec: DebossedPaperSpec): TextileMaps {
  const w = Math.max(64, Math.round(spec.pixelWidth ?? 512));
  const hh = Math.max(64, Math.round((w * spec.faceH) / spec.faceW));
  const dxCm = spec.faceW / w;
  const dyCm = spec.faceH / hh;
  const hw = spec.grooveHalfWidth ?? 0.065;

  const h = new Float32Array(w * hh);
  const rough = new Float32Array(w * hh);
  const ao = new Float32Array(w * hh);
  const fiberWeight = new Float32Array(w * hh);

  // 非平铺底层（边缘处纹理自然，不依赖 repeat 接缝）
  for (let y = 0; y < hh; y++) {
    const v = y / hh;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const formation =
        periodicFbm(u, v, 4, 3, 7101, 0.55) * 0.0012 +
        periodicValueNoise(u * 96, v * 96 * (spec.faceH / spec.faceW), 96, 96, 7102) * 0.00035;
      const i = y * w + x;
      h[i] = formation;
      rough[i] = 0.94;
      ao[i] = 1;
    }
  }

  // 物理高度缩放：单纤维增量约 6–13µm，多纤维交叠总起伏约 20–30µm（真实棉纸纤维厚度量级）
  stampCottonFibers(
    h,
    fiberWeight,
    w,
    hh,
    Math.round(w * hh * 0.016),
    7201,
    0.0072,
    false,
  );

  // 圆角矩形中心线有符号距离（cm）
  const r = Math.min(spec.cornerRadius, spec.borderHalfW * 0.6, spec.borderHalfH * 0.6);
  const bx = spec.borderHalfW - r;
  const by = spec.borderHalfH - r;

  for (let y = 0; y < hh; y++) {
    // flipY=false → v = (y+0.5)/hh 对应物理 y（底到顶）
    const pyCm = ((y + 0.5) / hh - 0.5) * spec.faceH;
    for (let x = 0; x < w; x++) {
      const pxCm = ((x + 0.5) / w - 0.5) * spec.faceW;
      const qx = Math.abs(pxCm) - bx;
      const qy = Math.abs(pyCm) - by;
      const outsideX = Math.max(qx, 0);
      const outsideY = Math.max(qy, 0);
      const sdf = Math.hypot(outsideX, outsideY) + Math.min(Math.max(qx, qy), 0) - r; // 到圆角矩形边线的距离（负值在框内）
      const dist = Math.abs(sdf); // 到压凹线中心线的垂直距离（cm）

      // 压凹截面：平底圆角线槽 + 槽壁挤出的细微纸肩（物理 cm 高度）
      const wall = 1 - smoothstep(hw * 0.32, hw, dist);
      const shoulder =
        Math.exp(-Math.pow((dist - hw * 1.22) / (hw * 0.62), 2)) * 0.24 * (1 - wall);
      const debossHeightCm = (-0.011 * wall + 0.011 * shoulder);

      const i = y * w + x;
      h[i] = (h[i] ?? 0) * 0.45 + debossHeightCm;

      // 压凹处纸纤维被烫平压实：粗糙度略低、槽底轻微 AO
      const fw = fiberWeight[i] ?? 0;
      rough[i] = clamp01(0.965 - fw * 0.04 - wall * 0.075);
      ao[i] = clamp01(0.96 - wall * 0.18 + shoulder * 0.15);
    }
  }

  // strength 为物理坡度增益（1 = 真实物理斜率，1.5 略微强化读感）
  return buildMapsFromField(
    { width: w, height: hh, h, rough, ao },
    { strength: 1.55, dx: dxCm, dy: dyCm, wrap: false },
  );
}

// ───────────────────────── 6. 陶土细微气孔与哑光颗粒 ─────────────────────────

function generateClayPores(size: number): SurfaceField {
  const h = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  // 揉泥/拉坯轻微起伏 + 熟料颗粒底纹
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const broad = periodicFbm(u, v, 3, 3, 8101, 0.5) - 0.5;
      const mid = periodicFbm(u, v, 18, 3, 8201, 0.5) - 0.5;
      const grit = periodicValueNoise(u * 144, v * 144, 144, 144, 8301) - 0.5;
      const idx = y * size + x;
      h[idx] = 0.55 + broad * 0.09 + mid * 0.06 + grit * 0.045;
      rough[idx] = 0.93 + mid * 0.06 + grit * 0.04;
      ao[idx] = 0.96;
    }
  }

  // 细微针孔气孔（非正圆、略带椭圆与旋转，成簇分布如真实素烧陶土）
  const rng = createRng(8401);
  const poreCount = Math.round(size * 1.65);
  for (let i = 0; i < poreCount; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const u = px / size;
    const v = py / size;
    // 簇集遮罩：部分区域气孔密集，部分区域细腻光洁
    const cluster = periodicFbm(u, v, 8, 2, 8501, 0.5);
    if (rng() > 0.3 + cluster * 0.9) continue;

    const r = 1.3 + Math.pow(rng(), 2) * 3.4; // 半径 1.3~4.7 px（10cm 砖面下约 0.25~0.9mm）
    const depth = 0.1 + rng() * 0.14;
    const aspect = 1 + rng() * 0.45;
    const angle = rng() * TAU;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const reach = Math.ceil(r * aspect + 3);

    for (let oy = -reach; oy <= reach; oy++) {
      for (let ox = -reach; ox <= reach; ox++) {
        const lx = ox * ca + oy * sa;
        const ly = (-ox * sa + oy * ca) / aspect;
        const d = Math.hypot(lx, ly) / r;
        if (d > 1.65) continue;

        const x = ((Math.floor(px) + ox) % size + size) % size;
        const y = ((Math.floor(py) + oy) % size + size) % size;
        const idx = y * size + x;

        // 凹坑：坑底平滑，坑口圆唇，外缘极轻微隆起（素烧排气孔形貌）
        const pit = 1 - smoothstep(0.15, 1.0, d);
        const rim = Math.exp(-Math.pow((d - 1.12) / 0.28, 2)) * 0.035;
        h[idx] = (h[idx] ?? 0.55) - depth * pit + rim;
        rough[idx] = clamp01((rough[idx] ?? 0.93) + pit * 0.06 - rim * 0.3);
        ao[idx] = clamp01((ao[idx] ?? 0.96) - pit * 0.24);
      }
    }
  }

  return { width: size, height: size, h, rough, ao };
}

// ───────────────────────── 缓存与对外 API ─────────────────────────

/**
 * 基础贴图缓存 LRU 上限：共 10 种 kind（默认 512 下最多占 10 槽），24 槽既保证常用织物不互相驱逐，
 * 又阻止长会话里不同 size（64..1024）组合无限堆积 CPU Uint8Array 与 GPU 纹理。
 * Map 迭代顺序即插入/最近使用顺序（命中时 delete+set 移到末尾），超出上限时从队首淘汰最久未用项。
 */
export const TEXTILE_CACHE_MAX_ENTRIES = 24;

const TEXTILE_CACHE = new Map<string, TextileMaps>();

/**
 * 安全释放一组基础贴图（每张只 dispose 一次，捕获单次释放异常保证成对释放）。
 * 注意：克隆纹理共享同一 Source，WebGLTextures 按 usedTimes 引用计数管理底层 WebGLTexture，
 * 释放基础贴图只递减一次计数并移除其 properties 记录，仍在使用的克隆视图不会被销毁显存。
 */
function disposeTextileMaps(maps: TextileMaps): void {
  try {
    maps.normal.dispose();
  } catch {
    // ignore
  }
  try {
    maps.orm.dispose();
  } catch {
    // ignore
  }
}

/** 超出 LRU 上限时淘汰最久未使用的基础贴图并释放其 GPU 句柄 */
function evictTextileCacheOverflow(): void {
  while (TEXTILE_CACHE.size > TEXTILE_CACHE_MAX_ENTRIES) {
    const oldest = TEXTILE_CACHE.entries().next();
    if (oldest.done) break;
    const [oldKey, oldMaps] = oldest.value;
    TEXTILE_CACHE.delete(oldKey);
    disposeTextileMaps(oldMaps);
  }
}

function buildField(kind: TextileKind, size: number): SurfaceField {
  switch (kind) {
    case 'canvas':
      return generateWoven(size, 'canvas');
    case 'twill':
      return generateWoven(size, 'twill');
    case 'jersey':
      return generateKnit(size, 'jersey');
    case 'french-terry':
      return generateKnit(size, 'french-terry');
    case 'rib-knit':
      return generateRibKnit(size);
    case 'brim-stitch':
      return generateBrimStitch(size);
    case 'thread':
      return generateThread(size);
    case 'embroidery':
      return generateEmbroidery(size);
    case 'cotton-paper':
      return generateCottonPaper(size);
    case 'clay-pores':
      return generateClayPores(size);
    default: {
      const exhaustive: never = kind;
      throw new Error(`[textiles] 未支持的织物微表面类型: ${String(exhaustive)}`);
    }
  }
}

const NORMAL_STRENGTH: Record<TextileKind, number> = {
  canvas: 15,
  twill: 14,
  jersey: 4.6,
  'french-terry': 4.4,
  'rib-knit': 15,
  'brim-stitch': 14,
  thread: 26,
  embroidery: 12,
  'cotton-paper': 8,
  'clay-pores': 11,
};

function normalizeSize(size: number | undefined): number {
  if (!Number.isFinite(size)) return 512;
  const s = Math.max(64, Math.min(1024, Math.round(size ?? 512)));
  // 保证 2 的幂（mipmap 链完整）
  return 2 ** Math.round(Math.log2(s));
}

/**
 * 获取共享的基础法线/ORM 纹理（按 kind+size 缓存，不可直接修改 repeat/offset）。
 * 需要独立 UV 重复时请使用 bindTextileMaterialMaps 或 cloneTextileTexture。
 */
export function getTextileMaps(kind: TextileKind, size = 512): TextileMaps {
  const s = normalizeSize(size);
  const key = `${kind}:${s}`;
  const hit = TEXTILE_CACHE.get(key);
  if (hit) {
    // 命中后刷新 LRU 位置（移到 Map 末尾）
    TEXTILE_CACHE.delete(key);
    TEXTILE_CACHE.set(key, hit);
    return hit;
  }

  const field = buildField(kind, s);
  const maps = buildMapsFromField(field, { strength: NORMAL_STRENGTH[kind], wrap: true });
  maps.normal.name = `vitrine:textile:${kind}:normal:${s}`;
  maps.orm.name = `vitrine:textile:${kind}:orm:${s}`;
  TEXTILE_CACHE.set(key, maps);
  evictTextileCacheOverflow();
  return maps;
}

/** 克隆纹理以设置独立 UV 平铺（共享底层 Source 与显存句柄；生命周期归调用方或 material dispose） */
export function cloneTextileTexture<T extends THREE.Texture>(
  source: T,
  repeatX = 1,
  repeatY = repeatX,
  offsetX = 0,
  offsetY = 0,
  wrap = true,
): T {
  const tex = source.clone() as T;
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.offset.set(offsetX, offsetY);
  tex.needsUpdate = true;
  return tex;
}

const materialOwnedTextures = new WeakMap<THREE.Material, Set<THREE.Texture>>();

/**
 * 登记材质拥有的贴图：material.dispose() 时自动 dispose 这些贴图。
 * 重复登记同一贴图会去重，同一材质多次登记会累加进同一集合（全部随 dispose 释放）。
 */
export function trackMaterialTextures(material: THREE.Material, textures: Iterable<THREE.Texture>): void {
  let set = materialOwnedTextures.get(material);
  if (!set) {
    const created = new Set<THREE.Texture>();
    set = created;
    materialOwnedTextures.set(material, created);
    const onDispose = () => {
      // 释放后自摘监听，避免重复 material.dispose() 时残留回调重复执行
      material.removeEventListener('dispose', onDispose);
      for (const tex of created) {
        try {
          tex.dispose();
        } catch {
          // 单张贴图释放异常不影响其余贴图回收
        }
      }
      created.clear();
      materialOwnedTextures.delete(material);
    };
    material.addEventListener('dispose', onDispose);
  }
  for (const tex of textures) set.add(tex);
}

/**
 * 将织物法线 + 粗糙度（+ AO）绑定到 MeshPhysicalMaterial，并确保材质释放时同步释放克隆纹理。
 */
export function bindTextileMaterialMaps(
  material: THREE.MeshPhysicalMaterial,
  kind: TextileKind,
  opts?: BindTextileOptions,
): void {
  const maps = getTextileMaps(kind);
  const repeat = opts?.repeat ?? [1, 1];
  const offset = opts?.offset ?? [0, 0];
  const wrap = opts?.wrap ?? true;
  const owned: THREE.Texture[] = [];

  const normalTex = cloneTextileTexture(maps.normal, repeat[0], repeat[1], offset[0], offset[1], wrap);
  material.normalMap = normalTex;
  owned.push(normalTex);

  const ns = opts?.normalScale ?? 1;
  material.normalScale.set(ns, ns);

  const useRough = opts?.roughnessMap !== false;
  const useAo = (opts?.aoMap ?? true) && (opts?.aoMapIntensity ?? 0.35) > 0;
  if (useRough || useAo) {
    const ormTex = cloneTextileTexture(maps.orm, repeat[0], repeat[1], offset[0], offset[1], wrap);
    ormTex.channel = 0;
    if (useRough) material.roughnessMap = ormTex;
    if (useAo) {
      material.aoMap = ormTex;
      material.aoMapIntensity = opts?.aoMapIntensity ?? 0.35;
    } else {
      material.aoMap = null;
      material.aoMapIntensity = 0;
    }
    owned.push(ormTex);
  } else {
    material.roughnessMap = null;
    material.aoMap = null;
    material.aoMapIntensity = 0;
  }

  // normalMap 存在时 Three 着色器不会执行 bumpMap 分支，清空以免重复编译 bump 变量
  material.bumpMap = null;
  trackMaterialTextures(material, owned);
  material.needsUpdate = true;
}

/**
 * 由承载面的 UV 子区间计算贴花（印花补丁）的法线 UV repeat/offset，
 * 使印花贴片的织纹与下方衣身共享同一份纹理相位与物理尺度，织纹连续不断裂。
 * 对包裹过 u=0/1 接缝的子区间，只需 bodyRepeatX 为整数即可跨缝精确对齐。
 */
export function subRectUV(
  baseRepeat: readonly [number, number],
  uStart: number,
  du: number,
  vStart: number,
  dv: number,
): { repeat: [number, number]; offset: [number, number] } {
  return {
    repeat: [du * baseRepeat[0], dv * baseRepeat[1]],
    offset: [uStart * baseRepeat[0], vStart * baseRepeat[1]],
  };
}

/** 释放全部共享基础织物/纸/陶贴图缓存（HMR、显存清理或测试收尾调用） */
export function disposeTextileCache(): void {
  for (const maps of TEXTILE_CACHE.values()) {
    disposeTextileMaps(maps);
  }
  TEXTILE_CACHE.clear();
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disposeTextileCache();
  });
}
