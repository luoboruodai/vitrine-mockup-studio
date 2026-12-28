/**
 * S11 `ui-panels` — 左侧栏「预设」页：官方预设（静态/动态）+ 用户预设（保存/删除）
 */

import { useState } from 'react';
import type React from 'react';
import { BookmarkPlus, Check, Film, Image as ImageIcon, Trash, X } from 'lucide-react';
import type { ScenePreset } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { Button, IconButton, Section } from '@/ui/kit';
import { useOfficialPresets } from '../hooks';

function isImageThumb(thumb: string): boolean {
  return /^(data:|blob:|https?:|file:|\/)/.test(thumb);
}

function PresetCard({
  preset,
  onApply,
  onDelete,
}: {
  preset: ScenePreset;
  onApply: (p: ScenePreset) => void;
  onDelete?: (p: ScenePreset) => void;
}): React.JSX.Element {
  return (
    <div
      className="af-card"
      role="button"
      tabIndex={0}
      onClick={() => onApply(preset)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onApply(preset);
        }
      }}
      style={{
        cursor: 'pointer',
        padding: 6,
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
        position: 'relative',
      }}
      title={`应用预设「${preset.nameZh}」`}
    >
      <div
        style={{
          height: 62,
          borderRadius: 'calc(var(--af-radius) - 2px)',
          overflow: 'hidden',
          border: '1px solid var(--af-line)',
          background: isImageThumb(preset.thumbnail)
            ? 'var(--af-surface-2)'
            : preset.thumbnail || 'linear-gradient(135deg,#1c1c22,#3a3a46)',
          position: 'relative',
        }}
      >
        {isImageThumb(preset.thumbnail) && (
          <img
            src={preset.thumbnail}
            alt={preset.nameZh}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        )}
        <span
          style={{
            position: 'absolute',
            left: 5,
            bottom: 5,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            fontSize: 9,
            padding: '1px 6px',
            borderRadius: 'var(--af-radius-pill)',
            background: 'rgba(12,12,14,0.72)',
            color: preset.category === 'animated' ? 'var(--af-accent)' : 'var(--af-text-dim)',
            border: '1px solid var(--af-line)',
          }}
        >
          {preset.category === 'animated' ? <Film size={9} /> : <ImageIcon size={9} />}
          {preset.category === 'animated' ? '动态' : '静态'}
        </span>
        {onDelete && (
          <div
            style={{ position: 'absolute', top: 3, right: 3 }}
            onClick={(e) => e.stopPropagation()}
          >
            <IconButton title="删除此预设" variant="pill" onClick={() => onDelete(preset)}>
              <Trash size={11} />
            </IconButton>
          </div>
        )}
      </div>
      <div
        style={{
          fontSize: 11.5,
          fontWeight: 600,
          color: 'var(--af-text)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {preset.nameZh}
      </div>
      {preset.tags.length > 0 && (
        <div
          style={{
            fontSize: 10,
            color: 'var(--af-text-mute)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {preset.tags.slice(0, 3).join(' · ')}
        </div>
      )}
    </div>
  );
}

export function PresetsTab(): React.JSX.Element {
  const { presets: official, loading } = useOfficialPresets();
  const userPresets = useSceneStore((s) => s.userPresets);
  const backdrop = useSceneStore((s) => s.backdrop);
  const projectName = useSceneStore((s) => s.projectName);
  const applyPreset = useSceneStore((s) => s.applyPreset);
  const saveCurrentAsPreset = useSceneStore((s) => s.saveCurrentAsPreset);
  const deleteUserPreset = useSceneStore((s) => s.deleteUserPreset);
  const toast = useSceneStore((s) => s.toast);

  const [saving, setSaving] = useState(false);
  const [draftName, setDraftName] = useState('');

  const staticPresets = official.filter((p) => p.category === 'static');
  const animatedPresets = official.filter((p) => p.category === 'animated');

  const handleApply = (p: ScenePreset) => {
    applyPreset(p);
    toast(`已应用预设「${p.nameZh}」`, 'success');
  };

  const currentThumb = (): string => {
    if (backdrop.mode === 'color') return backdrop.color;
    if (backdrop.mode === 'gradient' && backdrop.gradientStops.length >= 2) {
      const stops = [...backdrop.gradientStops]
        .sort((a, b) => a.position - b.position)
        .map((s) => `${s.color} ${Math.round(s.position * 100)}%`)
        .join(', ');
      return backdrop.gradientType === 'radial'
        ? `radial-gradient(circle, ${stops})`
        : `linear-gradient(${backdrop.gradientAngle}deg, ${stops})`;
    }
    return 'linear-gradient(135deg,#1c1c22,#3a3a46)';
  };

  const commitSave = () => {
    const name = draftName.trim() || `${projectName} 预设`;
    saveCurrentAsPreset(name, currentThumb());
    setDraftName('');
    setSaving(false);
    toast(`已保存预设「${name}」`, 'success');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <Section
        title={`我的预设 (${userPresets.length})`}
        defaultOpen
        right={
          !saving ? (
            <IconButton
              title="保存当前为预设"
              onClick={() => {
                setDraftName(`${projectName} 预设`);
                setSaving(true);
              }}
            >
              <BookmarkPlus size={14} />
            </IconButton>
          ) : undefined
        }
      >
        {saving && (
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 8 }}>
            <input
              className="af-input"
              autoFocus
              value={draftName}
              placeholder="输入预设名称"
              maxLength={32}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitSave();
                if (e.key === 'Escape') setSaving(false);
              }}
              style={{ flex: 1, minWidth: 0, height: 28, fontSize: 12 }}
            />
            <IconButton title="确认保存" variant="solid" onClick={commitSave}>
              <Check size={13} />
            </IconButton>
            <IconButton title="取消" onClick={() => setSaving(false)}>
              <X size={13} />
            </IconButton>
          </div>
        )}
        {userPresets.length === 0 ? (
          <div className="af-empty" style={{ padding: '14px 8px' }}>
            <div style={{ marginBottom: 8 }}>调好场景后，保存为自己的预设</div>
            {!saving && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDraftName(`${projectName} 预设`);
                  setSaving(true);
                }}
              >
                保存当前为预设
              </Button>
            )}
          </div>
        ) : (
          <div className="af-grid-2">
            {userPresets.map((p) => (
              <PresetCard
                key={p.id}
                preset={p}
                onApply={handleApply}
                onDelete={(target) => {
                  deleteUserPreset(target.id);
                  toast(`已删除预设「${target.nameZh}」`);
                }}
              />
            ))}
          </div>
        )}
      </Section>

      <Section title={`官方 · 静态场景 (${staticPresets.length})`} defaultOpen>
        {loading && official.length === 0 ? (
          <div className="af-empty">正在载入预设…</div>
        ) : staticPresets.length === 0 ? (
          <div className="af-empty">暂无静态预设</div>
        ) : (
          <div className="af-grid-2">
            {staticPresets.map((p) => (
              <PresetCard key={p.id} preset={p} onApply={handleApply} />
            ))}
          </div>
        )}
      </Section>

      <Section title={`官方 · 动态运镜 (${animatedPresets.length})`} defaultOpen>
        {animatedPresets.length === 0 ? (
          <div className="af-empty">暂无动态预设</div>
        ) : (
          <div className="af-grid-2">
            {animatedPresets.map((p) => (
              <PresetCard key={p.id} preset={p} onApply={handleApply} />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
