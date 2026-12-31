/**
 * S11 `ui-panels` — 媒体槽位卡片：预览、选素材、适配方式、UV 缩放/偏移/旋转、移除
 */

import { useMemo, useRef, useState } from 'react';
import type React from 'react';
import { ChevronDown, ChevronUp, ClipboardPaste, Film, ImagePlus, LoaderCircle, RotateCcw, Trash, Upload } from 'lucide-react';
import type { MediaFit, MediaPlacement, MediaSlotSpec } from '@/types/scene';
import { defaultPlacement, useSceneStore } from '@/store/sceneStore';
import { getModel } from '@/three/registry';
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
  const activeSlot = useSceneStore((s) => s.activeSlot);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const previewBtnRef = useRef<HTMLButtonElement | null>(null);

  const asset = placement.assetId ? assets.find((a) => a.id === placement.assetId) ?? null : null;
  const filled = Boolean(asset);
  const compatible = useMemo(
    () => assets.filter((a) => slotAccepts(spec.accept, a.kind)).reverse(),
    [assets, spec.accept],
  );
  const isPasteTarget = activeSlot?.objectId === objectId && activeSlot?.slotId === spec.id;

  const markActiveSlot = () => {
    useSceneStore.getState().setActiveSlot({ objectId, slotId: spec.id });
  };

  const patch = (p: Partial<MediaPlacement>) => updatePlacement(objectId, spec.id, p);

  const handleImport = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const imported = await pickAndIngestMedia();
      if (imported.length === 0) return;
      const matches = imported.filter((a) => slotAccepts(spec.accept, a.kind));
      addAssets(imported);
      if (matches.length === 0) {
        toast(`所选文件类型与「${spec.label}」（${ACCEPT_LABEL[spec.accept]}）不匹配，已放入素材库`, 'error');
        return;
      }

      assignMedia(objectId, spec.id, matches[0].id);

      // 异步导入期间用户可能已复制/改选其它对象或切换模型：素材照常入库，仅当仍选中本对象且槽位仍存在时更新粘贴焦点
      const state = useSceneStore.getState();
      const target = state.objects.find((o) => o.id === objectId);
      if (
        target &&
        state.selectedObjectId === objectId &&
        getModel(target.modelId)?.slots.some((s) => s.id === spec.id)
      ) {
        state.setActiveSlot({ objectId, slotId: spec.id });
      }
      setPickerOpen(false);

      // 多选时其余素材按序填入本对象其余兼容空槽位（不覆盖已有贴图），放不下的只进素材库
      const def = getModel(useSceneStore.getState().objects.find((o) => o.id === objectId)?.modelId ?? '');
      let usedExtra = 0;
      const usedSlots = new Set<string>([spec.id]);
      for (const item of matches.slice(1)) {
        const emptySpec = def?.slots.find(
          (s) =>
            !usedSlots.has(s.id) &&
            slotAccepts(s.accept, item.kind) &&
            !useSceneStore.getState().objects.find((o) => o.id === objectId)?.media[s.id]?.assetId,
        );
        if (!emptySpec) break;
        assignMedia(objectId, emptySpec.id, item.id);
        usedSlots.add(emptySpec.id);
        usedExtra += 1;
      }

      const overflow = imported.length - (1 + usedExtra);
      if (overflow > 0) {
        toast(`已填入 ${1 + usedExtra} 个槽位，其余 ${overflow} 个素材已放入素材库`, 'success');
      }
    } catch (err) {
      toast(`导入失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={isPasteTarget ? 'af-slot af-slot--active' : 'af-slot'}
      onClick={markActiveSlot}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        gap: 8,
        minHeight: 0,
        padding: 8,
        borderRadius: 'var(--af-radius)',
        borderWidth: 1,
        borderStyle: 'solid',
        borderColor: isPasteTarget ? 'var(--af-accent)' : 'var(--af-line)',
        background: isPasteTarget ? 'var(--af-accent-soft)' : 'rgba(28, 28, 34, 0.42)',
        color: 'var(--af-text)',
        textAlign: 'left',
        cursor: 'default',
      }}
    >
      {/* 标题行 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <span
          style={{
            fontSize: 'var(--af-text-sm)',
            fontWeight: 500,
            color: 'var(--af-text)',
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {spec.label}
        </span>
        {isPasteTarget && (
          <span
            title="当前粘贴目标：按 ⌘V 粘贴或拖入素材可直达此槽位"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              flexShrink: 0,
              fontSize: 'var(--af-text-2xs)',
              color: 'var(--af-accent)',
              whiteSpace: 'nowrap',
            }}
          >
            <ClipboardPaste size={11} />
            粘贴目标
          </span>
        )}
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
              }}
            >
              <Trash size={13} />
            </IconButton>
          </>
        )}
      </div>

      {/* 预览缩略图（点击展开素材选择） */}
      <button
        ref={previewBtnRef}
        type="button"
        title={filled ? '更换素材（设为粘贴目标）' : '选择素材（设为粘贴目标）'}
        aria-expanded={pickerOpen}
        onFocus={markActiveSlot}
        onClick={() => {
          markActiveSlot();
          setPickerOpen((v) => !v);
        }}
        style={{
          width: '100%',
          height: 84,
          padding: 0,
          borderRadius: 'var(--af-radius-sm)',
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
                left: 4,
                bottom: 4,
                maxWidth: '88%',
                fontSize: 'var(--af-text-2xs)',
                padding: '2px 8px',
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
              {asset.kind === 'video' && <Film size={10} color="var(--af-accent)" />}
              {asset.name}
            </span>
          </>
        ) : (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 'var(--af-text-xs)',
              color: 'var(--af-text-dim)',
            }}
          >
            <ImagePlus size={15} />
            选择素材
          </span>
        )}
      </button>

      {/* 素材选择器 */}
      {pickerOpen && (
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setPickerOpen(false);
              previewBtnRef.current?.focus();
            }
          }}
        >
          {compatible.length === 0 ? (
            <div className="af-empty af-empty--row" style={{ paddingLeft: 0, paddingRight: 0 }}>
              暂无{ACCEPT_LABEL[spec.accept]}素材
            </div>
          ) : (
            <div className="af-grid-3" style={{ gap: 4 }}>
              {compatible.map((a) => {
                const active = a.id === placement.assetId;
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={active ? 'af-card af-card--selected' : 'af-card'}
                    aria-pressed={active}
                    title={`应用素材：${a.name}`}
                    onClick={() => {
                      assignMedia(objectId, spec.id, a.id);
                      markActiveSlot();
                      setPickerOpen(false);
                      previewBtnRef.current?.focus();
                    }}
                    style={{
                      padding: 2,
                      height: 48,
                      overflow: 'hidden',
                      borderRadius: 'var(--af-radius-xs)',
                      cursor: 'pointer',
                      gap: 0,
                    }}
                  >
                    {a.kind === 'image' ? (
                      <img
                        src={a.url}
                        alt={a.name}
                        style={{ width: '100%', flex: 1, minHeight: 0, objectFit: 'cover', borderRadius: 2 }}
                      />
                    ) : (
                      <video
                        src={a.url}
                        muted
                        playsInline
                        preload="metadata"
                        style={{ width: '100%', flex: 1, minHeight: 0, objectFit: 'cover', borderRadius: 2 }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
          <button
            type="button"
            className="af-pill"
            disabled={busy}
            aria-busy={busy}
            onClick={handleImport}
            style={{
              alignSelf: 'flex-start',
              height: 28,
              minWidth: 112,
              fontSize: 'var(--af-text-xs)',
              padding: '0 12px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            {busy ? (
              <LoaderCircle size={12} style={{ animation: 'af-spin 0.9s linear infinite' }} />
            ) : (
              <Upload size={12} />
            )}
            导入新素材
          </button>
        </div>
      )}

      {/* 适配方式 + UV 微调 */}
      {filled && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Segmented
            size="sm"
            value={placement.fit}
            options={FIT_OPTIONS}
            onChange={(fit) => patch({ fit })}
          />
          {tuningOpen && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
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
                editScale={100}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(opacity) => patch({ opacity })}
              />
              <button
                type="button"
                className="af-pill"
                onClick={() => patch({ ...defaultPlacement(placement.assetId) })}
                style={{ alignSelf: 'flex-start', height: 28, fontSize: 'var(--af-text-xs)', display: 'inline-flex', alignItems: 'center', gap: 4 }}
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
