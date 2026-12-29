/**
 * S11 `ui-panels` — 全窗文件拖拽导入遮罩（配合 S08 `useFileDrop`）
 * 外层 `.af-dropzone--overlay` 为透明非阻塞定位层（pointer-events: none），
 * 内层 `.af-dropzone.af-dropzone--active.af-dropzone__card` 为居中卡片。
 *
 * 导入闭环：useFileDrop 只解码文件并回调 MediaAsset[]（自身不写 store），
 * 这里负责 addAssets 入库 + 自动贴到目标槽位 + 如实反馈落点。
 * 目标解析由纯函数 resolveDropTarget 统一给出（含蒙层 title/detail 与实际落点）：
 * 拖入在原生 drop 松手瞬间把 DropTargetPlan 固化到单次 FileDropSession，
 * 解码完成后严格按会话意图校验提交（松手只入库则永远只入库；可贴图会话目标变化则降级只入库）；
 * ⌘V 粘贴等无松手前意图的同步入口仍由 placeAssetsIntoTarget 走实时解析。
 */

import { useEffect, useState } from 'react';
import type React from 'react';
import { Upload } from 'lucide-react';
import type { MediaAsset, MediaSlotSpec, SceneObject } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { useFileDrop } from '@/three/media';
import type {
  FileDropSession,
  UseFileDropOptions,
} from '@/three/media/useFileDrop';
import { getModel } from '@/three/registry';

export interface ActiveSlotTarget {
  objectId: string;
  slotId: string;
}

/** R2 并行落盘的 activeSlot / setActiveSlot 可选视图（未落盘时安全降级为 null） */
interface StoreSlotExtras {
  activeSlot?: ActiveSlotTarget | null;
  setActiveSlot?: (slot: ActiveSlotTarget | null) => void;
}

/** 无兼容槽位可贴且允许新建时用于承接素材的默认样机（主屏幕 accept: both） */
const DEFAULT_CARRY_MODEL_ID = 'device-phone-pro';

function readActiveSlotSelector(s: unknown): ActiveSlotTarget | null {
  const v = (s as StoreSlotExtras | null | undefined)?.activeSlot;
  return v && typeof v.objectId === 'string' && typeof v.slotId === 'string' ? v : null;
}

function slotAcceptsKind(
  spec: MediaSlotSpec | undefined,
  kind?: MediaAsset['kind'] | null,
): boolean {
  if (!spec) return false;
  // kind 为空表示预览时未知素材类型，此时任意有槽位规格者均视为可匹配候选
  if (!kind) return true;
  return spec.accept === 'both' || spec.accept === kind;
}

function findSlotSpec(modelId: string, slotId: string): MediaSlotSpec | undefined {
  return getModel(modelId)?.slots.find((s) => s.id === slotId);
}

function compatibleSlots(
  modelId: string,
  kind?: MediaAsset['kind'] | null,
): MediaSlotSpec[] {
  return (getModel(modelId)?.slots ?? []).filter((s) => slotAcceptsKind(s, kind));
}

function hasOpenModalDom(): boolean {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') {
    return false;
  }
  try {
    return Boolean(document.querySelector('dialog[open], [aria-modal="true"]'));
  } catch {
    return false;
  }
}

/** 从 DragEvent.dataTransfer.items 的 MIME 推断拖入素材类型（无法确定/混合类型时返回 undefined） */
function sniffDraggedKind(dt: DataTransfer | null): MediaAsset['kind'] | undefined {
  if (!dt) return undefined;
  try {
    const kinds = new Set<MediaAsset['kind']>();
    for (const item of Array.from(dt.items ?? [])) {
      if (item.kind !== 'file') continue;
      const t = (item.type || '').toLowerCase();
      if (t.startsWith('image/')) kinds.add('image');
      else if (t.startsWith('video/')) kinds.add('video');
    }
    if (kinds.size !== 1) return undefined;
    const [only] = Array.from(kinds);
    return only;
  } catch {
    return undefined;
  }
}

function kindLabelOf(kind: MediaAsset['kind'] | null): string {
  return kind === 'video' ? '视频' : kind === 'image' ? '图片' : '素材';
}

export type DropTargetAction = 'place' | 'create' | 'library-only';

export type DropLibraryOnlyReason =
  | 'cancelled'
  | 'exporting'
  | 'modal-open'
  | 'selected-no-slots'
  | 'no-compatible-target';

export type DropFallbackReason = 'no-selection' | 'selected-kind-mismatch' | null;

/** resolveDropTarget 所需的只读状态子集（结构兼容 SceneStoreState，亦可传普通对象） */
export interface DropTargetStateInput {
  objects: SceneObject[];
  selectedObjectId?: string | null;
  activeSlot?: ActiveSlotTarget | null;
  exporting?: boolean;
  exportDialogOpen?: boolean;
}

export interface ResolveDropTargetOptions {
  /** 首个素材类型；省略时按「任意类型均可匹配」解析 */
  kind?: MediaAsset['kind'] | null;
  /** 回退时是否允许新建默认样机（默认 true，与 placeAssetsIntoTarget 一致） */
  createIfNeeded?: boolean;
  /** 调用方已知的模态打开状态（与 state.exportDialogOpen 合并） */
  modalOpen?: boolean;
  /** 调用方已知的导出状态（与 state.exporting 合并） */
  exporting?: boolean;
  /** Esc 取消标记 */
  cancelled?: boolean;
}

