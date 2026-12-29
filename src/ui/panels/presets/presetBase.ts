/**
 * S11 `ui-panels` — 内置官方预设的公共基底构造器
 */

import type { MediaPlacement, SceneSnapshot, Vec3 } from '@/types/scene';

/** 常用模型局部几何中心高度（cm，模型局部原点在底面；按模型包围盒实测） */
const LOCAL_CENTER_Y: Record<string, number> = {
  'device-phone-pro': 8,
  'print-magazine-open': 2.2,
  'pack-serum-pump': 6.6,
  'pack-dropper-bottle': 6,
  'wear-hoodie-ghost': 49.6,
  'print-poster-wall': 38,
  'set-clay-arch': 56.4,
  'set-gallery-wall': 130,
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** 局部视觉中心 (0, localCenterY, 0) 经 scale、XYZ 欧拉角（度）与位移变换到世界坐标 */
const toWorldVisualCenter = (position: Vec3, rotation: Vec3, scale: Vec3, localCenterY: number): Vec3 => {
  const ly = localCenterY * scale[1];
  const x = (rotation[0] * Math.PI) / 180;
  const y = (rotation[1] * Math.PI) / 180;
  const z = (rotation[2] * Math.PI) / 180;
  const a = Math.cos(x);
  const b = Math.sin(x);
  const c = Math.cos(y);
  const d = Math.sin(y);
  const e = Math.cos(z);
  const f = Math.sin(z);
  return [
    round2(position[0] - c * f * ly),
    round2(position[1] + (a * e - b * d * f) * ly),
    round2(position[2] + (b * e + a * d * f) * ly),
  ];
};

/** 未显式传 camera 时按对象世界视觉中心兜底 target，避免一律对准 y=12 地面机位 */
const fallbackCamera = (patch: Partial<SceneSnapshot>): SceneSnapshot['camera'] => {
  const list = (patch.objects ?? []).filter((o) => o.visible !== false);
  if (list.length === 0) {
    return {
      focalLength: 50,
      position: [0, 18, 62],
      target: [0, 12, 0],
      dofEnabled: false,
      focusDistance: 62,
      aperture: 2.8,
      bokehScale: 2.5,
      autoRotateSpeed: 0,
    };
  }
  const acc: Vec3 = [0, 0, 0];
  for (const o of list) {
    const cy = LOCAL_CENTER_Y[o.modelId] ?? 8;
    const c = toWorldVisualCenter(o.transform.position, o.transform.rotation, o.transform.scale, cy);
    acc[0] += c[0];
    acc[1] += c[1];
    acc[2] += c[2];
  }
  const target: Vec3 = [round2(acc[0] / list.length), round2(acc[1] / list.length), round2(acc[2] / list.length)];
  return {
    focalLength: 50,
    position: [target[0], target[1] + 6, target[2] + 62],
    target,
    dofEnabled: false,
    focusDistance: 62,
    aperture: 2.8,
    bokehScale: 2.5,
    autoRotateSpeed: 0,
  };
};

export const baseSnapshot = (patch: Partial<SceneSnapshot>): SceneSnapshot => ({
  objects: [],
  textLayers: [],
  environment: {
    preset: 'studio-dark',
    intensity: 1,
    rotation: 0,
    showAsBackground: false,
    backgroundBlur: 0.35,
    customHdriUrl: null,
  },
  backdrop: {
    mode: 'gradient',
    color: '#101014',
    gradientType: 'linear',
    gradientAngle: 180,
    gradientStops: [
      { id: 'gs_0', color: '#1c1e26', position: 0 },
      { id: 'gs_1', color: '#08080a', position: 1 },
    ],
    imageAssetId: null,
    blur: 0,
    opacity: 1,
    vignette: 0.28,
    grain: 0.06,
  },
  stage: {
    floor: 'shadow',
    floorY: 0,
    shadowOpacity: 0.55,
    shadowBlur: 2.6,
    reflectionStrength: 0.35,
    reflectionRoughness: 0.35,
    floorColor: '#141418',
  },
  post: {
    bloom: 0.22,
    bloomThreshold: 0.85,
    chromaticAberration: 0,
    exposure: 1,
    contrast: 1,
    saturation: 1,
  },
  aspect: 'auto',
  ...patch,
  camera: patch.camera ?? fallbackCamera(patch),
});

export const emptySlot = (): MediaPlacement => ({
  assetId: null,
  fit: 'cover',
  offsetX: 0,
  offsetY: 0,
  zoom: 1,
  rotation: 0,
  cornerRadius: 0,
  opacity: 1,
});
