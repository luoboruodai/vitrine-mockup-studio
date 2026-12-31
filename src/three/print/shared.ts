import { useEffect, useMemo, type DependencyList } from 'react';
import * as THREE from 'three';
import type { ParamBag, ResolvedSlot } from '@/types/scene';
import {
  createPresetMaterial,
  getProceduralTexture,
  type MaterialOptions,
  type MaterialPresetId,
  type ProceduralTextureKind,
} from '@/three/materials';

export type { MaterialOptions, MaterialPresetId };

type ProceduralKind = ProceduralTextureKind;

const makePreset = createPresetMaterial;
const getProcTex = getProceduralTexture;

// ───────────────────────── 参数读取 ─────────────────────────

export function pNum(params: ParamBag, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function pStr(params: ParamBag, key: string, fallback: string): string {
  const v = params[key];
  return typeof v === 'string' ? v : fallback;
}

export function pBool(params: ParamBag, key: string, fallback: boolean): boolean {
  const v = params[key];
  return typeof v === 'boolean' ? v : fallback;
}

export function slotTex(slots: Record<string, ResolvedSlot>, id: string): THREE.Texture | null {
  const raw = slots[id]?.texture;
  if (raw && typeof raw === 'object' && (raw as THREE.Texture).isTexture) {
    return raw as THREE.Texture;
  }
  return null;
}

// ───────────────────────── 确定性随机 ─────────────────────────

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────────────────── 资源生命周期 ─────────────────────────

interface Disposable {
  dispose: () => void;
}

export function useDisposable<T extends Disposable | null>(
  factory: () => T,
  deps: DependencyList,
): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const item = useMemo(factory, deps);
  useEffect(
    () => () => {
      if (item) item.dispose();
    },
    [item],
  );
  return item;
}

export function useDisposableList<T extends Disposable>(
  factory: () => T[],
  deps: DependencyList,
): T[] {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(factory, deps);
  useEffect(
    () => () => {
      for (const it of items) it.dispose();
    },
    [items],
  );
  return items;
}

// ───────────────────────── 材质 Hook ─────────────────────────

/** 克隆 S02 缓存的程序化贴图并设置独立平铺，卸载时仅销毁克隆体 */
export function useTiledProcedural(
  kind: ProceduralKind,
  repeatX: number,
  repeatY: number,
  size = 256,
): THREE.CanvasTexture {
  return useDisposable(() => {
    const base = getProcTex(kind, size);
    const tex = base.clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.needsUpdate = true;
    return tex;
  }, [kind, repeatX, repeatY, size]);
}

export interface PaperMatConfig {
  preset?: MaterialPresetId;
  color: string;
  map?: THREE.Texture | null;
  roughness?: number;
  side?: THREE.Side;
  bumpKind?: ProceduralKind | null;
  bumpScale?: number;
  bumpRepeat?: number;
  emissive?: boolean;
  emissiveIntensity?: number;
  opacity?: number;
  metalness?: number;
  clearcoat?: number;
  sheen?: number;
  polygonOffset?: boolean;
}

/** 带纸张/织物微颗粒凹凸的 PBR 材质（告别塑料板质感） */
export function useTactileMaterial(cfg: PaperMatConfig): THREE.Material {
  const {
    preset = 'paper',
    color,
    map = null,
    roughness = 0.72,
    side = THREE.FrontSide,
    bumpKind = 'paper',
    bumpScale = 0.018,
    bumpRepeat = 4,
    emissive = false,
    emissiveIntensity = 0,
    opacity = 1,
    metalness,
    clearcoat,
    sheen,
    polygonOffset = false,
  } = cfg;

  const bumpTex = useTiledProcedural(bumpKind ?? 'paper', bumpRepeat, bumpRepeat, 256);

  return useDisposable(() => {
    const mat = makePreset(preset, {
      color,
      roughness,
      map,
      opacity,
      metalness,
      clearcoat,
      sheen,
      emissiveMap: emissive ? map : null,
      emissiveIntensity: emissive ? emissiveIntensity : 0,
    }) as THREE.MeshStandardMaterial;

    if ('side' in mat) mat.side = side;
    if (opacity < 1) {
      mat.transparent = true;
      mat.depthWrite = opacity > 0.65;
    }
    if (emissive && 'emissive' in mat) {
      mat.emissive = new THREE.Color('#ffffff');
      mat.emissiveIntensity = emissiveIntensity;
      if (map) mat.emissiveMap = map;
    }
    if (bumpKind && 'bumpMap' in mat) {
      mat.bumpMap = bumpTex;
      mat.bumpScale = bumpScale;
    }
    if (polygonOffset) {
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = -1;
      mat.polygonOffsetUnits = -1;
    }
    mat.needsUpdate = true;
    return mat;
  }, [
    preset,
    color,
    map,
    roughness,
    side,
    bumpKind,
    bumpScale,
    bumpTex,
    emissive,
    emissiveIntensity,
    opacity,
    metalness,
    clearcoat,
    sheen,
    polygonOffset,
  ]);
}

