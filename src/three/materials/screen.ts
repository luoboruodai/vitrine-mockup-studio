/**
 * 屏幕自发光材质（手机 / 平板 / 笔记本 / 显示器 / 手表 / 悬浮 UI 卡片共用）
 *
 * 设计取向：
 * - 有贴图时：以 `emissiveMap` 为主呈现画面（避免漫反射叠加棚灯造成高光过曝），
 *   漫反射底色压暗以保留黑位；表层玻璃高光用低 clearcoat + 柔和 clearcoatRoughness + 低 envMapIntensity，
 *   保留玻璃质感但抑制整屏镜面眩光。
 * - 无贴图时：默认呈现原创柔光屏保（深暮蓝—暖陶土渐变 + 柔和环境光斑 + 防色带微抖动），
 *   亮度克制、不做死黑镜面，避免像黑屏。
 * - 深度遮挡：保持 `depthTest: true` 与真实几何层距，仅以固定 depth quantum 的 `polygonOffsetUnits` 防共面抖动；
 *   `placement.opacity < 1` 时开启 `transparent` 并关闭 `depthWrite`，前景刘海/挖孔仍靠真实深度遮挡屏幕。
 */

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/** 兼容导出：纯熄屏底色（默认未贴图态已改用原创柔光屏保，不再死黑） */
export const SCREEN_OFF_COLOR = '#050506';

/** 默认自发光强度（调用方 screenBrightness=1 时映射到约 0.9 的有效自发光） */
export const DEFAULT_SCREEN_EMISSIVE_INTENSITY = 0.95;

