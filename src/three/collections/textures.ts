/**
 * 第 6 席新增样机专用程序化纹理（模块级缓存，禁止在组件内 dispose 这些共享纹理）
 */

import * as THREE from 'three';
import { POUCH_FIN_H, POUCH_FIN_HALF_W } from './pouchShape';

const cache = new Map<string, THREE.Texture>();

function cached(key: string, build: () => THREE.Texture): THREE.Texture {
  const hit = cache.get(key);
  if (hit) return hit;
  const tex = build();
  cache.set(key, tex);
  return tex;
}

function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 高度灰度画布 → 切线空间法线 CanvasTexture（Sobel 差分） */
function heightToNormalTexture(canvas: HTMLCanvasElement, strength: number): THREE.CanvasTexture {
  const w = canvas.width;
  const h = canvas.height;
  const sctx = canvas.getContext('2d');
  if (!sctx) throw new Error('2D context unavailable');
  const src = sctx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const octx = outCanvas.getContext('2d');
  if (!octx) throw new Error('2D context unavailable');
  const out = octx.createImageData(w, h);
  const at = (x: number, y: number): number => {
    const xx = ((x % w) + w) % w;
    const yy = ((y % h) + h) % h;
    return src[(yy * w + xx) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      out.data[i] = Math.round((-dx / len) * 0.5 * 255 + 127.5);
      out.data[i + 1] = Math.round((dy / len) * 0.5 * 255 + 127.5);
      out.data[i + 2] = Math.round((1 / len) * 0.5 * 255 + 127.5);
      out.data[i + 3] = 255;
    }
  }
  octx.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 咖啡袋顶部热封鳍竖向压纹法线：64 道细齿棱，repeat 已按封鳍世界 UV 宽度/高度预校准，
 * 用于 ExtrudeGeometry（UV 单位为 cm）封鳍材质。
 */
export function getHeatSealNormalTexture(): THREE.Texture {
  return cached('coffee-fin-seal-normal', () => {
    const w = 512;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          // 锯齿梯形波：竖向热封压痕
          const phase = ((x / w) * 64) % 1;
          const ridge = phase < 0.5 ? phase * 2 : 2 - phase * 2;
          const edgeFade = Math.min(1, Math.min(y, h - 1 - y) / 8);
          const v = Math.round((0.25 + 0.75 * ridge * (0.7 + 0.3 * edgeFade)) * 255);
          const idx = (y * w + x) * 4;
          img.data[idx] = v;
          img.data[idx + 1] = v;
          img.data[idx + 2] = v;
          img.data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    const tex = heightToNormalTexture(canvas, 3.2);
    tex.repeat.set(1 / (POUCH_FIN_HALF_W * 2), 1 / POUCH_FIN_H);
    tex.needsUpdate = true;
    return tex;
  });
}

/** 橡木 / 胡桃木画框木纹颜色贴图（世界 UV 以 cm 计，repeat 0.08 使纹理比例自然） */
export function getFrameWoodTexture(kind: 'oak' | 'walnut'): THREE.Texture {
  return cached(`frame-wood-${kind}`, () => {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const palette =
      kind === 'oak'
        ? { base: '#c8a176', dark: '#8a5f37', light: '#e0bf95' }
        : { base: '#5b3b27', dark: '#2d1a10', light: '#7b553a' };
    if (ctx) {
      const rng = makeRng(kind === 'oak' ? 4127 : 9031);
      ctx.fillStyle = palette.base;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 240; i++) {
        const y0 = (i / 240) * size + (rng() - 0.5) * 2.5;
        const amp = 1.2 + rng() * 3.2;
        const freq = 1 + Math.floor(rng() * 3);
        const phase = rng() * Math.PI * 2;
        ctx.strokeStyle = i % 4 === 0 ? palette.light : palette.dark;
        ctx.globalAlpha = 0.06 + rng() * 0.14;
        ctx.lineWidth = 0.7 + rng() * 1.4;
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const y = y0 + Math.sin((x / size) * Math.PI * 2 * freq + phase) * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.08, 0.08);
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  });
}

/** 棉绳提手螺旋绞合纹理法线（配合 TubeGeometry UV：u 沿绳长、v 环绕截面） */
export function getRopeTwistNormalTexture(): THREE.Texture {
  return cached('shopping-bag-rope-twist-normal', () => {
    const w = 256;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        const v = y / h;
        for (let x = 0; x < w; x++) {
          const u = x / w;
          // 三股绞绳：螺旋相位 + 股间细纤维纹
          const strand = Math.abs(Math.sin(Math.PI * (u * 64 + v * 3)));
          const fiber = 0.5 + 0.5 * Math.sin((u * 256 + v * 96) * Math.PI * 2);
          const height = 0.2 + 0.72 * strand + 0.08 * fiber;
          const val = Math.max(0, Math.min(255, Math.round(height * 255)));
          const idx = (y * w + x) * 4;
          img.data[idx] = val;
          img.data[idx + 1] = val;
          img.data[idx + 2] = val;
          img.data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    const tex = heightToNormalTexture(canvas, 2.8);
    tex.repeat.set(1, 1);
    tex.needsUpdate = true;
    return tex;
  });
}