export interface DropTargetPlan {
  action: DropTargetAction;
  /** action === 'place' 时的目标对象 id */
  objectId: string | null;
  objectName: string | null;
  slotId: string | null;
  slotLabel: string | null;
  /** 首素材是否替换目标槽位已有贴图 */
  replaced: boolean;
  /** 松手时目标对象的模型 id（用于识别解码期间「同 ID 换模型但槽位同名」） */
  targetModelId?: string | null;
  /** 松手时目标槽位已绑定的素材 id（用于识别并发会话或手动换图导致的同槽位身份变化） */
  targetAssetId?: string | null;
  /** 是否属于回退落点（非 activeSlot / 选中样机直达） */
  isFallback: boolean;
  fallbackReason: DropFallbackReason;
  libraryOnlyReason: DropLibraryOnlyReason | null;
  /** 触发回退的选中对象名（选中对象无兼容槽位时） */
  sourceObjectName: string | null;
  /** action === 'create' 时待新建模型 id */
  createModelId: string | null;
  kind: MediaAsset['kind'] | null;
  /** 拖入蒙层标题（与实际执行共用同一 plan） */
  title: string;
  /** 拖入蒙层说明（与实际执行共用同一 plan） */
  detail: string;
}

function makeLibraryOnlyPlan(
  reason: DropLibraryOnlyReason,
  sourceObjectName: string | null,
  kind: MediaAsset['kind'] | null,
): DropTargetPlan {
  let title = '松开导入素材库';
  let detail = '无可用兼容槽位，文件只入库不贴图';
  if (reason === 'cancelled') {
    title = '已取消贴图 · 只入库';
    detail = '已按 Esc 取消贴图，文件只放入素材库';
  } else if (reason === 'exporting') {
    title = '导出进行中 · 只入库不贴图';
    detail = '导出期间不修改场景，文件只放入素材库';
  } else if (reason === 'modal-open') {
    title = '弹窗打开中 · 只入库不贴图';
    detail = '当前有打开的弹窗，文件只放入素材库，不修改背景场景';
  } else if (reason === 'selected-no-slots') {
    title = '松开导入素材库';
    detail = `当前选中「${sourceObjectName ?? ''}」无媒体槽位，文件只入库不贴图`;
  }
  return {
    action: 'library-only',
    objectId: null,
    objectName: null,
    slotId: null,
    slotLabel: null,
    replaced: false,
    isFallback: false,
    fallbackReason: null,
    libraryOnlyReason: reason,
    sourceObjectName,
    createModelId: null,
    kind,
    title,
    detail,
  };
}

function makePlacePlan(params: {
  object: SceneObject;
  slot: MediaSlotSpec;
  kind: MediaAsset['kind'] | null;
  isFallback: boolean;
  fallbackReason: DropFallbackReason;
  sourceObjectName?: string | null;
  fromActiveSlot?: boolean;
}): DropTargetPlan {
  const { object, slot, kind, isFallback, fallbackReason, sourceObjectName, fromActiveSlot } =
    params;
  const replaced = Boolean(object.media[slot.id]?.assetId);
  const targetTitle = `「${object.name} · ${slot.label}」`;
  let detail: string;

  if (fromActiveSlot) {
    detail = replaced
      ? '将替换聚焦槽位的现有贴图，其余文件依次填入兼容空槽位'
      : '贴入聚焦槽位，其余文件依次填入兼容空槽位';
  } else if (!isFallback) {
    detail = replaced
      ? '该对象无兼容空槽位，将替换此槽位现有贴图，多余素材入素材库'
      : '优先贴入兼容空槽位，多余素材存入素材库';
  } else if (fallbackReason === 'selected-kind-mismatch') {
    detail = replaced
      ? `选中「${sourceObjectName ?? ''}」无兼容${kindLabelOf(kind)}空槽，将改贴并替换此槽位现有贴图`
      : `选中「${sourceObjectName ?? ''}」无兼容${kindLabelOf(kind)}槽位，将改贴到此兼容空槽位，多余素材入素材库`;
  } else {
    detail = replaced
      ? '当前未选中样机且无可贴空槽，将替换此兼容槽位现有贴图'
      : '当前未选中样机，将贴入场景中首个兼容空槽位，多余素材入素材库';
  }

  return {
    action: 'place',
    objectId: object.id,
    objectName: object.name,
    slotId: slot.id,
    slotLabel: slot.label,
    replaced,
    targetModelId: object.modelId,
    targetAssetId: object.media[slot.id]?.assetId ?? null,
    isFallback,
    fallbackReason,
    libraryOnlyReason: null,
    sourceObjectName: sourceObjectName ?? null,
    createModelId: null,
    kind,
    title: `${replaced ? '松开替换' : '松开应用到'}${targetTitle}`,
    detail,
  };
}

