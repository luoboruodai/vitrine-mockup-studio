/**
 * pack-cosmetic-tube — 洗面奶 / 护手霜软管（直径 4cm × 高 15cm）
 * 参考：research/refs/03-packaging_00.jpg / 03-packaging_01.jpg（立于翻盖之上、顶部压纹扁封尾）
 *
 * 灵魂细节：管身由超椭圆参数化曲面从正圆自然压扁成圆角矩形，顶端接扁封尾 ——
 * 横向热封压条 + 纵向滚花齿纹 + 锯齿状裁切顶边。
 */

import type { JSX } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { useDisposable, useDisposableGroup } from './shared/hooks';
import { metalMaterial, mixHex, plasticMaterial } from './shared/materials';
import { clamp, lerp, numParam, smoothstep, strParam } from './shared/params';
import { Profile, latheGeometry, offsetAlongNormals, parametricSurfaceGeometry } from './shared/profile';
import { getRibbedNormalTexture, getTubeCrimpNormalTexture } from './shared/textures';
import { slotSurfaceMaterial } from './shared/materials';
import { readSlot } from './shared/params';

const TUBE_R = 2.0;
const TUBE_Y0 = 3.0;
const TUBE_Y1 = 13.65;
const SEAL_Y0 = 13.55;
const SEAL_TOP = 15.0;
const SEAL_W = 4.62;
const SEAL_T = 0.24;

/** 软管参数化曲面：u 环绕（0.5 为正面 +Z，接缝在背面），v 沿高度 0..1 */
function makeTubeSurface(squeeze: number) {
  return (u: number, v: number, target: THREE.Vector3): void => {
    const theta = (u - 0.5) * Math.PI * 2;
    const sx = Math.sin(theta);
    const cz = Math.cos(theta);

    // 压扁系数：底部保持正圆，顶部压成薄扁封尾
    const f = Math.pow(smoothstep(0.02, 0.95, v), 1.32);
    const rx = TUBE_R + 0.31 * f;
    const rz = lerp(TUBE_R, SEAL_T / 2, f);
    // 超椭圆指数：1 = 圆/椭圆，越小越接近圆角矩形（真实软管压扁形态）
    const p = lerp(1.0, 0.38, f);

    let x = rx * Math.sign(sx) * Math.pow(Math.abs(sx), p);
    let z = rz * Math.sign(cz) * Math.pow(Math.abs(cz), p);

    // 挤压变形：正面一处主凹陷 + 背面轻微次级凹陷，两侧随之微鼓
    if (squeeze > 0.001) {
      const env1 = Math.exp(-Math.pow((v - 0.42) / 0.2, 2));
      const env2 = Math.exp(-Math.pow((v - 0.64) / 0.16, 2));
      const front = Math.pow(Math.max(0, cz), 1.5);
      const back = Math.pow(Math.max(0, -cz), 2.0);
      z -= squeeze * 0.82 * env1 * front;
      z += squeeze * (0.34 * env1 + 0.22 * env2) * back;
      x *= 1 + squeeze * 0.075 * env1;
    }

    target.set(x, lerp(TUBE_Y0, TUBE_Y1, v), z);
  };
}

/** 扁封尾顶部的锯齿裁切边（软管标志性粉边齿纹） */
function buildPinkedEdgeGeometry(): THREE.ExtrudeGeometry {
  const teeth = 46;
  const w = SEAL_W;
  const baseH = 0.12;
  const toothH = 0.1;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(w / 2, baseH);
  for (let i = teeth; i >= 0; i--) {
    const x = -w / 2 + (w * i) / teeth;
    const y = i % 2 === 0 ? baseH + toothH : baseH;
    shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: SEAL_T - 0.04,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 2,
  });
  geo.translate(0, 0, -(SEAL_T - 0.04) / 2);
  geo.computeVertexNormals();
  return geo;
}