// ───────────────────────── 纸张薄壳几何体 ─────────────────────────

export type SheetDeform = (
  u: number,
  v: number,
  x: number,
  y: number,
) => [number, number, number];

export interface SheetOptions {
  width: number;
  height: number;
  thickness?: number;
  segX?: number;
  segY?: number;
  deform?: SheetDeform;
  /** 仅生成正面单面（内页叠层用），默认 false（正反面 + 四边厚度） */
  frontOnly?: boolean;
}

/**
 * 构造有真实厚度的弯曲纸张几何体：
 * - 正面 (+Z) UV: u 0→1 从左到右，v 0→1 从下到上（标准正向，不镜像）
 * - 背面 (-Z) UV: u 水平翻转，从背后观察同样正向不镜像
 * - 前后表面与四边顶点独立，保证弧面平滑、纸边锐利
 */
export function createCurvedSheetGeometry(opts: SheetOptions): THREE.BufferGeometry {
  const {
    width,
    height,
    thickness = 0.03,
    segX = 20,
    segY = 28,
    deform,
    frontOnly = false,
  } = opts;

  const halfT = thickness * 0.5;
  const cols = segX + 1;
  const rows = segY + 1;
  const eps = 1e-3;

  const evalPos = (u: number, v: number): THREE.Vector3 => {
    const x = (u - 0.5) * width;
    const y = (v - 0.5) * height;
    if (!deform) return new THREE.Vector3(x, y, 0);
    const [dx, dy, dz] = deform(u, v, x, y);
    return new THREE.Vector3(x + dx, y + dy, dz);
  };

  // 预计算网格点与法线
  const grid: THREE.Vector3[] = new Array(cols * rows);
  const normals: THREE.Vector3[] = new Array(cols * rows);
  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segX;
      grid[iy * cols + ix] = evalPos(u, v);
    }
  }
  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segX;
      const pR = evalPos(Math.min(1, u + eps), v);
      const pL = evalPos(Math.max(0, u - eps), v);
      const pU = evalPos(u, Math.min(1, v + eps));
      const pD = evalPos(u, Math.max(0, v - eps));
      const tu = pR.sub(pL);
      const tv = pU.sub(pD);
      const n = new THREE.Vector3().crossVectors(tu, tv).normalize();
      if (n.z < 0 && Math.abs(tu.x) > 0) n.negate();
      normals[iy * cols + ix] = n;
    }
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const normArr: number[] = [];
  const indices: number[] = [];

  // 正面
  const frontOffset = 0;
  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segX;
      const idx = iy * cols + ix;
      const p = grid[idx];
      const n = normals[idx];
      positions.push(p.x + n.x * halfT, p.y + n.y * halfT, p.z + n.z * halfT);
      normArr.push(n.x, n.y, n.z);
      uvs.push(u, v);
    }
  }
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = frontOffset + iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  if (!frontOnly) {
    // 背面（UV 水平翻转，背面观察不镜像）
    const backOffset = positions.length / 3;
    for (let iy = 0; iy < rows; iy++) {
      const v = iy / segY;
      for (let ix = 0; ix < cols; ix++) {
        const u = ix / segX;
        const idx = iy * cols + ix;
        const p = grid[idx];
        const n = normals[idx];
        positions.push(p.x - n.x * halfT, p.y - n.y * halfT, p.z - n.z * halfT);
        normArr.push(-n.x, -n.y, -n.z);
        uvs.push(1 - u, v);
      }
    }
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = backOffset + iy * cols + ix;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, d, b, a, c, d);
      }
    }

    // 四条纸边（独立顶点，硬朗切口）
    const addEdgeStrip = (
      pathIndices: number[],
      outward: (idx: number) => THREE.Vector3,
    ) => {
      const base = positions.length / 3;
      for (let k = 0; k < pathIndices.length; k++) {
        const idx = pathIndices[k];
        const p = grid[idx];
        const n = normals[idx];
        const o = outward(idx);
        const t = k / Math.max(1, pathIndices.length - 1);
        positions.push(p.x + n.x * halfT, p.y + n.y * halfT, p.z + n.z * halfT);
        normArr.push(o.x, o.y, o.z);
        uvs.push(t, 1);
        positions.push(p.x - n.x * halfT, p.y - n.y * halfT, p.z - n.z * halfT);
        normArr.push(o.x, o.y, o.z);
        uvs.push(t, 0);
      }
      for (let k = 0; k < pathIndices.length - 1; k++) {
        const a = base + k * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, d, a, d, c);
      }
    };

    const bottomPath: number[] = [];
    const topPath: number[] = [];
    const leftPath: number[] = [];
    const rightPath: number[] = [];
    for (let ix = 0; ix < cols; ix++) {
      bottomPath.push(ix);
      topPath.push((rows - 1) * cols + ix);
    }
    for (let iy = 0; iy < rows; iy++) {
      leftPath.push(iy * cols);
      rightPath.push(iy * cols + (cols - 1));
    }
    // 保证绕序朝外
    addEdgeStrip(bottomPath, () => new THREE.Vector3(0, -1, 0));
    addEdgeStrip([...topPath].reverse(), () => new THREE.Vector3(0, 1, 0));
    addEdgeStrip([...leftPath].reverse(), () => new THREE.Vector3(-1, 0, 0));
    addEdgeStrip(rightPath, () => new THREE.Vector3(1, 0, 0));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

