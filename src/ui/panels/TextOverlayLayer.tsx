/**
 * S11 `ui-panels` — 画布之上的 2D 文字渲染与拖拽层 + 构图辅助线 + 全局 ⌘/Ctrl+V 素材粘贴
 *
 * - 容器 pointer-events: none，仅文字本身可交互，不遮挡 3D 轨道控制
 * - 拖拽修改归一化坐标 x/y；双击进入内联编辑；选中显示酸柠细描边
 * - 导出（exporting = true）时整体不渲染：导出管线自行在离屏画布合成文字
 * - 构图辅助线为纯 DOM 参考线（pointer-events: none），不进离屏导出，随 exporting / hudHidden 隐藏
 * - 常驻挂载的 window paste 监听：剪贴板图片/视频入库并贴到 activeSlot 或选中样机目标槽位
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type React from 'react';
import { Crosshair, Grid3x3, RectangleVertical } from 'lucide-react';
import type { MediaAsset, TextLayer } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { ingestFile, isSupportedMediaFile } from '@/three/media';
import { fontStackOf } from './constants';
import { clamp } from './animUtils';
import { hexToRgba, isEditableTarget } from './hooks';
import { placeAssetsIntoTarget } from './DropOverlay';

const REF_HEIGHT = 1080;
const GUIDE_STORAGE_KEY = 'vitrine:composition-guides';

interface GuideFlags {
  thirds: boolean;
  center: boolean;
  safe916: boolean;
}

const DEFAULT_GUIDES: GuideFlags = { thirds: false, center: false, safe916: false };

function loadGuideFlags(): GuideFlags {
  try {
    const raw = localStorage.getItem(GUIDE_STORAGE_KEY);
    if (!raw) return DEFAULT_GUIDES;
    const parsed = JSON.parse(raw) as Partial<GuideFlags>;
    return {
      thirds: Boolean(parsed.thirds),
      center: Boolean(parsed.center),
      safe916: Boolean(parsed.safe916),
    };
  } catch {
    return DEFAULT_GUIDES;
  }
}

function saveGuideFlags(flags: GuideFlags): void {
  try {
    localStorage.setItem(GUIDE_STORAGE_KEY, JSON.stringify(flags));
  } catch {
    // localStorage 不可用时仅保留当前会话状态
  }
}

function anchorTranslate(align: TextLayer['align']): string {
  if (align === 'left') return '0%';
  if (align === 'right') return '-100%';
  return '-50%';
}

function layerStyle(t: TextLayer, scale: number, selected: boolean): React.CSSProperties {
  const stroke =
    t.strokeWidth > 0 ? `${(t.strokeWidth * scale).toFixed(2)}px ${t.strokeColor}` : undefined;
  return {
    position: 'absolute',
    left: `${t.x * 100}%`,
    top: `${t.y * 100}%`,
    transform: `translate(${anchorTranslate(t.align)}, -50%) rotate(${t.rotation}deg)`,
    transformOrigin: 'center center',
    fontFamily: fontStackOf(t.fontFamily),
    fontSize: Math.max(6, t.fontSize * scale),
    fontWeight: t.fontWeight,
    letterSpacing: `${t.letterSpacing}em`,
    lineHeight: t.lineHeight,
    color: t.color,
    textAlign: t.align,
    opacity: t.opacity,
    textTransform: t.uppercase ? 'uppercase' : 'none',
    WebkitTextStroke: stroke,
    paintOrder: 'stroke fill',
    background:
      t.backdropOpacity > 0 ? hexToRgba(t.backdropColor, t.backdropOpacity) : 'transparent',
    padding: t.backdropOpacity > 0 ? `${Math.max(0, t.backdropPadding * scale)}px` : 0,
    borderRadius: t.backdropOpacity > 0 ? Math.max(2, 6 * scale) : 0,
    whiteSpace: 'pre-wrap',
    maxWidth: '92%',
    userSelect: 'none',
    cursor: t.locked ? 'default' : selected ? 'grab' : 'move',
    pointerEvents: t.locked ? 'none' : 'auto',
    touchAction: 'none',
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function clipboardFileExtension(file: File): string {
  const byMime: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/bmp': 'bmp',
    'image/avif': 'avif',
    'image/svg+xml': 'svg',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
  };
  const fromMime = byMime[file.type.toLowerCase()];
  if (fromMime) return fromMime;
  const m = /\.([a-z0-9]{1,5})$/i.exec(file.name);
  if (m) return m[1].toLowerCase();
  return file.type.startsWith('video/') ? 'mp4' : 'png';
}

function collectClipboardMediaFiles(cd: DataTransfer): File[] {
  const out: File[] = [];
  for (const item of Array.from(cd.items ?? [])) {
    if (item.kind !== 'file') continue;
    if (!item.type.startsWith('image/') && !item.type.startsWith('video/')) continue;
    const f = item.getAsFile();
    if (f) out.push(f);
  }
  if (out.length === 0) {
    for (const f of Array.from(cd.files ?? [])) {
      if (isSupportedMediaFile(f)) out.push(f);
    }
  }
  return out;
}

async function handleClipboardMediaPaste(files: File[]): Promise<void> {
  const now = new Date();
  const stamp = `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  const ingested: MediaAsset[] = [];
  let failed = 0;

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const isVideo = f.type.startsWith('video/');
    const ext = clipboardFileExtension(f);
    const name = `${isVideo ? '剪贴板视频' : '剪贴板截图'}-${stamp}${files.length > 1 ? `-${i + 1}` : ''}.${ext}`;
    try {
      ingested.push(await ingestFile(new File([f], name, { type: f.type || undefined })));
    } catch (err) {
      failed += 1;
      console.warn('[TextOverlayLayer] 剪贴板素材解析失败', err);
    }
  }

  const st = useSceneStore.getState();
  if (ingested.length === 0) {
    st.toast('剪贴板素材无法解码，请换一张图片或视频重试', 'error');
    return;
  }

  // 异步解码期间用户可能已开始导出：导出中只入库，不改场景
  if (useSceneStore.getState().exporting) {
    st.addAssets(ingested);
    st.toast('导出进行中，剪贴板素材已放入素材库');
    return;
  }

  const res = placeAssetsIntoTarget(ingested, { createIfNeeded: true });
  const failSuffix = failed > 0 ? `，${failed} 个读取失败` : '';

  if (res.placedCount === 0) {
    st.setUI({ sidebarOpen: true, sidebarTab: 'assets' });
    st.toast(`剪贴板素材已存入素材库（无可用槽位）${failSuffix}`, failed > 0 ? 'error' : 'info');
  } else if (res.placedCount === 1) {
    const p = res.placements[0];
    const prefix = res.objectCreated ? '已新建样机并粘贴到' : p.replaced ? '已粘贴替换' : '已粘贴到';
    st.toast(`${prefix}「${p.objectName} · ${p.slotLabel}」${failSuffix}`, failed > 0 ? 'info' : 'success');
  } else {
    st.toast(
      `已粘贴 ${res.placedCount} 个素材到「${res.objectName}」${
        res.libraryOnlyCount > 0 ? `，${res.libraryOnlyCount} 个入素材库` : ''
      }${failSuffix}`,
      failed > 0 ? 'info' : 'success',
    );
  }
}

function InlineEditor({
  layer,
  scale,
  onCommit,
  onCancel,
}: {
  layer: TextLayer;
  scale: number;
  onCommit: (text: string) => void;
  onCancel: () => void;
}): React.JSX.Element {
  const [value, setValue] = useState(layer.text);
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select();
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  return (
    <textarea
      ref={ref}
      className="af-input"
      value={value}
      rows={1}
      onChange={(e) => {
        setValue(e.target.value);
        e.target.style.height = 'auto';
        e.target.style.height = `${e.target.scrollHeight}px`;
      }}
      onBlur={() => onCommit(value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          onCommit(value);
        }
      }}
      style={{
        ...layerStyle(layer, scale, true),
        minWidth: 120,
        width: `${Math.max(8, value.split('\n').reduce((m, l) => Math.max(m, l.length), 0) + 2)}ch`,
        outline: '1px dashed var(--af-accent)',
        outlineOffset: 4,
        resize: 'none',
        overflow: 'hidden',
        userSelect: 'text',
        cursor: 'text',
      }}
    />
  );
}

export function TextOverlayLayer(): React.JSX.Element | null {
  const textLayers = useSceneStore((s) => s.textLayers);
  const selectedTextId = useSceneStore((s) => s.selectedTextId);
  const exporting = useSceneStore((s) => s.exporting);
  const hudHidden = useSceneStore((s) => s.hudHidden);
  const selectText = useSceneStore((s) => s.selectText);
  const updateTextLayer = useSceneStore((s) => s.updateTextLayer);
  const toast = useSceneStore((s) => s.toast);

  const containerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 1280, h: 720 });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [guides, setGuides] = useState<GuideFlags>(loadGuideFlags);
  const storeShowGuides = useSceneStore((s) => s.showGuides);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) setBox({ w: r.width, h: r.height });
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) setBox({ w: r.width, h: r.height });
    return () => ro.disconnect();
  }, [exporting]);

  // 全局 ⌘/Ctrl+V 粘贴素材：跳过输入框、弹窗与导出中（挂在常驻层，不受侧栏切页影响）
  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      if (e.defaultPrevented) return;
      const st = useSceneStore.getState();
      if (st.exporting) return;
      if (isEditableTarget(e.target)) return;
      if (
        e.target instanceof Element &&
        e.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
      ) {
        return;
      }
      if (typeof document !== 'undefined' && document.querySelector('[aria-modal="true"], dialog[open]')) {
        return;
      }
      const cd = e.clipboardData;
      if (!cd) return;
      const files = collectClipboardMediaFiles(cd);
      if (files.length === 0) return;
      e.preventDefault();
      void handleClipboardMediaPaste(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // 与 sceneStore.showGuides 双向同步（供顶栏/场景面板或快捷键开关），本地记忆具体三类开关
  useEffect(() => {
    const anyOn = guides.thirds || guides.center || guides.safe916;
    if (anyOn && !storeShowGuides) {
      useSceneStore.getState().setUI({ showGuides: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (storeShowGuides && !guides.thirds && !guides.center && !guides.safe916) {
      setGuides((prev) => ({ ...prev, thirds: true }));
    }
  }, [storeShowGuides, guides.thirds, guides.center, guides.safe916]);

  // 导出时不渲染 DOM 文字层与构图辅助线（导出管线自行合成）
  if (exporting) return null;

  const scale = box.h > 0 ? box.h / REF_HEIGHT : 1;
  const showGuidesLayer = storeShowGuides && (guides.thirds || guides.center || guides.safe916);

  const toggleGuide = (key: keyof GuideFlags): void => {
    setGuides((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveGuideFlags(next);
      const anyOn = next.thirds || next.center || next.safe916;
      useSceneStore.getState().setUI({ showGuides: anyOn });
      return next;
    });
  };

  // 9:16 画框（在当前画幅内取最大内接 9:16 矩形）与社媒 UI 避让安全区
  const safeRatio = 9 / 16;
  const safeH = Math.min(box.h, box.w / safeRatio);
  const safeW = safeH * safeRatio;
  const safeX = Math.max(0, (box.w - safeW) / 2);
  const safeY = Math.max(0, (box.h - safeH) / 2);

  const lineBase: React.CSSProperties = {
    position: 'absolute',
    background: 'rgba(242, 239, 233, 0.58)',
    boxShadow: '0 0 1px rgba(0, 0, 0, 0.65)',
    pointerEvents: 'none',
  };

  return (
    <div
      ref={containerRef}
      aria-label="文字图层"
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 6,
      }}
    >
      {textLayers.map((t) => {
        if (!t.visible) return null;
        const selected = !hudHidden && t.id === selectedTextId;

        if (editingId === t.id) {
          return (
            <InlineEditor
              key={t.id}
              layer={t}
              scale={scale}
              onCommit={(text) => {
                updateTextLayer(t.id, { text });
                setEditingId(null);
              }}
              onCancel={() => setEditingId(null)}
            />
          );
        }

        return (
          <div
            key={t.id}
            className={selected ? 'af-text-layer af-text-layer--selected' : 'af-text-layer'}
            style={layerStyle(t, scale, selected)}
            title={t.locked ? '文字已锁定' : '拖动调整位置，双击编辑文字'}
            onPointerDown={(e) => {
              if (t.locked || e.button !== 0) return;
              e.stopPropagation();
              selectText(t.id);
              e.currentTarget.setPointerCapture(e.pointerId);
              dragRef.current = {
                id: t.id,
                startX: e.clientX,
                startY: e.clientY,
                origX: t.x,
                origY: t.y,
              };
            }}
            onPointerMove={(e) => {
              const d = dragRef.current;
              if (!d || d.id !== t.id) return;
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const rect = containerRef.current?.getBoundingClientRect();
              if (!rect || rect.width <= 0 || rect.height <= 0) return;
              const nx = clamp(d.origX + (e.clientX - d.startX) / rect.width, 0, 1);
              const ny = clamp(d.origY + (e.clientY - d.startY) / rect.height, 0, 1);
              updateTextLayer(t.id, { x: Number(nx.toFixed(4)), y: Number(ny.toFixed(4)) });
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              dragRef.current = null;
            }}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (t.locked) {
                toast('文字图层已锁定，无法编辑', 'error');
                return;
              }
              selectText(t.id);
              setEditingId(t.id);
            }}
          >
            {t.text}
          </div>
        );
      })}

      {!hudHidden && showGuidesLayer && (
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {guides.thirds && (
            <>
              {[1 / 3, 2 / 3].map((p) => (
                <div key={`tv-${p}`} style={{ ...lineBase, left: `${p * 100}%`, top: 0, bottom: 0, width: 1 }} />
              ))}
              {[1 / 3, 2 / 3].map((p) => (
                <div key={`th-${p}`} style={{ ...lineBase, top: `${p * 100}%`, left: 0, right: 0, height: 1 }} />
              ))}
              {[1 / 3, 2 / 3].map((x) =>
                [1 / 3, 2 / 3].map((y) => (
                  <span
                    key={`tp-${x}-${y}`}
                    style={{
                      position: 'absolute',
                      left: `${x * 100}%`,
                      top: `${y * 100}%`,
                      width: 4,
                      height: 4,
                      marginLeft: -2,
                      marginTop: -2,
                      borderRadius: '50%',
                      background: 'var(--af-accent)',
                      border: '1px solid rgba(12, 12, 14, 0.75)',
                    }}
                  />
                )),
              )}
            </>
          )}

          {guides.center && (
            <>
              <div
                style={{
                  ...lineBase,
                  left: '50%',
                  top: '50%',
                  width: 48,
                  height: 1,
                  marginLeft: -24,
                  marginTop: -0.5,
                }}
              />
              <div
                style={{
                  ...lineBase,
                  left: '50%',
                  top: '50%',
                  width: 1,
                  height: 48,
                  marginLeft: -0.5,
                  marginTop: -24,
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: 8,
                  height: 8,
                  marginLeft: -4,
                  marginTop: -4,
                  borderRadius: '50%',
                  border: '1px solid rgba(242, 239, 233, 0.85)',
                  boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.45)',
                }}
              />
            </>
          )}

          {guides.safe916 && box.w > 0 && box.h > 0 && (
            <>
              <div
                style={{
                  position: 'absolute',
                  left: safeX,
                  top: safeY,
                  width: safeW,
                  height: safeH,
                  border: '1px solid rgba(216, 255, 74, 0.85)',
                  boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.35)',
                  pointerEvents: 'none',
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    top: 4,
                    left: 4,
                    padding: '1px 4px',
                    borderRadius: 3,
                    background: 'rgba(12, 12, 14, 0.72)',
                    color: 'var(--af-accent)',
                    fontFamily: 'var(--af-font-mono)',
                    fontSize: 10,
                    lineHeight: 1.3,
                  }}
                >
                  9:16
                </span>
              </div>
              <div
                style={{
                  position: 'absolute',
                  left: safeX + safeW * 0.06,
                  top: safeY + safeH * 0.1,
                  width: safeW * (1 - 0.06 - 0.14),
                  height: safeH * (1 - 0.1 - 0.16),
                  border: '1px dashed rgba(242, 239, 233, 0.78)',
                  boxShadow: '0 0 1px rgba(0, 0, 0, 0.5)',
                  pointerEvents: 'none',
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    bottom: 4,
                    left: 4,
                    padding: '1px 4px',
                    borderRadius: 3,
                    background: 'rgba(12, 12, 14, 0.72)',
                    color: 'var(--af-text)',
                    fontSize: 10,
                    lineHeight: 1.3,
                  }}
                >
                  安全区
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {!hudHidden &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="group"
            aria-label="构图辅助线"
            className="af-pill-group af-guides-toolbar"
          >
            <button
              type="button"
              className={storeShowGuides && guides.thirds ? 'af-pill af-pill--active af-guides-pill' : 'af-pill af-guides-pill'}
              aria-pressed={storeShowGuides && guides.thirds}
              title="三分法九宫格参考线（不进导出图）"
              onClick={() => toggleGuide('thirds')}
            >
              <Grid3x3 size={12} />
              三分法
            </button>
            <button
              type="button"
              className={storeShowGuides && guides.center ? 'af-pill af-pill--active af-guides-pill' : 'af-pill af-guides-pill'}
              aria-pressed={storeShowGuides && guides.center}
              aria-label="中心十字"
              title="中心十字参考线（不进导出图）"
              onClick={() => toggleGuide('center')}
            >
              <Crosshair size={12} />
              中心
            </button>
            <button
              type="button"
              className={storeShowGuides && guides.safe916 ? 'af-pill af-pill--active af-guides-pill' : 'af-pill af-guides-pill'}
              aria-pressed={storeShowGuides && guides.safe916}
              title="9:16 竖屏画框与社媒安全区参考线（不进导出图）"
              onClick={() => toggleGuide('safe916')}
            >
              <RectangleVertical size={12} />
              9:16
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
