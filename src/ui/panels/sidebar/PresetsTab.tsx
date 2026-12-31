/**
 * S11 `ui-panels` — 左侧栏「预设」页：我的预设 + 静态场景 / 动态运镜（本机持久化 + 画布缩略图）
 */

import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { Bookmark, BookmarkPlus, Check, Film, Image as ImageIcon, Trash, X } from 'lucide-react';
import type { ScenePreset, SceneSnapshot } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { getActiveCanvas } from '@/three/stage';
import { Button, IconButton, Section } from '@/ui/kit';
import { useOfficialPresets } from '../hooks';

/** 用户预设持久化键（仅存用户自存预设，不影响 .vitrine.json version: 1 契约） */
export const USER_PRESETS_STORAGE_KEY = 'vitrine:user-presets:v1';

function isImageThumb(thumb: string): boolean {
  return /^(data:|blob:|https?:|file:|\/)/.test(thumb);
}

function isValidStoredPreset(raw: unknown): raw is ScenePreset {
  if (!raw || typeof raw !== 'object') return false;
  const p = raw as Partial<ScenePreset>;
  if (typeof p.id !== 'string' || !p.id || p.official === true) return false;
  const name = p.nameZh || p.name;
  if (typeof name !== 'string' || !name.trim()) return false;
  const snap = p.snapshot as SceneSnapshot | undefined;
  if (!snap || typeof snap !== 'object' || !Array.isArray(snap.objects) || !snap.camera || !snap.backdrop) {
    return false;
  }
  return true;
}

function normalizeStoredPreset(p: ScenePreset): ScenePreset {
  const name = (p.nameZh || p.name || '未命名预设').trim();
  return {
    ...p,
    name,
    nameZh: name,
    official: false,
    category: p.category === 'animated' ? 'animated' : 'static',
    thumbnail: typeof p.thumbnail === 'string' ? p.thumbnail : '',
    tags: Array.isArray(p.tags) ? p.tags.filter((t): t is string => typeof t === 'string') : [],
  };
}

function readStoredUserPresets(): ScenePreset[] {
  try {
    const raw = window.localStorage.getItem(USER_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidStoredPreset).map(normalizeStoredPreset);
  } catch {
    return [];
  }
}

