/**
 * 安全取景纯函数（第 4 席 · 构图）
 *
 * 导出契约（供 sceneStore 与主动聚焦控件直接调用，签名固定）：
 * - frameForModel(object, camera, aspect): CameraState
 * - frameForGroup(objects, camera, aspect): CameraState
 *   aspect = 画幅宽 / 高（w / h），与预览画幅框、导出尺寸比例一致。
 *
 * 设计要点：
 * 1. 零运行时依赖：只 import type 类型，不 import three / registry / sceneStore，
 *    彻底避免 `sceneStore → framing → registry → models → media → sceneStore` 循环依赖，
 *    也不会触发 React / WebGL 副作用。输入对象（含 Immer Draft）只读不改，返回值全为新普通对象。
 * 2. 真实几何：为 41 个既有型号与 6 个新增型号按源码实测局部子部件（OBB / 圆环轮廓点）
 *    建立参数化几何剖面（含 lidAngle、standAngle、withKeyboard、foldAngle、openAngle、
 *    discOut、openLid、lidLift、layout 等），先转 object.transform 世界点云再投影拟合，
 *    不使用「一个包围球 + 固定 focusDistance」的粗放估算。
 * 3. 透视精确拟合与居中：按 CameraRig 实际使用的 focalLength → 垂直 FOV 规则求有效
 *    tanHalfV / tanHalfH，迭代求使全部世界角点落在画幅 [-fill, +fill] 内的最近安全距离，
 *    并把投影视口包围盒中心对齐 NDC 原点。
 *    - 侧栏已由 App.tsx `.af-shell__canvas` 的 left/right 内缩让出，画幅框本身就在可用区内，
 *      因此这里【绝不二次扣除侧栏宽度】，也不做横向偏移补偿；预览与导出共用同一构图。
 *    - 主体在受限方向占画幅约 72–77%（处于要求的 65–82% 安全区间），四边均留净空。
 * 4. 方向与俯角：
 *    - 观察方向先在模型局部空间给定（前 3/4 视角），再随 object.transform 旋转到世界空间，
 *      平放纸品（名片、摊开杂志、平铺 T 恤）给到 46°–62° 俯角，避免侧视成一条细线。
 *    - 笔记本 / 带键盘平板给中低 3/4 俯角（约 20° / 28°）并降低填充至 0.72–0.73，
 *      屏幕与键盘两侧都留净空、互不遮挡。
 * 5. 主产品优先与纯函数边界：
 *    - frameForGroup 自动优先非 set 主体（忽略 set-* 陈设的体量拉扯）；全为陈设时才取陈设本身。
 *    - 不读取 window / DOM / store，不碰 autoRotateSpeed、dofEnabled、aperture、bokehScale，
 *      仅同步焦距（保持传入焦距，夹在 UI 范围 16–200mm）、position、target 与 focusDistance。
 *
 * 推荐安全范围（主控参考）：
 * - focalLength：16–200mm（默认保留传入值；SceneTab 滑杆同为 16–200）
 * - 单主体填充 fill：0.72–0.77（多主体 0.74）；期望主体占画幅落在 65–82%
 * - 观察距离 distance：算法夹取在 4–1500cm；CameraRig 的 OrbitControls minDistance/maxDistance
 *   已放宽至 3–1600cm（相机 near=0.5 / far=2000），保证小物特写与大幅广告牌均不被轨道控件截断。
 * - 世界俯角：直立模型 6°–68°，平放纸品 44°–70°（统一夹在 6°–72° 内，避免贴地穿地与万向节死点）。
 * - focusDistance：取实际 |position - target|（保留 2 位小数），DOF 开启时对焦距离与构图一致。
 */

import type { CameraState, SceneObject, Transform, Vec3 } from '@/types/scene';

// ───────────────────────── 基础常量与数值工具 ─────────────────────────

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
/** 与 CameraRig 一致的参考水平视场锁定比例（窄于 16:9 时锁水平长边视场） */
export const FRAMING_REFERENCE_ASPECT = 16 / 9;
const MAX_VERTICAL_FOV_DEG = 120;
const MIN_FOCAL_MM = 16;
const MAX_FOCAL_MM = 200;
const MIN_SOLVE_DISTANCE = 4;
const MAX_SOLVE_DISTANCE = 1500;

/** 推荐安全范围常量（供主控或调试面板读取，纯常量无副作用） */
export const FRAMING_LIMITS = {
  focalLength: [MIN_FOCAL_MM, MAX_FOCAL_MM] as const,
  distance: [MIN_SOLVE_DISTANCE, MAX_SOLVE_DISTANCE] as const,
  singleFill: [0.72, 0.77] as const,
  groupFill: 0.74,
  subjectFillRange: [0.65, 0.82] as const,
  elevationDeg: [6, 72] as const,
  orbitDistance: [3, 1600] as const,
} as const;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function finiteOr(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function safeAspect(aspect: number): number {
  return Number.isFinite(aspect) && aspect > 0 ? aspect : FRAMING_REFERENCE_ASPECT;
}

function pNum(params: SceneObject['params'], key: string, fallback: number, min: number, max: number): number {
  const v = params && params[key];
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return clamp(n, min, max);
}

function pBool(params: SceneObject['params'], key: string, fallback: boolean): boolean {
  const v = params && params[key];
  return typeof v === 'boolean' ? v : fallback;
}

function pStr(params: SceneObject['params'], key: string, fallback: string): string {
  const v = params && params[key];
  return typeof v === 'string' ? v : fallback;
}

// ───────────────────────── 轻量列主序 4×4 矩阵（与 Three.js Matrix4.elements 同布局） ─────────────────────────

type Mat4 = number[];
type V3 = [number, number, number];

const M_IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function mT(x: number, y: number, z: number): Mat4 {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}

function mScale(x: number, y: number, z: number): Mat4 {
  return [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
}

function mRx(deg: number): Mat4 {
  const r = deg * DEG;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}

function mRy(deg: number): Mat4 {
  const r = deg * DEG;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}

function mRz(deg: number): Mat4 {
  const r = deg * DEG;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** a * b（先作用 b 再作用 a） */
function mMul(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

/** 由外到内串联嵌套矩阵：compose(A, B) = A * B */
function compose(...mats: Mat4[]): Mat4 {
  let acc = mats[0] ?? M_IDENTITY;
  for (let i = 1; i < mats.length; i++) acc = mMul(acc, mats[i]);
  return acc;
}

function applyMat(m: Mat4, p: V3): V3 {
  const [x, y, z] = p;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function applyDir(m: Mat4, p: V3): V3 {
  const [x, y, z] = p;
  return [
    m[0] * x + m[4] * y + m[8] * z,
    m[1] * x + m[5] * y + m[9] * z,
    m[2] * x + m[6] * y + m[10] * z,
  ];
}

function normalize(v: V3): V3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!(len > 1e-9) || !Number.isFinite(len)) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross(a: V3, b: V3): V3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

/** Three.js Euler 'XYZ' 对应的旋转矩阵 Rx * Ry * Rz */
function eulerMatXYZ(deg: Vec3 | undefined): Mat4 {
  const r = clamp(finiteOr(deg?.[0], 0), -3600, 3600);
  const y = clamp(finiteOr(deg?.[1], 0), -3600, 3600);
  const p = clamp(finiteOr(deg?.[2], 0), -3600, 3600);
  return compose(mRx(r), mRy(y), mRz(p));
}

/** Three.js Object3D 矩阵：T * R(XYZ) * S */
function objectWorldMat(t: Transform | undefined): Mat4 {
  const px = finiteOr(t?.position?.[0], 0);
  const py = finiteOr(t?.position?.[1], 0);
  const pz = finiteOr(t?.position?.[2], 0);
  const sxRaw = finiteOr(t?.scale?.[0], 1);
  const syRaw = finiteOr(t?.scale?.[1], 1);
  const szRaw = finiteOr(t?.scale?.[2], 1);
  const sx = Math.abs(sxRaw) < 1e-4 ? (sxRaw < 0 ? -1e-4 : 1e-4) : sxRaw;
  const sy = Math.abs(syRaw) < 1e-4 ? (syRaw < 0 ? -1e-4 : 1e-4) : syRaw;
  const sz = Math.abs(szRaw) < 1e-4 ? (szRaw < 0 ? -1e-4 : 1e-4) : szRaw;
  return compose(mT(px, py, pz), eulerMatXYZ(t?.rotation), mScale(sx, sy, sz));
}

/** 模型局部方向：azimuth 为相对局部 +Z 向 +X 的水平偏角，elevation 为向上仰角 */
function localDir(azimuthDeg: number, elevationDeg: number): V3 {
  const az = azimuthDeg * DEG;
  const el = elevationDeg * DEG;
  const ce = Math.cos(el);
  return normalize([Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce]);
}

// ───────────────────────── 局部几何采样器（子部件盒 / 圆环点云） ─────────────────────────

/** 向点集追加一个经 frame 变换的盒体 8 角点（盒中心 cx,cy,cz 位于 frame 坐标系） */
function pushBox(
  out: V3[],
  frame: Mat4,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  ownRotDeg?: V3,
): void {
  const hx = Math.abs(sx) / 2;
  const hy = Math.abs(sy) / 2;
  const hz = Math.abs(sz) / 2;
  const localRot = ownRotDeg ? eulerMatXYZ(ownRotDeg) : null;
  for (let i = 0; i < 8; i++) {
    const lx = i & 1 ? hx : -hx;
    const ly = i & 2 ? hy : -hy;
    const lz = i & 4 ? hz : -hz;
    const lp: V3 = localRot ? applyMat(localRot, [lx, ly, lz]) : [lx, ly, lz];
    out.push(applyMat(frame, [cx + lp[0], cy + lp[1], cz + lp[2]]));
  }
}

/** 简易盒点（模型坐标系内直接定位） */
function addBox(
  out: V3[],
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  ownRotDeg?: V3,
): void {
  pushBox(out, M_IDENTITY, cx, cy, cz, sx, sy, sz, ownRotDeg);
}

function addBoxMinMax(out: V3[], min: V3, max: V3): void {
  addBox(
    out,
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
    max[0] - min[0],
    max[1] - min[1],
    max[2] - min[2],
  );
}

/** 追加一个椭圆环采样点（位于 y = 高度平面，rx / rz 为两轴半径），可经 frame 旋转平移 */
function pushRing(
  out: V3[],
  frame: Mat4,
  y: number,
  rx: number,
  rz: number,
  segments = 16,
  cx = 0,
  cz = 0,
): void {
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    out.push(applyMat(frame, [cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz]));
  }
}

/** 直立圆台/瓶体轮廓：给定若干 [高度 y, X 半径 rx, Z 半径 rz] 截面 */
function pushLatheRings(out: V3[], profile: ReadonlyArray<readonly [number, number, number]>, segments = 16, frame: Mat4 = M_IDENTITY): void {
  for (const [y, rx, rz] of profile) pushRing(out, frame, y, rx, rz, segments);
}

/**
 * 曲面薄壳包络采样：在 (u,v) 网格点沿外法线推入给定偏置距离（与 commercialShapes 数值/解析法线同规则），
 * 使实厚壳与贴图层真实顶点均落在点云凸包内；全程纯数值计算，不引入 three 运行时。
 */
function pushOffsetGrid(
  out: V3[],
  mid: (u: number, v: number) => V3,
  normalFn: ((u: number, v: number) => V3) | undefined,
  segU: number,
  segV: number,
  offsets: readonly number[],
): void {
  const normalAt = (u: number, v: number): V3 => {
    if (normalFn) {
      return normalize(normalFn(u, v));
    }
    const e = 1e-4;
    const u0 = clamp(u - e, 0, 1);
    const u1 = clamp(u + e, 0, 1);
    const v0 = clamp(v - e, 0, 1);
    const v1 = clamp(v + e, 0, 1);
    const pa = mid(u1, v);
    const pb = mid(u0, v);
    const pc = mid(u, v1);
    const pd = mid(u, v0);
    return normalize(
      cross(
        [pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]],
        [pc[0] - pd[0], pc[1] - pd[1], pc[2] - pd[2]],
      ),
    );
  };
  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU;
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const m = mid(u, v);
      const n = normalAt(u, v);
      for (const d of offsets) {
        out.push([m[0] + n[0] * d, m[1] + n[1] * d, m[2] + n[2] * d]);
      }
    }
  }
}

