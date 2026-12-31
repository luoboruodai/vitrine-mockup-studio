/**
 * wear-cap — 六片式棒球帽
 *
 * 半球帽冠带 6 片拼缝压线（虚线 alphaMap）与刺绣透气孔、顶部包扣、
 * 可调弯度的双层帽檐（六道同心车线）、后脑调节扣带与汗带内衬。
 */

import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { subRectUV } from '@/three/materials';
import {
  brimStitchMaterial,
  cavityMaterial,
  CAP_TWILL_REPEAT,
  embroideryMaterial,
  presetMaterial,
  printDecalMaterial,
  tuneFabric,
  twillMaterial,
} from './materials';
import { scaleUVs, stitchDashTexture } from './textures';
import {
  buildParametricSurface,
  clamp,
  lerp,
  noise2,
  numParam,
  shadeHex,
  smoothstep,
  slotTexture,
  strParam,
  useDisposable,
} from './utils';

const RX = 9.6;
const RZ = 10.4;
const CROWN_H = 11.4;
const REAR_HALF = 0.44; // 后脑开口半角（弧度）

/** 帽冠参数曲面：u 绕一圈（u=0 正前 +Z，u=0.5 正后 -Z），v=0 帽口，v=1 帽顶 */
function crownPoint(u: number, v: number, out: THREE.Vector3, lift = 0): THREE.Vector3 {
  const theta = u * Math.PI * 2;
  const s = Math.sin(theta);
  const c = Math.cos(theta);

  // 结构化高冠轮廓
  const radial = Math.pow(Math.cos(v * Math.PI * 0.5), 0.6);
  let y = CROWN_H * Math.pow(Math.sin(v * Math.PI * 0.5), 0.86);
  // 前片更挺括
  y += Math.max(0, c) * 0.85 * Math.sin(v * Math.PI);

  // 后脑调节口拱形缺口
  const dRear = Math.abs(((theta - Math.PI + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  if (dRear < REAR_HALF) {
    const arch = Math.pow(Math.cos((dRear / REAR_HALF) * Math.PI * 0.5), 1.35);
    y += arch * 3.5 * (1 - smoothstep(0, 0.34, v));
  }

  // 6 片拼缝凹槽
  const seamPhase = ((theta / (Math.PI / 3)) % 1 + 1) % 1;
  const seamDist = Math.min(seamPhase, 1 - seamPhase);
  const groove = -0.13 * Math.exp(-Math.pow(seamDist / 0.045, 2)) * (1 - smoothstep(0.9, 1.0, v));

  // 面料极轻微起伏
  const soft = (noise2(s * 3.2 + 5, v * 4.4 + c * 3.2) - 0.5) * 0.16;

  const r = radial + (groove + soft + lift) / 10;
  out.set(s * RX * r, y, c * RZ * r);
  return out;
}

/** 帽檐曲面（单层，top=true 上表面） */
function brimPoint(u: number, v: number, curve: number, top: boolean, out: THREE.Vector3): THREE.Vector3 {
  const theta = lerp(-1.08, 1.08, u);
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const across = u * 2 - 1;

  // 帽檐根部贴合帽冠前缘
  const x0 = s * RX;
  const z0 = c * RZ;
  const len = 7.5 * Math.cos(theta * 0.7) * (1 - 0.16 * Math.pow(Math.abs(across), 4));
  const vv = v;

  const x = x0 * (1 + 0.13 * vv);
  const z = z0 + vv * len * (0.52 + 0.48 * c);

  // 弯度：前缘下压 + 两侧包脸
  let y = 0.35;
  y += (1 - across * across) * 0.42 * vv * (1 - curve * 0.6);
  y -= curve * Math.pow(vv, 1.65) * 4.4;
  y -= curve * across * across * vv * 2.3;
  // 厚度沿 Y 近似
  y -= top ? 0 : 0.42;

  out.set(x, y, z);
  return out;
}

function CapComponent({ params, slots }: ModelRenderProps) {
  const capColor = strParam(params, 'capColor', '#22232a');
  const brimColor = strParam(params, 'brimColor', '#22232a');
  const stitchColor = strParam(params, 'stitchColor', '#d8d2c4');
  const brimCurve = clamp(numParam(params, 'brimCurve', 0.45), 0, 1);
  const twillRelief = clamp(numParam(params, 'twillRelief', 0.7), 0, 1.4);
  const stitchSheen = clamp(numParam(params, 'stitchSheen', 0.85), 0, 1);

  const frontTex = slotTexture(slots, 'frontPanel');
  const tagTex = slotTexture(slots, 'sideTag');

  const geo = useDisposable(
    () => {
      const crown = buildParametricSurface((u, v, out) => crownPoint(u, v, out), {
        slices: 72,
        stacks: 28,
        closedU: true,
      });

      // 帽顶包扣
      const button = new THREE.SphereGeometry(1.0, 18, 10);
      button.scale(1, 0.55, 1);
      const apex = crownPoint(0, 1, new THREE.Vector3());
      button.translate(0, apex.y + 0.12, 0);

      // 6 条拼缝压线（虚线 alphaMap）
      const stitches: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 6; k++) {
        const theta = (k * Math.PI) / 3;
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 20; i++) {
          const v = lerp(0.03, 0.95, i / 20);
          pts.push(crownPoint(theta / (Math.PI * 2), v, new THREE.Vector3(), 0.1));
        }
        const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.085, 5, false);
        scaleUVs(tube, 22, 1);
        stitches.push(tube);
      }

      // 6 个刺绣透气孔
      const eyelets: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 6; k++) {
        const theta = ((k + 0.5) * Math.PI) / 3;
        const p = crownPoint(theta / (Math.PI * 2), 0.62, new THREE.Vector3(), 0.06);
        const ring = new THREE.TorusGeometry(0.34, 0.11, 6, 12);
        const n = new THREE.Vector3(p.x, p.y * 0.55, p.z).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        ring.applyQuaternion(q);
        ring.translate(p.x, p.y, p.z);
        eyelets.push(ring);
      }

      // 帽檐（上 / 下 / 包边）
      const brimTop = buildParametricSurface((u, v, out) => brimPoint(u, v, brimCurve, true, out), {
        slices: 36,
        stacks: 12,
        flipWinding: true,
      });
      const brimBottom = buildParametricSurface((u, v, out) => brimPoint(u, v, brimCurve, false, out), {
        slices: 36,
        stacks: 12,
      });
      const ta = new THREE.Vector3();
      const tb = new THREE.Vector3();
      const edge = (fn: (a: number, out: THREE.Vector3) => void, flip: boolean, slices: number) =>
        buildParametricSurface(
          (a, b, out) => {
            fn(a, ta);
            tb.copy(ta);
            tb.y -= 0.42;
            out.copy(ta).lerp(tb, b);
          },
          { slices, stacks: 1, flipWinding: flip },
        );
      const brimTip = edge((a, out) => brimPoint(a, 1, brimCurve, true, out), true, 36);
      const brimLeft = edge((a, out) => brimPoint(0, a, brimCurve, true, out), true, 12);
      const brimRight = edge((a, out) => brimPoint(1, a, brimCurve, true, out), false, 12);
      const brimEdges = [brimTip, brimLeft, brimRight];

      // 后脑调节带 + 金属日字扣
      const strap = buildParametricSurface(
        (u, v, out) => {
          const theta = lerp(Math.PI - 0.52, Math.PI + 0.52, u);
          const y = lerp(0.55, 2.15, v);
          const r = 1 - 0.02 * Math.sin(v * Math.PI);
          out.set(Math.sin(theta) * RX * r, y, Math.cos(theta) * RZ * r);
        },
        { slices: 18, stacks: 2 },
      );
      const buckle = new THREE.TorusGeometry(0.85, 0.16, 6, 16);
      buckle.scale(1.35, 0.85, 1);
      const bTheta = Math.PI + 0.22;
      const bp = new THREE.Vector3(Math.sin(bTheta) * (RX + 0.18), 1.35, Math.cos(bTheta) * (RZ + 0.18));
      const bq = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(Math.sin(bTheta), 0, Math.cos(bTheta)),
      );
      buckle.applyQuaternion(bq);
      buckle.translate(bp.x, bp.y, bp.z);

      // 汗带（帽口内侧深色一圈）
      const sweatband = buildParametricSurface(
        (u, v, out) => {
          const theta = lerp(-Math.PI + REAR_HALF, Math.PI - REAR_HALF, u);
          const y = lerp(0.15, 2.1, v);
          out.set(Math.sin(theta) * (RX - 0.55), y, Math.cos(theta) * (RZ - 0.55));
        },
        { slices: 44, stacks: 2, flipWinding: true },
      );

      // 前片印花贴片（3:2 约 11.5×7.7cm）
      const frontDecal = buildParametricSurface(
        (u, v, out) => {
          const theta = lerp(-0.68, 0.68, u);
          const vv = lerp(0.16, 0.78, v);
          crownPoint(theta / (Math.PI * 2), vv, out, 0.16);
        },
        { slices: 18, stacks: 14 },
      );

      // 侧唛（1:1 约 2.6×2.4cm，右侧片近帽口）
      const sideDecal = buildParametricSurface(
        (u, v, out) => {
          // 从右侧观察：+Z 在前（观者右侧），故 theta 由后向前对应 u 由左向右
          const theta = lerp(1.5, 1.22, u);
          const vv = lerp(0.09, 0.31, v);
          crownPoint(theta / (Math.PI * 2), vv, out, 0.16);
        },
        { slices: 8, stacks: 8, flipWinding: true },
      );

      const all = [
        crown,
        button,
        ...stitches,
        ...eyelets,
        brimTop,
        brimBottom,
        ...brimEdges,
        strap,
        buckle,
        sweatband,
        frontDecal,
        sideDecal,
      ];

      // 弯曲帽檐会低于帽口平面，整体抬升使最低点恰好落在 y=0（模拟真实摆放）
      let minY = 0;
      for (const g of [crown, brimTop, brimBottom, ...brimEdges, strap]) {
        g.computeBoundingBox();
        if (g.boundingBox && g.boundingBox.min.y < minY) minY = g.boundingBox.min.y;
      }
      const liftY = -minY;

      return {
        crown,
        button,
        stitches,
        eyelets,
        brimTop,
        brimBottom,
        brimEdges,
        strap,
        buckle,
        sweatband,
        frontDecal,
        sideDecal,
        liftY,
        dispose: () => {
          for (const g of all) g.dispose();
        },
      };
    },
    [brimCurve],
  );

  const mats = useDisposable(
    () => {
      const twill = twillMaterial(capColor);
      const button = twillMaterial(capColor, { repeat: [1, 1], normalScale: 0.56 });
      const lining = cavityMaterial(shadeHex(capColor, -0.16), THREE.BackSide);

      const brimTop = brimStitchMaterial(brimColor);
      const brimUnder = twillMaterial(shadeHex(brimColor, -0.14), {
        repeat: [2, 1],
        roughness: 0.9,
        normalScale: 0.7,
      });
      // 包缝压线：3 股捻线法线 + 丝光 sheen，保留虚线 alphaMap 形成真实针距
      const stitch = embroideryMaterial(stitchColor, 'thread', {
        repeat: [1, 1],
        alphaMap: stitchDashTexture(),
        normalScale: 0.45,
      });
      // 透气孔：缎面刺绣线束包裹质感
      const eyelet = embroideryMaterial(stitchColor, 'embroidery', {
        repeat: [3, 1],
        normalScale: 0.5,
      });
      const metal = presetMaterial('brushed-metal', { color: '#c2bcb0', roughness: 0.3, metalness: 0.92 });
      const dark = cavityMaterial(shadeHex(capColor, -0.22), THREE.DoubleSide);
      const frontUV = subRectUV(
        CAP_TWILL_REPEAT,
        -0.68 / (Math.PI * 2),
        1.36 / (Math.PI * 2),
        0.16,
        0.62,
      );
      const sideUV = subRectUV(
        CAP_TWILL_REPEAT,
        1.5 / (Math.PI * 2),
        -0.28 / (Math.PI * 2),
        0.09,
        0.22,
      );
      const frontPrint = printDecalMaterial(frontTex, {
        roughness: 0.85,
        fabricKind: 'twill',
        fabricRepeat: frontUV.repeat,
        fabricOffset: frontUV.offset,
        normalScale: 0.21,
      });
      const sidePrint = printDecalMaterial(tagTex, {
        roughness: 0.8,
        fabricKind: 'twill',
        fabricRepeat: sideUV.repeat,
        fabricOffset: sideUV.offset,
        normalScale: 0.21,
      });

      const all = [
        twill,
        button,
        lining,
        brimTop,
        brimUnder,
        stitch,
        eyelet,
        metal,
        dark,
        frontPrint,
        sidePrint,
      ];
      return {
        twill,
        button,
        lining,
        brimTop,
        brimUnder,
        stitch,
        eyelet,
        metal,
        dark,
        frontPrint,
        sidePrint,
        dispose: () => {
          for (const m of all) m.dispose();
        },
      };
    },
    [capColor, brimColor, stitchColor, frontTex, tagTex],
  );

  // 斜纹与刺绣/车线参数实时驱动 uniform（不改贴图与几何）
  tuneFabric(mats.twill, twillRelief, undefined);
  tuneFabric(mats.button, twillRelief, undefined, 0.8);
  tuneFabric(mats.brimTop, twillRelief, undefined, 1.2);
  tuneFabric(mats.brimUnder, twillRelief, undefined, 1);
  tuneFabric(mats.stitch, 0.45, stitchSheen);
  tuneFabric(mats.eyelet, 0.5, stitchSheen);
  tuneFabric(mats.frontPrint, twillRelief, undefined, 0.3);
  tuneFabric(mats.sidePrint, twillRelief, undefined, 0.3);

  return (
    <group position={[0, geo.liftY, 0]}>
      <mesh geometry={geo.crown} material={mats.twill} castShadow receiveShadow />
      <mesh geometry={geo.crown} material={mats.lining} />
      <mesh geometry={geo.button} material={mats.button} castShadow />
      {geo.stitches.map((s, i) => (
        <mesh key={i} geometry={s} material={mats.stitch} />
      ))}
      {geo.eyelets.map((e, i) => (
        <mesh key={i} geometry={e} material={mats.eyelet} />
      ))}
      <mesh geometry={geo.brimTop} material={mats.brimTop} castShadow receiveShadow />
      <mesh geometry={geo.brimBottom} material={mats.brimUnder} castShadow />
      {geo.brimEdges.map((e, i) => (
        <mesh key={i} geometry={e} material={mats.brimTop} castShadow />
      ))}
      <mesh geometry={geo.strap} material={mats.twill} castShadow />
      <mesh geometry={geo.buckle} material={mats.metal} castShadow />
      <mesh geometry={geo.sweatband} material={mats.dark} />
      {frontTex && <mesh geometry={geo.frontDecal} material={mats.frontPrint} />}
      {tagTex && <mesh geometry={geo.sideDecal} material={mats.sidePrint} />}
    </group>
  );
}

