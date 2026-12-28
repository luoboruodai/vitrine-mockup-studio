/**
 * 包装样机共享：R3F 资源生命周期 Hook
 *
 * 所有几何体与材质都在 useMemo 中缓存，并在依赖变化或卸载时 dispose，
 * 避免参数拖动（如液位、开盖角度、挤压变形）造成 GPU 内存泄漏。
 */

import { useEffect, useMemo, type DependencyList } from 'react';

export interface Disposable {
  dispose(): void;
}

/** 创建并自动释放单个可释放资源（BufferGeometry / Material 等） */
export function useDisposable<T extends Disposable>(factory: () => T, deps: DependencyList): T {
  const value = useMemo(factory, deps);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

/** 创建并自动释放一组可释放资源 */
export function useDisposableGroup<T extends Record<string, Disposable>>(
  factory: () => T,
  deps: DependencyList,
): T {
  const value = useMemo(factory, deps);
  useEffect(
    () => () => {
      for (const key of Object.keys(value)) value[key].dispose();
    },
    [value],
  );
  return value;
}
