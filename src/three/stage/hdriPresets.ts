/**
 * 8 个纯程序化商业摄影环境（Vitrine 1.4.0 · 第 3 席参考转化强化）
 *
 * 零外部 HDR / EXR 文件：由 `<Environment frames={1}>` 在虚拟立方体空间内烘焙
 * 「无缝柔光天穹（Cyc + 背墙柔光池）+ 扩散布渐变柔光箱 + 窗格面光阵列 + 负补光黑旗 + 轮廓条光」为 HDR 环境贴图。
 *
 * 1.4.0 依据 research/pinterest-studio/NOTES-CHROME.md（Chrome 补抓 64 张参考，实看 40 张）强化真实感与区分度：
 * - 窗格日光：美术馆天窗（2×3 天窗格 + 侧高窗 + 橡木地面反弹）与工业 Loft（2×3 暖日光窗格 + 冷蓝天光 + 斜射窗光条）
 *   用低羽化、留棂距的独立窗格面光切出真实窗棂反射线，对应窗边日光参考的窗影与暖冷对比；
 * - 丝绸柔光包裹：柔光棚引入大面积柔光包裹与绸脊条形高光、减轻黑旗死黑以保留棉麻褶皱暖灰层次；
 *   陶土白棚去掉深黑旗，改四周柔光 + 底部白色反光板包裹，key:fill 约 2:1 主打高调无硬影；
 * - 单侧重劈光与低角度暖阳：暗调轮廓强化左劈光与暖顶光池（压暗正补）；日落暖阳改为琥珀金低日轮对撞深青蓝天空冷补；
 * - 色温层次与绘制顺序不变量保持：天穹/宽补 → 负补光黑旗 → 主光/窗格/绸脊条光 → 轮廓光（renderOrder 按数组序递增）。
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
  /** 羽化轮廓：box 柔光箱 / strip 条形灯（横向软、纵向长）/ radial 圆形柔光 / flag 黑旗负补光 */
  profile?: 'box' | 'strip' | 'radial' | 'flag';
  /** 扩散布中心→边缘亮度衰减权重 0..1（0 均匀发光板，1 强中心亮斑滚降），黑旗默认 0 */
  falloff?: number;
}

/** 无缝影棚天穹三段色（天顶 / 地平线柔光带 / 地面反弹）+ 背墙柔光池，全部在线性空间参与 HDR 烘焙 */
export interface StudioCycSpec {
  zenith: string;
  horizon: string;
  nadir: string;
  intensity: number;
  /** 背墙径向柔光池颜色（影棚背景灯渐变），默认白色 */
  glowColor?: string;
  /** 背墙柔光池强度，默认 0 */
  glowStrength?: number;
  /** 背墙柔光池方向（单位向量即可），默认 [0, 0.15, -1] */
  glowDir?: Vec3;
  /** 背墙柔光池聚拢指数（越大越聚拢），默认 5 */
  glowSharpness?: number;
  /** 天穹水平方位明暗偏向强度 0..1，默认 0.06 */
  azimuth?: number;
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
    blurb: '暖白柔光包裹配双绸脊条光与浅灰负补，棉麻褶皱留灰阶、边缘轮廓分明',
    swatch: 'linear-gradient(165deg, #fff6ea 0%, #e8ebf1 54%, #b7b2a9 100%)',
  },
  {
    id: 'studio-dark',
    label: '暗调轮廓',
    blurb: '左侧劈光与后方双轮廓光切出亮边，顶部一小束暖光，正面补光极弱',
    swatch: 'linear-gradient(160deg, #343d52 0%, #151821 48%, #06070a 100%)',
  },
  {
    id: 'gallery-daylight',
    label: '美术馆天窗',
    blurb: '2×3 天窗格与左侧高窗冷日光，配暖橡木地板反弹与石灰墙柔光',
    swatch: 'linear-gradient(180deg, #e6f2ff 0%, #f6f4ee 54%, #d5c3a3 100%)',
  },
  {
    id: 'golden-hour',
    label: '日落暖阳',
    blurb: '低角度琥珀金太阳斜切长影，另一侧深青蓝天空冷补形成冷暖对比',
    swatch: 'linear-gradient(165deg, #4f8ec4 0%, #f2a24b 50%, #9e5330 100%)',
  },
  {
    id: 'neon-night',
    label: '赛博霓虹',
    blurb: '品红与青色白热灯芯外包柔晕，黑旗隔色切出玻璃与金属细亮线',
    swatch: 'linear-gradient(115deg, #ff2ea6 0%, #180d2e 48%, #22e6ff 100%)',
  },
  {
    id: 'concrete-loft',
    label: '工业 Loft',
    blurb: '左侧 2×3 钢窗格暖日光斜射进屋，冷蓝天光补暗部，木地板回弹暖意',
    swatch: 'linear-gradient(110deg, #ffe8c2 0%, #9aaec2 48%, #b58c64 100%)',
  },
  {
    id: 'clay-white',
    label: '陶土白棚',
    blurb: '四周柔光加底部白色反光板包裹，无黑旗硬影，适合白瓶与浅色静物',
    swatch: 'linear-gradient(180deg, #ffffff 0%, #faf6ef 58%, #e7e1d6 100%)',
  },
  {
    id: 'sunset-dune',
    label: '沙漠暮色',
    blurb: '低角度灰粉珊瑚光配赤陶沙地反射，左侧淡紫罗兰冷补拉开层次',
    swatch: 'linear-gradient(180deg, #e8b7c6 0%, #efa38c 46%, #b98762 100%)',
  },
];

