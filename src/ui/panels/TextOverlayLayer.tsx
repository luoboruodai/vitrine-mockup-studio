/**
 * S11 `ui-panels` — 画布之上的 2D 文字渲染与拖拽层
 *
 * - 容器 pointer-events: none，仅文字本身可交互，不遮挡 3D 轨道控制
 * - 拖拽修改归一化坐标 x/y；双击进入内联编辑；选中显示酸柠细描边
 * - 导出（exporting = true）时整体不渲染：导出管线自行在离屏画布合成文字
 * - 字号按容器高度 / 1080 等比缩放，保证预览与导出构图一致
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';
import type { TextLayer } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { fontStackOf } from './constants';
import { clamp } from './animUtils';
import { hexToRgba } from './hooks';

const REF_HEIGHT = 1080;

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

  // 导出时不渲染 DOM 文字层（导出管线自行合成）
  if (exporting) return null;

  const scale = box.h > 0 ? box.h / REF_HEIGHT : 1;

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
    </div>
  );
}
