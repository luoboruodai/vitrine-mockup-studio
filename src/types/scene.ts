/**
 * Vitrine · 范样橱窗 Mockup Studio — 全局场景数据契约（主控独占，子席位只读）
 *
 * 世界单位：厘米（cm）。例如手机高度约 15cm，展台高度 60cm。
 * 旋转单位：度（degree），仅在序列化/UI 层使用；Three.js 内部转弧度。
 */

import type React from 'react';

// ───────────────────────── 基础数学 ─────────────────────────
export type Vec3 = [number, number, number];

export interface Transform {
  position: Vec3;
  /** 欧拉角，单位：度 */
  rotation: Vec3;
  scale: Vec3;
}

// ───────────────────────── 素材媒体 ─────────────────────────
export type MediaKind = 'image' | 'video';
export type MediaFit = 'cover' | 'contain' | 'stretch';

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  /** data: URL 或本地 file:// / blob: URL，保证 Electron 与浏览器都可用 */
  url: string;
  width: number;
  height: number;
  /** 视频时长（秒），图片为 undefined */
  duration?: number;
  sizeBytes?: number;
}

export interface MediaPlacement {
  assetId: string | null;
  fit: MediaFit;
  /** UV 偏移（-1..1） */
  offsetX: number;
  offsetY: number;
  /** UV 缩放（0.2..4） */
  zoom: number;
  /** UV 旋转（度） */
  rotation: number;
  /** 圆角（0..0.5，相对短边） */
  cornerRadius: number;
  /** 不透明度 0..1 */
  opacity: number;
}

// ───────────────────────── 样机模型契约 ─────────────────────────
export type MockupCategory =
  | 'device'      // 手机 / 平板 / 笔记本 / 手表 / 显示器
  | 'print'       // 海报 / 书 / 杂志 / 名片 / 黑胶 / 广告牌 / 画框 / 手提袋
  | 'packaging'   // 瓶 / 滴管 / 面霜罐 / 软管 / 易拉罐 / 纸盒 / 自立袋
  | 'apparel'     // 卫衣 / T恤 / 棒球帽 / 吊牌
  | 'set';        // 场景道具：展台 / 拱门 / 沙丘 / 画廊墙 / 石阶

/**
 * 声明式参数描述：Inspector 面板据此自动生成控件，
 * 模型席位无需写任何 UI 代码。
 */
export type ParamSpec =
  | {
      key: string;
      label: string;
      type: 'color';
      default: string;
      group?: string;
    }
  | {
      key: string;
      label: string;
      type: 'slider';
      default: number;
      min: number;
      max: number;
      step?: number;
      unit?: string;
      group?: string;
    }
  | {
      key: string;
      label: string;
      type: 'toggle';
      default: boolean;
      group?: string;
    }
  | {
      key: string;
      label: string;
      type: 'select';
      default: string;
      options: { value: string; label: string }[];
      group?: string;
    }
  | {
      key: string;
      label: string;
      type: 'text';
      default: string;
      placeholder?: string;
      group?: string;
    };

export interface MediaSlotSpec {
  id: string;
  label: string;
  accept: 'image' | 'video' | 'both';
  /** 推荐宽高比 w/h，例如 9/19.5 */
  aspect: number;
  /** 该贴图区域是否默认自发光（屏幕类为 true） */
  emissive?: boolean;
  /** 贴图表面粗糙度 0..1，默认 0.25 */
  roughness?: number;
}

export type ParamValue = string | number | boolean;
export type ParamBag = Record<string, ParamValue>;

export interface ModelRenderProps {
  /** 当前对象实例 */
  object: SceneObject;
  /** 已解析的参数（缺失项已用 ParamSpec.default 补齐） */
  params: ParamBag;
  /** 槽位 id → 贴图信息（未放置素材时 texture 为 null） */
  slots: Record<string, ResolvedSlot>;
  /** 是否处于动画播放中（模型可据此跳过昂贵计算） */
  playing: boolean;
}

export interface ResolvedSlot {
  spec: MediaSlotSpec;
  placement: MediaPlacement;
  asset: MediaAsset | null;
  /** 由 media 席位提供的 THREE.Texture（image 或 video），未就绪为 null */
  texture: unknown | null;
}

