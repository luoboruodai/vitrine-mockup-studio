/**
 * 单模型渲染错误边界（R3F v9 独立 reconciler）
 *
 * - R3F v9 的 `<Canvas>` 拥有独立 React reconciler，且其外层 ErrorBoundary 会把子树异常
 *   上抛到 DOM 侧 `CanvasImpl`（或触发 Suspense Block 永久挂起）。在单个模型外层放本边界，
 *   可以在内层直接截获异常：不触发 R3F 外层卸载、不挂起 DOM，其余模型/灯光/相机/后期照常渲染。
 * - 捕获异常时降级为空的 `<group />`，除 `console.error` 外同步写入场景 toast（带「重试」入口），
 *   并把未恢复错误登记进导出锁：异常未恢复前禁用顶栏导出、拦截打开导出弹窗与导出器启动，
 *   导出器也在逐帧/静帧渲染后复查该只读锁并立即中止，避免静默导出缺件画面。
 * - `modelId`（或显式 `resetKey`）变化时同步复位并重新挂载子树；重试期间保留导出锁，
 *   直到子树真实渲染成功（`state.error === null`）或边界卸载后才解除。
 * - 错误捕获与复位后调用 `requestStageRedraw` 触发 `invalidate`，确保降级/恢复结果立即上屏，
 *   绝不停留在 `preserveDrawingBuffer` 的旧帧。
 */

import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react';
import { useSceneStore, type SceneStoreState } from '@/store/sceneStore';
import { requestStageRedraw } from './stage/canvasBridge';

export interface ModelErrorBoundaryProps {
  /** 当前模型 id，用于报错定位与切换自动复位 */
  modelId?: string;
  /** 面向用户展示的名称（如样机中文名），未传时回退到 modelId */
  label?: string;
  /** 通知中的类别称谓（默认「样机」，非样机模块可传「渲染模块」） */
  kindLabel?: string;
  /** 错误记录分组 key（同一对象多层边界可分别指定，避免互相覆盖），默认取 modelId */
  errorKey?: string;
  /** 未恢复期间是否阻止导出（默认 true） */
  blockExport?: boolean;
  /** 额外复位令牌（可选）：除 modelId 外需要重试时可传入 */
  resetKey?: unknown;
  /** 自定义降级内容（默认渲染空 <group />） */
  fallback?: ReactNode;
  /** 额外错误通知（抛错会被本边界吞掉，绝不反向影响错误边界自身） */
  onError?: (error: Error, modelId: string) => void;
  children?: ReactNode;
}

interface ModelErrorBoundaryState {
  error: Error | null;
  prevModelId: string | undefined;
  prevResetKey: unknown;
  retryNonce: number;
}

interface ModelErrorRecord {
  key: string;
  ownerId: string;
  modelId: string;
  label: string;
  kindLabel: string;
  blockExport: boolean;
  error: Error;
  retry: () => void;
  toastId: string | null;
}

const modelErrorRecords = new Map<string, ModelErrorRecord>();
const errorListeners = new Set<() => void>();
const blockToastIds = new Set<string>();

let boundaryInstanceSeq = 0;
let exportGuardInstalled = false;
let blockedExportAttempt = false;
let blockPromptTimer: ReturnType<typeof setTimeout> | null = null;
let lastBlockPromptAt = 0;
let originalSetUI: SceneStoreState['setUI'] | null = null;
let originalSetExporting: SceneStoreState['setExporting'] | null = null;

function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  if (typeof value === 'string') return new Error(value);
  try {
    return new Error(String(value));
  } catch {
    return new Error('未知模型渲染异常');
  }
}

function hasBlockingErrorsInternal(): boolean {
  for (const rec of modelErrorRecords.values()) {
    if (rec.blockExport) return true;
  }
  return false;
}

/** 当前是否存在会阻止导出的未恢复错误（只读；供顶栏禁用、导出器启动与导出中途复查共用） */
export function hasModelErrorBlockingExport(): boolean {
  return hasBlockingErrorsInternal();
}

/** 当前是否正处于「已拦截导出、导出器即将读取画布并中止」的窗口（供 SceneCanvas 画布 getter 判定） */
export function isModelErrorExportBlockActive(): boolean {
  return blockedExportAttempt;
}

