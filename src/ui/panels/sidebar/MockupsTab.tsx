/**
 * S11 `ui-panels` — 左侧栏「样机」页：搜索 + 分类筛选 + 2 列卡片网格（点击/拖拽添加）
 */

import { useMemo } from 'react';
import type React from 'react';
import { Plus, Search, X } from 'lucide-react';
import type { MockupCategory } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { CATEGORY_LABELS, listModels } from '@/three/registry';
import { IconButton } from '@/ui/kit';
import { CATEGORY_OPTIONS } from '../constants';

/** 模型卡片的拖拽 MIME（画布落点据此调用 addObject） */
export const MODEL_DRAG_MIME = 'application/x-vitrine-model';

/** 分类几何缩略占位（纯 SVG 线稿，酸柠点缀） */
function CategoryGlyph({ category }: { category: MockupCategory }): React.JSX.Element {
  const stroke = 'var(--af-text-dim)';
  const accent = 'var(--af-accent)';
  const common = { fill: 'none', stroke, strokeWidth: 1.4, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 64 44" width="100%" height="100%" aria-hidden>
      {category === 'device' && (
        <>
          <rect x="23" y="6" width="18" height="32" rx="3.5" {...common} />
          <rect x="26" y="10" width="12" height="23" rx="1.5" fill={accent} opacity="0.18" stroke="none" />
          <line x1="29" y1="35" x2="35" y2="35" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}
      {category === 'print' && (
        <>
          <rect x="14" y="8" width="26" height="30" rx="1.5" {...common} />
          <rect x="24" y="12" width="26" height="30" rx="1.5" {...common} fill="var(--af-surface)" />
          <line x1="29" y1="19" x2="44" y2="19" stroke={accent} strokeWidth="2" />
          <line x1="29" y1="25" x2="40" y2="25" stroke={stroke} strokeWidth="1.2" />
          <line x1="29" y1="30" x2="36" y2="30" stroke={stroke} strokeWidth="1.2" />
        </>
      )}
      {category === 'packaging' && (
        <>
          <rect x="22" y="16" width="20" height="24" rx="4" {...common} />
          <rect x="27" y="9" width="10" height="7" rx="1.5" {...common} />
          <line x1="37" y1="6" x2="44" y2="6" stroke={accent} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="32" y1="6" x2="37" y2="6" stroke={accent} strokeWidth="1.6" strokeLinecap="round" />
          <rect x="25" y="23" width="14" height="9" rx="1" fill={accent} opacity="0.22" stroke="none" />
        </>
      )}
      {category === 'apparel' && (
        <>
          <path
            d="M24 10 L18 14 L13 24 L19 27 L21 23 L21 38 L43 38 L43 23 L45 27 L51 24 L46 14 L40 10 C38 14 26 14 24 10 Z"
            {...common}
          />
          <circle cx="32" cy="26" r="4" fill={accent} opacity="0.3" stroke="none" />
        </>
      )}
      {category === 'set' && (
        <>
          <path d="M16 38 L16 22 A16 16 0 0 1 48 22 L48 38" {...common} />
          <line x1="8" y1="38" x2="56" y2="38" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <rect x="24" y="30" width="16" height="8" rx="1" fill={accent} opacity="0.22" stroke="none" />
        </>
      )}
    </svg>
  );
}

export function MockupsTab(): React.JSX.Element {
  const search = useSceneStore((s) => s.mockupSearch);
  const category = useSceneStore((s) => s.mockupCategory);
  const setUI = useSceneStore((s) => s.setUI);
  const addObject = useSceneStore((s) => s.addObject);
  const toast = useSceneStore((s) => s.toast);

  const models = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = category && category !== 'all' ? listModels(category as MockupCategory) : listModels();
    if (!q) return all;
    return all.filter((m) =>
      [m.nameZh, m.name, m.blurb, m.id, CATEGORY_LABELS[m.category], ...m.tags]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [search, category]);

  const handleAdd = (id: string, nameZh: string) => {
    addObject(id);
    toast(`已添加「${nameZh}」到场景`, 'success');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 搜索框 */}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: 10,
            color: 'var(--af-text-mute)',
            pointerEvents: 'none',
          }}
        />
        <input
          className="af-input"
          value={search}
          placeholder="搜索样机、标签…"
          onChange={(e) => setUI({ mockupSearch: e.target.value })}
          style={{ width: '100%', paddingLeft: 30, paddingRight: search ? 28 : 10 }}
          aria-label="搜索样机"
        />
        {search && (
          <div style={{ position: 'absolute', right: 2 }}>
            <IconButton title="清空搜索" onClick={() => setUI({ mockupSearch: '' })}>
              <X size={13} />
            </IconButton>
          </div>
        )}
      </div>

      {/* 分类筛选 */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {CATEGORY_OPTIONS.map((opt) => {
          const active = (category || 'all') === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              className={active ? 'af-pill af-pill--active' : 'af-pill'}
              onClick={() => setUI({ mockupCategory: opt.value })}
              style={{ fontSize: 11, padding: '3px 9px' }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* 2 列卡片网格 */}
      {models.length === 0 ? (
        <div className="af-empty">
          {search ? `没有匹配「${search}」的样机` : '当前分类暂无样机'}
        </div>
      ) : (
        <div className="af-grid-2">
          {models.map((m) => (
            <div
              key={m.id}
              className="af-card"
              role="button"
              tabIndex={0}
              draggable
              title={`点击添加「${m.nameZh}」，或拖拽到画布`}
              onClick={() => handleAdd(m.id, m.nameZh)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleAdd(m.id, m.nameZh);
                }
              }}
              onDragStart={(e) => {
                e.dataTransfer.setData(MODEL_DRAG_MIME, m.id);
                e.dataTransfer.setData('text/plain', m.nameZh);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              style={{
                cursor: 'grab',
                padding: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                position: 'relative',
              }}
            >
              <div
                style={{
                  height: 58,
                  borderRadius: 'var(--af-radius)',
                  background:
                    'radial-gradient(120% 100% at 50% 0%, var(--af-surface-2) 0%, var(--af-bg) 100%)',
                  border: '1px solid var(--af-line)',
                  padding: '6px 10px',
                  position: 'relative',
                }}
              >
                <CategoryGlyph category={m.category} />
                <span
                  style={{
                    position: 'absolute',
                    top: 5,
                    right: 5,
                    fontSize: 9,
                    padding: '1px 5px',
                    borderRadius: 'var(--af-radius-pill)',
                    background: 'rgba(12,12,14,0.7)',
                    color: 'var(--af-text-dim)',
                    border: '1px solid var(--af-line)',
                  }}
                >
                  {CATEGORY_LABELS[m.category]}
                </span>
                <span
                  aria-hidden
                  style={{
                    position: 'absolute',
                    bottom: 5,
                    right: 5,
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    background: 'var(--af-accent)',
                    color: 'var(--af-accent-ink)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Plus size={10} strokeWidth={2.6} />
                </span>
              </div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--af-text)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {m.nameZh}
                </div>
                <div
                  style={{
                    fontSize: 10.5,
                    lineHeight: 1.35,
                    color: 'var(--af-text-mute)',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    marginTop: 2,
                  }}
                >
                  {m.blurb}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <div style={{ fontSize: 10.5, color: 'var(--af-text-mute)', textAlign: 'center' }}>
        共 {models.length} 款 · 点击或拖拽到画布添加
      </div>
    </div>
  );
}
