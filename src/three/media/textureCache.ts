/**
 * S08 media-mapping · 纹理缓存池（按 asset.id 引用计数）
 *
 * 职责：
 * 1. 图片：以 Image 加载并包装为 THREE.Texture（sRGB / anisotropy=8 / mipmap 三线性过滤）。
 * 2. 视频：创建离屏保留布局的 <video muted loop playsInline>（仅 http(s) 地址设 crossorigin="anonymous"）
 *    + THREE.VideoTexture（sRGB），订阅全局 store 的 timeline.playing 同步播放/暂停，
 *    并与 playhead 对齐（按视频时长取模）；导出/暂停时不自动播放（见 syncVideoEntry）。
 * 3. 引用计数：组件挂载 acquire、卸载 release；引用归零时若仍在加载则**立即中断加载**，
 *    若已就绪则进入短暂空闲宽限期后自动释放（兼顾 React StrictMode 双调用与显存回收）。
 * 4. disposeMediaCache()：一次性释放全部纹理、暂停并清空所有 <video> 的 src、退订 store。
 *
 * 注意：本模块仅在函数内部访问 useSceneStore，模块顶层不触碰 store，
 * 以避免 `sceneStore → registry → models → media → sceneStore` 的 ESM 循环依赖在求值期出错。
 */

import * as THREE from 'three';
import type { MediaAsset, MediaKind } from '@/types/scene';
import { useSceneStore, type SceneStoreState } from '@/store/sceneStore';

export type MediaTextureStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface MediaTextureSnapshot {
  readonly status: MediaTextureStatus;
  readonly texture: THREE.Texture | null;
  /** 媒体真实宽高比 width / height，未就绪时回退为素材声明值或 1 */
  readonly aspect: number;
  readonly error: string | null;
}

export interface MediaCacheStats {
  size: number;
  entries: {
    id: string;
    kind: MediaKind;
    status: MediaTextureStatus;
    refCount: number;
  }[];
}

export interface MediaLoadFailure {
  assetId: string;
  name: string;
  url: string;
  /** 机器可读原因码 */
  code: 'permission-denied' | 'not-found' | 'decode-error' | 'timeout' | 'unknown';
  /** 面向用户的中文可读原因 */
  message: string;
}

/** 纹理各向异性过滤等级（WebGL 会自动钳制到硬件上限） */
const TEXTURE_ANISOTROPY = 8;

/**
 * 引用归零后的空闲保留时长（ms）。
 * 短暂保留可避免 React StrictMode 双调用、切换面板/槽位时反复解码同一张图；
 * 超时后自动 dispose，确保长时间不用的素材不会常驻显存。
 */
const IDLE_EVICT_MS = 15_000;

/** 播放中允许的视频自然漂移上限（秒），超过则硬 seek 对齐 playhead */
const PLAYBACK_DRIFT_TOLERANCE = 0.15;

/** 暂停/拖动时间轴时的最小 seek 阈值（秒）：1ms 保证停手后落在精确帧（60fps 单帧 16.7ms），不留 20ms 残差 */
const SCRUB_SEEK_EPSILON = 0.001;

/** 暂停拖动时间轴时的 seek 节流间隔（ms）：避免高频 currentTime 赋值反复打断解码器造成花屏/宏块 */
const SCRUB_SEEK_INTERVAL_MS = 50;

/** 尾随 seek 最小延迟（ms）：大于 30fps 帧间隔，避免仍在连续拖动时定时器抢在下一帧输入前打断解码 */
const SCRUB_TRAILING_MIN_DELAY_MS = 34;

/** 导出逐帧渲染时的对齐精度（秒） */
const EXPORT_SEEK_EPSILON = 1e-3;

/** 首帧/起点微调（秒）：避免 H.264 编辑列表或 B 帧导致精确 0s 落在可解码首帧之前 */
const FIRST_FRAME_NUDGE_SECONDS = 0.001;

/** 视频首帧解码就绪超时（ms）：防止无 error 事件的挂起让缓存永远停在 loading */
const VIDEO_LOAD_TIMEOUT_MS = 15_000;

/** 图片解码就绪超时（ms）：同样防止挂起请求让缓存永远停在 loading */
const IMAGE_LOAD_TIMEOUT_MS = 15_000;

/** 非 data: URL 写入失败登记表的最大长度，避免超长查询串撑大诊断信息 */
const MAX_REPORTED_URL_LENGTH = 300;

const IDLE_SNAPSHOT: MediaTextureSnapshot = Object.freeze({
  status: 'idle',
  texture: null,
  aspect: 1,
  error: null,
});

interface CacheEntry {
  readonly id: string;
  readonly url: string;
  readonly kind: MediaKind;
  refCount: number;
  status: MediaTextureStatus;
  texture: THREE.Texture | null;
  aspect: number;
  error: string | null;
  /** 供 useSyncExternalStore 使用的稳定快照引用，仅状态变化时替换 */
  snapshot: MediaTextureSnapshot;
  /** 中断当前进行中的加载（幂等） */
  cancelLoad: (() => void) | null;
  video: HTMLVideoElement | null;
  /** 视频就绪后挂载的运行期监听器清理函数（随条目销毁调用） */
  videoCleanup: (() => void) | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  /** 暂停 scrub 被节流时的单次尾随对齐定时器（销毁/新同步/导出 seek 前清除） */
  scrubTimer: ReturnType<typeof setTimeout> | null;
  /** 上次暂停分支发起 seek 的时间戳（performance.now()） */
  lastScrubSeekAt: number;
  /** 正在执行的导出精确 seek 计数：>0 时 store 同步与 scrub 定时器不得抢占 currentTime */
  exportSeekActive: number;
  /** 加载代次：条目被销毁/重建后，旧回调据此自弃 */
  generation: number;
}

const cache = new Map<string, CacheEntry>();
const listenersById = new Map<string, Set<() => void>>();
const mediaFailures = new Map<string, MediaLoadFailure>();
const mediaLoadListeners = new Set<() => void>();
const cacheResetListeners = new Set<() => void>();
let cacheResetVersion = 0;

