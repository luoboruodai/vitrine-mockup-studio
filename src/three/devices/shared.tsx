/**
 * S03 `models-device` — 数码设备程序化建模共享工具与基础组件
 *
 * 约定：
 * - 世界单位：厘米（cm），地面 y = 0，正面朝 +Z
 * - 所有屏幕贴图面均为独立 ShapeGeometry，法线 +Z，UV 归一化 0..1（左下 0,0 → 右上 1,1）
 * - 所有自建几何体与材质通过 useDisposable / useDisposableList 在卸载或参数变更时自动 dispose
 * - 来自 props.slots 的纹理由 S08 管理，本模块绝不 dispose 外部纹理
 */

import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createPresetMaterial,
  createScreenMaterial,
  type MaterialOptions,
  type MaterialPresetId,
} from '@/three/materials';
import type { ParamBag, ResolvedSlot } from '@/types/scene';

/** 屏幕面与其下方边框/盖板正面之间的最小真实几何间距（cm），远大于 24-bit 深度量化步长 */
export const SCREEN_LAYER_GAP = 0.025;

export const deg = THREE.MathUtils.degToRad;

// ───────────────────────── 参数读取（严格收窄，无 any） ─────────────────────────

export function numParam(
  params: ParamBag,
  key: string,
  fallback: number,
  min?: number,
  max?: number,
): number {
  const raw = params[key];
  let v = typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
  if (typeof min === 'number') v = Math.max(min, v);
  if (typeof max === 'number') v = Math.min(max, v);
  return v;
}

export function boolParam(params: ParamBag, key: string, fallback: boolean): boolean {
  const raw = params[key];
  return typeof raw === 'boolean' ? raw : fallback;
}

export function strParam(params: ParamBag, key: string, fallback: string): string {
  const raw = params[key];
  return typeof raw === 'string' ? raw : fallback;
}

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** 支持 select 预设 key 或直接传入 #hex 颜色 */
export function colorParam(
  params: ParamBag,
  key: string,
  palette: Record<string, string>,
  fallbackKey: string,
): string {
  const raw = params[key];
  if (typeof raw === 'string') {
    if (raw in palette) return palette[raw];
    if (HEX_RE.test(raw)) return raw;
  }
  return palette[fallbackKey] ?? '#888888';
}

export function slotTexture(slots: Record<string, ResolvedSlot>, slotId: string): THREE.Texture | null {
  const tex = slots[slotId]?.texture;
  if (tex && typeof tex === 'object' && (tex as THREE.Texture).isTexture === true) {
    return tex as THREE.Texture;
  }
  return null;
}

export function slotRoughness(
  slots: Record<string, ResolvedSlot>,
  slotId: string,
  fallback = 0.14,
): number {
  const r = slots[slotId]?.spec?.roughness;
  return typeof r === 'number' ? r : fallback;
}

// ───────────────────────── 资源生命周期 Hooks ─────────────────────────

export function useDisposable<T extends { dispose(): void }>(
  factory: () => T,
  deps: React.DependencyList,
): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const resource = useMemo(factory, deps);
  useEffect(() => {
    return () => {
      resource.dispose();
    };
  }, [resource]);
  return resource;
}

export function useDisposableList<T extends { dispose(): void }>(
  factory: () => T[],
  deps: React.DependencyList,
): T[] {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(factory, deps);
  useEffect(() => {
    return () => {
      for (const item of list) item.dispose();
    };
  }, [list]);
  return list;
}

/** 调用 S02 预设材质并托管 dispose */
export function usePreset(id: MaterialPresetId, opts: MaterialOptions = {}): THREE.Material {
  return useDisposable(
    () => createPresetMaterial(id, opts),
    [
      id,
      opts.color,
      opts.roughness,
      opts.metalness,
      opts.opacity,
      opts.transmission,
      opts.ior,
      opts.thickness,
      opts.clearcoat,
      opts.sheen,
      opts.map,
      opts.emissiveMap,
      opts.emissiveIntensity,
    ],
  );
}

/** 调用 S02 屏幕自发光材质并托管 dispose（placement.opacity 与 roughness 一并进入材质参数） */
export function useScreenMat(
  map: THREE.Texture | null,
  emissiveIntensity = 1,
  roughness?: number,
  opacity = 1,
  emissive = true,
): THREE.MeshPhysicalMaterial {
  return useDisposable(
    () => createScreenMaterial(map, emissiveIntensity, { roughness, opacity, emissive }),
    [map, emissiveIntensity, roughness, opacity, emissive],
  );
}