/**
 * 每个环境的面光编排（按绘制顺序叠加：天穹 → 宽柔补/地面反弹 → 负补光黑旗 → 主光/窗格 → 绸脊与轮廓条光）。
 * 约定：+Y 为天顶，-Y 为地面，+Z 为相机正面方向（背墙方向为 -Z）。
 */
export const HDRI_LIGHTFORMERS: Record<HdriPresetId, LightformerSpec[]> = {
  // 柔光棚：柔光包裹（fabric_52/54）+ 棉麻褶皱暖灰层次（apparel_00/07）：宽冷补+底部暖反弹 → 浅灰轻旗 → 暖白主柔光 → 绸脊条光 → 双侧后缘光
  'studio-soft': [
    { form: 'rect', color: '#e6eeff', intensity: 1.7, position: [7.5, 4.5, 4.5], scale: [10, 10], profile: 'box', feather: 0.88, falloff: 0.3 },
    { form: 'rect', color: '#f5e6d0', intensity: 1.1, position: [0, -6, 4], scale: [14, 8], profile: 'box', feather: 0.85, falloff: 0.25 },
    { form: 'rect', color: '#4a463f', intensity: 1, opacity: 0.55, position: [-6.4, 0.8, 6.0], scale: [2.0, 9], profile: 'flag', feather: 0.4 },
    { form: 'rect', color: '#555049', intensity: 1, opacity: 0.45, position: [6.4, 0.6, 6.4], scale: [1.8, 8], profile: 'flag', feather: 0.45 },
    { form: 'rect', color: '#fff3e4', intensity: 9.0, position: [-5.2, 7.8, 5.8], scale: [10.5, 8.5], profile: 'box', feather: 0.68, falloff: 0.58 },
    { form: 'rect', color: '#fbf8ff', intensity: 6.2, position: [7.2, 2.6, 2.2], scale: [1.7, 11], profile: 'strip', feather: 0.5, falloff: 0.68 },
    { form: 'rect', color: '#ffffff', intensity: 5.2, position: [-1.2, 9.2, 1.5], scale: [9, 1.8], profile: 'strip', feather: 0.55, falloff: 0.5 },
    { form: 'rect', color: '#fff5ea', intensity: 15, position: [-6.4, 3.2, -6.6], scale: [1.2, 11], profile: 'strip', feather: 0.38, falloff: 0.5 },
    { form: 'rect', color: '#dceaff', intensity: 12.5, position: [6.5, 3.0, -6.4], scale: [1.2, 11], profile: 'strip', feather: 0.4, falloff: 0.5 },
  ],

  // 暗调轮廓：单侧重劈光（studio_11）+ 顶部暖光池（fabric_49/gallery_31）+ 冷后缘光剑 + 极弱正补与深黑旗吞杂光
  'studio-dark': [
    { form: 'rect', color: '#aebdd8', intensity: 0.35, position: [0, 2.5, 9.5], scale: [7, 5], profile: 'box', feather: 0.9, falloff: 0.45 },
    { form: 'rect', color: '#030407', intensity: 1, opacity: 0.97, position: [-6.8, 1.2, 5.5], scale: [4.5, 12], profile: 'flag', feather: 0.22 },
    { form: 'rect', color: '#030407', intensity: 1, opacity: 0.97, position: [7.6, 1.2, 4.5], scale: [5, 12], profile: 'flag', feather: 0.22 },
    { form: 'rect', color: '#fff1de', intensity: 18, position: [-8.6, 3.6, 1.8], scale: [2.6, 11], profile: 'strip', feather: 0.32, falloff: 0.55 },
    { form: 'circle', color: '#ffdfae', intensity: 12, position: [-3.2, 8.8, 2.2], scale: 4.2, profile: 'radial', feather: 0.7, falloff: 0.65 },
    { form: 'rect', color: '#eef4ff', intensity: 9, position: [0.5, 8.6, -1.2], scale: [7, 1.1], profile: 'strip', feather: 0.4, falloff: 0.6 },
    { form: 'rect', color: '#ffffff', intensity: 26, position: [-6.2, 2.8, -6.4], scale: [1.0, 12], profile: 'strip', feather: 0.3, falloff: 0.45 },
    { form: 'rect', color: '#cfe2ff', intensity: 20, position: [6.4, 2.6, -6.0], scale: [1.05, 11], profile: 'strip', feather: 0.32, falloff: 0.45 },
  ],

  // 美术馆天窗：暖橡木地板反弹（gallery_24）+ 左侧 3 扇竖高窗 + 2×3 低羽化天窗格（留棂距）+ 柔和后顶轮廓
  'gallery-daylight': [
    { form: 'rect', color: '#e6c699', intensity: 1.9, position: [0, -7, 1], scale: [16, 16], profile: 'box', feather: 0.75, falloff: 0.3 },
    { form: 'rect', color: '#ffe7c8', intensity: 2.0, position: [9, 3.2, 0.5], scale: [6, 10], profile: 'box', feather: 0.8, falloff: 0.4 },
    { form: 'rect', color: '#3a3d44', intensity: 1, opacity: 0.32, position: [5.6, -0.6, 7.4], scale: [3, 6], profile: 'flag', feather: 0.5 },
    { form: 'rect', color: '#e8f3ff', intensity: 9.5, position: [-8.8, 4.6, -3.1], scale: [2.5, 8.2], profile: 'box', feather: 0.18, falloff: 0.22 },
    { form: 'rect', color: '#e8f3ff', intensity: 9.5, position: [-8.8, 4.6, 0], scale: [2.5, 8.2], profile: 'box', feather: 0.18, falloff: 0.22 },
    { form: 'rect', color: '#e8f3ff', intensity: 9.5, position: [-8.8, 4.6, 3.1], scale: [2.5, 8.2], profile: 'box', feather: 0.18, falloff: 0.22 },
    { form: 'rect', color: '#f2f8ff', intensity: 7.2, position: [-3.4, 9.2, -2.2], scale: [2.4, 3.0], profile: 'box', feather: 0.2, falloff: 0.22 },
    { form: 'rect', color: '#f2f8ff', intensity: 7.2, position: [0, 9.4, -2.2], scale: [2.4, 3.0], profile: 'box', feather: 0.2, falloff: 0.22 },
    { form: 'rect', color: '#f2f8ff', intensity: 7.2, position: [3.4, 9.2, -2.2], scale: [2.4, 3.0], profile: 'box', feather: 0.2, falloff: 0.22 },
    { form: 'rect', color: '#f5faff', intensity: 8.0, position: [-3.4, 9.2, 2.2], scale: [2.4, 3.0], profile: 'box', feather: 0.2, falloff: 0.22 },
    { form: 'rect', color: '#f5faff', intensity: 8.0, position: [0, 9.4, 2.2], scale: [2.4, 3.0], profile: 'box', feather: 0.2, falloff: 0.22 },
    { form: 'rect', color: '#f5faff', intensity: 8.0, position: [3.4, 9.2, 2.2], scale: [2.4, 3.0], profile: 'box', feather: 0.2, falloff: 0.22 },
    { form: 'rect', color: '#ffffff', intensity: 5.5, position: [0, 6.5, -8], scale: [9, 2], profile: 'strip', feather: 0.5, falloff: 0.4 },
  ],

  // 日落暖阳：深青蓝天空补（studio_09 冷暖对撞）+ 暖陶土反弹 → 冷暗旗 → 琥珀低日轮与地平光带 → 暖/冷后缘条光
  'golden-hour': [
    { form: 'rect', color: '#5b95c9', intensity: 2.4, position: [5.5, 8, 2.5], scale: [14, 10], profile: 'box', feather: 0.85, falloff: 0.35 },
    { form: 'rect', color: '#c47a48', intensity: 2.2, position: [0, -6, 1], scale: [16, 16], profile: 'box', feather: 0.8, falloff: 0.3 },
    { form: 'rect', color: '#101b28', intensity: 1, opacity: 0.78, position: [6.4, 0.4, 6.6], scale: [3.0, 7], profile: 'flag', feather: 0.4 },
    { form: 'rect', color: '#ff8c34', intensity: 7.0, position: [-2, 0.9, -8.8], scale: [18, 2.4], profile: 'strip', feather: 0.6, falloff: 0.3 },
    { form: 'circle', color: '#ffa23d', intensity: 28, position: [-8.8, 2.3, 2.8], scale: 4.8, profile: 'radial', feather: 0.62, falloff: 0.42 },
    { form: 'rect', color: '#ffbe6e', intensity: 15, position: [-6.5, 3.0, -6.5], scale: [1.5, 10], profile: 'strip', feather: 0.4, falloff: 0.5 },
    { form: 'rect', color: '#7db8e8', intensity: 11, position: [8, 3.5, -3.5], scale: [1.8, 10], profile: 'strip', feather: 0.44, falloff: 0.5 },
  ],

  // 赛博霓虹：宽饱和外晕 → 隔色黑旗 → 白热灯芯双层管（不被黑旗压暗）→ 背缘灯管 → 极弱冷紫眼神光
  'neon-night': [
    { form: 'rect', color: '#7a5cff', intensity: 1.8, position: [0, 8.5, 1], scale: [9, 5], profile: 'box', feather: 0.85, falloff: 0.45 },
    { form: 'rect', color: '#ff1e9a', intensity: 7.5, position: [-7.2, 2.2, 2], scale: [3.6, 12], profile: 'strip', feather: 0.65, falloff: 0.3 },
    { form: 'rect', color: '#12e2ff', intensity: 7.5, position: [7.2, 2.0, 2], scale: [3.6, 12], profile: 'strip', feather: 0.65, falloff: 0.3 },
    { form: 'rect', color: '#050210', intensity: 1, opacity: 0.9, position: [-3.5, 0.8, 5.8], scale: [2.0, 9], profile: 'flag', feather: 0.32 },
    { form: 'rect', color: '#050210', intensity: 1, opacity: 0.9, position: [3.5, 0.8, 5.8], scale: [2.0, 9], profile: 'flag', feather: 0.32 },
    { form: 'rect', color: '#ff5cba', intensity: 22, position: [-7.0, 2.2, 2.1], scale: [1.2, 11.5], profile: 'strip', feather: 0.32, falloff: 0.4 },
    { form: 'rect', color: '#ffd6ee', intensity: 18, position: [-7.0, 2.2, 2.15], scale: [0.42, 10], profile: 'strip', feather: 0.45, falloff: 0.4 },
    { form: 'rect', color: '#5ceeff', intensity: 22, position: [7.0, 2.0, 2.1], scale: [1.2, 11.5], profile: 'strip', feather: 0.32, falloff: 0.4 },
    { form: 'rect', color: '#dcffff', intensity: 18, position: [7.0, 2.0, 2.15], scale: [0.42, 10], profile: 'strip', feather: 0.45, falloff: 0.4 },
    { form: 'rect', color: '#ff2ea6', intensity: 15, position: [-5.5, 3.2, -6], scale: [1.0, 10], profile: 'strip', feather: 0.38, falloff: 0.5 },
    { form: 'rect', color: '#22e6ff', intensity: 14, position: [5.8, 3.0, -6], scale: [1.0, 10], profile: 'strip', feather: 0.38, falloff: 0.5 },
    { form: 'circle', color: '#7d8cff', intensity: 0.32, position: [0, 2, 10], scale: 6, profile: 'radial', feather: 0.85, falloff: 0.4 },
  ],

  // 工业 Loft（窗边日光载体）：暖木/水泥地反弹 + 冷蓝天光 → 右侧黑旗压暗 → 左侧 2×3 暖日光窗格（棂距清晰）→ 斜射暖光条与冷天窗补
  'concrete-loft': [
    { form: 'rect', color: '#c99a6c', intensity: 2.6, position: [0, -6, 0], scale: [16, 16], profile: 'box', feather: 0.72, falloff: 0.35 },
    { form: 'rect', color: '#a9cdf0', intensity: 2.2, position: [4, 8.5, 3], scale: [11, 9], profile: 'box', feather: 0.85, falloff: 0.35 },
    { form: 'rect', color: '#11151b', intensity: 1, opacity: 0.92, position: [8.0, 2, 1.5], scale: [6, 12], profile: 'flag', feather: 0.38 },
    { form: 'rect', color: '#ffeac8', intensity: 13.5, position: [-8.2, 4.9, -2.6], scale: [2.25, 2.2], profile: 'box', feather: 0.16, falloff: 0.2 },
    { form: 'rect', color: '#ffeac8', intensity: 13.5, position: [-8.2, 4.9, 0], scale: [2.25, 2.2], profile: 'box', feather: 0.16, falloff: 0.2 },
    { form: 'rect', color: '#ffeac8', intensity: 13.5, position: [-8.2, 4.9, 2.6], scale: [2.25, 2.2], profile: 'box', feather: 0.16, falloff: 0.2 },
    { form: 'rect', color: '#ffe4bc', intensity: 11.5, position: [-8.2, 2.1, -2.6], scale: [2.25, 2.2], profile: 'box', feather: 0.16, falloff: 0.2 },
    { form: 'rect', color: '#ffe4bc', intensity: 11.5, position: [-8.2, 2.1, 0], scale: [2.25, 2.2], profile: 'box', feather: 0.16, falloff: 0.2 },
    { form: 'rect', color: '#ffe4bc', intensity: 11.5, position: [-8.2, 2.1, 2.6], scale: [2.25, 2.2], profile: 'box', feather: 0.16, falloff: 0.2 },
    { form: 'rect', color: '#ffd89a', intensity: 16, position: [-7.8, 3.2, 4.2], scale: [1.6, 10], profile: 'strip', feather: 0.42, falloff: 0.45 },
    { form: 'rect', color: '#cde6ff', intensity: 8.5, position: [3.5, 6.2, -7.5], scale: [4, 5], profile: 'box', feather: 0.45, falloff: 0.4 },
  ],

  // 陶土白棚（丝绸柔光式高调包裹）：无深黑旗——左右大柔光 + 底部白反光板 + 顶面大圆柔光 + 左前暖白主光 + 后顶柔光轮廓
  'clay-white': [
    { form: 'rect', color: '#eef4ff', intensity: 3.4, position: [8.2, 3.8, 4.2], scale: [9, 10], profile: 'box', feather: 0.82, falloff: 0.32 },
    { form: 'rect', color: '#fff6ea', intensity: 4.2, position: [-8.0, 4.2, 4.8], scale: [9.5, 10], profile: 'box', feather: 0.82, falloff: 0.36 },
    { form: 'rect', color: '#fbf8f2', intensity: 2.4, position: [0, -6.5, 3], scale: [14, 10], profile: 'box', feather: 0.85, falloff: 0.2 },
    { form: 'circle', color: '#ffffff', intensity: 6.0, position: [0, 9.2, 1], scale: 14, profile: 'radial', feather: 0.7, falloff: 0.42 },
    { form: 'rect', color: '#fff9f0', intensity: 5.6, position: [-5.5, 6.2, 7.0], scale: [7.5, 7.5], profile: 'box', feather: 0.72, falloff: 0.45 },
    { form: 'rect', color: '#ffffff', intensity: 6.2, position: [0, 6.5, -7.5], scale: [11, 2.4], profile: 'strip', feather: 0.65, falloff: 0.4 },
  ],

  // 日落沙丘/暮色：灰粉玫瑰天光 + 赤陶沙地反弹 → 柔紫灰轻旗 → 左紫罗兰冷补 → 右低珊瑚日轮 → 后缘暖桃轮廓
  'sunset-dune': [
    { form: 'rect', color: '#f2c6cf', intensity: 2.8, position: [0, 8, -1], scale: [15, 12], profile: 'box', feather: 0.86, falloff: 0.38 },
    { form: 'rect', color: '#c98e68', intensity: 2.8, position: [0, -6, 0], scale: [16, 16], profile: 'box', feather: 0.8, falloff: 0.3 },
    { form: 'rect', color: '#5e4450', intensity: 1, opacity: 0.42, position: [-5.8, 0.6, 6.8], scale: [3, 8], profile: 'flag', feather: 0.58 },
    { form: 'rect', color: '#b8bce8', intensity: 2.8, position: [-8, 3.2, 4.5], scale: [6, 10], profile: 'box', feather: 0.7, falloff: 0.4 },
    { form: 'circle', color: '#ff9e86', intensity: 18, position: [7.8, 2.5, -3.8], scale: 6.8, profile: 'radial', feather: 0.68, falloff: 0.4 },
    { form: 'rect', color: '#ffd2bd', intensity: 10, position: [-6.2, 3.0, -6.2], scale: [1.8, 10], profile: 'strip', feather: 0.42, falloff: 0.5 },
  ],
};

