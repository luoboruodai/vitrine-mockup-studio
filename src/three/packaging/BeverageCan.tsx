/**
 * pack-beverage-can — 330ml 精酿易拉罐（直径 6.6cm × 高 11.5cm）
 *
 * 两片罐结构：底部内凹 dome + 立足环（裸铝）、罐身与收口颈（全包印刷）、
 * 卷边盖 + 沉槽 + 拉环与刻痕（独立金属工艺）。
 */

import { useMemo, type JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { useDisposable } from './shared/hooks';
import { metalMaterial, mixHex, slotSurfaceMaterial } from './shared/materials';
import { boolParam, clamp, lerp, numParam, readSlot, strParam } from './shared/params';
import { Profile, latheBandGeometry, latheGeometry } from './shared/profile';
import { getCondensationMaps } from './shared/textures';

const CAN_R = 3.3;

/** 罐底内凹 dome + 立足环（裸铝） */
function buildBottomProfile(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 1.02)
    .splineTo(
      [
        [0.78, 0.98],
        [1.46, 0.72],
        [1.88, 0.24],
        [2.04, 0.0],
      ],
      20,
    )
    .quadTo(2.5, 0.0, 2.58, 0.24, 10)
    .cubicTo(2.74, 0.62, 2.94, 0.84, 3.06, 1.02, 14)
    .points();
}

/** 罐身（含下部收腰与顶部收口颈） */
function buildBodyProfile(): THREE.Vector2[] {
  return new Profile()
    .moveTo(3.06, 1.02)
    .cubicTo(3.22, 1.28, CAN_R, 1.48, CAN_R, 1.72, 14)
    .lineTo(CAN_R, 9.28)
    .cubicTo(CAN_R, 9.96, 2.98, 10.48, 2.62, 10.72, 20)
    .lineTo(2.62, 11.02)
    .points();
}

/** 卷边盖（double seam）+ 环形沉槽 + 盖面 */
function buildLidProfile(): THREE.Vector2[] {
  return new Profile()
    .moveTo(2.58, 10.98)
    .lineTo(2.76, 11.12)
    .quadTo(2.83, 11.24, 2.77, 11.4, 8)
    .quadTo(2.72, 11.5, 2.62, 11.48, 8)
    .quadTo(2.52, 11.45, 2.5, 11.32, 6)
    .lineTo(2.44, 11.1)
    .quadTo(2.4, 11.02, 2.3, 11.04, 6)
    .lineTo(2.22, 11.2)
    .splineTo(
      [
        [1.5, 11.24],
        [0.75, 11.25],
        [0, 11.25],
      ],
      12,
    )
    .points();
}