function writeStoredUserPresets(presets: ScenePreset[]): boolean {
  try {
    window.localStorage.setItem(USER_PRESETS_STORAGE_KEY, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

/** 用 @/three/stage 的活跃 WebGL 画布抓真实 3D 渲染缩略图（缩至 320px 宽 webp dataURL） */
function captureStageThumbnail(): string | null {
  try {
    const src = getActiveCanvas();
    if (!src || src.width === 0 || src.height === 0) return null;
    const targetW = 320;
    const targetH = Math.max(1, Math.round((src.height / src.width) * targetW));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#141418';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, targetW, targetH);
    const webp = canvas.toDataURL('image/webp', 0.82);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
  } catch {
    return null;
  }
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
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        className="af-card"
        onClick={() => onApply(preset)}
        title={`应用预设「${preset.nameZh}」`}
        style={{
          width: '100%',
          cursor: 'pointer',
          padding: 4,
          gap: 4,
        }}
      >
        <div
          style={{
            width: '100%',
            aspectRatio: '16 / 10',
            borderRadius: 'var(--af-radius-sm)',
            overflow: 'hidden',
            border: '1px solid var(--af-line)',
            background: isImageThumb(preset.thumbnail)
              ? 'var(--af-surface-2)'
              : preset.thumbnail || 'var(--af-surface-2)',
            position: 'relative',
          }}
        >
          {isImageThumb(preset.thumbnail) && (
            <img
              src={preset.thumbnail}
              alt={preset.nameZh}
              draggable={false}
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
              background: 'rgba(12,12,14,0.72)',
              color: preset.category === 'animated' ? 'var(--af-accent)' : 'var(--af-text-dim)',
              border: '1px solid var(--af-line)',
            }}
          >
            {preset.category === 'animated' ? <Film size={10} /> : <ImageIcon size={10} />}
            {preset.category === 'animated' ? '动态' : '静态'}
          </span>
        </div>
        <div
          style={{
            padding: preset.tags.length > 0 ? '0 4px' : '0 4px 4px',
            fontSize: 'var(--af-text-sm)',
            fontWeight: 500,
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
              padding: '0 4px 4px',
              fontSize: 'var(--af-text-2xs)',
              color: 'var(--af-text-dim)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {preset.tags[0]}
          </div>
        )}
      </button>
      {onDelete && (
        <div style={{ position: 'absolute', top: 8, right: 8 }}>
          <IconButton title="删除此预设" variant="pill" onClick={() => onDelete(preset)}>
            <Trash size={11} />
          </IconButton>
        </div>
      )}
    </div>
  );
}

export function PresetsTab(): React.JSX.Element {
  const { presets: scenePresets, loading } = useOfficialPresets();
  const userPresets = useSceneStore((s) => s.userPresets);
  const backdrop = useSceneStore((s) => s.backdrop);
  const projectName = useSceneStore((s) => s.projectName);
  const applyPreset = useSceneStore((s) => s.applyPreset);
  const saveCurrentAsPreset = useSceneStore((s) => s.saveCurrentAsPreset);
  const deleteUserPreset = useSceneStore((s) => s.deleteUserPreset);
  const toast = useSceneStore((s) => s.toast);

  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftName, setDraftName] = useState('');
  const storageWarnedRef = useRef(false);

  // 挂载时从 localStorage 读取用户预设（与内存中尚未落盘的用户预设合并去重）
  useEffect(() => {
    const stored = readStoredUserPresets();
    const inMemory = useSceneStore.getState().userPresets.filter((p) => !p.official);
    const storedIds = new Set(stored.map((p) => p.id));
    const merged = [...inMemory.filter((p) => !storedIds.has(p.id)), ...stored];
    useSceneStore.setState({ userPresets: merged });
    setHydrated(true);

    const onStorage = (e: StorageEvent) => {
      if (e.key !== USER_PRESETS_STORAGE_KEY) return;
      useSceneStore.setState({ userPresets: readStoredUserPresets() });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // 保存 / 删除统一经 store.userPresets 变更后落盘，带容量异常保护
  useEffect(() => {
    if (!hydrated) return;
    const ok = writeStoredUserPresets(userPresets);
    if (!ok && !storageWarnedRef.current) {
      storageWarnedRef.current = true;
      toast('本机存储空间不足，新预设仅保留在本次会话中', 'error');
    } else if (ok) {
      storageWarnedRef.current = false;
    }
  }, [hydrated, userPresets, toast]);

  const staticPresets = scenePresets.filter((p) => p.category === 'static');
  const animatedPresets = scenePresets.filter((p) => p.category === 'animated');

  const handleApply = (p: ScenePreset) => {
    applyPreset(p);
    toast(`已应用预设「${p.nameZh}」`, 'success');
  };

  const fallbackBackdropThumb = (): string => {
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
    return 'var(--af-surface-2)';
  };

  const startSave = () => {
    setDraftName(`${projectName} 预设`);
    setSaving(true);
  };

  const commitSave = () => {
    const name = draftName.trim() || `${projectName} 预设`;
    const thumb = captureStageThumbnail() ?? fallbackBackdropThumb();
    saveCurrentAsPreset(name, thumb);
    setDraftName('');
    setSaving(false);
    toast(`已保存预设「${name}」`, 'success');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <Section
        title={`我的预设 (${userPresets.length})`}
        defaultOpen
        right={
          !saving ? (
            <IconButton title="保存当前为预设" onClick={startSave}>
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
              style={{ flex: 1, minWidth: 0, height: 28, fontSize: 'var(--af-text-sm)' }}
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
          <div className="af-empty af-empty--row" role="status">
            <Bookmark size={14} aria-hidden="true" className="af-empty__icon" />
            <span className="af-empty__text">暂无已存预设</span>
            {!saving && (
              <Button size="sm" variant="ghost" className="af-empty__action" onClick={startSave}>
                保存当前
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

      <Section title={`静态场景 (${staticPresets.length})`} defaultOpen>
        {loading && scenePresets.length === 0 ? (
          <div className="af-empty af-empty--row">
            <span className="af-empty__text">载入中…</span>
          </div>
        ) : staticPresets.length === 0 ? (
          <div className="af-empty af-empty--row" role="status">
            <ImageIcon size={14} aria-hidden="true" className="af-empty__icon" />
            <span className="af-empty__text">暂无静态预设</span>
            {!saving && (
              <Button size="sm" variant="ghost" className="af-empty__action" onClick={startSave}>
                保存当前
              </Button>
            )}
          </div>
        ) : (
          <div className="af-grid-2">
            {staticPresets.map((p) => (
              <PresetCard key={p.id} preset={p} onApply={handleApply} />
            ))}
          </div>
        )}
      </Section>

      <Section title={`动态运镜 (${animatedPresets.length})`} defaultOpen>
        {loading && scenePresets.length === 0 ? (
          <div className="af-empty af-empty--row">
            <span className="af-empty__text">载入中…</span>
          </div>
        ) : animatedPresets.length === 0 ? (
          <div className="af-empty af-empty--row" role="status">
            <Film size={14} aria-hidden="true" className="af-empty__icon" />
            <span className="af-empty__text">暂无动态预设</span>
            {!saving && (
              <Button size="sm" variant="ghost" className="af-empty__action" onClick={startSave}>
                保存当前
              </Button>
            )}
          </div>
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
