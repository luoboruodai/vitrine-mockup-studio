/**
 * pack-coffee-pouch — 八边封方底自立咖啡袋（500g 精品咖啡规格）
 *
 * 与既有 pack-pouch-bag（枕形自立袋）差异：扁平方底站立、超椭圆方正截面、四道圆角竖折、
 * 顶部收成平直热封上封鳍（独立竖向压齿法线），可配铁线封条 / 自封骨条 / 纯热封。
 * 正背独立曲面贴图槽位：物理弦宽 10.5 × 高 15cm（aspect 0.7 精确），沿法线外推 0.022/0.036cm
 * 叠加 polygonOffset，支持「不干胶底纸边」与「袋身直印」两种工艺，绝不共面闪烁。
 */

import { useMemo, type JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps, Vec3 } from '@/types/scene';
import {
  metalMaterial,
  mixHex,
  paperMaterial,
  plasticMaterial,
  slotSurfaceMaterial,
  type SlotSurfaceOptions,
} from '../packaging/shared/materials';
import { boolParam, clamp, numParam, readSlot, strParam } from '../packaging/shared/params';
import { getCrinkleNormalTexture, getRoundedRectAlpha } from '../packaging/shared/textures';
import { roundedSlabGeometry } from './geometry';
import { useDisposable, useDisposableRecord } from './hooks';
import {
  POUCH_CARD_H,
  POUCH_CARD_W,
  POUCH_FIN_CENTER_Y,
  POUCH_FIN_H,
  POUCH_FIN_HALF_T,
  POUCH_FIN_HALF_W,
  POUCH_PATCH_CENTER_Y,
  POUCH_PATCH_H,
  POUCH_PATCH_W,
  POUCH_PATCH_Y0,
  pouchBodyGeometry,
  pouchBottomGeometry,
  pouchPatchGeometry,
  pouchValveFrame,
  pouchValveGeometry,
} from './pouchShape';
import { getHeatSealNormalTexture } from './textures';

type BagFinishKind = 'kraft' | 'matte' | 'foil' | 'soft';

function buildBagMaterial(kind: BagFinishKind, color: string, isFin: boolean): THREE.MeshPhysicalMaterial {
  let mat: THREE.MeshPhysicalMaterial;
  switch (kind) {
    case 'matte':
      mat = plasticMaterial({ color, roughness: 0.56, clearcoat: 0.12, sheen: 0.25 });
      break;
    case 'soft':
      mat = plasticMaterial({ color, roughness: 0.68, clearcoat: 0.03, sheen: 0.48 });
      break;
    case 'foil':
      mat = metalMaterial({ color, roughness: 0.28, metalness: isFin ? 0.78 : 0.88, clearcoat: 0.3 });
      break;
    case 'kraft':
    default:
      mat = paperMaterial({
        color,
        fiberHex: mixHex(color, '#3d2812', 0.5),
        roughness: 0.88,
        bumpScale: isFin ? 0.008 : 0.018,
      });
      break;
  }
  if (isFin) {
    mat.normalMap = getHeatSealNormalTexture();
    mat.normalScale = new THREE.Vector2(0.42, 0.42);
  } else if (kind === 'foil') {
    mat.normalMap = getCrinkleNormalTexture();
    mat.normalScale = new THREE.Vector2(0.3, 0.3);
  }
  return mat;
}