/** 拉环：外轮廓 + 指环孔 + 铆钉孔 */
function buildTabGeometry(): THREE.ExtrudeGeometry {
  const w = 1.42;
  const h = 2.5;
  const r = 0.62;
  const hw = w / 2;
  const hh = h / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const finger = new THREE.Path();
  finger.absellipse(0, 0.5, 0.44, 0.52, 0, Math.PI * 2, true, 0);
  s.holes.push(finger);
  const rivetHole = new THREE.Path();
  rivetHole.absellipse(0, -0.78, 0.19, 0.22, 0, Math.PI * 2, true, 0);
  s.holes.push(rivetHole);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function BeverageCan({ params, slots }: ModelRenderProps): JSX.Element {
  const lidFinish = strParam(params, 'lidFinish', 'silver');
  const condensation = clamp(numParam(params, 'condensation', 0.45), 0, 1);
  const showTab = boolParam(params, 'showTab', true);
  const canColor = strParam(params, 'canColor', '#c8ccd2');

  const wrap = readSlot(slots.wrap ? { s: slots.wrap } : {}, 's');
  const bodyProfile = useMemo(() => buildBodyProfile(), []);

  const bottomGeo = useDisposable(() => latheGeometry(buildBottomProfile(), 64), []);
  const bodyGeo = useDisposable(() => latheGeometry(bodyProfile, 64), [bodyProfile]);
  const lidGeo = useDisposable(() => latheGeometry(buildLidProfile(), 64), []);
  const wrapGeo = useDisposable(
    () => latheBandGeometry(bodyProfile, 1.55, 10.18, Math.PI * 2, 0.012, 96, 36),
    [bodyProfile],
  );
  const tabGeo = useDisposable(() => buildTabGeometry(), []);
  const rivetGeo = useDisposable(() => new THREE.CylinderGeometry(0.17, 0.19, 0.09, 24), []);
  const scoreGeo = useDisposable(() => new THREE.TorusGeometry(0.86, 0.022, 8, 64), []);

  const bareAluminum = useDisposable(
    () => metalMaterial({ color: '#d5d9de', roughness: 0.26, anisotropy: 0.5 }),
    [],
  );

  const lidMat = useDisposable(() => {
    switch (lidFinish) {
      case 'black':
        return metalMaterial({ color: '#1c1d20', roughness: 0.3, metalness: 0.85, clearcoat: 0.35 });
      case 'gold':
        return metalMaterial({ color: '#dfb96f', roughness: 0.2, anisotropy: 0.45 });
      case 'silver':
      default:
        return metalMaterial({ color: '#dce0e5', roughness: 0.22, anisotropy: 0.5 });
    }
  }, [lidFinish]);

  const scoreMat = useDisposable(
    () => metalMaterial({ color: mixHex('#9aa0a8', '#000000', 0.35), roughness: 0.45 }),
    [],
  );

  const wet = condensation > 0.01;
  const condensationMaps = wet ? getCondensationMaps(512) : null;

  const bodyMat = useDisposable(() => {
    const mat = metalMaterial({ color: canColor, roughness: 0.34, metalness: 0.75, clearcoat: 0.3 });
    if (condensationMaps) {
      mat.normalMap = condensationMaps.normalMap;
      mat.normalScale = new THREE.Vector2(0.3 + condensation * 0.9, 0.3 + condensation * 0.9);
      mat.roughnessMap = condensationMaps.roughnessMap;
      mat.roughness = lerp(0.34, 0.9, condensation);
      mat.clearcoat = condensation * 0.6;
      mat.clearcoatRoughness = 0.06;
    }
    return mat;
  }, [canColor, condensationMaps, condensation]);

  const wrapMat = useDisposable(() => {
    const mat = slotSurfaceMaterial({
      texture: wrap.texture,
      roughness: wet ? lerp(wrap.roughness, 0.92, condensation) : wrap.roughness,
      metalness: wrap.texture ? 0.18 : 0.72,
      clearcoat: wet ? 0.25 + condensation * 0.55 : 0.35,
      emissive: wrap.emissive,
      opacity: wrap.opacity,
      fallbackColor: canColor,
      fallbackRoughness: 0.32,
      normalMap: condensationMaps?.normalMap ?? null,
      normalScale: 0.3 + condensation * 1.0,
      roughnessMap: condensationMaps?.roughnessMap ?? null,
    });
    if (wet) mat.clearcoatRoughness = 0.06;
    return mat;
  }, [
    wrap.texture,
    wrap.roughness,
    wrap.emissive,
    wrap.opacity,
    canColor,
    condensationMaps,
    condensation,
    wet,
  ]);

  return (
    <group>
      {/* 底部内凹 dome（裸铝） */}
      <mesh geometry={bottomGeo} material={bareAluminum} castShadow receiveShadow />
      {/* 罐身与收口颈 */}
      <mesh geometry={bodyGeo} material={bodyMat} castShadow receiveShadow />
      {/* 全包印刷（aspect 2.4:1，接缝在背面） */}
      <mesh geometry={wrapGeo} material={wrapMat} receiveShadow />
      {/* 卷边盖 + 沉槽 */}
      <mesh geometry={lidGeo} material={lidMat} castShadow receiveShadow />
      {/* 开口刻痕 */}
      <mesh
        geometry={scoreGeo}
        material={scoreMat}
        position={[0, 11.245, 1.02]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[1, 1.14, 1]}
      />
      {/* 拉环与铆钉（尾部指环微微翘起） */}
      {showTab && (
        <group position={[0, 11.26, -0.35]} rotation={[0.055, 0, 0]}>
          <mesh geometry={tabGeo} material={lidMat} castShadow receiveShadow />
          <mesh geometry={rivetGeo} material={lidMat} position={[0, 0.02, 0.78]} castShadow />
        </group>
      )}
    </group>
  );
}

export const beverageCanModel: ModelDefinition = {
  id: 'pack-beverage-can',
  name: 'Craft Beverage Can 330ml',
  nameZh: '330ml 精酿易拉罐',
  category: 'packaging',
  tags: ['易拉罐', '精酿', '啤酒', '气泡水', '饮料', '金属'],
  blurb: '罐壁挂满细密冷凝水珠，拉开拉环前那一秒的期待。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 32,
  slots: [{ id: 'wrap', label: '全包罐身', accept: 'image', aspect: 2.4, roughness: 0.34 }],
  params: [
    { key: 'canColor', label: '罐身底色', type: 'color', default: '#c8ccd2', group: '罐身' },
    {
      key: 'lidFinish',
      label: '罐盖工艺',
      type: 'select',
      default: 'silver',
      group: '罐盖',
      options: [
        { value: 'silver', label: '银' },
        { value: 'black', label: '黑' },
        { value: 'gold', label: '金' },
      ],
    },
    { key: 'showTab', label: '显示拉环', type: 'toggle', default: true, group: '罐盖' },
    {
      key: 'condensation',
      label: '冷凝水珠',
      type: 'slider',
      default: 0.45,
      min: 0,
      max: 1,
      step: 0.05,
      group: '氛围',
    },
  ],
  Component: BeverageCan,
};
