/**
 * 8 个纯程序化 Lightformer 环境（S07 独占）
 *
 * 零外部 HDR / EXR 文件：全部由 `@react-three/drei` 的 `<Environment resolution={256} frames={1}>`
 * 在虚拟立方体场景内烘焙一组 `<Lightformer>` 面光源得到 HDR 环境贴图。
 * Lightformer 位于以原点为中心的虚拟空间（半径约 5~9），默认自动朝向原点。
 */

import type { HdriPresetId, Vec3 } from '@/types/scene';

export interface HdriPresetMeta {
  id: HdriPresetId;
  label: string;
  blurb: string;
  /** CSS 渐变字符串，供 UI 直接作为环境缩略图背景 */
  swatch: string;
}

export type LightformerForm = 'rect' | 'circle' | 'ring';

export interface LightformerSpec {
  form: LightformerForm;
  color: string;
  /** HDR 发光倍率（可大于 1，用于触发高光与 Bloom） */
  intensity: number;
  position: Vec3;
  /** 二维面光尺寸 [宽, 高]，或统一缩放系数 */
  scale: number | [number, number];
  /** 朝向目标，默认原点 [0, 0, 0] */
  target?: Vec3;
}

export const HDRI_PRESETS: HdriPresetMeta[] = [
  {
    id: 'studio-soft',
    label: '柔光棚',
    blurb: '顶部大柔光箱配双侧条形补光，产品与肤色都干净通透',
    swatch: 'linear-gradient(165deg, #ffffff 0%, #ece9e2 52%, #b9b5ad 100%)',
  },
  {
    id: 'studio-dark',
    label: '暗调轮廓',
    blurb: '背后强边缘光勾出轮廓，正面只留一丝补光，深色背景绝配',
    swatch: 'linear-gradient(160deg, #343a4a 0%, #16181f 48%, #07080a 100%)',
  },
  {
    id: 'gallery-daylight',
    label: '美术馆天窗',
    blurb: '高色温顶光阵列加白墙漫反射，像午后三点的展厅',
    swatch: 'linear-gradient(180deg, #eaf3ff 0%, #f7f5f0 54%, #d3cfc7 100%)',
  },
  {
    id: 'golden-hour',
    label: '日落暖阳',
    blurb: '低角度橙金主光斜切进来，另一侧留住冷蓝天空过渡',
    swatch: 'linear-gradient(165deg, #7ea6dc 0%, #f2b279 50%, #a8542a 100%)',
  },
  {
    id: 'neon-night',
    label: '赛博霓虹',
    blurb: '品红与青色双侧条状光对撞，夜幕里的 Y2K 金属反光',
    swatch: 'linear-gradient(115deg, #ff2ea6 0%, #1d1033 48%, #22e6ff 100%)',
  },
  {
    id: 'concrete-loft',
    label: '工业 Loft',
    blurb: '单侧钢窗冷光切割空间，水泥地与木色回弹一层暖意',
    swatch: 'linear-gradient(110deg, #dce9f7 0%, #878d96 46%, #bd9576 100%)',
  },
  {
    id: 'clay-white',
    label: '陶土白棚',
    blurb: '全方位包裹式柔光，几乎不留硬影，素白陶土装置专属',
    swatch: 'linear-gradient(180deg, #ffffff 0%, #f7f4ee 58%, #e4dfd5 100%)',
  },
  {
    id: 'sunset-dune',
    label: '沙漠暮色',
    blurb: '暖粉天空与沙色地面反射交融，温柔得像沙丘装置现场',
    swatch: 'linear-gradient(180deg, #f6bcc6 0%, #eba18c 46%, #cfa67b 100%)',
  },
];

/**
 * 每个环境的面光编排。
 * 约定：+Y 为天顶，-Y 为地面，+Z 为相机正面方向。
 */
