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
 * - 视频：直接复用缓存中的 VideoTexture，避免每个克隆各自注册 requestVideoFrameCallback
 *   导致同一帧被重复上传 GPU。因此同一视频素材若同时放进多个槽位，将共享同一套 UV 变换。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import type { MediaAsset, MediaPlacement } from '@/types/scene';
import { applyPlacementToTexture } from './placement';
import {
  acquireMediaTexture,
  getMediaTextureSnapshot,
  subscribeMediaTexture,
} from './textureCache';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const noopUnsubscribe = (): void => {};

function isVideoTexture(tex: THREE.Texture): tex is THREE.VideoTexture {
  return (tex as Partial<THREE.VideoTexture>).isVideoTexture === true;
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
    // 仅在素材身份（id / url / kind）变化时重新 acquire，避免 Immer 新对象引用造成抖动
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId, assetUrl, assetKind]);

  const baseTexture = snapshot.status === 'ready' ? snapshot.texture : null;

  const texture = useMemo<THREE.Texture | null>(() => {
    if (!baseTexture) return null;
    if (isVideoTexture(baseTexture)) return baseTexture;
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