/** 旋盖剖面（底部带内收立足环） */
function buildScrewCapProfile(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 0.06)
    .lineTo(1.7, 0.06)
    .quadTo(1.86, 0.05, 1.92, 0.0, 6)
    .quadTo(1.99, 0.02, 1.99, 0.14, 6)
    .lineTo(1.99, 2.36)
    .quadTo(1.99, 2.52, 1.86, 2.54, 6)
    .lineTo(0, 2.54)
    .points();
}

/** 翻盖圆角矩形轮廓 */
function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/** 翻盖主体（含指压凹槽的前面板与凹碗） */
function buildFlipCapGeometries(): {
  body: THREE.ExtrudeGeometry;
  frontPlate: THREE.ExtrudeGeometry;
  collar: THREE.ExtrudeGeometry;
  dish: THREE.BufferGeometry;
} {
  const W = 4.24;
  const D = 2.46;
  const R = 0.72;
  const H = 2.02;
  const plateT = 0.22;

  // 主体：挤出到前表面内侧 plateT 处，为指压凹槽留出空间
  const body = new THREE.ExtrudeGeometry(roundedRectShape(W, D, R), {
    depth: H,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 3,
    curveSegments: 12,
  });
  body.rotateX(-Math.PI / 2);
  // 主体沿 Z 方向内缩，使前表面退到 D/2 - plateT；Y 方向抬升一个倒角厚度，保证底面稳落 y=0
  body.scale(1, 1, (D - plateT) / D);
  body.translate(0, 0.05, -plateT / 2);
  body.computeVertexNormals();

  // 前面板：带椭圆指压开孔
  const plateShape = roundedRectShape(W - 0.1, H - 0.1, 0.22);
  const hole = new THREE.Path();
  hole.absellipse(0, 0.06, 0.64, 0.36, 0, Math.PI * 2, true, 0);
  plateShape.holes.push(hole);
  const frontPlate = new THREE.ExtrudeGeometry(plateShape, {
    depth: plateT,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 16,
  });
  frontPlate.translate(0, H / 2, D / 2 - plateT);
  frontPlate.computeVertexNormals();

  // 上部固定圈（翻盖与管肩之间的分界）
  const collar = new THREE.ExtrudeGeometry(roundedRectShape(4.1, 2.34, 0.68), {
    depth: 0.54,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 3,
    curveSegments: 12,
  });
  collar.rotateX(-Math.PI / 2);
  collar.translate(0, 2.06, 0);
  collar.computeVertexNormals();

  const dish = buildThumbDishGeometry(H / 2 + 0.06);

  return { body, frontPlate, collar, dish };
}

function buildThumbDishGeometry(cy: number): THREE.BufferGeometry {
  const rings = 10, seg = 40, rx = 0.68, ry = 0.4, zRim = 1.19, zCenter = 1.085;
  const pos: number[] = [0, cy, zCenter], uv: number[] = [0.5, 0.5], idx: number[] = [];
  for (let r = 1; r <= rings; r++) {
    const f = r / rings, z = zRim - (zRim - zCenter) * (1 - f * f);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, x = Math.cos(a) * rx * f, y = cy + Math.sin(a) * ry * f;
      pos.push(x, y, z); uv.push(x / (2 * rx) + 0.5, (y - cy) / (2 * ry) + 0.5);
    }
  }
  for (let i = 0; i < seg; i++) idx.push(0, 1 + ((i + 1) % seg), 1 + i);
  for (let r = 1; r < rings; r++) {
    const b0 = 1 + (r - 1) * seg, b1 = 1 + r * seg;
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; idx.push(b0 + i, b0 + j, b1 + j, b0 + i, b1 + j, b1 + i); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  if (n.getZ(0) < 0) {
    const ix = g.getIndex()!.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    g.getIndex()!.needsUpdate = true; g.computeVertexNormals();
  }
  return g;
}

function buildCapSeamRing(): THREE.BufferGeometry {
  const outer = roundedRectShape(4.32, 2.54, 0.68);
  outer.holes.push(roundedRectShape(4.23, 2.47, 0.64));
  const g = new THREE.ExtrudeGeometry(outer, { depth: 0.012, bevelEnabled: false, curveSegments: 12 });
  g.center(); g.rotateX(-Math.PI / 2);
  return g;
}