/** 立式杂志铰接页包络（与 commercialShapes.hingedPageSurface 同一 mid / normal / curlLocal 解析式） */
function pushHingedLeafEnvelope(
  out: V3[],
  hingeX: number,
  hingeZ: number,
  angleRad: number,
  s0: number,
  s1: number,
  y0: number,
  leafH: number,
  curlAmp: number,
  offsets: readonly number[],
): void {
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const curlLocal = (s: number, y: number): number => {
    const tS = clamp(s / (s1 - s0), 0, 1);
    const v = (y - y0) / leafH;
    const cornerWave = 0.72 + 0.28 * Math.cos(Math.PI * (v - 0.3));
    return curlAmp * Math.pow(tS, 2.3) * cornerWave;
  };
  const mid = (u: number, v: number): V3 => {
    const s = s0 + u * (s1 - s0);
    const y = y0 + v * leafH;
    const zl = curlLocal(s, y);
    return [hingeX + s * cosA - zl * sinA, y, hingeZ + s * sinA + zl * cosA];
  };
  const normal = (u: number, v: number): V3 => {
    const s = s0 + u * (s1 - s0);
    const y = y0 + v * leafH;
    const e = 0.01;
    const ds = (curlLocal(s + e, y) - curlLocal(s - e, y)) / (2 * e);
    const dy = (curlLocal(s, y + e) - curlLocal(s, y - e)) / (2 * e);
    const nx = -ds;
    return [nx * cosA - sinA, -dy, nx * sinA + cosA];
  };
  pushOffsetGrid(out, mid, normal, 10, 8, offsets);
}

/** 与 commercialShapes.normalizeMinYToZero 一致：包络点云最低 y 归零（与真实部件整体平移保持同步） */
function normalizeProfileMinY(pts: V3[]): void {
  let minY = Infinity;
  for (const p of pts) {
    if (p[1] < minY) minY = p[1];
  }
  if (Number.isFinite(minY) && Math.abs(minY) > 1e-9) {
    for (const p of pts) p[1] -= minY;
  }
}

// ───────────────────────── 相机 FOV / 半正切（与 CameraRig 唯一真值源共享） ─────────────────────────

/**
 * 焦距（mm）与画幅 aspect 对应的有效垂直 / 水平半视场正切。
 * 规则与 CameraRig 完全一致：aspect < 16:9 时锁定 16:9 水平视场（垂直 FOV 上限 120°）。
 */
export function halfTangentsForFocal(
  focalLength: number,
  aspect: number,
): { tanHalfH: number; tanHalfV: number } {
  const f = clamp(finiteOr(focalLength, 50), 1, 600);
  const tanBaseV = 12 / f;
  const a = aspect;
  if (!Number.isFinite(a) || a <= 0 || a >= FRAMING_REFERENCE_ASPECT) {
    const safeA = Number.isFinite(a) && a > 0 ? a : FRAMING_REFERENCE_ASPECT;
    return { tanHalfV: tanBaseV, tanHalfH: tanBaseV * safeA };
  }
  const tanHalfHLocked = tanBaseV * FRAMING_REFERENCE_ASPECT;
  const maxTanV = Math.tan((MAX_VERTICAL_FOV_DEG * DEG) / 2);
  const tanHalfV = Math.min(tanHalfHLocked / a, maxTanV);
  return { tanHalfV, tanHalfH: tanHalfV * a };
}

/** 与 CameraRig.focalLengthToFov 等价的垂直视场角（度） */
export function focalLengthToFovDegrees(focalLength: number, aspect: number): number {
  const { tanHalfV } = halfTangentsForFocal(focalLength, aspect);
  return 2 * Math.atan(tanHalfV) * RAD;
}

// ───────────────────────── 全型号局部几何剖面（41 既有 + 6 新增样机，共 47 款） ─────────────────────────

interface LocalProfile {
  /** 模型局部坐标系下的几何包络点云（cm） */
  points: V3[];
  /** 模型局部坐标系下的推荐观察方向（目标点 → 相机，单位向量） */
  dirLocal: V3;
  /** 目标画幅填充比例（65–82% 区间内） */
  fill: number;
  /** 世界俯角下限（°），平放纸品显著抬高 */
  minElevDeg: number;
  /** 世界俯角上限（°） */
  maxElevDeg: number;
}

const FLAT_PAPER_ELEV = { minElevDeg: 40, maxElevDeg: 70 };
const NORMAL_ELEV = { minElevDeg: 6, maxElevDeg: 68 };

function standardDir(az: number, el: number): V3 {
  return localDir(az, el);
}

