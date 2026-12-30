/**
 * 第 6 席新增商业陈列样机：纯几何构建工具（仅依赖 three，不触碰 DOM / React）
 *
 * 约定：
 * - 世界单位 cm，模型局部底面位于 y = 0 附近，正面朝 +Z；
 * - 所有板件厚度、倒角、内开窗均按「最终包围盒精确值」给出，贴图面与基材之间保留真实空气层或嵌接关系，
 *   绝不用共面叠片假装厚度；
 * - Lathe 剖面统一按 (r, y) 逆时针排列：底向外 → 外壁向上 → 顶向内 → 内壁向下。
 */

import * as THREE from 'three';

export type Vec3Tuple = [number, number, number];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smooth01(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ───────────────────────── 圆角矩形轮廓 ─────────────────────────

/** 逆时针圆角矩形 Shape（中心在原点） */
export function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.max(0, Math.min(r, hw - 1e-3, hh - 1e-3));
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
  s.absarc(hw - cr, -hh + cr, cr, -Math.PI / 2, 0, false);
  s.lineTo(hw, hh - cr);
  s.absarc(hw - cr, hh - cr, cr, 0, Math.PI / 2, false);
  s.lineTo(-hw + cr, hh);
  s.absarc(-hw + cr, hh - cr, cr, Math.PI / 2, Math.PI, false);
  s.lineTo(-hw, -hh + cr);
  s.absarc(-hw + cr, -hh + cr, cr, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  return s;
}

/** 顺时针圆角矩形孔洞 Path（供 Shape.holes 使用） */
function roundedRectHole(w: number, h: number, r: number): THREE.Path {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.max(0, Math.min(r, hw - 1e-3, hh - 1e-3));
  const p = new THREE.Path();
  if (cr < 1e-4) {
    p.moveTo(-hw, -hh);
    p.lineTo(-hw, hh);
    p.lineTo(hw, hh);
    p.lineTo(hw, -hh);
    p.closePath();
    return p;
  }
  p.moveTo(-hw + cr, -hh);
  p.absarc(-hw + cr, -hh + cr, cr, -Math.PI / 2, -Math.PI, true);
  p.lineTo(-hw, hh - cr);
  p.absarc(-hw + cr, hh - cr, cr, Math.PI, Math.PI / 2, true);
  p.lineTo(hw - cr, hh);
  p.absarc(hw - cr, hh - cr, cr, Math.PI / 2, 0, true);
  p.lineTo(hw, -hh + cr);
  p.absarc(hw - cr, -hh + cr, cr, 0, -Math.PI / 2, true);
  p.closePath();
  return p;
}

/**
 * 圆角实心厚板，Z 居中，最终包围盒精确为 w × h × thickness（已扣除倒角外扩）。
 * bevel = 0 时即为直边倒角为 0 的厚板。
 */
export function roundedSlabGeometry(
  w: number,
  h: number,
  r: number,
  thickness: number,
  bevel = 0.06,
  curveSegments = 10,
): THREE.BufferGeometry {
  const b = Math.max(0, Math.min(bevel, thickness * 0.42, w * 0.12, h * 0.12));
  const depth = Math.max(0.01, thickness - 2 * b);
  const geo = new THREE.ExtrudeGeometry(roundedRectShape(w - 2 * b, h - 2 * b, Math.max(0, r - b)), {
    depth,
    bevelEnabled: b > 1e-4,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 3,
    curveSegments,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 圆角边框环（真实挤出层厚 + 前后倒角），Z 居中。
 * 侧壁全程保证净内开窗 innerW × innerH，最大外廓 outerW × outerH。
 */
export function roundedFrameGeometry(
  outerW: number,
  outerH: number,
  outerR: number,
  innerW: number,
  innerH: number,
  innerR: number,
  thickness: number,
  bevel = 0.1,
): THREE.BufferGeometry {
  const b = Math.max(
    0.005,
    Math.min(bevel, thickness * 0.4, (outerW - innerW) * 0.18, (outerH - innerH) * 0.18),
  );
  const depth = thickness - 2 * b;
  const shape = roundedRectShape(outerW - 2 * b, outerH - 2 * b, Math.max(0.02, outerR - b));
  shape.holes.push(roundedRectHole(innerW + 2 * b, innerH + 2 * b, innerR + b));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** 水平圆角厚底板：宽 w（X）、深 depthZ（Z）、厚 hY（Y），Z/Y 均居中，底面位于 y = -hY/2 */
export function horizontalPlateGeometry(
  w: number,
  depthZ: number,
  hY: number,
  r: number,
  bevel = 0.08,
): THREE.BufferGeometry {
  const geo = roundedSlabGeometry(w, depthZ, r, hY, bevel);
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** 将平面几何 UV 重写为以 (0,0) 为中心、winW × winH 物理窗口精确对应 [0,1]²（供包边藏边贴图使用） */
export function applyWindowPlanarUV(geo: THREE.BufferGeometry, winW: number, winH: number): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / winW + 0.5, pos.getY(i) / winH + 0.5);
  }
  uv.needsUpdate = true;
}

// ───────────────────────── 45° 榫接画框 / 卡纸衬边 / 纸张薄壳 ─────────────────────────

/**
 * 四根 45° 斜切榫接画框框条合并几何（铝型材直切边，Z ∈ [-depth/2, +depth/2]）：
 * 外廓精确 outerW × outerH，净内开窗精确 (outerW - 2*railW) × (outerH - 2*railW)，斜接缝严格重合。
 * 搭配带真实倒角的 roundedFrameGeometry 内衬环构成前后层叠高光边。
 */
export function miteredFrameGeometry(
  outerW: number,
  outerH: number,
  railW: number,
  depth: number,
): THREE.BufferGeometry {
  const ohw = outerW / 2;
  const ohh = outerH / 2;
  const ihw = outerW / 2 - railW;
  const ihh = outerH / 2 - railW;
  type Pt = [number, number];
  const quads: Pt[][] = [
    [
      [-ohw, ohh],
      [-ihw, ihh],
      [ihw, ihh],
      [ohw, ohh],
    ],
    [
      [ohw, ohh],
      [ihw, ihh],
      [ihw, -ihh],
      [ohw, -ohh],
    ],
    [
      [ohw, -ohh],
      [ihw, -ihh],
      [-ihw, -ihh],
      [-ohw, -ohh],
    ],
    [
      [-ohw, -ohh],
      [-ihw, -ihh],
      [-ihw, ihh],
      [-ohw, ohh],
    ],
  ];
  const parts = quads.map((pts, idx) => {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: false,
      curveSegments: 1,
    });
    g.translate(0, 0, -depth / 2);
    // u 沿框条长度方向、v 横跨框宽：木纹与拉丝方向自然顺框条延伸
    const pa = g.getAttribute('position') as THREE.BufferAttribute;
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const vertical = idx === 1 || idx === 3;
    for (let i = 0; i < pa.count; i++) {
      uv.setXY(i, vertical ? pa.getY(i) : pa.getX(i), vertical ? pa.getX(i) : pa.getY(i));
    }
    uv.needsUpdate = true;
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    return nonIdx;
  });

  let total = 0;
  for (const p of parts) total += p.getAttribute('position').count;
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  let offset = 0;
  for (const p of parts) {
    const pa = p.getAttribute('position') as THREE.BufferAttribute;
    const na = p.getAttribute('normal') as THREE.BufferAttribute;
    const ua = p.getAttribute('uv') as THREE.BufferAttribute;
    positions.set(pa.array as Float32Array, offset * 3);
    normals.set(na.array as Float32Array, offset * 3);
    uvs.set(ua.array as Float32Array, offset * 2);
    offset += pa.count;
    p.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 45° 斜切露白卡纸衬边：group 0 = 正面纸面，group 1 = 斜切内芯。
 * 注意 windowW/windowH 为斜切底口（最窄处）尺寸，顶口外扩 2*bevelW。
 */
export function beveledMatGeometry(
  outerW: number,
  outerH: number,
  windowW: number,
  windowH: number,
  thickness = 0.18,
  bevelW = 0.14,
): THREE.BufferGeometry {
  const bw = Math.max(0.01, Math.min(bevelW, thickness * 0.95));
  const zFront = thickness * 0.5;
  const zBack = -thickness * 0.5;
  const ohw = outerW * 0.5;
  const ohh = outerH * 0.5;
  const bhw = windowW * 0.5 + bw;
  const bhh = windowH * 0.5 + bw;
  const ihw = windowW * 0.5;
  const ihh = windowH * 0.5;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (p0: Vec3Tuple, p1: Vec3Tuple, p2: Vec3Tuple, p3: Vec3Tuple, hint: Vec3Tuple) => {
    const pts = [p0, p1, p2, p3].map((p) => new THREE.Vector3(...p));
    const n = new THREE.Vector3().subVectors(pts[2], pts[0]).cross(new THREE.Vector3().subVectors(pts[3], pts[1])).normalize();
    const h = new THREE.Vector3(...hint);
    if (n.dot(h) < 0) {
      pts.reverse();
      n.negate();
    }
    const base = positions.length / 3;
    for (const p of pts) {
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  pushQuad([-ohw, ohh, zFront], [-bhw, bhh, zFront], [bhw, bhh, zFront], [ohw, ohh, zFront], [0, 0, 1]);
  pushQuad([-ohw, -ohh, zFront], [ohw, -ohh, zFront], [bhw, -bhh, zFront], [-bhw, -bhh, zFront], [0, 0, 1]);
  pushQuad([-ohw, ohh, zFront], [-ohw, -ohh, zFront], [-bhw, -bhh, zFront], [-bhw, bhh, zFront], [0, 0, 1]);
  pushQuad([bhw, bhh, zFront], [ohw, ohh, zFront], [ohw, -ohh, zFront], [bhw, -bhh, zFront], [0, 0, 1]);
  const flatCount = indices.length;

  // 正面斜切坡面：法线朝向窗口内侧（顶坡朝 -Y、底坡朝 +Y、左坡朝 +X、右坡朝 -X）并朝前 +Z
  pushQuad([-bhw, bhh, zFront], [-ihw, ihh, zBack], [ihw, ihh, zBack], [bhw, bhh, zFront], [0, -1, 1]);
  pushQuad([-bhw, -bhh, zFront], [bhw, -bhh, zFront], [ihw, -ihh, zBack], [-ihw, -ihh, zBack], [0, 1, 1]);
  pushQuad([-bhw, bhh, zFront], [-bhw, -bhh, zFront], [-ihw, -ihh, zBack], [-ihw, ihh, zBack], [1, 0, 1]);
  pushQuad([bhw, bhh, zFront], [bhw, -bhh, zFront], [ihw, -ihh, zBack], [ihw, ihh, zBack], [-1, 0, 1]);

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

export type SheetZDeform = (u: number, v: number) => number;

/** 有真实层厚与四边切口的微曲面纸张薄壳，正面 UV 精确 [0,1]²，背面 UV 水平翻转不镜像 */
export function curvedSheetGeometry(
  width: number,
  height: number,
  thickness: number,
  segX: number,
  segY: number,
  deform?: SheetZDeform,
): THREE.BufferGeometry {
  const halfT = thickness * 0.5;
  const cols = segX + 1;
  const rows = segY + 1;
  const eps = 1e-3;
  const evalP = (u: number, v: number) =>
    new THREE.Vector3((u - 0.5) * width, (v - 0.5) * height, deform ? deform(u, v) : 0);

  const grid: THREE.Vector3[] = [];
  const norms: THREE.Vector3[] = [];
  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segX;
      grid.push(evalP(u, v));
    }
  }
  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segX;
      const tu = evalP(Math.min(1, u + eps), v).sub(evalP(Math.max(0, u - eps), v));
      const tv = evalP(u, Math.min(1, v + eps)).sub(evalP(u, Math.max(0, v - eps)));
      norms.push(new THREE.Vector3().crossVectors(tu, tv).normalize());
    }
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < grid.length; i++) {
    const p = grid[i];
    const n = norms[i];
    positions.push(p.x + n.x * halfT, p.y + n.y * halfT, p.z + n.z * halfT);
    normals.push(n.x, n.y, n.z);
    uvs.push((i % cols) / segX, Math.floor(i / cols) / segY);
  }
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const backOffset = positions.length / 3;
  for (let i = 0; i < grid.length; i++) {
    const p = grid[i];
    const n = norms[i];
    positions.push(p.x - n.x * halfT, p.y - n.y * halfT, p.z - n.z * halfT);
    normals.push(-n.x, -n.y, -n.z);
    uvs.push(1 - (i % cols) / segX, Math.floor(i / cols) / segY);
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

  // 四条纸边（独立顶点 + 几何法线校验朝外）
  const pushSideQuad = (af: number, bf: number, hint: Vec3Tuple) => {
    const ab = af + grid.length;
    const bb = bf + grid.length;
    const readP = (idx: number) =>
      new THREE.Vector3(positions[idx * 3], positions[idx * 3 + 1], positions[idx * 3 + 2]);
    const pAf = readP(af);
    const pBf = readP(bf);
    const pAb = readP(ab);
    const pBb = readP(bb);
    const n = new THREE.Vector3().subVectors(pBf, pAf).cross(new THREE.Vector3().subVectors(pAb, pAf)).normalize();
    const h = new THREE.Vector3(...hint);
    let quad: THREE.Vector3[];
    if (n.dot(h) >= 0) quad = [pAf, pBf, pBb, pAb];
    else {
      n.negate();
      quad = [pAf, pAb, pBb, pBf];
    }
    const base = positions.length / 3;
    for (const p of quad) {
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
    }
    uvs.push(0, 1, 1, 1, 1, 0, 0, 0);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let ix = 0; ix < segX; ix++) pushSideQuad(ix, ix + 1, [0, -1, 0]);
  for (let ix = segX; ix > 0; ix--) pushSideQuad((rows - 1) * cols + ix, (rows - 1) * cols + ix - 1, [0, 1, 0]);
  for (let iy = 0; iy < segY; iy++) pushSideQuad((iy + 1) * cols, iy * cols, [-1, 0, 0]);
  for (let iy = segY; iy > 0; iy--) pushSideQuad((iy - 1) * cols + segX, iy * cols + segX, [1, 0, 0]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ───────────────────────── 参数化曲面与旋转带 ─────────────────────────

export type SurfaceFn = (u: number, v: number, target: THREE.Vector3) => void;

export function parametricSurfaceGeometry(
  fn: SurfaceFn,
  uSegments: number,
  vSegments: number,
  closedU = false,
): THREE.BufferGeometry {
  const cols = uSegments + 1;
  const rows = vSegments + 1;
  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices: number[] = [];
  const p = new THREE.Vector3();

  for (let j = 0; j < rows; j++) {
    const v = j / vSegments;
    for (let i = 0; i < cols; i++) {
      const u = i / uSegments;
      fn(u, v, p);
      const idx = j * cols + i;
      positions[idx * 3] = p.x;
      positions[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = p.z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }
  for (let j = 0; j < vSegments; j++) {
    for (let i = 0; i < uSegments; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  if (closedU) {
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    for (let j = 0; j < rows; j++) {
      const i0 = j * cols;
      const i1 = j * cols + uSegments;
      const nx = nrm.getX(i0) + nrm.getX(i1);
      const ny = nrm.getY(i0) + nrm.getY(i1);
      const nz = nrm.getZ(i0) + nrm.getZ(i1);
      const len = Math.hypot(nx, ny, nz) || 1;
      nrm.setXYZ(i0, nx / len, ny / len, nz / len);
      nrm.setXYZ(i1, nx / len, ny / len, nz / len);
    }
    nrm.needsUpdate = true;
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function offsetAlongNormals(geo: THREE.BufferGeometry, distance: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + nrm.getX(i) * distance,
      pos.getY(i) + nrm.getY(i) * distance,
      pos.getZ(i) + nrm.getZ(i) * distance,
    );
  }
  pos.needsUpdate = true;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 由解析半径函数 r(y) 生成锥台环绕印刷带：u 在背面接缝、正面从左到右，v 按真实弧长归一化。
 * 返回几何体与精确的物理宽高比 aspect（中高度周长 / 母线弧长）。
 */
export interface ConeBandMetrics {
  bandPts: THREE.Vector2[];
  targetArcs: number[];
  midRadius: number;
  arcLength: number;
  aspect: number;
}

/** 纯数值预计算环绕带弧长剖面与中高度宽高比（不创建几何体，可在模块顶层安全求槽位 aspect） */
export function computeConeBandMetrics(
  radiusAt: (y: number) => number,
  yMin: number,
  yMax: number,
  radialOffset: number,
  heightSegments = 32,
): ConeBandMetrics {
  const samples = 256;
  const ys: number[] = [];
  const radii: number[] = [];
  const arc: number[] = [0];
  for (let i = 0; i <= samples; i++) {
    const y = yMin + ((yMax - yMin) * i) / samples;
    ys.push(y);
    const r = radiusAt(y) + radialOffset;
    radii.push(r);
    if (i > 0) arc.push(arc[i - 1] + Math.hypot(y - ys[i - 1], r - radii[i - 1]));
  }
  const totalArc = arc[samples] || 1;

  const bandPts: THREE.Vector2[] = [];
  const targetArcs: number[] = [];
  let cursor = 0;
  for (let j = 0; j <= heightSegments; j++) {
    const ta = (totalArc * j) / heightSegments;
    while (cursor < samples - 1 && arc[cursor + 1] < ta) cursor++;
    const segLen = arc[cursor + 1] - arc[cursor] || 1e-6;
    const t = clamp01((ta - arc[cursor]) / segLen);
    const y = lerp(ys[cursor], ys[cursor + 1], t);
    const r = lerp(radii[cursor], radii[cursor + 1], t);
    bandPts.push(new THREE.Vector2(r, y));
    targetArcs.push(ta);
  }
  const midIdx = Math.min(bandPts.length - 1, Math.floor(heightSegments / 2));
  const midRadius = bandPts[midIdx].x;
  return {
    bandPts,
    targetArcs,
    midRadius,
    arcLength: totalArc,
    aspect: (2 * Math.PI * midRadius) / totalArc,
  };
}

export function bandGeometryFromMetrics(
  metrics: ConeBandMetrics,
  radialSegments = 128,
): THREE.LatheGeometry {
  const { bandPts, targetArcs, arcLength } = metrics;
  const geometry = new THREE.LatheGeometry(bandPts, radialSegments, -Math.PI, Math.PI * 2);
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const rowCount = bandPts.length;
  for (let i = 0; i <= radialSegments; i++) {
    for (let j = 0; j < rowCount; j++) {
      const idx = i * rowCount + j;
      uv.setXY(idx, i / radialSegments, targetArcs[j] / arcLength);
    }
  }
  uv.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function coneWrapBand(
  radiusAt: (y: number) => number,
  yMin: number,
  yMax: number,
  radialOffset: number,
  radialSegments = 128,
  heightSegments = 32,
): { geometry: THREE.LatheGeometry; aspect: number; midRadius: number; arcLength: number } {
  const metrics = computeConeBandMetrics(radiusAt, yMin, yMax, radialOffset, heightSegments);
  return {
    geometry: bandGeometryFromMetrics(metrics, radialSegments),
    aspect: metrics.aspect,
    midRadius: metrics.midRadius,
    arcLength: metrics.arcLength,
  };
}

// ───────────────────────── 旋转剖面链式构造（本地精简版） ─────────────────────────

export class LatheProfile {
  private pts: THREE.Vector2[] = [];

  moveTo(r: number, y: number): this {
    this.pts.push(new THREE.Vector2(Math.max(0, r), y));
    return this;
  }

  lineTo(r: number, y: number): this {
    return this.moveTo(r, y);
  }

  quadTo(cr: number, cy: number, r: number, y: number, steps = 10): this {
    const p0 = this.pts[this.pts.length - 1];
    const c = new THREE.Vector2(cr, cy);
    const p1 = new THREE.Vector2(Math.max(0, r), y);
    const curve = new THREE.QuadraticBezierCurve(p0, c, p1);
    const pts = curve.getPoints(steps);
    for (let i = 1; i < pts.length; i++) this.pts.push(pts[i]);
    return this;
  }

  cubicTo(c1r: number, c1y: number, c2r: number, c2y: number, r: number, y: number, steps = 12): this {
    const p0 = this.pts[this.pts.length - 1];
    const curve = new THREE.CubicBezierCurve(
      p0,
      new THREE.Vector2(c1r, c1y),
      new THREE.Vector2(c2r, c2y),
      new THREE.Vector2(Math.max(0, r), y),
    );
    const pts = curve.getPoints(steps);
    for (let i = 1; i < pts.length; i++) this.pts.push(pts[i]);
    return this;
  }

  points(): THREE.Vector2[] {
    const out: THREE.Vector2[] = [];
    for (const p of this.pts) {
      const q = new THREE.Vector2(Math.max(0, p.x), p.y);
      if (out.length === 0 || out[out.length - 1].distanceTo(q) > 1e-5) out.push(q);
    }
    return out;
  }
}

export function latheFromPoints(points: THREE.Vector2[], segments = 96): THREE.LatheGeometry {
  const geo = new THREE.LatheGeometry(points, segments);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
