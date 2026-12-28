/**
 * 灰度高度图 → 切线空间法线贴图（3×3 Sobel 算子，边缘环绕采样保持无缝平铺，带缓存）
 */

import * as THREE from 'three';
import { createCanvas2D, get2DContext } from './procedural';

export type HeightSource = THREE.Texture | HTMLCanvasElement;

let normalCache = new WeakMap<object, Map<string, THREE.CanvasTexture>>();
const trackedNormals = new Set<THREE.CanvasTexture>();

interface ReadablePixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

function isCanvasElement(value: unknown): value is HTMLCanvasElement {
  return typeof HTMLCanvasElement !== 'undefined' && value instanceof HTMLCanvasElement;
}

function isOffscreenCanvas(value: unknown): value is OffscreenCanvas {
  return typeof OffscreenCanvas !== 'undefined' && value instanceof OffscreenCanvas;
}

function isImageElement(value: unknown): value is HTMLImageElement {
  return typeof HTMLImageElement !== 'undefined' && value instanceof HTMLImageElement;
}

function isImageBitmap(value: unknown): value is ImageBitmap {
  return typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap;
}

function isImageData(value: unknown): value is ImageData {
  return typeof ImageData !== 'undefined' && value instanceof ImageData;
}

function isTexture(value: unknown): value is THREE.Texture {
  return (
    typeof value === 'object' &&
    value !== null &&
    'isTexture' in value &&
    (value as { isTexture?: unknown }).isTexture === true
  );
}

/** 从纹理或画布中安全提取像素数据（严格类型收窄，不使用 any） */
function readSourcePixels(source: HeightSource): ReadablePixels {
  const raw: unknown = isTexture(source) ? source.image : source;

  if (isImageData(raw)) {
    return { width: raw.width, height: raw.height, data: raw.data };
  }

  if (isCanvasElement(raw)) {
    const ctx = get2DContext(raw);
    const img = ctx.getImageData(0, 0, raw.width, raw.height);
    return { width: raw.width, height: raw.height, data: img.data };
  }

  let width = 0;
  let height = 0;
  if (isOffscreenCanvas(raw) || isImageBitmap(raw)) {
    width = raw.width;
    height = raw.height;
  } else if (isImageElement(raw)) {
    width = raw.naturalWidth || raw.width;
    height = raw.naturalHeight || raw.height;
  }

  if (width <= 0 || height <= 0) {
    throw new Error('[materials] normalFromHeight: 无法读取高度图尺寸或像素数据');
  }

  const tempCanvas = createCanvas2D(width, height);
  const tempCtx = get2DContext(tempCanvas);

  if (isOffscreenCanvas(raw) || isImageBitmap(raw) || isImageElement(raw)) {
    tempCtx.drawImage(raw as CanvasImageSource, 0, 0, width, height);
    const img = tempCtx.getImageData(0, 0, width, height);
    return { width, height, data: img.data };
  }

  throw new Error('[materials] normalFromHeight: 不支持的高度图源类型');
}

/**
 * 将灰度高度图转换为 OpenGL 约定（+Y 向上）的切线空间法线贴图。
 *
 * - 使用 3×3 Sobel 梯度算子，采样坐标按宽高取模环绕，平铺时无缝。
 * - 输出纹理自动设为 `RepeatWrapping` + `NoColorSpace`。
 * - 相同源 + 参数组合直接命中 WeakMap 缓存。
 *
 * @param source 高度图纹理或 HTMLCanvasElement（如 `getProceduralTexture('fabric')`）
 * @param strength 法线强度（默认 2.0，越大起伏越明显）
 * @param invertY 是否翻转绿色通道（默认 false，适配 Three.js OpenGL 切线空间）
 */
export function normalFromHeight(
  source: HeightSource,
  strength = 2.0,
  invertY = false,
): THREE.CanvasTexture {
  const cacheKeyObj: object = source;
  let bucket = normalCache.get(cacheKeyObj);
  if (!bucket) {
    bucket = new Map<string, THREE.CanvasTexture>();
    normalCache.set(cacheKeyObj, bucket);
  }

  const pixels = readSourcePixels(source);
  const { width, height, data } = pixels;
  const subKey = `${width}x${height}:${strength.toFixed(4)}:${invertY ? 1 : 0}`;
  const cached = bucket.get(subKey);
  if (cached) return cached;

  const pixelCount = width * height;
  const heights = new Float32Array(pixelCount);

  // Rec.709 亮度提取并归一化到 [0, 1]
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = data[idx] ?? 0;
    const g = data[idx + 1] ?? 0;
    const b = data[idx + 2] ?? 0;
    heights[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }

  const outCanvas = createCanvas2D(width, height);
  const outCtx = get2DContext(outCanvas);
  const outImg = outCtx.createImageData(width, height);
  const out = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % width) + width) % width;
    const wy = ((y % height) + height) % height;
    return heights[wy * width + wx] ?? 0;
  };

  const ySign = invertY ? -1 : 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tl = sample(x - 1, y - 1);
      const tc = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const ml = sample(x - 1, y);
      const mr = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const bc = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      // Sobel 梯度（图像坐标 Y 向下，UV 坐标 V 向上，故 ny 取 +Gy）
      const gx = tr + 2 * mr + br - (tl + 2 * ml + bl);
      const gy = bl + 2 * bc + br - (tl + 2 * tc + tr);

      const nx = -gx * strength;
      const ny = gy * strength * ySign;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);

      const idx = (y * width + x) * 4;
      out[idx] = Math.max(0, Math.min(255, Math.round((nx * invLen * 0.5 + 0.5) * 255)));
      out[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * invLen * 0.5 + 0.5) * 255)));
      out[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * invLen * 0.5 + 0.5) * 255)));
      out[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);

  const normalTex = new THREE.CanvasTexture(outCanvas);
  normalTex.wrapS = THREE.RepeatWrapping;
  normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.colorSpace = THREE.NoColorSpace;
  normalTex.generateMipmaps = true;
  normalTex.minFilter = THREE.LinearMipmapLinearFilter;
  normalTex.magFilter = THREE.LinearFilter;
  normalTex.anisotropy = 4;
  normalTex.name = `normal:${width}x${height}`;
  normalTex.needsUpdate = true;

  bucket.set(subKey, normalTex);
  trackedNormals.add(normalTex);
  return normalTex;
}

/** 释放所有由 normalFromHeight 生成的缓存法线贴图 */
export function disposeNormalCache(): void {
  for (const tex of trackedNormals) {
    tex.dispose();
  }
  trackedNormals.clear();
  normalCache = new WeakMap<object, Map<string, THREE.CanvasTexture>>();
}
