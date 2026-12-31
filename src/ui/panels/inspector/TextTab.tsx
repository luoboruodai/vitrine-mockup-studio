/**
 * S11 `ui-panels` — 右侧检查器「文字」页：风格模板 / 图层列表 / 完整排版控件
 */

import type React from 'react';
import { Eye, EyeOff, Plus, Trash, Type } from 'lucide-react';
import type { TextAlign, TextLayer } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import {
  Button,
  ColorField,
  IconButton,
  Section,
  Segmented,
  SelectField,
  Slider,
  TextField,
  Toggle,
} from '@/ui/kit';
import {
  COLOR_PRESETS,
  FONT_OPTIONS,
  FONT_WEIGHT_OPTIONS,
  TEXT_STYLE_TEMPLATES,
  fontStackOf,
  type TextStyleTemplate,
} from '../constants';
import { setTextLayerFlags } from '../storeActions';

const ALIGN_OPTIONS: { value: TextAlign; label: string }[] = [
  { value: 'left', label: '左对齐' },
  { value: 'center', label: '居中' },
  { value: 'right', label: '右对齐' },
];

/** 去掉常量 label 里的「 · 后缀」，只展示字体本名（不改 constants.ts 与 fontFamily 值） */
const CLEAN_FONT_OPTIONS = FONT_OPTIONS.map((f) => ({
  value: f.value,
  label: f.label.split(' · ')[0],
}));

const TEMPLATE_STYLE_KEYS = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'letterSpacing',
  'lineHeight',
  'color',
  'align',
  'uppercase',
  'strokeColor',
  'strokeWidth',
  'backdropColor',
  'backdropOpacity',
  'backdropPadding',
] as const;

function templateStylePatch(tpl: TextStyleTemplate): Partial<TextLayer> {
  const out: Partial<TextLayer> = {};
  for (const key of TEMPLATE_STYLE_KEYS) {
    const val = tpl.layer[key];
    if (val !== undefined) {
      (out as Record<string, unknown>)[key] = val;
    }
  }
  return out;
}

function newLayerFromTemplate(tpl: TextStyleTemplate): Partial<TextLayer> {
  const out: Partial<TextLayer> = { ...tpl.layer };
  for (const k of Object.keys(out) as (keyof TextLayer)[]) {
    if (out[k] === undefined) delete out[k];
  }
  // 旧模板默认署名含旧品牌与过期年份，新建时统一改为当前品牌标识
  if (tpl.id === 'signature') out.text = 'VITRINE';
  return out;
}