function makeCreatePlan(params: {
  kind: MediaAsset['kind'] | null;
  slot: MediaSlotSpec;
  fallbackReason: DropFallbackReason;
  sourceObjectName: string | null;
  sceneEmpty: boolean;
}): DropTargetPlan {
  const { kind, slot, fallbackReason, sourceObjectName, sceneEmpty } = params;
  const detail =
    fallbackReason === 'selected-kind-mismatch'
      ? `选中「${sourceObjectName ?? ''}」无兼容${kindLabelOf(kind)}槽位，将新建默认样机贴入「${slot.label}」`
      : sceneEmpty
        ? '当前场景为空，将自动放置默认样机并贴入素材'
        : `未选中样机且场景中无兼容空槽位，将新建默认样机贴入「${slot.label}」`;

  return {
    action: 'create',
    objectId: null,
    objectName: null,
    slotId: slot.id,
    slotLabel: slot.label,
    replaced: false,
    isFallback: true,
    fallbackReason,
    libraryOnlyReason: null,
    sourceObjectName,
    createModelId: DEFAULT_CARRY_MODEL_ID,
    kind,
    title: '松开新建样机并贴图',
    detail,
  };
}

/**
 * 拖入落点统一纯函数（蒙层预览与 placeAssetsIntoTarget 共用）。
 *
 * 规则优先级：
 * 0. 硬保护（严格只入库、不改场景、不新建）：Esc 取消 > 导出中 > 模态框打开（含 exportDialogOpen）。
 * 1. 选中对象无任何媒体槽位（含所有 set-* 展台）：严格只入库，绝不回退到其它对象、绝不新建手机。
 * 2. activeSlot 聚焦槽位：仅当 activeSlot.objectId === state.selectedObjectId（归属一致）才生效，
 *    存在、槽位规格有效且兼容素材类型时直达（已满则预告替换）；归属不一致则忽略并走选中对象规则。
 * 3. 选中样机有兼容槽位：第一个兼容空槽位；若兼容槽位全满则替换该对象首个兼容槽位（明确预告替换）。
 * 4. 仅当「没有任何选中对象」或「选中对象有槽位但类型不兼容」才走以下回退顺序（蒙层如实写明去向）：
 *    ① 场景顺序首个有「兼容空槽位」的其它对象（不覆盖他人贴图）
 *    → ② createIfNeeded 且默认样机兼容该类型：新建默认样机并贴入
 *    → ③（仅 !createIfNeeded）其它对象的兼容已满槽位（预告替换）
 *    → ④ 以上皆无：只入库。
 */
export function resolveDropTarget(
  state: DropTargetStateInput,
  options?: ResolveDropTargetOptions | MediaAsset['kind'],
): DropTargetPlan {
  const opts: ResolveDropTargetOptions =
    typeof options === 'string' ? { kind: options } : options ?? {};
  const kind = opts.kind ?? null;
  const createIfNeeded = opts.createIfNeeded ?? true;
  const objects = Array.isArray(state.objects) ? state.objects : [];
  const rawActiveSlot = readActiveSlotSelector(state);
  // R2-P1-02：activeSlot 必须归属当前选中对象才生效，残留/跨对象 activeSlot 一律忽略
  const activeSlot =
    rawActiveSlot && rawActiveSlot.objectId === state.selectedObjectId
      ? rawActiveSlot
      : null;

  const libraryOnly = (
    reason: DropLibraryOnlyReason,
    sourceObjectName: string | null = null,
  ): DropTargetPlan => makeLibraryOnlyPlan(reason, sourceObjectName, kind);

  // 0. 硬保护：只入库不修改场景
  if (opts.cancelled) return libraryOnly('cancelled');
  if (opts.exporting || state.exporting) return libraryOnly('exporting');
  if (opts.modalOpen || state.exportDialogOpen) return libraryOnly('modal-open');

  const selected = objects.find((o) => o.id === state.selectedObjectId) ?? null;

  // 1. 无媒体槽位的选中对象（set-* 展台等）：严格只入库，不回退、不新建
  if (selected) {
    const selectedSlots = getModel(selected.modelId)?.slots ?? [];
    if (selectedSlots.length === 0) {
      return libraryOnly('selected-no-slots', selected.name);
    }
  }

  // 2. activeSlot 聚焦槽位
  if (activeSlot) {
    const obj = objects.find((o) => o.id === activeSlot.objectId) ?? null;
    const slot = obj ? findSlotSpec(obj.modelId, activeSlot.slotId) : undefined;
    if (obj && slot && slotAcceptsKind(slot, kind)) {
      return makePlacePlan({
        object: obj,
        slot,
        kind,
        isFallback: false,
        fallbackReason: null,
        fromActiveSlot: true,
      });
    }
  }

  // 3. 选中样机兼容槽位（空槽优先，无兼容空槽则替换该对象首个兼容槽位）
  if (selected) {
    const compat = compatibleSlots(selected.modelId, kind);
    if (compat.length > 0) {
      const empty = compat.find((s) => !selected.media[s.id]?.assetId);
      return makePlacePlan({
        object: selected,
        slot: empty ?? compat[0],
        kind,
        isFallback: false,
        fallbackReason: null,
      });
    }
  }

  // 4. 回退顺序（仅限无选中对象或选中对象类型不兼容）
  const fallbackReason: Exclude<DropFallbackReason, null> = selected
    ? 'selected-kind-mismatch'
    : 'no-selection';
  const sourceObjectName = selected ? selected.name : null;

  for (const o of objects) {
    if (selected && o.id === selected.id) continue;
    const empty = compatibleSlots(o.modelId, kind).find(
      (s) => !o.media[s.id]?.assetId,
    );
    if (empty) {
      return makePlacePlan({
        object: o,
        slot: empty,
        kind,
        isFallback: true,
        fallbackReason,
        sourceObjectName,
      });
    }
  }

  const carrySlots = compatibleSlots(DEFAULT_CARRY_MODEL_ID, kind);
  if (createIfNeeded && carrySlots.length > 0) {
    return makeCreatePlan({
      kind,
      slot: carrySlots[0],
      fallbackReason,
      sourceObjectName,
      sceneEmpty: objects.length === 0,
    });
  }

  if (!createIfNeeded) {
    for (const o of objects) {
      if (selected && o.id === selected.id) continue;
      const compat = compatibleSlots(o.modelId, kind);
      if (compat.length > 0) {
        return makePlacePlan({
          object: o,
          slot: compat[0],
          kind,
          isFallback: true,
          fallbackReason,
          sourceObjectName,
        });
      }
    }
  }

  return libraryOnly('no-compatible-target');
}

