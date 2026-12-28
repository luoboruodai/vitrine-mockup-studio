/**
 * S11 `ui-panels` — 内置官方预设的公共基底构造器
 */

import type { MediaPlacement, SceneSnapshot } from '@/types/scene';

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
  camera: {
    focalLength: 50,
    position: [0, 18, 62],
    target: [0, 12, 0],
    dofEnabled: false,
    focusDistance: 62,
    aperture: 2.8,
    bokehScale: 2.5,
    autoRotateSpeed: 0,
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
