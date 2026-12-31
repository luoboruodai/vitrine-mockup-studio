import {
  BufferTarget,
  EncodedPacket,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  type EncodedPacketSideData,
} from 'mediabunny';
import { GIFEncoder, applyPalette, prequantize, quantize } from 'gifenc';
import type { ExportSettings, MediaAsset, TextLayer, VideoFormat } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { getActiveCanvas, renderFrameAt } from '@/three/stage';
import {
  collectVisibleAssetIds,
  getMediaTextureSnapshot,
  waitForMediaSettled,
  type MediaLoadFailure,
} from '@/three/media';
import { evaluateAt } from '@/anim';
import { getModelErrorSummary, hasModelErrorBlockingExport } from '@/three/ModelErrorBoundary';
import { computeExportSize } from './sizing';
import { drawTextLayers, type AnyCanvas2DContext } from './textOverlay';
import {
  estimateVideoBitrate,
  hasWebCodecs,
  resolveVideoConfig,
} from './capabilities';
import {
  bytesToBlob,
  createAbortError,
  createCompositeCanvas,
  getViewportSize,
  nextAnimationFrame,
  normalizeFileName,
  throwIfAborted,
  type CompositeCanvas,
  type ExportResult,
} from './frame';

/** GIF 抽帧上限：超过 15fps 体积暴涨且多数播放器仍会降采样 */
const GIF_MAX_FPS = 15;
/** GIF 长边上限（像素），防止调色板量化 + LZW 把内存撑爆 */
const GIF_MAX_LONG_EDGE = 720;
/** GIF 总帧数上限，超长时长会自动进一步降帧 */
const GIF_MAX_FRAMES = 300;
/** 编码器背压阈值：待编码队列超过该值就等待 dequeue */
const MAX_ENCODE_QUEUE = 8;
/** 编码器可用性探测超时（毫秒）：isConfigSupported 正常在毫秒级返回，超时兜底防止驱动异常时静默卡死 */
const CONFIG_PROBE_TIMEOUT_MS = 15_000;
/** GIF 延迟最小厘秒数：Chrome/Firefox 会把 <20ms 的 GIF 帧延迟强制当作 100ms 播放 */
const GIF_MIN_DELAY_CS = 2;
/** GIF 延迟最大厘秒数：gifenc 用 writeUInt16 写入 delay/10，超出 65535 会截断回绕 */
const GIF_MAX_DELAY_CS = 0xffff;

const VIDEO_EXT: Record<VideoFormat, string> = {
  mp4: 'mp4',
  webm: 'webm',
  gif: 'gif',
};

const VIDEO_MIME: Record<VideoFormat, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  gif: 'image/gif',
};

/** 导出前等待素材进入终态的超时时间（毫秒），与媒体门禁契约对齐 */
const EXPORT_MEDIA_WAIT_TIMEOUT_MS = 8000;

