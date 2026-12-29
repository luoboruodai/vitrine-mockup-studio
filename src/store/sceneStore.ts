/**
 * 全局场景状态仓库（主控独占，子席位只读；需要新 action 请在汇报中提出）
 */

import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import type {
  AspectPresetId,
  BackdropState,
  CameraState,
  EnvironmentState,
  ExportSettings,
  KeyframeTrack,
  MediaAsset,
  MediaPlacement,
  MediaSlotSpec,
  ModelDefinition,
  ParamBag,
  ParamValue,
  PostState,
  ProjectDocument,
  QualityPresetId,
  SceneObject,
  ScenePreset,
  SceneSnapshot,
  StageState,
  TextLayer,
  TimelineState,
  Transform,
  Vec3,
} from '@/types/scene';
import { defaultParamsFor, getModel } from '@/three/registry';

export type SidebarTab = 'mockups' | 'presets' | 'layers' | 'assets';
export type InspectorTab = 'object' | 'scene' | 'text';
export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
}

/**
 * GPU 纹理缓存清理回调口（主控在 main.tsx 注入 @/three/media 的实现）。
 * 之所以用注册口而非直接 import：textureCache.ts 已依赖本 store，直接互引会形成循环依赖。
 */
export interface MediaCacheCleanup {
  evict?: (assetId: string) => void;
  clearAll?: () => void;
}

let mediaCacheCleanup: MediaCacheCleanup = {};

export function registerMediaCacheCleanup(hooks: MediaCacheCleanup): void {
  mediaCacheCleanup = hooks;
}

/**
 * 离散操作前的历史检查点回调口（与 registerMediaCacheCleanup 同模式，避免反向 import history.ts 形成循环依赖）。
 * 主控在 history.ts 启动时注入 `registerHistoryCheckpoint(commitPending)` 后，
 * 切换样机/排版/显式添加会先落盘之前的连续拖拽合并步，自身严格独占一步撤销；未注入时为无操作。
 */
let historyCheckpoint: (() => void) | null = null;

export function registerHistoryCheckpoint(fn: (() => void) | null): void {
  historyCheckpoint = fn;
}

/** 多样机一键排版布局：并排 / 错落 / 扇形 */
export type ArrangeLayout = 'row' | 'cascade' | 'fan';

/** 场景陈设（set-* / category === 'set'）判定 */
export function isSetModelId(modelId: string): boolean {
  return getModel(modelId)?.category === 'set' || modelId.startsWith('set-');
}

export function isSetObject(obj: Pick<SceneObject, 'modelId'>): boolean {
  return isSetModelId(obj.modelId);
}

let seq = 0;
export const uid = (prefix = 'id'): string =>
  `${prefix}_${Date.now().toString(36)}_${(seq++).toString(36)}`;

export const defaultPlacement = (assetId: string | null = null): MediaPlacement => ({
  assetId,
  fit: 'cover',
  offsetX: 0,
  offsetY: 0,
  zoom: 1,
  rotation: 0,
  cornerRadius: 0,
  opacity: 1,
});

const DEFAULT_CAMERA: CameraState = {
  focalLength: 50,
  position: [0, 18, 62],
  target: [0, 12, 0],
  dofEnabled: false,
  focusDistance: 62,
  aperture: 2.8,
  bokehScale: 2.5,
  autoRotateSpeed: 0,
};

const DEFAULT_ENV: EnvironmentState = {
  preset: 'studio-dark',
  intensity: 1,
  rotation: 0,
  showAsBackground: false,
  backgroundBlur: 0.35,
  customHdriUrl: null,
};

const DEFAULT_BACKDROP: BackdropState = {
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
};

const DEFAULT_STAGE: StageState = {
  floor: 'shadow',
  floorY: 0,
  shadowOpacity: 0.55,
  shadowBlur: 2.6,
  reflectionStrength: 0.35,
  reflectionRoughness: 0.35,
  floorColor: '#141418',
};

const DEFAULT_POST: PostState = {
  bloom: 0.22,
  bloomThreshold: 0.85,
  chromaticAberration: 0,
  exposure: 1,
  contrast: 1,
  saturation: 1,
};

const DEFAULT_TIMELINE: TimelineState = {
  duration: 3,
  fps: 30,
  playing: false,
  loop: true,
  autoKeyframe: false,
  tracks: [],
  simple: {
    enabled: true,
    easing: 'expoInOut',
    startCamera: null,
    endCamera: null,
    startPoses: {},
    endPoses: {},
  },
};

const DEFAULT_EXPORT: ExportSettings = {
  kind: 'image',
  imageFormat: 'png',
  videoFormat: 'mp4',
  longEdge: 2160,
  fps: 30,
  quality: 0.92,
  transparent: false,
  fileName: 'artfan-mockup',
};

export interface SceneStoreState {
  projectName: string;
  quality: QualityPresetId;
  aspect: AspectPresetId;

  objects: SceneObject[];
  textLayers: TextLayer[];
  assets: MediaAsset[];

  environment: EnvironmentState;
  backdrop: BackdropState;
  stage: StageState;
  camera: CameraState;
  post: PostState;
  timeline: TimelineState;
  exportSettings: ExportSettings;

  /** 播放头（秒），由渲染循环高频写入 */
  playhead: number;
  /** 导出进行中标志，导出时冻结交互并切到离屏分辨率 */
  exporting: boolean;
  exportProgress: number;

