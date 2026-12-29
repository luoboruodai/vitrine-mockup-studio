/**
 * S11 `ui-panels` — 内置官方动态运镜预设（2 套）
 */

import type { ScenePreset } from '@/types/scene';
import { baseSnapshot, emptySlot } from './presetBase';

export const OFFICIAL_ANIMATED_PRESETS: ScenePreset[] = [
  {
    id: "official-orbit-reveal",
    name: "Phone Arc and Focal Push",
    nameZh: "手机弧线移镜与变焦",
    category: "animated",
    official: true,
    thumbnail: "linear-gradient(135deg,#0c0c0e 0%,#3a3a46 55%,#d8ff4a 100%)",
    tags: ["手机", "弧线移镜", "变焦推进", "浅景深"],
    snapshot: {
      objects: [
        {
          id: "p5_phone",
          modelId: "device-phone-pro",
          name: "直板手机",
          transform: {
            position: [0, 16, 0],
            rotation: [0, -35, 0],
            scale: [1, 1, 1]
          },
          params: {},
          media: {
            screen: {
              assetId: null,
              fit: "cover",
              offsetX: 0,
              offsetY: 0,
              zoom: 1,
              rotation: 0,
              cornerRadius: 0,
              opacity: 1
            }
          },
          visible: true,
          locked: false
        }
      ],
      textLayers: [],
      environment: {
        preset: "studio-dark",
        intensity: 1,
        rotation: 0,
        showAsBackground: false,
        backgroundBlur: 0.35,
        customHdriUrl: null
      },
      backdrop: {
        mode: "gradient",
        color: "#101014",
        gradientType: "linear",
        gradientAngle: 180,
        gradientStops: [
          {
            id: "gs_0",
            color: "#1c1e26",
            position: 0
          },
          {
            id: "gs_1",
            color: "#08080a",
            position: 1
          }
        ],
        imageAssetId: null,
        blur: 0,
        opacity: 1,
        vignette: 0.28,
        grain: 0.06
      },
      stage: {
        floor: "shadow",
        floorY: 0,
        shadowOpacity: 0.55,
        shadowBlur: 2.6,
        reflectionStrength: 0.35,
        reflectionRoughness: 0.35,
        floorColor: "#141418"
      },
      camera: {
        focalLength: 50,
        position: [-19.59, 27.5, 43.66],
        target: [0.15, 23.99, -0.21],
        dofEnabled: true,
        focusDistance: 48.23,
        aperture: 2.4,
        bokehScale: 2.8,
        autoRotateSpeed: 0
      },
      post: {
        bloom: 0.22,
        bloomThreshold: 0.85,
        chromaticAberration: 0,
        exposure: 1,
        contrast: 1,
        saturation: 1
      },
      aspect: "9:16"
    },
    timeline: {
      duration: 4,
      fps: 30,
      loop: true,
      tracks: [],
      simple: {
        enabled: true,
        easing: "expoInOut",
        startCamera: {
          position: [-19.59, 27.5, 43.66],
          target: [0.15, 23.99, -0.21],
          focalLength: 50
        },
        endCamera: {
          position: [26.69, 31.24, 59.32],
          target: [-0.12, 26.47, -0.25],
          focalLength: 65
        },
        startPoses: {
          p5_phone: {
            position: [0, 16, 0],
            rotation: [0, -35, 0],
            scale: [1, 1, 1]
          }
        },
        endPoses: {
          p5_phone: {
            position: [0, 18, 0],
            rotation: [0, 25, 0],
            scale: [1.06, 1.06, 1.06]
          }
        }
      }
    }
  },
  {
    id: "official-gallery-wall",
    name: "Poster Wall Push-In",
    nameZh: "海报墙推进镜头",
    category: "animated",
    official: true,
    thumbnail: "linear-gradient(135deg,#e8dcc8 0%,#ff6b5b 60%,#1c1c22 100%)",
    tags: ["海报", "展墙", "推进运镜", "暖色环境光"],
    snapshot: {
      objects: [
        {
          id: "p6_wall",
          modelId: "set-gallery-wall",
          name: "画廊展墙",
          transform: {
            position: [0, 0, -18],
            rotation: [0, 0, 0],
            scale: [1, 1, 1]
          },
          params: {},
          media: {},
          visible: true,
          locked: false
        },
        {
          id: "p6_poster",
          modelId: "print-poster-wall",
          name: "胶带贴墙海报",
          transform: {
            position: [0, 26, -14],
            rotation: [0, 0, 0],
            scale: [1, 1, 1]
          },
          params: {},
          media: {
            poster: {
              assetId: null,
              fit: "cover",
              offsetX: 0,
              offsetY: 0,
              zoom: 1,
              rotation: 0,
              cornerRadius: 0,
              opacity: 1
            }
          },
          visible: true,
          locked: false
        }
      ],
      textLayers: [],
      environment: {
        preset: "golden-hour",
        intensity: 1.05,
        rotation: 70,
        showAsBackground: false,
        backgroundBlur: 0.35,
        customHdriUrl: null
      },
      backdrop: {
        mode: "gradient",
        color: "#101014",
        gradientType: "linear",
        gradientAngle: 180,
        gradientStops: [
          {
            id: "gs_0",
            color: "#1c1e26",
            position: 0
          },
          {
            id: "gs_1",
            color: "#08080a",
            position: 1
          }
        ],
        imageAssetId: null,
        blur: 0,
        opacity: 1,
        vignette: 0.28,
        grain: 0.06
      },
      stage: {
        floor: "shadow",
        floorY: 0,
        shadowOpacity: 0.55,
        shadowBlur: 2.6,
        reflectionStrength: 0.35,
        reflectionRoughness: 0.35,
        floorColor: "#141418"
      },
      camera: {
        focalLength: 35,
        position: [-53.94, 78.71, 230.63],
        target: [0, 64, -14.57],
        dofEnabled: false,
        focusDistance: 251.49,
        aperture: 2.8,
        bokehScale: 2.5,
        autoRotateSpeed: 0
      },
      post: {
        bloom: 0.22,
        bloomThreshold: 0.85,
        chromaticAberration: 0,
        exposure: 1,
        contrast: 1,
        saturation: 1
      },
      aspect: "16:9"
    },
    timeline: {
      duration: 5,
      fps: 30,
      loop: true,
      tracks: [],
      simple: {
        enabled: true,
        easing: "smoothStep",
        startCamera: {
          position: [-53.94, 78.71, 230.63],
          target: [0, 64, -14.57],
          focalLength: 35
        },
        endCamera: {
          position: [17.14, 72.57, 199.67],
          target: [0, 64, -14.57],
          focalLength: 50
        },
        startPoses: {},
        endPoses: {}
      }
    }
  }
];
