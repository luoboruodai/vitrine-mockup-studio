/**
 * S11 `ui-panels` — 共享 Hooks 与跨面板工具
 */

import { useEffect, useRef, useState } from 'react';
import type { HdriPresetId, MediaAsset, ScenePreset } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { ingestDataUrl, ingestFile } from '@/three/media';
import { HDRI_PRESETS } from '@/three/stage';
import { HDRI_FALLBACK, HDRI_ORDER } from './constants';
import { loadOfficialPresets } from './presetsFallback';

/** 帮助弹窗开关事件（store 暂未提供 helpOpen 字段，见交付汇报「契约缺口」） */
export const HELP_EVENT = 'vitrine:toggle-help';

export function openHelpModal(): void {
  window.dispatchEvent(new CustomEvent(HELP_EVENT));
}

/** 判断键盘事件是否发生在可输入元素内（避免快捷键抢输入） */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset'].includes(type);
  }
  return false;
}

let shortcutRefs = 0;
let shortcutHandler: ((e: KeyboardEvent) => void) | null = null;

function handleGlobalKeydown(e: KeyboardEvent): void {
  const st = useSceneStore.getState();
  const mod = e.metaKey || e.ctrlKey;
  if (st.exporting && !(mod && e.key.toLowerCase() === 'e')) return;

  // Cmd/Ctrl+E 打开导出；Cmd/Ctrl+Shift+H 隐藏 HUD；Cmd/Ctrl+/ 帮助
  if (mod) {
    const key = e.key.toLowerCase();
    if (key === 'e' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      st.setUI({ exportDialogOpen: true });
      return;
    }
    if (key === 'h' && e.shiftKey) {
      e.preventDefault();
      st.setUI({ hudHidden: !st.hudHidden });
      return;
    }
    if (key === '/') {
      e.preventDefault();
      openHelpModal();
    }
    return;
  }

  // 模态框打开期间跳过 Space / Delete / H / ? 等全局单键（Esc 交给 Modal 自己处理）
  if (document.querySelector('dialog[open], [aria-modal="true"]')) return;

  if (isEditableTarget(e.target)) return;

  if (e.code === 'Space') {
    // 仅键盘聚焦（:focus-visible）的按钮放行 Space 原生点击，避免鼠标点完按钮后空格误触发
    if (
      e.target instanceof HTMLElement &&
      e.target.tagName === 'BUTTON' &&
      e.target.matches(':focus-visible')
    ) {
      return;
    }
    e.preventDefault();
    st.setPlaying(!st.timeline.playing);
    return;
  }

  if (e.key === 'h' || e.key === 'H') {
    if (e.defaultPrevented) return;
    e.preventDefault();
    st.setUI({ hudHidden: !st.hudHidden });
    return;
  }

  if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
    e.preventDefault();
    openHelpModal();
    return;
  }

  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (e.defaultPrevented) return;
    if (st.selectedTextId) {
      const t = st.textLayers.find((x) => x.id === st.selectedTextId);
      if (t?.locked) {
        st.toast('文字图层已锁定，无法删除', 'error');
        return;
      }
      e.preventDefault();
      st.removeTextLayer(st.selectedTextId);
      st.toast(`已删除文字「${t?.name ?? ''}」`);
      return;
    }
    if (st.selectedObjectId) {
      const o = st.objects.find((x) => x.id === st.selectedObjectId);
      if (o?.locked) {
        st.toast('对象已锁定，请先在图层面板解锁', 'error');
        return;
      }
      e.preventDefault();
      st.removeObject(st.selectedObjectId);
      st.toast(`已删除「${o?.name ?? '对象'}」`);
    }
  }
}

/** 全局快捷键（引用计数，重复调用安全）：空格播放、Delete 删除、H 隐藏 HUD、Cmd/Ctrl+E 导出 */
export function useGlobalShortcuts(): void {
  useEffect(() => {
    shortcutRefs += 1;
    if (!shortcutHandler) {
      shortcutHandler = handleGlobalKeydown;
      window.addEventListener('keydown', shortcutHandler);
    }
    return () => {
      shortcutRefs -= 1;
      if (shortcutRefs <= 0 && shortcutHandler) {
        window.removeEventListener('keydown', shortcutHandler);
        shortcutHandler = null;
        shortcutRefs = 0;
      }
    };
  }, []);
}