// ───────────────────────── 手工撕边和纸胶带 ─────────────────────────

export function createTornTapeGeometry(
  length: number,
  width: number,
  seed: number,
): THREE.ShapeGeometry {
  const rng = mulberry32(seed);
  const halfW = width * 0.5;
  const halfL = length * 0.5;
  const teeth = 9;
  const shape = new THREE.Shape();

  // 左端手工撕边锯齿
  shape.moveTo(-halfL + (rng() - 0.5) * 0.22, -halfW);
  for (let i = 1; i <= teeth; i++) {
    const t = i / teeth;
    const y = -halfW + t * width;
    const jag = (rng() - 0.45) * 0.42 + (i % 2 === 0 ? 0.16 : -0.14);
    shape.lineTo(-halfL + jag, y);
  }
  // 上边微波动
  shape.lineTo(-halfL * 0.3, halfW + (rng() - 0.5) * 0.08);
  shape.lineTo(halfL * 0.35, halfW + (rng() - 0.5) * 0.08);
  shape.lineTo(halfL + (rng() - 0.5) * 0.22, halfW);
  // 右端手工撕边锯齿
  for (let i = 1; i <= teeth; i++) {
    const t = i / teeth;
    const y = halfW - t * width;
    const jag = (rng() - 0.45) * 0.42 + (i % 2 === 0 ? -0.16 : 0.14);
    shape.lineTo(halfL + jag, y);
  }
  // 下边微波动
  shape.lineTo(halfL * 0.25, -halfW + (rng() - 0.5) * 0.08);
  shape.lineTo(-halfL * 0.4, -halfW + (rng() - 0.5) * 0.08);
  shape.closePath();

  return new THREE.ShapeGeometry(shape, 1);
}

// ───────────────────────── 圆角矩形与名片几何体 ─────────────────────────

export function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const cr = Math.max(0, Math.min(r, Math.min(w, h) * 0.49));
  const hw = w * 0.5;
  const hh = h * 0.5;
  const s = new THREE.Shape();
  if (cr < 1e-4) {
    s.moveTo(-hw, -hh);
    s.lineTo(hw, -hh);
    s.lineTo(hw, hh);
    s.lineTo(-hw, hh);
    s.closePath();
    return s;
  }
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  s.closePath();
  return s;
}

/**
 * 名片几何体（平躺于 XZ 平面，厚度沿 Y）：
 * - group 0: 正面 (+Y)，图像上方朝 -Z，右方朝 +X（俯视正向不镜像）
 * - group 1: 背面 (-Y)，沿 Z 轴翻面后阅读正向不镜像
 * - group 2: 侧边刷边
 */
