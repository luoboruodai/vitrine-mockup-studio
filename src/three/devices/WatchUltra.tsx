/**
 * device-watch-ultra — 49mm 运动手表
 * 钛金属方圆表壳 + 橙圈数码表冠 + 行动按钮 + TubeGeometry 海洋/回环/皮革表带
 */

import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  SCREEN_LAYER_GAP,
  ScreenPlane,
  colorParam,
  createPillGeometry,
  createSlabGeometry,
  numParam,
  slotRoughness,
  slotTexture,
  strParam,
  useDisposable,
  useDisposableList,
  usePhysicalMaterial,
  usePreset,
  useStandardMaterial,
} from './shared';

const CASE_W = 4.4;
const CASE_H = 4.9;
const CASE_D = 1.4;

const FACE_W = 3.65;
const FACE_H = FACE_W * 1.2; // 4.38 cm，精确 1:1.2
const FACE_R = 0.95;

const CRYSTAL_D = 0.08;
const CRYSTAL_FRONT_Z = CASE_D / 2 + 0.045;
const FACE_SCREEN_Z = CRYSTAL_FRONT_Z + SCREEN_LAYER_GAP;

const ORANGE = '#ff5a1f';

const CASE_COLORS: Record<string, string> = {
  'titanium-natural': '#a69f94',
  'space-black': '#2c2d32',
  'desert-titanium': '#c2a88d',
};

/** 表带闭环曲线（YZ 平面绕腕，穿过上下表耳） */
function buildBandCurve(): THREE.CatmullRomCurve3 {
  const pts = [
    new THREE.Vector3(0, 6.95, 1.05), // 上表耳
    new THREE.Vector3(0, 8.02, 0.05),
    new THREE.Vector3(0, 7.85, -1.55),
    new THREE.Vector3(0, 6.1, -2.85),
    new THREE.Vector3(0, 3.55, -3.05),
    new THREE.Vector3(0, 1.25, -2.15),
    new THREE.Vector3(0, 0.22, -0.65), // 接近地面最低点
    new THREE.Vector3(0, 0.72, 0.68),
    new THREE.Vector3(0, 2.35, 1.05), // 下表耳
  ];
  return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
}