function samePlanDestination(a: DropTargetPlan, b: DropTargetPlan): boolean {
  return (
    a.action === b.action &&
    a.objectId === b.objectId &&
    a.createModelId === b.createModelId &&
    a.slotId === b.slotId &&
    a.replaced === b.replaced &&
    a.isFallback === b.isFallback &&
    a.fallbackReason === b.fallbackReason &&
    a.libraryOnlyReason === b.libraryOnlyReason
  );
}

function shortPlanLabel(plan: DropTargetPlan): string {
  if (plan.action === 'library-only') return '只入素材库';
  if (plan.action === 'create') return `新建默认样机贴入「${plan.slotLabel ?? ''}」`;
  return `${plan.replaced ? '替换' : '贴到'}「${plan.objectName} · ${plan.slotLabel}」`;
}

/** 无法从拖拽 MIME 得知素材类型（混合或系统未提供）时，按图片/视频两种真实分支如实合并文案 */
function describeUnknownKindDrop(
  state: DropTargetStateInput,
  options: ResolveDropTargetOptions,
): { title: string; detail: string } {
  const imagePlan = resolveDropTarget(state, { ...options, kind: 'image' });
  const videoPlan = resolveDropTarget(state, { ...options, kind: 'video' });
  if (samePlanDestination(imagePlan, videoPlan)) {
    const merged = resolveDropTarget(state, { ...options, kind: null });
    return { title: merged.title, detail: merged.detail };
  }
  return {
    title: '松开按素材类型导入贴图',
    detail: `图片：${shortPlanLabel(imagePlan)}；视频：${shortPlanLabel(videoPlan)}`,
  };
}

/** 拖入悬停时的落点预览文案（与 placeAssetsIntoTarget 调用同一个 resolveDropTarget） */
export function describeDropDestination(
  state: DropTargetStateInput,
  options?: ResolveDropTargetOptions,
): { title: string; detail: string } {
  const plan = resolveDropTarget(state, options);
  return { title: plan.title, detail: plan.detail };
}

/** 松手时计划允许贴图、但提交前因上下文变化被降级为只入库的具体原因 */
export type DropIntentDowngradeReason =
  | 'cancelled'
  | 'exporting'
  | 'modal-open'
  | 'target-removed'
  | 'slot-missing'
  | 'kind-mismatch'
  | 'target-changed';

export interface DropIntentCommitResolution {
  /** 实际应执行的计划（降级后为 library-only） */
  plan: DropTargetPlan;
  /** 松手时该会话是否允许贴图/新建 */
  intentAllowedPlace: boolean;
  /** 是否由「可贴图」降级为「只入库」 */
  downgraded: boolean;
  downgradeReason: DropIntentDowngradeReason | null;
  /** 降级原因说明（DropOverlay 据此 toast，告知用户为何未贴图） */
  downgradeMessage: string | null;
}

function libraryOnlyReasonForDowngrade(
  reason: DropIntentDowngradeReason,
): DropLibraryOnlyReason {
  if (reason === 'cancelled' || reason === 'exporting' || reason === 'modal-open') {
    return reason;
  }
  return 'no-compatible-target';
}

/**
 * 在原生 drop 松手瞬间生成会话投放意图（供 useFileDrop 的 onDropStart 同步调用）。
 * 直接读取当下 store 与 DOM 模态状态，不依赖 React 渲染闭包，保证与松手时刻一致。
 */
export function createDropSessionPlan(options?: {
  kind?: MediaAsset['kind'] | null;
  cancelled?: boolean;
  createIfNeeded?: boolean;
}): DropTargetPlan {
  const st = useSceneStore.getState();
  return resolveDropTarget(st, {
    kind: options?.kind ?? null,
    createIfNeeded: options?.createIfNeeded ?? true,
    cancelled: Boolean(options?.cancelled),
    modalOpen: Boolean(st.exportDialogOpen) || hasOpenModalDom(),
    exporting: st.exporting,
  });
}