let storeUnsubscribe: (() => void) | null = null;

// ───────────────────────── 订阅与快照 ─────────────────────────

const noop = (): void => {};

/**
 * 订阅某个 assetId 的纹理状态变化（供 useSyncExternalStore 使用）。
 * 即使缓存条目尚未创建也可先订阅，条目就绪后会收到通知。
 */
export function subscribeMediaTexture(assetId: string, listener: () => void): () => void {
  let set = listenersById.get(assetId);
  if (!set) {
    set = new Set();
    listenersById.set(assetId, set);
  }
  set.add(listener);
  return () => {
    const current = listenersById.get(assetId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) listenersById.delete(assetId);
  };
}

/** 读取某个 assetId 的稳定快照（未命中时返回冻结的 IDLE 单例，保证引用稳定） */
export function getMediaTextureSnapshot(assetId: string | null | undefined): MediaTextureSnapshot {
  if (!assetId) return IDLE_SNAPSHOT;
  return cache.get(assetId)?.snapshot ?? IDLE_SNAPSHOT;
}

function notify(assetId: string): void {
  const set = listenersById.get(assetId);
  if (!set || set.size === 0) return;
  for (const fn of Array.from(set)) fn();
}

function notifyMediaLoadState(): void {
  if (mediaLoadListeners.size === 0) return;
  for (const fn of Array.from(mediaLoadListeners)) fn();
}

function publishSnapshot(entry: CacheEntry): void {
  entry.snapshot = Object.freeze({
    status: entry.status,
    texture: entry.texture,
    aspect: entry.aspect,
    error: entry.error,
  });
  notify(entry.id);
  notifyMediaLoadState();
}

// ───────────────────────── 引用计数 API ─────────────────────────

/**
 * 引用计数 +1 并确保素材开始加载；返回幂等的 release 函数。
 * 通常在 React useEffect 中调用：`useEffect(() => asset ? acquireMediaTexture(asset) : undefined, [asset?.id])`。
 */
export function acquireMediaTexture(asset: MediaAsset): () => void {
  const entry = ensureEntry(asset);
  entry.refCount += 1;
  clearIdleTimer(entry);

  // 重新被引用的视频立即按当前时间轴状态恢复播放与对齐
  if (entry.kind === 'video' && entry.status === 'ready' && entry.video) {
    ensureStoreSubscription();
    syncVideoEntry(entry, useSceneStore.getState(), true);
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    releaseEntry(entry);
  };
}

/**
 * 非 Hook 加载方式（供导出管线等命令式场景使用）。
 * 返回的纹理由缓存池持有，调用方**不要**自行 dispose；如需释放请调用 evictMediaTexture / disposeMediaCache。
 */
export function loadMediaTexture(asset: MediaAsset): Promise<THREE.Texture> {
  const existing = cache.get(asset.id);
  if (existing && existing.url === asset.url && existing.kind === asset.kind) {
    if (existing.status === 'ready' && existing.texture) {
      return Promise.resolve(existing.texture);
    }
    if (existing.status === 'error') {
      return Promise.reject(new Error(existing.error ?? `媒体加载失败：${asset.name}`));
    }
  }

  return new Promise<THREE.Texture>((resolve, reject) => {
    let settled = false;
    let unsubscribe: () => void = noop;

    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      unsubscribe();
      fn();
    };

    const inspect = (snap: MediaTextureSnapshot): void => {
      if (snap.status === 'ready' && snap.texture) {
        const tex = snap.texture;
        finish(() => resolve(tex));
      } else if (snap.status === 'error') {
        finish(() => reject(new Error(snap.error ?? `媒体加载失败：${asset.name}`)));
      } else if (snap.status === 'idle') {
        // 条目在加载期间被 evict / disposeMediaCache 回收
        finish(() => reject(new Error(`媒体加载已取消：${asset.name}`)));
      }
    };

    unsubscribe = subscribeMediaTexture(asset.id, () => inspect(getMediaTextureSnapshot(asset.id)));
    const entry = ensureEntry(asset);
    // 处理订阅前已同步就绪 / 失败的边界情况
    inspect(entry.snapshot);
  });
}

/** 立即驱逐指定素材（中断加载、释放纹理与视频元素），通常在删除素材时调用 */
export function evictMediaTexture(assetId: string): void {
  const entry = cache.get(assetId);
  if (entry) destroyEntry(entry);
  if (clearMediaFailure(assetId)) {
    notifyMediaLoadState();
  }
}

/** 释放全部缓存：销毁所有纹理、暂停并清空所有 video src、取消定时器、退订 store */
export function disposeMediaCache(): void {
  for (const entry of Array.from(cache.values())) {
    destroyEntry(entry);
  }
  cache.clear();
  teardownStoreSubscription();
  if (mediaFailures.size > 0) {
    mediaFailures.clear();
    notifyMediaLoadState();
  }
  // 通知仍挂载的 useSlotTexture 重新 acquire：否则 loadDocument 清空缓存后，同 assetId 槽位
  // 因 useEffect 依赖未变永远不会重新加载（同 id 素材永久黑屏）
  cacheResetVersion += 1;
  for (const fn of Array.from(cacheResetListeners)) fn();
}

/** 调试/自检用：查看当前缓存条目与引用计数 */
export function getMediaCacheStats(): MediaCacheStats {
  return {
    size: cache.size,
    entries: Array.from(cache.values(), (e) => ({
      id: e.id,
      kind: e.kind,
      status: e.status,
      refCount: e.refCount,
    })),
  };
}

// ───────────────────────── 素材加载失败登记与就绪门禁 ─────────────────────────

/** 读取当前所有加载失败的素材（按 assetId 去重） */
/**
 * 收集当前参与渲染的素材 ID（去重）。
 * 必须跳过隐藏对象：`SceneObjects` 不会为 `visible: false` 的对象挂载 `useSlotTexture`，
 * 其素材永远停在 `idle`，若纳入导出门禁会白等到超时并误中止正常导出。
 */
