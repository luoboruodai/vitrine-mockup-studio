/**
 * 8 个纯程序化 Lightformer 环境（S07 独占）
 *
 * 零外部 HDR / EXR 文件：由 `<Environment frames={1}>` 在虚拟立方体空间内烘焙
 * 「无缝柔光天穹（Cyc）+ 羽化条形柔光箱 + 负补光黑旗 + 轮廓条光」为 HDR 环境贴图。
 *
 * 商业产品摄影要点：
 * - 用连续渐变的影棚天穹替代纯黑虚空，避免金属（metalness 高、无漫反射）反射到黑洞而死黑；
 * - 柔光箱边缘按亮度羽化到背景天穹（alpha 混合，不是乘黑），在金属与玻璃盖板上形成
 *   「核心亮、边缘柔」的条形高光，不会在熄屏玻璃上切出硬地平线；
 * - 负补光黑旗（低亮度、羽化遮罩）压住局部反射，给浅色/银色金属切出深色轮廓层次。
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
  /** HDR 发光倍率（可大于 1；深色黑旗则取 ~1 配合低线性色值） */
  intensity: number;
  position: Vec3;
  /** 二维面光尺寸 [宽, 高]，或统一缩放系数 */
  scale: number | [number, number];
  /** 朝向目标，默认原点 [0, 0, 0] */
  target?: Vec3;
  /** 边缘羽化比例 0..1（越大越柔），默认 0.45 */
  feather?: number;
  /** 最大不透明度 0..1（负补光黑旗用来控制压暗深度），默认 1 */
  opacity?: number;
  /** 羽化轮廓：box 柔光箱 / strip 条形灯（横向软、纵向长）/ radial 圆形柔光 */
  profile?: 'box' | 'strip' | 'radial';
}

/** 无缝影棚天穹三段色（天顶 / 地平线柔光带 / 地面反弹），全部在线性空间参与 HDR 烘焙 */
export interface StudioCycSpec {
  zenith: string;
  horizon: string;
  nadir: string;
  intensity: number;
}

/** 场景直接补光（在 IBL 之上叠加细腻明暗方向与轮廓，倍率均再乘 environment.intensity） */
export interface DirectLightSpec {
  color: string;
  intensity: number;
  position: Vec3;
}

export interface StudioDirectSpec {
  key: DirectLightSpec;
  fill: DirectLightSpec;
  rimA: DirectLightSpec;
  rimB: DirectLightSpec;
  castKeyShadow: boolean;
}

