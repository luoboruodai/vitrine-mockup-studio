/**
 * 第 6 席本地 GPU 资源生命周期 Hook：组件卸载或依赖变更时精确 dispose 新建的几何体/材质，
 * 不触碰模块级共享缓存纹理。
 */

import { useEffect, useMemo, type DependencyList } from 'react';
import type * as THREE from 'three';

export interface DisposableResource {
  dispose(): void;
}

export function useDisposable<T extends DisposableResource | null>(
  factory: () => T,
  deps: DependencyList,
): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(factory, deps);
  useEffect(
    () => () => {
      value?.dispose();
    },
    [value],
  );
  return value;
}

/** 部件列表几何体生命周期：纯构建器每次返回新 BufferGeometry，卸载/参数变化时统一 dispose */
export function useModelParts<T extends { geometry: THREE.BufferGeometry }>(
  factory: () => T[],
  deps: DependencyList,
): T[] {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const parts = useMemo(factory, deps);
  useEffect(
    () => () => {
      for (const p of parts) p.geometry.dispose();
    },
    [parts],
  );
  return parts;
}

export function useDisposableList<T extends DisposableResource>(
  factory: () => T[],
  deps: DependencyList,
): T[] {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(factory, deps);
  useEffect(
    () => () => {
      for (const item of value) item.dispose();
    },
    [value],
  );
  return value;
}

export function useDisposableRecord<T extends Record<string, DisposableResource>>(
  factory: () => T,
  deps: DependencyList,
): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(factory, deps);
  useEffect(
    () => () => {
      for (const key of Object.keys(value)) value[key].dispose();
    },
    [value],
  );
  return value;
}
