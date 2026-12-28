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
    'exportDialogOpen' | 'timelineExpanded' | 'hudHidden' |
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
    mockupSearch: '',
    mockupCategory: 'all',
    toasts: [],
    userPresets: [],

    setProjectName: (name) => set((s) => { s.projectName = name; }),
    setQuality: (q) => set((s) => { s.quality = q; }),
    setAspect: (a) => set((s) => { s.aspect = a; }),

    addObject: (modelId, overrides) => {
      const obj = makeObject(modelId, overrides);
      set((s) => {
        s.objects.push(obj);
        s.selectedObjectId = obj.id;
        s.selectedTextId = null;
        s.inspectorTab = 'object';
      });
      return obj.id;
    },

    removeObject: (id) =>
      set((s) => {
        s.objects = s.objects.filter((o) => o.id !== id);
        if (s.selectedObjectId === id) s.selectedObjectId = s.objects[0]?.id ?? null;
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
      });
      return copy.id;
    },

    selectObject: (id) =>
      set((s) => {
        s.selectedObjectId = id;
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

    recordSimpleStart: () =>
      set((s) => {
        const { camera, objects } = s;
        s.timeline.simple.startCamera = {
          position: [...camera.position] as Vec3,
          target: [...camera.target] as Vec3,
          focalLength: camera.focalLength,
        };
        const poses: Record<string, Transform> = {};
        for (const o of objects) poses[o.id] = structuredClone(o.transform);
        s.timeline.simple.startPoses = poses;
      }),

    recordSimpleEnd: () =>
      set((s) => {
        const { camera, objects } = s;
        s.timeline.simple.endCamera = {
          position: [...camera.position] as Vec3,
          target: [...camera.target] as Vec3,
          focalLength: camera.focalLength,
        };
        const poses: Record<string, Transform> = {};
        for (const o of objects) poses[o.id] = structuredClone(o.transform);
        s.timeline.simple.endPoses = poses;
      }),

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
      }),

    saveCurrentAsPreset: (name, thumbnail) =>
      set((s) => {
        const preset: ScenePreset = {
          id: uid('preset'),
          name,
          nameZh: name,
          category: s.timeline.tracks.length > 0 || s.timeline.simple.endCamera ? 'animated' : 'static',
          official: false,
          thumbnail,
          tags: [],
          snapshot: get().snapshot(),
          timeline: structuredClone(s.timeline),
        };
        s.userPresets.unshift(preset);
      }),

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
      setTimeout(() => get().dismissToast(id), 3600);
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