/**
 * 提交前按会话意图解析最终执行计划（纯函数，不改 store）：
 * 1. 松手时已是 library-only（展台无槽位 / 弹窗打开 / 导出中 / Esc 取消 / 无兼容目标）：
 *    无条件锁定原只入库计划，绝不因后续选中对象变化或弹窗关闭而转为贴图。
 * 2. 松手时允许 place / create：
 *    提交时刻重新校验取消标记、导出/模态硬保护、目标对象仍存在、槽位仍存在且类型兼容，
 *    并用最新 state 重新调用 resolveDropTarget 比对落点是否与松手时一致；
 *    任一项变化即降级为 library-only（绝不改写新选中对象或他人贴图），并给出降级原因。
 */
export function resolveDropSessionCommit(
  intentPlan: DropTargetPlan,
  state: DropTargetStateInput,
  options?: {
    kind?: MediaAsset['kind'] | null;
    createIfNeeded?: boolean;
    cancelled?: boolean;
    modalOpen?: boolean;
    exporting?: boolean;
  },
): DropIntentCommitResolution {
  const kind = options?.kind ?? intentPlan.kind;
  const createIfNeeded = options?.createIfNeeded ?? true;
  const intentAllowedPlace =
    intentPlan.action === 'place' || intentPlan.action === 'create';

  if (!intentAllowedPlace) {
    const lockedPlan =
      intentPlan.action === 'library-only'
        ? intentPlan
        : makeLibraryOnlyPlan(
            intentPlan.libraryOnlyReason ?? 'no-compatible-target',
            intentPlan.sourceObjectName,
            kind,
          );
    return {
      plan: lockedPlan,
      intentAllowedPlace: false,
      downgraded: false,
      downgradeReason: null,
      downgradeMessage: null,
    };
  }

  const degrade = (
    reason: DropIntentDowngradeReason,
    message: string,
  ): DropIntentCommitResolution => ({
    plan: makeLibraryOnlyPlan(
      libraryOnlyReasonForDowngrade(reason),
      intentPlan.sourceObjectName,
      kind,
    ),
    intentAllowedPlace: true,
    downgraded: true,
    downgradeReason: reason,
    downgradeMessage: message,
  });

  // 1. 提交时刻硬保护（会话取消 / 导出 / 模态）
  if (options?.cancelled) {
    return degrade('cancelled', '本次导入已取消贴图');
  }
  if (options?.exporting || state.exporting) {
    return degrade('exporting', '解码期间进入导出状态，已取消自动贴图');
  }
  if (options?.modalOpen || state.exportDialogOpen) {
    return degrade('modal-open', '解码期间弹窗处于打开状态，已取消自动贴图');
  }

  // 2. 目标对象、槽位规格与素材类型兼容校验
  const objects = Array.isArray(state.objects) ? state.objects : [];
  if (intentPlan.action === 'place') {
    const targetObject =
      objects.find((o) => o.id === intentPlan.objectId) ?? null;
    if (!targetObject) {
      return degrade(
        'target-removed',
        `松手时的目标对象「${intentPlan.objectName ?? ''}」已不存在`,
      );
    }
    const slot = intentPlan.slotId
      ? findSlotSpec(targetObject.modelId, intentPlan.slotId)
      : undefined;
    if (!slot) {
      return degrade(
        'slot-missing',
        `目标「${targetObject.name}」的槽位「${intentPlan.slotLabel ?? intentPlan.slotId ?? ''}」已不存在`,
      );
    }
    if (!slotAcceptsKind(slot, kind)) {
      return degrade(
        'kind-mismatch',
        `目标槽位「${slot.label}」与当前素材类型不兼容`,
      );
    }
    // 目标身份校验：仅靠 replaced 布尔无法区分「同一已占用槽位里的素材已被换掉」，
    // 例如慢会话先松手、快会话后松手但先完成贴图，或解码期间手动换图/撤销/同 ID 换模型
    if (
      intentPlan.targetModelId !== undefined &&
      targetObject.modelId !== intentPlan.targetModelId
    ) {
      return degrade(
        'target-changed',
        `目标「${targetObject.name}」在解码期间已切换模型，为避免误贴已取消自动贴图`,
      );
    }
    if (
      intentPlan.targetAssetId !== undefined &&
      (targetObject.media[slot.id]?.assetId ?? null) !== intentPlan.targetAssetId
    ) {
      return degrade(
        'target-changed',
        `目标槽位「${slot.label}」的贴图在解码期间已变化，为避免覆盖新贴图已取消自动贴图`,
      );
    }
  } else if (intentPlan.action === 'create') {
    const modelId = intentPlan.createModelId ?? DEFAULT_CARRY_MODEL_ID;
    const slot = intentPlan.slotId
      ? findSlotSpec(modelId, intentPlan.slotId)
      : undefined;
    if (!getModel(modelId) || !slot) {
      return degrade('slot-missing', '松手时计划新建的默认样机或目标槽位已不可用');
    }
    if (!slotAcceptsKind(slot, kind)) {
      return degrade('kind-mismatch', '默认样机目标槽位与当前素材类型不兼容');
    }
  }

  // 3. 落点上下文一致性：选中对象 / activeSlot / 回退来源 / 占用替换关系任一变化都会体现为计划不同
  const livePlan = resolveDropTarget(state, {
    kind,
    createIfNeeded,
    modalOpen: false,
    exporting: false,
    cancelled: false,
  });
  if (!samePlanDestination(intentPlan, livePlan)) {
    return degrade(
      'target-changed',
      `投放目标与松手时不一致（松手时：${shortPlanLabel(intentPlan)}），为避免误覆盖已取消自动贴图`,
    );
  }

  return {
    plan: intentPlan,
    intentAllowedPlace: true,
    downgraded: false,
    downgradeReason: null,
    downgradeMessage: null,
  };
}