/** 精细控制的 MeshPhysicalMaterial（用于毛玻璃、蓝宝石镜片等） */
export function usePhysicalMaterial(
  params: THREE.MeshPhysicalMaterialParameters,
  deps: React.DependencyList,
): THREE.MeshPhysicalMaterial {
  return useDisposable(() => new THREE.MeshPhysicalMaterial(params), deps);
}

export function useStandardMaterial(
  params: THREE.MeshStandardMaterialParameters,
  deps: React.DependencyList,
): THREE.MeshStandardMaterial {
  return useDisposable(() => new THREE.MeshStandardMaterial(params), deps);
}

// ───────────────────────── 几何体构建 ─────────────────────────

/** 以原点为中心的圆角矩形 Shape（严格逆时针 CCW，四角圆心精确，轮廓无自交） */
export function roundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const w = Math.max(0.001, width);
  const h = Math.max(0.001, height);
  const r = Math.max(0, Math.min(radius, w / 2 - 1e-4, h / 2 - 1e-4));
  const x = -w / 2;
  const y = -h / 2;
  const shape = new THREE.Shape();
  if (r <= 1e-4) {
    shape.moveTo(x, y);
    shape.lineTo(x + w, y);
    shape.lineTo(x + w, y + h);
    shape.lineTo(x, y + h);
    shape.closePath();
    return shape;
  }
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x + w, y + h - r);
  shape.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x + r, y + h);
  shape.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + r);
  shape.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  shape.closePath();
  return shape;
}

/**
 * 屏幕 / 贴图平面几何体：
 * - 位于 XY 平面，法线严格 +Z
 * - UV 归一化到 [uMin..uMax] × [0..1]（默认 0..1：左下 (0,0) → 右上 (1,1)）
 * - 支持双屏拼接（左半 uMin=0, uMax=0.5；右半 uMin=0.5, uMax=1）
 */
export function createScreenGeometry(
  width: number,
  height: number,
  radius: number,
  curveSegments = 16,
  uMin = 0,
  uMax = 1,
  vMin = 0,
  vMax = 1,
): THREE.ShapeGeometry {
  const shape = roundedRectShape(width, height, radius);
  const geom = new THREE.ShapeGeometry(shape, curveSegments);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const uv = geom.attributes.uv as THREE.BufferAttribute;
  const hw = width / 2;
  const hh = height / 2;
  const uSpan = uMax - uMin;
  const vSpan = vMax - vMin;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.min(1, Math.max(0, (pos.getX(i) + hw) / width));
    const ny = Math.min(1, Math.max(0, (pos.getY(i) + hh) / height));
    uv.setXY(i, uMin + nx * uSpan, vMin + ny * vSpan);
  }
  uv.needsUpdate = true;
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * 高精度圆角矩形薄板 / 机身几何体（中心在原点，尺寸严格为 width × height × depth）
 * 使用 ExtrudeGeometry + toCreasedNormals：平面锋利、圆角与倒角高光顺滑
 */
export function createSlabGeometry(
  width: number,
  height: number,
  depth: number,
  cornerRadius: number,
  edgeBevel = 0.06,
  curveSegments = 14,
  bevelSegments = 3,
  creaseAngle = Math.PI / 3,
): THREE.BufferGeometry {
  const b = Math.max(0, Math.min(edgeBevel, depth * 0.48, width * 0.22, height * 0.22));
  const shapeW = Math.max(0.002, width - 2 * b);
  const shapeH = Math.max(0.002, height - 2 * b);
  const shapeR = Math.max(0.002, cornerRadius - b);
  const shape = roundedRectShape(shapeW, shapeH, shapeR);
  const useBevel = b > 1e-4 && bevelSegments > 0;
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - 2 * b),
    bevelEnabled: useBevel,
    bevelThickness: useBevel ? b : 0,
    bevelSize: useBevel ? b : 0,
    bevelOffset: 0,
    bevelSegments: useBevel ? bevelSegments : 0,
    curveSegments,
    steps: 1,
  });
  raw.center();
  const smoothed = toCreasedNormals(raw, creaseAngle);
  if (smoothed !== raw) raw.dispose();
  smoothed.computeBoundingBox();
  smoothed.computeBoundingSphere();
  return smoothed;
}

/** 胶囊体（两端全圆角），常用于按键、闪光灯环、扬声器槽 */
export function createPillGeometry(
  length: number,
  width: number,
  depth: number,
  edgeBevel = 0.02,
  curveSegments = 10,
): THREE.BufferGeometry {
  return createSlabGeometry(length, width, depth, width / 2, edgeBevel, curveSegments, 2);
}

// ───────────────────────── 共享组件 ─────────────────────────