export function CosmeticTube({ params, slots }: ModelRenderProps): JSX.Element {
  const tubeColor = strParam(params, 'tubeColor', '#f4f1ec');
  const finish = strParam(params, 'finish', 'matte');
  const capStyle = strParam(params, 'capStyle', 'flip');
  const squeeze = clamp(numParam(params, 'squeeze', 0.15), 0, 1);

  const bodyGeo = useDisposable(
    () => parametricSurfaceGeometry(makeTubeSurface(squeeze), 96, 56, { closedU: true }),
    [squeeze],
  );

  const frontSlot = readSlot(slots.tubeFront ? { s: slots.tubeFront } : {}, 's');
  const frontGeo = useDisposable(() => {
    const fn = makeTubeSurface(squeeze);
    const geo = parametricSurfaceGeometry(
      (u, v, target) => fn(lerp(0.346, 0.654, u), lerp(0.08, 0.8, v), target),
      36,
      36,
    );
    return offsetAlongNormals(geo, 0.018);
  }, [squeeze]);

  const sealGeo = useDisposable(() => new RoundedBoxGeometry(SEAL_W + 0.02, 1.21, SEAL_T + 0.02, 2, 0.025), []);
  const pinkedGeo = useDisposable(() => { const g = buildPinkedEdgeGeometry(); g.computeBoundingBox(); g.translate(0, SEAL_TOP - (g.boundingBox?.max.y ?? SEAL_TOP), 0); return g; }, []);
  const shoulderGeo = useDisposable(
    () =>
      latheGeometry(
        new Profile()
          .moveTo(0, 2.48)
          .lineTo(1.92, 2.48)
          .quadTo(TUBE_R, 2.6, TUBE_R, 3.04, 10)
          .lineTo(0, 3.04)
          .points(),
        64,
      ),
    [],
  );
  const screwCapGeo = useDisposable(() => latheGeometry(buildScrewCapProfile(), 96), []);
  const flipParts = useDisposableGroup(() => buildFlipCapGeometries(), []);
  const hingeGeo = useDisposable(() => new THREE.BoxGeometry(0.92, 0.34, 0.18), []);
  const splitGeo = useDisposable(() => buildCapSeamRing(), []);

  const tubeMat = useDisposable(() => {
    switch (finish) {
      case 'gloss':
        return plasticMaterial({ color: tubeColor, roughness: 0.12, clearcoat: 0.85, sheen: 0.1 });
      case 'pearl':
        return plasticMaterial({ color: tubeColor, pearl: true });
      case 'matte':
      default:
        return plasticMaterial({ color: tubeColor, roughness: 0.56, clearcoat: 0.06, sheen: 0.22 });
    }
  }, [finish, tubeColor]);

  const sealMat = useDisposable(() => {
    const mat = plasticMaterial({
      color: mixHex(tubeColor, '#ffffff', 0.06),
      roughness: finish === 'gloss' ? 0.22 : 0.6,
      clearcoat: finish === 'gloss' ? 0.6 : 0.05,
    });
    mat.normalMap = getTubeCrimpNormalTexture();
    mat.normalScale = new THREE.Vector2(0.85, 0.85);
    return mat;
  }, [tubeColor, finish]);

  const capMat = useDisposable(() => {
    if (finish === 'pearl') return plasticMaterial({ color: mixHex(tubeColor, '#ffffff', 0.1), pearl: true });
    if (finish === 'gloss') return plasticMaterial({ color: tubeColor, roughness: 0.14, clearcoat: 0.8 });
    return plasticMaterial({ color: mixHex(tubeColor, '#000000', 0.04), roughness: 0.5, clearcoat: 0.12 });
  }, [finish, tubeColor]);

  const screwCapMat = useDisposable(() => {
    const mat = plasticMaterial({ color: tubeColor, roughness: 0.46, clearcoat: 0.15 });
    mat.normalMap = getRibbedNormalTexture(84);
    mat.normalScale = new THREE.Vector2(0.45, 0.45);
    return mat;
  }, [tubeColor]);

  const darkLineMat = useDisposable(
    () => metalMaterial({ color: mixHex(tubeColor, '#000000', 0.45), roughness: 0.8, metalness: 0 }),
    [tubeColor],
  );

  const frontMat = useDisposable(
    () =>
      slotSurfaceMaterial({
        texture: frontSlot.texture,
        roughness: finish === 'gloss' ? 0.18 : (frontSlot.roughness ?? 0.45),
        clearcoat: finish === 'gloss' ? 0.7 : 0.1,
        emissive: frontSlot.emissive,
        opacity: frontSlot.opacity,
        fallbackColor: mixHex(tubeColor, '#ffffff', 0.04),
        fallbackRoughness: finish === 'gloss' ? 0.2 : 0.55,
      }),
    [frontSlot.texture, frontSlot.roughness, frontSlot.emissive, frontSlot.opacity, tubeColor, finish],
  );

  return (
    <group>
      {/* 管身：圆柱自然压扁至扁封尾 */}
      <mesh geometry={bodyGeo} material={tubeMat} castShadow receiveShadow />
      {/* 管肩过渡 */}
      <mesh geometry={shoulderGeo} material={tubeMat} castShadow receiveShadow />
      {/* 正面贴合印刷区（随挤压变形同步弯曲） */}
      <mesh geometry={frontGeo} material={frontMat} receiveShadow />

      {/* 扁封尾：热封压条 + 滚花齿纹 + 锯齿裁切顶边 */}
      <mesh geometry={sealGeo} material={sealMat} position={[0, 14.155, 0]} castShadow receiveShadow />
      <mesh geometry={pinkedGeo} material={capMat} position={[0, 0, 0]} castShadow />

      {/* 底部盖：翻盖 / 旋盖 */}
      {capStyle === 'flip' ? (
        <group>
          <mesh geometry={flipParts.body} material={capMat} castShadow receiveShadow />
          <mesh geometry={flipParts.frontPlate} material={capMat} castShadow receiveShadow />
          <mesh geometry={flipParts.dish} material={capMat} receiveShadow />
          <mesh geometry={flipParts.collar} material={capMat} castShadow receiveShadow />
          <mesh geometry={splitGeo} material={darkLineMat} position={[0, 2.126, 0]} />
          <mesh geometry={hingeGeo} material={capMat} position={[0, 2.05, -1.24]} castShadow />
        </group>
      ) : (
        <mesh geometry={screwCapGeo} material={screwCapMat} castShadow receiveShadow />
      )}
    </group>
  );
}