  // ── UI 状态 ──
  selectedObjectId: string | null;
  selectedTextId: string | null;
  sidebarOpen: boolean;
  sidebarTab: SidebarTab;
  inspectorOpen: boolean;
  inspectorTab: InspectorTab;
  exportDialogOpen: boolean;
  timelineExpanded: boolean;
  hudHidden: boolean;
  /** 构图辅助线开关（非持久化、不进历史），供画布叠加层读取 */
  showGuides: boolean;
  mockupSearch: string;
  mockupCategory: string;
  toasts: ToastItem[];
  userPresets: ScenePreset[];

  // ── Actions ──
  setProjectName(name: string): void;
  setQuality(q: QualityPresetId): void;
  setAspect(a: AspectPresetId): void;

  addObject(modelId: string, overrides?: Partial<SceneObject>): string;
  removeObject(id: string): void;
  duplicateObject(id: string): string | null;
  selectObject(id: string | null): void;
  updateObjectTransform(id: string, patch: Partial<Transform>): void;
  setObjectParam(id: string, key: string, value: ParamValue): void;
  setObjectParams(id: string, params: ParamBag): void;
  assignMedia(objectId: string, slotId: string, assetId: string | null): void;
  updatePlacement(objectId: string, slotId: string, patch: Partial<MediaPlacement>): void;
  toggleObjectVisible(id: string): void;
  toggleObjectLocked(id: string): void;
  reorderObject(id: string, dir: -1 | 1): void;

  /** 原地切换指定对象的模型：保留 object.id、数组位置、变换、可见性与自定义名称，
   *  贴图按「同 ID 有图兼容 → 有图按 |Δaspect| 匹配兼容槽 → 空槽参数兜底」迁移；只产生一步历史。
   *  产品与 set 陈设之间跨类原地切换会被拒绝（防止主产品被 0 槽位展台覆盖丢贴图）。 */
  switchObjectModel: (objectId: string, modelId: string) => void;

  /** 点击样机卡片的默认行为：切换主样机。
   *  非 set 主样机目标解析顺序：① 当前选中的非 set 对象 → ② 场景中第一个非 set 对象 → ③ 场景无主产品时 addObject 追加；
   *  set-* 类（0 槽位展台）只替换场景中已有的 set-* 对象（优先当前选中的 set-*），若无则追加，绝不替换带图主产品。 */
  switchPrimaryMockup: (modelId: string) => void;

  /** 用户最近聚焦的媒体槽位（供粘贴/拖入直达），非持久化 UI 状态 */
  activeSlot: { objectId: string; slotId: string } | null;
  setActiveSlot: (slot: { objectId: string; slotId: string } | null) => void;

  /** 多样机显式一键排版（并排/错落/扇形）：仅作用于非 set 对象，非 set 对象 ≥2 时生效；只产生一步历史 */
  arrangeObjects: (layout: ArrangeLayout) => void;

  addTextLayer(partial?: Partial<TextLayer>): string;
  updateTextLayer(id: string, patch: Partial<TextLayer>): void;
  removeTextLayer(id: string): void;
  selectText(id: string | null): void;

  addAssets(assets: MediaAsset[]): void;
  removeAsset(id: string): void;

  patchEnvironment(patch: Partial<EnvironmentState>): void;
  patchBackdrop(patch: Partial<BackdropState>): void;
  patchStage(patch: Partial<StageState>): void;
  patchCamera(patch: Partial<CameraState>): void;
  patchPost(patch: Partial<PostState>): void;
  patchExport(patch: Partial<ExportSettings>): void;

  setPlayhead(t: number): void;
  setPlaying(playing: boolean): void;
  patchTimeline(patch: Partial<TimelineState>): void;
  setTracks(tracks: KeyframeTrack[]): void;
  recordSimpleStart(): void;
  recordSimpleEnd(): void;
  clearSimple(): void;

  applyPreset(preset: ScenePreset): void;
  saveCurrentAsPreset(name: string, thumbnail: string): void;
  deleteUserPreset(id: string): void;

  setExporting(exporting: boolean, progress?: number): void;
  toast(message: string, kind?: ToastKind): void;
  dismissToast(id: string): void;

  setUI(patch: Partial<Pick<SceneStoreState,
    'sidebarOpen' | 'sidebarTab' | 'inspectorOpen' | 'inspectorTab' |
    'exportDialogOpen' | 'timelineExpanded' | 'hudHidden' | 'showGuides' |
    'mockupSearch' | 'mockupCategory'>>): void;

  snapshot(): SceneSnapshot;
  toDocument(): ProjectDocument;
  loadDocument(doc: ProjectDocument): void;
  resetScene(): void;
}