export interface PlaceAssetsOutcome {
  placedCount: number;
  replacedCount: number;
  libraryOnlyCount: number;
  objectCreated: boolean;
  objectName: string | null;
  placements: {
    objectId: string;
    objectName: string;
    slotId: string;
    slotLabel: string;
    replaced: boolean;
  }[];
  /** 整批未贴槽时的原因（placedCount === 0 时有值） */
  libraryOnlyReason?: DropLibraryOnlyReason | null;
  /** 松手后上下文变化导致由可贴图降级为只入库时的具体原因（非降级为 null） */
  downgradeReason?: DropIntentDowngradeReason | null;
  /** 降级原因说明（非降级为 null） */
  downgradeMessage?: string | null;
}

export interface PlaceAssetsIntoTargetOptions {
  createIfNeeded?: boolean;
  /** Esc / 调用方取消标记（可选，向后兼容） */
  cancelled?: boolean;
  /** 调用方已知模态状态（可选；只会与实时 DOM/store 检测合并加强保护） */
  modalOpen?: boolean;
  /**
   * 原生 drop 松手时固化到单次会话的投放计划。
   * 传入后严格按会话意图提交；省略时（如 ⌘V 粘贴）按调用时刻实时状态解析（向后兼容）。
   */
  intent?: DropTargetPlan | null;
  /** 单次拖入会话（读取其独立的 cancelled 标记，不与其他并发会话共享） */
  session?: { readonly cancelled: boolean } | null;
}

/**
 * 素材入库并自动贴图（拖入与 ⌘V 粘贴共用，向后兼容）：
 * 1. 全部素材先写入 store 素材库；
 * 2. 若传入会话 `intent`：严格按 `resolveDropSessionCommit` 校验并执行松手时意图，
 *    松手只入库永远只入库，可贴图但上下文变化则降级只入库；
 *    若未传 `intent`（粘贴等实时入口）：读取最新 store 与实时 DOM 模态状态调用 `resolveDropTarget`；
 * 3. 多文件后续素材填入同一目标对象剩余兼容空槽位，溢出只留素材库、不覆盖已有贴图。
 */
