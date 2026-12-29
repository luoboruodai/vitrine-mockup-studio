/**
 * S11 `ui-panels` — 左侧栏「素材」页：导入图片/视频、网格预览、点击应用到选中对象、删除
 */

import { useEffect, useMemo, useState } from 'react';
import type React from 'react';
import { AlertTriangle, Film, ImagePlus, LoaderCircle, Trash, Upload } from 'lucide-react';
import type { MediaAsset } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { getModel } from '@/three/registry';
import { getMediaLoadFailures, subscribeMediaLoadState } from '@/three/media';
import type { MediaLoadFailure } from '@/three/media';
import { Button, IconButton } from '@/ui/kit';
import { pickAndIngestMedia } from '../hooks';
import { applyAssetToObject } from '../storeActions';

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
  const addAssets = useSceneStore((s) => s.addAssets);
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

  const selectedObj = objects.find((o) => o.id === selectedObjectId) ?? null;
  const selectedDef = selectedObj ? getModel(selectedObj.modelId) : undefined;
  const emptySlotCount = selectedObj && selectedDef
    ? selectedDef.slots.filter((s) => !selectedObj.media[s.id]?.assetId).length
    : 0;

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
    if (!selectedObjectId) {
      toast('请先在画布或图层中选中一个样机对象', 'error');
      return;
    }
    const res = applyAssetToObject(selectedObjectId, asset);
    if (!res.ok) {
      toast(res.reason, 'error');
      return;
    }
    toast(
      res.replaced
        ? `槽位已满，已替换「${res.slotLabel}」为 ${asset.name}`
        : `已把「${asset.name}」填入「${res.slotLabel}」`,
      'success',
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Button variant="primary" size="sm" disabled={busy} onClick={handleImport}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {busy ? <LoaderCircle size={14} /> : <Upload size={14} />}
          {busy ? '正在读取…' : '导入图片 / 视频'}
        </span>
      </Button>

      <div
        className="af-dropzone"
        style={{
          padding: '10px 8px',
          fontSize: 11,
          color: 'var(--af-text-mute)',
          textAlign: 'center',
          borderRadius: 'var(--af-radius)',
        }}
      >
        <ImagePlus size={16} style={{ marginBottom: 4, opacity: 0.7 }} />
        <div>也可直接把文件拖进窗口任意位置</div>
      </div>

      <div style={{ fontSize: 11, color: 'var(--af-text-dim)', lineHeight: 1.4 }}>
        {selectedObj ? (
          <>
            当前目标：<span style={{ color: 'var(--af-text)' }}>{selectedObj.name}</span>
            {selectedDef && selectedDef.slots.length > 0 ? (
              <span style={{ color: 'var(--af-text-mute)' }}>
                {' '}
                · 空槽位 {emptySlotCount}/{selectedDef.slots.length}
              </span>
            ) : (
              <span style={{ color: 'var(--af-text-mute)' }}> · 无贴图槽位</span>
            )}
          </>
        ) : (
          '未选中样机对象，点击素材前请先选择对象'
        )}
      </div>

      {assets.length === 0 ? (
        <div className="af-empty">素材库为空，导入海报、UI 截图或产品视频</div>
      ) : (
        <div className="af-grid-2">
          {assets.map((a) => {
            const failure = failureByAssetId.get(a.id);
            return (
              <div
                key={a.id}
                className={failure ? 'af-card af-card--media-failed' : 'af-card'}
                role="button"
                tabIndex={0}
                title={failure ? failure.message : `点击应用到选中对象：${a.name}`}
                onClick={() => handleApply(a)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleApply(a);
                  }
                }}
                style={{
                  cursor: 'pointer',
                  padding: 6,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div
                  style={{
                    height: 74,
                    borderRadius: 'calc(var(--af-radius) - 2px)',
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
                      gap: 3,
                      fontSize: 9,
                      padding: '1px 5px',
                      borderRadius: 'var(--af-radius-pill)',
                      background: 'rgba(12,12,14,0.75)',
                      color: a.kind === 'video' ? 'var(--af-accent)' : 'var(--af-text-dim)',
                    }}
                  >
                    {a.kind === 'video' && <Film size={9} />}
                    {a.kind === 'video' ? formatDuration(a.duration) || '视频' : '图片'}
                  </span>
                  {failure && (
                    <span className="af-media-failure-badge" title={failure.message}>
                      <AlertTriangle size={10} strokeWidth={2.2} aria-hidden="true" />
                      <span>加载失败</span>
                    </span>
                  )}
                  <div
                    style={{ position: 'absolute', top: 3, right: 3 }}
                    onClick={(e) => e.stopPropagation()}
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
                    fontSize: 11,
                    color: 'var(--af-text)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {a.name}
                </div>
                <div style={{ fontSize: 9.5, color: 'var(--af-text-mute)', fontFamily: 'var(--af-font-mono)' }}>
                  {a.width}×{a.height}
                  {a.sizeBytes ? ` · ${formatBytes(a.sizeBytes)}` : ''}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