function makeObject(modelId: string, overrides?: Partial<SceneObject>): SceneObject {
  const def = getModel(modelId);
  const slots: Record<string, MediaPlacement> = {};
  if (def) for (const s of def.slots) slots[s.id] = defaultPlacement();
  return {
    id: uid('obj'),
    modelId,
    name: def ? def.nameZh : modelId,
    transform: def
      ? structuredClone(def.defaultTransform)
      : { position: [0, 10, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    params: def ? defaultParamsFor(def) : {},
    media: slots,
    visible: true,
    locked: false,
    ...overrides,
  };
}

const INITIAL_MODEL_ID = 'device-phone-pro';

/**
 * 各模型局部坐标下（底部/基准为 y=0）的视觉中心高度（cm）。
 * 依据各建模组件几何尺寸常量整理，避免切换后相机 target 落在地面原点 y=0 而把上半截挤出画面。
 */
const MODEL_LOCAL_CENTER_Y: Record<string, number> = {
  'device-phone-pro': 8,
  'device-phone-duo': 7.8,
  'device-phone-flip': 8,
  'device-tablet-pro': 10.7,
  'device-laptop-pro': 10,
  'device-monitor-studio': 32,
  'device-watch-ultra': 5,
  'device-glass-card': 8.3,
  'device-floating-screens': 11,
  'print-poster-hand': 34,
  'print-poster-wall': 39.5,
  'print-magazine-open': 1.6,
  'print-book-hardcover': 14.25,
  'print-business-card': 4,
  'print-vinyl-sleeve': 15.75,
  'print-tote-bag': 24,
  'print-billboard-street': 56,
  'print-gallery-frame': 25,
  'print-hanging-banner': 39.25,
  'pack-serum-pump': 9.5,
  'pack-dropper-bottle': 6.5,
  'pack-cream-jar': 3.5,
  'pack-cosmetic-tube': 7.5,
  'pack-beverage-can': 6,
  'pack-rigid-box': 5,
  'pack-mailer-box': 9,
  'pack-pouch-bag': 10,
  'pack-candle-jar': 5.3,
  'wear-hoodie-ghost': 38,
  'wear-tee-flat': 44,
  'wear-cap': 7,
  'wear-hang-tag': 8,
  'set-clay-arch': 48,
  'set-stone-podium': 20,
  'set-dune-stage': 10,
  'set-gallery-wall': 80,
  'set-stair-niche': 60,
};

/** 各模型典型占地宽度（cm），用于多样机排版间距估算（已计入对象 scale） */
const MODEL_WIDTH_CM: Record<string, number> = {
  'device-phone-pro': 7.6,
  'device-phone-duo': 15,
  'device-phone-flip': 7.6,
  'device-tablet-pro': 28.1,
  'device-laptop-pro': 31.3,
  'device-monitor-studio': 62,
  'device-watch-ultra': 5.5,
  'device-glass-card': 14,
  'device-floating-screens': 34,
  'print-poster-hand': 42,
  'print-poster-wall': 58,
  'print-magazine-open': 44,
  'print-book-hardcover': 22,
  'print-business-card': 9,
  'print-vinyl-sleeve': 32,
  'print-tote-bag': 38,
  'print-billboard-street': 184,
  'print-gallery-frame': 40,
  'print-hanging-banner': 40,
  'pack-serum-pump': 6,
  'pack-dropper-bottle': 12,
  'pack-cream-jar': 7,
  'pack-cosmetic-tube': 5,
  'pack-beverage-can': 7,
  'pack-rigid-box': 16,
  'pack-mailer-box': 26,
  'pack-pouch-bag': 13,
  'pack-candle-jar': 9,
  'wear-hoodie-ghost': 60,
  'wear-tee-flat': 84,
  'wear-cap': 22,
  'wear-hang-tag': 10,
};

function positiveAspect(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 1;
}

function localVisualCenterY(def: ModelDefinition | undefined, params: ParamBag): number {
  if (!def) return 12;
  if (def.id === 'wear-tee-flat') return params.layout === 'flat' ? 2 : 44;
  if (def.id === 'print-hanging-banner') {
    if (params.ratio === '2:3') return 33.25;
    if (params.ratio === '3:4') return 31.25;
    return 39.25;
  }
  if (def.id === 'device-glass-card') {
    const h =
      params.cardRatio === '1:1' ? 13.6 : params.cardRatio === '16:9' ? 10.125 : 16;
    return h / 2 + 0.35;
  }
  return MODEL_LOCAL_CENTER_Y[def.id] ?? Math.max(2, def.focusDistance * 0.28);
}

/** 将模型局部视觉中心 `(0, localCenterY, 0)` 经对象 scale、欧拉角（XYZ，度）与位移变换到世界坐标 */
function worldVisualCenter(transform: Transform, localCenterY: number): Vec3 {
  const ly = localCenterY * transform.scale[1];
  const x = (transform.rotation[0] * Math.PI) / 180;
  const y = (transform.rotation[1] * Math.PI) / 180;
  const z = (transform.rotation[2] * Math.PI) / 180;
  const a = Math.cos(x);
  const b = Math.sin(x);
  const c = Math.cos(y);
  const d = Math.sin(y);
  const e = Math.cos(z);
  const f = Math.sin(z);
  const ox = -c * f * ly;
  const oy = (a * e - b * d * f) * ly;
  const oz = (b * e + a * d * f) * ly;
  return [transform.position[0] + ox, transform.position[1] + oy, transform.position[2] + oz];
}

/**
 * 贴图迁移（全程保持 claimedNew / usedOld 一对一约束）：
 *  1. 同 `slotId` 且旧槽**已绑定素材**、素材类型与目标槽 `accept` 兼容 → 原位保留（含 fit/zoom/offset 等参数）；
 *  2. 剩余**已绑定素材**的旧槽按 `|Δaspect|` 最小（并列取声明顺序在前者）匹配类型兼容且未占用的新槽；
 *  3. 最后才处理**未绑定素材**的空槽位：同名未占用优先，其次 `|Δaspect|` 最接近的未占用槽，仅迁移裁切/缩放等摆放参数，
 *     绝不会抢占已绑定素材的目标槽或覆盖已迁移贴图。
 */
function migrateMediaForSwitch(
  media: Record<string, MediaPlacement>,
  oldDef: ModelDefinition | undefined,
  nextDef: ModelDefinition,
  assets: MediaAsset[],
): Record<string, MediaPlacement> {
  const nextMedia: Record<string, MediaPlacement> = {};
  for (const ns of nextDef.slots) nextMedia[ns.id] = defaultPlacement();

  const claimedNew = new Set<string>();
  const usedOld = new Set<string>();

  interface SourceItem {
    slotId: string;
    aspect: number;
    accept: MediaSlotSpec['accept'];
    placement: MediaPlacement;
    order: number;
  }
  const sources: SourceItem[] = [];
  if (oldDef) {
    oldDef.slots.forEach((os, order) => {
      const placement = media[os.id];
      if (!placement) return;
      sources.push({
        slotId: os.id,
        aspect: positiveAspect(os.aspect),
        accept: os.accept,
        placement,
        order,
      });
    });
  }
  Object.keys(media).forEach((id, idx) => {
    const placement = media[id];
    if (!placement) return;
    if (oldDef?.slots.some((s) => s.id === id)) return;
    sources.push({ slotId: id, aspect: 1, accept: 'both', placement, order: 1000 + idx });
  });

  const isCompatible = (src: SourceItem, ns: MediaSlotSpec): boolean => {
    const asset = src.placement.assetId
      ? assets.find((a) => a.id === src.placement.assetId)
      : undefined;
    if (asset) return ns.accept === 'both' || ns.accept === asset.kind;
    return src.accept === 'both' || ns.accept === 'both' || src.accept === ns.accept;
  };

  const commit = (src: SourceItem, ns: MediaSlotSpec): void => {
    nextMedia[ns.id] = { ...src.placement };
    claimedNew.add(ns.id);
    usedOld.add(src.slotId);
  };

  // ① 同 ID 且已绑定素材、类型兼容：空同名槽（assetId 为 null）不在此抢占槽位
  for (const ns of nextDef.slots) {
    const src = sources.find(
      (item) =>
        !usedOld.has(item.slotId) &&
        item.slotId === ns.id &&
        Boolean(item.placement.assetId) &&
        isCompatible(item, ns),
    );
    if (src) commit(src, ns);
  }

  // ② 剩余已绑定素材按 |Δaspect| 匹配类型兼容且未占用的新槽
  const remainingBound = sources
    .filter((item) => !usedOld.has(item.slotId) && Boolean(item.placement.assetId))
    .sort((a, b) => a.order - b.order);

  for (const src of remainingBound) {
    let best: MediaSlotSpec | null = null;
    let bestDist = Infinity;
    for (const ns of nextDef.slots) {
      if (claimedNew.has(ns.id) || !isCompatible(src, ns)) continue;
      const dist = Math.abs(positiveAspect(ns.aspect) - src.aspect);
      if (dist < bestDist) {
        bestDist = dist;
        best = ns;
      }
    }
    if (best) commit(src, best);
  }

  // ③ 最后处理空槽位的裁切/缩放参数（assetId 必为 null，不会覆盖任何已迁移素材）
  const remainingEmpty = sources
    .filter((item) => !usedOld.has(item.slotId) && !item.placement.assetId)
    .sort((a, b) => a.order - b.order);

  for (const src of remainingEmpty) {
    const sameId = nextDef.slots.find(
      (ns) => ns.id === src.slotId && !claimedNew.has(ns.id),
    );
    if (sameId) {
      commit(src, sameId);
      continue;
    }
    let best: MediaSlotSpec | null = null;
    let bestDist = Infinity;
    for (const ns of nextDef.slots) {
      if (claimedNew.has(ns.id)) continue;
      const dist = Math.abs(positiveAspect(ns.aspect) - src.aspect);
      if (dist < bestDist) {
        bestDist = dist;
        best = ns;
      }
    }
    if (best) commit(src, best);
  }

  return nextMedia;
}

interface ModelSwitchPlan {
  modelId: string;
  name: string;
  params: ParamBag;
  media: Record<string, MediaPlacement>;
  position: Vec3;
  target: Vec3;
  focusDistance: number;
}

function buildModelSwitchPlan(
  state: SceneStoreState,
  obj: SceneObject,
  nextModelId: string,
): ModelSwitchPlan | null {
  if (obj.modelId === nextModelId) return null;
  const nextDef = getModel(nextModelId);
  if (!nextDef) return null;
  const oldDef = getModel(obj.modelId);

  const isDefaultName =
    obj.name === obj.modelId || (oldDef !== undefined && obj.name === oldDef.nameZh);
  const name = isDefaultName ? nextDef.nameZh : obj.name;

  const params: ParamBag = defaultParamsFor(nextDef);
  for (const p of nextDef.params) {
    const prev = obj.params[p.key];
    if (prev !== undefined && typeof prev === typeof p.default) {
      params[p.key] = prev;
    }
  }

  const media = migrateMediaForSwitch(obj.media, oldDef, nextDef, state.assets);

  // 自动取景：target 对准新模型视觉中心，距离取 focusDistance，保留当前相机观察方向
  const center = worldVisualCenter(obj.transform, localVisualCenterY(nextDef, params));
  const cam = state.camera;
  let dx = cam.position[0] - cam.target[0];
  let dy = cam.position[1] - cam.target[1];
  let dz = cam.position[2] - cam.target[2];
  let len = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(len) || len < 1e-3) {
    dx = 0;
    dy = 0.25;
    dz = 1;
    len = Math.hypot(dx, dy, dz);
  }
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;
  const dist = Math.max(1, nextDef.focusDistance);
  const target: Vec3 = [center[0], center[1], center[2]];
  const position: Vec3 = [
    target[0] + nx * dist,
    target[1] + ny * dist,
    target[2] + nz * dist,
  ];

  return { modelId: nextModelId, name, params, media, position, target, focusDistance: dist };
}

function applyModelSwitchPlan(
  obj: SceneObject,
  camera: CameraState,
  plan: ModelSwitchPlan,
): void {
  // 原地修改：不动 obj.id / 数组下标 / transform / visible / locked
  obj.modelId = plan.modelId;
  obj.name = plan.name;
  obj.params = plan.params;
  obj.media = plan.media;
  camera.position = [...plan.position];
  camera.target = [...plan.target];
  camera.focusDistance = plan.focusDistance;
}

function round3(v: number): number {
  return Number(v.toFixed(3));
}

/** 计算非 set 对象的排版目标位置（围绕当前组中心，保持幂等、保留各自 Y 高度） */
function planArrangeTransforms(
  list: SceneObject[],
  layout: ArrangeLayout,
): Map<string, { position: Vec3; rotation?: Vec3 }> {
  const out = new Map<string, { position: Vec3; rotation?: Vec3 }>();
  const n = list.length;
  if (n < 2) return out;

  const mid = (n - 1) / 2;
  const cx = list.reduce((acc, o) => acc + o.transform.position[0], 0) / n;
  const cz = list.reduce((acc, o) => acc + o.transform.position[2], 0) / n;
  const avgW =
    list.reduce((acc, o) => {
      const w = MODEL_WIDTH_CM[o.modelId] ?? (getModel(o.modelId)?.focusDistance ?? 40) * 0.35;
      return acc + w * Math.max(0.05, Math.abs(o.transform.scale[0]));
    }, 0) / n;

  if (layout === 'row') {
    const step = Math.max(8, avgW * 1.35);
    list.forEach((o, i) => {
      out.set(o.id, {
        position: [round3(cx + (i - mid) * step), o.transform.position[1], round3(cz)],
      });
    });
    return out;
  }

  if (layout === 'cascade') {
    const step = Math.max(8, avgW * 1.15);
    const rawZ = list.map((_, i) => (i % 2 === 0 ? -0.32 : 0.32) + (i - mid) * 0.18);
    const meanZ = rawZ.reduce((a, b) => a + b, 0) / n;
    list.forEach((o, i) => {
      out.set(o.id, {
        position: [
          round3(cx + (i - mid) * step),
          o.transform.position[1],
          round3(cz + (rawZ[i] - meanZ) * step),
        ],
      });
    });
    return out;
  }

  // fan：沿圆弧排布并朝外偏转，围绕组平均朝向对称展开
  const stepAngleDeg = n > 5 ? 16 : 22;
  const stepAngleRad = (stepAngleDeg * Math.PI) / 180;
  const step = Math.max(8, avgW * 1.25);
  const radius = step / (2 * Math.sin(stepAngleRad / 2));
  const angles = list.map((_, i) => (i - mid) * stepAngleRad);
  const meanSin = angles.reduce((a, ang) => a + Math.sin(ang), 0) / n;
  const meanCos = angles.reduce((a, ang) => a + Math.cos(ang), 0) / n;
  const baseYaw = list.reduce((a, o) => a + o.transform.rotation[1], 0) / n;

  list.forEach((o, i) => {
    const ang = angles[i];
    out.set(o.id, {
      position: [
        round3(cx + radius * (Math.sin(ang) - meanSin)),
        o.transform.position[1],
        round3(cz + radius * (Math.cos(ang) - meanCos)),
      ],
      rotation: [
        o.transform.rotation[0],
        round3(baseYaw + (ang * 180) / Math.PI),
        o.transform.rotation[2],
      ],
    });
  });
  return out;
}

export const useSceneStore = create<SceneStoreState>()(
  immer((set, get) => ({
    projectName: '未命名作品',
    quality: 'ultra',
    aspect: 'auto',

    objects: [],
    textLayers: [],
    assets: [],

    environment: structuredClone(DEFAULT_ENV),
    backdrop: structuredClone(DEFAULT_BACKDROP),
    stage: structuredClone(DEFAULT_STAGE),
    camera: structuredClone(DEFAULT_CAMERA),
    post: structuredClone(DEFAULT_POST),
    timeline: structuredClone(DEFAULT_TIMELINE),
    exportSettings: structuredClone(DEFAULT_EXPORT),

    playhead: 0,
    exporting: false,
    exportProgress: 0,

    selectedObjectId: null,
    selectedTextId: null,
    sidebarOpen: true,
    sidebarTab: 'mockups',
    inspectorOpen: true,
    inspectorTab: 'object',
    exportDialogOpen: false,
    timelineExpanded: false,
    hudHidden: false,
    showGuides: false,
    mockupSearch: '',
    mockupCategory: 'all',
    activeSlot: null,
    toasts: [],
    userPresets: [],

    setProjectName: (name) => set((s) => { s.projectName = name; }),
    setQuality: (q) => set((s) => { s.quality = q; }),
    setAspect: (a) => set((s) => { s.aspect = a; }),

    addObject: (modelId, overrides) => {
      historyCheckpoint?.();
      const obj = makeObject(modelId, overrides);
      set((s) => {
        s.objects.push(obj);
        s.selectedObjectId = obj.id;
        s.selectedTextId = null;
        s.inspectorTab = 'object';
        s.activeSlot = null;
      });
      return obj.id;
    },

    removeObject: (id) =>
      set((s) => {
        s.objects = s.objects.filter((o) => o.id !== id);
        if (s.selectedObjectId === id) s.selectedObjectId = s.objects[0]?.id ?? null;
        // 保持 activeSlot 与 selectedObjectId 一致：被删对象的槽位或指向其它对象的残留槽位都清空
        if (s.activeSlot && s.activeSlot.objectId !== s.selectedObjectId) s.activeSlot = null;
      }),

    duplicateObject: (id) => {
      const src = get().objects.find((o) => o.id === id);
      if (!src) return null;
      const copy: SceneObject = structuredClone(src);
      copy.id = uid('obj');
      copy.name = `${src.name} 副本`;
      copy.transform.position = [
        copy.transform.position[0] + 6,
        copy.transform.position[1],
        copy.transform.position[2],
      ];
      set((s) => {
        s.objects.push(copy);
        s.selectedObjectId = copy.id;
        s.selectedTextId = null;
        // activeSlot 原指向源对象时重映射到副本对应槽位（粘贴只改副本），否则清空避免指向非选中对象
        if (s.activeSlot && s.activeSlot.objectId === id) {
          const slotId = s.activeSlot.slotId;
          const hasSlot =
            Boolean(getModel(copy.modelId)?.slots.some((sl) => sl.id === slotId)) ||
            slotId in copy.media;
          s.activeSlot = hasSlot ? { objectId: copy.id, slotId } : null;
        } else {
          s.activeSlot = null;
        }
      });
      return copy.id;
    },

    selectObject: (id) =>
      set((s) => {
        s.selectedObjectId = id;
        if (s.activeSlot && s.activeSlot.objectId !== id) s.activeSlot = null;
        if (id) {
          s.selectedTextId = null;
          s.inspectorTab = 'object';
        }
      }),

    updateObjectTransform: (id, patch) =>
      set((s) => {
        const o = s.objects.find((x) => x.id === id);
        if (!o || o.locked) return;
        Object.assign(o.transform, patch);
      }),

    setObjectParam: (id, key, value) =>
      set((s) => {
        const o = s.objects.find((x) => x.id === id);
        if (o) o.params[key] = value;
      }),

    setObjectParams: (id, params) =>
      set((s) => {
        const o = s.objects.find((x) => x.id === id);
        if (o) Object.assign(o.params, params);
      }),

    assignMedia: (objectId, slotId, assetId) =>
      set((s) => {
        const o = s.objects.find((x) => x.id === objectId);
        if (!o) return;
        const cur = o.media[slotId] ?? defaultPlacement();
        o.media[slotId] = { ...cur, assetId };
      }),

    updatePlacement: (objectId, slotId, patch) =>
      set((s) => {
        const o = s.objects.find((x) => x.id === objectId);
        if (!o) return;
        const cur = o.media[slotId] ?? defaultPlacement();
        o.media[slotId] = { ...cur, ...patch };
      }),

    toggleObjectVisible: (id) =>
      set((s) => {
        const o = s.objects.find((x) => x.id === id);
        if (o) o.visible = !o.visible;
      }),

    toggleObjectLocked: (id) =>
      set((s) => {
        const o = s.objects.find((x) => x.id === id);
        if (o) o.locked = !o.locked;
      }),

    reorderObject: (id, dir) =>
      set((s) => {
        const i = s.objects.findIndex((x) => x.id === id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= s.objects.length) return;
        const [item] = s.objects.splice(i, 1);
        s.objects.splice(j, 0, item);
      }),

    switchObjectModel: (objectId, modelId) => {
      const state = get();
      const current = state.objects.find((o) => o.id === objectId);
      if (!current) return;
      // 跨类保护：产品（非 set）与 set 陈设之间拒绝原地互转，避免手机被替换成 0 槽位展台导致贴图全丢。
      // 展台的追加/替换请走 switchPrimaryMockup；此处拒绝执行且不改动任何状态（也不触发历史检查点）。
      if (isSetObject(current) !== isSetModelId(modelId)) return;
      const plan = buildModelSwitchPlan(state, current, modelId);
      if (!plan) return;

      historyCheckpoint?.();
      set((s) => {
        const obj = s.objects.find((o) => o.id === objectId);
        if (!obj || obj.modelId === plan.modelId) return;
        applyModelSwitchPlan(obj, s.camera, plan);
        if (s.activeSlot && s.activeSlot.objectId === objectId) {
          const stillValid = getModel(plan.modelId)?.slots.some(
            (slot) => slot.id === s.activeSlot?.slotId,
          );
          if (!stillValid) s.activeSlot = null;
        }
      });
    },

    switchPrimaryMockup: (modelId) => {
      const state = get();
      if (!getModel(modelId)) return;

      if (isSetModelId(modelId)) {
        const sets = state.objects.filter((o) => isSetObject(o));
        const targetSet = sets.find((o) => o.id === state.selectedObjectId) ?? sets[0];
        if (!targetSet) {
          // 场景中没有陈设：追加一个展台陈设，绝不替换带图主产品
          get().addObject(modelId);
          return;
        }
        const plan = buildModelSwitchPlan(state, targetSet, modelId);
        if (!plan) return;
        historyCheckpoint?.();
        set((s) => {
          const obj = s.objects.find((o) => o.id === targetSet.id);
          if (!obj || obj.modelId === plan.modelId) return;
          applyModelSwitchPlan(obj, s.camera, plan);
          if (s.activeSlot && s.activeSlot.objectId === targetSet.id) s.activeSlot = null;
        });
        return;
      }

      // 非 set 主样机目标解析顺序：① 当前选中的非 set 对象 → ② 场景中第一个非 set 对象 → ③ 场景确实没有主产品时才 addObject。
      // 注意：选中的是 set 展台或未选中任何对象（selectedObjectId === null）但场景已有主产品时，不再追加新主产品。
      const target =
        state.objects.find((o) => o.id === state.selectedObjectId && !isSetObject(o)) ??
        state.objects.find((o) => !isSetObject(o));
      if (!target) {
        get().addObject(modelId);
        return;
      }
      const plan = buildModelSwitchPlan(state, target, modelId);
      if (!plan) {
        if (state.selectedObjectId !== target.id) get().selectObject(target.id);
        return;
      }
      historyCheckpoint?.();
      set((s) => {
        const obj = s.objects.find((o) => o.id === target.id);
        if (!obj || obj.modelId === plan.modelId) return;
        applyModelSwitchPlan(obj, s.camera, plan);
        s.selectedObjectId = obj.id;
        s.selectedTextId = null;
        if (s.activeSlot) {
          const stillValid =
            s.activeSlot.objectId === obj.id &&
            Boolean(
              getModel(plan.modelId)?.slots.some(
                (slot) => slot.id === s.activeSlot?.slotId,
              ),
            );
          if (!stillValid) s.activeSlot = null;
        }
      });
    },

    setActiveSlot: (slot) =>
      set((s) => {
        if (!slot) {
          s.activeSlot = null;
          return;
        }
        // 归属校验：已选中其它对象时拒绝抢占；selectedObjectId 为 null 时兼容旧契约调用，仍须通过对象与槽位校验。
        // 拒绝时保持原值：不清空用户当前已验证的粘贴目标，避免迟到回调覆盖或打断当前焦点。
        if (s.selectedObjectId !== null && s.selectedObjectId !== slot.objectId) return;
        const obj = s.objects.find((o) => o.id === slot.objectId);
        if (!obj || !getModel(obj.modelId)?.slots.some((sl) => sl.id === slot.slotId)) return;
        s.activeSlot = { objectId: slot.objectId, slotId: slot.slotId };
      }),

    arrangeObjects: (layout) => {
      const state = get();
      const nonSet = state.objects.filter((o) => !isSetObject(o));
      if (nonSet.length < 2) return;
      const plan = planArrangeTransforms(nonSet, layout);
      if (plan.size === 0) return;

      historyCheckpoint?.();
      set((s) => {
        for (const o of s.objects) {
          const target = plan.get(o.id);
          if (!target || o.locked) continue;
          o.transform.position = [...target.position];
          if (target.rotation) o.transform.rotation = [...target.rotation];
        }
      });
    },

    addTextLayer: (partial) => {
      const layer: TextLayer = {
        id: uid('txt'),
        name: '文字',
        text: 'ART FAN',
        fontFamily: 'Space Grotesk',
        fontSize: 64,
        fontWeight: 700,
        letterSpacing: 0.02,
        lineHeight: 1.1,
        color: '#f5f3ee',
        align: 'center',
        x: 0.5,
        y: 0.14,
        rotation: 0,
        opacity: 1,
        strokeColor: '#000000',
        strokeWidth: 0,
        backdropColor: '#000000',
        backdropOpacity: 0,
        backdropPadding: 12,
        uppercase: false,
        visible: true,
        locked: false,
        ...partial,
      };
      set((s) => {
        s.textLayers.push(layer);
        s.selectedTextId = layer.id;
        s.selectedObjectId = null;
        s.activeSlot = null;
        s.inspectorTab = 'text';
      });
      return layer.id;
    },

    updateTextLayer: (id, patch) =>
      set((s) => {
        const t = s.textLayers.find((x) => x.id === id);
        if (t && !t.locked) Object.assign(t, patch);
      }),

    removeTextLayer: (id) =>
      set((s) => {
        s.textLayers = s.textLayers.filter((x) => x.id !== id);
        if (s.selectedTextId === id) s.selectedTextId = null;
      }),

    selectText: (id) =>
      set((s) => {
        s.selectedTextId = id;
        if (id) {
          s.selectedObjectId = null;
          s.activeSlot = null;
          s.inspectorTab = 'text';
        }
      }),

    addAssets: (assets) =>
      set((s) => {
        for (const a of assets) if (!s.assets.some((x) => x.id === a.id)) s.assets.push(a);
      }),

    removeAsset: (id) => {
      set((s) => {
        s.assets = s.assets.filter((x) => x.id !== id);
        for (const o of s.objects) {
          for (const k of Object.keys(o.media)) {
            if (o.media[k].assetId === id) o.media[k].assetId = null;
          }
        }
        if (s.backdrop.imageAssetId === id) s.backdrop.imageAssetId = null;
      });
      mediaCacheCleanup.evict?.(id);
    },

    patchEnvironment: (patch) => set((s) => { Object.assign(s.environment, patch); }),
    patchBackdrop: (patch) => set((s) => { Object.assign(s.backdrop, patch); }),
    patchStage: (patch) => set((s) => { Object.assign(s.stage, patch); }),
    patchCamera: (patch) => set((s) => { Object.assign(s.camera, patch); }),
    patchPost: (patch) => set((s) => { Object.assign(s.post, patch); }),
    patchExport: (patch) => set((s) => { Object.assign(s.exportSettings, patch); }),

    setPlayhead: (t) => set((s) => { s.playhead = t; }),
    setPlaying: (playing) => set((s) => { s.timeline.playing = playing; }),
    patchTimeline: (patch) =>
      set((s) => {
        Object.assign(s.timeline, patch);
      }),
    setTracks: (tracks) => set((s) => { s.timeline.tracks = tracks; }),

    recordSimpleStart: () => {
      // 在 set() 外用 get() 普通状态克隆 transform，避免 structuredClone 克隆 Immer Draft Proxy 抛 DataCloneError
      const { camera, objects } = get();
      const startCamera = {
        position: [...camera.position] as Vec3,
        target: [...camera.target] as Vec3,
        focalLength: camera.focalLength,
      };
      const poses: Record<string, Transform> = {};
      for (const o of objects) poses[o.id] = structuredClone(o.transform);
      set((s) => {
        s.timeline.simple.startCamera = startCamera;
        s.timeline.simple.startPoses = poses;
      });
    },

    recordSimpleEnd: () => {
      const { camera, objects } = get();
      const endCamera = {
        position: [...camera.position] as Vec3,
        target: [...camera.target] as Vec3,
        focalLength: camera.focalLength,
      };
      const poses: Record<string, Transform> = {};
      for (const o of objects) poses[o.id] = structuredClone(o.transform);
      set((s) => {
        s.timeline.simple.endCamera = endCamera;
        s.timeline.simple.endPoses = poses;
      });
    },

    clearSimple: () =>
      set((s) => {
        s.timeline.simple.startCamera = null;
        s.timeline.simple.endCamera = null;
        s.timeline.simple.startPoses = {};
        s.timeline.simple.endPoses = {};
      }),

    applyPreset: (preset) =>
      set((s) => {
        const snap = structuredClone(preset.snapshot);
        s.objects = snap.objects.map((o) => ({ ...o, id: uid('obj') }));
        s.textLayers = snap.textLayers.map((t) => ({ ...t, id: uid('txt') }));
        s.environment = snap.environment;
        s.backdrop = snap.backdrop;
        s.stage = snap.stage;
        s.camera = snap.camera;
        s.post = snap.post;
        s.aspect = snap.aspect;
        if (preset.timeline) Object.assign(s.timeline, structuredClone(preset.timeline));
        s.selectedObjectId = s.objects[0]?.id ?? null;
        s.selectedTextId = null;
        s.activeSlot = null;
      }),

    saveCurrentAsPreset: (name, thumbnail) => {
      // 必须在 set() 外基于 get() 的普通状态完成快照与 structuredClone，
      // 否则 structuredClone(s.timeline) 作用在 Immer Draft Proxy 上会抛 DataCloneError。
      const state = get();
      const preset: ScenePreset = {
        id: uid('preset'),
        name,
        nameZh: name,
        category:
          state.timeline.tracks.length > 0 || state.timeline.simple.endCamera
            ? 'animated'
            : 'static',
        official: false,
        thumbnail,
        tags: [],
        snapshot: state.snapshot(),
        timeline: structuredClone(state.timeline),
      };
      set((s) => {
        s.userPresets.unshift(preset);
      });
    },

    deleteUserPreset: (id) =>
      set((s) => {
        s.userPresets = s.userPresets.filter((p) => p.id !== id);
      }),

    setExporting: (exporting, progress = 0) =>
      set((s) => {
        s.exporting = exporting;
        s.exportProgress = exporting ? progress : 0;
      }),

    toast: (message, kind = 'info') => {
      const id = uid('toast');
      set((s) => {
        s.toasts.push({ id, kind, message });
        if (s.toasts.length > 4) s.toasts.shift();
      });
      // 自动关闭计时交给 ToastHost 按类型与悬停/焦点暂停统一管理（error 常驻、带 action 更长）
    },

    dismissToast: (id) => set((s) => { s.toasts = s.toasts.filter((t) => t.id !== id); }),

    setUI: (patch) => set((s) => { Object.assign(s, patch); }),

    snapshot: () => {
      const s = get();
      return structuredClone({
        objects: s.objects,
        textLayers: s.textLayers,
        environment: s.environment,
        backdrop: s.backdrop,
        stage: s.stage,
        camera: s.camera,
        post: s.post,
        aspect: s.aspect,
      });
    },

    toDocument: () => {
      const s = get();
      return {
        version: 1 as const,
        name: s.projectName,
        updatedAt: new Date().toISOString(),
        quality: s.quality,
        scene: get().snapshot(),
        timeline: structuredClone(s.timeline),
        export: structuredClone(s.exportSettings),
        assets: structuredClone(s.assets),
      };
    },

    loadDocument: (doc) => {
      set((s) => {
        s.projectName = doc.name;
        s.quality = doc.quality;
        s.objects = doc.scene.objects;
        s.textLayers = doc.scene.textLayers;
        s.environment = doc.scene.environment;
        s.backdrop = doc.scene.backdrop;
        s.stage = doc.scene.stage;
        s.camera = doc.scene.camera;
        s.post = doc.scene.post;
        s.aspect = doc.scene.aspect;
        s.timeline = doc.timeline;
        s.exportSettings = doc.export;
        s.assets = doc.assets;
        s.selectedObjectId = s.objects[0]?.id ?? null;
        s.selectedTextId = null;
        s.activeSlot = null;
      });
      mediaCacheCleanup.clearAll?.();
    },

    resetScene: () => {
      set((s) => {
        s.objects = [];
        s.textLayers = [];
        s.environment = structuredClone(DEFAULT_ENV);
        s.backdrop = structuredClone(DEFAULT_BACKDROP);
        s.stage = structuredClone(DEFAULT_STAGE);
        s.camera = structuredClone(DEFAULT_CAMERA);
        s.post = structuredClone(DEFAULT_POST);
        s.timeline = structuredClone(DEFAULT_TIMELINE);
        s.playhead = 0;
        s.selectedObjectId = null;
        s.selectedTextId = null;
        s.activeSlot = null;
      });
      mediaCacheCleanup.clearAll?.();
    },
  })),
);

/** 启动时若场景为空，放入默认样机（若注册表中存在） */
export function seedInitialScene(): void {
  const st = useSceneStore.getState();
  if (st.objects.length > 0) return;
  const fallback = getModel(INITIAL_MODEL_ID);
  if (fallback) st.addObject(INITIAL_MODEL_ID);
}

export { DEFAULT_CAMERA, DEFAULT_ENV, DEFAULT_BACKDROP, DEFAULT_STAGE, DEFAULT_POST, DEFAULT_TIMELINE, DEFAULT_EXPORT };