export interface ScreenPlaneProps {
  width: number;
  height: number;
  radius: number;
  texture: THREE.Texture | null;
  /** 对应槽位：自动接线 placement.opacity 与 spec.emissive */
  slot?: ResolvedSlot;
  /** 显式覆盖不透明度（优先于 slot.placement.opacity） */
  opacity?: number;
  /** 显式覆盖是否自发光（优先于 slot.spec.emissive） */
  emissive?: boolean;
  brightness?: number;
  roughness?: number;
  uMin?: number;
  uMax?: number;
  vMin?: number;
  vMax?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  curveSegments?: number;
}

/** 独立屏幕贴图面：法线 +Z、标准 0..1 UV、无拉伸无镜像 */
export function ScreenPlane({
  width,
  height,
  radius,
  texture,
  slot,
  opacity,
  emissive,
  brightness = 1,
  roughness = 0.14,
  uMin = 0,
  uMax = 1,
  vMin = 0,
  vMax = 1,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  curveSegments = 16,
}: ScreenPlaneProps): React.JSX.Element {
  const geometry = useDisposable(
    () => createScreenGeometry(width, height, radius, curveSegments, uMin, uMax, vMin, vMax),
    [width, height, radius, curveSegments, uMin, uMax, vMin, vMax],
  );
  const rawOpacity = opacity ?? slot?.placement?.opacity ?? 1;
  const alpha = Number.isFinite(rawOpacity) ? Math.min(1, Math.max(0, rawOpacity)) : 1;
  const useEmissive = emissive ?? slot?.spec.emissive ?? true;
  const material = useScreenMat(texture, brightness, roughness, alpha, useEmissive);
  return (
    <mesh
      geometry={geometry}
      material={material}
      position={position}
      rotation={rotation}
      castShadow={false}
      receiveShadow={false}
    />
  );
}

export interface CameraLensProps {
  radius: number;
  protrusion: number;
  ringMaterial: THREE.Material;
  position?: [number, number, number];
  /** 朝向：默认 'back' (-Z)，'front' 为 +Z */
  facing?: 'back' | 'front';
}

/** 蓝宝石镜片 + 同心金属环 + 光学镀膜内圈 */
export function CameraLens({
  radius,
  protrusion,
  ringMaterial,
  position = [0, 0, 0],
  facing = 'back',
}: CameraLensProps): React.JSX.Element {
  const dir = facing === 'back' ? -1 : 1;
  const geoms = useDisposableList(
    () => [
      new THREE.CylinderGeometry(radius, radius * 1.03, protrusion, 28, 1),
      new THREE.TorusGeometry(radius * 0.82, radius * 0.065, 8, 28),
      new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, protrusion * 0.35, 24, 1),
      new THREE.TorusGeometry(radius * 0.38, radius * 0.04, 8, 22),
      new THREE.SphereGeometry(radius * 0.66, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    ],
    [radius, protrusion],
  );
  const barrelMat = useStandardMaterial(
    { color: '#07080c', roughness: 0.25, metalness: 0.4 },
    [],
  );
  const coatingMat = usePhysicalMaterial(
    {
      color: '#18243d',
      roughness: 0.08,
      metalness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      iridescence: 0.65,
      iridescenceIOR: 1.35,
    },
    [],
  );
  const glassMat = usePhysicalMaterial(
    {
      color: '#0b101c',
      roughness: 0.04,
      metalness: 0.05,
      transmission: 0.55,
      ior: 1.76,
      thickness: radius * 0.4,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
    },
    [radius],
  );

  return (
    <group position={position}>
      {/* 金属外环 */}
      <mesh
        geometry={geoms[0]}
        material={ringMaterial}
        rotation={[Math.PI / 2, 0, 0]}
        position={[0, 0, (dir * protrusion) / 2]}
        castShadow
        receiveShadow
      />
      {/* 同心台阶环 */}
      <mesh
        geometry={geoms[1]}
        material={ringMaterial}
        position={[0, 0, dir * (protrusion + 0.004)]}
      />
      {/* 暗色镜筒 */}
      <mesh
        geometry={geoms[2]}
        material={barrelMat}
        rotation={[Math.PI / 2, 0, 0]}
        position={[0, 0, dir * (protrusion * 0.92)]}
      />
      {/* 光学镀膜内环 */}
      <mesh
        geometry={geoms[3]}
        material={coatingMat}
        position={[0, 0, dir * (protrusion * 1.08)]}
      />
      {/* 蓝宝石微凸镜片（+Y 半球旋转至朝向 dir） */}
      <mesh
        geometry={geoms[4]}
        material={glassMat}
        rotation={[facing === 'back' ? -Math.PI / 2 : Math.PI / 2, 0, 0]}
        scale={[1, 0.28, 1]}
        position={[0, 0, dir * (protrusion * 1.02)]}
      />
    </group>
  );
}

