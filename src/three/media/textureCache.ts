/**
 * S08 media-mapping · 纹理缓存池（按 asset.id 引用计数）
 *
 * 职责：
 * 1. 图片：以 Image 加载并包装为 THREE.Texture（sRGB / anisotropy=8 / mipmap 三线性过滤）。
 * 2. 视频：创建隐藏 <video muted loop playsInline crossorigin="anonymous"> + THREE.VideoTexture，
 *    订阅全局 store 的 timeline.playing 同步播放/暂停，并与 playhead 对齐（按视频时长取模）。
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

/** 暂停/拖动时间轴时的最小 seek 阈值（秒），避免无意义的重复赋值 */
const SCRUB_SEEK_EPSILON = 0.02;

/** 导出逐帧渲染时的对齐精度（秒） */
const EXPORT_SEEK_EPSILON = 1e-3;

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
  idleTimer: ReturnType<typeof setTimeout> | null;
  /** 加载代次：条目被销毁/重建后，旧回调据此自弃 */
  generation: number;
}

const cache = new Map<string, CacheEntry>();
const listenersById = new Map<string, Set<() => void>>();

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

function publishSnapshot(entry: CacheEntry): void {
  entry.snapshot = Object.freeze({
    status: entry.status,
    texture: entry.texture,
    aspect: entry.aspect,
    error: entry.error,
  });
  notify(entry.id);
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
}

/** 释放全部缓存：销毁所有纹理、暂停并清空所有 video src、取消定时器、退订 store */
export function disposeMediaCache(): void {
  for (const entry of Array.from(cache.values())) {
    destroyEntry(entry);
  }
  cache.clear();
  teardownStoreSubscription();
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
    idleTimer: null,
    generation: 0,
  };
  cache.set(asset.id, entry);
  notify(asset.id);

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
  scheduleIdleEviction(entry);
}

function destroyEntry(entry: CacheEntry): void {
  entry.generation += 1;
  clearIdleTimer(entry);

  if (entry.cancelLoad) {
    const cancel = entry.cancelLoad;
    entry.cancelLoad = null;
    cancel();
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
  // 仅对 http(s) 资源开启 CORS；data: / blob: 天然同源安全，
  // 而 Electron 下的 file:// 响应没有 CORS 头，设置 crossOrigin 反而会导致加载失败。
  return /^https?:\/\//i.test(url);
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
  const img = new Image();
  if (shouldUseAnonymousCors(asset.url)) {
    img.crossOrigin = 'anonymous';
  }
  img.decoding = 'async';

  const detach = (): void => {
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
    publishSnapshot(entry);
    settleIfUnreferenced(entry);
  };

  img.onerror = () => {
    detach();
    entry.cancelLoad = null;
    if (!isAlive(entry, generation)) return;
    img.src = '';
    entry.status = 'error';
    entry.error = `图片加载失败：${asset.name}`;
    publishSnapshot(entry);
    settleIfUnreferenced(entry);
  };

  img.src = asset.url;
}

// ───────────────────────── 视频加载与播放同步 ─────────────────────────

function configureVideoTexture(tex: THREE.VideoTexture): void {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = TEXTURE_ANISOTROPY;
  // VideoTexture 每帧都会触发上传，开启 mipmap 会导致每帧额外执行 gl.generateMipmap，
  // 因此视频保持 LinearFilter + generateMipmaps = false（Three.js 官方默认策略）。
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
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
}

function startVideoLoad(entry: CacheEntry, asset: MediaAsset): void {
  const generation = entry.generation;
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.setAttribute('muted', '');
  video.setAttribute('loop', '');
  video.setAttribute('playsinline', '');
  if (!/^file:\/\//i.test(asset.url)) {
    video.crossOrigin = 'anonymous';
    video.setAttribute('crossorigin', 'anonymous');
  }
  video.style.display = 'none';
  entry.video = video;

  const detach = (): void => {
    video.removeEventListener('loadeddata', onReady);
    video.removeEventListener('error', onError);
  };

  const onReady = (): void => {
    detach();
    entry.cancelLoad = null;
    if (!isAlive(entry, generation)) {
      cleanupVideoElement(video);
      return;
    }
    const tex = new THREE.VideoTexture(video);
    tex.name = `media:${asset.name}`;
    configureVideoTexture(tex);

    const w = video.videoWidth || asset.width || 16;
    const h = video.videoHeight || asset.height || 9;
    entry.texture = tex;
    entry.aspect = w / h;
    entry.status = 'ready';
    entry.error = null;
    ensureStoreSubscription();
    publishSnapshot(entry);
    syncVideoEntry(entry, useSceneStore.getState(), true);
    settleIfUnreferenced(entry);
  };

  const onError = (): void => {
    detach();
    entry.cancelLoad = null;
    if (!isAlive(entry, generation)) return;
    entry.status = 'error';
    entry.error = `视频加载失败：${asset.name}`;
    publishSnapshot(entry);
    settleIfUnreferenced(entry);
  };

  entry.cancelLoad = () => {
    detach();
    cleanupVideoElement(video);
  };

  video.addEventListener('loadeddata', onReady, { once: true });
  video.addEventListener('error', onError, { once: true });
  video.src = asset.url;
  video.load();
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

function safeSeek(video: HTMLVideoElement, time: number): void {
  try {
    // 不用 fastSeek：它会对齐到最近关键帧，样机展示需要精确画面
    video.currentTime = time;
  } catch {
    // metadata 未就绪或 src 已清空时赋值可能抛 InvalidStateError，忽略
  }
}

function safePlay(video: HTMLVideoElement): void {
  try {
    const p = video.play();
    if (p && typeof p.catch === 'function') {
      // 忽略 pause() 打断 play() 产生的 AbortError 等
      p.catch(noop);
    }
  } catch {
    // 忽略
  }
}

function syncVideoEntry(entry: CacheEntry, state: SceneStoreState, forceSync: boolean): void {
  const video = entry.video;
  if (!video) return;

  // 空闲（refCount = 0）或导出逐帧渲染时不自动播放，避免后台解码或与导出帧竞争
  const shouldPlay = state.timeline.playing && !state.exporting && entry.refCount > 0;

  if (shouldPlay) {
    if (video.paused) safePlay(video);
  } else if (!video.paused) {
    video.pause();
  }

  // HAVE_METADATA (1) 之前不允许 seek
  if (video.readyState < 1) return;

  const target = computeSyncedVideoTime(state.playhead, video.duration);

  if (state.exporting) {
    // 导出管线：逐帧精确对齐
    if (Math.abs(video.currentTime - target) > EXPORT_SEEK_EPSILON) {
      safeSeek(video, target);
    }
    return;
  }

  if (!state.timeline.playing) {
    // 暂停 / 拖动时间轴：视频跟手 seek 到 playhead 对应帧
    if (forceSync || Math.abs(video.currentTime - target) > SCRUB_SEEK_EPSILON) {
      safeSeek(video, target);
    }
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