function buildLocalProfile(object: SceneObject): LocalProfile {
  const params = object.params;
  const pts: V3[] = [];

  switch (object.modelId) {
    // ══════════ 数码设备 ══════════
    case 'device-phone-pro': {
      // W=7.6 H=16.0 D=0.85，原点落地、中心 y=H/2；含按键与镜头凸台余量
      addBox(pts, 0, 8.0, 0, 8.0, 16.1, 1.25);
      return { points: pts, dirLocal: standardDir(23, 12), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'device-phone-duo': {
      // 铰链居中 y=H/2，左右翼在 Ry(∓foldAngle/2) 下内偏 WING_OFFSET=3.73
      const H = 15.6;
      const WING_OFFSET = 3.73;
      const halfDeg = pNum(params, 'foldAngle', 35, 0, 175) / 2;
      const root = mT(0, H / 2, 0);
      const leftWing = compose(root, mRy(-halfDeg));
      const rightWing = compose(root, mRy(halfDeg));
      pushBox(pts, leftWing, -WING_OFFSET, 0, 0, 7.35, H + 0.05, 0.95);
      pushBox(pts, rightWing, WING_OFFSET, 0, 0, 7.35, H + 0.05, 0.72);
      // 中轴铰链保护
      addBox(pts, 0, H / 2, -0.16, 0.9, H, 0.95);
      return { points: pts, dirLocal: standardDir(20, 14), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'device-phone-flip': {
      // 下段中心 (0, HH/2, 0)，上段铰链在 (0, HH, HINGE_Z) 旋转 rad=foldAngle
      const HH = 8.3;
      const HINGE_Z = 0.36;
      const fold = pNum(params, 'foldAngle', 45, 0, 180);
      addBox(pts, 0, HH / 2, 0, 7.4, HH, 0.95);
      const upperFrame = compose(mT(0, HH, HINGE_Z), mRx(fold));
      pushBox(pts, upperFrame, 0, HH / 2, -HINGE_Z, 7.4, HH, 0.95);
      return { points: pts, dirLocal: standardDir(25, 24), fill: 0.75, ...NORMAL_ELEV };
    }

    case 'device-tablet-pro': {
      // 横屏 W=28.1 H=21.5，妙控键盘底座 28.4×21.6，手写笔贴顶部，背板支撑斜撑
      const W = 28.1;
      const H = 21.5;
      const withKeyboard = pBool(params, 'withKeyboard', true);
      const withPencil = pBool(params, 'withPencil', true);
      const standAngle = pNum(params, 'standAngle', 18, 0, 70);
      const aRad = standAngle * DEG;
      const pivotY = withKeyboard ? 1.05 : 0.08;
      const pivotZ = withKeyboard ? -8.6 + standAngle * 0.065 : 1.2;

      const pivotFrame = compose(mT(0, pivotY, pivotZ), mRx(-standAngle));
      pushBox(pts, pivotFrame, 0, H / 2, 0, W + 0.2, H + 0.1, 1.0);

      if (withPencil) {
        // 手写笔在平板内层组 (1.2, H/2+0.44, 0) 处 Rz(90°)，长度约 18.4cm
        const pencilFrame = compose(pivotFrame, mT(0, H / 2, 0), mT(1.2, H / 2 + 0.44, 0), mRz(90));
        pushBox(pts, pencilFrame, 0, -0.35, 0, 1.0, 18.4, 1.0);
      }

      if (withKeyboard) {
        addBox(pts, 0, 0.36, 0, W + 0.3, 0.72, 21.6);
        addBox(
          pts,
          0,
          7.6,
          -10.2 - Math.sin(aRad) * 4.5,
          W + 0.2,
          15.6,
          0.4,
          [-standAngle * 0.85, 0, 0],
        );
        return { points: pts, dirLocal: standardDir(26, 28), fill: 0.72, ...NORMAL_ELEV };
      }

      if (standAngle > 2) {
        addBox(
          pts,
          0,
          5.4,
          pivotZ - 3.8 - Math.sin(aRad) * 4.2,
          14,
          10.8,
          0.6,
          [32, 0, 0],
        );
      }
      return { points: pts, dirLocal: standardDir(24, 22), fill: 0.74, ...NORMAL_ELEV };
    }

    case 'device-laptop-pro': {
      // 底座 W=31.3 D=22.1 底脚落地，A 面铰链 (0, 1.2, -10.2)，lidRotX = 90 - lidAngle
      const W = 31.3;
      const BASE_D = 22.1;
      const LID_H = 21.0;
      const LID_D = 0.38;
      const HINGE_Y = 1.2;
      const HINGE_Z = -10.2;
      const lidAngle = pNum(params, 'lidAngle', 105, 0, 125);
      const lidRotX = 90 - lidAngle;

      addBox(pts, 0, 0.55, 0, W + 0.1, 1.1, BASE_D);
      const hingeFrame = compose(mT(0, HINGE_Y, HINGE_Z), mRx(lidRotX));
      pushBox(pts, hingeFrame, 0, LID_H / 2, -LID_D / 2, W, LID_H + 0.1, LID_D + 0.2);

      // 屏幕与键盘两边净空：中低俯角 20°、填充 0.72，键盘前缘与 A 面顶边均留余量
      return { points: pts, dirLocal: standardDir(27, 20), fill: 0.72, ...NORMAL_ELEV };
    }

    case 'device-monitor-studio': {
      const PANEL_W = 62.0;
      const PANEL_H = 35.8;
      const PANEL_D = 1.8;
      const BASE_TOP = 0.8;
      const height = pNum(params, 'height', 14, 8, 25);
      const tiltAngle = pNum(params, 'tiltAngle', 5, -10, 20);
      const panelCenterY = BASE_TOP + height + PANEL_H / 2;
      const hingeY = panelCenterY - 1.6;
      const hingeZ = -PANEL_D / 2 - 0.95;
      const panelFrame = compose(mT(0, hingeY, hingeZ), mRx(-tiltAngle), mT(0, 1.6, -hingeZ));
      pushBox(pts, panelFrame, 0, 0, 0, PANEL_W, PANEL_H, PANEL_D + 0.5);
      // L 形支架与底座（底座居中略后，含立臂至铰链）
      addBox(pts, 0, BASE_TOP / 2, 0, 22.0, BASE_TOP, 18.0);
      addBox(pts, 0, hingeY / 2, hingeZ, 8.0, hingeY, 5.0);
      return { points: pts, dirLocal: standardDir(20, 12), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'device-watch-ultra': {
      // 闭环表带绕 YZ 平面（y 0..8.2，z -3.1..1.2），表壳在 z≈1.25、右侧表冠伸至 x≈+3.0
      addBoxMinMax(pts, [-2.65, 0, -3.3], [3.15, 8.4, 2.3]);
      return { points: pts, dirLocal: standardDir(28, 16), fill: 0.74, ...NORMAL_ELEV };
    }

    case 'device-glass-card': {
      const sizes: Record<string, [number, number]> = {
        '3:4': [12.0, 16.0],
        '1:1': [13.6, 13.6],
        '9:16': [9.0, 16.0],
        '16:9': [18.0, 10.125],
      };
      const ratioKey = pStr(params, 'cardRatio', '3:4');
      const [cardW, cardH] = sizes[ratioKey] ?? sizes['3:4'];
      const count = Math.round(pNum(params, 'count', 1, 1, 3));
      const thickness = pNum(params, 'thickness', 0.28, 0.1, 0.6);
      const offsets: ReadonlyArray<readonly [V3, V3]> = [
        [[0, 0, 0], [0, 0, 0]],
        [[1.7, 0.55, -1.9], [2, -9, -2.5]],
        [[-1.6, 1.1, -3.7], [-2, 8, 3]],
      ];
      for (let i = 0; i < count; i++) {
        const [off, rot] = offsets[i];
        addBox(pts, off[0], cardH / 2 + 0.35 + off[1], off[2], cardW, cardH, thickness + 0.05, rot);
      }
      return { points: pts, dirLocal: standardDir(24, 13), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'device-floating-screens': {
      const spread = pNum(params, 'spread', 1, 0.5, 2);
      const cardCount = Math.round(pNum(params, 'cardCount', 5, 2, 6));
      const floatPhase = pNum(params, 'floatPhase', 0, 0, 6.28);
      const centerY = 10.5; // PHONE_BASE_Y(2.6) + PHONE_H/2(7.9)
      const phoneBob = Math.sin(floatPhase) * 0.18;
      addBox(pts, 0, centerY + phoneBob, 0, 7.9, 16.0, 1.2, [-2, 0, 0]);

      const layout: ReadonlyArray<{ w: number; h: number; pos: V3; rot: V3 }> = [
        { w: 9.2, h: 5.4, pos: [-7.4, 4.2, 2.4], rot: [-4, 22, -6] },
        { w: 5.6, h: 7.2, pos: [7.6, 3.2, 1.6], rot: [3, -24, 5] },
        { w: 8.0, h: 3.6, pos: [-6.8, -4.6, 3.2], rot: [5, 18, 4] },
        { w: 6.0, h: 5.2, pos: [7.0, -4.8, 2.6], rot: [-3, -20, -5] },
        { w: 5.2, h: 5.2, pos: [-5.4, 0.8, -2.8], rot: [6, 28, -8] },
        { w: 6.4, h: 4.0, pos: [5.8, 6.2, -3.2], rot: [-5, -26, 7] },
      ];
      for (let i = 0; i < Math.min(cardCount, layout.length); i++) {
        const c = layout[i];
        const px = c.pos[0] * spread;
        const py = centerY + c.pos[1] * (0.65 + spread * 0.35);
        const pz = c.pos[2] * spread;
        addBox(pts, px, py, pz, c.w + 0.6, c.h + 0.6, 0.9, c.rot);
      }
      return { points: pts, dirLocal: standardDir(18, 11), fill: 0.75, ...NORMAL_ELEV };
    }

    // ══════════ 平面印刷 ══════════
    case 'print-billboard-street': {
      // 混凝土矮墙 184×114×16，压顶外挑至 187.2 宽、顶 116.8，前框托槽至 z≈9.4
      addBoxMinMax(pts, [-93.6, 0, -9.6], [93.6, 116.8, 10.5]);
      return { points: pts, dirLocal: standardDir(18, 10), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'print-book-hardcover': {
      // 精装书立放正面朝 +Z：宽 22、高 28.5，厚度 thickness 沿 Z，书脊在 -X
      const thickness = pNum(params, 'thickness', 3.6, 2, 6);
      addBox(pts, 0, 14.25, 0, 22.4, 28.6, thickness + 0.8);
      return { points: pts, dirLocal: standardDir(-26, 14), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'print-business-card': {
      // 平放纸品：卡片 9×5.4 平铺在 XZ，叠卡总高 stackCount*0.0425，悬浮主卡高 stackTop+2.5
      const stackCount = pNum(params, 'stackCount', 16, 1, 30);
      const spread = pNum(params, 'spread', 0.35, 0, 1);
      const stackTopY = stackCount * 0.0425;
      addBox(pts, 0, stackTopY / 2, 0, 9.5 + spread * 0.9, stackTopY + 0.05, 5.9 + spread * 0.7);
      addBox(pts, 0.35, stackTopY + 2.5, -0.2, 9.15, 0.2, 5.55, [-7, 14, -5]);
      return { points: pts, dirLocal: standardDir(20, 48), fill: 0.75, ...FLAT_PAPER_ELEV };
    }

    case 'print-gallery-frame': {
      const frameWidth = pNum(params, 'frameWidth', 2.0, 1, 4);
      const matWidth = pNum(params, 'matWidth', 4.5, 0, 8);
      const lean = pNum(params, 'lean', 6, 0, 15);
      const outerW = 30 + matWidth * 2 + frameWidth * 2;
      const outerH = 40 + matWidth * 2 + frameWidth * 2;
      const leanFrame = mRx(-lean);
      pushBox(pts, leanFrame, 0, outerH * 0.5, 0, outerW, outerH, 3.4);
      return { points: pts, dirLocal: standardDir(20, 9), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'print-hanging-banner': {
      const ratios: Record<string, { w: number; h: number }> = {
        '1:2': { w: 36, h: 72 },
        '2:3': { w: 40, h: 60 },
        '3:4': { w: 42, h: 56 },
      };
      const dims = ratios[pStr(params, 'ratio', '1:2')] ?? ratios['1:2'];
      const sway = pNum(params, 'sway', 0.35, 0, 1);
      const halfRod = dims.w / 2 + 1.6 + 0.6;
      const topRodY = 3.25 + dims.h + 0.42;
      const topY = topRodY + 14 + 1.4;
      addBoxMinMax(pts, [-halfRod, 2.0, -2.4 - sway * 2], [halfRod, topY, 2.4 + sway * 2]);
      return { points: pts, dirLocal: standardDir(14, 8), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'print-magazine-open': {
      // 平放纸品：双封面在 XZ 展开，PAGE_W=21 沿 X、PAGE_H=28 沿 Z，倾角 tiltRad=(180-openAngle)/2
      const PAGE_W = 21.35;
      const PAGE_H = 28.4;
      const halfBoard = PAGE_W * 0.5;
      const openAngle = pNum(params, 'openAngle', 165, 120, 180);
      const pageCurl = pNum(params, 'pageCurl', 0.35, 0, 1);
      const tiltDeg = (180 - openAngle) * 0.5;
      const tRad = tiltDeg * DEG;
      const cx = 0.22 + halfBoard * Math.cos(tRad);
      const cy = 0.34 + halfBoard * Math.sin(tRad);
      const boxH = 1.4 + pageCurl * 2.6;
      addBox(pts, -cx, cy, 0, PAGE_W + 0.2, boxH, PAGE_H + 0.2, [0, 0, tiltDeg]);
      addBox(pts, cx, cy, 0, PAGE_W + 0.2, boxH, PAGE_H + 0.2, [0, 0, -tiltDeg]);
      addBox(pts, 0, 0.6, 0, 1.2, 1.2, PAGE_H);
      // 俯角约 52°，俯视摊开内页同时保留书脊立体感
      return { points: pts, dirLocal: standardDir(14, 52), fill: 0.76, ...FLAT_PAPER_ELEV };
    }

    case 'print-poster-hand': {
      const curl = pNum(params, 'curl', 0.35, 0, 1);
      const showHands = pBool(params, 'showHands', true);
      // 与 PosterHand.tsx 严格同步：POSTER_W=42 POSTER_H=59.4 底边 y=24 中心 y=53.7，yEdge=10.2
      const W = 42;
      const H = 59.4;
      const bottomY = 24;
      const centerY = bottomY + H * 0.5;
      const yEdge = 10.2;
      const posterPt = (u: number, v: number): V3 => {
        const nx = (u - 0.5) * 2;
        const ny = (v - 0.5) * 2;
        const edgeCurl = curl * 2.6 * Math.pow(Math.abs(nx), 2.2);
        const diagTwist = curl * 1.15 * nx * ny;
        const topSag = -0.55 * (1 - nx * nx * 0.6) * Math.max(0, ny) * (0.4 + curl * 0.8);
        const wave = Math.sin(nx * Math.PI * 1.3 + ny * 0.8) * 0.22 * curl;
        return [(u - 0.5) * W, centerY + (v - 0.5) * H + topSag, edgeCurl + diagTwist + wave];
      };
      pushOffsetGrid(pts, posterPt, undefined, 12, 16, [-0.03, 0.03]);
      if (showHands) {
        // 手掌握指与中前臂近端 OBB 包络（局部 y∈[-6,20.4]），变换与 PosterHand.computeHandTransform 完全一致；
        // 远端前臂沿两侧向下延伸出画、由画框边缘裁切（不把远端断口纳入拟合点云，避免将断口拉入画内）
        const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const specs: ReadonlyArray<{ edge: 'right' | 'left'; anchorU: number; anchorV: number; yawDeg: number }> = [
          { edge: 'right', anchorU: 1.0, anchorV: 0.44, yawDeg: -63 },
          { edge: 'left', anchorU: 0.0, anchorV: 0.26, yawDeg: 59 },
        ];
        for (const s of specs) {
          const P = posterPt(s.anchorU, s.anchorV);
          const du = sub3(posterPt(Math.min(1, s.anchorU + 0.002), s.anchorV), posterPt(Math.max(0, s.anchorU - 0.002), s.anchorV));
          const dv = sub3(posterPt(s.anchorU, Math.min(1, s.anchorV + 0.002)), posterPt(s.anchorU, Math.max(0, s.anchorV - 0.002)));
          let N = normalize(cross(du, dv));
          if (N[2] < 0) N = [-N[0], -N[1], -N[2]];
          let baseY = normalize(s.edge === 'right' ? [-du[0], -du[1], -du[2]] : du);
          const bDotN = baseY[0] * N[0] + baseY[1] * N[1] + baseY[2] * N[2];
          baseY = normalize([baseY[0] - N[0] * bDotN, baseY[1] - N[1] * bDotN, baseY[2] - N[2] * bDotN]);
          const ang = s.yawDeg * DEG;
          const nCrossB = cross(N, baseY);
          const Yh = normalize([
            baseY[0] * Math.cos(ang) + nCrossB[0] * Math.sin(ang),
            baseY[1] * Math.cos(ang) + nCrossB[1] * Math.sin(ang),
            baseY[2] * Math.cos(ang) + nCrossB[2] * Math.sin(ang),
          ]);
          let Zh = N;
          const Xh = normalize(cross(Yh, Zh));
          Zh = normalize(cross(Xh, Yh));
          const pos: V3 = [P[0] - Yh[0] * yEdge, P[1] - Yh[1] * yEdge, P[2] - Yh[2] * yEdge];
          const frame: Mat4 = [
            Xh[0], Xh[1], Xh[2], 0,
            Yh[0], Yh[1], Yh[2], 0,
            Zh[0], Zh[1], Zh[2], 0,
            pos[0], pos[1], pos[2], 1,
          ];
          pushBox(pts, frame, 0, 7.2, -1.0, 10.6, 26.8, 8.4);
        }
      }
      return { points: pts, dirLocal: standardDir(17.5, 10), fill: 0.89, ...NORMAL_ELEV };
    }

    case 'print-poster-wall': {
      // 背景板 58×76（z∈[-2.6,-0.8]）+ 海报与纸胶带向前至 z≈1.5
      const paperWarp = pNum(params, 'paperWarp', 0.4, 0, 1);
      addBoxMinMax(pts, [-29.5, 0, -2.8], [29.5, 76.5, 1.6 + paperWarp * 1.8]);
      return { points: pts, dirLocal: standardDir(20, 8), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'print-tote-bag': {
      const bagWidth = pNum(params, 'bagWidth', 36, 28, 44);
      const bagHeight = pNum(params, 'bagHeight', 40, 32, 46);
      const strapLength = pNum(params, 'strapLength', 27, 18, 36);
      const fullness = pNum(params, 'fullness', 0.45, 0, 1);
      const depth = 6 + fullness * 14;
      addBox(pts, 0, bagHeight / 2, 0, bagWidth + 0.6, bagHeight, depth);
      // 提手拱顶 apexY = bagHeight + strapLength（不含提手最高点会切手挽）
      addBox(
        pts,
        0,
        bagHeight + strapLength * 0.5,
        0,
        bagWidth * 0.86,
        strapLength + 0.8,
        depth + 2.5,
      );
      return { points: pts, dirLocal: standardDir(20, 8), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'print-vinyl-sleeve': {
      const S = 31.5;
      const halfS = S / 2;
      const discOut = pNum(params, 'discOut', 0.48, 0, 1);
      const jacketX = -discOut * 7.2;
      const innerX = jacketX + discOut * 13.5;
      const discX = jacketX + discOut * 21.5;
      addBox(pts, jacketX, halfS, 0, S + 0.2, S, 1.1);
      addBox(pts, innerX, halfS, 0, 30.8, 30.8, 0.3);
      // 黑胶圆盘用圆周采样点避免方形假想角外扩
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        pts.push([discX + Math.cos(a) * 15.2, halfS + Math.sin(a) * 15.2, 0.2]);
        pts.push([discX + Math.cos(a) * 15.2, halfS + Math.sin(a) * 15.2, -0.2]);
      }
      return { points: pts, dirLocal: standardDir(20, 10), fill: 0.76, ...NORMAL_ELEV };
    }

    // ── 新增印刷（第 6 席） ──
    case 'print-lightbox': {
      // 灯箱：约 58cm 宽落地/台式带框发光箱体；支持常见尺寸与宽高比参数自适应
      const w = pNum(params, 'width', pNum(params, 'boxWidth', 58, 24, 140), 24, 160);
      const ratioStr = pStr(params, 'ratio', '');
      let defaultH = 74;
      if (ratioStr === '4:3' || ratioStr === '3:2' || ratioStr === '16:9' || ratioStr === '16:10') {
        const parts = ratioStr.split(':').map(Number);
        if (parts[0] > 0 && parts[1] > 0) defaultH = (w * parts[1]) / parts[0] + 6;
      } else if (ratioStr === '1:1') {
        defaultH = w + 6;
      }
      const h = pNum(params, 'height', defaultH, 20, 180);
      const d = pNum(params, 'depth', 12, 4, 40);
      addBox(pts, 0, h / 2, 0, w, h, d);
      return { points: pts, dirLocal: standardDir(22, 12), fill: 0.75, ...NORMAL_ELEV };
    }

    case 'print-poster-triptych': {
      // 三联海报：总展宽约 104cm、单幅高约 60–66cm；若带 fold/spread 参数则调整纵深
      const w = pNum(params, 'width', pNum(params, 'totalWidth', 104, 50, 200), 50, 220);
      const h = pNum(params, 'height', 64, 30, 120);
      const spread = pNum(params, 'spread', pNum(params, 'foldAngle', 0.5, 0, 2), 0, 2);
      const d = clamp(5 + spread * 5, 4, 28);
      addBox(pts, 0, h / 2, 0, w, h, d);
      return { points: pts, dirLocal: standardDir(16, 12), fill: 0.76, ...NORMAL_ELEV };
    }

    // ══════════ 包装器物 ══════════
    case 'pack-beverage-can': {
      // 直径 6.6cm 高 11.5cm
      pushLatheRings(pts, [[0, 3.3, 3.3], [1.0, 3.35, 3.35], [10.2, 3.35, 3.35], [11.5, 3.3, 3.3]]);
      return { points: pts, dirLocal: standardDir(24, 16), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'pack-candle-jar': {
      const JAR_R = 4.1;
      const LID_R = 4.24;
      const lidStyle = pStr(params, 'lidStyle', 'walnut');
      const lidLean = pBool(params, 'lidLean', true);
      pushLatheRings(pts, [[0, JAR_R, JAR_R], [9.5, JAR_R, JAR_R]]);
      if (lidStyle !== 'none') {
        if (lidLean) {
          const leanRad = 18 * DEG;
          const leanLift = LID_R * Math.cos(leanRad) + (1.1 / 2) * Math.sin(leanRad);
          const leanOffsetX = JAR_R + LID_R * Math.sin(leanRad) + (1.1 / 2) * Math.cos(leanRad) - 0.08;
          const lidFrame = compose(mT(leanOffsetX, leanLift, 0.35), mRz(-(90 - 18)));
          pushRing(pts, lidFrame, -0.55, LID_R, LID_R, 20);
          pushRing(pts, lidFrame, 0.55, LID_R, LID_R, 20);
        } else {
          pushLatheRings(pts, [[9.4, LID_R, LID_R], [10.6, LID_R, LID_R]]);
        }
      }
      return { points: pts, dirLocal: standardDir(26, 18), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'pack-cosmetic-tube': {
      // 倒立于翻盖之上：盖底 y=0，封尾顶 SEAL_TOP=15.0
      addBox(pts, 0, 1.52, 0, 4.4, 3.05, 2.6);
      const squeeze = pNum(params, 'squeeze', 0.15, 0, 1);
      const rx = 2.25 - squeeze * 0.25;
      pushLatheRings(pts, [
        [2.6, 2.05, 1.35],
        [5.0, rx, 1.35],
        [10.5, 2.2, 1.05],
        [13.7, 2.32, 0.3],
        [15.0, 2.32, 0.2],
      ]);
      return { points: pts, dirLocal: standardDir(24, 14), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'pack-cream-jar': {
      const lidShape = pStr(params, 'lidShape', 'flat');
      pushLatheRings(pts, [
        [0, 3.28, 3.28],
        [3.5, 3.3, 3.3],
        [lidShape === 'dome' || lidShape === 'domed' ? 5.08 : 5.02, 3.34, 3.34],
      ]);
      return { points: pts, dirLocal: standardDir(26, 24), fill: 0.75, ...NORMAL_ELEV };
    }

    case 'pack-dropper-bottle': {
      const showBox = pBool(params, 'showBox', true);
      // 瓶组位于 (-2.35, 0, 0.35)，胶头顶 12.08
      pushLatheRings(
        pts,
        [
          [0, 1.68, 1.68],
          [8.0, 1.68, 1.68],
          [10.4, 1.1, 1.1],
          [12.1, 0.45, 0.45],
        ],
        16,
        mT(-2.35, 0, 0.35),
      );
      if (showBox) {
        // 盒组 (1.65, 0, -0.55)，4.6×12.2×4.6
        addBox(pts, 1.65, 6.0, -0.55, 4.66, 12.0, 4.66);
      }
      return { points: pts, dirLocal: standardDir(22, 16), fill: 0.75, ...NORMAL_ELEV };
    }

    case 'pack-mailer-box': {
      const sizes: Record<string, [number, number, number]> = {
        S: [18, 12, 5],
        M: [24, 16, 7],
        L: [30, 20, 9],
      };
      const [L, W, H] = sizes[pStr(params, 'size', 'M')] ?? sizes.M;
      const openLid = pNum(params, 'openLid', 0, 0, 110);
      const T = 0.28;
      const flapH = H - 1.15;
      addBox(pts, 0, H / 2, 0, L, H, W);
      // 盖组原点 (0, H, -W/2) 绕 X 转 -openLid
      const lidFrame = compose(mT(0, H, -W / 2), mRx(-openLid));
      pushBox(pts, lidFrame, 0, T / 2, (W + T) / 2, L, T, W + T);
      pushBox(pts, lidFrame, 0, -flapH / 2, W + 0.3, L, flapH + 0.5, T + 1.0);
      return {
        points: pts,
        dirLocal: standardDir(28, openLid > 25 ? 24 : 27),
        fill: 0.74,
        ...NORMAL_ELEV,
      };
    }

    case 'pack-pouch-bag': {
      const fullness = pNum(params, 'fullness', 0.7, 0, 1);
      const maxD = 1.0 + 2.6 * fullness + 0.25;
      pushLatheRings(pts, [
        [0.1, 5.9, maxD * 0.78],
        [5.5, 6.55, maxD],
        [12.0, 6.55, maxD * 0.88],
        [18.4, 6.5, 0.4],
        [20.0, 6.5, 0.3],
      ]);
      return { points: pts, dirLocal: standardDir(24, 16), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'pack-rigid-box': {
      const lidLift = pNum(params, 'lidLift', 2.4, 0, 6);
      const ribbon = pBool(params, 'ribbon', false);
      addBox(pts, 0, 4.05, 0, 16.1, 8.1, 12.1);
      const lidFrame = compose(
        mT(lidLift * 0.24, 5.0 + lidLift, -lidLift * 0.14),
        mRx(lidLift * 0.55),
        mRz(-lidLift * 0.85),
      );
      pushBox(pts, lidFrame, 0, 2.2, 0, 16.5, 4.5 + (ribbon ? 0.9 : 0), 12.5);
      return { points: pts, dirLocal: standardDir(28, 28), fill: 0.74, ...NORMAL_ELEV };
    }

    case 'pack-serum-pump': {
      const withCap = pBool(params, 'withCap', false);
      if (withCap) {
        pushLatheRings(pts, [[0, 2.05, 2.05], [10.2, 2.05, 2.05], [14.0, 1.34, 1.34]]);
      } else {
        pushLatheRings(pts, [
          [0, 2.05, 2.05],
          [9.8, 2.05, 2.05],
          [11.0, 1.0, 1.0],
          [12.9, 0.85, 0.85],
        ]);
        // 按压嘴朝 +Z 伸出
        addBox(pts, 0, 12.7, 1.55, 0.95, 0.65, 1.9);
      }
      return { points: pts, dirLocal: standardDir(26, 14), fill: 0.76, ...NORMAL_ELEV };
    }

    // ── 新增包装（第 6 席） ──
    case 'pack-coffee-pouch': {
      // 自立咖啡袋（按 collections/pouchShape.ts 实测：袋身顶 21.4、封鳍顶 22.0、主体半宽 6.8~6.92、封鳍半宽 6.42）
      const fullness = pNum(params, 'fullness', 0.72, 0, 1);
      const scaleW = pNum(params, 'width', pNum(params, 'bagWidth', 13.84, 8, 26), 8, 28) / 13.84;
      const scaleH = pNum(params, 'height', pNum(params, 'bagHeight', 22.0, 12, 40), 12, 44) / 22.0;
      const bellyD = 2.05 + 1.9 * fullness;
      const baseD = 1.4 + 1.15 * fullness;
      const rings: ReadonlyArray<readonly [number, number, number]> = [
        [0, 6.56 * scaleW, baseD * 0.95],
        [2.57 * scaleH, 6.85 * scaleW, bellyD],
        [11.5 * scaleH, 6.92 * scaleW, bellyD * 1.035],
        [16.0 * scaleH, 6.55 * scaleW, bellyD * 0.6],
        [20.4 * scaleH, 6.36 * scaleW, 0.14],
      ];
      for (const [y, hw, hd] of rings) {
        // 圆角方形（超椭圆）截面的 8 角包络点
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            pts.push([sx * hw, y, sz * hd * 0.92]);
            pts.push([sx * hw, y, sz * hd * 0.45]);
            pts.push([sx * hw * 0.45, y, sz * hd]);
          }
        }
      }
      // 封鳍薄顶（y 20.4..22.0，半宽 6.42、半厚 0.30）
      const finY0 = 20.4 * scaleH;
      const finY1 = 22.0 * scaleH;
      const fw = 6.42 * scaleW;
      for (const fy of [finY0, finY1]) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push([sx * fw, fy, sz * 0.32]);
      }
      return { points: pts, dirLocal: standardDir(24, 16), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'pack-paper-cup': {
      // 外带纸杯（按 collections/cupShape.ts 实测：底 r≈3.0、壁斜率 0.104、杯口 y=13.38 r≈4.35~4.55、
      // 杯盖外裙约 r≈4.8、吸管/直饮盖顶 y=13.96 / 14.48）
      const withLid = pBool(params, 'withLid', pBool(params, 'hasLid', pBool(params, 'lid', true)));
      const lidKind = pStr(params, 'lidStyle', pStr(params, 'lidType', 'sip'));
      const lidTopY = lidKind === 'straw' ? 13.96 : 14.48;
      const h = withLid
        ? pNum(params, 'height', pNum(params, 'cupHeight', lidTopY, 8, 20), 8, 22)
        : pNum(params, 'height', pNum(params, 'cupHeight', 13.38, 7, 20), 7, 22);
      const k = h / (withLid ? lidTopY : 13.38);
      pushLatheRings(pts, [
        [0, 2.95, 2.95],
        [0.45 * k, 3.06, 3.06],
        [6.5 * k, 3.7, 3.7],
        [12.4 * k, 4.42, 4.42],
      ]);
      if (withLid) {
        pushLatheRings(pts, [
          [12.45 * k, 4.82, 4.82],
          [h * 0.96, 4.7, 4.7],
          [h, 4.3, 4.3],
        ]);
      } else {
        pushLatheRings(pts, [[h, 4.58, 4.58]]);
      }
      return { points: pts, dirLocal: standardDir(24, 20), fill: 0.76, ...NORMAL_ELEV };
    }

    // ══════════ 服饰配件 ══════════
    case 'wear-hoodie-ghost': {
      // 躯干 H 至 72、袖展约 ±53、立帽顶约 96（hoodUp=false 时约 75）
      const puff = pNum(params, 'puffiness', 0.55, 0, 1);
      const hoodUp = pBool(params, 'hoodUp', true);
      const xHalf = 49 + puff * 8;
      const topY = hoodUp ? 97 : 75.5;
      addBoxMinMax(pts, [-xHalf, 1.5, -17 - puff * 3], [xHalf, topY, 19 + puff * 3]);
      return { points: pts, dirLocal: standardDir(20, 12), fill: 0.75, ...NORMAL_ELEV };
    }

    case 'wear-tee-flat': {
      // TEE_LEN=70；layout='flat' 时平铺在 XZ（前片朝 +Y），'float' 时悬浮微仰 -8°
      const layout = pStr(params, 'layout', 'float');
      const fold = pBool(params, 'sleeveFold', false);
      const wrinkle = pNum(params, 'wrinkle', 0.45, 0, 1);
      const halfW = fold ? 36.8 : 43.8;
      const thick = 5.5 + wrinkle * 5.0;

      if (layout === 'flat') {
        // 组变换：position=[0, 0.15 - minZ, TEE_LEN/2 - 4]，rotation=[-90°,0,0] → 局部 (x,y,z) 映到 (x, z+ty, -y+31)
        // 令 ty = 0.15 + thick/2、局部 z∈[-thick/2, thick/2]，则世界 y 精确落在 [0.15, 0.15+thick]
        const frame = compose(mT(0, 0.15 + thick / 2, 31), mRx(-90));
        // 原平面 y∈[-0.5, 70.5] 映到世界 z∈[-39.5, 31.5]，z_local∈[-thick/2, +thick/2] 映到 y
        pushBox(pts, frame, 0, 35, 0, halfW * 2, 71, thick);
        return { points: pts, dirLocal: standardDir(12, 62), fill: 0.75, ...FLAT_PAPER_ELEV };
      }

      const minZEst = -thick / 2;
      const frame = compose(mT(0, 9 - minZEst, 0), mRx(-8));
      pushBox(pts, frame, 0, 35, 0, halfW * 2, 71, thick);
      return { points: pts, dirLocal: standardDir(18, 14), fill: 0.75, ...NORMAL_ELEV };
    }

    case 'wear-cap': {
      // 帽冠 RX=9.6 RZ=10.4 高 11.4，帽檐向 +Z 前伸约 7.5cm
      pushLatheRings(pts, [[0.6, 9.8, 10.6], [6.5, 9.7, 10.5], [12.1, 8.6, 9.2]]);
      addBox(pts, 0, 0.9, 12.2, 16.8, 1.6, 11.8);
      return { points: pts, dirLocal: standardDir(-22, 24), fill: 0.75, ...NORMAL_ELEV };
    }

    case 'wear-hang-tag': {
      const cordLength = pNum(params, 'cordLength', 9, 4, 18);
      const sway = pNum(params, 'sway', 0, -35, 35);
      const liftY = 4.97;
      const mainH = 9.9;
      const apexY = 3.85 + cordLength;
      const pivotY = apexY + liftY;

      const localPts: V3[] = [];
      addBox(localPts, 0, liftY, 0, 5.5, mainH, 0.35);
      addBox(localPts, 3.35, 3.42, 0.52, 4.2, 4.2, 0.22, [0, -15, -11]);
      // 棉绳顶点与两侧控制点
      localPts.push([0, 3.85 + liftY, 0.06]);
      localPts.push([-1.5, 3.85 + cordLength * 0.48 + liftY, 0.24]);
      localPts.push([0.15, pivotY + 0.4, 0.36]);
      localPts.push([3.2, 3.42 + cordLength * 0.46, 0.66]);

      const swayFrame = compose(mT(0, pivotY, 0), mRz(sway), mT(0, -pivotY, 0));
      for (const p of localPts) pts.push(applyMat(swayFrame, p));
      return { points: pts, dirLocal: standardDir(20, 10), fill: 0.75, ...NORMAL_ELEV };
    }

    // ══════════ 场景陈设（单独聚焦或纯陈设场景时使用；与产品同场时 frameForGroup 优先产品） ══════════
    case 'set-stone-podium': {
      const blocks = [
        { w: 34, h: 28, d: 30, x: 0, z: 0, rotY: 0.06 },
        { w: 44, h: 11, d: 30, x: -32, z: 18, rotY: -0.22 },
        { w: 24, h: 40, d: 24, x: 33, z: -16, rotY: 0.31 },
        { w: 26, h: 7, d: 26, x: 22, z: 26, rotY: -0.12 },
      ];
      const count = Math.round(pNum(params, 'count', 3, 1, 4));
      const spread = pNum(params, 'spread', 1, 0.6, 1.6);
      const heightScale = pNum(params, 'heightScale', 1, 0.5, 1.6);
      for (let i = 0; i < count; i++) {
        const b = blocks[i];
        const h = b.h * heightScale;
        addBox(pts, b.x * spread, h / 2, b.z * spread, b.w, h, b.d, [0, b.rotY * RAD, 0]);
      }
      return { points: pts, dirLocal: standardDir(24, 20), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'set-dune-stage': {
      const duneH = pNum(params, 'duneHeight', 14, 5, 30);
      addBoxMinMax(pts, [-110, 0, -80], [110, Math.max(duneH * 1.1, 11) + 2, 80]);
      return { points: pts, dirLocal: standardDir(20, 24), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'set-gallery-wall': {
      const rooms: Record<string, { w: number; d: number; h: number }> = {
        small: { w: 190, d: 170, h: 200 },
        medium: { w: 260, d: 220, h: 260 },
        large: { w: 340, d: 280, h: 320 },
      };
      const r = rooms[pStr(params, 'roomSize', 'medium')] ?? rooms.medium;
      addBoxMinMax(pts, [-r.w / 2 - 2, 0, -r.d / 2 - 2], [r.w / 2, r.h, r.d / 2]);
      return { points: pts, dirLocal: standardDir(26, 20), fill: 0.78, ...NORMAL_ELEV };
    }

    case 'set-stair-niche': {
      const mirror = pBool(params, 'mirror', false);
      // 墙体 x∈[-75,75] y∈[0,130] z∈[-42,-12]，台阶前伸至 z≈36
      const sx = mirror ? -1 : 1;
      addBoxMinMax(pts, [-75, 0, -42], [75, 130.5, -12]);
      const stairMinX = sx > 0 ? -7 : -28;
      const stairMaxX = sx > 0 ? 28 : 7;
      addBoxMinMax(pts, [stairMinX, 0, -12], [stairMaxX, 26.5, 36]);
      return { points: pts, dirLocal: standardDir(24, 16), fill: 0.78, ...NORMAL_ELEV };
    }

    case 'set-clay-arch': {
      const arrangement = pStr(params, 'arrangement', 'staggered');
      const archCount = Math.round(pNum(params, 'archCount', 2, 1, 3));
      const podiumH = pNum(params, 'podiumHeight', 28, 10, 40);
      if (arrangement === 'symmetric') {
        addBox(pts, 0, 56, -40, 96, 112, 13.5);
        if (archCount >= 2) addBox(pts, -44, 38, -18, 62, 76, 11, [0, 24, 0]);
        if (archCount >= 3) addBox(pts, 44, 24, -18, 38, 48, 9, [0, -24, 0]);
        addBox(pts, 0, podiumH / 2, 12, 23, podiumH, 23);
        addBox(pts, 28, 24, -12, 18, 48, 18);
        addBox(pts, -28, 24, -12, 18, 48, 18);
        addBox(pts, -42, 11, 14, 23, 22, 23);
      } else if (arrangement === 'minimal') {
        addBox(pts, -6, 56, -38, 96, 112, 13.5, [0, 4.5, 0]);
        if (archCount >= 2) addBox(pts, 40, 38, -20, 62, 76, 11, [0, -28.5, 0]);
        if (archCount >= 3) addBox(pts, -46, 24, -6, 38, 48, 9, [0, 31.5, 0]);
        addBox(pts, -4, podiumH / 2, 8, 23, podiumH, 23);
        addBox(pts, 32, 24, -18, 18, 48, 18);
        addBox(pts, 16, 1.8, 20, 27, 3.6, 27);
      } else {
        addBox(pts, -10, 56, -38, 96, 112, 13.5, [0, 5.7, 0]);
        if (archCount >= 2) addBox(pts, 42, 38, -18, 62, 76, 11, [0, -29.8, 0]);
        if (archCount >= 3) addBox(pts, -50, 24, 4, 38, 48, 9, [0, 34.4, 0]);
        addBox(pts, -14, podiumH / 2, 4, 23, podiumH, 23);
        addBox(pts, 34, 24, -24, 18, 48, 18);
        addBox(pts, -42, 11, 14, 23, 22, 23);
        addBox(pts, 16, 11.5, 18, 32, 23, 48, [0, -12.6, 0]);
      }
      return { points: pts, dirLocal: standardDir(22, 18), fill: 0.78, ...NORMAL_ELEV };
    }

    // ══════════ 高商业价值新增 4 款（与 collections/commercialShapes.ts 布局公式逐项同步） ══════════
    case 'pack-perfume-bottle': {
      const W = pNum(params, 'width', 8, 6.6, 10);
      const H = pNum(params, 'height', 14, 13.4, 17);
      const withCap = pBool(params, 'withCap', false);
      const sticker = pStr(params, 'labelStyle', 'sticker') === 'sticker';
      const topY = withCap ? H + 0.45 : H; // 外盖顶高于喷头 height+0.45
      addBoxMinMax(pts, [-W * 0.5, 0, -W * 0.5], [W * 0.5, topY, W * 0.5]);
      addBoxMinMax(pts, [-2.3, 2.2, W * 0.5 - 0.05], [2.3, topY - 1.2, W * 0.5 + (sticker ? 0.15 : 0.05)]);
      return { points: pts, dirLocal: standardDir(22, 14), fill: 0.76, ...NORMAL_ELEV };
    }

    case 'pack-shopping-bag': {
      const W = pNum(params, 'width', 32, 26, 40);
      const H = pNum(params, 'height', 51, 42, 62);
      const handleRise = pNum(params, 'handleRise', 11, 7, 15);
      const bodyH = H - handleRise;
      const halfD = pNum(params, 'depth', 12, 9, 16) * 0.5;
      const bulgeAmp = pNum(params, 'fullness', 0.35, 0, 1) * 1.3;
      const isRope = pStr(params, 'handleType', 'rope') !== 'ribbon';
      const xG = W * 0.27;
      const yHole = bodyH - 3.5;

      const bodyHalfZ = halfD + bulgeAmp + 0.45; // 含贴图层/纸壳偏置与气眼环外沿
      addBoxMinMax(pts, [-W * 0.5 - 0.05, 0, -bodyHalfZ], [W * 0.5 + 0.05, bodyH + 0.05, bodyHalfZ]);
      // 提手拱包络（前后双面）：外弓至 halfD+5.12、横向至 xG+0.96、最高点即总高 H
      const handleHalfZ = halfD + (isRope ? 5.2 : 5.25);
      addBoxMinMax(pts, [-xG - 1.05, yHole - 0.6, -handleHalfZ], [xG + 1.05, H + 0.05, handleHalfZ]);
      return { points: pts, dirLocal: standardDir(22, 14), fill: 0.75, ...NORMAL_ELEV };
    }

    case 'print-magazine-cover': {
      const W = pNum(params, 'width', 22.5, 18, 26);
      const H = pNum(params, 'height', 30, 24, 34);
      const D = pNum(params, 'spineThickness', 2, 1.2, 3.2);
      const openDeg = pNum(params, 'openAngle', 8, 0, 24);
      const pageCurl = pNum(params, 'pageCurl', 0.32, 0, 1);
      const leanDeg = pNum(params, 'leanBack', 5, -4, 16);

      const raw: V3[] = [];
      const halfIn = D * 0.5 - 0.12; // MAG_COVER_T = 0.12
      const spineXCenter = -W * 0.5 - 0.085; // -W/2 - 0.015 - MAG_SPINE_T/2
      pushBox(raw, M_IDENTITY, spineXCenter - 0.015, H * 0.5, 0, 0.26, H - 0.02, D + 0.16);

      // 封底板 + 封底贴图层（z ∈ [-D/2 - 0.03, -D/2 + 0.12]）
      pushBox(raw, M_IDENTITY, 0, H * 0.5, -D * 0.5 + 0.03, W + 0.04, H + 0.04, 0.2);

      // 内页纸叠（zBlock + 0.06 弓形外凸）
      const zFly1 = halfIn - 0.09 - 0.0175;
      const zBlockTop = zFly1 - 0.18 - 0.0175 - 0.07;
      const zBlockBot = -halfIn + 0.06;
      const leafL = -W * 0.5 + 0.28;
      const leafR = W * 0.5 - 0.136; // 含最大错页 stagger +0.044
      const leafH = H - 0.24;
      pushBox(
        raw,
        M_IDENTITY,
        (leafL + leafR) * 0.5,
        0.12 + leafH * 0.5,
        (zBlockBot + zBlockTop + 0.06) * 0.5,
        leafR - leafL + 0.12,
        leafH + 0.08,
        zBlockTop - zBlockBot + 0.24,
      );

      const hingeX = -W * 0.5 + 0.16;
      const sCoverL = -0.13;
      const sCoverR = W - 0.16;
      const openRad = openDeg * DEG;
      const baseCurl = pageCurl * 2.6;
      const zFlys = [zFly1 - 0.18, zFly1 - 0.09, zFly1];
      const flyFactors = [0.28, 0.52, 0.76];
      for (let k = 0; k < 3; k++) {
        const f = flyFactors[k];
        pushHingedLeafEnvelope(raw, hingeX, zFlys[k], openRad * f, 0, sCoverR - 0.1 - 0.03 * (2 - k), 0.12, leafH, baseCurl * f, [-0.04, 0.04]);
      }
      // 前封面壳 [-0.06, 0.06] 与封面贴图 [0.078, 0.09]
      pushHingedLeafEnvelope(raw, hingeX, halfIn + 0.06, openRad, sCoverL, sCoverR, 0, H, baseCurl, [-0.08, 0.12]);

      // 后仰陈列角 makeRotationX(-leanRad) 旋转极值，再按真实 minY 平移落地归零
      const leanMat = mRx(-leanDeg);
      for (const p of raw) pts.push(applyMat(leanMat, p));
      normalizeProfileMinY(pts);
      return { points: pts, dirLocal: standardDir(20, 11), fill: 0.75, ...NORMAL_ELEV };
    }

    case 'print-table-tent': {
      const W = pNum(params, 'width', 12, 9, 20);
      const H = pNum(params, 'height', 17.2, 12, 28);
      const tiltDeg = pNum(params, 'tiltAngle', 18, 10, 32);
      const tiltRad = tiltDeg * DEG;
      const cosT = Math.cos(tiltRad);
      const sinT = Math.sin(tiltRad);
      const creaseGap = 0.153; // TENT_CARD_T(0.18) * 0.85
      const originY = H - 0.18; // H - TENT_CAP_HY(0.36)/2
      const L = (originY - 0.09 * sinT) / cosT;

      // 前后斜板（倾角 tiltRad 已烘入 y/z）：面板壳 [-0.09, 0.09] 与贴图 [0.108, 0.12]
      for (const side of [1, -1] as const) {
        const mid = (u: number, v: number): V3 => {
          const s = L - v * (L + 0.08);
          const bow = 0.06 * Math.sin(Math.PI * clamp(s / L, 0, 1));
          return [
            (u - 0.5) * W,
            originY - s * cosT + sinT * bow,
            side * (creaseGap + s * sinT + cosT * bow),
          ];
        };
        pushOffsetGrid(pts, mid, undefined, 4, 24, [-0.11, 0.14]);
      }

      // 顶部圆折脊套：rotateY(π/2) 后 x 宽 W、z 宽 capDZ、y ∈ [originY-0.18, originY+0.18]
      const capDZ = 2 * (creaseGap + 0.09 * cosT) + 0.16;
      pushBox(pts, compose(mT(0, originY, 0), mRy(90)), 0, 0, 0, capDZ + 0.04, 0.4, W + 0.04);
      normalizeProfileMinY(pts);
      return { points: pts, dirLocal: standardDir(24, 20), fill: 0.75, ...NORMAL_ELEV };
    }

    // ══════════ 追加 2 款原创样机（与 collections/retroAndFolder.ts 纯几何构建逐项同步） ══════════
    case 'device-retro-computer': {
      // 局部原点：底脚 minY 归零（y∈[0,H]），壳体居中 x∈[-W/2,W/2]；
      // 构建器末尾统一 geometry.translate(0, 0, -6)，故 z 包络同步含 RETRO_LOCAL_Z_PIVOT=-6 偏移：
      // 后接口/电源环最外至 zBack-0.23-6，前旋钮指示线最前至 zFront+0.84-6。
      const W = pNum(params, 'width', 28, 24, 32);
      const H = pNum(params, 'height', 32.4, 28, 38);
      const D = pNum(params, 'depth', 22.5, 18, 28);
      addBoxMinMax(
        pts,
        [-W * 0.5 - 0.4, 0, -D * 0.5 - 6.3],
        [W * 0.5 + 0.4, H + 0.05, D * 0.5 - 5.1],
      );
      return { points: pts, dirLocal: standardDir(32, 16), fill: 0.75, ...NORMAL_ELEV };
    }

    case 'print-paper-folder': {
      // 铰链坐标系：书脊内弧圆心在原点，背板沿 +X（内面 z=-R，材料 z∈[-R-t, -R+bow]），
      // 封面切点 T=(-R sinθ, 0, R cosθ)、切向 (cosθ, 0, sinθ)、外法向 (-sinθ, 0, cosθ)。
      // 构建器先把全部部件 Ry(10°)，再平移使整体 AABB 的 X/Z 中心归零、minY 归零。
      // 因此真实局部顶点必落在对称盒 [-Sx/2,Sx/2]×[0,Sy]×[-Sz/2,Sz/2] 内，
      // 其中 S 为真实旋转包围盒跨度；取子部件包络旋转点云的跨度 S_env ≥ S_real 即可严格包住。
      const L = pNum(params, 'panelWidth', 21.4, 17, 26);
      const H = pNum(params, 'height', 29.8, 22, 34);
      const openDeg = pNum(params, 'openAngle', 64, 0, 135);
      const pocketDepth = pNum(params, 'pocketDepth', 0.82, 0.4, 1.3);
      const curl = pNum(params, 'paperCurl', 0.35, 0, 1);
      const showTab = pBool(params, 'edgeTab', true);
      const R = 1.18;
      const t = 0.085;
      const maxBow = curl * 0.34; // bow(s,y) = curl*(0.24u² + 0.1 sin(πv)u²) 在 u,v∈[0,1] 的上界
      const openRad = openDeg * DEG;

      // 封面局部基（s, y, zLocal）→ 铰链坐标：T + s*coverX + zLocal*coverZ（等价于 mRy(-openDeg)）
      const coverBasis = compose(
        mT(-R * Math.sin(openRad), 0, R * Math.cos(openRad)),
        mRy(-openDeg),
      );
      const spineMinX = openRad <= Math.PI / 2 ? -(R + t) : -(R + t) * Math.sin(openRad);
      const spineZEnd = (R + t) * Math.cos(openRad);
      const spineMinZ = Math.min(-(R + t), spineZEnd);
      const spineMaxZ = Math.max(-(R + t), spineZEnd);
      const yTab0 = H * 0.64;

      const hingeBoxes: Array<{ basis: Mat4; min: V3; max: V3 }> = [
        // U 型圆折书脊（内外弧 rad∈[R,R+t]）
        {
          basis: M_IDENTITY,
          min: [spineMinX - 0.02, -0.02, spineMinZ - 0.02],
          max: [0.02, H + 0.02, spineMaxZ + 0.02],
        },
        // 背板壳（局部 z∈[bow-t, bow]）
        {
          basis: M_IDENTITY,
          min: [-0.02, -0.02, -R - t - 0.05],
          max: [L + 0.02, H + 0.02, -R + maxBow + 0.05],
        },
        // 封面壳 + 封面贴图层（zLocal∈[bow, bow+t+0.038]，贴图 s/y 均在面板内）
        {
          basis: coverBasis,
          min: [-0.02, -0.02, -0.02],
          max: [L + 0.02, H + 0.02, maxBow + t + 0.06],
        },
        // 内侧风琴插袋壁、左右/底部风琴折与内锁舌（铰链 z 上界含 maxBowPocket+pocketDepth+pocketT）
        {
          basis: M_IDENTITY,
          min: [R, 0.8, -R - 0.12],
          max: [L, 0.95 + H * 0.365 + 0.12, -R + maxBow + pocketDepth + 0.2],
        },
      ];
      if (showTab) {
        // 外缘 U 型对折标签舌片（仅贴背板外缘，不随封面旋转）
        hingeBoxes.push({
          basis: M_IDENTITY,
          min: [L - 0.1, yTab0 - 0.05, -R - t - 0.12],
          max: [L + 2.6 + (maxBow + t) * 0.5, yTab0 + 4.65, -R + maxBow + 0.12],
        });
      }

      // 计算子部件包络经 Ry(10°) 后的跨度（y 不受偏航影响，旋转盒 8 角点给出精确旋转 AABB）
      const yawMat = mRy(10);
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const b of hingeBoxes) {
        const m = compose(yawMat, b.basis);
        for (const x of [b.min[0], b.max[0]]) {
          for (const y of [b.min[1], b.max[1]]) {
            for (const z of [b.min[2], b.max[2]]) {
              const p = applyMat(m, [x, y, z]);
              if (p[0] < minX) minX = p[0];
              if (p[0] > maxX) maxX = p[0];
              if (p[1] < minY) minY = p[1];
              if (p[1] > maxY) maxY = p[1];
              if (p[2] < minZ) minZ = p[2];
              if (p[2] > maxZ) maxZ = p[2];
            }
          }
        }
      }
      const halfSpanX = (maxX - minX) * 0.5;
      const halfSpanZ = (maxZ - minZ) * 0.5;
      addBoxMinMax(pts, [-halfSpanX, 0, -halfSpanZ], [halfSpanX, maxY - minY, halfSpanZ]);
      return { points: pts, dirLocal: standardDir(28, 20), fill: 0.75, ...NORMAL_ELEV };
    }

    default: {
      // 未知未来型号兜底：按品类前缀给一个保守包络，保证不崩不 NaN
      const wParam = typeof params?.width === 'number' && Number.isFinite(params.width) ? params.width : undefined;
      const hParam = typeof params?.height === 'number' && Number.isFinite(params.height) ? params.height : undefined;
      const prefix = object.modelId.split('-')[0];
      const fallbackSize: V3 =
        prefix === 'device'
          ? [18, 22, 10]
          : prefix === 'pack'
            ? [12, 18, 12]
            : prefix === 'set'
              ? [160, 120, 100]
              : prefix === 'wear'
                ? [50, 60, 20]
                : [44, 60, 6];
      const w = clamp(wParam ?? fallbackSize[0], 2, 300);
      const h = clamp(hParam ?? fallbackSize[1], 2, 300);
      const d = fallbackSize[2];
      addBox(pts, 0, h / 2, 0, w, h, d);
      return { points: pts, dirLocal: standardDir(22, 14), fill: 0.76, ...NORMAL_ELEV };
    }
  }
}

// ───────────────────────── 世界点云与透视安全拟合 ─────────────────────────

function isSetLike(obj: SceneObject): boolean {
  const defCategorySet = obj.modelId.startsWith('set-');
  return defCategorySet;
}

/** 夹紧世界观察方向的俯角（保持水平方位角），避免相机钻入地面或极角万向节锁死 */
function clampElevation(dir: V3, minElevDeg: number, maxElevDeg: number): V3 {
  const d = normalize(dir);
  let hx = d[0];
  let hz = d[2];
  let hLen = Math.hypot(hx, hz);
  if (hLen < 1e-5) {
    hx = 0;
    hz = 1;
    hLen = 1;
  }
  const curEl = Math.asin(clamp(d[1], -1, 1)) * RAD;
  const el = clamp(curEl, minElevDeg, maxElevDeg) * DEG;
  const ce = Math.cos(el);
  return [(hx / hLen) * ce, Math.sin(el), (hz / hLen) * ce];
}

interface FramedPose {
  position: V3;
  target: V3;
  distance: number;
}

/**
 * 精确透视拟合 + NDC 居中：
 * 相机位于 pos = center + dir * D（看向 center），点相对 center 的相机系坐标为 (u, v, w)，
 * 相机系深度（沿视线向前）为 (D - w)，故 NDC 坐标为：
 *   nx = u / ((D - w) * tanHalfH)，ny = v / ((D - w) * tanHalfV)
 * 要使所有点满足 |nx| ≤ fill 且 |ny| ≤ fill，每个点独立给出下界：
 *   D ≥ w + |u| / (fill * tanHalfH)，D ≥ w + |v| / (fill * tanHalfV)
 * 取全部点最大值即得精确最近安全距离。随后用当前 NDC 包围盒中心微调 target 并迭代收敛。
 */
function solvePerspectiveFraming(
  points: readonly V3[],
  dirInput: V3,
  fill: number,
  tanHalfV: number,
  tanHalfH: number,
  minElevDeg: number,
  maxElevDeg: number,
): FramedPose {
  const dir = clampElevation(dirInput, minElevDeg, maxElevDeg);
  const zAxis = dir; // 目标点 → 相机
  let xAxis = normalize(cross([0, 1, 0], zAxis));
  if (Math.hypot(xAxis[0], xAxis[1], xAxis[2]) < 1e-6) xAxis = [1, 0, 0];
  const yAxis = normalize(cross(zAxis, xAxis));

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[2] < minZ) minZ = p[2];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
    if (p[2] > maxZ) maxZ = p[2];
  }
  if (!Number.isFinite(minX)) {
    return { position: [0, 18, 62], target: [0, 12, 0], distance: 62 };
  }

  const center: V3 = [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2];
  const n = points.length;
  const us = new Float64Array(n);
  const vs = new Float64Array(n);
  const ws = new Float64Array(n);

  const projectOffsets = (): void => {
    for (let i = 0; i < n; i++) {
      const dx = points[i][0] - center[0];
      const dy = points[i][1] - center[1];
      const dz = points[i][2] - center[2];
      us[i] = dx * xAxis[0] + dy * xAxis[1] + dz * xAxis[2];
      vs[i] = dx * yAxis[0] + dy * yAxis[1] + dz * yAxis[2];
      ws[i] = dx * zAxis[0] + dy * zAxis[1] + dz * zAxis[2];
    }
  };

  const solveD = (): { D: number; maxW: number } => {
    let D = MIN_SOLVE_DISTANCE;
    let maxW = -Infinity;
    const denX = fill * tanHalfH;
    const denY = fill * tanHalfV;
    for (let i = 0; i < n; i++) {
      const u = us[i];
      const v = vs[i];
      const w = ws[i];
      if (w > maxW) maxW = w;
      const dx = w + Math.abs(u) / denX;
      const dy = w + Math.abs(v) / denY;
      if (dx > D) D = dx;
      if (dy > D) D = dy;
    }
    // 保证最近点离镜头至少 2.5cm（远大于相机 near=0.5）
    if (D < maxW + 2.5) D = maxW + 2.5;
    return { D: clamp(D, MIN_SOLVE_DISTANCE, MAX_SOLVE_DISTANCE), maxW };
  };

  // 迭代居中投影包围盒并收敛距离
  for (let iter = 0; iter < 6; iter++) {
    projectOffsets();
    const { D } = solveD();
    let minNx = Infinity;
    let maxNx = -Infinity;
    let minNy = Infinity;
    let maxNy = -Infinity;
    for (let i = 0; i < n; i++) {
      const depth = Math.max(D - ws[i], 1e-3);
      const nx = us[i] / (depth * tanHalfH);
      const ny = vs[i] / (depth * tanHalfV);
      if (nx < minNx) minNx = nx;
      if (nx > maxNx) maxNx = nx;
      if (ny < minNy) minNy = ny;
      if (ny > maxNy) maxNy = ny;
    }
    const shiftX = 0.5 * (minNx + maxNx) * D * tanHalfH;
    const shiftY = 0.5 * (minNy + maxNy) * D * tanHalfV;
    center[0] += shiftX * xAxis[0] + shiftY * yAxis[0];
    center[1] += shiftX * xAxis[1] + shiftY * yAxis[1];
    center[2] += shiftX * xAxis[2] + shiftY * yAxis[2];
  }

  projectOffsets();
  const { D } = solveD();
  const target: V3 = [
    Number(center[0].toFixed(3)),
    Number(center[1].toFixed(3)),
    Number(center[2].toFixed(3)),
  ];
  const position: V3 = [
    Number((center[0] + dir[0] * D).toFixed(3)),
    Number((center[1] + dir[1] * D).toFixed(3)),
    Number((center[2] + dir[2] * D).toFixed(3)),
  ];
  const actualDist = Math.hypot(
    position[0] - target[0],
    position[1] - target[1],
    position[2] - target[2],
  );
  return { position, target, distance: actualDist };
}

function baseCameraPatch(camera: CameraState, pose: FramedPose): CameraState {
  const f = clamp(finiteOr(camera.focalLength, 50), MIN_FOCAL_MM, MAX_FOCAL_MM);
  return {
    focalLength: f,
    position: pose.position,
    target: pose.target,
    dofEnabled: Boolean(camera.dofEnabled),
    focusDistance: Number(Math.max(1, pose.distance).toFixed(2)),
    aperture: finiteOr(camera.aperture, 2.8),
    bokehScale: finiteOr(camera.bokehScale, 2.5),
    autoRotateSpeed: finiteOr(camera.autoRotateSpeed, 0),
  };
}

// ───────────────────────── 公共导出纯函数 ─────────────────────────

/**
 * 单对象安全取景：按模型真实局部几何、对象变换、参数与画幅比例计算机位。
 * 保留传入相机的光圈/景深开关/散景/自动旋转设置，焦距沿用传入值（夹取 16–200mm）。
 */
export function frameForModel(
  object: SceneObject,
  camera: CameraState,
  aspect: number,
): CameraState {
  if (!object) return { ...camera, position: [...camera.position] as Vec3, target: [...camera.target] as Vec3 };

  const profile = buildLocalProfile(object);
  const worldMat = objectWorldMat(object.transform);
  const worldPoints: V3[] = new Array(profile.points.length);
  for (let i = 0; i < profile.points.length; i++) {
    worldPoints[i] = applyMat(worldMat, profile.points[i]);
  }

  // 观察方向随模型旋转到世界空间（不带缩放剪切），保证平放/侧放模型仍从正确面俯看
  const rotOnly = eulerMatXYZ(object.transform?.rotation);
  const dirWorld = normalize(applyDir(rotOnly, profile.dirLocal));

  const a = safeAspect(aspect);
  const { tanHalfV, tanHalfH } = halfTangentsForFocal(camera.focalLength, a);
  const pose = solvePerspectiveFraming(
    worldPoints,
    dirWorld,
    profile.fill,
    tanHalfV,
    tanHalfH,
    profile.minElevDeg,
    profile.maxElevDeg,
  );
  return baseCameraPatch(camera, pose);
}

/**
 * 多对象组合安全取景：优先非 set 主产品（陈设与主体同场不拉远主产品），
 * 对全部入选对象的世界几何角点做一次整体透视拟合与居中。
 */
export function frameForGroup(
  objects: readonly SceneObject[],
  camera: CameraState,
  aspect: number,
): CameraState {
  if (!objects || objects.length === 0) {
    return { ...camera, position: [...camera.position] as Vec3, target: [...camera.target] as Vec3 };
  }
  const visible = objects.filter((o) => o && o.visible !== false);
  const pool = visible.length ? visible : objects.filter(Boolean);
  if (!pool.length) {
    return { ...camera, position: [...camera.position] as Vec3, target: [...camera.target] as Vec3 };
  }

  const nonSet = pool.filter((o) => !isSetLike(o));
  const subjects = nonSet.length ? nonSet : pool;

  if (subjects.length === 1) {
    return frameForModel(subjects[0], camera, aspect);
  }

  const allPoints: V3[] = [];
  const dirSum: V3 = [0, 0, 0];
  let minElev = 6;
  let maxElev = 68;

  for (const obj of subjects) {
    const profile = buildLocalProfile(obj);
    const wm = objectWorldMat(obj.transform);
    for (const p of profile.points) allPoints.push(applyMat(wm, p));
    const dw = normalize(applyDir(eulerMatXYZ(obj.transform?.rotation), profile.dirLocal));
    dirSum[0] += dw[0];
    dirSum[1] += dw[1];
    dirSum[2] += dw[2];
    minElev = Math.max(minElev, profile.minElevDeg);
    maxElev = Math.min(maxElev, profile.maxElevDeg);
  }
  if (minElev > maxElev) {
    minElev = 6;
    maxElev = 68;
  }

  // 多模型组方向取各模型前向观察方向平均，水平分量太弱时回退到 +Z 前方 3/4
  let dir = normalize(dirSum);
  if (Math.hypot(dir[0], dir[2]) < 0.12) dir = normalize([0.24, dir[1], 1]);

  const a = safeAspect(aspect);
  const { tanHalfV, tanHalfH } = halfTangentsForFocal(camera.focalLength, a);
  const pose = solvePerspectiveFraming(
    allPoints,
    dir,
    FRAMING_LIMITS.groupFill,
    tanHalfV,
    tanHalfH,
    minElev,
    maxElev,
  );
  return baseCameraPatch(camera, pose);
}