/** 无缝影棚天穹底色：压暗地面/侧向底光以承接高光对比，配背墙柔光池形成商业摄影背景纵深 */
export const HDRI_CYC: Record<HdriPresetId, StudioCycSpec> = {
  'studio-soft': {
    zenith: '#e6ebf2', horizon: '#b2b6be', nadir: '#6e6a64', intensity: 0.66,
    glowColor: '#fff1dc', glowStrength: 0.5, glowDir: [-0.3, 0.2, -1], glowSharpness: 6, azimuth: 0.14,
  },
  'studio-dark': {
    zenith: '#0e1320', horizon: '#090c14', nadir: '#040509', intensity: 0.45,
    glowColor: '#3a547e', glowStrength: 0.28, glowDir: [-0.35, 0.14, -1], glowSharpness: 5, azimuth: 0.14,
  },
  'gallery-daylight': {
    zenith: '#d6e3f2', horizon: '#e4e5e1', nadir: '#b39b7a', intensity: 0.78,
    glowColor: '#fff5e6', glowStrength: 0.45, glowDir: [-0.35, 0.3, -1], glowSharpness: 4, azimuth: 0.12,
  },
  'golden-hour': {
    zenith: '#3f74a8', horizon: '#f29a52', nadir: '#6b3f28', intensity: 0.76,
    glowColor: '#ff9440', glowStrength: 0.88, glowDir: [-0.65, 0.1, -0.75], glowSharpness: 5, azimuth: 0.16,
  },
  'neon-night': {
    zenith: '#130a29', horizon: '#1b0d33', nadir: '#080412', intensity: 0.6,
    glowColor: '#6228f5', glowStrength: 0.6, glowDir: [0, 0.15, -1], glowSharpness: 4.5, azimuth: 0.1,
  },
  'concrete-loft': {
    zenith: '#8fa6bd', horizon: '#77808b', nadir: '#8a6a4e', intensity: 0.62,
    glowColor: '#ffe2b5', glowStrength: 0.55, glowDir: [-0.72, 0.24, -0.65], glowSharpness: 5, azimuth: 0.16,
  },
  'clay-white': {
    zenith: '#ffffff', horizon: '#f3efe8', nadir: '#d8d1c5', intensity: 0.82,
    glowColor: '#fff9ef', glowStrength: 0.42, glowDir: [-0.2, 0.25, -1], glowSharpness: 4, azimuth: 0.1,
  },
  'sunset-dune': {
    zenith: '#e6b6c6', horizon: '#eda892', nadir: '#b0805e', intensity: 0.74,
    glowColor: '#ffc4ab', glowStrength: 0.68, glowDir: [0.5, 0.12, -0.85], glowSharpness: 5, azimuth: -0.14,
  },
};