export interface ModelDefinition {
  id: string;
  name: string;
  nameZh: string;
  category: MockupCategory;
  /** 用于搜索与筛选的标签 */
  tags: string[];
  /** 一句话描述，显示在样机库卡片上 */
  blurb: string;
  /** 该模型的默认摆放（相对原点） */
  defaultTransform: Transform;
  /** 相机推荐取景距离（cm），用于"聚焦到对象" */
  focusDistance: number;
  slots: MediaSlotSpec[];
  params: ParamSpec[];
  /** 渲染该模型的 React Three Fiber 组件 */
  Component: React.ComponentType<ModelRenderProps>;
}

// ───────────────────────── 场景对象 ─────────────────────────
export interface SceneObject {
  id: string;
  modelId: string;
  name: string;
  transform: Transform;
  params: ParamBag;
  /** 槽位 id → 素材摆放 */
  media: Record<string, MediaPlacement>;
  visible: boolean;
  locked: boolean;
}

// ───────────────────────── 文字图层（Vitrine · 范样橱窗排版） ─────────────────────────
export type TextAlign = 'left' | 'center' | 'right';

export interface TextLayer {
  id: string;
  name: string;
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  letterSpacing: number;
  lineHeight: number;
  color: string;
  align: TextAlign;
  /** 相对画布归一化坐标 0..1 */
  x: number;
  y: number;
  /** 旋转（度） */
  rotation: number;
  opacity: number;
  /** 描边 / 底衬，用于海报与杂志风 */
  strokeColor: string;
  strokeWidth: number;
  backdropColor: string;
  backdropOpacity: number;
  backdropPadding: number;
  uppercase: boolean;
  visible: boolean;
  locked: boolean;
}

// ───────────────────────── 环境 / 背景 / 舞台 ─────────────────────────
export type HdriPresetId =
  | 'studio-soft'
  | 'studio-dark'
  | 'gallery-daylight'
  | 'golden-hour'
  | 'neon-night'
  | 'concrete-loft'
  | 'clay-white'
  | 'sunset-dune';

export interface EnvironmentState {
  preset: HdriPresetId;
  intensity: number;
  rotation: number;
  showAsBackground: boolean;
  backgroundBlur: number;
  customHdriUrl: string | null;
}

export type BackdropMode = 'color' | 'gradient' | 'image' | 'transparent';
export type GradientType = 'linear' | 'radial';

export interface GradientStop {
  id: string;
  color: string;
  /** 0..1 */
  position: number;
}

export interface BackdropState {
  mode: BackdropMode;
  color: string;
  gradientType: GradientType;
  gradientAngle: number;
  gradientStops: GradientStop[];
  imageAssetId: string | null;
  blur: number;
  opacity: number;
  /** 暗角强度 0..1 */
  vignette: number;
  /** 胶片颗粒 0..1 */
  grain: number;
}

export type FloorMode = 'none' | 'shadow' | 'reflective' | 'clay';

export interface StageState {
  floor: FloorMode;
  floorY: number;
  shadowOpacity: number;
  shadowBlur: number;
  reflectionStrength: number;
  reflectionRoughness: number;
  floorColor: string;
}

// ───────────────────────── 相机 ─────────────────────────
export interface CameraState {
  /** 等效全画幅焦距（mm），决定 FOV */
  focalLength: number;
  position: Vec3;
  target: Vec3;
  dofEnabled: boolean;
  focusDistance: number;
  /** 光圈值，越小虚化越强 */
  aperture: number;
  bokehScale: number;
  /** 相机环绕自动旋转速度（度/秒），0 为关闭 */
  autoRotateSpeed: number;
}

// ───────────────────────── 后期 ─────────────────────────
export interface PostState {
  bloom: number;
  bloomThreshold: number;
  chromaticAberration: number;
  exposure: number;
  contrast: number;
  saturation: number;
}

// ───────────────────────── 动画时间轴 ─────────────────────────
export type EasingId =
  | 'linear'
  | 'easeInOut'
  | 'easeOut'
  | 'easeIn'
  | 'expoOut'
  | 'expoInOut'
  | 'backOut'
  | 'anticipate'
  | 'overshoot'
  | 'bouncy'
  | 'smoothStep';