export const CAP_MODEL: ModelDefinition = {
  id: 'wear-cap',
  name: '6-Panel Cap',
  nameZh: '六片式棒球帽',
  category: 'apparel',
  tags: ['棒球帽', '帽子', '配件', '街头', '刺绣'],
  blurb: '压低帽檐，把表情留给前片那三厘米的图。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 52,
  slots: [
    { id: 'frontPanel', label: '前片图案', accept: 'both', aspect: 3 / 2, roughness: 0.85 },
    { id: 'sideTag', label: '侧面织唛', accept: 'image', aspect: 1, roughness: 0.8 },
  ],
  params: [
    { key: 'capColor', label: '帽冠颜色', type: 'color', default: '#22232a', group: '配色' },
    { key: 'brimColor', label: '帽檐颜色', type: 'color', default: '#22232a', group: '配色' },
    { key: 'stitchColor', label: '压线颜色', type: 'color', default: '#d8d2c4', group: '配色' },
    { key: 'brimCurve', label: '帽檐弯度', type: 'slider', default: 0.45, min: 0, max: 1, step: 0.01, group: '造型' },
    { key: 'twillRelief', label: '斜纹凹凸', type: 'slider', default: 0.7, min: 0, max: 1.4, step: 0.05, group: '面料' },
    { key: 'stitchSheen', label: '刺绣车线光泽', type: 'slider', default: 0.85, min: 0, max: 1, step: 0.05, group: '面料' },
  ],
  Component: CapComponent,
};