const VIDEO_SOURCE_RE = /\.(mp4|mov|webm|m4v|ogv|avi|mkv|mpg|mpeg)(?:$|[?#])/i;

/** 当 S1 未提供可读原因时的中文兜底说明 */
function fallbackFailureReason(code: MediaLoadFailure['code']): string {
  switch (code) {
    case 'permission-denied':
      return '无法读取本地文件，可能被 macOS 隐私权限拦截';
    case 'not-found':
      return '文件不存在或已被移动';
    case 'decode-error':
      return '媒体解码失败，编码格式可能不受支持';
    case 'timeout':
      return `加载超时（${EXPORT_MEDIA_WAIT_TIMEOUT_MS / 1000} 秒内未就绪）`;
    default:
      return '未知加载错误';
  }
}

/** 判断失败素材是否为视频：优先查 store.assets 的 kind，缺失时按文件名 / URL 扩展名兜底 */
function isVideoFailure(failure: MediaLoadFailure, asset: MediaAsset | undefined): boolean {
  if (asset) return asset.kind === 'video';
  return VIDEO_SOURCE_RE.test(failure.name || '') || VIDEO_SOURCE_RE.test(failure.url || '');
}

/**
 * 导出抓帧前的素材门禁（GIF 与 MP4/WebM 分支共用）：
 * 等待被引用素材进入终态（ready / error），失败素材逐一弹 toast 指明具体素材与原因。
 * 任一视频素材失败或全部被引用素材失败时抛错中止导出（不产出空白成片）；
 * 仅部分图片失败时提示后继续导出。
 */
async function ensureExportMediaReady(): Promise<void> {
  const assetIds = collectVisibleAssetIds();
  if (assetIds.length === 0) return;

  const reported = await waitForMediaSettled(assetIds, EXPORT_MEDIA_WAIT_TIMEOUT_MS);
  const reportedById = new Map<string, MediaLoadFailure>();
  for (const item of reported ?? []) {
    if (!reportedById.has(item.assetId)) reportedById.set(item.assetId, item);
  }

  const assetById = new Map<string, MediaAsset>();
  for (const a of useSceneStore.getState().assets) assetById.set(a.id, a);

  // waitForMediaSettled 超时出口已会补记未就绪素材；这里再按快照复核一次作为兜底，
  // 确保任何仍未 ready 的素材都被按超时未就绪处理，不会抓出空白贴图。
  const failures: MediaLoadFailure[] = [];
  for (const id of assetIds) {
    const hit = reportedById.get(id);
    if (hit) {
      failures.push(hit);
      continue;
    }
    const snap = getMediaTextureSnapshot(id);
    if (snap.status === 'ready') continue;
    const asset = assetById.get(id);
    failures.push({
      assetId: id,
      name: asset?.name ?? id,
      url: asset?.url ?? '',
      code: snap.status === 'error' ? 'unknown' : 'timeout',
      message: fallbackFailureReason(snap.status === 'error' ? 'unknown' : 'timeout'),
    });
  }

  if (failures.length === 0) return;

  const failedIds = new Set<string>();
  const details: string[] = [];
  let hasVideoFailure = false;

  for (const failure of failures) {
    failedIds.add(failure.assetId);
    const asset = assetById.get(failure.assetId);
    const name = asset?.name || failure.name || failure.assetId;
    const reason = failure.message ? failure.message : fallbackFailureReason(failure.code);
    useSceneStore.getState().toast(`素材 ${name} 加载失败：${reason}`, 'error');

    if (isVideoFailure(failure, asset)) hasVideoFailure = true;
    details.push(`${name}：${reason}`);
  }

  const allFailed = assetIds.length > 0 && assetIds.every((id) => failedIds.has(id));
  if (hasVideoFailure || allFailed) {
    const summary = hasVideoFailure
      ? allFailed
        ? '全部被引用的素材均加载失败（含视频素材），已中止导出以避免产出空白成片'
        : '视频素材加载失败，已中止导出以避免产出空白成片'
      : '全部被引用的素材均加载失败，已中止导出以避免产出空白图片';
    throw new Error(`${summary}。失败明细：${details.join('；')}`);
  }
}

interface FrameRenderContext {
  /** 导出开始时的初始画布（仅作身份基准与初始尺寸参考，drawImage 前须重新校验当前活动画布） */
  sourceCanvas: HTMLCanvasElement;
  ctx: AnyCanvas2DContext;
  textLayers: readonly TextLayer[];
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  /** 非透明导出时的底色 */
  backgroundColor: string | null;
  /** 与 store 状态一致的快照，供 evaluateAt 计算文字动画 */
  stateSnapshot: ReturnType<typeof useSceneStore.getState>;
}

/** 导出途中模型抛错进入降级后，立即中止以免从缓存画布抓出缺件画面（走既有 catch/finally 清理） */
function throwIfModelErrorBlocksExport(): void {
  if (!hasModelErrorBlockingExport()) return;
  throw new Error(
    `${getModelErrorSummary()}，已中止导出以避免产出缺件画面，请先重试恢复模型`,
  );
}

/** 渲染第 `time` 秒的 3D 画面并合成 2D 文字图层到离屏画布 */
async function renderCompositeFrame(rc: FrameRenderContext, time: number): Promise<void> {
  // 与 still.ts 对齐：画布 drawing buffer 尺寸尚未初始化时先等一帧 rAF，避免 0×0 画布参与合成
  if (rc.sourceCanvas.width === 0 || rc.sourceCanvas.height === 0) {
    await nextAnimationFrame();
  }
  await renderFrameAt(time);

  // 渲染期间模型可能已抛错降级；读取源画布前立即检查阻断状态，不把缺件帧画进合成画布
  throwIfModelErrorBlocksExport();

  // 上下文丢失硬重建会替换活动 <canvas>；先查模型阻断（其守卫也会让 getter 返回 null），
  // 再核对当前活动画布身份，变化或为 null 都立即中止，绝不 drawImage 旧画布。
  const currentCanvas = getActiveCanvas();
  if (!currentCanvas || currentCanvas !== rc.sourceCanvas) {
    throw new Error(
      '导出期间 3D 画布已重建或暂不可用（可能因图形上下文丢失），已中止导出以避免输出旧帧或黑帧，请稍后重试',
    );
  }

  // 注意：renderFrameAt 内部已完成两次渲染并等待两帧 rAF 提交；这里与 still.ts 一样
  // 在它返回后同步复查并立即 drawImage，不插入 rAF / setTimeout（否则可能被后续 R3F 循环或合成步骤覆盖）。
  const { ctx, width, height } = rc;
  ctx.clearRect(0, 0, width, height);
  if (rc.backgroundColor) {
    ctx.fillStyle = rc.backgroundColor;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(currentCanvas, 0, 0, width, height);

  const pose = evaluateAt(rc.stateSnapshot, time);
  drawTextLayers(
    ctx,
    rc.textLayers,
    width,
    height,
    rc.viewportWidth,
    rc.viewportHeight,
    pose.textPatches,
  );
}

/**
 * 等待编码器 dequeue（背压控制），同时响应 AbortSignal 与编码器异步错误。
 * 编码器报错后不会再触发 dequeue，必须主动唤醒等待方，否则会永久挂起。
 */
function waitForDequeue(
  encoder: VideoEncoder,
  signal: AbortSignal | undefined,
  subscribeError: (fn: (err: unknown) => void) => () => void,
): Promise<void> {
  if (encoder.encodeQueueSize <= MAX_ENCODE_QUEUE) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    // 先占位：subscribeError 可能在赋值前同步回调 onError，避免 TDZ 报错
    let unsubscribeError: () => void = () => {};
    let done = false;
    const cleanup = (): void => {
      if (done) return;
      done = true;
      encoder.removeEventListener('dequeue', onDequeue);
      signal?.removeEventListener('abort', onAbort);
      unsubscribeError();
    };
    const onDequeue = (): void => {
      if (encoder.encodeQueueSize > MAX_ENCODE_QUEUE) return;
      cleanup();
      resolve();
    };
    const onAbort = (): void => {
      cleanup();
      reject(createAbortError());
    };
    const onError = (err: unknown): void => {
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    };
    unsubscribeError = subscribeError(onError);
    if (done) {
      // 已在 subscribeError 内同步失败，补做一次退订
      unsubscribeError();
      return;
    }
    encoder.addEventListener('dequeue', onDequeue);
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    // 兜底：若在注册监听前队列已排空
    if (encoder.encodeQueueSize <= MAX_ENCODE_QUEUE) {
      cleanup();
      resolve();
    }
  });
}

function closeEncoderSafely(encoder: VideoEncoder | null): void {
  if (!encoder) return;
  try {
    if (encoder.state !== 'closed') encoder.close();
  } catch {
    // 已关闭或状态异常时忽略
  }
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * 校验时间轴时长为有限正数。
 * 原因：原写法 `Math.max(0.1, duration || 3)` 无法拦截 `Infinity`（Infinity || 3 仍为 Infinity），
 * 会导致 `totalFrames = Infinity`，帧循环 `for (i < totalFrames)` 变成永不退出的死循环。
 */
function resolveTimelineDuration(rawDuration: number): number {
  return Number.isFinite(rawDuration) && rawDuration > 0 ? Math.max(0.1, rawDuration) : 3;
}

/**
 * 及时释放离屏合成画布的像素后备存储。
 * 原因：长边最高 4096 的画布单张约 67MB，批量切换多个画幅导出时若仅靠 GC 回收，
 * 显存/内存峰值会持续叠加；置 0 尺寸可在成功或异常路径立即释放底层 buffer。
 */
function releaseCompositeCanvas(canvas: CompositeCanvas | null): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // 释放失败不影响主流程异常抛出
  }
}

