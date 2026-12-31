/**
 * S11 `ui-panels` — 内置官方静态预设（4 套经典 + 6 套商业场景 + 4 套 Chrome 参考场景 + 1.5.0 第 4 席 2 套新场景）
 */

import type { ScenePreset } from '@/types/scene';
import { baseSnapshot, emptySlot } from './presetBase';
import { STUDIO_SCENE_PRESETS } from './studioScenes';
import { CHROME_SCENE_PRESETS } from './chromeScenes';
import { V150_SCENE_PRESETS } from './v150Scenes';

export const OFFICIAL_STATIC_PRESETS: ScenePreset[] = [
  {
    id: "official-neon-device",
    name: "Tilted Phone on Reflector",
    nameZh: "斜置手机与反光地面",
    category: "static",
    official: true,
    thumbnail: "linear-gradient(135deg,#1c1c22 0%,#5b34ff 60%,#d8ff4a 100%)",
    tags: ["手机", "深色背景", "反光地面", "霓虹环境光"],
    snapshot: {
      objects: [
        {
          id: "p1_phone",
          modelId: "device-phone-pro",
          name: "直板手机",
          transform: {
            position: [0, 16, 0],
            rotation: [-8, -22, 4],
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
        preset: "neon-night",
        intensity: 1.25,
        rotation: 40,
        showAsBackground: false,
        backgroundBlur: 0.4,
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
        floor: "reflective",
        floorY: 0,
        shadowOpacity: 0.4,
        shadowBlur: 2.2,
        reflectionStrength: 0.55,
        reflectionRoughness: 0.22,
        floorColor: "#0e0e12"
      },
      camera: {
        focalLength: 50,
        position: [6.91, 29.34, 44.29],
        target: [-0.42, 23.84, -1.55],
        dofEnabled: false,
        focusDistance: 46.75,
        aperture: 2.8,
        bokehScale: 2.5,
        autoRotateSpeed: 0
      },
      post: {
        bloom: 0.45,
        bloomThreshold: 0.72,
        chromaticAberration: 0.002,
        exposure: 1.08,
        contrast: 1.12,
        saturation: 1.1
      },
      aspect: "4:5"
    }
  },
  {
    id: "official-magazine-editorial",
    name: "Open Magazine Angled View",
    nameZh: "摊开杂志斜俯视",
    category: "static",
    official: true,
    thumbnail: "linear-gradient(135deg,#e8dcc8 0%,#8f8574 100%)",
    tags: ["杂志", "跨页贴图", "俯视角", "浅色背景"],
    snapshot: {
      objects: [
        {
          id: "p2_mag",
          modelId: "print-magazine-open",
          name: "摊开的杂志",
          transform: {
            position: [0, 6, 0],
            rotation: [-58, 0, -4],
            scale: [1, 1, 1]
          },
          params: {},
          media: {
            leftPage: {
              assetId: null,
              fit: "cover",
              offsetX: 0,
              offsetY: 0,
              zoom: 1,
              rotation: 0,
              cornerRadius: 0,
              opacity: 1
            },
            rightPage: {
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
        preset: "gallery-daylight",
        intensity: 1.1,
        rotation: 15,
        showAsBackground: false,
        backgroundBlur: 0.3,
        customHdriUrl: null
      },
      backdrop: {
        mode: "color",
        color: "#e8dcc8",
        gradientType: "linear",
        gradientAngle: 180,
        gradientStops: [
          {
            id: "gs_0",
            color: "#e8dcc8",
            position: 0
          },
          {
            id: "gs_1",
            color: "#c9bda9",
            position: 1
          }
        ],
        imageAssetId: null,
        blur: 0,
        opacity: 1,
        vignette: 0.18,
        grain: 0.09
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
        focalLength: 65,
        position: [0.15, 72.31, 69.51],
        target: [0.15, 7.16, -1.85],
        dofEnabled: true,
        focusDistance: 96.63,
        aperture: 4,
        bokehScale: 2,
        autoRotateSpeed: 0
      },
      post: {
        bloom: 0.08,
        bloomThreshold: 0.9,
        chromaticAberration: 0,
        exposure: 1.04,
        contrast: 1.06,
        saturation: 0.94
      },
      aspect: "4:3"
    }
  },
  {
    id: "official-clay-cosmetic",
    name: "Serum Bottles and Clay Arch",
    nameZh: "精华瓶与陶土拱门",
    category: "static",
    official: true,
    thumbnail: "linear-gradient(135deg,#f7f2e8 0%,#c8b8a2 100%)",
    tags: ["精华瓶", "滴管瓶", "陶土拱门", "浅色背景"],
    snapshot: {
      objects: [
        {
          id: "p3_arch",
          modelId: "set-clay-arch",
          name: "陶土拱门",
          transform: {
            position: [0, 0, -14],
            rotation: [0, 0, 0],
            scale: [1, 1, 1]
          },
          params: {},
          media: {},
          visible: true,
          locked: false
        },
        {
          id: "p3_serum",
          modelId: "pack-serum-pump",
          name: "精华按压瓶",
          transform: {
            position: [-7, 8, 4],
            rotation: [0, 18, 0],
            scale: [1, 1, 1]
          },
          params: {},
          media: {
            label: {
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
        },
        {
          id: "p3_dropper",
          modelId: "pack-dropper-bottle",
          name: "滴管瓶与纸盒",
          transform: {
            position: [8, 6, 6],
            rotation: [0, -24, 0],
            scale: [1, 1, 1]
          },
          params: {},
          media: {
            bottleLabel: {
              assetId: null,
              fit: "cover",
              offsetX: 0,
              offsetY: 0,
              zoom: 1,
              rotation: 0,
              cornerRadius: 0,
              opacity: 1
            },
            boxFront: {
              assetId: null,
              fit: "cover",
              offsetX: 0,
              offsetY: 0,
              zoom: 1,
              rotation: 0,
              cornerRadius: 0,
              opacity: 1
            },
            boxSide: {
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
        preset: "clay-white",
        intensity: 1.2,
        rotation: -20,
        showAsBackground: false,
        backgroundBlur: 0.3,
        customHdriUrl: null
      },
      backdrop: {
        mode: "gradient",
        color: "#f2ece2",
        gradientType: "radial",
        gradientAngle: 180,
        gradientStops: [
          {
            id: "gs_0",
            color: "#faf6ef",
            position: 0
          },
          {
            id: "gs_1",
            color: "#d9cbb8",
            position: 1
          }
        ],
        imageAssetId: null,
        blur: 0,
        opacity: 1,
        vignette: 0.16,
        grain: 0.07
      },
      stage: {
        floor: "clay",
        floorY: 0,
        shadowOpacity: 0.45,
        shadowBlur: 3,
        reflectionStrength: 0.12,
        reflectionRoughness: 0.6,
        floorColor: "#efe7db"
      },
      camera: {
        focalLength: 40,
        position: [23.33, 43.67, 383.91],
        target: [0.58, 13.34, 4.8],
        dofEnabled: false,
        focusDistance: 381,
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
      aspect: "1:1"
    }
  },
  {
    id: "official-hoodie-spec",
    name: "Hoodie Front and Spec Text",
    nameZh: "卫衣正面与规格文字",
    category: "static",
    official: true,
    thumbnail: "linear-gradient(135deg,#2a2a32 0%,#d8ff4a 100%)",
    tags: ["卫衣", "胸前印花", "规格文字", "深色背景"],
    snapshot: {
      objects: [
        {
          id: "p4_hoodie",
          modelId: "wear-hoodie-ghost",
          name: "连帽卫衣",
          transform: {
            position: [4, 22, 0],
            rotation: [0, -14, 0],
            scale: [1, 1, 1]
          },
          params: {},
          media: {
            chestPrint: {
              assetId: null,
              fit: "cover",
              offsetX: 0,
              offsetY: 0,
              zoom: 1,
              rotation: 0,
              cornerRadius: 0,
              opacity: 1
            },
            backPrint: {
              assetId: null,
              fit: "cover",
              offsetX: 0,
              offsetY: 0,
              zoom: 1,
              rotation: 0,
              cornerRadius: 0,
              opacity: 1
            },
            sleevePrint: {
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
      textLayers: [
        {
          id: "p4_spec",
          name: "规格表",
          text: "SPEC / 01\nFABRIC   480GSM COTTON\nPRINT    SILKSCREEN\nFIT      OVERSIZE",
          fontFamily: "Roboto Mono",
          fontSize: 22,
          fontWeight: 400,
          letterSpacing: 0.06,
          lineHeight: 1.65,
          color: "#9b978f",
          align: "left",
          x: 0.06,
          y: 0.76,
          rotation: 0,
          opacity: 1,
          strokeColor: "#000000",
          strokeWidth: 0,
          backdropColor: "#000000",
          backdropOpacity: 0,
          backdropPadding: 12,
          uppercase: true,
          visible: true,
          locked: false
        }
      ],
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
        position: [34.84, 83.86, 306.24],
        target: [4.25, 71.62, 0.31],
        dofEnabled: false,
        focusDistance: 307.7,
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
      aspect: "3:4"
    }
  },
  ...STUDIO_SCENE_PRESETS,
  ...CHROME_SCENE_PRESETS,
  ...V150_SCENE_PRESETS,
];