export function CoffeePouch({ params, slots }: ModelRenderProps): JSX.Element {
  const kind = strParam(params, 'bagMaterial', 'kraft') as BagFinishKind;
  const bagMaterial: BagFinishKind =
    kind === 'kraft' || kind === 'matte' || kind === 'foil' || kind === 'soft' ? kind : 'kraft';
  const bagColor = strParam(params, 'bagColor', '#c49a6c');
  const fullness = clamp(numParam(params, 'fullness', 0.65), 0, 1);
  const labelStyle = strParam(params, 'labelStyle', 'sticker');
  const isSticker = labelStyle !== 'print';
  const closure = strParam(params, 'closure', 'tin');
  const withValve = boolParam(params, 'withValve', true);

  const geos = useDisposableRecord(
    () => ({
      body: pouchBodyGeometry(fullness),
      bottom: pouchBottomGeometry(fullness),
      frontArt: pouchPatchGeometry(
        'front',
        POUCH_PATCH_W,
        POUCH_PATCH_H,
        POUCH_PATCH_Y0,
        fullness,
        isSticker ? 0.036 : 0.022,
      ),
      backArt: pouchPatchGeometry(
        'back',
        POUCH_PATCH_W,
        POUCH_PATCH_H,
        POUCH_PATCH_Y0,
        fullness,
        isSticker ? 0.036 : 0.022,
      ),
      frontCard: pouchPatchGeometry(
        'front',
        POUCH_CARD_W,
        POUCH_CARD_H,
        POUCH_PATCH_CENTER_Y - POUCH_CARD_H * 0.5,
        fullness,
        0.016,
      ),
      backCard: pouchPatchGeometry(
        'back',
        POUCH_CARD_W,
        POUCH_CARD_H,
        POUCH_PATCH_CENTER_Y - POUCH_CARD_H * 0.5,
        fullness,
        0.016,
      ),
    }),
    [fullness, isSticker],
  );

  const finGeo = useDisposable(
    () =>
      roundedSlabGeometry(
        POUCH_FIN_HALF_W * 2,
        POUCH_FIN_H,
        0.12,
        POUCH_FIN_HALF_T * 2,
        0.05,
      ),
    [],
  );
  const valveGeo = useDisposable(() => pouchValveGeometry(), []);
  const stripGeo = useDisposable(() => roundedSlabGeometry(11.2, 0.95, 0.14, 0.12, 0.025), []);
  const wireGeo = useDisposable(
    () => new THREE.CylinderGeometry(0.045, 0.045, 10.7, 16).rotateZ(Math.PI / 2),
    [],
  );
  const zipGeo = useDisposable(
    () => new THREE.CylinderGeometry(0.075, 0.075, 12.0, 16).rotateZ(Math.PI / 2),
    [],
  );

  const bagMat = useDisposable(
    () => buildBagMaterial(bagMaterial, bagColor, false),
    [bagMaterial, bagColor],
  );
  const finMat = useDisposable(
    () => buildBagMaterial(bagMaterial, bagColor, true),
    [bagMaterial, bagColor],
  );

  const cardColor = mixHex('#e6decb', bagColor, 0.14);
  const cardMat = useDisposable(
    () => paperMaterial({ color: cardColor, roughness: 0.86, bumpScale: 0.008 }),
    [cardColor],
  );

  const valveMat = useDisposable(
    () =>
      plasticMaterial({
        color: mixHex(bagColor, bagMaterial === 'kraft' ? '#efe9dc' : '#2c2d30', 0.72),
        roughness: 0.38,
        clearcoat: 0.25,
      }),
    [bagColor, bagMaterial],
  );

  const tinMat = useDisposable(
    () =>
      plasticMaterial({
        color: mixHex(bagColor, '#ffffff', 0.18),
        roughness: 0.4,
        clearcoat: 0.3,
      }),
    [bagColor],
  );
  const tinWireMat = useDisposable(
    () => metalMaterial({ color: '#6c645a', roughness: 0.34, metalness: 0.72 }),
    [],
  );
  const zipMat = useDisposable(
    () => plasticMaterial({ color: mixHex(bagColor, '#ffffff', 0.12), roughness: 0.32, clearcoat: 0.4 }),
    [bagColor],
  );

  const frontView = readSlot(slots, 'front');
  const backView = readSlot(slots, 'back');

  const makeArtMat = (
    view: ReturnType<typeof readSlot>,
    fallback: string,
  ): THREE.MeshPhysicalMaterial => {
    const opts: SlotSurfaceOptions = {
      texture: view.texture,
      roughness: isSticker ? 0.64 : view.roughness,
      fallbackRoughness: isSticker ? 0.7 : view.roughness,
      metalness: bagMaterial === 'foil' && !isSticker ? 0.35 : 0,
      clearcoat: !isSticker && bagMaterial !== 'kraft' ? 0.22 : 0.05,
      opacity: view.opacity,
      alphaMap:
        view.cornerRadius > 0.001
          ? getRoundedRectAlpha(view.cornerRadius, POUCH_PATCH_W / POUCH_PATCH_H)
          : null,
      fallbackColor: fallback,
      normalMap:
        bagMaterial === 'foil' && !isSticker ? getCrinkleNormalTexture() : null,
      normalScale: 0.16,
      polygonOffset: true,
    };
    return slotSurfaceMaterial(opts);
  };

  const frontArtMat = useDisposable(
    () => makeArtMat(frontView, isSticker ? '#f5f1e7' : mixHex(bagColor, '#ffffff', 0.22)),
    [
      frontView.texture, frontView.opacity, frontView.cornerRadius, frontView.roughness,
      isSticker, bagMaterial, bagColor,
    ],
  );
  const backArtMat = useDisposable(
    () => makeArtMat(backView, isSticker ? '#f5f1e7' : mixHex(bagColor, '#ffffff', 0.22)),
    [
      backView.texture, backView.opacity, backView.cornerRadius, backView.roughness,
      isSticker, bagMaterial, bagColor,
    ],
  );

  const valveTransform = useMemo(() => {
    const frame = pouchValveFrame(fullness);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), frame.normal);
    const e = new THREE.Euler().setFromQuaternion(q);
    return {
      position: [frame.point.x, frame.point.y, frame.point.z] as Vec3,
      rotation: [e.x, e.y, e.z] as Vec3,
    };
  }, [fullness]);

  return (
    <group>
      {/* 袋身曲面本体（平底 y = 0）与底部封口盘 */}
      <mesh geometry={geos.body} material={bagMat} castShadow receiveShadow />
      <mesh geometry={geos.bottom} material={bagMat} receiveShadow />

      {/* 顶部热封上封鳍（完整包覆袋顶 20.4–22.0cm，袋顶边缘完全收于鳍内） */}
      <mesh
        geometry={finGeo}
        material={finMat}
        position={[0, POUCH_FIN_CENTER_Y, 0]}
        castShadow
        receiveShadow
      />

      {/* 顶部封口配件 */}
      {closure === 'tin' &&
        [0.34, -0.34].map((z) => (
          <group key={z}>
            <mesh
              geometry={stripGeo}
              material={tinMat}
              position={[0, 21.25, z]}
              castShadow
            />
            <mesh
              geometry={wireGeo}
              material={tinWireMat}
              position={[0, 21.25, z > 0 ? 0.4 : -0.4]}
            />
          </group>
        ))}
      {closure === 'zip' &&
        [20.62, 20.82].map((y) =>
          [0.3, -0.3].map((z) => (
            <mesh
              key={`${y}:${z}`}
              geometry={zipGeo}
              material={zipMat}
              position={[0, y, z]}
            />
          )),
        )}

      {/* 正背面不干胶底纸（sticker 工艺时衬于画面下方，形成真实纸边层） */}
      {isSticker && (
        <>
          <mesh geometry={geos.frontCard} material={cardMat} receiveShadow renderOrder={1} />
          <mesh geometry={geos.backCard} material={cardMat} receiveShadow renderOrder={1} />
        </>
      )}

      {/* 正背独立曲面印刷层 */}
      <mesh
        geometry={geos.frontArt}
        material={frontArtMat}
        receiveShadow
        renderOrder={2}
      />
      <mesh
        geometry={geos.backArt}
        material={backArtMat}
        receiveShadow
        renderOrder={2}
      />

      {/* 正面上部单向排气阀（切平面贴合袋面，底座微嵌、阀帽外凸） */}
      {withValve && (
        <group position={valveTransform.position} rotation={valveTransform.rotation}>
          <mesh geometry={valveGeo} material={valveMat} castShadow />
        </group>
      )}
    </group>
  );
}