/** 可打关键帧的属性路径，例如 "camera.position" / "obj:<id>.transform.rotation" */
export type AnimatablePath =
  | 'camera.position'
  | 'camera.target'
  | 'camera.focalLength'
  | `obj:${string}.transform.position`
  | `obj:${string}.transform.rotation`
  | `obj:${string}.transform.scale`
  | `text:${string}.x`
  | `text:${string}.y`
  | `text:${string}.opacity`
  | `text:${string}.rotation`
  | 'env.rotation'
  | 'backdrop.opacity';

export interface Keyframe {
  id: string;
  /** 秒 */
  time: number;
  /** number 或 Vec3 */
  value: number | Vec3;
  easing: EasingId;
}

export interface KeyframeTrack {
  id: string;
  path: AnimatablePath;
  label: string;
  keyframes: Keyframe[];
}

export interface TimelineState {
  duration: number;
  fps: number;
  playing: boolean;
  loop: boolean;
  autoKeyframe: boolean;
  tracks: KeyframeTrack[];
  /** 简易两点动画（SuperOPC 风格的"设为起始/设为结束"） */
  simple: {
    enabled: boolean;
    easing: EasingId;
    startCamera: Pick<CameraState, 'position' | 'target' | 'focalLength'> | null;
    endCamera: Pick<CameraState, 'position' | 'target' | 'focalLength'> | null;
    startPoses: Record<string, Transform>;
    endPoses: Record<string, Transform>;
  };
}

// ───────────────────────── 画布与导出 ─────────────────────────
export type AspectPresetId = 'auto' | '16:9' | '9:16' | '1:1' | '4:5' | '3:4' | '21:9' | '4:3';
export type QualityPresetId = 'draft' | 'hd' | 'ultra';

export type ImageFormat = 'png' | 'jpeg' | 'webp';
export type VideoFormat = 'mp4' | 'webm' | 'gif';

export interface ExportSettings {
  kind: 'image' | 'video';
  imageFormat: ImageFormat;
  videoFormat: VideoFormat;
  /** 长边像素 */
  longEdge: number;
  fps: number;
  /** 0..1，用于 jpeg/webp/mp4 */
  quality: number;
  transparent: boolean;
  fileName: string;
}

// ───────────────────────── 项目与预设 ─────────────────────────
export interface SceneSnapshot {
  objects: SceneObject[];
  textLayers: TextLayer[];
  environment: EnvironmentState;
  backdrop: BackdropState;
  stage: StageState;
  camera: CameraState;
  post: PostState;
  aspect: AspectPresetId;
}

export interface ScenePreset {
  id: string;
  name: string;
  nameZh: string;
  category: 'static' | 'animated';
  official: boolean;
  /** 缩略图 data URL 或渐变 CSS 字符串 */
  thumbnail: string;
  tags: string[];
  snapshot: SceneSnapshot;
  timeline?: Partial<TimelineState>;
}

export interface ProjectDocument {
  version: 1;
  name: string;
  updatedAt: string;
  quality: QualityPresetId;
  scene: SceneSnapshot;
  timeline: TimelineState;
  export: ExportSettings;
  assets: MediaAsset[];
}

// ───────────────────────── Electron IPC 桥 ─────────────────────────
export interface SaveFileOptions {
  defaultPath: string;
  filters: { name: string; extensions: string[] }[];
  /** base64 或 Uint8Array 经 IPC 传输 */
  dataBase64: string;
}

export interface VitrineBridge {
  platform: 'darwin' | 'win32' | 'linux';
  isElectron: true;
  saveFile(opts: SaveFileOptions): Promise<{ canceled: boolean; filePath?: string }>;
  openMediaFiles(): Promise<{ canceled: boolean; files: { name: string; path: string; size: number }[] }>;
  readFileAsDataUrl(filePath: string): Promise<string>;
  saveProject(json: string, suggestedName: string): Promise<{ canceled: boolean; filePath?: string }>;
  openProject(): Promise<{ canceled: boolean; filePath?: string; json?: string }>;
  revealInFolder(filePath: string): Promise<void>;
  getAppInfo(): Promise<{ version: string; platform: string; arch: string }>;
  /** 订阅主进程菜单/快捷键动作，返回取消订阅函数 */
  onMenuAction(cb: (action: string) => void): () => void;
  /** 不弹保存框直接写盘（CLI 批量无头渲染用） */
  saveFileSilent(opts: { filePath: string; dataBase64: string }): Promise<{ filePath: string; bytesWritten: number }>;
}

declare global {
  interface Window {
    vitrine?: VitrineBridge;
  }
}