function WatchUltraComponent({ params, slots }: ModelRenderProps): React.JSX.Element {
  const caseColor = colorParam(params, 'caseColor', CASE_COLORS, 'titanium-natural');
  const rawBand = params['bandColor'];
  const bandColor = typeof rawBand === 'string' && rawBand.length > 0 ? rawBand : '#e86a2c';
  const bandStyle = strParam(params, 'bandStyle', 'ocean');
  const screenBrightness = numParam(params, 'screenBrightness', 1.1, 0, 2);

  const faceTex = slotTexture(slots, 'face');
  const faceRough = slotRoughness(slots, 'face', 0.1);

  const caseMat = usePreset('titanium', {
    color: caseColor,
    roughness: 0.3,
    metalness: 0.92,
  });
  const orangeMat = usePhysicalMaterial(
    {
      color: ORANGE,
      roughness: 0.28,
      metalness: 0.15,
      clearcoat: 0.8,
      emissive: new THREE.Color(ORANGE),
      emissiveIntensity: 0.12,
    },
    [],
  );
  const crystalMat = usePhysicalMaterial(
    {
      color: '#050608',
      roughness: 0.04,
      metalness: 0.06,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
    },
    [],
  );
  const darkMat = useStandardMaterial({ color: '#0b0b0e', roughness: 0.65, metalness: 0.2 }, []);

  // 表带材质：回环用 S02 fabric（自带织物法线/凹凸），皮革用 leather（自带皮纹），海洋用氟橡胶 matte-plastic + 几何加强筋
  const bandPreset =
    bandStyle === 'leather' ? 'leather' : bandStyle === 'loop' ? 'fabric' : 'matte-plastic';
  const bandMat = usePreset(bandPreset, {
    color: bandColor,
    roughness: bandStyle === 'leather' ? 0.48 : bandStyle === 'loop' ? 0.86 : 0.56,
    metalness: 0.02,
    sheen: bandStyle === 'loop' ? 0.65 : 0.12,
  });

  // 表带曲线 + TubeGeometry（拉伸为宽扁表带并重算法线）
  const bandData = useMemo(() => {
    const curve = buildBandCurve();
    const tube = new THREE.TubeGeometry(curve, 84, 0.16, 14, true);
    tube.scale(7.4, 1.0, 1.35);
    tube.computeVertexNormals();
    tube.computeBoundingBox();
    const minY = tube.boundingBox ? tube.boundingBox.min.y : 0;
    return { curve, tube, minY };
  }, []);

  // 卸载时释放表带几何
  useDisposable(() => bandData.tube, [bandData]);

  // 海洋表带横向加强筋与表带孔采样点
  const ribCount = bandStyle === 'ocean' ? 30 : 0;
  const ribMeshRef = useRef<THREE.InstancedMesh>(null);
  // 单条加强筋仅 108 三角面（宽沿 X、厚沿 Y=切线、高沿 Z=法线）
  const ribGeom = useDisposable(() => new RoundedBoxGeometry(2.42, 0.07, 0.44, 1, 0.025), []);

  useLayoutEffect(() => {
    const mesh = ribMeshRef.current;
    if (!mesh || ribCount === 0) return;
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(1, 0, 0); // 表带宽度方向为 X
    for (let i = 0; i < ribCount; i++) {
      // 避开上下表耳（t 在 0.08..0.92 之间）
      const t = 0.08 + (i / (ribCount - 1)) * 0.84;
      const pos = bandData.curve.getPointAt(t);
      const tangent = bandData.curve.getTangentAt(t).normalize();
      const normal = new THREE.Vector3().crossVectors(up, tangent).normalize();
      const basis = new THREE.Matrix4().makeBasis(up, tangent, normal);
      dummy.position.copy(pos);
      dummy.quaternion.setFromRotationMatrix(basis);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [bandData, ribCount]);

  // 表带孔（海洋款为椭圆孔，皮革/回环为圆孔），沿表带后下弧排布
  const holePlacements = useMemo(() => {
    const count = bandStyle === 'ocean' ? 6 : 5;
    const items: { pos: THREE.Vector3; quat: THREE.Quaternion }[] = [];
    const up = new THREE.Vector3(1, 0, 0);
    const wristCenter = new THREE.Vector3(0, 4.2, -0.9);
    // 圆孔圆柱体默认轴向为 +Y，需预乘 R_x(+90°) 将其对齐到法线方向（basis 的局部 Z）
    const cylAlign = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      Math.PI / 2,
    );
    for (let i = 0; i < count; i++) {
      const t = 0.42 + i * 0.036;
      const pos = bandData.curve.getPointAt(t);
      const tangent = bandData.curve.getTangentAt(t).normalize();
      const normal = new THREE.Vector3().crossVectors(up, tangent).normalize();
      if (normal.dot(pos.clone().sub(wristCenter)) < 0) normal.negate();
      pos.addScaledVector(normal, 0.18);
      const basis = new THREE.Matrix4().makeBasis(up, tangent, normal);
      const quat = new THREE.Quaternion().setFromRotationMatrix(basis);
      if (bandStyle !== 'ocean') quat.multiply(cylAlign);
      items.push({ pos, quat });
    }
    return items;
  }, [bandData, bandStyle]);

  const holeGeom = useDisposable(
    () =>
      bandStyle === 'ocean'
        ? createPillGeometry(0.92, 0.26, 0.12, 0.02, 8)
        : new THREE.CylinderGeometry(0.13, 0.13, 0.12, 14),
    [bandStyle],
  );

  // 表壳与按键几何
  const caseGeom = useDisposable(
    () => createSlabGeometry(CASE_W, CASE_H, CASE_D, 1.25, 0.22, 18, 3),
    [],
  );
  const bezelLipGeom = useDisposable(
    () => createSlabGeometry(4.22, 4.72, 0.16, 1.12, 0.04, 16, 2),
    [],
  );
  const crystalGeom = useDisposable(
    () => createSlabGeometry(3.92, 4.56, CRYSTAL_D, 1.02, 0.015, 16, 1),
    [],
  );
  const lugGeom = useDisposable(() => createSlabGeometry(2.55, 0.55, 0.72, 0.16, 0.04, 10, 2), []);

  const sideGeoms = useDisposableList(
    () => [
      createSlabGeometry(0.46, 1.68, 0.88, 0.18, 0.05, 10, 2), // 0: 表冠护肩
      new THREE.CylinderGeometry(0.42, 0.42, 0.38, 28, 1), // 1: 数码表冠
      new THREE.TorusGeometry(0.28, 0.048, 8, 24), // 2: 表冠橙圈
      createPillGeometry(0.3, 1.1, 0.22, 0.03, 8), // 3: 右侧边键
      createSlabGeometry(0.18, 1.28, 0.7, 0.12, 0.02, 8, 1), // 4: 行动按钮凹槽
      createPillGeometry(0.44, 0.96, 0.24, 0.04, 10), // 5: 橙色行动按钮
      createPillGeometry(0.14, 0.62, 0.06, 0.01, 6), // 6: 扬声器槽
      createSlabGeometry(1.6, 0.65, 0.28, 0.12, 0.04, 10, 2), // 7: 表带扣
    ],
    [],
  );

  // 让表带最低点精确贴合地面 y = 0
  const liftY = -bandData.minY;

  return (
    <group position={[0, liftY, 0]}>
      {/* 闭环表带（TubeGeometry 沿曲线） */}
      <mesh geometry={bandData.tube} material={bandMat} castShadow receiveShadow />

      {/* 海洋表带横向管状筋 */}
      {ribCount > 0 && (
        <instancedMesh
          ref={ribMeshRef}
          args={[ribGeom, bandMat, ribCount]}
          castShadow
          receiveShadow
        />
      )}

      {/* 表带调节孔 */}
      {holePlacements.map((h, idx) => (
        <mesh
          key={idx}
          geometry={holeGeom}
          material={darkMat}
          position={[h.pos.x, h.pos.y, h.pos.z]}
          quaternion={h.quat}
        />
      ))}

      {/* 表背钛金属表扣 */}
      <mesh
        geometry={sideGeoms[7]}
        material={caseMat}
        position={[0, 3.7, -3.25]}
        castShadow
      />

      {/* 49mm 钛金属表壳主体 */}
      <group position={[0, 4.65, 1.25]}>
        {/* 上下表耳 */}
        <mesh
          geometry={lugGeom}
          material={caseMat}
          position={[0, CASE_H / 2 + 0.08, -0.15]}
          castShadow
        />
        <mesh
          geometry={lugGeom}
          material={caseMat}
          position={[0, -(CASE_H / 2 + 0.08), -0.15]}
          castShadow
        />

        {/* 方圆钛金属表壳 */}
        <mesh geometry={caseGeom} material={caseMat} castShadow receiveShadow />

        {/* 隆起保护唇边 + 平面蓝宝石表镜 */}
        <mesh
          geometry={bezelLipGeom}
          material={caseMat}
          position={[0, 0, CASE_D / 2 - 0.06]}
          castShadow
        />
        <mesh
          geometry={crystalGeom}
          material={crystalMat}
          position={[0, 0, CRYSTAL_FRONT_Z - CRYSTAL_D / 2]}
        />

        {/* 表盘屏幕（1:1.2，独立 mesh，+Z 法线，0..1 UV） */}
        <ScreenPlane
          width={FACE_W}
          height={FACE_H}
          radius={FACE_R}
          texture={faceTex}
          slot={slots.face}
          brightness={screenBrightness}
          roughness={faceRough}
          position={[0, 0, FACE_SCREEN_Z]}
        />

        {/* 右侧：表冠护肩 + 数码表冠（橙圈）+ 侧边按钮 */}
        <mesh
          geometry={sideGeoms[0]}
          material={caseMat}
          position={[CASE_W / 2 + 0.06, 0.22, 0]}
          castShadow
        />
        <mesh
          geometry={sideGeoms[1]}
          material={caseMat}
          rotation={[0, 0, Math.PI / 2]}
          position={[CASE_W / 2 + 0.34, 0.48, 0.08]}
          castShadow
        />
        <mesh
          geometry={sideGeoms[2]}
          material={orangeMat}
          rotation={[0, Math.PI / 2, 0]}
          position={[CASE_W / 2 + 0.535, 0.48, 0.08]}
        />
        <mesh
          geometry={sideGeoms[3]}
          material={caseMat}
          rotation={[0, Math.PI / 2, 0]}
          position={[CASE_W / 2 + 0.04, -0.68, 0.05]}
          castShadow
        />

        {/* 左侧：国际橙行动按钮 + 双扬声器槽 */}
        <mesh
          geometry={sideGeoms[4]}
          material={darkMat}
          rotation={[0, Math.PI / 2, 0]}
          position={[-CASE_W / 2 - 0.01, 0.22, 0.04]}
        />
        <mesh
          geometry={sideGeoms[5]}
          material={orangeMat}
          rotation={[0, Math.PI / 2, 0]}
          position={[-CASE_W / 2 - 0.05, 0.22, 0.04]}
          castShadow
        />
        <mesh
          geometry={sideGeoms[6]}
          material={darkMat}
          rotation={[0, Math.PI / 2, 0]}
          position={[-CASE_W / 2 - 0.005, 1.35, 0]}
        />
        <mesh
          geometry={sideGeoms[6]}
          material={darkMat}
          rotation={[0, Math.PI / 2, 0]}
          position={[-CASE_W / 2 - 0.005, -1.15, 0]}
        />
      </group>
    </group>
  );
}

export const WATCH_ULTRA_MODEL: ModelDefinition = {
  id: 'device-watch-ultra',
  name: 'Watch Ultra 49',
  nameZh: '49mm 运动手表',
  category: 'device',
  tags: ['手表', 'Apple Watch', '钛金属', '海洋表带', '穿戴'],
  blurb: '钛壳裹着一圈国际橙，把潮汐与心跳戴在手腕上。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -25, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 20,
  slots: [
    {
      id: 'face',
      label: '表盘',
      accept: 'both',
      aspect: 1 / 1.2,
      emissive: true,
      roughness: 0.1,
    },
  ],
  params: [
    {
      key: 'caseColor',
      label: '表壳配色',
      type: 'select',
      default: 'titanium-natural',
      group: '外观',
      options: [
        { value: 'titanium-natural', label: '钛原色' },
        { value: 'space-black', label: '深空黑' },
        { value: 'desert-titanium', label: '沙漠钛' },
      ],
    },
    {
      key: 'bandColor',
      label: '表带颜色',
      type: 'color',
      default: '#e86a2c',
      group: '外观',
    },
    {
      key: 'bandStyle',
      label: '表带款式',
      type: 'select',
      default: 'ocean',
      group: '结构',
      options: [
        { value: 'ocean', label: '海洋' },
        { value: 'loop', label: '回环' },
        { value: 'leather', label: '皮革' },
      ],
    },
    {
      key: 'screenBrightness',
      label: '表盘亮度',
      type: 'slider',
      default: 1.1,
      min: 0,
      max: 2,
      step: 0.05,
      group: '屏幕',
    },
  ],
  Component: WatchUltraComponent,
};
