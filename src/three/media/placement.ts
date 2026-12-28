/**
 * S08 media-mapping · UV 适配与摆放变换
 *
 * 负责把 MediaPlacement（fit / zoom / offset / rotation）换算成 Three.js 纹理的
 * repeat / offset / center / rotation / wrapS / wrapT。
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 数学推导（单元测试级别）
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * 1. 无变形充要条件（物理像素密度相等）
 *
 *    设槽位（网格表面）物理尺寸为 Ws × Hs（单位 cm），宽高比 sa = Ws / Hs；
 *    设纹理（图片/视频）像素尺寸为 Wt × Ht（单位 px），宽高比 ta = Wt / Ht。
 *
 *    在 rotation = 0、center = (0.5, 0.5)、offset = (0, 0) 时，Three.js 的 UV 采样为：
 *        u_t = (1 - rx) / 2 + rx * u        （u ∈ [0, 1] 为网格横向 UV）
 *        v_t = (1 - ry) / 2 + ry * v        （v ∈ [0, 1] 为网格纵向 UV）
 *
 *    即网格横向铺满了纹理的 rx 比例（rx * Wt 个像素），纵向铺满了 ry 比例（ry * Ht 个像素）。
 *    横、纵两个方向在物理表面上的像素密度（px / cm）分别为：
 *        Dx = (rx * Wt) / Ws
 *        Dy = (ry * Ht) / Hs
 *
 *    「无变形」意味着像素在物理表面上是正方形，即 Dx = Dy：
 *        (rx * Wt) / Ws = (ry * Ht) / Hs
 *      ⇔ rx / ry = (Ws / Wt) / (Hs / Ht) = (Ws / Hs) / (Wt / Ht) = sa / ta      ……(★)
 *
 * 2. cover（填满裁切，无变形）
 *
 *    要求纹理完全覆盖槽位、不留白边 ⇒ rx ≤ 1 且 ry ≤ 1；
 *    同时为了少裁切、保清晰，rx 与 ry 中至少一个取 1。
 *    结合 (★) 式 rx / ry = sa / ta：
 *
 *    · 当 ta > sa（纹理比槽位更宽，例如 16:9 横图放进 9:19.5 手机屏）：
 *        sa / ta < 1，取 ry = 1 ⇒ rx = sa / ta < 1。
 *        含义：纵向铺满整张图，横向只取中间 sa/ta 比例，左右对称裁切。
 *    · 当 ta ≤ sa（纹理比槽位更高/更窄）：
 *        ta / sa ≤ 1，取 rx = 1 ⇒ ry = ta / sa ≤ 1。
 *        含义：横向铺满整张图，纵向只取中间 ta/sa 比例，上下对称裁切。
 *
 *    等价紧凑写法：rx = min(1, sa / ta)，ry = min(1, ta / sa)。
 *
 *    数值自检：ta = 16/9 ≈ 1.7778，sa = 9/16 = 0.5625（ta > sa）
 *      rx = 0.5625 / 1.7778 = 0.31640625，ry = 1
 *      Dx = (0.31640625 * 16) / 9 = 5.0625 / 9 = 0.5625 px/cm
 *      Dy = (1 * 9) / 16                        = 0.5625 px/cm  ⇒ Dx = Dy，无变形 ✓
 *
 * 3. contain（完整留白，无变形）
 *
 *    要求整张纹理都落在槽位内 ⇒ rx ≥ 1 且 ry ≥ 1；
 *    同时为了尽量放大，rx 与 ry 中至少一个取 1。
 *    依然必须满足 (★) 式 rx / ry = sa / ta：
 *
 *    · 当 ta > sa（宽图放进窄槽位，上下留黑边 letterbox）：
 *        取 rx = 1（横向铺满槽位宽）⇒ ry = ta / sa > 1。
 *        采样窗口纵向超出 [0, 1]，超出的部分被 ClampToEdgeWrapping 钳到边缘像素形成留白。
 *    · 当 ta ≤ sa（高图放进宽槽位，左右留边 pillarbox）：
 *        取 ry = 1（纵向铺满槽位高）⇒ rx = sa / ta > 1。
 *
 *    等价紧凑写法：rx = max(1, sa / ta)，ry = max(1, ta / sa)。
 *
 *    ⚠️ 注意：contain 并非对 cover 的 (rx, ry) 逐分量取倒数！
 *       若误写为 (1/rx_cover, 1/ry_cover)，当 ta > sa 时会得到 (ta/sa, 1)，
 *       此时 rx / ry = ta / sa ≠ sa / ta，画面会被严重拉伸变形。
 *       正确关系是「交换受约束的那条轴」：cover 压缩内容富余轴，contain 扩张空间富余轴。
 *
 *    数值自检：ta = 16/9，sa = 9/16（ta > sa）
 *      rx = 1，ry = (16/9) / (9/16) = 256/81 ≈ 3.16049383
 *      Dx = (1 * 16) / 9                       ≈ 1.7778 px/cm
 *      Dy = (3.16049383 * 9) / 16 = 28.4444/16 ≈ 1.7778 px/cm ⇒ Dx = Dy，无变形 ✓
 *      图像在槽位纵向上占据 1 / ry = 0.3164，居中显示，上下各留 34.18% 边距 ✓
 *
 * 4. stretch（拉伸填满）
 *
 *    rx = 1，ry = 1，刻意放弃 (★) 式，允许横纵像素密度不同以强行铺满槽位。
 *
 * 5. 叠加 zoom（围绕中心缩放，0.2..4）
 *
 *    zoom = Z 表示画面放大 Z 倍 ⇒ 采样窗口缩小为原来的 1 / Z：
 *        sx = rx / Z，sy = ry / Z
 *    自检：Z = 2 时 sx = rx / 2，网格上只显示原窗口的一半内容 ⇒ 视觉放大 2 倍 ✓
 *
 * 6. ⚠️ Three.js setUvTransform 的 center 补偿（极易踩坑）
 *
 *    Three.js r187 `Matrix3.setUvTransform(tx, ty, sx, sy, θ, cx, cy)` 实际矩阵为：
 *        u_t =  sx*cosθ * u + sx*sinθ * v - sx*(cosθ*cx + sinθ*cy) + cx + tx
 *        v_t = -sy*sinθ * u + sy*cosθ * v - sy*(-sinθ*cx + cosθ*cy) + cy + ty
 *
 *    当 cx = cy = 0.5 且 θ = 0 时展开：
 *        u_t = tx + 0.5*(1 - sx) + sx * u = tx + (1 - sx)/2 + sx * u
 *
 *    可见 **center = (0.5, 0.5) 已经自动完成了居中补偿 (1 - sx)/2**！
 *    因此 tex.offset 在「无用户偏移」时必须为 0，若再手动加上 (1 - sx)/2 会二次补偿导致画面偏移。
 *    自检：sx = 0.5、tx = 0 ⇒ u_t ∈ [0.25, 0.75]，正好居中放大 2 倍 ✓
 *          任意 θ、(u, v) = (0.5, 0.5)、tx = ty = 0 ⇒ (u_t, v_t) = (0.5, 0.5)，中心恒定 ✓
 *
 * 7. 叠加用户偏移 offsetX / offsetY（-1..1，单位为整幅纹理的 UV 长度）
 *
 *    tex.offset 直接平移的是「采样坐标 (u_t, v_t)」：
 *      · offsetX 增大 ⇒ 希望画面内容向右移动 ⇒ 同一 u 处应采样更靠左的纹理 ⇒ tx = -offsetX
 *      · offsetY 增大 ⇒ 希望画面内容向上移动（Three.js flipY = true 时 v = 1 在上方）
 *                     ⇒ 同一 v 处应采样更靠下的纹理 ⇒ ty = -offsetY
 *    自检：offsetX = +0.25、sx = 1 ⇒ u_t = u - 0.25 ⇒ 纹理左边缘 (u_t = 0) 出现在网格 u = 0.25 处，
 *          即整幅图向右移动了 0.25 ✓
 *
 * 8. 旋转 rotation（度 → 弧度）
 *
 *    按契约固定 tex.center.set(0.5, 0.5) 后设置 tex.rotation = degToRad(rotation)。
 *    在标准平面（+u 向右、+v 向上）上，正角度使画面绕中心逆时针旋转。
 *
 * 9. wrapS / wrapT 一律使用 ClampToEdgeWrapping
 *
 *    contain 必然在留白轴采样到 [0, 1] 之外；cover 在 zoom < 1、offset ≠ 0 或 rotation ≠ 0 时
 *    同样会越界；stretch 叠加变换后亦然。若使用 RepeatWrapping / MirroredRepeatWrapping，
 *    越界处会平铺出重复条纹。统一 ClampToEdgeWrapping 可在所有组合下保证边缘零重复条纹。
 */