/** 直接补光：主补光比按场景分级（白棚约 2:1、画廊约 3.5:1、柔光棚约 4:1、工业窗光约 6:1），轮廓光与色温对撞分离剪影 */
export const HDRI_DIRECT: Record<HdriPresetId, StudioDirectSpec> = {
  'studio-soft': {
    key: { color: '#fff2e0', intensity: 1.2, position: [-40, 58, 44] },
    fill: { color: '#e0ebff', intensity: 0.3, position: [46, 22, 36] },
    rimA: { color: '#ffffff', intensity: 1.05, position: [-38, 36, -48] },
    rimB: { color: '#e6f0ff', intensity: 0.85, position: [40, 34, -46] },
    castKeyShadow: true,
  },
  'studio-dark': {
    key: { color: '#ffe8cc', intensity: 0.32, position: [-58, 34, 26] },
    fill: { color: '#aebfde', intensity: 0.04, position: [40, 22, 36] },
    rimA: { color: '#ffffff', intensity: 1.8, position: [-38, 34, -44] },
    rimB: { color: '#cfe0ff', intensity: 1.4, position: [38, 32, -42] },
    castKeyShadow: true,
  },
  'gallery-daylight': {
    key: { color: '#fff4e4', intensity: 1.1, position: [-52, 62, 20] },
    fill: { color: '#e3efff', intensity: 0.3, position: [48, 26, 38] },
    rimA: { color: '#ffffff', intensity: 0.78, position: [-30, 38, -46] },
    rimB: { color: '#e6f1ff', intensity: 0.62, position: [34, 38, -44] },
    castKeyShadow: true,
  },
  'golden-hour': {
    key: { color: '#ffa858', intensity: 1.55, position: [-62, 20, 28] },
    fill: { color: '#5b95c9', intensity: 0.26, position: [48, 34, 36] },
    rimA: { color: '#ffc46e', intensity: 1.3, position: [-42, 26, -42] },
    rimB: { color: '#7db8e8', intensity: 0.85, position: [44, 28, -38] },
    castKeyShadow: true,
  },
  'neon-night': {
    key: { color: '#ff2ea6', intensity: 0.85, position: [-42, 26, 28] },
    fill: { color: '#1ee6ff', intensity: 0.8, position: [42, 24, 28] },
    rimA: { color: '#ff1e9a', intensity: 1.5, position: [-36, 28, -44] },
    rimB: { color: '#12e2ff', intensity: 1.5, position: [36, 28, -44] },
    castKeyShadow: false,
  },
  'concrete-loft': {
    key: { color: '#ffe4b8', intensity: 1.55, position: [-64, 38, 24] },
    fill: { color: '#9ec8f0', intensity: 0.24, position: [44, 24, 34] },
    rimA: { color: '#d4e9ff', intensity: 0.85, position: [-38, 36, -42] },
    rimB: { color: '#ffcf96', intensity: 0.35, position: [42, 24, -38] },
    castKeyShadow: true,
  },
  'clay-white': {
    key: { color: '#fffaf2', intensity: 0.85, position: [-24, 70, 48] },
    fill: { color: '#f2f6ff', intensity: 0.42, position: [42, 30, 38] },
    rimA: { color: '#ffffff', intensity: 0.5, position: [-32, 42, -44] },
    rimB: { color: '#ffffff', intensity: 0.4, position: [34, 38, -40] },
    castKeyShadow: false,
  },
  'sunset-dune': {
    key: { color: '#ffb196', intensity: 1.12, position: [50, 28, 18] },
    fill: { color: '#c2c4f2', intensity: 0.34, position: [-44, 30, 36] },
    rimA: { color: '#ffa68e', intensity: 1.35, position: [38, 26, -44] },
    rimB: { color: '#ffd6c4', intensity: 0.85, position: [-36, 32, -40] },
    castKeyShadow: true,
  },
};

export { HdriEnvironment, type HdriEnvironmentProps } from './HdriEnvironment';