/**
 * 等待编码/封装异步操作完成，同时响应 AbortSignal 与编码器异步错误（subscribeError）。
 * 原因：`encoder.flush()` / `alphaEncoder.flush()` 一旦遇到编码器内部卡死或报错后未 reject flush 的实现，
 * 裸 `await` 会永久挂起且忽略用户取消。race 期间同步清理监听并吞掉迟到 reject，避免二次未处理异常。
 */
async function runGuarded<T>(
  work: Promise<T>,
  signal: AbortSignal | undefined,
  subscribeError: (fn: (err: unknown) => void) => () => void,
  getEncoderError: () => unknown,
): Promise<T> {
  throwIfAborted(signal);
  const existingError = getEncoderError();
  if (existingError !== null) throw existingError;

  // 提前给 work 挂拒绝兜底：若 race 已因取消/错误退出，迟到的 reject 不会变成 unhandledRejection
  void work.catch(() => {});

  let onAbort: () => void = () => {};
  let unsubscribeError: () => void = () => {};
  const gate = new Promise<never>((_, reject) => {
    onAbort = () => reject(createAbortError());
    unsubscribeError = subscribeError((err) => {
      reject(err instanceof Error ? err : new Error(String(err)));
    });
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
  });

  try {
    return await Promise.race([work, gate]);
  } finally {
    signal?.removeEventListener('abort', onAbort);
    unsubscribeError();
  }
}