function formatErrorSubject(): string {
  const blocking = Array.from(modelErrorRecords.values()).filter((r) => r.blockExport);
  const list = blocking.length > 0 ? blocking : Array.from(modelErrorRecords.values());
  const names = Array.from(new Set(list.map((r) => r.label)));
  if (names.length === 0) return '样机「当前模型」';
  const head = names
    .slice(0, 2)
    .map((n) => `「${n}」`)
    .join('');
  const kindLabel =
    list.every((r) => r.kindLabel === list[0].kindLabel) ? list[0].kindLabel : '部件';
  return names.length > 2 ? `${head}等 ${names.length} 个${kindLabel}` : `${kindLabel}${head}`;
}

/** 未恢复错误摘要（如 `样机「旗舰直板手机」加载失败未恢复`） */
export function getModelErrorSummary(): string {
  return `${formatErrorSubject()}加载失败未恢复`;
}

export function subscribeModelErrors(listener: () => void): () => void {
  errorListeners.add(listener);
  return () => {
    errorListeners.delete(listener);
  };
}

function dismissToastSafe(id: string | null | undefined): void {
  if (!id) return;
  try {
    useSceneStore.getState().dismissToast(id);
  } catch {
    // toast 已不存在或 store 不可用时静默忽略
  }
}

/** 走现有 `store.toast` 通道，并把「重试」action 挂到刚创建的 toast 项上（ToastHost 原生支持 action） */
function pushModelToast(message: string): string | null {
  try {
    const st = useSceneStore.getState();
    const prevIds = new Set(st.toasts.map((t) => t.id));
    st.toast(message, 'error');
    const after = useSceneStore.getState().toasts;
    const created = after.find((t) => !prevIds.has(t.id)) ?? after[after.length - 1];
    if (!created) return null;
    const toastId = created.id;
    useSceneStore.setState((s) => {
      const target = s.toasts.find((t) => t.id === toastId);
      if (target) {
        Object.assign(target, {
          action: {
            label: '重试',
            onClick: () => retryAllModelErrors(),
          },
        });
      }
    });
    return toastId;
  } catch (err) {
    console.error('[ModelErrorBoundary] 推送错误通知失败：', err);
    return null;
  }
}

/** 一键重试当前所有未恢复错误；不预先移除记录，待子树真实渲染成功后再解锁导出 */
export function retryAllModelErrors(): void {
  const seen = new Set<() => void>();
  for (const rec of Array.from(modelErrorRecords.values())) {
    if (seen.has(rec.retry)) continue;
    seen.add(rec.retry);
    try {
      rec.retry();
    } catch (err) {
      console.error('[ModelErrorBoundary] 重试回调异常：', err);
    }
  }
  requestStageRedraw(2);
}

function pushBlockToastNow(): string | null {
  for (const id of blockToastIds) dismissToastSafe(id);
  blockToastIds.clear();
  const id = pushModelToast(`已阻止导出：${getModelErrorSummary()}，请先重试`);
  if (id) blockToastIds.add(id);
  return id;
}

/** 拦截导出时的明确提示（去抖防刷；若导出器 catch 又推了泛化错误 toast，补回带重试入口的原因说明） */
function notifyExportBlocked(): void {
  const now = Date.now();
  if (now - lastBlockPromptAt < 800) return;
  lastBlockPromptAt = now;
  pushBlockToastNow();

  if (blockPromptTimer !== null) clearTimeout(blockPromptTimer);
  blockPromptTimer = setTimeout(() => {
    blockPromptTimer = null;
    if (!hasBlockingErrorsInternal()) return;
    const items = useSceneStore.getState().toasts;
    const latestId = items.length > 0 ? items[items.length - 1].id : null;
    if (latestId && !blockToastIds.has(latestId)) {
      blockToastIds.add(latestId);
      pushBlockToastNow();
    }
  }, 40);
}

function handleRecordsChanged(): void {
  if (!hasBlockingErrorsInternal()) {
    blockedExportAttempt = false;
    if (blockPromptTimer !== null) {
      clearTimeout(blockPromptTimer);
      blockPromptTimer = null;
    }
    for (const id of blockToastIds) dismissToastSafe(id);
    blockToastIds.clear();
    lastBlockPromptAt = 0;
  }
  for (const listener of Array.from(errorListeners)) {
    try {
      listener();
    } catch {
      // 单个订阅者异常不影响其余订阅者
    }
  }
}