export function placeAssetsIntoTarget(
  assets: MediaAsset[],
  options?: PlaceAssetsIntoTargetOptions,
): PlaceAssetsOutcome {
  const createIfNeeded = options?.createIfNeeded ?? true;
  const outcome: PlaceAssetsOutcome = {
    placedCount: 0,
    replacedCount: 0,
    libraryOnlyCount: 0,
    objectCreated: false,
    objectName: null,
    placements: [],
    libraryOnlyReason: null,
    downgradeReason: null,
    downgradeMessage: null,
  };
  if (assets.length === 0) return outcome;

  useSceneStore.getState().addAssets(assets);

  const latest = useSceneStore.getState();
  let plan: DropTargetPlan;
  if (options?.intent != null) {
    // 拖入会话：只按松手时固化的意图做校验，绝不按解码完成时的最新选中对象重新选目标
    const commit = resolveDropSessionCommit(options.intent, latest, {
      kind: assets[0].kind,
      createIfNeeded,
      cancelled: Boolean(options.cancelled || options.session?.cancelled),
      modalOpen: Boolean(options.modalOpen) || hasOpenModalDom(),
      exporting: latest.exporting,
    });
    plan = commit.plan;
    outcome.downgradeReason = commit.downgradeReason;
    outcome.downgradeMessage = commit.downgradeMessage;
  } else {
    // ⌘V 粘贴 / 直接调用等无松手前意图入口：保持实时解析
    plan = resolveDropTarget(latest, {
      kind: assets[0].kind,
      createIfNeeded,
      cancelled: Boolean(options?.cancelled),
      modalOpen:
        Boolean(options?.modalOpen) ||
        Boolean(latest.exportDialogOpen) ||
        hasOpenModalDom(),
      exporting: latest.exporting,
    });
  }

  if (plan.action === 'library-only') {
    outcome.libraryOnlyCount = assets.length;
    outcome.libraryOnlyReason = plan.libraryOnlyReason;
    return outcome;
  }

  const markExecutionFallback = (): void => {
    if (options?.intent != null && outcome.downgradeReason == null) {
      outcome.downgradeReason = 'slot-missing';
      outcome.downgradeMessage = '目标槽位在执行贴图前已不可用，已取消自动贴图';
    }
  };

  const assignedByObject = new Map<string, Set<string>>();
  const isOccupied = (obj: SceneObject, slotId: string): boolean =>
    Boolean(obj.media[slotId]?.assetId) || Boolean(assignedByObject.get(obj.id)?.has(slotId));
  const markAssigned = (objectId: string, slotId: string): void => {
    const set = assignedByObject.get(objectId) ?? new Set<string>();
    set.add(slotId);
    assignedByObject.set(objectId, set);
  };
  const assignOne = (
    objectId: string,
    slot: MediaSlotSpec,
    asset: MediaAsset,
  ): boolean => {
    const objNow = useSceneStore.getState().objects.find((o) => o.id === objectId);
    if (!objNow || !slotAcceptsKind(slot, asset.kind)) return false;
    const replaced = Boolean(objNow.media[slot.id]?.assetId);
    useSceneStore.getState().assignMedia(objNow.id, slot.id, asset.id);
    markAssigned(objNow.id, slot.id);
    outcome.placedCount += 1;
    if (replaced) outcome.replacedCount += 1;
    outcome.objectName = objNow.name;
    outcome.placements.push({
      objectId: objNow.id,
      objectName: objNow.name,
      slotId: slot.id,
      slotLabel: slot.label,
      replaced,
    });
    return true;
  };

  let targetObjectId: string | null = null;
  let firstSlot: MediaSlotSpec | null = null;

  if (plan.action === 'create' && plan.createModelId) {
    const createdId = useSceneStore.getState().addObject(plan.createModelId);
    const createdObj =
      useSceneStore.getState().objects.find((o) => o.id === createdId) ?? null;
    if (createdObj) {
      outcome.objectCreated = true;
      targetObjectId = createdObj.id;
      const spec = plan.slotId
        ? findSlotSpec(createdObj.modelId, plan.slotId)
        : undefined;
      firstSlot =
        spec && slotAcceptsKind(spec, assets[0].kind)
          ? spec
          : options?.intent != null
            ? null
            : compatibleSlots(createdObj.modelId, assets[0].kind)[0] ?? null;
    }
  } else if (plan.action === 'place' && plan.objectId && plan.slotId) {
    const objNow =
      useSceneStore.getState().objects.find((o) => o.id === plan.objectId) ?? null;
    const spec = objNow ? findSlotSpec(objNow.modelId, plan.slotId) : undefined;
    if (objNow && spec && slotAcceptsKind(spec, assets[0].kind)) {
      targetObjectId = objNow.id;
      firstSlot = spec;
    }
  }

  if (!targetObjectId || !firstSlot) {
    markExecutionFallback();
    outcome.libraryOnlyCount = assets.length;
    outcome.libraryOnlyReason = 'no-compatible-target';
    return outcome;
  }
  const resolvedTargetId = targetObjectId;

  if (!assignOne(resolvedTargetId, firstSlot, assets[0])) {
    markExecutionFallback();
    outcome.libraryOnlyCount = assets.length;
    outcome.libraryOnlyReason = 'no-compatible-target';
    return outcome;
  }

  for (const asset of assets.slice(1)) {
    const objNow = useSceneStore.getState().objects.find(
      (o) => o.id === resolvedTargetId,
    );
    if (!objNow) {
      outcome.libraryOnlyCount += 1;
      continue;
    }
    const empty = compatibleSlots(objNow.modelId, asset.kind).find(
      (s) => !isOccupied(objNow, s.id),
    );
    if (empty && assignOne(resolvedTargetId, empty, asset)) {
      continue;
    }
    outcome.libraryOnlyCount += 1;
  }

  if (outcome.placedCount > 0) {
    const lastPlacement = outcome.placements[outcome.placements.length - 1];
    const nextState = useSceneStore.getState();
    nextState.selectObject(resolvedTargetId);
    nextState.setUI({ inspectorOpen: true });
    const setActive = (nextState as unknown as StoreSlotExtras).setActiveSlot;
    if (typeof setActive === 'function' && lastPlacement) {
      setActive({ objectId: lastPlacement.objectId, slotId: lastPlacement.slotId });
    }
  }

  return outcome;
}

/** 模块级稳定 options：onDropStart 在原生 drop 同步阶段执行，直接读取最新 store/DOM 而非渲染闭包 */
const dropSessionHookOptions: UseFileDropOptions<DropTargetPlan> = {
  onDropStart: (session) =>
    createDropSessionPlan({
      kind: session.kind,
      cancelled: session.cancelled,
      createIfNeeded: true,
    }),
};

