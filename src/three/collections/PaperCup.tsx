/**
 * pack-paper-cup — 16oz（500ml）外带咖啡纸杯（可带隔热杯套 / 三款杯盖 / 敞口咖啡液面）
 *
 * 结构要点：
 * - 杯身一体旋转厚壁（壁厚 0.18cm）含内凹底托、外锥壁、卷口圆唇、内锥壁与内杯底；
 * - 杯身环绕印刷带位于杯壁外侧 0.018cm（UV 按母线弧长归一化，接缝在背面，aspect 按中高度周长/弧长精确计算）；
 * - 可选隔热纸杯套有真实纸板厚度 0.16cm，内壁与杯身及印刷层均留净空，杯套拥有独立贴图槽位；
 * - 杯盖内裙半径按杯口卷唇实测最大半径动态外放 0.07cm，套在卷唇外侧绝不共面或穿插；
 * - 直饮盖的饮口圈与深色饮口面均高于内凹顶面独立高度并叠加 polygonOffset。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  mixHex,
  paperMaterial,
  plasticMaterial,
  slotSurfaceMaterial,
} from '../packaging/shared/materials';
import { boolParam, readSlot, strParam } from '../packaging/shared/params';
import {
  bandGeometryFromMetrics,
  computeConeBandMetrics,
} from './geometry';
import { useDisposable, useDisposableRecord } from './hooks';
import {
  SLEEVE_Y0,
  SLEEVE_Y1,
  SIP_LID_DECK_Y,
  coffeeLiquidGeometry,
  cupBodyGeometry,
  cupLidGeometry,
  cupRimMaxRadius,
  cupWallRadius,
  sleeveGeometry,
  sleeveOuterRadius,
} from './cupShape';

const WRAP_Y0 = 0.95;
const WRAP_Y1 = 12.35;
const WRAP_OFFSET = 0.018;

const SLEEVE_BAND_Y0 = SLEEVE_Y0 + 0.18;
const SLEEVE_BAND_Y1 = SLEEVE_Y1 - 0.18;
const SLEEVE_BAND_OFFSET = 0.016;

// 纯数值预算槽位物理宽高比（与几何体 UV 使用同一 metrics 来源，严格一致）
const WRAP_METRICS = computeConeBandMetrics(cupWallRadius, WRAP_Y0, WRAP_Y1, WRAP_OFFSET, 32);
const SLEEVE_METRICS = computeConeBandMetrics(
  sleeveOuterRadius,
  SLEEVE_BAND_Y0,
  SLEEVE_BAND_Y1,
  SLEEVE_BAND_OFFSET,
  24,
);

const RIM_MAX_R = cupRimMaxRadius();

type LidKind = 'sip' | 'straw' | 'open';

export function PaperCup({ params, slots }: ModelRenderProps): JSX.Element {
  const paperFinish = strParam(params, 'paperFinish', 'matte');
  const cupColor = strParam(params, 'cupColor', '#f2eee5');
  const lidStyleParam = strParam(params, 'lidStyle', 'sip');
  const lidKind: LidKind =
    lidStyleParam === 'straw' || lidStyleParam === 'open' ? lidStyleParam : 'sip';
  const lidColor = strParam(params, 'lidColor', '#25262a');
  const withSleeve = boolParam(params, 'withSleeve', false);
  const sleeveColor = strParam(params, 'sleeveColor', '#b88e5e');

  const geos = useDisposableRecord(
    () => ({
      body: cupBodyGeometry(112),
      wrap: bandGeometryFromMetrics(WRAP_METRICS, 128),
      sleeve: sleeveGeometry(112),
      sleeveWrap: bandGeometryFromMetrics(SLEEVE_METRICS, 128),
      lid: cupLidGeometry(lidKind === 'straw' ? 'straw' : 'sip', RIM_MAX_R),
      liquid: coffeeLiquidGeometry(),
      spoutRing: new THREE.TorusGeometry(0.95, 0.15, 14, 56).rotateX(Math.PI / 2),
      spoutDisc: new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2),
      ventDisc: new THREE.CircleGeometry(0.13, 24).rotateX(-Math.PI / 2),
    }),
    [lidKind],
  );

  const bodyMat = useDisposable(() => {
    if (paperFinish === 'kraft') {
      return paperMaterial({
        color: cupColor,
        fiberHex: mixHex(cupColor, '#5a3d22', 0.55),
        roughness: 0.9,
        bumpScale: 0.02,
      });
    }
    if (paperFinish === 'coated') {
      return plasticMaterial({ color: cupColor, roughness: 0.4, clearcoat: 0.35 });
    }
    return paperMaterial({ color: cupColor, roughness: 0.82, bumpScale: 0.012 });
  }, [paperFinish, cupColor]);

  const bodyRoughness = paperFinish === 'coated' ? 0.4 : paperFinish === 'kraft' ? 0.88 : 0.78;

  const wrapView = readSlot(slots, 'wrap');
  const wrapMat = useDisposable(
    () =>
      slotSurfaceMaterial({
        texture: wrapView.texture,
        roughness: paperFinish === 'coated' ? 0.42 : wrapView.roughness,
        fallbackRoughness: bodyRoughness,
        metalness: 0,
        clearcoat: paperFinish === 'coated' ? 0.32 : 0.05,
        opacity: wrapView.opacity,
        fallbackColor: cupColor,
        polygonOffset: true,
      }),
    [
      wrapView.texture,
      wrapView.roughness,
      wrapView.opacity,
      paperFinish,
      cupColor,
      bodyRoughness,
    ],
  );

  const sleeveMat = useDisposable(
    () =>
      paperMaterial({
        color: sleeveColor,
        fiberHex: mixHex(sleeveColor, '#5a3d22', 0.45),
        roughness: 0.88,
        bumpScale: 0.02,
      }),
    [sleeveColor],
  );

  const sleeveView = readSlot(slots, 'sleeve');
  const sleeveWrapMat = useDisposable(
    () =>
      slotSurfaceMaterial({
        texture: sleeveView.texture,
        roughness: 0.78,
        fallbackRoughness: 0.86,
        metalness: 0,
        clearcoat: 0.04,
        opacity: sleeveView.opacity,
        fallbackColor: sleeveColor,
        polygonOffset: true,
      }),
    [sleeveView.texture, sleeveView.opacity, sleeveColor],
  );

  const lidMat = useDisposable(
    () => plasticMaterial({ color: lidColor, roughness: 0.36, clearcoat: 0.22 }),
    [lidColor],
  );

  const darkHoleMat = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#120e0b',
        roughness: 0.72,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    [],
  );

  const coffeeMat = useDisposable(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#2b170c',
        roughness: 0.14,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.25,
      }),
    [],
  );

  return (
    <group>
      {/* 双层厚壁纸杯本体（底足环位于局部 y = 0，外径 Ø8.92cm 卷唇，总高 13.38cm） */}
      <mesh geometry={geos.body} material={bodyMat} castShadow receiveShadow />
      {/* 杯身环绕印刷层（径向外扩 0.018cm，母线弧长 UV） */}
      <mesh geometry={geos.wrap} material={wrapMat} receiveShadow renderOrder={1} />

      {/* 可选隔热纸杯套（独立纸板层厚 0.16cm + 独立杯套贴图槽位） */}
      {withSleeve && (
        <>
          <mesh geometry={geos.sleeve} material={sleeveMat} castShadow receiveShadow />
          <mesh
            geometry={geos.sleeveWrap}
            material={sleeveWrapMat}
            receiveShadow
            renderOrder={2}
          />
        </>
      )}

      {/* 杯盖（sip / straw） */}
      {lidKind !== 'open' && (
        <>
          <mesh geometry={geos.lid} material={lidMat} castShadow receiveShadow />
          {lidKind === 'sip' && (
            <>
              {/* 直饮口凸唇圈（底部嵌入内凹顶面 0.09cm）与深色饮口面 */}
              <mesh
                geometry={geos.spoutRing}
                material={lidMat}
                position={[0, SIP_LID_DECK_Y + 0.06, 2.05]}
                scale={[1.5, 1, 0.95]}
                castShadow
              />
              <mesh
                geometry={geos.spoutDisc}
                material={darkHoleMat}
                position={[0, SIP_LID_DECK_Y + 0.022, 2.05]}
                scale={[1.26, 1, 0.82]}
                renderOrder={3}
              />
              {/* 背面排气微孔 */}
              <mesh
                geometry={geos.ventDisc}
                material={darkHoleMat}
                position={[0, SIP_LID_DECK_Y + 0.02, -2.45]}
                renderOrder={3}
              />
            </>
          )}
        </>
      )}

      {/* 无盖时杯内咖啡液面 */}
      {lidKind === 'open' && <mesh geometry={geos.liquid} material={coffeeMat} />}
    </group>
  );
}

