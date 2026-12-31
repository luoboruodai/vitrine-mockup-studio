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
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
  const resource = useMemo(() => {
    const r = factory();
    const g = r as unknown as THREE.BufferGeometry;
    if (g && g.isBufferGeometry && !g.getIndex()) {
      const n = g.getAttribute('position').count;
      const seq = new Uint32Array(n);
      for (let i = 0; i < n; i++) seq[i] = i;
      g.setIndex(new THREE.BufferAttribute(seq, 1));
    }
    return r;
  }, deps);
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
  const list = useMemo(() => factory().map((item) => {
    const g = item as unknown as THREE.BufferGeometry;
    if (g && g.isBufferGeometry && !g.getIndex()) {
      const n = g.getAttribute('position').count;
      const seq = new Uint32Array(n);
      for (let i = 0; i < n; i++) seq[i] = i;
      g.setIndex(new THREE.BufferAttribute(seq, 1));
    }
    return item;
  }), deps);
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
    () => {
      const mat = createScreenMaterial(map, emissiveIntensity, { roughness, opacity, emissive });
      // 保留屏幕发光层与表层盖板玻璃的双层反射层次：低雾度清漆高光 + 适度环境反射
      mat.clearcoat = Math.max(mat.clearcoat, 0.58);
      mat.clearcoatRoughness = Math.min(mat.clearcoatRoughness || 0.14, 0.14);
      mat.envMapIntensity = Math.max(mat.envMapIntensity, 0.62);
      mat.needsUpdate = true;
      return mat;
    },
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

export interface CornerRadii {
  tl: number;
  tr: number;
  br: number;
  bl: number;
}

function cornerRadiiShape(width: number, height: number, radii: CornerRadii): THREE.Shape {
  const w = Math.max(0.001, width);
  const h = Math.max(0.001, height);
  const cap = Math.max(0.002, Math.min(w, h) * 0.5 - 1e-4);
  const tl = THREE.MathUtils.clamp(radii.tl, 0.002, cap);
  const tr = THREE.MathUtils.clamp(radii.tr, 0.002, cap);
  const br = THREE.MathUtils.clamp(radii.br, 0.002, cap);
  const bl = THREE.MathUtils.clamp(radii.bl, 0.002, cap);
  const x = -w / 2;
  const y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + bl, y);
  s.lineTo(x + w - br, y);
  s.absarc(x + w - br, y + br, br, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - tr);
  s.absarc(x + w - tr, y + h - tr, tr, 0, Math.PI / 2, false);
  s.lineTo(x + tl, y + h);
  s.absarc(x + tl, y + h - tl, tl, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + bl);
  s.absarc(x + bl, y + bl, bl, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  return s;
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
  cornerRadii?: CornerRadii,
): THREE.ShapeGeometry {
  const shape = cornerRadii ? cornerRadiiShape(width, height, cornerRadii) : roundedRectShape(width, height, radius);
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
  cornerRadii?: CornerRadii,
): THREE.BufferGeometry {
  const b = Math.max(0, Math.min(edgeBevel, depth * 0.48, width * 0.22, height * 0.22));
  const shapeW = Math.max(0.002, width - 2 * b);
  const shapeH = Math.max(0.002, height - 2 * b);
  const shapeR = Math.max(0.002, cornerRadius - b);
  const shape = cornerRadii
    ? cornerRadiiShape(shapeW, shapeH, {
        tl: Math.max(0.002, cornerRadii.tl - b),
        tr: Math.max(0.002, cornerRadii.tr - b),
        br: Math.max(0.002, cornerRadii.br - b),
        bl: Math.max(0.002, cornerRadii.bl - b),
      })
    : roundedRectShape(shapeW, shapeH, shapeR);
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
  if (!smoothed.getIndex()) {
    const n = smoothed.getAttribute('position').count;
    const seq = new Uint32Array(n);
    for (let i = 0; i < n; i++) seq[i] = i;
    smoothed.setIndex(new THREE.BufferAttribute(seq, 1));
  }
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
  /** 源贴图物理宽高比：提供后自动中心裁切 UV，避免非默认面板比例拉伸画面 */
  sourceAspect?: number;
  cornerRadii?: CornerRadii;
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
  sourceAspect,
  cornerRadii,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  curveSegments = 16,
}: ScreenPlaneProps): React.JSX.Element {
  let eu0 = uMin;
  let eu1 = uMax;
  let ev0 = vMin;
  let ev1 = vMax;
  if (sourceAspect !== undefined && Number.isFinite(sourceAspect) && sourceAspect > 0) {
    let du = eu1 - eu0;
    let dv = ev1 - ev0;
    const targetRatio = width / height / sourceAspect;
    if (du / dv > targetRatio) du = dv * targetRatio;
    else dv = du / targetRatio;
    const cu = (eu0 + eu1) * 0.5;
    const cv = (ev0 + ev1) * 0.5;
    eu0 = cu - du * 0.5;
    eu1 = cu + du * 0.5;
    ev0 = cv - dv * 0.5;
    ev1 = cv + dv * 0.5;
  }
  const geometry = useDisposable(
    () => createScreenGeometry(width, height, radius, curveSegments, eu0, eu1, ev0, ev1, cornerRadii),
    [width, height, radius, curveSegments, eu0, eu1, ev0, ev1, cornerRadii?.tl, cornerRadii?.tr, cornerRadii?.br, cornerRadii?.bl],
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

function ensureIndexedGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.getIndex()) {
    const n = geo.getAttribute('position').count;
    const indices = new Uint32Array(n);
    for (let i = 0; i < n; i++) indices[i] = i;
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function cameraRingGeometry(
  innerR: number,
  outerR: number,
  z0: number,
  z1: number,
  bevel: number,
): THREE.BufferGeometry {
  const h = Math.max(0.02, z1 - z0);
  const b = Math.max(0.002, Math.min(bevel, h * 0.3, (outerR - innerR) * 0.2));
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.005, h - 2 * b),
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 3,
    curveSegments: 32,
    steps: 1,
  });
  // 挤出带倒角后的真实 Z 范围先归中，再精确放到 [z0,z1]
  raw.computeBoundingBox();
  const cx = (raw.boundingBox!.min.x + raw.boundingBox!.max.x) * 0.5;
  const cz = (raw.boundingBox!.min.z + raw.boundingBox!.max.z) * 0.5;
  raw.translate(-cx, -cx, (z0 + z1) * 0.5 - cz);
  const creased = toCreasedNormals(raw, Math.PI / 3);
  if (creased !== raw) raw.dispose();
  const indexed = mergeVertices(creased, 1e-4);
  creased.dispose();
  return ensureIndexedGeometry(indexed);
}

