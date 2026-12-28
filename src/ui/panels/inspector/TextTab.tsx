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
import { COLOR_PRESETS, FONT_OPTIONS, FONT_WEIGHT_OPTIONS, TEXT_STYLE_TEMPLATES } from '../constants';
import { setTextLayerFlags } from '../storeActions';

const ALIGN_OPTIONS: { value: TextAlign; label: string }[] = [
  { value: 'left', label: '左对齐' },
  { value: 'center', label: '居中' },
  { value: 'right', label: '右对齐' },
];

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {/* 一键风格模板 */}
      <Section title="一键文字风格" defaultOpen>
        <div className="af-grid-2" style={{ gap: 6 }}>
          {TEXT_STYLE_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="af-card"
              onClick={() => {
                addTextLayer(tpl.layer);
                toast(`已添加「${tpl.label}」文字图层`, 'success');
              }}
              style={{ textAlign: 'left', padding: '7px 8px', cursor: 'pointer' }}
            >
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--af-text)' }}>{tpl.label}</div>
              <div style={{ fontSize: 10, color: 'var(--af-text-mute)', marginTop: 2 }}>{tpl.blurb}</div>
            </button>
          ))}
        </div>
        <div style={{ marginTop: 8 }}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              addTextLayer();
              toast('已新建空白文字图层', 'success');
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Plus size={13} />
              新建空白文字
            </span>
          </Button>
        </div>
      </Section>

      {/* 图层列表 */}
      <Section title={`文字图层 (${textLayers.length})`} defaultOpen>
        {textLayers.length === 0 ? (
          <div className="af-empty" style={{ padding: '10px 6px' }}>
            点击上方模板快速添加排版
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {[...textLayers].reverse().map((t) => {
              const active = t.id === selectedTextId;
              return (
                <div
                  key={t.id}
                  className="af-layer-row"
                  onClick={() => selectText(t.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 6px',
                    borderRadius: 'var(--af-radius)',
                    border: active ? '1px solid var(--af-accent)' : '1px solid transparent',
                    background: active ? 'rgba(216,255,74,0.07)' : undefined,
                    cursor: 'pointer',
                    opacity: t.visible ? 1 : 0.5,
                  }}
                >
                  <Type size={13} color={active ? 'var(--af-accent)' : 'var(--af-text-mute)'} />
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 12,
                      color: active ? 'var(--af-text)' : 'var(--af-text-dim)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {t.name}
                  </span>
                  <div onClick={(e) => e.stopPropagation()} style={{ display: 'inline-flex' }}>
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
      {layer && (
        <Section title="排版样式" defaultOpen>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <TextField
              label="文字内容"
              multiline
              value={layer.text}
              placeholder="输入文字，支持多行"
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
                FONT_OPTIONS.some((f) => f.value === layer.fontFamily)
                  ? FONT_OPTIONS
                  : [{ value: layer.fontFamily, label: layer.fontFamily }, ...FONT_OPTIONS]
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
              format={(v) => `${v.toFixed(3)}em`}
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
      )}

      {layer && (
        <Section title="描边与底衬" defaultOpen={false}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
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
              删除该文字图层
            </Button>
          </div>
        </Section>
      )}
    </div>
  );
}