export function TextTab(): React.JSX.Element {
  const textLayers = useSceneStore((s) => s.textLayers);
  const selectedTextId = useSceneStore((s) => s.selectedTextId);
  const addTextLayer = useSceneStore((s) => s.addTextLayer);
  const updateTextLayer = useSceneStore((s) => s.updateTextLayer);
  const removeTextLayer = useSceneStore((s) => s.removeTextLayer);
  const selectText = useSceneStore((s) => s.selectText);
  const toast = useSceneStore((s) => s.toast);

  const layer = textLayers.find((t) => t.id === selectedTextId) ?? null;
  const patch = (p: Partial<TextLayer>) => {
    if (layer) updateTextLayer(layer.id, p);
  };

  const handleTemplateClick = (tpl: TextStyleTemplate, forceNew: boolean) => {
    if (!forceNew && layer) {
      if (layer.locked) {
        toast('当前文字图层已锁定，请先解锁再应用模板', 'error');
        return;
      }
      updateTextLayer(layer.id, templateStylePatch(tpl));
      return;
    }
    addTextLayer(newLayerFromTemplate(tpl));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {/* 文字模板 */}
      <Section
        title="文字模板"
        defaultOpen
        right={
          <IconButton title="新建空白文字" onClick={() => addTextLayer()}>
            <Plus size={14} />
          </IconButton>
        }
      >
        <div className="af-grid-2" style={{ gap: 8 }}>
          {TEXT_STYLE_TEMPLATES.map((tpl) => {
            const previewText = String(tpl.id === 'signature' ? 'VITRINE' : tpl.layer.text ?? tpl.label).split('\n')[0];
            return (
              <button
                key={tpl.id}
                type="button"
                className="af-card"
                onClick={(e) => handleTemplateClick(tpl, e.shiftKey)}
                title={
                  layer
                    ? `应用「${tpl.label}」到当前文字；按住 Shift 点击则新建图层`
                    : `以「${tpl.label}」新建文字图层`
                }
                style={{ textAlign: 'left', padding: 8, cursor: 'pointer', gap: 4 }}
              >
                <div style={{ fontSize: 'var(--af-text-sm)', fontWeight: 500, color: 'var(--af-text)' }}>
                  {tpl.label}
                </div>
                <div
                  style={{
                    fontFamily: fontStackOf(tpl.layer.fontFamily ?? ''),
                    fontWeight: tpl.layer.fontWeight ?? 500,
                    fontSize: 'var(--af-text-md)',
                    letterSpacing: `${tpl.layer.letterSpacing ?? 0}em`,
                    color: 'var(--af-text-dim)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {previewText}
                </div>
              </button>
            );
          })}
        </div>
      </Section>

      {/* 图层列表 */}
      <Section title={`文字图层 (${textLayers.length})`} defaultOpen>
        {textLayers.length === 0 ? (
          <div className="af-empty af-empty--row" role="status">
            <Type size={14} aria-hidden="true" className="af-empty__icon" />
            <span className="af-empty__text">暂无文字图层</span>
            <Button size="sm" variant="ghost" className="af-empty__action" onClick={() => addTextLayer()}>
              新建文字
            </Button>
          </div>
        ) : (
          <div role="listbox" aria-label="文字图层" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {[...textLayers].reverse().map((t) => {
              const active = t.id === selectedTextId;
              return (
                <div
                  key={t.id}
                  role="option"
                  tabIndex={0}
                  aria-selected={active}
                  className="af-layer-row"
                  onClick={() => selectText(t.id)}
                  onFocus={(e) => {
                    if (e.target === e.currentTarget && !active) selectText(t.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    const ordered = [...textLayers].reverse();
                    const idx = ordered.findIndex((x) => x.id === t.id);
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      selectText(t.id);
                    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      e.stopPropagation();
                      const nextIdx =
                        e.key === 'ArrowDown'
                          ? Math.min(ordered.length - 1, idx + 1)
                          : Math.max(0, idx - 1);
                      const nextItem = ordered[nextIdx];
                      if (nextItem) {
                        selectText(nextItem.id);
                        const options =
                          e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="option"]');
                        options?.[nextIdx]?.focus();
                      }
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '4px 8px',
                    borderRadius: 'var(--af-radius-md)',
                    border: active ? '1px solid var(--af-accent)' : '1px solid transparent',
                    background: active ? 'rgba(216,255,74,0.07)' : undefined,
                    cursor: 'pointer',
                    opacity: t.visible ? 1 : 0.5,
                  }}
                >
                  <Type size={13} color={active ? 'var(--af-accent)' : 'var(--af-text-dim)'} />
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 'var(--af-text-sm)',
                      color: active ? 'var(--af-text)' : 'var(--af-text-dim)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {t.name}
                  </span>
                  <div
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    style={{ display: 'inline-flex' }}
                  >
                    <IconButton
                      title={t.visible ? '隐藏' : '显示'}
                      onClick={() => setTextLayerFlags(t.id, { visible: !t.visible })}
                    >
                      {t.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                    </IconButton>
                    <IconButton
                      title="删除"
                      onClick={() => {
                        removeTextLayer(t.id);
                        toast(`已删除「${t.name}」`);
                      }}
                    >
                      <Trash size={12} />
                    </IconButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      {/* 排版控件 */}
      {layer ? (
        <Section title="排版样式" defaultOpen>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <TextField
              label="文字内容"
              multiline
              value={layer.text}
              placeholder="输入文字"
              onChange={(text) => patch({ text })}
            />
            <TextField
              label="图层名称"
              value={layer.name}
              onChange={(name) => setTextLayerFlags(layer.id, { name: name || '文字' })}
            />
            <SelectField
              label="字体"
              value={layer.fontFamily}
              options={
                CLEAN_FONT_OPTIONS.some((f) => f.value === layer.fontFamily)
                  ? CLEAN_FONT_OPTIONS
                  : [{ value: layer.fontFamily, label: layer.fontFamily.split(' · ')[0] }, ...CLEAN_FONT_OPTIONS]
              }
              onChange={(fontFamily) => patch({ fontFamily })}
            />
            <SelectField
              label="字重"
              value={String(layer.fontWeight)}
              options={FONT_WEIGHT_OPTIONS}
              onChange={(v) => patch({ fontWeight: Number(v) })}
            />
            <Slider
              label="字号"
              value={layer.fontSize}
              min={10}
              max={260}
              step={1}
              unit="px"
              onChange={(fontSize) => patch({ fontSize })}
            />
            <Slider
              label="字距"
              value={layer.letterSpacing}
              min={-0.08}
              max={0.5}
              step={0.005}
              unit="em"
              format={(v) => v.toFixed(3)}
              onChange={(letterSpacing) => patch({ letterSpacing })}
            />
            <Slider
              label="行高"
              value={layer.lineHeight}
              min={0.8}
              max={2.4}
              step={0.02}
              format={(v) => v.toFixed(2)}
              onChange={(lineHeight) => patch({ lineHeight })}
            />
            <Segmented
              size="sm"
              value={layer.align}
              options={ALIGN_OPTIONS}
              onChange={(align) => patch({ align })}
            />
            <ColorField
              label="文字颜色"
              value={layer.color}
              presets={COLOR_PRESETS}
              onChange={(color) => patch({ color })}
            />
            <Toggle
              label="全部大写"
              checked={layer.uppercase}
              onChange={(uppercase) => patch({ uppercase })}
            />
          </div>
        </Section>
      ) : textLayers.length > 0 ? (
        <Section title="排版样式" defaultOpen>
          <div className="af-empty af-empty--row" role="status">
            <Type size={14} aria-hidden="true" className="af-empty__icon" />
            <span className="af-empty__text">未选中文字图层</span>
            <Button size="sm" variant="ghost" className="af-empty__action" onClick={() => addTextLayer()}>
              新建文字
            </Button>
          </div>
        </Section>
      ) : null}

      {layer && (
        <Section title="描边与底衬" defaultOpen={false}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <ColorField
              label="描边颜色"
              value={layer.strokeColor}
              presets={COLOR_PRESETS}
              onChange={(strokeColor) => patch({ strokeColor })}
            />
            <Slider
              label="描边宽度"
              value={layer.strokeWidth}
              min={0}
              max={12}
              step={0.5}
              unit="px"
              onChange={(strokeWidth) => patch({ strokeWidth })}
            />
            <ColorField
              label="底衬颜色"
              value={layer.backdropColor}
              presets={COLOR_PRESETS}
              onChange={(backdropColor) => patch({ backdropColor })}
            />
            <Slider
              label="底衬不透明度"
              value={layer.backdropOpacity}
              min={0}
              max={1}
              step={0.01}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(backdropOpacity) => patch({ backdropOpacity })}
            />
            <Slider
              label="底衬内边距"
              value={layer.backdropPadding}
              min={0}
              max={64}
              step={1}
              unit="px"
              onChange={(backdropPadding) => patch({ backdropPadding })}
            />
          </div>
        </Section>
      )}

      {layer && (
        <Section title="位置与变换" defaultOpen={false}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <Slider
              label="水平位置"
              value={layer.x}
              min={0}
              max={1}
              step={0.005}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(x) => patch({ x })}
            />
            <Slider
              label="垂直位置"
              value={layer.y}
              min={0}
              max={1}
              step={0.005}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(y) => patch({ y })}
            />
            <Slider
              label="旋转"
              value={layer.rotation}
              min={-180}
              max={180}
              step={1}
              unit="°"
              onChange={(rotation) => patch({ rotation })}
            />
            <Slider
              label="不透明度"
              value={layer.opacity}
              min={0}
              max={1}
              step={0.01}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(opacity) => patch({ opacity })}
            />
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                removeTextLayer(layer.id);
                toast(`已删除「${layer.name}」`);
              }}
            >
              删除文字
            </Button>
          </div>
        </Section>
      )}
    </div>
  );
}