/** 带超时的编码器配置探测，避免 isConfigSupported 挂起导致导出静默卡死 */
async function resolveVideoConfigWithTimeout(params: Parameters<typeof resolveVideoConfig>[0]) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          `视频编码器可用性检测超时（${Math.round(CONFIG_PROBE_TIMEOUT_MS / 1000)} 秒无响应），` +
            '请重试或改用 GIF / 静帧导出',
        ),
      );
    }, CONFIG_PROBE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([resolveVideoConfig(params), timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// ───────────────────────── GIF 分支 ─────────────────────────

async function exportGif(params: {
  settings: ExportSettings;
  aspect: string;
  sourceCanvas: HTMLCanvasElement;
  onProgress?: (p: number) => void;
  signal?: AbortSignal;
  startedAt: number;
}): Promise<ExportResult> {
  const { settings, aspect, sourceCanvas, onProgress, signal, startedAt } = params;
  const store = useSceneStore.getState();

  const viewport = getViewportSize(sourceCanvas);
  const longEdge = Math.min(settings.longEdge || GIF_MAX_LONG_EDGE, GIF_MAX_LONG_EDGE);
  // 奇数尺寸安全性：sizing.ts 的 computeExportSize 内部强制 toEven（且夹在 [2, 4096]），
  // 宽高必为偶数，不会把奇数宽高传给 LZW / I420 / 4:2:0 编码路径。
  const { width, height } = computeExportSize(longEdge, aspect, viewport.width, viewport.height);

  // 修复：duration 为 Infinity/NaN 时必须回退到有限正数，否则 totalFrames 会变成 Infinity 死循环。
  // 修复：原逻辑用 fps = Math.max(1, ...) 兜底，导致 duration > 300s 时 totalFrames 反而突破 GIF_MAX_FRAMES；
  // 改为先算总帧数并夹在 [1, GIF_MAX_FRAMES]，再按 duration / totalFrames 反推时间步长（分母 totalFrames >= 1，绝不除零）。
  const duration = resolveTimelineDuration(store.timeline.duration);
  const fps = Math.min(Math.max(1, Math.round(settings.fps) || 15), GIF_MAX_FPS);
  const totalFrames = Math.min(GIF_MAX_FRAMES, Math.max(1, Math.round(duration * fps)));
  const stepSeconds = duration / totalFrames;
  // GIF 延迟以 10ms（厘秒）为单位写入 uint16：对齐到厘秒、夹在 [2cs, 65535cs]，
  // 既避免 <20ms 被浏览器强制拉长为 100ms，也避免超长时间时 uint16 溢出回绕。
  const delayCs = Math.min(
    GIF_MAX_DELAY_CS,
    Math.max(GIF_MIN_DELAY_CS, Math.round((stepSeconds * 1000) / 10)),
  );
  const delayMs = delayCs * 10;
  const transparent = Boolean(settings.transparent);

  const { canvas: compositeCanvas, ctx } = createCompositeCanvas(width, height, true);
  try {
    const rc: FrameRenderContext = {
      sourceCanvas,
      ctx,
      textLayers: store.textLayers,
      width,
      height,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      backgroundColor: transparent ? null : store.backdrop.color || '#101014',
      stateSnapshot: store,
    };

    const gif = GIFEncoder();
    const pixelFormat = transparent ? 'rgba4444' : 'rgb565';

    for (let i = 0; i < totalFrames; i++) {
      throwIfAborted(signal);
      throwIfModelErrorBlocksExport();
      const t = i * stepSeconds;
      await renderCompositeFrame(rc, t);
      throwIfModelErrorBlocksExport();

      const rgba = ctx.getImageData(0, 0, width, height).data;
      // 轻度预量化，显著降低噪点导致的调色板抖动与 LZW 体积
      prequantize(rgba, {
        roundRGB: 5,
        roundAlpha: 10,
        oneBitAlpha: transparent ? 127 : null,
      });

      if (transparent) {
        // quantize(255) 最多产出 255 个唯一色，补 1 个透明色后仍 <= 256，不会触发 applyPalette 的超界报错
        const palette = quantize(rgba, 255, { format: pixelFormat, oneBitAlpha: true });
        let transparentIndex = palette.findIndex((c) => c.length > 3 && c[3] < 128);
        if (transparentIndex < 0) {
          palette.push([0, 0, 0, 0]);
          transparentIndex = palette.length - 1;
        }
        const index = applyPalette(rgba, palette, pixelFormat);
        // 修复：gifenc 的 nearestColorIndexRGBA 按 RGBA 欧氏距离选色，亮色透明像素 (a=0)
        // 到 [0,0,0,0] 的距离（含 RGB 差平方）可能大于到相近亮色不透明色（仅 alpha 差贡献 65025）的距离，
        // 导致透明像素被映射到不透明色、背景变成色块。这里对已二值化的 alpha=0 像素强制指向 transparentIndex。
        for (let p = 0, offset = 3; p < index.length; p++, offset += 4) {
          if (rgba[offset] < 128) index[p] = transparentIndex;
        }
        gif.writeFrame(index, width, height, {
          palette,
          delay: delayMs,
          transparent: true,
          transparentIndex,
          dispose: 2,
          repeat: 0,
        });
      } else {
        const palette = quantize(rgba, 256, { format: pixelFormat });
        const index = applyPalette(rgba, palette, pixelFormat);
        gif.writeFrame(index, width, height, {
          palette,
          delay: delayMs,
          repeat: 0,
        });
      }

      const progress = (i + 1) / totalFrames;
      onProgress?.(progress);
      useSceneStore.getState().setExporting(true, progress);
      await yieldToEventLoop();
    }

    throwIfAborted(signal);
    gif.finish();

    return {
      blob: bytesToBlob(gif.bytesView(), VIDEO_MIME.gif),
      fileName: normalizeFileName(settings.fileName, VIDEO_EXT.gif),
      mime: VIDEO_MIME.gif,
      width,
      height,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } finally {
    // 释放离屏画布后备存储（gif.bytesView 已在 bytesToBlob 内拷贝，不受释放影响）
    releaseCompositeCanvas(compositeCanvas);
  }
}

// ───────────────────── MP4 / WebM 分支 ─────────────────────

/**
 * 把 RGBA 像素打包成 I420 alpha 平面（Y = 原 alpha，UV = 128）。
 * 与 mediabunny 内部 ColorAlphaSplitter 的做法一致，供独立 alpha 编码器使用。
 */
function packAlphaPlaneI420(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array<ArrayBuffer> {
  const pixelCount = width * height;
  const chromaW = Math.ceil(width / 2);
  const chromaH = Math.ceil(height / 2);
  const buffer = new Uint8Array(new ArrayBuffer(pixelCount + chromaW * chromaH * 2));
  for (let i = 0, j = 3; i < pixelCount; i++, j += 4) {
    buffer[i] = rgba[j];
  }
  buffer.fill(128, pixelCount);
  return buffer;
}

async function exportEncodedVideo(params: {
  settings: ExportSettings;
  format: Exclude<VideoFormat, 'gif'>;
  aspect: string;
  sourceCanvas: HTMLCanvasElement;
  onProgress?: (p: number) => void;
  signal?: AbortSignal;
  startedAt: number;
}): Promise<ExportResult> {
  const { settings, format, aspect, sourceCanvas, onProgress, signal, startedAt } = params;
  const store = useSceneStore.getState();

  if (!hasWebCodecs()) {
    throw new Error('当前运行环境不支持 WebCodecs 视频编码，请升级客户端或改用 GIF / 静帧导出');
  }

  const viewport = getViewportSize(sourceCanvas);
  const { width, height } = computeExportSize(
    settings.longEdge,
    aspect,
    viewport.width,
    viewport.height,
  );
  const fps = Math.min(60, Math.max(1, Math.round(settings.fps || 30)));
  // 修复：与 GIF 分支同理，duration 若为非有限值（如 Infinity）会导致 totalFrames = Infinity 死循环
  const duration = resolveTimelineDuration(store.timeline.duration);
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const bitrate = estimateVideoBitrate(width, height, fps, settings.quality);

  // 透明通道仅 WebM（VP9 alpha）支持；MP4 请求透明时自动铺底色，避免导出成片发黑
  const wantAlpha = format === 'webm' && Boolean(settings.transparent);

  // 可用性检测失败返回 null 时下方给出明确中文报错；这里额外加超时兜底防止探测 promise 永久挂起
  const resolved = await resolveVideoConfigWithTimeout({
    format,
    width,
    height,
    fps,
    bitrate,
    transparent: wantAlpha,
  });

  if (!resolved) {
    if (format === 'mp4') {
      throw new Error(
        `当前设置不支持 MP4 导出（${width}×${height} @ ${fps}fps），请改选 WebM 或降低分辨率/帧率`,
      );
    }
    if (wantAlpha) {
      throw new Error(
        `当前设置不支持透明 WebM 导出（${width}×${height} @ ${fps}fps，需要 VP9），请降低分辨率/帧率或关闭透明背景`,
      );
    }
    throw new Error(
      `当前设置不支持 WebM 导出（${width}×${height} @ ${fps}fps），请降低分辨率/帧率或改用 GIF`,
    );
  }

  throwIfAborted(signal);

  const target = new BufferTarget();
  const output = new Output({
    format:
      format === 'mp4'
        ? new Mp4OutputFormat({ fastStart: 'in-memory' })
        : new WebMOutputFormat(),
    target,
  });

  const source = new EncodedVideoPacketSource(resolved.muxCodec);

  let encoder: VideoEncoder | null = null;
  let alphaEncoder: VideoEncoder | null = null;
  let compositeCanvas: CompositeCanvas | null = null;
  let encoderError: unknown = null;
  let muxChain: Promise<void> = Promise.resolve();
  /** 已推入颜色编码器、等待配对编码的 alpha 帧队列（用于异常路径兜底 close，绝不泄漏） */
  const pendingAlphaFrames: VideoFrame[] = [];
  /** 颜色编码输出队列，等待对应的 alpha chunk 配对 */
  const pendingColorChunks: { chunk: EncodedVideoChunk; meta?: EncodedVideoChunkMetadata }[] = [];

  /** 正在等待 dequeue 的回调，编码器报错时用来立刻唤醒它们 */
  const errorWaiters = new Set<(err: unknown) => void>();

  const subscribeError = (fn: (err: unknown) => void): (() => void) => {
    if (encoderError !== null) {
      fn(encoderError);
      return () => {};
    }
    errorWaiters.add(fn);
    return () => {
      errorWaiters.delete(fn);
    };
  };

  const recordError = (err: unknown): void => {
    if (encoderError === null) encoderError = err;
    for (const waiter of [...errorWaiters]) waiter(err);
    errorWaiters.clear();
  };

  const enqueuePacket = (
    chunk: EncodedVideoChunk,
    meta: EncodedVideoChunkMetadata | undefined,
    sideData?: EncodedPacketSideData,
  ): void => {
    muxChain = muxChain
      .then(async () => {
        const packet = EncodedPacket.fromEncodedChunk(chunk, sideData);
        await source.add(packet, meta);
      })
      .catch(recordError);
  };

  try {
    // 修复：addVideoTrack / output.start() 原先放在 try 之外，一旦抛错不会走统一的取消与清理分支。
    // 移入 try 内并由 catch 调用幂等的 output.cancel()，确保任何启动失败都释放封装器资源。
    output.addVideoTrack(source, {
      frameRate: fps,
      maximumPacketCount: totalFrames,
      canBeTransparent: wantAlpha,
    });
    await runGuarded(output.start(), signal, subscribeError, () => encoderError);

    if (wantAlpha) {
      // 颜色与 alpha 串联编码：颜色帧出包后再编码对应 alpha 帧，保证关键帧严格对齐
      alphaEncoder = new VideoEncoder({
        output: (alphaChunk) => {
          try {
            const color = pendingColorChunks.shift();
            if (!color) {
              // 原逻辑静默 return 会丢弃分片并破坏后续所有配对；改为显式记录错误让导出中止
              recordError(new Error('透明 WebM 编码失败：收到无法配对的 alpha 编码分片'));
              return;
            }
            const alphaData = new Uint8Array(new ArrayBuffer(alphaChunk.byteLength));
            alphaChunk.copyTo(alphaData);
            enqueuePacket(color.chunk, color.meta, { alpha: alphaData });
          } catch (err) {
            recordError(err);
          }
        },
        error: recordError,
      });
      alphaEncoder.configure(resolved.encoderConfig);

      encoder = new VideoEncoder({
        output: (chunk, meta) => {
          try {
            const alphaFrame = pendingAlphaFrames.shift();
            if (!alphaFrame) {
              enqueuePacket(chunk, meta);
              return;
            }
            pendingColorChunks.push({ chunk, meta });
            try {
              alphaEncoder?.encode(alphaFrame, { keyFrame: chunk.type === 'key' });
            } catch (err) {
              // 修复：alphaEncoder.encode 同步失败时必须撤回刚入队的颜色分片，
              // 否则 pendingColorChunks 会多出一个孤儿项，后续颜色与 alpha 全部错位配对。
              pendingColorChunks.pop();
              throw err;
            } finally {
              alphaFrame.close();
            }
          } catch (err) {
            recordError(err);
          }
        },
        error: recordError,
      });
    } else {
      encoder = new VideoEncoder({
        output: (chunk, meta) => enqueuePacket(chunk, meta),
        error: recordError,
      });
    }

    encoder.configure(resolved.encoderConfig);

    const composite = createCompositeCanvas(width, height, wantAlpha);
    compositeCanvas = composite.canvas;
    const { ctx } = composite;
    const rc: FrameRenderContext = {
      sourceCanvas,
      ctx,
      textLayers: store.textLayers,
      width,
      height,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      backgroundColor: wantAlpha ? null : store.backdrop.color || '#101014',
      stateSnapshot: store,
    };

    const keyFrameInterval = Math.max(1, Math.round(fps * 2));
    const frameDurationUs = Math.round(1_000_000 / fps);

    for (let i = 0; i < totalFrames; i++) {
      throwIfAborted(signal);
      throwIfModelErrorBlocksExport();
      if (encoderError !== null) throw encoderError;

      const t = i / fps;
      await renderCompositeFrame(rc, t);
      throwIfModelErrorBlocksExport();
      // 渲染期间编码器可能已经异步报错并关闭，先检查 encoderError 以免 encode 抛出掩盖根因的 InvalidStateError
      if (encoderError !== null) throw encoderError;

      const timestamp = Math.round((i * 1_000_000) / fps);
      const isKeyFrame = i % keyFrameInterval === 0;

      if (wantAlpha) {
        const rgba = ctx.getImageData(0, 0, width, height).data;
        const alphaBytes = packAlphaPlaneI420(rgba, width, height);
        // 拷贝一份 RGBX 像素给颜色帧，4th 字节被编码器忽略
        const colorBytes = new Uint8Array(new ArrayBuffer(rgba.byteLength));
        colorBytes.set(rgba);

        let colorFrame: VideoFrame | null = null;
        let alphaFrame: VideoFrame | null = null;
        let alphaPendingInQueue = false;
        try {
          colorFrame = new VideoFrame(colorBytes, {
            format: 'RGBX',
            codedWidth: width,
            codedHeight: height,
            timestamp,
            duration: frameDurationUs,
          });
          alphaFrame = new VideoFrame(alphaBytes, {
            format: 'I420',
            codedWidth: width,
            codedHeight: height,
            timestamp,
            duration: frameDurationUs,
            colorSpace: {
              fullRange: true,
              matrix: 'bt709',
              primaries: 'bt709',
              transfer: 'bt709',
            },
          });

          pendingAlphaFrames.push(alphaFrame);
          alphaPendingInQueue = true;
          encoder.encode(colorFrame, { keyFrame: isKeyFrame });
          // encode 成功后 alphaFrame 的所有权移交给 pendingAlphaFrames（由颜色 output 回调 shift 并 close）
          alphaPendingInQueue = false;
        } catch (err) {
          if (encoderError !== null) throw encoderError;
          throw err;
        } finally {
          // 修复：原先 colorFrame 在 try 外创建，若紧随其后的 new VideoFrame(alpha) 抛错，
          // colorFrame 不会被 close，造成 GPU/显存 VideoFrame 泄漏。统一在 finally 中回收。
          colorFrame?.close();
          if (alphaPendingInQueue && alphaFrame) {
            // encode 同步失败时该 alphaFrame 不会被颜色 output 消费，必须精确出队并关闭
            const idx = pendingAlphaFrames.lastIndexOf(alphaFrame);
            if (idx >= 0) pendingAlphaFrames.splice(idx, 1);
            alphaFrame.close();
          }
        }

        await waitForDequeue(encoder, signal, subscribeError);
        if (alphaEncoder) await waitForDequeue(alphaEncoder, signal, subscribeError);
      } else {
        const frame = new VideoFrame(ctx.canvas, {
          timestamp,
          duration: frameDurationUs,
        });
        try {
          encoder.encode(frame, { keyFrame: isKeyFrame });
        } catch (err) {
          if (encoderError !== null) throw encoderError;
          throw err;
        } finally {
          frame.close();
        }
        await waitForDequeue(encoder, signal, subscribeError);
      }

      const progress = (i + 1) / totalFrames;
      onProgress?.(progress);
      useSceneStore.getState().setExporting(true, progress);
    }

    throwIfAborted(signal);
    if (encoderError !== null) throw encoderError;

    // 修复：裸 await flush()/muxChain 既不响应 AbortSignal，也无法在编码器报错未 reject flush 时退出。
    // 通过 runGuarded 让 flush / 写包等待能被 AbortSignal 与编码器 error 事件立即唤醒。
    await runGuarded(encoder.flush(), signal, subscribeError, () => encoderError);
    if (alphaEncoder) {
      await runGuarded(alphaEncoder.flush(), signal, subscribeError, () => encoderError);
    }
    await runGuarded(muxChain, signal, subscribeError, () => encoderError);
    throwIfAborted(signal);
    if (encoderError !== null) throw encoderError;

    // 校验颜色与 alpha 分片一一配对：防止编码器少吐包时静默产出缺帧或 alpha 错位的 WebM
    if (wantAlpha && (pendingAlphaFrames.length > 0 || pendingColorChunks.length > 0)) {
      throw new Error(
        `透明 WebM 编码分片配对不完整（残留 ${pendingAlphaFrames.length} 个 alpha 帧、` +
          `${pendingColorChunks.length} 个颜色分片），请关闭透明背景或降低参数重试`,
      );
    }

    throwIfAborted(signal);
    // mediabunny 推荐在所有样本添加完毕后 close source（幂等），触发轨道收尾后再 finalize 写索引
    source.close();
    await output.finalize();

    const buffer = target.buffer;
    if (!buffer || buffer.byteLength === 0) {
      throw new Error('视频封装失败：未生成有效的输出数据');
    }

    return {
      blob: new Blob([buffer], { type: VIDEO_MIME[format] }),
      fileName: normalizeFileName(settings.fileName, VIDEO_EXT[format]),
      mime: VIDEO_MIME[format],
      width,
      height,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } catch (err) {
    // 修复：原先只判断 state === 'started' || 'pending'，遗漏 finalizing 等状态。
    // mediabunny 的 Output.cancel() 内部已对 pending/started/finalizing/canceled/finalized 做幂等处理，统一调用最稳妥。
    await output.cancel().catch(() => {
      // 取消失败不覆盖原始错误
    });
    throw err;
  } finally {
    // 兜底关闭任何未被消费的 alpha 帧，杜绝 VideoFrame 泄漏
    while (pendingAlphaFrames.length > 0) {
      try {
        pendingAlphaFrames.pop()?.close();
      } catch {
        // 单个 frame 关闭失败不影响其余资源回收
      }
    }
    pendingColorChunks.length = 0;
    errorWaiters.clear();
    closeEncoderSafely(encoder);
    closeEncoderSafely(alphaEncoder);
    // 释放离屏合成画布后备存储，避免批量导出多尺寸时内存/显存堆积
    releaseCompositeCanvas(compositeCanvas);
  }
}

/**
 * 导出动画视频（MP4 / WebM / GIF）。
 *
 * - MP4：WebCodecs H.264（按分辨率/码率自动选 High/Main/Baseline profile 与 level）+ mediabunny 封装
 * - WebM：优先 VP9（透明背景时额外编码 alpha 平面写入 WebM AlphaMode），降级 AV1 → VP8
 * - GIF：抽帧（≤15fps、长边 ≤720）+ gifenc 调色板量化
 * - 支持 `AbortSignal` 中断，异常/取消路径必定释放编码器与 `VideoFrame` 并复位 `exporting`
 */
export async function exportVideo(
  settings: ExportSettings,
  onProgress?: (p: number) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const startedAt = performance.now();
  const store = useSceneStore.getState();
  store.setExporting(true, 0);
  onProgress?.(0);

  try {
    throwIfAborted(signal);
    // 在导出开始时锁定初始画布身份（覆盖媒体等待与编码配置探测期间发生的硬重建），供逐帧比对
    const initialSourceCanvas = getActiveCanvas();
    if (!initialSourceCanvas) {
      throw new Error('画布尚未就绪，请等待 3D 场景加载完成后再导出');
    }
    // 抓帧前先等媒体贴图就绪；若视频素材或全部素材失败则在此中止，finally 会复位 exporting
    await ensureExportMediaReady();
    throwIfAborted(signal);
    const format: VideoFormat = settings.videoFormat ?? 'mp4';
    const result =
      format === 'gif'
        ? await exportGif({
            settings,
            aspect: store.aspect,
            sourceCanvas: initialSourceCanvas,
            onProgress,
            signal,
            startedAt,
          })
        : await exportEncodedVideo({
            settings,
            format,
            aspect: store.aspect,
            sourceCanvas: initialSourceCanvas,
            onProgress,
            signal,
            startedAt,
          });
    onProgress?.(1);
    return result;
  } finally {
    useSceneStore.getState().setExporting(false);
  }
}