export interface ScreenMaterialOptions {
  /** 基材粗糙度（槽位 spec.roughness），内部限制在合理区间避免镜面针尖高光 */
  roughness?: number;
  /** 槽位 placement.opacity（0..1），作用于材质而非共享纹理 */
  opacity?: number;
  /** 是否自发光（对应 MediaSlotSpec.emissive，默认 true；非自发光贴图按普通受光表面渲染） */
  emissive?: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

const IDLE_TEX_SIZE = 256;
let idleScreensaverTexture: THREE.DataTexture | null = null;

/**
 * 生成原创柔光屏保（纯 JS DataTexture，无 DOM 依赖，模块级单例，material.dispose 不会释放它）。
 * 颜色写入 sRGB 字节并标记 SRGBColorSpace；叠加 ±0.6 灰阶确定性抖动消除渐变 8-bit 色带。
 */
function getIdleScreensaverTexture(): THREE.DataTexture {
  if (idleScreensaverTexture) return idleScreensaverTexture;

  const size = IDLE_TEX_SIZE;
  const data = new Uint8Array(size * size * 4);
  const top = [48, 64, 96];
  const bottom = [82, 72, 96];
  const blooms: [number, number, number, number[], number][] = [
    [0.24, 0.74, 0.58, [108, 166, 196], 0.55], // 冷青环境光
    [0.82, 0.26, 0.55, [188, 136, 110], 0.48], // 暖陶土暮色
    [0.62, 0.58, 0.3, [198, 214, 130], 0.18], // 极克制酸柠微光
  ];

  for (let y = 0; y < size; y++) {
    // DataTexture 默认 flipY=false，第 0 行对应 UV v=0（底部）
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      let r = bottom[0] + (top[0] - bottom[0]) * v;
      let g = bottom[1] + (top[1] - bottom[1]) * v;
      let b = bottom[2] + (top[2] - bottom[2]) * v;

      for (const [cx, cy, rad, col, amp] of blooms) {
        const dx = u - cx;
        const dy = v - cy;
        const w = Math.exp((-2.2 * (dx * dx + dy * dy)) / (rad * rad)) * amp;
        r += (col[0] - r) * w;
        g += (col[1] - g) * w;
        b += (col[2] - b) * w;
      }

      // 对角玻璃柔光带
      const diag = u * 0.8 + v * 0.6 - 0.82;
      const band = Math.exp(-(diag * diag) / 0.02) * 0.09;
      r += 255 * band * 0.45;
      g += 255 * band * 0.5;
      b += 255 * band * 0.55;

      // 确定性 hash 抖动（无状态，跨平台一致）
      const hash = Math.sin((x * 12.9898 + y * 78.233) * 1.0) * 43758.5453;
      const dither = (hash - Math.floor(hash) - 0.5) * 1.2;

      const idx = (y * size + x) * 4;
      data[idx] = clamp(Math.round(r + dither), 0, 255);
      data[idx + 1] = clamp(Math.round(g + dither), 0, 255);
      data[idx + 2] = clamp(Math.round(b + dither), 0, 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.name = 'vitrine:screen-idle-screensaver';
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  idleScreensaverTexture = tex;
  return tex;
}

/**
 * 创建屏幕材质（调用方负责 dispose，或使用 `useScreenMaterial` 自动管理生命周期）。
 *
 * @param map 屏幕内容贴图（图片或视频纹理），传 null 表示未贴图（默认原创柔光屏保）
 * @param emissiveIntensity 自发光强度倍率（通常来自 screenBrightness）
 * @param options 粗糙度、placement.opacity、是否自发光等可选项
 */
export function createScreenMaterial(
  map: THREE.Texture | null,
  emissiveIntensity: number = DEFAULT_SCREEN_EMISSIVE_INTENSITY,
  options: ScreenMaterialOptions = {},
): THREE.MeshPhysicalMaterial {
  const hasMap = map !== null;
  const useEmissive = options.emissive ?? true;
  const rawAlpha = options.opacity ?? 1;
  const alpha = Number.isFinite(rawAlpha) ? clamp(rawAlpha, 0, 1) : 1;
  const transparent = alpha < 0.999;
  const safeBrightness = Number.isFinite(emissiveIntensity) ? Math.max(0, emissiveIntensity) : 1;

  const params: THREE.MeshPhysicalMaterialParameters = {
    name: 'vitrine:screen',
    metalness: 0,
    depthTest: true,
    // 固定 -2 个深度量化单位（不乘斜率 factor），不会随视角放大而越过前景挖孔/刘海
    depthWrite: !transparent,
    polygonOffset: true,
    polygonOffsetFactor: 0,
    polygonOffsetUnits: -2,
    ior: 1.5,
    reflectivity: 0.35,
    specularIntensity: 0.55,
    transparent,
    opacity: alpha,
  };

  if (hasMap && useEmissive) {
    // 屏幕以自发光呈现画面；漫反射底色压暗，防止棚灯照亮白色漫反射叠加后过曝
    params.color = new THREE.Color('#383a40');
    params.map = map;
    params.roughness = clamp(options.roughness ?? 0.18, 0.1, 0.7);
    params.emissive = new THREE.Color('#ffffff');
    params.emissiveMap = map;
    params.emissiveIntensity = Math.min(1.6, safeBrightness * 0.95);
    params.clearcoat = 0.32;
    params.clearcoatRoughness = 0.22;
    params.envMapIntensity = 0.45;
  } else if (hasMap) {
    // 非自发光槽位（如毛玻璃卡 artwork）：按受光印刷面渲染，不叠加自发光
    params.color = new THREE.Color('#ffffff');
    params.map = map;
    params.roughness = clamp(options.roughness ?? 0.28, 0.15, 0.85);
    params.emissive = new THREE.Color('#000000');
    params.emissiveMap = null;
    params.emissiveIntensity = 0;
    params.clearcoat = 0.2;
    params.clearcoatRoughness = 0.24;
    params.envMapIntensity = 0.5;
  } else if (useEmissive) {
    const idleTex = getIdleScreensaverTexture();
    params.color = new THREE.Color('#262a33');
    params.map = idleTex;
    params.roughness = clamp(options.roughness ?? 0.2, 0.14, 0.6);
    params.emissive = new THREE.Color('#ffffff');
    params.emissiveMap = idleTex;
    params.emissiveIntensity = Math.min(1.4, safeBrightness * 0.9);
    params.clearcoat = 0.35;
    params.clearcoatRoughness = 0.24;
    params.envMapIntensity = 0.5;
  } else {
    params.color = new THREE.Color('#d8d5ce');
    params.map = null;
    params.roughness = 0.55;
    params.emissive = new THREE.Color('#000000');
    params.emissiveMap = null;
    params.emissiveIntensity = 0;
    params.clearcoat = 0.1;
    params.clearcoatRoughness = 0.3;
    params.envMapIntensity = 0.4;
  }

  return new THREE.MeshPhysicalMaterial(params);
}

/**
 * React Hook 版本：按输入参数记忆化创建屏幕材质，卸载或参数变更时自动 `dispose`。
 * 注意：不会 dispose 传入的 `map` 或内置屏保纹理。
 */
export function useScreenMaterial(
  map: THREE.Texture | null,
  emissiveIntensity: number = DEFAULT_SCREEN_EMISSIVE_INTENSITY,
  options: ScreenMaterialOptions = {},
): THREE.MeshPhysicalMaterial {
  const { roughness, opacity, emissive } = options;
  const material = useMemo(
    () => createScreenMaterial(map, emissiveIntensity, { roughness, opacity, emissive }),
    [map, emissiveIntensity, roughness, opacity, emissive],
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return material;
}