export interface CameraLensGeometrySet {
  /** 0 金属外环、1 暗色内镜筒环、2 光学镀膜环、3 蓝宝石凸镜、4 镜底光圈挡板 */
  geometries: THREE.BufferGeometry[];
  zMetalFront: number;
  zBarrelFront: number;
  zLensApex: number;
  dispose: () => void;
}

/** 同轴光机堆叠：所有光学件严格位于金属环口内、暗镜筒环不遮挡镜片、镀膜环不被镜片掩埋 */
export function buildCameraLensGeometries(radius: number, protrusion: number): CameraLensGeometrySet {
  const r = Math.max(0.1, radius);
  const p = Math.max(0.06, protrusion);
  const h = Math.min(0.075 * r, Math.max(0.03 * r, p * 0.16));
  const zBarrelFront = Math.min(p * 0.86, p - 0.012 - h);
  const zApex = zBarrelFront + h;
  const zMetalFront = p;
  const rGlassBase = 0.535 * r;

  const outerRing = cameraRingGeometry(0.78 * r, r, -0.015, zMetalFront, Math.min(0.022, p * 0.12));
  const barrelRing = cameraRingGeometry(0.5 * r, 0.785 * r, 0, zBarrelFront, Math.min(0.01, zBarrelFront * 0.12));

  const tube = 0.018 * r;
  const coating = new THREE.TorusGeometry(0.65 * r, tube, 10, 36);
  coating.translate(0, 0, zBarrelFront + tube * 0.55);

  // 球冠底面位于 zBarrelFront、顶点位于 zApex：Rs = (a² + h²)/(2h)
  const rs = (rGlassBase * rGlassBase + h * h) / (2 * h);
  const thetaMax = Math.asin(Math.min(1, rGlassBase / rs));
  const lens = new THREE.SphereGeometry(rs, 32, 10, 0, Math.PI * 2, 0, thetaMax);
  lens.translate(0, -(rs - h), 0);
  lens.rotateX(Math.PI / 2);
  lens.translate(0, 0, zBarrelFront);

  const aperture = new THREE.CircleGeometry(0.51 * r, 32);
  aperture.translate(0, 0, zBarrelFront - Math.min(0.025, zBarrelFront * 0.35));

  const geometries = [
    ensureIndexedGeometry(outerRing),
    ensureIndexedGeometry(barrelRing),
    ensureIndexedGeometry(coating),
    ensureIndexedGeometry(lens),
    ensureIndexedGeometry(aperture),
  ];
  return {
    geometries,
    zMetalFront,
    zBarrelFront,
    zLensApex: zApex,
    dispose: () => {
      for (const g of geometries) g.dispose();
    },
  };
}

/** 蓝宝石镜片 + 中空金属环 + 暗镜筒 + 光学镀膜环（局部 +Z 为光轴向外，统一由根旋转朝后/朝前） */
export function CameraLens({
  radius,
  protrusion,
  ringMaterial,
  position = [0, 0, 0],
  facing = 'back',
}: CameraLensProps): React.JSX.Element {
  const set = useDisposable(() => buildCameraLensGeometries(radius, protrusion), [radius, protrusion]);
  const barrelMat = useStandardMaterial(
    { color: '#07080c', roughness: 0.3, metalness: 0.32 },
    [],
  );
  const apertureMat = useStandardMaterial(
    { color: '#03040a', roughness: 0.22, metalness: 0.35 },
    [],
  );
  const coatingMat = usePhysicalMaterial(
    {
      color: '#233a68',
      roughness: 0.06,
      metalness: 0.25,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      iridescence: 0.9,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.4,
    },
    [],
  );
  const glassMat = usePhysicalMaterial(
    {
      color: '#101a2e',
      roughness: 0.025,
      metalness: 0.04,
      transmission: 0.68,
      ior: 1.76,
      thickness: radius * 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      iridescence: 0.32,
      iridescenceIOR: 1.32,
      envMapIntensity: 1.3,
    },
    [radius],
  );

  const [ring, barrel, coating, lens, aperture] = set.geometries;
  return (
    <group position={position} rotation={[0, facing === 'back' ? Math.PI : 0, 0]}>
      <mesh geometry={ring} material={ringMaterial} castShadow receiveShadow />
      <mesh geometry={barrel} material={barrelMat} />
      <mesh geometry={coating} material={coatingMat} />
      <mesh geometry={lens} material={glassMat} />
      <mesh geometry={aperture} material={apertureMat} />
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