export const PAPER_CUP_MODEL: ModelDefinition = {
  id: 'pack-paper-cup',
  name: 'Takeaway Paper Coffee Cup 16oz',
  nameZh: '外带咖啡纸杯',
  category: 'packaging',
  tags: ['纸杯', '咖啡杯', '外带杯', '热饮杯', '杯套', '杯盖', '咖啡', '饮品包装', '16oz'],
  blurb: '卷口厚壁纸杯配上直饮防漏盖与可拆换的牛皮杯套，端出一杯刚出店的拿铁。',
  defaultTransform: {
    position: [0, 0.03, 0],
    rotation: [0, -14, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 42,
  slots: [
    { id: 'wrap', label: '杯身环绕', accept: 'image', aspect: WRAP_METRICS.aspect, roughness: 0.62 },
    { id: 'sleeve', label: '杯套环绕', accept: 'image', aspect: SLEEVE_METRICS.aspect, roughness: 0.78 },
  ],
  params: [
    {
      key: 'paperFinish',
      label: '纸杯质感',
      type: 'select',
      default: 'matte',
      group: '杯身',
      options: [
        { value: 'matte', label: '哑光原纸' },
        { value: 'coated', label: '柔光覆膜' },
        { value: 'kraft', label: '牛皮原浆纤维' },
      ],
    },
    { key: 'cupColor', label: '杯身底色', type: 'color', default: '#f2eee5', group: '杯身' },
    {
      key: 'lidStyle',
      label: '杯盖款式',
      type: 'select',
      default: 'sip',
      group: '杯盖',
      options: [
        { value: 'sip', label: '直饮防漏盖' },
        { value: 'straw', label: '吸管平盖' },
        { value: 'open', label: '无盖（可见咖啡液面）' },
      ],
    },
    { key: 'lidColor', label: '杯盖颜色', type: 'color', default: '#25262a', group: '杯盖' },
    { key: 'withSleeve', label: '隔热杯套', type: 'toggle', default: false, group: '杯套' },
    { key: 'sleeveColor', label: '杯套底色', type: 'color', default: '#b88e5e', group: '杯套' },
  ],
  Component: PaperCup,
};
