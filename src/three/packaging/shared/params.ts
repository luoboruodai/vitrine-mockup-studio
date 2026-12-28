/**
 * 包装样机共享：参数与槽位读取工具
 *
 * ParamBag 的值类型为 string | number | boolean，这里做安全收窄并提供默认值，
 * 避免每个模型重复写类型断言。
 */

import * as THREE from 'three';
import type { MediaPlacement, MediaSlotSpec, ParamBag, ResolvedSlot } from '@/types/scene';

export function numParam(params: ParamBag, key: string, fallback: number): number {
  const v = params[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const parsed = Number.parseFloat(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function strParam(params: ParamBag, key: string, fallback: string): string {
  const v = params[key];
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

export function boolParam(params: ParamBag, key: string, fallback: boolean): boolean {
  const v = params[key];
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v === 'true';
  if (typeof v === 'number') return v !== 0;
  return fallback;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 平滑阶跃（0..1），用于曲面过渡，避免生硬折角 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

export interface SlotView {
  texture: THREE.Texture | null;
  spec: MediaSlotSpec | undefined;
  placement: MediaPlacement | undefined;
  opacity: number;
  cornerRadius: number;
  roughness: number;
  emissive: boolean;
}

function isTexture(value: unknown): value is THREE.Texture {
  return typeof value === 'object' && value !== null && (value as THREE.Texture).isTexture === true;
}

/** 从 slots 中安全取出贴图与排版参数 */
export function readSlot(slots: Record<string, ResolvedSlot>, id: string): SlotView {
  const slot = slots[id];
  const raw = slot?.texture ?? null;
  return {
    texture: isTexture(raw) ? raw : null,
    spec: slot?.spec,
    placement: slot?.placement,
    opacity: typeof slot?.placement?.opacity === 'number' ? clamp(slot.placement.opacity, 0, 1) : 1,
    cornerRadius: typeof slot?.placement?.cornerRadius === 'number' ? clamp(slot.placement.cornerRadius, 0, 0.5) : 0,
    roughness: typeof slot?.spec?.roughness === 'number' ? slot.spec.roughness : 0.42,
    emissive: slot?.spec?.emissive === true,
  };
}