export const cosmeticTubeModel: ModelDefinition = {
  id: 'pack-cosmetic-tube',
  name: 'Cosmetic Squeeze Tube',
  nameZh: '洗面奶护手霜软管',
  category: 'packaging',
  tags: ['软管', '洗面奶', '护手霜', '化妆品', '护肤', '翻盖'],
  blurb: '管尾齿纹压出最后一道秩序，晨间洗漱台上最常被拿起的那一支。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 40,
  slots: [{ id: 'tubeFront', label: '管身正面', accept: 'image', aspect: 1 / 2.2, roughness: 0.45 }],
  params: [
    { key: 'tubeColor', label: '管身颜色', type: 'color', default: '#f4f1ec', group: '管身' },
    {
      key: 'finish',
      label: '表面工艺',
      type: 'select',
      default: 'matte',
      group: '管身',
      options: [
        { value: 'matte', label: '哑光' },
        { value: 'gloss', label: '亮面' },
        { value: 'pearl', label: '珠光' },
      ],
    },
    {
      key: 'squeeze',
      label: '挤压变形',
      type: 'slider',
      default: 0.15,
      min: 0,
      max: 1,
      step: 0.05,
      group: '管身',
    },
    {
      key: 'capStyle',
      label: '瓶盖样式',
      type: 'select',
      default: 'flip',
      group: '瓶盖',
      options: [
        { value: 'flip', label: '翻盖' },
        { value: 'screw', label: '旋盖' },
      ],
    },
  ],
  Component: CosmeticTube,
};