export const COFFEE_POUCH_MODEL: ModelDefinition = {
  id: 'pack-coffee-pouch',
  name: 'Flat-Bottom Coffee Pouch 500g',
  nameZh: '八边封自立咖啡袋',
  category: 'packaging',
  tags: ['咖啡袋', '自立袋', '八边封', '平底袋', '咖啡豆', '排气阀', '铁线封条', '牛皮纸袋', '食品包装'],
  blurb: '方正平底配顶部热封鳍与单向排气阀，铁线一拧，装下一整袋新鲜烘焙的香气。',
  defaultTransform: {
    position: [0, 0.04, 0],
    rotation: [0, -18, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 58,
  slots: [
    { id: 'front', label: '正面贴图', accept: 'image', aspect: POUCH_PATCH_W / POUCH_PATCH_H, roughness: 0.58 },
    { id: 'back', label: '背面贴图', accept: 'image', aspect: POUCH_PATCH_W / POUCH_PATCH_H, roughness: 0.58 },
  ],
  params: [
    {
      key: 'bagMaterial',
      label: '袋身材质',
      type: 'select',
      default: 'kraft',
      group: '材质',
      options: [
        { value: 'kraft', label: '原色牛皮纸' },
        { value: 'matte', label: '哑光覆膜' },
        { value: 'foil', label: '铝箔复合膜' },
        { value: 'soft', label: '柔感肤感膜' },
      ],
    },
    { key: 'bagColor', label: '袋身颜色', type: 'color', default: '#c49a6c', group: '材质' },
    {
      key: 'fullness',
      label: '填充饱满度',
      type: 'slider',
      default: 0.65,
      min: 0,
      max: 1,
      step: 0.05,
      group: '造型',
    },
    {
      key: 'labelStyle',
      label: '贴图工艺',
      type: 'select',
      default: 'sticker',
      group: '印刷',
      options: [
        { value: 'sticker', label: '不干胶标签（带底纸边）' },
        { value: 'print', label: '袋身直印（无白边）' },
      ],
    },
    {
      key: 'closure',
      label: '顶部封口',
      type: 'select',
      default: 'tin',
      group: '造型',
      options: [
        { value: 'tin', label: '铁线封条' },
        { value: 'zip', label: '自封骨条' },
        { value: 'seal', label: '纯热封边' },
      ],
    },
    { key: 'withValve', label: '单向排气阀', type: 'toggle', default: true, group: '配件' },
  ],
  Component: CoffeePouch,
};