export function collectVisibleAssetIds(): string[] {
  const ids = new Set<string>();
  for (const obj of useSceneStore.getState().objects) {
    if (!obj.visible) continue;
    for (const slot of Object.values(obj.media ?? {})) {
      const id = slot?.assetId;
      if (typeof id === 'string' && id.trim().length > 0) ids.add(id);
    }
  }
  return Array.from(ids);
}

export function getMediaLoadFailures(): MediaLoadFailure[] {
  return Array.from(mediaFailures.values(), (item) => ({ ...item }));
}

/** 订阅素材加载状态变化（成功或失败都会触发），返回退订函数 */
export function subscribeMediaLoadState(listener: () => void): () => void {
  mediaLoadListeners.add(listener);
  return () => {
    mediaLoadListeners.delete(listener);
  };
}

/** 订阅缓存整体清空（disposeMediaCache），供已挂载 Hook 在 assetId 未变时重新 acquire */
export function subscribeMediaCacheReset(listener: () => void): () => void {
  cacheResetListeners.add(listener);
  return () => {
    cacheResetListeners.delete(listener);
  };
}

export function getMediaCacheResetVersion(): number {
  return cacheResetVersion;
}

/**
 * 按契约口径归类素材加载失败原因（纯函数，供加载分支与单测直接调用）。
 * 优先级：file: 本地文件读取受限 > MediaError.code === 4 解码失败 > 超时 > 其它。
 */
export function classifyMediaError(input: {
  url: string;
  mediaErrorCode?: number | null;
  isTimeout?: boolean;
}): { code: MediaLoadFailure['code']; message: string } {
  const url = typeof input?.url === 'string' ? input.url.trim() : '';
  // 证据明确的超时与解码失败优先于 file: 泛化归类，避免把损坏文件误报成权限问题
  if (input?.mediaErrorCode === 4) {
    return {
      code: 'decode-error',
      message: '媒体编码不受支持或文件已损坏（MediaError code=4）',
    };
  }
  if (input?.isTimeout) {
    return {
      code: 'timeout',
      message: '媒体加载超时，未能在限定时间内加载并解码首帧',
    };
  }
  if (/^file:/i.test(url)) {
    return {
      code: 'permission-denied',
      message: '无法读取本地文件，可能被 macOS 隐私与安全性权限拦截，或文件已被移动',
    };
  }
  if (typeof input?.mediaErrorCode === 'number' && input.mediaErrorCode > 0) {
    return {
      code: 'unknown',
      message: `媒体加载失败（MediaError code=${input.mediaErrorCode}）`,
    };
  }
  return {
    code: 'unknown',
    message: '媒体加载失败，请检查文件路径、网络连接或素材格式',
  };
}

/**
 * 等待指定素材全部进入终态（ready 或 error），或超时返回。
 * 返回本次等待结束后的失败清单（只含入参 assetIds 范围内的失败项）。
 */
export function waitForMediaSettled(
  assetIds: readonly string[],
  timeoutMs = 8000,
): Promise<MediaLoadFailure[]> {
  const ids = Array.from(new Set(assetIds ?? []));
  const wanted = new Set(ids);

  const collectFailures = (): MediaLoadFailure[] =>
    getMediaLoadFailures().filter(
      (item) =>
        wanted.has(item.assetId) && getMediaTextureSnapshot(item.assetId).status !== 'ready',
    );

  const allSettled = (): boolean =>
    ids.every((id) => {
      const status = getMediaTextureSnapshot(id).status;
      return status === 'ready' || status === 'error';
    });

  if (ids.length === 0) return Promise.resolve([]);
  if (allSettled()) return Promise.resolve(collectFailures());

  const effectiveTimeout = Number.isFinite(timeoutMs) ? Math.max(0, timeoutMs) : 8000;
  return new Promise<MediaLoadFailure[]>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let unsubscribe: () => void = noop;

    const finish = (timedOut: boolean): void => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      unsubscribe();
      const failures = collectFailures();
      if (!timedOut) {
        resolve(failures);
        return;
      }
      // 超时出口：把仍未进入终态且尚无失败记录的素材补记为 timeout，
      // 否则调用方拿到空数组会误记「素材就绪」并导出空白画面
      const reported = new Set(failures.map((item) => item.assetId));
      const assets = useSceneStore.getState().assets;
      for (const id of ids) {
        if (reported.has(id)) continue;
        const status = getMediaTextureSnapshot(id).status;
        if (status === 'ready' || status === 'error') continue;
        const asset = assets.find((item) => item.id === id);
        const classified = classifyMediaError({ url: asset?.url ?? '', isTimeout: true });
        failures.push({
          assetId: id,
          name: asset?.name ?? id,
          url: summarizeMediaUrl(asset?.url ?? ''),
          code: classified.code,
          message: classified.message,
        });
      }
      resolve(failures);
    };

    const check = (): void => {
      if (allSettled()) finish(false);
    };

    unsubscribe = subscribeMediaLoadState(check);
    timer = setTimeout(() => finish(true), effectiveTimeout);
    // 订阅后复检一次，覆盖订阅前瞬间完成的同步状态跃迁
    check();
  });
}

function formatByteSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${bytes}B`;
}

/** 失败登记用 URL 摘要：data: 只保留 MIME 头与体积，避免把数 MB base64 塞进登记表 */
function summarizeMediaUrl(url: string): string {
  const trimmed = url.trim();
  if (/^data:/i.test(trimmed)) {
    const comma = trimmed.indexOf(',');
    const rawHeader = comma > 0 ? trimmed.slice(0, comma) : 'data:';
    const header = rawHeader.length > 80 ? rawHeader.slice(0, 80) : rawHeader;
    const payloadLength = comma >= 0 ? Math.max(0, trimmed.length - comma - 1) : 0;
    const bytes = /;base64/i.test(header) ? Math.round(payloadLength * 0.75) : payloadLength;
    return `${header},…(${formatByteSize(bytes)})`;
  }
  if (trimmed.length > MAX_REPORTED_URL_LENGTH) {
    return `${trimmed.slice(0, MAX_REPORTED_URL_LENGTH)}…(${trimmed.length} chars)`;
  }
  return trimmed;
}

function clearMediaFailure(assetId: string): boolean {
  return mediaFailures.delete(assetId);
}

function recordEntryFailure(
  entry: CacheEntry,
  asset: MediaAsset,
  info: { mediaErrorCode?: number | null; isTimeout?: boolean; detail?: string },
): void {
  const classified = classifyMediaError({
    url: asset.url,
    mediaErrorCode: info.mediaErrorCode ?? null,
    isTimeout: info.isTimeout ?? false,
  });
  const message = info.detail ? `${classified.message}（${info.detail}）` : classified.message;
  mediaFailures.set(
    asset.id,
    Object.freeze({
      assetId: asset.id,
      name: asset.name,
      url: summarizeMediaUrl(asset.url),
      code: classified.code,
      message,
    }),
  );
  entry.status = 'error';
  entry.error = `${asset.kind === 'image' ? '图片' : '视频'}加载失败：${asset.name}（${message}）`;
  // publishSnapshot 内部会触发 notifyMediaLoadState，保证监听器读到的失败表已是最新
  publishSnapshot(entry);
  settleIfUnreferenced(entry);
}

// ───────────────────────── 内部生命周期 ─────────────────────────

function assetDeclaredAspect(asset: MediaAsset): number {
  return asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 1;
}

function clearIdleTimer(entry: CacheEntry): void {
  if (entry.idleTimer !== null) {
    clearTimeout(entry.idleTimer);
    entry.idleTimer = null;
  }
}

function clearScrubTimer(entry: CacheEntry): void {
  if (entry.scrubTimer !== null) {
    clearTimeout(entry.scrubTimer);
    entry.scrubTimer = null;
  }
}

function scheduleIdleEviction(entry: CacheEntry): void {
  clearIdleTimer(entry);
  entry.idleTimer = setTimeout(() => {
    entry.idleTimer = null;
    if (entry.refCount === 0 && cache.get(entry.id) === entry) {
      destroyEntry(entry);
    }
  }, IDLE_EVICT_MS);
}

function ensureEntry(asset: MediaAsset): CacheEntry {
  const existing = cache.get(asset.id);
  if (existing) {
    if (existing.url === asset.url && existing.kind === asset.kind) {
      return existing;
    }
    // 同一 id 换了 url 或类型：先彻底销毁旧条目再重建
    destroyEntry(existing);
  }

  const aspect = assetDeclaredAspect(asset);
  const entry: CacheEntry = {
    id: asset.id,
    url: asset.url,
    kind: asset.kind,
    refCount: 0,
    status: 'loading',
    texture: null,
    aspect,
    error: null,
    snapshot: Object.freeze({ status: 'loading', texture: null, aspect, error: null }),
    cancelLoad: null,
    video: null,
    videoCleanup: null,
    idleTimer: null,
    scrubTimer: null,
    lastScrubSeekAt: 0,
    exportSeekActive: 0,
    generation: 0,
  };
  cache.set(asset.id, entry);
  // 同 id 重新导入/重试：开始新一次加载时清掉上一轮失败记录，成功或再次失败由后续回调落定
  clearMediaFailure(asset.id);
  notify(asset.id);
  notifyMediaLoadState();

  if (asset.kind === 'video') {
    startVideoLoad(entry, asset);
  } else {
    startImageLoad(entry, asset);
  }
  return entry;
}

function releaseEntry(entry: CacheEntry): void {
  if (cache.get(entry.id) !== entry) return;
  entry.refCount = Math.max(0, entry.refCount - 1);
  if (entry.refCount > 0) return;

  if (entry.status === 'loading') {
    // 组件在加载完成前卸载：立即中断 Image / video 请求，杜绝悬空加载与内存泄漏
    destroyEntry(entry);
    return;
  }

  // 已就绪/失败的条目进入空闲宽限期；视频先暂停解码以节省 CPU 与电量
  if (entry.video && !entry.video.paused) {
    entry.video.pause();
  }
  clearScrubTimer(entry);
  scheduleIdleEviction(entry);
}

function destroyEntry(entry: CacheEntry): void {
  entry.generation += 1;
  clearIdleTimer(entry);
  clearScrubTimer(entry);

  if (entry.cancelLoad) {
    const cancel = entry.cancelLoad;
    entry.cancelLoad = null;
    cancel();
  }

  if (entry.videoCleanup) {
    // 先移除运行期监听（如 seeked），防止后续 video.load()/src 清空触发已释放纹理回调
    const cleanupVideoListeners = entry.videoCleanup;
    entry.videoCleanup = null;
    cleanupVideoListeners();
  }

  if (entry.texture) {
    entry.texture.dispose();
    entry.texture = null;
  }

  if (entry.video) {
    cleanupVideoElement(entry.video);
    entry.video = null;
  }

  entry.status = 'idle';
  entry.error = null;
  if (cache.get(entry.id) === entry) {
    cache.delete(entry.id);
  }
  notify(entry.id);
  teardownStoreSubscriptionIfIdle();
}

function isAlive(entry: CacheEntry, generation: number): boolean {
  return entry.generation === generation && cache.get(entry.id) === entry;
}

function settleIfUnreferenced(entry: CacheEntry): void {
  // 命令式 loadMediaTexture 加载完成后若无组件持有引用，也纳入空闲回收，避免显存常驻
  if (entry.refCount === 0) {
    scheduleIdleEviction(entry);
  }
}

// ───────────────────────── 图片加载 ─────────────────────────

function shouldUseAnonymousCors(url: string): boolean {
  // 仅对 http(s) 远程资源开启 CORS；file: / data: / blob: 一律不设 crossOrigin：
  // 打包版页面本身是 file://（opaque origin），对这些协议设置 crossOrigin="anonymous"
  // 会因缺少 CORS 头直接加载失败，或污染画布导致 drawImage / toBlob 抛 SecurityError。
  return /^https?:\/\//i.test(url.trim());
}

function configureImageTexture(tex: THREE.Texture): void {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = TEXTURE_ANISOTROPY;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
}

function startImageLoad(entry: CacheEntry, asset: MediaAsset): void {
  const generation = entry.generation;
  let img: HTMLImageElement;
  try {
    img = new Image();
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    recordEntryFailure(entry, asset, { detail: reason });
    return;
  }
  if (shouldUseAnonymousCors(asset.url)) {
    img.crossOrigin = 'anonymous';
  }
  img.decoding = 'async';

  let loadTimer: ReturnType<typeof setTimeout> | null = null;

  const detach = (): void => {
    if (loadTimer !== null) {
      clearTimeout(loadTimer);
      loadTimer = null;
    }
    img.onload = null;
    img.onerror = null;
  };

  entry.cancelLoad = () => {
    detach();
    // 置空 src 可中断浏览器尚未完成的网络请求与解码
    img.src = '';
  };

  img.onload = () => {
    detach();
    entry.cancelLoad = null;
    if (!isAlive(entry, generation)) {
      img.src = '';
      return;
    }
    const tex = new THREE.Texture(img);
    tex.name = `media:${asset.name}`;
    configureImageTexture(tex);

    const w = img.naturalWidth || asset.width || 1;
    const h = img.naturalHeight || asset.height || 1;
    entry.texture = tex;
    entry.aspect = w / h;
    entry.status = 'ready';
    entry.error = null;
    clearMediaFailure(entry.id);
    publishSnapshot(entry);
    settleIfUnreferenced(entry);
  };

  img.onerror = () => {
    detach();
    entry.cancelLoad = null;
    if (!isAlive(entry, generation)) return;
    img.src = '';
    recordEntryFailure(entry, asset, {});
  };

  loadTimer = setTimeout(() => {
    entry.cancelLoad = null;
    detach();
    if (!isAlive(entry, generation)) return;
    img.src = '';
    recordEntryFailure(entry, asset, { isTimeout: true });
  }, IMAGE_LOAD_TIMEOUT_MS);

  try {
    img.src = asset.url;
  } catch (err) {
    entry.cancelLoad = null;
    detach();
    if (!isAlive(entry, generation)) return;
    const reason = err instanceof Error ? err.message : String(err);
    recordEntryFailure(entry, asset, { detail: reason });
  }
}

// ───────────────────────── 视频加载与播放同步 ─────────────────────────

function configureVideoTexture(tex: THREE.VideoTexture): void {
  // 与图片纹理保持一致使用 sRGB，避免 H.264 画面在 sRGB 输出管线下发灰/偏暗
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = TEXTURE_ANISOTROPY;
  // VideoTexture 每帧都会触发上传，开启 mipmap 会导致每帧额外执行 gl.generateMipmap，
  // 因此视频保持 LinearFilter + generateMipmaps = false（Three.js 官方默认策略）。
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  // Three r187 的 VideoTexture 在支持 requestVideoFrameCallback 时，构造函数只注册回调而不同步置脏；
  // 此处视频已确认 readyState >= 2，显式标记 needsUpdate 确保首帧立即上传 GPU（version 0 不会触发贴图上传）。
  tex.needsUpdate = true;
}

function cleanupVideoElement(video: HTMLVideoElement): void {
  try {
    video.pause();
  } catch {
    // 忽略某些内核在元素已销毁时抛出的异常
  }
  video.removeAttribute('src');
  try {
    // 调用 load() 强制浏览器立即释放解码器与缓冲区
    video.load();
  } catch {
    // 忽略
  }
  // 移除离屏辅助节点，确保释放后 DOM 中无残留 <video>
  try {
    video.remove();
  } catch {
    // 忽略
  }
}

function startVideoLoad(entry: CacheEntry, asset: MediaAsset): void {
  const generation = entry.generation;
  let video: HTMLVideoElement;
  try {
    video = document.createElement('video');
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    recordEntryFailure(entry, asset, { detail: reason });
    return;
  }
  // muted / defaultMuted / playsInline 必须在设置 src 与任何 play() 之前就绪，满足自动播放策略
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.setAttribute('muted', '');
  video.setAttribute('loop', '');
  video.setAttribute('playsinline', '');
  // 仅 http(s) 设置 crossOrigin；file:/data:/blob: 不设，避免打包版 file:// 下加载失败或污染画布
  if (shouldUseAnonymousCors(asset.url)) {
    video.crossOrigin = 'anonymous';
  }
  // 不能用 display:none：Three r187 VideoTexture 的播放帧上传依赖 requestVideoFrameCallback（rVFC），
  // 而 display:none / 未挂载的 video 在 Chromium 下可能不触发 rVFC 或被后台视频轨优化停掉解码，导致卡首帧。
  // 改为挂载到 body 的可合成 2×2 全透明、不可交互节点（位于视口内，避免离屏裁剪）。
  video.style.position = 'fixed';
  video.style.left = '0';
  video.style.bottom = '0';
  video.style.width = '2px';
  video.style.height = '2px';
  video.style.opacity = '0';
  video.style.pointerEvents = 'none';
  video.style.zIndex = '2147483647';
  try {
    document.body?.appendChild(video);
  } catch {
    // 极端非 DOM 测试环境下挂载失败也不阻断纹理创建（释放阶段仍会 pause/清 src/load）
  }
  entry.video = video;

  let settledLoad = false;
  let loadTimer: ReturnType<typeof setTimeout> | null = null;

  const detach = (): void => {
    if (loadTimer !== null) {
      clearTimeout(loadTimer);
      loadTimer = null;
    }
    video.removeEventListener('loadeddata', onReady);
    video.removeEventListener('canplay', onReady);
    video.removeEventListener('error', onError);
  };

  const failLoad = (info: {
    mediaErrorCode?: number | null;
    isTimeout?: boolean;
    detail?: string;
  }): void => {
    if (settledLoad) return;
    settledLoad = true;
    detach();
    entry.cancelLoad = null;
    cleanupVideoElement(video);
    if (!isAlive(entry, generation)) return;
    if (entry.video === video) entry.video = null;
    recordEntryFailure(entry, asset, info);
  };

  const onReady = (): void => {
    // loadedmetadata 阶段 readyState 可能仅为 1（无解码画面），此时建 VideoTexture 必黑屏；
    // 仅当 loadeddata / canplay 触发且 readyState >= 2（HAVE_CURRENT_DATA）才允许标记 ready。
    if (settledLoad || video.readyState < 2) return;
    settledLoad = true;
    detach();
    entry.cancelLoad = null;
    if (!isAlive(entry, generation)) {
      cleanupVideoElement(video);
      return;
    }
    const tex = new THREE.VideoTexture(video);
    tex.name = `media:${asset.name}`;
    configureVideoTexture(tex);

    // 暂停/拖动/导出逐帧 seek 完成后，rVFC 不一定会为非播放态 video 回调；
    // 在 seeked 时补标 needsUpdate，确保新帧在下一帧 WebGL 渲染时必定上传。
    const markTextureDirty = (): void => {
      if (isAlive(entry, generation) && entry.texture === tex && video.readyState >= 2) {
        tex.needsUpdate = true;
      }
    };
    video.addEventListener('seeked', markTextureDirty);
    // seeked 时若仍处于解码中（readyState<2），loadeddata 就绪后再补一次上传标记
    video.addEventListener('loadeddata', markTextureDirty);
    entry.videoCleanup = () => {
      video.removeEventListener('seeked', markTextureDirty);
      video.removeEventListener('loadeddata', markTextureDirty);
    };

    const w = video.videoWidth || asset.width || 16;
    const h = video.videoHeight || asset.height || 9;
    entry.texture = tex;
    entry.aspect = w / h;
    entry.status = 'ready';
    entry.error = null;
    clearMediaFailure(entry.id);
    ensureStoreSubscription();
    publishSnapshot(entry);
    syncVideoEntry(entry, useSceneStore.getState(), true);
    settleIfUnreferenced(entry);
  };

  const onError = (): void => {
    const code = video.error?.code ?? null;
    failLoad({ mediaErrorCode: code });
  };

  entry.cancelLoad = () => {
    settledLoad = true;
    detach();
    cleanupVideoElement(video);
  };

  video.addEventListener('loadeddata', onReady);
  video.addEventListener('canplay', onReady);
  video.addEventListener('error', onError);

  loadTimer = setTimeout(() => {
    failLoad({ isTimeout: true });
  }, VIDEO_LOAD_TIMEOUT_MS);

  try {
    video.src = asset.url;
    video.load();
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    failLoad({ detail: reason });
  }
}

function hasVideoEntries(): boolean {
  for (const entry of cache.values()) {
    if (entry.kind === 'video') return true;
  }
  return false;
}

function ensureStoreSubscription(): void {
  if (storeUnsubscribe !== null) return;
  storeUnsubscribe = useSceneStore.subscribe((state, prev) => {
    const playingChanged = state.timeline.playing !== prev.timeline.playing;
    const playheadChanged = state.playhead !== prev.playhead;
    const exportingChanged = state.exporting !== prev.exporting;
    const durationChanged = state.timeline.duration !== prev.timeline.duration;
    if (!playingChanged && !playheadChanged && !exportingChanged && !durationChanged) return;

    const forceSync = playingChanged || exportingChanged;
    for (const entry of cache.values()) {
      if (entry.kind === 'video' && entry.status === 'ready' && entry.video) {
        syncVideoEntry(entry, state, forceSync);
      }
    }
  });
}

function teardownStoreSubscriptionIfIdle(): void {
  if (storeUnsubscribe !== null && !hasVideoEntries()) {
    teardownStoreSubscription();
  }
}

function teardownStoreSubscription(): void {
  if (storeUnsubscribe !== null) {
    storeUnsubscribe();
    storeUnsubscribe = null;
  }
}

/**
 * 把全局 playhead 映射到视频本地时间：
 * - 视频时长大于时间轴：时间轴每次回绕（playhead 归零）都会令 target 归零，漂移检测随即把视频 seek 回开头；
 * - 视频时长小于时间轴：playhead % videoDuration 与 video.loop 的循环节奏一致，保持循环同步。
 */
export function computeSyncedVideoTime(playhead: number, videoDuration: number): number {
  const t = Number.isFinite(playhead) ? Math.max(0, playhead) : 0;
  if (!Number.isFinite(videoDuration) || videoDuration <= 0) return t;
  const wrapped = t % videoDuration;
  return wrapped < 0 ? wrapped + videoDuration : wrapped;
}

/**
 * 导出逐帧渲染前，把所有就绪的视频贴图精确 seek 到指定时间轴时刻并等待解码完成。
 *
 * 为什么必须单独提供：`renderFrameAt(time)` 只写姿态总线、不更新 `store.playhead`，
 * 而导出期间 `exporting` 恒为 `true` 不会反复触发 store 订阅，若不在此显式 seek 并等待
 * `seeked`，视频贴图在整段成片里会冻在导出开始时的那一帧。
 */
export async function seekVideosForExport(time: number, timeoutMs = 3000): Promise<void> {
  const jobs: Promise<void>[] = [];
  // 只同步当前可见对象引用的视频：已隐藏但仍在 15s 空闲宽限期内的视频不参与渲染，
  // 若一并 seek，其解码失败或宽限期到期驱逐会误中止整次导出
  const visibleIds = new Set(collectVisibleAssetIds());

  for (const entry of cache.values()) {
    if (entry.kind !== 'video' || entry.status !== 'ready') continue;
    if (!visibleIds.has(entry.id)) continue;
    const video = entry.video;
    if (!video || video.readyState < 1) continue;

    // 导出必须确定性：先暂停，清掉任何待触发的 scrub 尾随定时器，避免自由播放/拖拽抢占逐帧抓帧
    clearScrubTimer(entry);
    if (!video.paused) video.pause();

    const rawTarget = computeSyncedVideoTime(time, video.duration);
    const target = rawTarget === 0 ? firstFrameNudgeFor(video.duration) : rawTarget;

    // 快速返回必须同时满足：目标时间已一致、没有正在进行的 seek、且已解码出画面数据
    if (Math.abs(video.currentTime - target) <= 1e-4 && !video.seeking && video.readyState >= 2) {
      if (entry.texture) entry.texture.needsUpdate = true;
      continue;
    }

    const stateAtStart = useSceneStore.getState();
    const label = stateAtStart.assets.find((item) => item.id === entry.id)?.name ?? entry.id;
    // 仅真实导出（exporting=true）结束后才把迟到完成的 seek 拉回 store.playhead；
    // 非导出态直接调用 seekVideosForExport（步进/单测）必须停留在指定 time，不被回拉。
    const realignAfterExport = stateAtStart.exporting;
    entry.exportSeekActive += 1;
    jobs.push(
      seekVideoEntryForExport(entry, video, target, label, timeoutMs).finally(() => {
        entry.exportSeekActive = Math.max(0, entry.exportSeekActive - 1);
        if (
          entry.exportSeekActive === 0 &&
          realignAfterExport &&
          cache.get(entry.id) === entry &&
          entry.video === video &&
          !useSceneStore.getState().exporting
        ) {
          // 导出中途失败/取消时 Promise.all 提前 reject，晚完成的 seek 在 exporting=false 后才收尾：
          // 此处补一次对齐，避免预览残留非 playhead 帧。
          syncVideoEntry(entry, useSceneStore.getState(), true);
        }
      }),
    );
  }

  if (jobs.length > 0) await Promise.all(jobs);
}

/**
 * 单条视频的确定性 seek：明确区分「成功 / 解码错误 / 超时」，失败一律 reject，
 * 绝不让未解码或损坏的画面静默混进成片。超时允许一次有界重试。
 */
async function seekVideoEntryForExport(
  entry: CacheEntry,
  video: HTMLVideoElement,
  target: number,
  label: string,
  timeoutMs: number,
): Promise<void> {
  // 条目被驱逐或被同 id 重载替换后，旧 video 实例的一切事件都不再代表当前素材
  const isStale = (): boolean => cache.get(entry.id) !== entry || entry.video !== video;

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (isStale()) return;

    const outcome = await new Promise<'ok' | 'timeout' | 'evicted'>((resolve, reject) => {
      let settled = false;
      const cleanup = (): void => {
        clearTimeout(timer);
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('loadeddata', onLoadedData);
        video.removeEventListener('error', onError);
      };
      const tryResolveDecoded = (): void => {
        if (settled) return;
        // 等待期间素材可能已被驱逐或重载，此时不应再写旧纹理
        if (isStale() || !entry.texture) {
          settled = true;
          cleanup();
          resolve('evicted');
          return;
        }
        // seeked 事件本身不保证当前帧已解码到 HAVE_CURRENT_DATA；未就绪时继续等 loadeddata 或超时重试
        if (video.seeking || video.readyState < 2) return;
        settled = true;
        cleanup();
        entry.texture.needsUpdate = true;
        resolve('ok');
      };
      const onSeeked = (): void => {
        tryResolveDecoded();
      };
      const onLoadedData = (): void => {
        tryResolveDecoded();
      };
      const onError = (): void => {
        if (settled) return;
        settled = true;
        cleanup();
        // 驱逐过程会清空 src 并 load()，可能触发旧实例的 error，不应算作导出失败
        if (isStale()) {
          resolve('evicted');
          return;
        }
        reject(
          new Error(
            `视频素材 ${label} 在 ${target.toFixed(3)}s 处解码失败，已中止导出以避免产出错误画面`,
          ),
        );
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        // 宽限期到期驱逐会让 seeked 永不触发；已驱逐的旧实例直接结束，不重试也不报错
        resolve(isStale() ? 'evicted' : 'timeout');
      }, timeoutMs);

      video.addEventListener('seeked', onSeeked);
      video.addEventListener('loadeddata', onLoadedData);
      video.addEventListener('error', onError);
      try {
        video.currentTime = target;
      } catch (err) {
        if (settled) return;
        settled = true;
        cleanup();
        if (isStale()) {
          resolve('evicted');
          return;
        }
        reject(
          new Error(
            `视频素材 ${label} 无法定位到 ${target.toFixed(3)}s：${err instanceof Error ? err.message : String(err)}`,
          ),
        );
      }
    });

    if (outcome === 'ok' || outcome === 'evicted') return;
    if (isStale()) return;
  }

  throw new Error(
    `视频素材 ${label} 在 ${target.toFixed(3)}s 处解码超时，已中止导出以避免产出空白或重复帧`,
  );
}

function safeSeek(video: HTMLVideoElement, time: number): void {
  try {
    // 已在目标位置时重复写 currentTime 也会触发一次完整 seek，打断刚发起的 play() 或造成解码抖动
    if (Math.abs(video.currentTime - time) < 1e-4) return;
    // 不用 fastSeek：它会对齐到最近关键帧，样机展示需要精确画面
    video.currentTime = time;
  } catch {
    // metadata 未就绪或 src 已清空时赋值可能抛 InvalidStateError，忽略
  }
}

/** 计算首帧安全落点：极短片段按半个时长收敛，正常片段取 1ms */
function firstFrameNudgeFor(duration: number): number {
  return Number.isFinite(duration) && duration > 0
    ? Math.min(FIRST_FRAME_NUDGE_SECONDS, duration * 0.5)
    : FIRST_FRAME_NUDGE_SECONDS;
}

/** 日志用地址摘要：dataURL 只打印 MIME 头，避免把数 MB 的 base64 刷进控制台 */
function describeVideoSource(video: HTMLVideoElement): string {
  const src = video.currentSrc || video.src || '(empty)';
  if (src.startsWith('data:')) {
    const comma = src.indexOf(',');
    const head = comma > 0 ? src.slice(0, comma) : 'data:';
    return `${head},…(${src.length} chars)`;
  }
  return src.length > 200 ? `${src.slice(0, 200)}…` : src;
}

function safePlay(video: HTMLVideoElement, debugLabel?: string): void {
  const tag = debugLabel ? `${debugLabel} ` : '';
  try {
    // 每次 play() 前显式重申静音：自动播放策略按 muted 状态放行，否则可能抛 NotAllowedError
    video.muted = true;
    video.defaultMuted = true;
    // H.264 含 B 帧或 MP4 编辑列表时，精确 0s 可能落在首帧 PTS 之前而无有效画面；
    // 在 play() 前把起点微调到 1ms，促使解码器输出真实首帧。
    if (video.readyState >= 1 && video.currentTime < FIRST_FRAME_NUDGE_SECONDS) {
      safeSeek(video, firstFrameNudgeFor(video.duration));
    }
    const p = video.play();
    if (p && typeof p.catch === 'function') {
      // 必须接住 Promise 拒绝，杜绝 unhandledrejection；按错误类型给出可诊断日志
      p.catch((err: unknown) => {
        const errName = err instanceof Error ? err.name : 'UnknownError';
        const detail = `${tag}src=${describeVideoSource(video)}, muted=${video.muted}, readyState=${video.readyState}`;
        if (errName === 'AbortError') {
          // pause() / 新 play() 抢占导致的 AbortError 属正常竞态，用 debug 记录即可
          console.debug(`[media/textureCache] 视频播放被后续暂停/切换打断（AbortError）：${detail}`);
          return;
        }
        if (errName === 'NotAllowedError') {
          console.warn(
            `[media/textureCache] 视频自动播放被策略拒绝（NotAllowedError，已确认 muted=true，可检查 Electron autoplayPolicy 或先由用户交互触发）：${detail}`,
            err,
          );
          return;
        }
        console.warn(`[media/textureCache] 视频 play() 被拒绝（${errName}）：${detail}`, err);
      });
    }
  } catch (err) {
    console.warn(`[media/textureCache] 视频 play() 同步抛错：${tag}src=${describeVideoSource(video)}`, err);
  }
}

function scheduleScrubTrailingSeek(entry: CacheEntry, video: HTMLVideoElement, delayMs: number): void {
  clearScrubTimer(entry);
  entry.scrubTimer = setTimeout(() => {
    entry.scrubTimer = null;
    if (
      cache.get(entry.id) !== entry ||
      entry.video !== video ||
      entry.refCount <= 0 ||
      entry.exportSeekActive > 0 ||
      video.readyState < 1
    ) {
      return;
    }
    const st = useSceneStore.getState();
    if (st.timeline.playing || st.exporting) return;
    const rawTarget = computeSyncedVideoTime(st.playhead, video.duration);
    const target = rawTarget === 0 ? firstFrameNudgeFor(video.duration) : rawTarget;
    if (Math.abs(video.currentTime - target) > SCRUB_SEEK_EPSILON) {
      entry.lastScrubSeekAt = performance.now();
      safeSeek(video, target);
    }
  }, delayMs);
}

function syncVideoEntry(entry: CacheEntry, state: SceneStoreState, forceSync: boolean): void {
  const video = entry.video;
  if (!video) return;

  // 每次同步决策先清掉旧的 scrub 尾随定时器（下面按需重排单次尾随，保证松手后精确落帧且不残留）
  clearScrubTimer(entry);

  // 现有的导出/空闲防自由播放机制（导出管线 setExporting(true) 触发 store 订阅走到这里）：
  // state.exporting 为 true、timeline 暂停或 refCount=0 时 shouldPlay=false，立即 pause 视频，不重新造并行播放控制。
  const shouldPlay = state.timeline.playing && !state.exporting && entry.refCount > 0;

  if (shouldPlay) {
    if (video.paused) safePlay(video, entry.id);
  } else if (!video.paused) {
    video.pause();
  }

  // HAVE_METADATA (1) 之前不允许 seek
  if (video.readyState < 1) return;
  // 导出逐帧精确 seek 进行中：定位权归 seekVideosForExport，避免预览 playhead 抢占解码器
  if (entry.exportSeekActive > 0) return;

  const rawTarget = computeSyncedVideoTime(state.playhead, video.duration);
  // 循环回绕到 0 时对齐到 1ms 安全落点，避免精确 0s seek 到首帧 PTS 之前出现黑帧
  const target =
    rawTarget === 0 ? firstFrameNudgeFor(video.duration) : rawTarget;

  if (state.exporting) {
    // 导出管线：视频已暂停，按 store playhead 对齐，seek 完成后由 onSeeked 标记纹理 needsUpdate
    if (Math.abs(video.currentTime - target) > EXPORT_SEEK_EPSILON) {
      safeSeek(video, target);
    }
    return;
  }

  if (!state.timeline.playing) {
    // 暂停 / 拖动时间轴：立即对齐（forceSync）或按节流间隔跟手 seek；
    // 被节流跳过的帧安排一次尾随对齐，保证松手后落在精确 playhead 帧而非残留 ≤20ms 误差。
    if (Math.abs(video.currentTime - target) <= SCRUB_SEEK_EPSILON) return;
    const now = performance.now();
    const elapsed = now - entry.lastScrubSeekAt;
    if (forceSync || (!video.seeking && elapsed >= SCRUB_SEEK_INTERVAL_MS)) {
      entry.lastScrubSeekAt = now;
      safeSeek(video, target);
      return;
    }
    scheduleScrubTrailingSeek(
      entry,
      video,
      Math.max(SCRUB_TRAILING_MIN_DELAY_MS, SCRUB_SEEK_INTERVAL_MS - elapsed),
    );
    return;
  }

  // 正常播放：让视频原生解码流畅播放，仅在漂移超阈值（如时间轴回绕、卡顿）时硬 seek 校正，
  // 避免每帧赋值 currentTime 造成解码器抖动与画面卡顿。
  const dur = video.duration;
  const rawDrift = Math.abs(video.currentTime - target);
  const drift =
    Number.isFinite(dur) && dur > 0 ? Math.min(rawDrift, Math.abs(dur - rawDrift)) : rawDrift;
  if (forceSync || drift > PLAYBACK_DRIFT_TOLERANCE) {
    safeSeek(video, target);
  }
}
