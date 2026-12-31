/**
 * pack-mailer-box — 飞机盒 / 快递瓦楞盒（S / M / L 三档）
 *
 * 一体成型折盖结构：后沿折痕铰接、前插舌（含内扣舌片与侧耳）、两侧梯形防尘翼。
 * 所有纸板裁切边均贴瓦楞芯纹理，侧面可直接看到瓦楞夹层厚度。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { useDisposable, useDisposableGroup } from './shared/hooks';
import { mixHex, paperMaterial } from './shared/materials';
import { clamp, numParam, strParam } from './shared/params';
import { SlotPlane } from './shared/SlotPlane';
import { getCorrugatedEdgeTexture } from './shared/textures';

const T = 0.28;

const SIZES: Record<string, [number, number, number]> = {
  S: [18, 12, 5],
  M: [24, 16, 7],
  L: [30, 20, 9],
};

const TONES: Record<string, { base: string; fiber: string }> = {
  kraft: { base: '#c09465', fiber: '#8a6238' },
  white: { base: '#f2efe9', fiber: '#cec8bc' },
  black: { base: '#262427', fiber: '#464249' },
};

/** 防尘翼轮廓（局部 Z-Y 平面，前下角 45° 斜切以便插入盒身） */
function buildDustFlapGeometry(W: number, H: number): THREE.ExtrudeGeometry {
  const depth = W - 0.8;
  const h = H - 0.55;
  const chamfer = Math.min(1.2, h * 0.45);
  const s = new THREE.Shape();
  s.moveTo(0.4, 0.05);
  s.lineTo(0.4 + depth, 0.05);
  s.lineTo(0.4 + depth, -h + chamfer);
  s.lineTo(0.4 + depth - chamfer, -h);
  s.lineTo(0.4, -h);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: T,
    bevelEnabled: false,
    curveSegments: 2,
  });
  // shape-X 对应盒身 +Z 方向；旋转后纸板厚度沿 -X（占 [-T, 0]）
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** 前插舌底部的内扣舌片（梯形） */
function buildTuckTongueGeometry(L: number): THREE.ExtrudeGeometry {
  const wTop = L - 1.6;
  const wBot = L - 2.8;
  const h = 0.95;
  const s = new THREE.Shape();
  s.moveTo(-wTop / 2, 0);
  s.lineTo(wTop / 2, 0);
  s.lineTo(wBot / 2, -h);
  s.lineTo(-wBot / 2, -h);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: T * 0.65,
    bevelEnabled: false,
    curveSegments: 2,
  });
  geo.computeVertexNormals();
  return geo;
}

function applyCorrugatedUVs(geo: THREE.BufferGeometry, thicknessAxis: 'x' | 'y' | 'z'): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute, nrm = geo.getAttribute('normal') as THREE.BufferAttribute, uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  if (!uv || !nrm) return geo;
  const ai = { x: 0, y: 1, z: 2 }[thicknessAxis];
  const c = (i: number, a: number) => a === 0 ? pos.getX(i) : a === 1 ? pos.getY(i) : pos.getZ(i);
  const nc = (i: number, a: number) => a === 0 ? nrm.getX(i) : a === 1 ? nrm.getY(i) : nrm.getZ(i);
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(nc(i, ai)) > 0.7) continue;
    let na = 0; if (Math.abs(nc(i, 1)) > Math.abs(nc(i, na))) na = 1; if (Math.abs(nc(i, 2)) > Math.abs(nc(i, na))) na = 2;
    let along = 0; for (let a = 0; a < 3; a++) if (a !== ai && a !== na) along = a;
    uv.setXY(i, c(i, along) / 8, c(i, ai) / T + 0.5);
  }
  uv.needsUpdate = true;
  return geo;
}
function fitWindow(aw: number, ah: number, aspect: number): [number, number] {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : aw / ah;
  let w = aw, h = w / a;
  if (h > ah) { h = ah; w = h * a; }
  return [w, h];
}

