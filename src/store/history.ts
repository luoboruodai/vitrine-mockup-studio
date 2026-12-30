/**
 * 撤销 / 重做历史栈（主控维护）
 *
 * 采用订阅式快照而非侵入每个 action：只监听「文档态」字段的引用变化，
 * 连续拖拽（滑块、旋转手柄）在 320ms 内合并为一步，栈上限 60 步。
 */

import { registerHistoryCheckpoint, useSceneStore, type SceneStoreState } from './sceneStore';

const HISTORY_LIMIT = 60;
const COALESCE_MS = 320;

/** 参与撤销的文档态字段（不含 playhead / 选中项 / 弹窗 / toast / exportSettings 等非场景态） */
const TRACKED_KEYS = [
  'projectName',
  'quality',
  'objects',
  'textLayers',
  'environment',
  'backdrop',
  'stage',
  'camera',
  'autoFrame',
  'post',
  'aspect',
  'timeline',
  'assets',
] as const;

type TrackedKey = (typeof TRACKED_KEYS)[number];
type Snapshot = Pick<SceneStoreState, TrackedKey>;

function pick(s: SceneStoreState): Snapshot {
  const out = {} as Snapshot;
  for (const k of TRACKED_KEYS) {
    (out as Record<string, unknown>)[k] = s[k];
  }
  return out;
}

function sameDoc(a: Snapshot, b: Snapshot): boolean {
  for (const k of TRACKED_KEYS) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

const past: Snapshot[] = [];
const future: Snapshot[] = [];
let baseline: Snapshot | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let restoring = false;
let unsubscribe: (() => void) | null = null;

const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

export function subscribeHistory(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function canUndo(): boolean {
  return past.length > 0;
}

export function canRedo(): boolean {
  return future.length > 0;
}

function commitPending(): void {
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  if (!baseline) return;
  const current = pick(useSceneStore.getState());
  if (sameDoc(baseline, current)) return;
  past.push(baseline);
  if (past.length > HISTORY_LIMIT) past.shift();
  future.length = 0;
  baseline = current;
  emit();
}

function applySnapshot(snap: Snapshot): void {
  restoring = true;
  try {
    const clone = structuredClone(snap);
    useSceneStore.setState((s) => {
      Object.assign(s, clone);
      // 选中项可能已随对象删除而失效，做一次收敛
      if (s.selectedObjectId && !s.objects.some((o) => o.id === s.selectedObjectId)) {
        s.selectedObjectId = s.objects[0]?.id ?? null;
      }
      if (s.selectedTextId && !s.textLayers.some((t) => t.id === s.selectedTextId)) {
        s.selectedTextId = null;
      }
      // 选中项收敛后同步清理失配的粘贴目标槽位，避免 activeSlot 指向已非选中的对象
      const active = s.activeSlot;
      if (active && (active.objectId !== s.selectedObjectId ||
          !s.objects.find(o => o.id === active.objectId)?.media[active.slotId])) {
        s.activeSlot = null;
      }
      s.timeline.playing = false;
      s.playhead = Math.min(s.playhead, s.timeline.duration);
    });
    baseline = pick(useSceneStore.getState());
  } finally {
    restoring = false;
  }
}

export function undo(): boolean {
  commitPending();
  const prev = past.pop();
  if (!prev || !baseline) return false;
  future.push(structuredClone(baseline));
  applySnapshot(structuredClone(prev));
  emit();
  return true;
}

export function redo(): boolean {
  commitPending();
  const next = future.pop();
  if (!next || !baseline) return false;
  past.push(structuredClone(baseline));
  applySnapshot(structuredClone(next));
  emit();
  return true;
}

/** 清空历史并以当前状态为新基线（打开工程 / 重置场景后调用） */
export function resetHistory(): void {
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  past.length = 0;
  future.length = 0;
  baseline = pick(useSceneStore.getState());
  // 运行中打开工程也会走这里：仅在已启动时保持注入，停止状态下复位为 null
  registerHistoryCheckpoint(unsubscribe ? commitPending : null);
  emit();
}

/** 启动历史记录（幂等） */
export function startHistory(): () => void {
  if (unsubscribe) return unsubscribe;
  baseline = pick(useSceneStore.getState());
  registerHistoryCheckpoint(commitPending);
  const unsub = useSceneStore.subscribe((state) => {
    if (restoring || !baseline) return;
    const next = pick(state);
    if (sameDoc(baseline, next)) return;
    if (pendingTimer !== null) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(commitPending, COALESCE_MS);
  });
  unsubscribe = () => {
    registerHistoryCheckpoint(null);
    unsub();
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    unsubscribe = null;
  };
  return unsubscribe;
}
