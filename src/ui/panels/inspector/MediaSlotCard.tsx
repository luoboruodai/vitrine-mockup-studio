/**
 * S11 `ui-panels` — 媒体槽位卡片：预览、选素材、适配方式、UV 缩放/偏移/旋转、移除
 */

import { useState } from 'react';
import type React from 'react';
import { ChevronDown, ChevronUp, Film, ImagePlus, RotateCcw, Trash, Upload } from 'lucide-react';
import type { MediaFit, MediaPlacement, MediaSlotSpec } from '@/types/scene';
import { defaultPlacement, useSceneStore } from '@/store/sceneStore';
import { IconButton, Segmented, Slider } from '@/ui/kit';
import { FIT_LABELS } from '../constants';
import { pickAndIngestMedia } from '../hooks';
import { slotAccepts } from '../storeActions';

const FIT_OPTIONS: { value: MediaFit; label: string }[] = [
  { value: 'cover', label: FIT_LABELS.cover },
  { value: 'contain', label: FIT_LABELS.contain },
  { value: 'stretch', label: FIT_LABELS.stretch },
];

const ACCEPT_LABEL: Record<MediaSlotSpec['accept'], string> = {
  image: '图片',
  video: '视频',
  both: '图片 / 视频',
};

export function MediaSlotCard({
  objectId,
  spec,
  placement,
}: {
  objectId: string;
  spec: MediaSlotSpec;
  placement: MediaPlacement;
}): React.JSX.Element {
  const assets = useSceneStore((s) => s.assets);
  const assignMedia = useSceneStore((s) => s.assignMedia);
  const updatePlacement = useSceneStore((s) => s.updatePlacement);
  const addAssets = useSceneStore((s) => s.addAssets);
  const toast = useSceneStore((s) => s.toast);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const asset = placement.assetId ? assets.find((a) => a.id === placement.assetId) ?? null : null;
  const filled = Boolean(asset);
  const compatible = assets.filter((a) => slotAccepts(spec.accept, a.kind));
  const ratioText = spec.aspect >= 1 ? `${spec.aspect.toFixed(2)}:1` : `1:${(1 / spec.aspect).toFixed(2)}`;

  const patch = (p: Partial<MediaPlacement>) => updatePlacement(objectId, spec.id, p);

  const handleImport = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const imported = await pickAndIngestMedia();
      const match = imported.find((a) => slotAccepts(spec.accept, a.kind));
      if (imported.length > 0) addAssets(imported);
      if (match) {
        assignMedia(objectId, spec.id, match.id);
        setPickerOpen(false);
        toast(`已把「${match.name}」放入「${spec.label}」`, 'success');
      } else if (imported.length > 0) {
        toast(`所选文件类型与「${spec.label}」（${ACCEPT_LABEL[spec.accept]}）不匹配`, 'error');
      }
    } catch (err) {
      toast(`导入失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={filled ? 'af-slot af-slot--filled' : 'af-slot'}
      style={{ padding: 8, borderRadius: 'var(--af-radius)', marginBottom: 8 }}
    >
      {/* 标题行 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--af-text)', flex: 1, minWidth: 0 }}>
          {spec.label}
        </span>
        <span style={{ fontSize: 9.5, color: 'var(--af-text-mute)', fontFamily: 'var(--af-font-mono)' }}>
          {ACCEPT_LABEL[spec.accept]} · {ratioText}
        </span>
        {filled && (
          <>
            <IconButton
              title={tuningOpen ? '收起贴图调整' : '展开贴图调整'}
              active={tuningOpen}
              onClick={() => setTuningOpen((v) => !v)}
            >
              {tuningOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </IconButton>
            <IconButton
              title="移除该槽位素材"
              onClick={() => {
                assignMedia(objectId, spec.id, null);
                setTuningOpen(false);
                toast(`已清空「${spec.label}」`);
              }}
            >
              <Trash size={13} />
            </IconButton>
          </>
        )}
      </div>

      {/* 预览缩略图（点击展开素材选择） */}
      <div
        role="button"
        tabIndex={0}
        title={filled ? '点击更换素材' : '点击选择素材'}
        onClick={() => setPickerOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setPickerOpen((v) => !v);
          }
        }}
        style={{
          height: 84,
          borderRadius: 'calc(var(--af-radius) - 2px)',
          border: `1px ${filled ? 'solid' : 'dashed'} var(--af-line-strong)`,
          background: 'var(--af-bg)',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          position: 'relative',
        }}
      >
        {asset ? (
          <>
            {asset.kind === 'image' ? (
              <img
                src={asset.url}
                alt={asset.name}
                draggable={false}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: placement.fit === 'contain' ? 'contain' : placement.fit === 'stretch' ? 'fill' : 'cover',
                  transform: `scale(${placement.zoom}) translate(${placement.offsetX * 20}%, ${placement.offsetY * 20}%) rotate(${placement.rotation}deg)`,
                  opacity: placement.opacity,
                }}
              />
            ) : (
              <video
                src={asset.url}
                muted
                playsInline
                preload="metadata"
                style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: placement.opacity }}
              />
            )}
            <span
              style={{
                position: 'absolute',
                left: 5,
                bottom: 5,
                maxWidth: '88%',
                fontSize: 10,
                padding: '1px 6px',
                borderRadius: 'var(--af-radius-pill)',
                background: 'rgba(12,12,14,0.78)',
                color: 'var(--af-text)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {asset.kind === 'video' && <Film size={9} color="var(--af-accent)" />}
              {asset.name}
            </span>
          </>
        ) : (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              color: 'var(--af-text-mute)',
            }}
          >
            <ImagePlus size={15} />
            点击选择素材
          </span>
        )}
      </div>

      {/* 素材选择器 */}
      {pickerOpen && (
        <div style={{ marginTop: 8 }}>
          {compatible.length === 0 ? (
            <div className="af-empty" style={{ padding: '10px 6px', fontSize: 11 }}>
              素材库里还没有{ACCEPT_LABEL[spec.accept]}
            </div>
          ) : (
            <div className="af-grid-3" style={{ gap: 4 }}>
              {compatible.map((a) => {
                const active = a.id === placement.assetId;
                return (
                  <div
                    key={a.id}
                    className={active ? 'af-card af-card--selected' : 'af-card'}
                    title={a.name}
                    onClick={() => {
                      assignMedia(objectId, spec.id, a.id);
                      setPickerOpen(false);
                      toast(`已应用「${a.name}」到「${spec.label}」`, 'success');
                    }}
                    style={{
                      cursor: 'pointer',
                      padding: 2,
                      height: 46,
                      overflow: 'hidden',
                      borderRadius: 6,
                    }}
                  >
                    {a.kind === 'image' ? (
                      <img
                        src={a.url}
                        alt={a.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 4 }}
                      />
                    ) : (
                      <video
                        src={a.url}
                        muted
                        preload="metadata"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 4 }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <button
            type="button"
            className="af-pill"
            disabled={busy}
            onClick={handleImport}
            style={{ marginTop: 6, fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Upload size={12} />
            {busy ? '正在导入…' : '导入新素材'}
          </button>
        </div>
      )}

      {/* 适配方式 + UV 微调 */}
      {filled && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Segmented
            size="sm"
            value={placement.fit}
            options={FIT_OPTIONS}
            onChange={(fit) => patch({ fit })}
          />
          {tuningOpen && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Slider label="缩放" value={placement.zoom} min={0.2} max={4} step={0.01} unit="×" onChange={(zoom) => patch({ zoom })} />
              <Slider label="水平偏移" value={placement.offsetX} min={-1} max={1} step={0.01} onChange={(offsetX) => patch({ offsetX })} />
              <Slider label="垂直偏移" value={placement.offsetY} min={-1} max={1} step={0.01} onChange={(offsetY) => patch({ offsetY })} />
              <Slider label="旋转" value={placement.rotation} min={-180} max={180} step={1} unit="°" onChange={(rotation) => patch({ rotation })} />
              <Slider label="圆角" value={placement.cornerRadius} min={0} max={0.5} step={0.01} onChange={(cornerRadius) => patch({ cornerRadius })} />
              <Slider
                label="不透明度"
                value={placement.opacity}
                min={0}
                max={1}
                step={0.01}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(opacity) => patch({ opacity })}
              />
              <button
                type="button"
                className="af-pill"
                onClick={() => {
                  patch({ ...defaultPlacement(placement.assetId) });
                  toast(`已重置「${spec.label}」贴图参数`);
                }}
                style={{ alignSelf: 'flex-start', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <RotateCcw size={12} />
                重置贴图参数
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