export function MailerBox({ params, slots }: ModelRenderProps): JSX.Element {
  const kraftTone = strParam(params, 'kraftTone', 'kraft');
  const sizeKey = strParam(params, 'size', 'M');
  const openLid = clamp(numParam(params, 'openLid', 0), 0, 110);

  const [L, W, H] = SIZES[sizeKey] ?? SIZES.M;
  const tone = TONES[kraftTone] ?? TONES.kraft;
  // 前插舌盖板高度预留 1.15cm 让位，使 0.95cm 内扣舌片插入盒内时底端仍高于地面 0.20cm
  const flapH = H - 1.15;
  const [topW, topH] = fitWindow(L - 0.36, W - 0.36, slots.topPrint?.spec.aspect ?? 1.5);
  const [frontW, frontH] = fitWindow(L - 0.36, flapH - 0.32, slots.frontPrint?.spec.aspect ?? 4.27);
  const [sideW, sideH] = fitWindow(W - 0.36, H - 0.4, slots.sidePrint?.spec.aspect ?? 2.29);

  const baseParts = useDisposableGroup(
    () => ({
      bottom: new THREE.BoxGeometry(L, T, W),
      frontBack: new THREE.BoxGeometry(L, H - T, T),
      sides: new THREE.BoxGeometry(T, H - T, W - T * 2),
      innerLip: new THREE.BoxGeometry(L - T * 2 - 0.04, H - T - 0.16, 0.1),
      crease: new THREE.BoxGeometry(L, 0.045, 0.05),
    }),
    [L, W, H],
  );

  const lidParts = useDisposableGroup(
    () => ({
      panel: new THREE.BoxGeometry(L, T, W + T),
      frontFlap: new THREE.BoxGeometry(L, flapH, T),
      dustFlap: buildDustFlapGeometry(W, H),
      ear: new THREE.BoxGeometry(T * 0.7, Math.min(H - 1.3, flapH - 0.2), 0.9),
    }),
    [L, W, H, flapH],
  );

  for (const g of [baseParts.bottom, baseParts.frontBack, baseParts.sides, lidParts.panel, lidParts.frontFlap]) {
    g.computeBoundingBox();
    const sz = g.boundingBox!.getSize(new THREE.Vector3());
    const axis = sz.x < sz.y && sz.x < sz.z ? 'x' : sz.y < sz.z ? 'y' : 'z';
    applyCorrugatedUVs(g, axis);
  }
  applyCorrugatedUVs(lidParts.dustFlap, 'x');

  const linerMat = useDisposable(
    () => paperMaterial({ color: tone.base, fiberHex: tone.fiber, roughness: 0.9, bumpScale: 0.018 }),
    [tone.base, tone.fiber],
  );

  const edgeMat = useDisposable(() => {
    const mat = paperMaterial({ color: tone.base, roughness: 0.96, grain: false });
    mat.map = getCorrugatedEdgeTexture();
    return mat;
  }, [tone.base]);

  const creaseMat = useDisposable(
    () => paperMaterial({ color: mixHex(tone.base, '#000000', 0.32), roughness: 0.95, grain: false }),
    [tone.base],
  );

  // BoxGeometry 材质组顺序：+X, -X, +Y, -Y, +Z, -Z
  const frontBackMats = [edgeMat, edgeMat, edgeMat, edgeMat, linerMat, linerMat];
  const sideMats = [linerMat, linerMat, edgeMat, edgeMat, edgeMat, edgeMat];
  const bottomMats = [edgeMat, edgeMat, linerMat, linerMat, edgeMat, edgeMat];
  const lidPanelMats = [edgeMat, edgeMat, linerMat, linerMat, edgeMat, edgeMat];

  return (
    <group>
      {/* ── 盒身 ── */}
      <mesh geometry={baseParts.bottom} material={bottomMats} position={[0, T / 2, 0]} castShadow receiveShadow />
      <mesh
        geometry={baseParts.frontBack}
        material={frontBackMats}
        position={[0, T + (H - T) / 2, W / 2 - T / 2]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={baseParts.frontBack}
        material={frontBackMats}
        position={[0, T + (H - T) / 2, -(W / 2 - T / 2)]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={baseParts.sides}
        material={sideMats}
        position={[L / 2 - T / 2, T + (H - T) / 2, 0]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={baseParts.sides}
        material={sideMats}
        position={[-(L / 2 - T / 2), T + (H - T) / 2, 0]}
        castShadow
        receiveShadow
      />
      {/* 前壁内侧双层卷边 */}
      <mesh
        geometry={baseParts.innerLip}
        material={linerMat}
        position={[0, T + (H - T) / 2 - 0.06, W / 2 - T - 0.07]}
        receiveShadow
      />
      {/* 后沿折痕 */}
      <mesh geometry={baseParts.crease} material={creaseMat} position={[0, H - 0.02, -W / 2 + 0.03]} />

      {/* 盒身侧面印刷（开盖时保持不动） */}
      <SlotPlane
        slot={slots.sidePrint}
        width={sideW}
        height={sideH}
        position={[L / 2 + 0.016, H / 2, 0]}
        rotation={[0, Math.PI / 2, 0]}
        fallbackColor={tone.base}
        roughness={0.84}
      />

      {/* ── 一体折盖（以后上沿为轴开合） ── */}
      <group position={[0, H, -W / 2]} rotation={[THREE.MathUtils.degToRad(-openLid), 0, 0]}>
        <mesh
          geometry={lidParts.panel}
          material={lidPanelMats}
          position={[0, T / 2 + 0.012, (W + T) / 2]}
          castShadow
          receiveShadow
        />
        {/* 前插舌盖板 */}
        <mesh
          geometry={lidParts.frontFlap}
          material={frontBackMats}
          position={[0, -flapH / 2, W + T / 2 + 0.035]}
          castShadow
          receiveShadow
        />
        {/* 插舌内扣舌片 */}
        
        {/* 前插舌两侧折耳（贴合侧壁内侧） */}
        <mesh
          geometry={lidParts.ear}
          material={linerMat}
          position={[L / 2 - T - T * 0.35 - 0.025, -flapH / 2, W - T - 0.48]}
          castShadow
        />
        <mesh
          geometry={lidParts.ear}
          material={linerMat}
          position={[-(L / 2 - T - T * 0.35 - 0.025), -flapH / 2, W - T - 0.48]}
          castShadow
        />
        {/* 两侧防尘翼（收入盒身内侧，避免与侧壁共面闪烁） */}
        <mesh
          geometry={lidParts.dustFlap}
          material={[linerMat, edgeMat]}
          position={[L / 2 - T * 1.1, 0, 0]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={lidParts.dustFlap}
          material={[linerMat, edgeMat]}
          position={[-(L / 2 - T * 2.1), 0, 0]}
          castShadow
          receiveShadow
        />

        <SlotPlane
          slot={slots.topPrint}
          width={topW}
          height={topH}
          position={[0, T + 0.028, (W + T) / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          fallbackColor={tone.base}
          roughness={0.84}
        />
        <SlotPlane
          slot={slots.frontPrint}
          width={frontW}
          height={frontH}
          position={[0, -flapH / 2, W + T + 0.086]}
          fallbackColor={tone.base}
          roughness={0.84}
        />
      </group>
    </group>
  );
}

export const mailerBoxModel: ModelDefinition = {
  id: 'pack-mailer-box',
  name: 'Corrugated Mailer Box',
  nameZh: '飞机盒快递瓦楞盒',
  category: 'packaging',
  tags: ['飞机盒', '快递盒', '瓦楞纸', '牛皮纸', '电商包装', '纸箱'],
  blurb: '撕开牛皮纸的纤维气息，飞机盒合上前插舌咔哒一声落定。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 66,
  slots: [
    { id: 'topPrint', label: '盒盖印刷', accept: 'image', aspect: 1.5, roughness: 0.84 },
    { id: 'frontPrint', label: '前插舌印刷', accept: 'image', aspect: 4.27, roughness: 0.84 },
    { id: 'sidePrint', label: '侧面印刷', accept: 'image', aspect: 2.29, roughness: 0.84 },
  ],
  params: [
    {
      key: 'kraftTone',
      label: '纸张色调',
      type: 'select',
      default: 'kraft',
      group: '材质',
      options: [
        { value: 'kraft', label: '原色牛皮' },
        { value: 'white', label: '白卡' },
        { value: 'black', label: '黑卡' },
      ],
    },
    {
      key: 'size',
      label: '盒型尺寸',
      type: 'select',
      default: 'M',
      group: '结构',
      options: [
        { value: 'S', label: 'S（18×12×5cm）' },
        { value: 'M', label: 'M（24×16×7cm）' },
        { value: 'L', label: 'L（30×20×9cm）' },
      ],
    },
    {
      key: 'openLid',
      label: '开盖角度',
      type: 'slider',
      default: 0,
      min: 0,
      max: 110,
      step: 1,
      unit: '°',
      group: '结构',
    },
  ],
  Component: MailerBox,
};