// ───────────────────────── 键盘阵列（单次 InstancedMesh 绘制） ─────────────────────────

export interface KeyItem {
  x: number;
  z: number;
  w: number;
  d: number;
}

/**
 * 按行生成键帽坐标（单位：cm）
 * @param totalWidth 键盘区总宽
 * @param keyDepth 标准键深
 * @param gap 键间距
 * @param rows 每行各键宽度单位（例如 [1.5, 1, 1, ...]）
 * @param firstRowScale 第一行（功能键行）深度缩放，默认 0.55
 */
export function buildKeyboardLayout(
  totalWidth: number,
  keyDepth: number,
  gap: number,
  rows: number[][],
  firstRowScale = 0.55,
): KeyItem[] {
  const keys: KeyItem[] = [];
  const rowDepths = rows.map((_, idx) => (idx === 0 ? keyDepth * firstRowScale : keyDepth));
  const totalDepth = rowDepths.reduce((a, b) => a + b, 0) + gap * (rows.length - 1);
  let cursorZ = -totalDepth / 2;

  rows.forEach((row, rIdx) => {
    const d = rowDepths[rIdx];
    const zCenter = cursorZ + d / 2;
    const units = row.reduce((a, b) => a + b, 0);
    const unitW = (totalWidth - gap * (row.length - 1)) / units;
    const rowActualW = units * unitW + gap * (row.length - 1);
    let cursorX = -rowActualW / 2;
    for (const u of row) {
      const w = u * unitW;
      keys.push({ x: cursorX + w / 2, z: zCenter, w, d });
      cursorX += w + gap;
    }
    cursorZ += d + gap;
  });
  return keys;
}

export interface KeycapDeckProps {
  keys: KeyItem[];
  position?: [number, number, number];
  keyHeight?: number;
  color?: string;
  backlight?: number;
  wellPadding?: number;
}

/** 程序化暗色键帽阵列 + 背光底衬（总共 2 个 draw call） */
export function KeycapDeck({
  keys,
  position = [0, 0, 0],
  keyHeight = 0.16,
  color = '#141418',
  backlight = 0,
  wellPadding = 0.35,
}: KeycapDeckProps): React.JSX.Element {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  // 单键帽仅 108 三角面（厚度轴沿 Y），78 键整盘约 8.4k 面
  const unitKeyGeom = useDisposable(
    () => new RoundedBoxGeometry(1, keyHeight, 1, 1, Math.min(0.035, keyHeight * 0.24)),
    [keyHeight],
  );
  const keyMat = useStandardMaterial(
    {
      color,
      roughness: 0.52,
      metalness: 0.12,
      emissive: new THREE.Color('#f2efe9'),
      emissiveIntensity: backlight * 0.14,
    },
    [color, backlight],
  );

  const bounds = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const k of keys) {
      minX = Math.min(minX, k.x - k.w / 2);
      maxX = Math.max(maxX, k.x + k.w / 2);
      minZ = Math.min(minZ, k.z - k.d / 2);
      maxZ = Math.max(maxZ, k.z + k.d / 2);
    }
    return {
      cx: (minX + maxX) / 2,
      cz: (minZ + maxZ) / 2,
      w: maxX - minX + wellPadding * 2,
      d: maxZ - minZ + wellPadding * 2,
    };
  }, [keys, wellPadding]);

  const glowGeom = useDisposable(
    () => createSlabGeometry(bounds.w, bounds.d, 0.03, 0.35, 0.005, 8, 1),
    [bounds.w, bounds.d],
  );
  const glowMat = useStandardMaterial(
    {
      color: '#0b0b0e',
      roughness: 0.85,
      metalness: 0.05,
      emissive: new THREE.Color('#fff5e4'),
      emissiveIntensity: backlight * 1.35,
    },
    [backlight],
  );

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    keys.forEach((k, i) => {
      dummy.position.set(k.x, keyHeight / 2, k.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(k.w, 1, k.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [keys, keyHeight]);

  return (
    <group position={position}>
      {/* 背光底槽 */}
      <mesh
        geometry={glowGeom}
        material={glowMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[bounds.cx, -0.01, bounds.cz]}
        receiveShadow
      />
      {/* 键帽阵列 */}
      <instancedMesh
        ref={meshRef}
        args={[unitKeyGeom, keyMat, keys.length]}
        castShadow
        receiveShadow
      />
    </group>
  );
}
