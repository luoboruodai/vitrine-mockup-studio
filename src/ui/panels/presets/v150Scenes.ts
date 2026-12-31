/**
 * 第 4 席 1.5.0 新增 2 套原创场景预设（汇入 officialStatic.ts → OFFICIAL_PRESETS）。
 *
 * 参考：research/pinterest-v150/NOTES.md（仅提炼布光/色彩/层叠方法，不引用任何第三方图片或外部贴图）。
 * 安全约束：
 * - 全部对象均非 set 且 stage.floor 使用 'shadow'，规避主控 P0 'reflective' 镜面反射崩溃路径；
 * - 对象离地间隙均 > 0（0.04–0.05cm），media 键与对应模型 def.slots 完全一致；
 * - camera 经纯 Node + three 对全部真实几何顶点透视投影复算：横画幅 16:9 与竖画幅 9:16 均 0% 出画。
 */

import type { ScenePreset } from '@/types/scene';
import { baseSnapshot, emptySlot } from './presetBase';

export const V150_SCENE_PRESETS: ScenePreset[] = [
  {
    id: 'scene-v150-mug-atelier',
    name: 'Morning Atelier Skincare Box and Two Mugs',
    nameZh: '晨光陶作 · 护肤礼盒与双杯',
    category: 'static',
    official: true,
    thumbnail: 'linear-gradient(135deg,#fbf4e4 0%,#e7d8bc 48%,#2f523e 100%)',
    tags: ['陶瓷马克杯','护肤礼盒','双瓶套装','晨光窗边','品牌周边'],
    snapshot: baseSnapshot({
      objects: [
        {
          id: 'v150_sk_set',
          modelId: 'pack-skincare-set',
          name: '护肤礼盒双瓶套装',
          transform: { position: [-8.5,0.05,-3.5], rotation: [0,10,0], scale: [1,1,1] },
          params: {
            width: 23.6,
            height: 20.4,
            lidAngle: 104,
            boxColor: '#efe8da',
            trayColor: '#2f4438',
            glassFinish: 'amber',
            metalFinish: 'gold',
            capColor: '#202126',
            liquidColor: '#d9a75e',
          },
          media: {
            lidArt: emptySlot(),
            boxFront: emptySlot(),
            pumpLabel: emptySlot(),
            dropperLabel: emptySlot(),
          },
          visible: true,
          locked: false,
        },
        {
          id: 'v150_mug_hero',
          modelId: 'pack-ceramic-mug',
          name: '骨白釉马克杯',
          transform: { position: [10,0.04,7.5], rotation: [0,24,0], scale: [1,1,1] },
          params: {
            glazeColor: '#f4efe5',
            glazeFinish: 'gloss',
            rimAccent: true,
            rimColor: '#2f523e',
            handleSide: 'left',
            withCoffee: true,
            coffeeColor: '#2c160b',
          },
          media: {
            wrap: emptySlot(),
          },
          visible: true,
          locked: false,
        },
        {
          id: 'v150_mug_green',
          modelId: 'pack-ceramic-mug',
          name: '墨绿釉马克杯',
          transform: { position: [22,0.04,-5], rotation: [0,-20,0], scale: [1,1,1] },
          params: {
            glazeColor: '#33543f',
            glazeFinish: 'gloss',
            rimAccent: true,
            rimColor: '#f3eee4',
            handleSide: 'right',
            withCoffee: true,
            coffeeColor: '#2b150a',
          },
          media: {
            wrap: emptySlot(),
          },
          visible: true,
          locked: false,
        },
      ],
      environment: {preset: 'golden-hour',intensity: 1.15,rotation: -32,showAsBackground: false,backgroundBlur: 0.35,customHdriUrl: null},
      backdrop: {
        mode: 'gradient', color: '#f5ead4', gradientType: 'linear', gradientAngle: 135,
        gradientStops: [{ id: 'gs_0', color: '#fbf4e6', position: 0 }, { id: 'gs_1', color: '#eadcc3', position: 0.58 }, { id: 'gs_2', color: '#bcc3ad', position: 1 }],
        imageAssetId: null, blur: 0, opacity: 1, vignette: 0.22, grain: 0.05,
      },
      stage: {floor: 'shadow',floorY: 0,shadowOpacity: 0.52,shadowBlur: 2.2,reflectionStrength: 0.1,reflectionRoughness: 0.5,floorColor: '#e6dcc8'},
      camera: {
        focalLength: 50, position: [35.52,30.44,63.45], target: [6.01,8.26,-2.83],
        dofEnabled: false, focusDistance: 75.87, aperture: 2.8, bokehScale: 2.5, autoRotateSpeed: 0,
      },
      post: {bloom: 0.14,bloomThreshold: 0.85,chromaticAberration: 0,exposure: 1.06,contrast: 1.1,saturation: 1.02},
      aspect: '16:9',
    }),
  },
  {
    id: 'scene-v150-street-campaign',
    name: 'Night Street Double-Sided Lightbox Campaign',
    nameZh: '夜色街角 · 双面灯箱与品牌购物袋',
    category: 'static',
    official: true,
    thumbnail: 'linear-gradient(135deg,#0d1322 0%,#1d2c4a 52%,#d8ff4a 100%)',
    tags: ['街头灯箱','双面发光','广告牌','购物袋','夜色品牌'],
    snapshot: baseSnapshot({
      objects: [
        {
          id: 'v150_lb_hero',
          modelId: 'print-street-lightbox',
          name: '黑框街头双面灯箱',
          transform: { position: [-26,0.05,-12], rotation: [0,22,0], scale: [1,1,1] },
          params: {
            width: 58,
            height: 136,
            frameFinish: 'black',
            backlight: 1.35,
            antiGlare: true,
            showHood: true,
          },
          media: {
            frontArt: emptySlot(),
            backArt: emptySlot(),
          },
          visible: true,
          locked: false,
        },
        {
          id: 'v150_lb_back',
          modelId: 'print-street-lightbox',
          name: '银框街头双面灯箱（背面）',
          transform: { position: [30,0.05,-34], rotation: [0,150,0], scale: [1,1,1] },
          params: {
            width: 52,
            height: 124,
            frameFinish: 'silver',
            backlight: 1.2,
            antiGlare: true,
            showHood: true,
          },
          media: {
            frontArt: emptySlot(),
            backArt: emptySlot(),
          },
          visible: true,
          locked: false,
        },
        {
          id: 'v150_bag',
          modelId: 'pack-shopping-bag',
          name: '品牌精品购物袋',
          transform: { position: [4,0.04,28], rotation: [0,14,0], scale: [1,1,1] },
          params: {
            width: 32,
            height: 51,
            depth: 12,
            gussetDepth: 3.6,
            fullness: 0.35,
            paperFinish: 'matte',
            bagColor: '#f3efe7',
            handleType: 'rope',
            handleRise: 11,
            handleColor: '#1f3fbf',
            grommetFinish: 'silver',
          },
          media: {
            front: emptySlot(),
            back: emptySlot(),
          },
          visible: true,
          locked: false,
        },
      ],
      environment: {preset: 'neon-night',intensity: 0.95,rotation: 25,showAsBackground: false,backgroundBlur: 0.4,customHdriUrl: null},
      backdrop: {
        mode: 'gradient', color: '#0f1624', gradientType: 'linear', gradientAngle: 180,
        gradientStops: [{ id: 'gs_0', color: '#1d283d', position: 0 }, { id: 'gs_1', color: '#101724', position: 0.55 }, { id: 'gs_2', color: '#070a10', position: 1 }],
        imageAssetId: null, blur: 0, opacity: 1, vignette: 0.36, grain: 0.08,
      },
      stage: {floor: 'shadow',floorY: 0,shadowOpacity: 0.68,shadowBlur: 2.4,reflectionStrength: 0.22,reflectionRoughness: 0.42,floorColor: '#131923'},
      camera: {
        focalLength: 45, position: [87.35,156.72,333.17], target: [2.43,62.66,-7.43],
        dofEnabled: false, focusDistance: 363.41, aperture: 2.8, bokehScale: 2.5, autoRotateSpeed: 0,
      },
      post: {bloom: 0.34,bloomThreshold: 0.78,chromaticAberration: 0.02,exposure: 1.02,contrast: 1.16,saturation: 1.08},
      aspect: '16:9',
    }),
  },
];
