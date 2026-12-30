/**
 * S08 media-mapping · useSlotTexture Hook
 *
 * 订阅纹理缓存池，在素材或 placement 变化时把 cover/contain/stretch + zoom/offset/rotation
 * 应用到纹理上，返回 THREE.Texture | null（加载中、失败或无素材时返回 null，绝不抛错）。
 *
 * 多槽位共用同一素材的隔离策略：
 * - 图片：返回 base.clone() 轻量视图。Three.js r187 的克隆纹理共享同一个 Source 与底层
 *   WebGLTexture（内部按 usedTimes 引用计数），不额外占用显存，却拥有独立的
 *   offset / repeat / center / rotation，避免同一张图放进不同宽高比的多个槽位时互相覆盖 UV。
 * - 视频：返回不自带 rVFC 的 UV 视图（共享同一 Source 与底层 WebGLTexture），同样拥有独立 UV。
 *   不用 VideoTexture.clone()（它会在同一 <video> 上再注册 rVFC 并各自标脏，导致一帧重复上传 GPU）；
 *   视图仅在基础纹理的 source.version 推进时同步自身 version，像素上传由 WebGLTextures 按
 *   source.version 去重：多槽各自裁切/缩放互不影响，且每帧仍只上传一次 GPU。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import type { MediaAsset, MediaPlacement } from '@/types/scene';
import { applyPlacementToTexture } from './placement';
import {
  acquireMediaTexture,
  getMediaCacheResetVersion,
  getMediaTextureSnapshot,
  subscribeMediaCacheReset,
  subscribeMediaTexture,
} from './textureCache';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const noopUnsubscribe = (): void => {};

function isVideoTexture(tex: THREE.Texture): tex is THREE.VideoTexture {
  return (tex as Partial<THREE.VideoTexture>).isVideoTexture === true;
}

type VideoUvView = THREE.Texture & { isVideoTexture: boolean; update: () => void };

/** 非 rVFC 回退时按同一同步渲染批次去重 base.update()，避免 N 个视图在一帧内推高 N 次 source.version */
const nonRvfcTouchedBases = new WeakSet<THREE.VideoTexture>();

function createVideoUvView(base: THREE.VideoTexture): THREE.Texture {
  const view = new THREE.Texture(base.image) as VideoUvView;
  view.copy(base);
  view.name = base.name;
  view.isVideoTexture = true;

  const video = base.image as HTMLVideoElement | null;
  const hasRvfc = Boolean(video && 'requestVideoFrameCallback' in video);
  const mutableView = view as unknown as { version: number };
  let lastSourceVersion = view.source.version;

  view.update = () => {
    // 非 rVFC 环境回退：同一同步渲染批次内只让基础 VideoTexture 标脏一次（推进一次 source.version）
    if (!hasRvfc && !nonRvfcTouchedBases.has(base)) {
      nonRvfcTouchedBases.add(base);
      queueMicrotask(() => nonRvfcTouchedBases.delete(base));
      base.update();
    }
    const sv = view.source.version;
    if (sv !== lastSourceVersion) {
      lastSourceVersion = sv;
      // 直接递增本视图 version（不经过 needsUpdate setter），避免再次推高 source.version 触发重复像素上传
      mutableView.version += 1;
    }
  };

  return view;
}

/**
 * 从素材获取已应用摆放变换的 THREE.Texture。
 *
 * @param asset      素材（通常来自 store.assets），为 null 时返回 null
 * @param placement  槽位摆放参数（fit / zoom / offsetX / offsetY / rotation）
 * @param slotAspect 槽位物理宽高比 w/h（来自 MediaSlotSpec.aspect）
 */
export function useSlotTexture(
  asset: MediaAsset | null,
  placement: MediaPlacement,
  slotAspect: number,
): THREE.Texture | null {
  const assetId = asset?.id ?? null;
  const assetUrl = asset?.url ?? null;
  const assetKind = asset?.kind ?? null;
  const assetWidth = asset?.width ?? 0;
  const assetHeight = asset?.height ?? 0;

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!assetId) return noopUnsubscribe;
      return subscribeMediaTexture(assetId, onStoreChange);
    },
    [assetId],
  );

  const getSnapshot = useCallback(() => getMediaTextureSnapshot(assetId), [assetId]);

  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  // disposeMediaCache（如 loadDocument / resetScene 清空缓存）后，即使 assetId/url/kind 未变也需重新 acquire
  const cacheResetVersion = useSyncExternalStore(
    subscribeMediaCacheReset,
    getMediaCacheResetVersion,
    getMediaCacheResetVersion,
  );

  // 引用计数：挂载时 acquire，卸载或更换素材时 release。
  // 若卸载时图片/视频仍在加载中，缓存池会立即中断该加载，杜绝内存泄漏。
  useEffect(() => {
    if (!assetId || !assetUrl || !assetKind) return;
    return acquireMediaTexture({
      id: assetId,
      url: assetUrl,
      kind: assetKind,
      name: asset?.name ?? assetId,
      width: assetWidth,
      height: assetHeight,
      duration: asset?.duration,
      sizeBytes: asset?.sizeBytes,
    });
    // 仅在素材身份（id / url / kind）或缓存整体重置时重新 acquire，避免 Immer 新对象引用造成抖动
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId, assetUrl, assetKind, cacheResetVersion]);

  const baseTexture = snapshot.status === 'ready' ? snapshot.texture : null;

  const texture = useMemo<THREE.Texture | null>(() => {
    if (!baseTexture) return null;
    if (isVideoTexture(baseTexture)) return createVideoUvView(baseTexture);
    const view = baseTexture.clone();
    view.name = baseTexture.name;
    return view;
  }, [baseTexture]);

  // 卸载或切换纹理时释放图片克隆视图（共享的底层 GPU 纹理由缓存池生命周期管理，不受影响）
  useEffect(() => {
    if (!texture || texture === baseTexture) return;
    return () => {
      texture.dispose();
    };
  }, [texture, baseTexture]);

  const texAspect =
    assetWidth > 0 && assetHeight > 0 ? assetWidth / assetHeight : snapshot.aspect;

  const { fit, offsetX, offsetY, zoom, rotation } = placement;
  const placementAssetId = placement.assetId;
  const cornerRadius = placement.cornerRadius;
  const opacity = placement.opacity;

  // 在浏览器绘制与 R3F 下一帧渲染之前同步写入 UV 矩阵，避免首帧出现未适配的拉伸闪烁
  useIsomorphicLayoutEffect(() => {
    if (!texture) return;
    applyPlacementToTexture(
      texture,
      {
        assetId: placementAssetId,
        fit,
        offsetX,
        offsetY,
        zoom,
        rotation,
        cornerRadius,
        opacity,
      },
      texAspect,
      slotAspect,
    );
  }, [texture, texAspect, slotAspect, fit, offsetX, offsetY, zoom, rotation]);

  return texture;
}