export const HDRI_PRESETS: HdriPresetMeta[] = [
  {
    id: 'studio-soft',
    label: '柔光棚',
    blurb: '顶部大柔光箱配双侧条形光与负补光旗，金属边缘分明、高光柔和',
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
 * 每个环境的面光编排（按绘制顺序由柔到底、由底到轮廓叠加）。
 * 约定：+Y 为天顶，-Y 为地面，+Z 为相机正面方向。
 */
export const HDRI_LIGHTFORMERS: Record<HdriPresetId, LightformerSpec[]> = {
  // 柔光棚：大顶柔光箱 + 双侧竖条柔光箱 + 后缘双轮廓条光 + 柔正面纱光 + 两块羽化负补光黑旗
  'studio-soft': [
    { form: 'rect', color: '#fff8ef', intensity: 3.2, position: [-3.5, 8, 3.5], scale: [10, 8], profile: 'box', feather: 0.58 },
    { form: 'rect', color: '#ffffff', intensity: 2.6, position: [0, 8.5, -0.5], scale: [9, 2.8], profile: 'strip', feather: 0.5 },
    { form: 'rect', color: '#f7f9ff', intensity: 3.4, position: [-7.5, 2.0, 2.5], scale: [2.6, 11], profile: 'strip', feather: 0.42 },
    { form: 'rect', color: '#fff4e8', intensity: 2.7, position: [7.5, 2.0, 2.0], scale: [2.2, 11], profile: 'strip', feather: 0.45 },
    { form: 'rect', color: '#f6f4f0', intensity: 1.05, position: [0, 6.5, 9], scale: [12, 5], profile: 'box', feather: 0.85 },
    { form: 'rect', color: '#121317', intensity: 1, opacity: 0.88, position: [-5.2, 0.6, 6.2], scale: [2.4, 9], profile: 'strip', feather: 0.38 },
    { form: 'rect', color: '#141519', intensity: 1, opacity: 0.84, position: [5.8, 0.4, 5.6], scale: [2.2, 9], profile: 'strip', feather: 0.4 },
    { form: 'rect', color: '#ffffff', intensity: 4.6, position: [-5.8, 3.0, -6.2], scale: [1.5, 11], profile: 'strip', feather: 0.36 },
    { form: 'rect', color: '#f4f8ff', intensity: 4.2, position: [5.8, 3.0, -6.2], scale: [1.5, 11], profile: 'strip', feather: 0.36 },
  ],

  // 暗调轮廓：背后双强羽化条光 + 顶部窄条 + 极弱正面补光 + 两侧深色负补光
  'studio-dark': [
    { form: 'rect', color: '#ffffff', intensity: 5.6, position: [-5, 2.4, -6], scale: [1.6, 10], profile: 'strip', feather: 0.38 },
    { form: 'rect', color: '#dfe8ff', intensity: 4.8, position: [5.5, 2, -5.5], scale: [1.4, 9], profile: 'strip', feather: 0.4 },
    { form: 'rect', color: '#f4f6ff', intensity: 2.6, position: [0, 6.8, -1.5], scale: [7, 1.8], profile: 'strip', feather: 0.5 },
    { form: 'rect', color: '#cfd6e4', intensity: 0.35, position: [0, 4, 8], scale: [7, 5], profile: 'box', feather: 0.85 },
    { form: 'rect', color: '#0c0e14', intensity: 1, opacity: 0.7, position: [-7, 1, 4], scale: [4, 10], profile: 'box', feather: 0.5 },
    { form: 'rect', color: '#0c0e14', intensity: 1, opacity: 0.7, position: [7, 1, 4], scale: [4, 10], profile: 'box', feather: 0.5 },
  ],

  // 美术馆天窗：高色温天窗长条阵列 + 斜射北光 + 白墙柔反弹
  'gallery-daylight': [
    { form: 'rect', color: '#f0f6ff', intensity: 3.4, position: [-3.4, 7, 0.5], scale: [2.8, 10], profile: 'strip', feather: 0.45 },
    { form: 'rect', color: '#f4f8ff', intensity: 3.8, position: [0, 7.2, 0.5], scale: [2.8, 10], profile: 'strip', feather: 0.45 },
    { form: 'rect', color: '#f0f6ff', intensity: 3.2, position: [3.4, 7, 0.5], scale: [2.8, 10], profile: 'strip', feather: 0.45 },
    { form: 'rect', color: '#e6f0ff', intensity: 2.0, position: [0, 4.8, -7], scale: [12, 4], profile: 'box', feather: 0.55 },
    { form: 'rect', color: '#f7f4ee', intensity: 1.2, position: [-8, 2, 1], scale: [6, 9], profile: 'box', feather: 0.6 },
    { form: 'rect', color: '#f5f2ec', intensity: 1.1, position: [8, 2, 1], scale: [6, 9], profile: 'box', feather: 0.6 },
  ],

  // 日落暖阳：低角度橙金主柔光 + 金色地平带 + 冷蓝天空柔光箱 + 暖沙反弹
  'golden-hour': [
    { form: 'circle', color: '#ffb066', intensity: 4.6, position: [-7.5, 2.2, 3.5], scale: 6.5, profile: 'radial', feather: 0.65 },
    { form: 'rect', color: '#ff9448', intensity: 2.8, position: [-4, 1.2, -7], scale: [14, 3.2], profile: 'strip', feather: 0.55 },
    { form: 'rect', color: '#8fb2e6', intensity: 1.8, position: [3, 6.5, 1], scale: [12, 10], profile: 'box', feather: 0.65 },
    { form: 'rect', color: '#ffd2a6', intensity: 1.6, position: [7, 2.2, 2], scale: [3, 8], profile: 'strip', feather: 0.5 },
    { form: 'rect', color: '#c98a5b', intensity: 1.1, position: [0, -5, 0], scale: [16, 16], profile: 'box', feather: 0.7 },
  ],

  // 赛博霓虹：品红 / 青色双侧羽化竖条对撞 + 深紫天穹 + 前侧弱轮廓
  'neon-night': [
    { form: 'rect', color: '#ff2ea6', intensity: 5.4, position: [-6.5, 2, 1.5], scale: [1.3, 10], profile: 'strip', feather: 0.4 },
    { form: 'rect', color: '#ff5cc0', intensity: 2.8, position: [-6, 3.5, -4], scale: [1.0, 7], profile: 'strip', feather: 0.45 },
    { form: 'rect', color: '#22e6ff', intensity: 5.2, position: [6.5, 2, 1], scale: [1.3, 10], profile: 'strip', feather: 0.4 },
    { form: 'rect', color: '#5cf2ff', intensity: 2.6, position: [6, 3, -4.5], scale: [1.0, 7], profile: 'strip', feather: 0.45 },
    { form: 'rect', color: '#8f7dff', intensity: 1.1, position: [0, 6.8, 2], scale: [9, 8], profile: 'box', feather: 0.7 },
    { form: 'circle', color: '#b5b0ff', intensity: 0.55, position: [0, 2, 9], scale: 6, profile: 'radial', feather: 0.8 },
  ],

  // 工业 Loft：单侧 2×2 羽化钢窗冷光 + 天窗 + 暖色地面反弹 + 右侧负补光
  'concrete-loft': [
    { form: 'rect', color: '#dce9f7', intensity: 3.8, position: [-7.5, 4.2, -1.8], scale: [3.2, 2.8], profile: 'box', feather: 0.35 },
    { form: 'rect', color: '#dce9f7', intensity: 3.8, position: [-7.5, 4.2, 1.8], scale: [3.2, 2.8], profile: 'box', feather: 0.35 },
    { form: 'rect', color: '#d2e1f2', intensity: 3.2, position: [-7.5, 1.2, -1.8], scale: [3.2, 2.8], profile: 'box', feather: 0.35 },
    { form: 'rect', color: '#d2e1f2', intensity: 3.2, position: [-7.5, 1.2, 1.8], scale: [3.2, 2.8], profile: 'box', feather: 0.35 },
    { form: 'rect', color: '#c8d8ea', intensity: 1.2, position: [-1, 6.8, 0], scale: [6, 10], profile: 'box', feather: 0.6 },
    { form: 'rect', color: '#c99f7c', intensity: 1.2, position: [0, -5, 0], scale: [16, 16], profile: 'box', feather: 0.6 },
    { form: 'rect', color: '#262a33', intensity: 1, opacity: 0.65, position: [7.5, 2, 2], scale: [4, 10], profile: 'box', feather: 0.5 },
  ],

  // 陶土白棚：天顶大圆柔光 + 四面环绕包裹式柔光，均匀少硬影
  'clay-white': [
    { form: 'circle', color: '#fffdf9', intensity: 2.2, position: [0, 7.5, 0], scale: 13, profile: 'radial', feather: 0.55 },
    { form: 'rect', color: '#faf7f2', intensity: 1.5, position: [0, 2, 8], scale: [14, 9], profile: 'box', feather: 0.65 },
    { form: 'rect', color: '#f8f5f0', intensity: 1.5, position: [0, 2, -8], scale: [14, 9], profile: 'box', feather: 0.65 },
    { form: 'rect', color: '#faf7f2', intensity: 1.5, position: [-8, 2, 0], scale: [14, 9], profile: 'box', feather: 0.65 },
    { form: 'rect', color: '#f6f3ee', intensity: 1.4, position: [8, 2, 0], scale: [14, 9], profile: 'box', feather: 0.65 },
    { form: 'rect', color: '#ffffff', intensity: 1.8, position: [-4, 5.5, 4.5], scale: [5, 5], profile: 'box', feather: 0.55 },
  ],

  // 沙漠暮色：暖粉天穹 + 低角度落日圆光 + 粉橘地平光带 + 冷紫补光
  'sunset-dune': [
    { form: 'circle', color: '#ffab8c', intensity: 3.8, position: [6.5, 2.2, -5], scale: 6, profile: 'radial', feather: 0.65 },
    { form: 'rect', color: '#f6bcc6', intensity: 2.0, position: [0, 6.8, 0], scale: [14, 14], profile: 'box', feather: 0.65 },
    { form: 'rect', color: '#f0a58e', intensity: 2.0, position: [0, 1.0, -8.5], scale: [16, 3.6], profile: 'strip', feather: 0.55 },
    { form: 'rect', color: '#a5a0d4', intensity: 1.3, position: [-7.5, 2.5, 3], scale: [5, 8], profile: 'box', feather: 0.6 },
    { form: 'rect', color: '#ffe0cc', intensity: 1.0, position: [5, 2.5, 7], scale: [5, 7], profile: 'box', feather: 0.65 },
  ],
};

/** 无缝影棚天穹底色：替代纯黑虚空，保证各方向反射连续、无硬地平线 */
export const HDRI_CYC: Record<HdriPresetId, StudioCycSpec> = {
  'studio-soft': { zenith: '#f4f2ed', horizon: '#b6b9c0', nadir: '#8d9098', intensity: 1.15 },
  'studio-dark': { zenith: '#2a3142', horizon: '#1d222e', nadir: '#141720', intensity: 1.0 },
  'gallery-daylight': { zenith: '#f4f8ff', horizon: '#dfe4ea', nadir: '#c5c3be', intensity: 1.15 },
  'golden-hour': { zenith: '#6f93c9', horizon: '#f0a86e', nadir: '#9c6845', intensity: 1.05 },
  'neon-night': { zenith: '#23153d', horizon: '#2b1748', nadir: '#160d29', intensity: 1.0 },
  'concrete-loft': { zenith: '#aebdce', horizon: '#8b939e', nadir: '#7d6d5f', intensity: 1.0 },
  'clay-white': { zenith: '#ffffff', horizon: '#ece8e0', nadir: '#d6d0c4', intensity: 1.1 },
  'sunset-dune': { zenith: '#e8aebd', horizon: '#eba88f', nadir: '#c49b75', intensity: 1.05 },
};

export const HDRI_DIRECT: Record<HdriPresetId, StudioDirectSpec> = {
  'studio-soft': {
    key: { color: '#fff6ec', intensity: 0.85, position: [-32, 58, 46] },
    fill: { color: '#eef3ff', intensity: 0.32, position: [44, 24, 38] },
    rimA: { color: '#ffffff', intensity: 0.7, position: [-36, 36, -44] },
    rimB: { color: '#f6f9ff', intensity: 0.6, position: [38, 34, -42] },
    castKeyShadow: true,
  },
  'studio-dark': {
    key: { color: '#e6ecff', intensity: 0.28, position: [-28, 50, 40] },
    fill: { color: '#c8d4ff', intensity: 0.12, position: [40, 22, 36] },
    rimA: { color: '#ffffff', intensity: 1.15, position: [-38, 34, -44] },
    rimB: { color: '#dbe6ff', intensity: 1.0, position: [38, 32, -42] },
    castKeyShadow: true,
  },
  'gallery-daylight': {
    key: { color: '#f2f7ff', intensity: 0.75, position: [-36, 64, 30] },
    fill: { color: '#fff8ee', intensity: 0.35, position: [42, 30, 40] },
    rimA: { color: '#ffffff', intensity: 0.5, position: [-30, 38, -46] },
    rimB: { color: '#eef5ff', intensity: 0.45, position: [34, 38, -44] },
    castKeyShadow: true,
  },
  'golden-hour': {
    key: { color: '#ffb26b', intensity: 1.05, position: [-52, 26, 26] },
    fill: { color: '#86a8e0', intensity: 0.35, position: [44, 34, 36] },
    rimA: { color: '#ffcf8e', intensity: 0.9, position: [-40, 26, -40] },
    rimB: { color: '#ffc18a', intensity: 0.55, position: [42, 22, -38] },
    castKeyShadow: true,
  },
  'neon-night': {
    key: { color: '#ff4fb8', intensity: 0.7, position: [-42, 28, 32] },
    fill: { color: '#2ae8ff', intensity: 0.65, position: [42, 26, 30] },
    rimA: { color: '#ff2ea6', intensity: 1.0, position: [-34, 30, -42] },
    rimB: { color: '#22e6ff', intensity: 1.0, position: [36, 30, -42] },
    castKeyShadow: false,
  },
  'concrete-loft': {
    key: { color: '#d8e8fa', intensity: 0.95, position: [-56, 38, 10] },
    fill: { color: '#d8c2a8', intensity: 0.28, position: [40, 22, 34] },
    rimA: { color: '#e6f1ff', intensity: 0.6, position: [-36, 34, -40] },
    rimB: { color: '#ffd9b5', intensity: 0.3, position: [40, 26, -36] },
    castKeyShadow: true,
  },
  'clay-white': {
    key: { color: '#fffdf8', intensity: 0.5, position: [-24, 64, 38] },
    fill: { color: '#fbf8f2', intensity: 0.35, position: [38, 40, 34] },
    rimA: { color: '#ffffff', intensity: 0.35, position: [-30, 40, -40] },
    rimB: { color: '#ffffff', intensity: 0.3, position: [32, 40, -38] },
    castKeyShadow: false,
  },
  'sunset-dune': {
    key: { color: '#ffb49a', intensity: 0.75, position: [40, 26, -28] },
    fill: { color: '#d7d2ff', intensity: 0.35, position: [-40, 32, 36] },
    rimA: { color: '#ffd3c2', intensity: 0.75, position: [36, 30, -40] },
    rimB: { color: '#ffe4ea', intensity: 0.45, position: [-36, 34, -36] },
    castKeyShadow: true,
  },
};

export { HdriEnvironment, type HdriEnvironmentProps } from './HdriEnvironment';