/** 官方预设：优先动态加载 `@/presets`，回退内置 6 套 */
export function useOfficialPresets(): { presets: ScenePreset[]; loading: boolean } {
  const [presets, setPresets] = useState<ScenePreset[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    loadOfficialPresets()
      .then((list) => {
        if (alive) setPresets(list);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);
  return { presets, loading };
}

export interface HdriOption {
  id: HdriPresetId;
  nameZh: string;
  swatch: string;
}

function toCssSwatch(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && raw.trim()) return raw;
  if (Array.isArray(raw) && raw.length > 0 && raw.every((c) => typeof c === 'string')) {
    return raw.length === 1 ? raw[0] : `linear-gradient(135deg, ${(raw as string[]).join(', ')})`;
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const from = typeof o.from === 'string' ? o.from : typeof o.top === 'string' ? o.top : null;
    const to = typeof o.to === 'string' ? o.to : typeof o.bottom === 'string' ? o.bottom : null;
    if (from && to) return `linear-gradient(135deg, ${from}, ${to})`;
    if (from) return from;
  }
  return fallback;
}

function normalizeHdriList(raw: unknown): HdriOption[] {
  const entries: { id: string; name?: unknown; swatch?: unknown }[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item === 'object') {
        const o = item as Record<string, unknown>;
        if (typeof o.id === 'string') {
          entries.push({ id: o.id, name: o.nameZh ?? o.label ?? o.name, swatch: o.swatch ?? o.colors });
        }
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
      const o = (val && typeof val === 'object' ? val : {}) as Record<string, unknown>;
      entries.push({ id, name: o.nameZh ?? o.label ?? o.name, swatch: o.swatch ?? o.colors ?? val });
    }
  }
  const valid = entries.filter((e): e is { id: HdriPresetId; name?: unknown; swatch?: unknown } =>
    (HDRI_ORDER as string[]).includes(e.id),
  );
  if (valid.length === 0) {
    return HDRI_ORDER.map((id) => ({ id, ...HDRI_FALLBACK[id] }));
  }
  return valid.map((e) => ({
    id: e.id,
    nameZh: typeof e.name === 'string' && e.name ? e.name : HDRI_FALLBACK[e.id].nameZh,
    swatch: toCssSwatch(e.swatch, HDRI_FALLBACK[e.id].swatch),
  }));
}

/** 环境预设 8 宫格数据（对 S07 `HDRI_PRESETS` 做宽容归一化，缺字段时用兜底色卡） */
export function useHdriPresets(): HdriOption[] {
  const ref = useRef<HdriOption[] | null>(null);
  if (!ref.current) ref.current = normalizeHdriList(HDRI_PRESETS as unknown);
  return ref.current;
}

/** 导入本地图片 / 视频：Electron 走 IPC，浏览器走隐藏 file input */
export async function pickAndIngestMedia(): Promise<MediaAsset[]> {
  const bridge = window.vitrine;
  if (bridge?.openMediaFiles && bridge.readFileAsDataUrl) {
    const res = await bridge.openMediaFiles();
    if (res.canceled || res.files.length === 0) return [];
    const out: MediaAsset[] = [];
    for (const f of res.files) {
      const dataUrl = await bridge.readFileAsDataUrl(f.path);
      out.push(await ingestDataUrl(f.name, dataUrl));
    }
    return out;
  }
  return new Promise<MediaAsset[]>((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/*,video/*';
    input.style.display = 'none';
    const cleanup = () => input.remove();
    input.onchange = async () => {
      const files = Array.from(input.files ?? []);
      cleanup();
      try {
        const out: MediaAsset[] = [];
        for (const file of files) out.push(await ingestFile(file));
        resolve(out);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    };
    input.addEventListener('cancel', () => {
      cleanup();
      resolve([]);
    });
    document.body.appendChild(input);
    input.click();
  });
}

/** 十六进制颜色 + 透明度 → rgba() */
export function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, alpha))})`;
}