/**
 * 导出守卫（幂等安装一次）：
 * - 包装 `setUI`：存在未恢复错误时拦截 `exportDialogOpen: true`（顶栏/快捷键/菜单都走这里），改为明确拦截 toast；
 * - 包装 `setExporting`：拦截新的导出启动（不抛错、不把 `store.exporting` 置 true，避免外层弹窗 busy 卡死或 DPR 跳动），
 *   置 `blockedExportAttempt` 让导出器内部的 `getActiveCanvas()` 立即拿到 null 并在其自身 `try/finally` 内中止；
 *   导出走帧 `renderFrameAt`、姿态总线与非导出态 `getActiveCanvas` 完全不受影响。
 */
export function ensureModelErrorExportGuard(): void {
  if (exportGuardInstalled) return;
  exportGuardInstalled = true;
  try {
    const state = useSceneStore.getState();
    originalSetUI = state.setUI;
    originalSetExporting = state.setExporting;

    const wrappedSetExporting: SceneStoreState['setExporting'] = (exporting, progress = 0) => {
      if (!exporting) {
        blockedExportAttempt = false;
        originalSetExporting?.(false, progress);
        return;
      }
      if (hasBlockingErrorsInternal() && !useSceneStore.getState().exporting) {
        blockedExportAttempt = true;
        notifyExportBlocked();
        return;
      }
      originalSetExporting?.(true, progress);
    };

    const wrappedSetUI: SceneStoreState['setUI'] = (patch) => {
      if (patch && patch.exportDialogOpen === true && hasBlockingErrorsInternal()) {
        notifyExportBlocked();
        const next = { ...patch };
        delete next.exportDialogOpen;
        if (Object.keys(next).length > 0) originalSetUI?.(next);
        return;
      }
      originalSetUI?.(patch);
    };

    useSceneStore.setState({
      setExporting: wrappedSetExporting,
      setUI: wrappedSetUI,
    });
  } catch (err) {
    exportGuardInstalled = false;
    console.error('[ModelErrorBoundary] 安装导出守卫失败：', err);
  }
}

function registerModelError(next: ModelErrorRecord, previousKey: string | null): void {
  ensureModelErrorExportGuard();

  if (previousKey && previousKey !== next.key) {
    const prevOwned = modelErrorRecords.get(previousKey);
    if (prevOwned && prevOwned.ownerId === next.ownerId) {
      modelErrorRecords.delete(previousKey);
      dismissToastSafe(prevOwned.toastId);
    }
  }

  const prev = modelErrorRecords.get(next.key);
  if (prev?.toastId) dismissToastSafe(prev.toastId);

  const record: ModelErrorRecord = { ...next, toastId: null };
  modelErrorRecords.set(next.key, record);

  const exportNote = hasBlockingErrorsInternal() ? '，已阻止导出' : '';
  record.toastId = pushModelToast(`${formatErrorSubject()}加载失败${exportNote}`);
  handleRecordsChanged();

  if (record.blockExport && useSceneStore.getState().exportDialogOpen) {
    try {
      useSceneStore.getState().setUI({ exportDialogOpen: false });
    } catch {
      // 关闭弹窗失败不影响导出锁本身
    }
  }
}

export class ModelErrorBoundary extends Component<
  ModelErrorBoundaryProps,
  ModelErrorBoundaryState