export function DropOverlay(): React.JSX.Element | null {
  const toast = useSceneStore((s) => s.toast);
  const objects = useSceneStore((s) => s.objects);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const activeSlot = useSceneStore(readActiveSlotSelector);
  const exporting = useSceneStore((s) => s.exporting);
  const exportDialogOpen = useSceneStore((s) => s.exportDialogOpen);

  const [modalOpenDom, setModalOpenDom] = useState<boolean>(() => hasOpenModalDom());
  const [draggedKind, setDraggedKind] = useState<MediaAsset['kind'] | undefined>(
    undefined,
  );

  const { dragging } = useFileDrop((assets, session) => {
    if (assets.length === 0) return;

    try {
      // 会话意图在原生 drop 时已由 onDropStart 绑定到 session.intent；
      // 解码完成后只消费本会话的 intent 与 session.cancelled，不读取 Esc 共享标记重新选目标。
      // 若会话对象存在但意图缺失（异常兜底），安全降级为只入库；仅无会话的外部直调才走实时解析。
      const intent = session
        ? session.intent ??
          makeLibraryOnlyPlan('no-compatible-target', null, assets[0].kind)
        : null;
      const res = placeAssetsIntoTarget(
        assets,
        intent
          ? { createIfNeeded: true, intent, session: session ?? null }
          : { createIfNeeded: true },
      );
      const st = useSceneStore.getState();

      if (res.placedCount === 0) {
        st.setUI({ sidebarOpen: true, sidebarTab: 'assets' });
        if (res.downgradeMessage) {
          st.toast(
            `${res.downgradeMessage}，${assets.length} 个素材已放入素材库`,
            'info',
          );
        } else if (res.libraryOnlyReason === 'cancelled') {
          st.toast(`已取消贴图，${assets.length} 个素材已放入素材库`, 'info');
        } else if (res.libraryOnlyReason === 'exporting') {
          st.toast(`导出进行中，${assets.length} 个素材已放入素材库`, 'info');
        } else if (res.libraryOnlyReason === 'modal-open') {
          st.toast(
            `弹窗打开期间不修改背景场景，${assets.length} 个素材已放入素材库`,
            'info',
          );
        } else if (res.libraryOnlyReason === 'selected-no-slots') {
          st.toast(
            `选中对象无媒体槽位，已导入 ${assets.length} 个素材到素材库（未贴图）`,
            'info',
          );
        } else {
          st.toast(`已导入 ${assets.length} 个素材到素材库`, 'info');
        }
      } else if (res.libraryOnlyCount === 0) {
        const p = res.placements[0];
        const verb = p.replaced ? '替换' : '贴到';
        toast(
          assets.length === 1
            ? `${res.objectCreated ? '已新建样机并' : '已导入并'}${verb}「${p.objectName} · ${p.slotLabel}」`
            : `已导入并贴入「${res.objectName}」的 ${res.placedCount} 个槽位`,
          'success',
        );
      } else {
        st.setUI({ sidebarOpen: true, sidebarTab: 'assets' });
        st.toast(
          `已导入 ${assets.length} 个素材：${res.placedCount} 个贴到「${res.objectName}」，${res.libraryOnlyCount} 个入素材库`,
          'info',
        );
      }
    } catch (err) {
      useSceneStore
        .getState()
        .toast(
          `素材已入库，自动贴图失败：${err instanceof Error ? err.message : String(err)}`,
          'error',
        );
    }
  }, dropSessionHookOptions);

  useEffect(() => {
    if (!dragging) setDraggedKind(undefined);
  }, [dragging]);

  // 拖拽悬停期间用 MutationObserver 跟踪模态框开关，保证蒙层预告与 drop 执行一致
  useEffect(() => {
    if (!dragging || typeof document === 'undefined') return undefined;
    const syncModal = (): void => setModalOpenDom(hasOpenModalDom());
    syncModal();
    if (typeof MutationObserver === 'undefined' || !document.body) return undefined;
    const observer = new MutationObserver(syncModal);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'aria-modal'],
    });
    return () => observer.disconnect();
  }, [dragging]);

  // 从 dragenter / dragover 的 DataTransfer.items MIME 读取拖入类型（图片/视频），供蒙层精确预告
  useEffect(() => {
    const onDrag = (e: DragEvent): void => {
      const types = e.dataTransfer?.types;
      if (!types || !Array.from(types).includes('Files')) return;
      setDraggedKind(sniffDraggedKind(e.dataTransfer ?? null));
    };
    window.addEventListener('dragenter', onDrag);
    window.addEventListener('dragover', onDrag);
    return () => {
      window.removeEventListener('dragenter', onDrag);
      window.removeEventListener('dragover', onDrag);
    };
  }, []);

  if (!dragging) return null;

  const modalOpen = modalOpenDom || exportDialogOpen;
  const snapshot: DropTargetStateInput = {
    objects,
    selectedObjectId,
    activeSlot,
    exporting,
    exportDialogOpen,
  };
  const dest = draggedKind
    ? resolveDropTarget(snapshot, {
        kind: draggedKind,
        modalOpen,
        exporting,
        createIfNeeded: true,
      })
    : describeUnknownKindDrop(snapshot, {
        modalOpen,
        exporting,
        createIfNeeded: true,
      });

  return (
    <div className="af-dropzone--overlay" role="status" aria-live="polite">
      <div className="af-dropzone af-dropzone--active af-dropzone__card">
        <Upload size={30} color="var(--af-accent)" />
        <div>{dest.title}</div>
        <div>{dest.detail}</div>
        <small>支持 PNG / JPG / WebP / GIF / MP4 / WebM · 按 Esc 取消</small>
      </div>
    </div>
  );
}