import * as THREE from 'three';
import type { MediaPlacement } from '@/types/scene';

/** placement.zoom 允许范围（与 scene.ts 注释一致） */
export const MIN_PLACEMENT_ZOOM = 0.2;
export const MAX_PLACEMENT_ZOOM = 4;

/** 纯计算结果：便于单元测试与非 Three 环境复用 */
export interface PlacementUV {
  repeatX: number;
  repeatY: number;
  offsetX: number;
  offsetY: number;
  centerX: number;
  centerY: number;
  /** 弧度 */
  rotation: number;
  wrapS: THREE.Wrapping;
  wrapT: THREE.Wrapping;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function sanitizeAspect(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * 纯函数：根据 fit / zoom / offset / rotation 与纹理、槽位宽高比计算 UV 变换参数。
 * 不触碰任何 Three.js 对象，可直接用于单元测试。
 */
export function computePlacementUV(
  placement: MediaPlacement,
  texAspect: number,
  slotAspect: number,
): PlacementUV {
  const ta = sanitizeAspect(texAspect);
  const sa = sanitizeAspect(slotAspect);

  let baseRepeatX = 1;
  let baseRepeatY = 1;

  if (placement.fit === 'cover') {
    if (ta > sa) {
      // 纹理更宽：纵向铺满，横向裁切
      baseRepeatX = sa / ta;
      baseRepeatY = 1;
    } else {
      // 纹理更高或等比：横向铺满，纵向裁切
      baseRepeatX = 1;
      baseRepeatY = ta / sa;
    }
  } else if (placement.fit === 'contain') {
    if (ta > sa) {
      // 纹理更宽：横向完整显示，纵向扩张采样窗口形成上下留白
      baseRepeatX = 1;
      baseRepeatY = ta / sa;
    } else {
      // 纹理更高或等比：纵向完整显示，横向扩张采样窗口形成左右留白
      baseRepeatX = sa / ta;
      baseRepeatY = 1;
    }
  }
  // fit === 'stretch'：保持 (1, 1)

  const rawZoom = Number.isFinite(placement.zoom) ? placement.zoom : 1;
  const zoom = clamp(rawZoom, MIN_PLACEMENT_ZOOM, MAX_PLACEMENT_ZOOM);

  const rawOffsetX = Number.isFinite(placement.offsetX) ? placement.offsetX : 0;
  const rawOffsetY = Number.isFinite(placement.offsetY) ? placement.offsetY : 0;
  const userOffsetX = clamp(rawOffsetX, -1, 1);
  const userOffsetY = clamp(rawOffsetY, -1, 1);

  const rawRotation = Number.isFinite(placement.rotation) ? placement.rotation : 0;

  return {
    repeatX: baseRepeatX / zoom,
    repeatY: baseRepeatY / zoom,
    // center = (0.5, 0.5) 已内置居中补偿，offset 只承载用户平移（取负号使画面跟随偏移方向）
    offsetX: -userOffsetX,
    offsetY: -userOffsetY,
    centerX: 0.5,
    centerY: 0.5,
    rotation: THREE.MathUtils.degToRad(rawRotation),
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  };
}

/**
 * 把 placement 应用到指定纹理上（非 Hook 版本，供渲染组件与导出管线共用）。
 *
 * 性能说明：仅修改 offset / repeat / center / rotation 时只更新 3×3 UV 矩阵（GPU uniform），
 * 不触发纹理重传；只有当 wrapS / wrapT 确实发生变化时才置 needsUpdate = true。
 *
 * 注意：本函数不处理 placement.opacity 与 placement.cornerRadius —— 纹理可能被多个槽位共享，
 * 不透明度应作用在材质（material.opacity / transparent），圆角应作用在几何体或着色器上。
 */
export function applyPlacementToTexture(
  tex: THREE.Texture,
  placement: MediaPlacement,
  texAspect: number,
  slotAspect: number,
): void {
  const uv = computePlacementUV(placement, texAspect, slotAspect);

  const wrapChanged = tex.wrapS !== uv.wrapS || tex.wrapT !== uv.wrapT;
  if (wrapChanged) {
    tex.wrapS = uv.wrapS;
    tex.wrapT = uv.wrapT;
    // 采样/包裹参数变更需要通知 WebGLRenderer 更新纹理参数
    tex.needsUpdate = true;
  }

  tex.center.set(uv.centerX, uv.centerY);
  tex.rotation = uv.rotation;
  tex.repeat.set(uv.repeatX, uv.repeatY);
  tex.offset.set(uv.offsetX, uv.offsetY);
  tex.matrixAutoUpdate = true;
  // 立即刷新矩阵，保证在渲染循环之外（如离线导出、单测）读取 tex.matrix 也是最新的
  tex.updateMatrix();
}