export function createBusinessCardGeometry(
  w: number,
  h: number,
  thickness: number,
  radius: number,
): THREE.ExtrudeGeometry {
  const shape = createRoundedRectShape(w, h, radius);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 5,
  });
  // ExtrudeGeometry 在 XY 平面沿 +Z 拉伸；转为 XZ 平面、厚度沿 +Y
  // (x, y, z) -> (x, z - thickness/2, -y)
  // 显式拆分 group 0 正面 / group 1 背面 / group 2 侧边刷边（原默认仅 2 组导致背面与刷边材质错配）
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;

  interface TriData {
    p: number[];
    n: number[];
    uv: number[];
  }
  const frontTris: TriData[] = [];
  const backTris: TriData[] = [];
  const sideTris: TriData[] = [];
  const triCount = Math.floor(pos.count / 3);
  for (let t = 0; t < triCount; t++) {
    const nz0 = norm.getZ(t * 3);
    const td: TriData = { p: [], n: [], uv: [] };
    for (let k = 0; k < 3; k++) {
      const i = t * 3 + k;
      const ox = pos.getX(i);
      const oy = pos.getY(i);
      const oz = pos.getZ(i);
      const nx = norm.getX(i);
      const ny = norm.getY(i);
      const nz = norm.getZ(i);
      td.p.push(ox, oz - thickness * 0.5, -oy);
      td.n.push(nx, nz, -ny);
      if (Math.abs(nz) > 0.5) {
        const u = ox / w + 0.5;
        const v = oy / h + 0.5;
        td.uv.push(nz > 0 ? u : 1 - u, v);
      } else {
        td.uv.push((ox + oy) * 0.2, oz / Math.max(thickness, 1e-4));
      }
    }
    if (nz0 > 0.5) frontTris.push(td);
    else if (nz0 < -0.5) backTris.push(td);
    else sideTris.push(td);
  }
  const allTris = [...frontTris, ...backTris, ...sideTris];
  geo.setAttribute('position', new THREE.Float32BufferAttribute(allTris.flatMap((t) => t.p), 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(allTris.flatMap((t) => t.n), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(allTris.flatMap((t) => t.uv), 2));
  geo.clearGroups();
  const c0 = frontTris.length * 3;
  const c1 = backTris.length * 3;
  geo.addGroup(0, c0, 0);
  geo.addGroup(c0, c1, 1);
  geo.addGroup(c0 + c1, sideTris.length * 3, 2);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ───────────────────────── 程序化印刷贴图 ─────────────────────────

/** 书页/杂志侧切纸叠纹理（细密层叠线条 + 微色差） */
export function createPaperStackTexture(
  lineCount: number,
  baseHex: string,
  horizontal = true,
  seed = 7,
): THREE.CanvasTexture {
  const w = horizontal ? 512 : 128;
  const h = horizontal ? 128 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(seed);

  const base = new THREE.Color(baseHex);
  if (ctx) {
    ctx.fillStyle = `#${base.getHexString()}`;
    ctx.fillRect(0, 0, w, h);
    const span = horizontal ? h : w;
    const len = horizontal ? w : h;
    for (let i = 0; i < lineCount; i++) {
      const p = (i + 0.5) * (span / lineCount) + (rng() - 0.5) * 0.6;
      const shade = 0.78 + rng() * 0.24;
      const c = base.clone().multiplyScalar(shade);
      ctx.strokeStyle = `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${0.45 + rng() * 0.4})`;
      ctx.lineWidth = 0.6 + rng() * 0.9;
      ctx.beginPath();
      if (horizontal) {
        ctx.moveTo(0, p);
        ctx.lineTo(len, p + (rng() - 0.5) * 1.2);
      } else {
        ctx.moveTo(p, 0);
        ctx.lineTo(p + (rng() - 0.5) * 1.2, len);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 黑胶同心圆沟槽凹凸纹理（含分轨宽带与细微光盘反射） */
export function createVinylGrooveTexture(size = 1024): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    const maxR = size * 0.5;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    // 标签区与外缘平滑过渡
    ctx.fillStyle = '#7c7c7c';
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * 0.34, 0, Math.PI * 2);
    ctx.fill();

    // 分轨静音带（稍暗/平滑的环带）
    const trackGaps = [0.42, 0.56, 0.69, 0.81, 0.91];
    for (const g of trackGaps) {
      ctx.strokeStyle = 'rgba(40,40,40,0.65)';
      ctx.lineWidth = maxR * 0.012;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * g, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 密集同心纹沟槽
    const rng = mulberry32(42);
    for (let r = maxR * 0.355; r < maxR * 0.985; r += 1.35) {
      const v = Math.round(105 + rng() * 55);
      ctx.strokeStyle = `rgba(${v},${v},${v},0.55)`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 外缘凸起保护边
    ctx.strokeStyle = 'rgba(210,210,210,0.8)';
    ctx.lineWidth = maxR * 0.014;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * 0.992, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** 黑胶封套环形磨损 (ring wear) 叠加贴图 */
export function createRingWearTexture(size = 512): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    const r = size * 0.465;
    const grad = ctx.createRadialGradient(cx, cy, r * 0.86, cx, cy, r * 1.06);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.45, 'rgba(255,252,245,0.55)');
    grad.addColorStop(0.7, 'rgba(255,252,245,0.32)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // 四角轻微磨白
    const corners: [number, number][] = [
      [0, 0],
      [size, 0],
      [0, size],
      [size, size],
    ];
    for (const [x, y] of corners) {
      const cg = ctx.createRadialGradient(x, y, 0, x, y, size * 0.14);
      cg.addColorStop(0, 'rgba(255,250,240,0.45)');
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = cg;
      ctx.fillRect(0, 0, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 街头墙面工艺贴图：清水混凝土（含对拉螺栓孔与模板缝）/ 竖条瓷砖 / 刷漆 */
export function createStreetWallTexture(
  finish: 'concrete' | 'tile' | 'painted',
  baseHex: string,
  wPx = 1024,
  hPx = 1024,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = wPx;
  canvas.height = hPx;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(finish === 'tile' ? 19 : finish === 'concrete' ? 31 : 53);
  const base = new THREE.Color(baseHex);

  if (ctx) {
    ctx.fillStyle = `#${base.getHexString()}`;
    ctx.fillRect(0, 0, wPx, hPx);

    // 细颗粒底色起伏
    for (let i = 0; i < 4200; i++) {
      const x = rng() * wPx;
      const y = rng() * hPx;
      const s = 1 + rng() * 3;
      const shade = rng() > 0.5 ? 255 : 0;
      ctx.fillStyle = `rgba(${shade},${shade},${shade},${0.02 + rng() * 0.04})`;
      ctx.fillRect(x, y, s, s);
    }

    if (finish === 'concrete') {
      // 模板拼缝
      ctx.strokeStyle = 'rgba(40,42,44,0.28)';
      ctx.lineWidth = 2;
      for (let row = 1; row < 4; row++) {
        const y = (hPx / 4) * row;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(wPx, y);
        ctx.stroke();
      }
      for (let col = 1; col < 3; col++) {
        const x = (wPx / 3) * col;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, hPx);
        ctx.stroke();
      }
      // 清水混凝土对拉螺栓孔
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3; col++) {
          const cx = (wPx / 3) * (col + 0.5);
          const cy = (hPx / 4) * (row + 0.5);
          ctx.fillStyle = 'rgba(52,54,56,0.55)';
          ctx.beginPath();
          ctx.arc(cx, cy, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(220,220,220,0.35)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      // 水渍与风化痕
      for (let i = 0; i < 18; i++) {
        const x = rng() * wPx;
        const y = rng() * hPx;
        const r = 40 + rng() * 140;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(70,68,62,${0.03 + rng() * 0.06})`);
        g.addColorStop(1, 'rgba(70,68,62,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    } else if (finish === 'tile') {
      // 竖条长瓷砖（参考 06-gallery-y2k_02 / 04）
      const cols = 14;
      const rows = 7;
      const tw = wPx / cols;
      const th = hPx / rows;
      ctx.fillStyle = '#5a5b58';
      ctx.fillRect(0, 0, wPx, hPx);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const shade = 0.92 + rng() * 0.12;
          const tc = base.clone().multiplyScalar(shade);
          ctx.fillStyle = `#${tc.getHexString()}`;
          ctx.fillRect(c * tw + 2, r * th + 2, tw - 4, th - 4);
          // 瓷砖高光倒角
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(c * tw + 3, r * th + 3, tw - 6, th - 6);
        }
      }
    } else {
      // 刷漆滚筒微肌理
      for (let i = 0; i < 900; i++) {
        const x = rng() * wPx;
        const y = rng() * hPx;
        const w = 8 + rng() * 24;
        const h = 3 + rng() * 10;
        ctx.fillStyle = `rgba(255,255,255,${0.015 + rng() * 0.025})`;
        ctx.fillRect(x, y, w, h);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 45° 斜切榫接画框（四根梯形框条合并，Z 居中，正面朝 +Z） */
export function createMiteredFrameGeometry(
  outerW: number,
  outerH: number,
  railW: number,
  depth: number,
  bevel = 0.06,
): THREE.BufferGeometry {
  const hw = outerW * 0.5;
  const hh = outerH * 0.5;
  const iw = Math.max(0.5, hw - railW);
  const ih = Math.max(0.5, hh - railW);

  const makeRail = (pts: [number, number][]) => {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.1, depth - bevel * 2),
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 1,
    });
    geo.translate(0, 0, -depth * 0.5 + bevel);
    if (!geo.index) return geo;
    const nonIndexed = geo.toNonIndexed();
    geo.dispose();
    return nonIndexed;
  };

  const rails = [
    // 顶框
    makeRail([
      [-hw, hh],
      [hw, hh],
      [iw, ih],
      [-iw, ih],
    ]),
    // 底框
    makeRail([
      [-iw, -ih],
      [iw, -ih],
      [hw, -hh],
      [-hw, -hh],
    ]),
    // 左框
    makeRail([
      [-hw, -hh],
      [-iw, -ih],
      [-iw, ih],
      [-hw, hh],
    ]),
    // 右框
    makeRail([
      [iw, -ih],
      [hw, -hh],
      [hw, hh],
      [iw, ih],
    ]),
  ];

  let totalVerts = 0;
  for (const g of rails) totalVerts += g.attributes.position.count;
  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);
  let offset = 0;
  for (const g of rails) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const u = g.attributes.uv as THREE.BufferAttribute;
    posArr.set(p.array as Float32Array, offset * 3);
    normArr.set(n.array as Float32Array, offset * 3);
    uvArr.set(u.array as Float32Array, offset * 2);
    offset += p.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  merged.computeBoundingSphere();
  return merged;
}

/** 画廊卡纸衬边（group 0 = 卡纸正面，group 1 = 45° 斜切露白内芯） */
export function createBeveledMatGeometry(
  outerW: number,
  outerH: number,
  windowW: number,
  windowH: number,
  thickness = 0.18,
  bevelW = 0.28,
): THREE.BufferGeometry {
  const zFront = thickness * 0.5;
  const zBack = -thickness * 0.5;
  const ohw = outerW * 0.5;
  const ohh = outerH * 0.5;
  const bhw = windowW * 0.5 + bevelW;
  const bhh = windowH * 0.5 + bevelW;
  const ihw = windowW * 0.5;
  const ihh = windowH * 0.5;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    n: [number, number, number],
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    for (let k = 0; k < 4; k++) normals.push(...n);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    const e1 = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    const e2 = new THREE.Vector3(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]);
    const geomN = new THREE.Vector3().crossVectors(e1, e2);
    const dot = geomN.x * n[0] + geomN.y * n[1] + geomN.z * n[2];
    if (dot >= 0) {
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } else {
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  };

  // group 0：卡纸正面四边（外框 → 斜切起点）
  pushQuad([-ohw, ohh, zFront], [ohw, ohh, zFront], [bhw, bhh, zFront], [-bhw, bhh, zFront], [0, 0, 1]);
  pushQuad([-bhw, -bhh, zFront], [bhw, -bhh, zFront], [ohw, -ohh, zFront], [-ohw, -ohh, zFront], [0, 0, 1]);
  pushQuad([-ohw, -ohh, zFront], [-bhw, -bhh, zFront], [-bhw, bhh, zFront], [-ohw, ohh, zFront], [0, 0, 1]);
  pushQuad([bhw, -bhh, zFront], [ohw, -ohh, zFront], [ohw, ohh, zFront], [bhw, bhh, zFront], [0, 0, 1]);
  const flatCount = indices.length;

  // group 1：45° 斜切露白内芯（斜切起点 → 内窗）
  const s2 = Math.SQRT1_2;
  pushQuad([-bhw, bhh, zFront], [bhw, bhh, zFront], [ihw, ihh, zBack], [-ihw, ihh, zBack], [0, -s2, s2]);
  pushQuad([-ihw, -ihh, zBack], [ihw, -ihh, zBack], [bhw, -bhh, zFront], [-bhw, -bhh, zFront], [0, s2, s2]);
  pushQuad([-bhw, -bhh, zFront], [-ihw, -ihh, zBack], [-ihw, ihh, zBack], [-bhw, bhh, zFront], [s2, 0, s2]);
  pushQuad([ihw, -ihh, zBack], [bhw, -bhh, zFront], [bhw, bhh, zFront], [ihw, ihh, zBack], [-s2, 0, s2]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.addGroup(0, flatCount, 0);
  geo.addGroup(flatCount, indices.length - flatCount, 1);
  geo.computeBoundingSphere();
  return geo;
}

export const DEG = THREE.MathUtils.degToRad;
