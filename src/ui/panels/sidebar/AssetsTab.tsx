/**
 * S11 `ui-panels` — 左侧栏「素材」页：导入图片/视频、网格预览、点击应用到目标槽位、删除
 */

import { useEffect, useMemo, useState } from 'react';
import type React from 'react';
import { AlertTriangle, Film, ImagePlus, Trash } from 'lucide-react';
import type { MediaAsset, MediaSlotSpec } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { getModel } from '@/three/registry';
import { getMediaLoadFailures, subscribeMediaLoadState } from '@/three/media';
import type { MediaLoadFailure } from '@/three/media';
import { Button, IconButton } from '@/ui/kit';
import { pickAndIngestMedia } from '../hooks';
import { applyAssetToObject, slotAccepts } from '../storeActions';

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return '';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatBytes(bytes?: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AssetsTab(): React.JSX.Element {
  const assets = useSceneStore((s) => s.assets);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const objects = useSceneStore((s) => s.objects);
  const activeSlot = useSceneStore((s) => s.activeSlot);
  const addAssets = useSceneStore((s) => s.addAssets);
  const assignMedia = useSceneStore((s) => s.assignMedia);
  const removeAsset = useSceneStore((s) => s.removeAsset);
  const toast = useSceneStore((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState<MediaLoadFailure[]>(() => getMediaLoadFailures());

  useEffect(() => {
    const syncFailures = () => setFailures(getMediaLoadFailures());
    syncFailures();
    return subscribeMediaLoadState(syncFailures);
  }, []);

  const failureByAssetId = useMemo(() => {
    const map = new Map<string, MediaLoadFailure>();
    for (const failure of failures) {
      map.set(failure.assetId, failure);
    }
    return map;
  }, [failures]);

  // store 内部仍按导入顺序 push，UI 层倒序渲染实现「最新在前」
  const orderedAssets = useMemo(() => [...assets].reverse(), [assets]);

  const selectedObj = objects.find((o) => o.id === selectedObjectId) ?? null;
  const selectedDef = selectedObj ? getModel(selectedObj.modelId) : undefined;
  const emptySlotCount = selectedObj && selectedDef
    ? selectedDef.slots.filter((s) => !selectedObj.media[s.id]?.assetId).length
    : 0;

  // 用户在槽位卡点击聚焦的「粘贴目标」：点击素材优先直达该槽位
  const focusedSlot = useMemo((): {
    objectId: string;
    slotId: string;
    slotLabel: string;
    objectName: string;
    spec: MediaSlotSpec;
  } | null => {
    if (!activeSlot) return null;
    const obj = objects.find((o) => o.id === activeSlot.objectId);
    const def = obj ? getModel(obj.modelId) : undefined;
    const spec = def?.slots.find((s) => s.id === activeSlot.slotId);
    if (!obj || !spec) return null;
    return {
      objectId: obj.id,
      slotId: spec.id,
      slotLabel: spec.label,
      objectName: obj.name,
      spec,
    };
  }, [activeSlot, objects]);

  const handleImport = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const imported = await pickAndIngestMedia();
      if (imported.length === 0) return;
      addAssets(imported);
      toast(`已导入 ${imported.length} 个素材`, 'success');
    } catch (err) {
      toast(`导入失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApply = (asset: MediaAsset) => {
    if (focusedSlot && slotAccepts(focusedSlot.spec.accept, asset.kind)) {
      assignMedia(focusedSlot.objectId, focusedSlot.slotId, asset.id);
      toast(`已把「${asset.name}」放入「${focusedSlot.slotLabel}」`, 'success');
      return;
    }
    if (!selectedObjectId) {
      toast('请先选中样机', 'error');
      return;
    }
    const res = applyAssetToObject(selectedObjectId, asset);
    if (!res.ok) {
      toast(res.reason, 'error');
      return;
    }
    toast(
      res.replaced
        ? `已替换「${res.slotLabel}」贴图`
        : `已把「${asset.name}」填入「${res.slotLabel}」`,
      'success',
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        style={{
          fontSize: 'var(--af-text-xs)',
          color: 'var(--af-text-dim)',
          lineHeight: 1.45,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {focusedSlot ? (
          <>
            目标：<span style={{ color: 'var(--af-text)' }}>{focusedSlot.objectName}</span>
            <span style={{ color: 'var(--af-accent)' }}> · {focusedSlot.slotLabel}</span>
          </>
        ) : selectedObj ? (
          <>
            目标：<span style={{ color: 'var(--af-text)' }}>{selectedObj.name}</span>
            {selectedDef && selectedDef.slots.length > 0 ? (
              <span style={{ color: 'var(--af-text-dim)', fontVariantNumeric: 'tabular-nums' }}>
                {' '}
                · 空槽 {emptySlotCount}/{selectedDef.slots.length}
              </span>
            ) : (
              <span style={{ color: 'var(--af-text-dim)' }}> · 无贴图槽位</span>
            )}
          </>
        ) : (
          '未选中样机'
        )}
      </div>

      {orderedAssets.length === 0 ? (
        <button
          type="button"
          className="af-dropzone af-dropzone--empty"
          disabled={busy}
          aria-busy={busy || undefined}
          title="点击选择或拖入本地图片 / 视频"
          onClick={() => void handleImport()}
        >
          <ImagePlus size={20} strokeWidth={1.75} aria-hidden="true" className="af-dropzone__icon" />
          <span>点击选择或拖入图片 / 视频</span>
        </button>
      ) : (
        <>
          <Button variant="primary" size="sm" loading={busy} onClick={handleImport}>
            导入图片 / 视频
          </Button>
          <div className="af-grid-2">
            {orderedAssets.map((a) => {
              const failure = failureByAssetId.get(a.id);
              return (
                <div
                  key={a.id}
                  className={failure ? 'af-card af-card--media-failed' : 'af-card'}
                  role="button"
                  tabIndex={0}
                  title={failure ? failure.message : `点击应用到目标槽位：${a.name}`}
                  onClick={() => handleApply(a)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleApply(a);
                    }
                  }}
                  style={{
                    cursor: 'pointer',
                    padding: 4,
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      height: 74,
                      borderRadius: 'var(--af-radius-sm)',
                      overflow: 'hidden',
                      border: '1px solid var(--af-line)',
                      background: 'var(--af-bg)',
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {a.kind === 'image' ? (
                      <img
                        src={a.url}
                        alt={a.name}
                        draggable={false}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      <video
                        src={a.url}
                        muted
                        playsInline
                        preload="metadata"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    )}
                    <span
                      style={{
                        position: 'absolute',
                        left: 4,
                        bottom: 4,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 'var(--af-text-2xs)',
                        padding: '1px 6px',
                        borderRadius: 'var(--af-radius-pill)',
                        background: 'rgba(12,12,14,0.75)',
                        color: a.kind === 'video' ? 'var(--af-accent)' : 'var(--af-text-dim)',
                      }}
                    >
                      {a.kind === 'video' && <Film size={10} />}
                      {a.kind === 'video' ? formatDuration(a.duration) || '视频' : '图片'}
                    </span>
                    {failure && (
                      <span className="af-media-failure-badge" title={failure.message}>
                        <AlertTriangle size={10} strokeWidth={2.2} aria-hidden="true" />
                        <span>加载失败</span>
                      </span>
                    )}
                    <div
                      style={{ position: 'absolute', top: 4, right: 4 }}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <IconButton
                        title="删除素材"
                        variant="pill"
                        onClick={() => {
                          removeAsset(a.id);
                          toast(`已删除素材「${a.name}」`);
                        }}
                      >
                        <Trash size={11} />
                      </IconButton>
                    </div>
                  </div>
                  <div
                    style={{
                      padding: '0 4px',
                      fontSize: 'var(--af-text-xs)',
                      color: 'var(--af-text)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {a.name}
                  </div>
                  <div
                    style={{
                      padding: '0 4px 4px',
                      fontSize: 'var(--af-text-2xs)',
                      color: 'var(--af-text-dim)',
                      fontFamily: 'var(--af-font-mono)',
                      fontVariantNumeric: 'tabular-nums',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {a.width}×{a.height}
                    {a.sizeBytes ? ` · ${formatBytes(a.sizeBytes)}` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