export const HDRI_LIGHTFORMERS: Record<HdriPresetId, LightformerSpec[]> = {
  // 柔光棚：顶部大柔光箱 + 两侧条形补光 + 正面柔补 + 地面反弹
  'studio-soft': [
    { form: 'rect', color: '#fffaf3', intensity: 3.0, position: [0, 6, 0], scale: [10, 10] },
    { form: 'rect', color: '#eef3ff', intensity: 1.8, position: [-7, 1.6, 1], scale: [9, 2.2] },
    { form: 'rect', color: '#fff3e6', intensity: 1.4, position: [7, 1.6, 1], scale: [9, 2.2] },
    { form: 'circle', color: '#ffffff', intensity: 0.7, position: [0, 1.5, 8], scale: 4.5 },
    { form: 'rect', color: '#c9ccd4', intensity: 0.45, position: [0, 2, -9], scale: [14, 7] },
    { form: 'rect', color: '#e2ded6', intensity: 0.5, position: [0, -5, 0], scale: [14, 14] },
  ],

  // 暗调轮廓：背后双强边缘光 + 顶部窄条 + 极弱正面补光 + 暗色包裹
  'studio-dark': [
    { form: 'rect', color: '#ffffff', intensity: 5.6, position: [-5, 2.4, -6], scale: [1.6, 9] },
    { form: 'rect', color: '#dfe8ff', intensity: 4.4, position: [5.5, 2, -5.5], scale: [1.4, 8] },
    { form: 'rect', color: '#f4f6ff', intensity: 2.2, position: [0, 6.5, -1.5], scale: [7, 1.6] },
    { form: 'circle', color: '#cfd6e4', intensity: 0.22, position: [0, 1.5, 8], scale: 6 },
    { form: 'rect', color: '#2a3040', intensity: 0.3, position: [-8, 0.5, 2], scale: [10, 6] },
    { form: 'rect', color: '#14161d', intensity: 0.35, position: [0, -5, 0], scale: [16, 16] },
  ],

  // 美术馆天窗：高色温天窗阵列 + 斜射北光 + 白墙反弹 + 水磨石地面
  'gallery-daylight': [
    { form: 'rect', color: '#f0f6ff', intensity: 3.2, position: [-3.2, 6.5, 0], scale: [2.6, 9] },
    { form: 'rect', color: '#f4f8ff', intensity: 3.6, position: [0, 6.5, 0], scale: [2.6, 9] },
    { form: 'rect', color: '#f0f6ff', intensity: 3.0, position: [3.2, 6.5, 0], scale: [2.6, 9] },
    { form: 'rect', color: '#e6f0ff', intensity: 1.6, position: [0, 4.5, -7], scale: [12, 3.5] },
    { form: 'rect', color: '#f7f4ee', intensity: 0.9, position: [-8, 1.5, 0], scale: [10, 8] },
    { form: 'rect', color: '#f5f2ec', intensity: 0.75, position: [8, 1.5, 0], scale: [10, 8] },
    { form: 'rect', color: '#f2efe9', intensity: 0.6, position: [0, 1.5, 8.5], scale: [12, 8] },
    { form: 'rect', color: '#dcd8d0', intensity: 0.55, position: [0, -5, 0], scale: [16, 16] },
  ],

  // 日落暖阳：低角度橙金主光 + 金色地平线 + 冷蓝天空 + 暖沙地面
  'golden-hour': [
    { form: 'circle', color: '#ffb066', intensity: 5.0, position: [-7.5, 1.6, 3.5], scale: 5.5 },
    { form: 'rect', color: '#ff9448', intensity: 2.4, position: [-4, 0.4, -7], scale: [14, 2.4] },
    { form: 'rect', color: '#7ea6dc', intensity: 1.5, position: [2, 6.5, 1], scale: [14, 12] },
    { form: 'rect', color: '#6f7fb8', intensity: 0.65, position: [8, 2, -1], scale: [10, 6] },
    { form: 'rect', color: '#c98a5b', intensity: 0.8, position: [0, -5, 0], scale: [16, 16] },
  ],

  // 赛博霓虹：品红 / 青色双侧竖条对撞 + 深紫夜空 + 湿地霓虹反射
  'neon-night': [
    { form: 'rect', color: '#ff2ea6', intensity: 5.2, position: [-6.5, 2, 1.5], scale: [1.1, 9] },
    { form: 'rect', color: '#ff5cc0', intensity: 2.6, position: [-6, 3.5, -4], scale: [0.8, 6] },
    { form: 'rect', color: '#22e6ff', intensity: 5.0, position: [6.5, 2, 1], scale: [1.1, 9] },
    { form: 'rect', color: '#5cf2ff', intensity: 2.4, position: [6, 3, -4.5], scale: [0.8, 6] },
    { form: 'rect', color: '#3a2160', intensity: 0.8, position: [0, 6.5, 0], scale: [12, 12] },
    { form: 'circle', color: '#6a5cff', intensity: 0.5, position: [0, 1, 8], scale: 5 },
    { form: 'rect', color: '#ff2ea6', intensity: 0.9, position: [-3, -5, 1], scale: [5, 10] },
    { form: 'rect', color: '#22e6ff', intensity: 0.9, position: [3, -5, 1], scale: [5, 10] },
  ],

  // 工业 Loft：单侧 2×2 钢窗冷光 + 微弱天窗 + 暖色地面反弹 + 混凝土暗部
  'concrete-loft': [
    { form: 'rect', color: '#dce9f7', intensity: 3.4, position: [-7.5, 4.2, -1.8], scale: [3, 2.6] },
    { form: 'rect', color: '#dce9f7', intensity: 3.4, position: [-7.5, 4.2, 1.8], scale: [3, 2.6] },
    { form: 'rect', color: '#d2e1f2', intensity: 2.8, position: [-7.5, 1.2, -1.8], scale: [3, 2.6] },
    { form: 'rect', color: '#d2e1f2', intensity: 2.8, position: [-7.5, 1.2, 1.8], scale: [3, 2.6] },
    { form: 'rect', color: '#c8d8ea', intensity: 0.9, position: [-2, 6.5, 0], scale: [6, 10] },
    { form: 'rect', color: '#c99f7c', intensity: 1.0, position: [0, -5, 0], scale: [16, 16] },
    { form: 'rect', color: '#5c6470', intensity: 0.45, position: [8, 2, 0], scale: [12, 8] },
    { form: 'rect', color: '#8a7f74', intensity: 0.4, position: [0, 2, -8], scale: [12, 7] },
  ],

  // 陶土白棚：天顶 + 四面环绕 + 地面的均匀包裹式柔光，几乎无硬阴影
  'clay-white': [
    { form: 'circle', color: '#fffdf9', intensity: 1.7, position: [0, 7, 0], scale: 13 },
    { form: 'rect', color: '#faf7f2', intensity: 1.15, position: [0, 1, 8], scale: [16, 10] },
    { form: 'rect', color: '#f8f5f0', intensity: 1.1, position: [0, 1, -8], scale: [16, 10] },
    { form: 'rect', color: '#faf7f2', intensity: 1.15, position: [-8, 1, 0], scale: [16, 10] },
    { form: 'rect', color: '#f6f3ee', intensity: 1.1, position: [8, 1, 0], scale: [16, 10] },
    { form: 'rect', color: '#f2ede4', intensity: 1.0, position: [0, -6, 0], scale: [18, 18] },
    { form: 'rect', color: '#ffffff', intensity: 1.3, position: [-4, 5, 4], scale: [5, 5] },
  ],

  // 沙漠暮色：暖粉天穹 + 低角度落日余晖 + 粉橘地平线 + 沙色地面反射
  'sunset-dune': [
    { form: 'circle', color: '#f6bcc6', intensity: 1.9, position: [0, 7, 0], scale: 15 },
    { form: 'circle', color: '#ff9d7a', intensity: 3.4, position: [6.5, 1.4, -5], scale: 5 },
    { form: 'rect', color: '#f0a58e', intensity: 1.6, position: [0, 0.8, -8.5], scale: [18, 3.2] },
    { form: 'rect', color: '#918fbd', intensity: 0.85, position: [-7.5, 2.5, 3], scale: [10, 6] },
    { form: 'rect', color: '#d8b088', intensity: 1.25, position: [0, -5, 0], scale: [18, 18] },
  ],
};

export { HdriEnvironment, type HdriEnvironmentProps } from './HdriEnvironment';