> {
  private readonly instanceId = `meb_${++boundaryInstanceSeq}`;
  private registeredKey: string | null = null;
  private disposed = false;

  constructor(props: ModelErrorBoundaryProps) {
    super(props);
    this.state = {
      error: null,
      prevModelId: props.modelId,
      prevResetKey: props.resetKey,
      retryNonce: 0,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<ModelErrorBoundaryState> {
    return { error: toError(error) };
  }

  static getDerivedStateFromProps(
    props: ModelErrorBoundaryProps,
    state: ModelErrorBoundaryState,
  ): Partial<ModelErrorBoundaryState> | null {
    // 注意：React 先执行 processUpdateQueue（写入 getDerivedStateFromError 的 error），
    // 再执行本方法。只有 props 的 modelId / resetKey 相对上次渲染确实改变时才复位，
    // 因此同一轮错误恢复重渲染中不会把刚捕获的 error 清掉。
    if (props.modelId !== state.prevModelId || props.resetKey !== state.prevResetKey) {
      return {
        error: null,
        prevModelId: props.modelId,
        prevResetKey: props.resetKey,
      };
    }
    return null;
  }

  private readonly handleRetry = (): void => {
    if (this.disposed) return;
    this.setState((prev) => ({
      error: null,
      retryNonce: prev.retryNonce + 1,
    }));
    requestStageRedraw(2);
  };

  private clearOwnedError(): void {
    const key = this.registeredKey;
    this.registeredKey = null;
    if (!key) return;
    const existing = modelErrorRecords.get(key);
    if (!existing || existing.ownerId !== this.instanceId) return;
    modelErrorRecords.delete(key);
    dismissToastSafe(existing.toastId);
    handleRecordsChanged();
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const modelId = this.props.modelId ?? 'unknown';
    const normalized = toError(error ?? this.state.error);
    console.error(
      `[ModelErrorBoundary] 模型渲染异常 (modelId=${modelId})，已降级为空组并通知 UI、锁定导出：`,
      normalized,
      info?.componentStack ?? '',
    );
    try {
      this.props.onError?.(normalized, modelId);
    } catch (cbError) {
      console.error('[ModelErrorBoundary] onError 回调执行异常：', cbError);
    }

    this.registerErrorRecord(normalized);
  }

  private registerErrorRecord(normalized: Error): void {
    const modelId = this.props.modelId ?? 'unknown';
    const key = this.props.errorKey ?? modelId;
    const record: ModelErrorRecord = {
      key,
      ownerId: this.instanceId,
      modelId,
      label: this.props.label ?? (modelId === 'unknown' ? '当前模型' : modelId),
      kindLabel: this.props.kindLabel ?? '样机',
      blockExport: this.props.blockExport !== false,
      error: normalized,
      retry: this.handleRetry,
      toastId: null,
    };
    registerModelError(record, this.registeredKey);
    this.registeredKey = key;
    requestStageRedraw(2);
  }

  componentDidUpdate(prevProps: ModelErrorBoundaryProps, prevState: ModelErrorBoundaryState): void {
    const keyChanged =
      prevProps.modelId !== this.props.modelId || prevProps.resetKey !== this.props.resetKey;
    const recovered =
      this.state.error === null &&
      (keyChanged ||
        prevState.error !== null ||
        prevState.retryNonce !== this.state.retryNonce);

    // 只有确认子树已恢复为正常渲染（error === null）才解除导出锁并撤掉旧错误 toast；
    // 重试仍抛错时 state.error 非空，记录继续保留，导出不会被短暂放行。
    if (recovered) {
      this.clearOwnedError();
    }
    if (keyChanged || recovered) {
      requestStageRedraw(2);
    }
  }

  componentDidMount(): void {
    // React StrictMode 会在开发态模拟卸载后立即重挂载：复位 disposed，
    // 否则 handleRetry 会被永久短路；若重挂载时仍处于错误态则补登记错误记录。
    this.disposed = false;
    if (this.state.error !== null && this.registeredKey === null) {
      this.registerErrorRecord(this.state.error);
    }
  }

  componentWillUnmount(): void {
    this.disposed = true;
    this.clearOwnedError();
  }

  render(): ReactNode {
    if (this.state.error !== null) {
      if (this.props.fallback !== undefined) return this.props.fallback;
      return <group name={`model-error-fallback:${this.props.modelId ?? 'unknown'}`} />;
    }
    // 以 retryNonce 作 Fragment key：每次重试强制整棵子树全新挂载，不复用异常前的残余实例；
    // Fragment 不引入额外 Three 节点。重试再抛错时由 getDerivedStateFromError 接管并保留导出锁与重试入口。
    return <Fragment key={this.state.retryNonce}>{this.props.children ?? null}</Fragment>;
  }
}

export default ModelErrorBoundary;
