/**
 * pack-pouch-bag — 自立袋 / 咖啡豆袋（宽 13cm × 高 20cm）
 * 超椭圆正背饱满截面 + 两侧内折风琴褶 + W 折自立底 + 顶部热封平口 + 曲面自封骨 + 排气阀。
 */
import type { JSX } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { useDisposable, useDisposableGroup } from './shared/hooks';
import { glassMaterial, metalMaterial, mixHex, paperMaterial, plasticMaterial, slotSurfaceMaterial } from './shared/materials';
import { boolParam, clamp, lerp, numParam, readSlot, smoothstep, strParam } from './shared/params';
import { Profile, latheGeometry, offsetAlongNormals, parametricSurfaceGeometry, type SurfaceFn } from './shared/profile';
import { getCrinkleNormalTexture } from './shared/textures';

const BAG_H = 20;
const BAG_HW = 6.5;
const NOTCH_Y = 19.15;
const ZIP_Y1 = 18.32;
const ZIP_Y2 = 18.58;

function halfWidthAt(v: number): number {
  return BAG_HW - 0.05 + 0.2 * Math.sin(v * Math.PI);
}
function halfDepthAt(v: number, fullness: number): number {
  const maxD = 1.0 + 2.6 * fullness;
  let hd: number;
  if (v < 0.15) hd = lerp(maxD * 0.62, maxD, smoothstep(0, 1, v / 0.15));
  else if (v < 0.78) hd = maxD * (1 + 0.04 * Math.sin(((v - 0.15) / 0.63) * Math.PI));
  else hd = lerp(maxD, 0.13, Math.pow(smoothstep(0, 1, (v - 0.78) / 0.22), 0.85));
  hd *= 1 - 0.13 * Math.exp(-Math.pow((v - 0.075) / 0.036, 2));
  return hd;
}

export function makePouchSurface(fullness: number): SurfaceFn {
  const maxD = 1.0 + 2.6 * fullness;
  return (u, v, target) => {
    const theta = (u - 0.5) * Math.PI * 2;
    const sx = Math.sin(theta);
    const cz = Math.cos(theta);
    const s = Math.abs(sx);
    const y = v * BAG_H;
    const gussetEnv = (0.85 + 0.55 * (1 - fullness)) * smoothstep(0.0, 0.16, v) * (1 - smoothstep(0.72, 0.9, v)) + 0.34 * (1 - smoothstep(0, 0.12, v));
    const fold = gussetEnv * Math.pow(smoothstep(0.55, 1.0, s), 1.4) * Math.min(1, maxD * 0.38);
    const notch = 0.34 * Math.max(0, 1 - Math.abs(y - NOTCH_Y) / 0.17) * Math.pow(s, 6);
    const hw = halfWidthAt(v);
    const hd = halfDepthAt(v, fullness);
    const p = lerp(0.78, 0.62, smoothstep(0.75, 0.95, v));
    // 截面必须为单连通星形环：x 随 sinθ 过原点连续过零，u=0 与 u=1 在背中点重合
    const x = sx * Math.max(0.25, hw - fold - notch);
    let z = Math.sign(cz) * hd * Math.pow(Math.abs(cz), p);
    if (v > 0.955) z += Math.sign(cz) * 0.022 * Math.sin(y * 34);
    target.set(x, y, z);
  };
}

function capGeometry(fn: SurfaceFn, v: number, y: number, normalSign: 1 | -1): THREE.BufferGeometry {
  const m = 96;
  const positions: number[] = [0, y, 0];
  const uvs: number[] = [0.5, 0.5];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i < m; i++) {
    fn(i / m, v, p);
    positions.push(p.x, y, p.z);
    uvs.push(p.x / (BAG_HW * 2) + 0.5, p.z / 4 + 0.5);
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < m; i++) {
    const i0 = 1 + i, i1 = 1 + ((i + 1) % m);
    a.fromArray(positions, i0 * 3); b.fromArray(positions, i1 * 3); c.set(0, y, 0);
    const fnrm = new THREE.Vector3().subVectors(b, c).cross(new THREE.Vector3().subVectors(a, c));
    if (fnrm.y * normalSign >= 0) indices.push(0, i0, i1); else indices.push(0, i1, i0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function applyArcLengthUV(geo: THREE.BufferGeometry, segU: number, segV: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const cols = segU + 1;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j <= segV; j++) {
    let acc = 0;
    for (let i = 0; i <= segU; i++) {
      const id = j * cols + i;
      if (i > 0) { a.fromBufferAttribute(pos, id - 1); b.fromBufferAttribute(pos, id); acc += a.distanceTo(b); }
      uv.setXY(id, i === 0 ? 0 : acc, j / segV);
    }
    let total = 0;
    for (let i = 1; i <= segU; i++) { a.fromBufferAttribute(pos, (j - 0) * cols + i - 1); b.fromBufferAttribute(pos, j * cols + i); total += a.distanceTo(b); }
    for (let i = 0; i <= segU; i++) {
      // 重新按精确总长归一化
      let d = 0;
      for (let k = 1; k <= i; k++) { a.fromBufferAttribute(pos, j * cols + k - 1); b.fromBufferAttribute(pos, j * cols + k); d += a.distanceTo(b); }
      uv.setX(j * cols + i, total > 1e-6 ? d / total : i / segU);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function zipCordGeometry(fn: SurfaceFn, v: number, u0: number, u1: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 64; i++) {
    const u = lerp(u0, u1, i / 64);
    const p = new THREE.Vector3(), pu = new THREE.Vector3(), pv = new THREE.Vector3();
    fn(u, v, p); fn(Math.min(1, u + 0.001), v, pu); fn(u, Math.min(1, v + 0.001), pv);
    const tu = pu.sub(p), tv = pv.sub(p);
    const n = new THREE.Vector3().crossVectors(tu, tv).normalize();
    pts.push(p.clone().addScaledVector(n, 0.012));
  }
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const tube = new THREE.TubeGeometry(curve, 72, 0.062, 10, false);
  const s0 = new THREE.SphereGeometry(0.062, 12, 8).translate(pts[0].x, pts[0].y, pts[0].z);
  const s1 = new THREE.SphereGeometry(0.062, 12, 8).translate(pts[pts.length - 1].x, pts[pts.length - 1].y, pts[pts.length - 1].z);
  const merged = mergeGeometries([tube, s0, s1], false)!;
  tube.dispose(); s0.dispose(); s1.dispose();
  return merged;
}

function buildValveProfile(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 0)
    .lineTo(1.04, 0)
    .quadTo(1.06, 0, 1.06, 0.04, 4)
    .lineTo(0.8, 0.04)
    .lineTo(0.8, 0.085)
    .lineTo(0.46, 0.085)
    .lineTo(0.46, 0.13)
    .lineTo(0, 0.13)
    .lineTo(0, 0)
    .points();
}

export function PouchBag({ params, slots }: ModelRenderProps): JSX.Element {
  const bagMaterial = strParam(params, 'bagMaterial', 'kraft');
  const bagColor = strParam(params, 'bagColor', '#c69c6d');
  const fullness = clamp(numParam(params, 'fullness', 0.7), 0, 1);
  const withValve = boolParam(params, 'withValve', true);
  const frontSlot = readSlot(slots.front ? { s: slots.front } : {}, 's');
  const backSlot = readSlot(slots.back ? { s: slots.back } : {}, 's');

  const bodyGeo = useDisposable(() => parametricSurfaceGeometry(makePouchSurface(fullness), 112, 72, { closedU: true }), [fullness]);
  const caps = useDisposableGroup(() => {
    const fn = makePouchSurface(fullness);
    return { bottom: capGeometry(fn, 0, 0.012, -1), top: capGeometry(fn, 1, BAG_H - 0.012, 1) };
  }, [fullness]);
  const frontGeo = useDisposable(() => {
    const fn = makePouchSurface(fullness);
    const g = offsetAlongNormals(parametricSurfaceGeometry((u, v, t) => fn(lerp(0.365, 0.635, u), lerp(0.14, 0.84, v), t), 40, 44), 0.02);
    return applyArcLengthUV(g, 40, 44);
  }, [fullness]);
  const backGeo = useDisposable(() => {
    const fn = makePouchSurface(fullness);
    const g = offsetAlongNormals(parametricSurfaceGeometry((u, v, t) => fn(lerp(-0.135, 0.135, u), lerp(0.14, 0.84, v), t), 40, 44), 0.02);
    return applyArcLengthUV(g, 40, 44);
  }, [fullness]);

  const zipBundle = useDisposable(() => {
    const fn = makePouchSurface(fullness);
    const items = [
      zipCordGeometry(fn, ZIP_Y1 / BAG_H, 0.34, 0.66),
      zipCordGeometry(fn, ZIP_Y2 / BAG_H, 0.34, 0.66),
      zipCordGeometry(fn, ZIP_Y1 / BAG_H, -0.16, 0.16),
      zipCordGeometry(fn, ZIP_Y2 / BAG_H, -0.16, 0.16),
    ];
    return { items, dispose: () => { for (const g of items) g.dispose(); } };
  }, [fullness]);
  const zipGeos = zipBundle.items;
  const valveGeo = useDisposable(() => latheGeometry(buildValveProfile(), 48), []);
  const valveDepth = halfDepthAt(15.4 / BAG_H, fullness);

  const bagMat = useDisposable(() => {
    switch (bagMaterial) {
      case 'matte': return plasticMaterial({ color: bagColor, roughness: 0.58, clearcoat: 0.1, sheen: 0.24 });
      case 'foil': { const mat = metalMaterial({ color: bagColor, roughness: 0.24, metalness: 0.92, clearcoat: 0.28 }); mat.normalMap = getCrinkleNormalTexture(); mat.normalScale = new THREE.Vector2(0.32, 0.32); return mat; }
      case 'clear': { const mat = glassMaterial({ color: mixHex(bagColor, '#ffffff', 0.72), roughness: 0.12, transmission: 0.9, ior: 1.47, thickness: 0.14 }); mat.side = THREE.DoubleSide; return mat; }
      case 'kraft':
      default: return paperMaterial({ color: bagColor, fiberHex: mixHex(bagColor, '#3d2812', 0.55), roughness: 0.9, bumpScale: 0.02 });
    }
  }, [bagMaterial, bagColor]);

  const zipMat = useDisposable(() => plasticMaterial({ color: mixHex(bagColor, '#ffffff', 0.35), roughness: 0.3, clearcoat: 0.5, transmission: 0.15, thickness: 0.1 }), [bagColor]);
  const valveMat = useDisposable(() => plasticMaterial({ color: mixHex(bagColor, '#2a2420', 0.35), roughness: 0.48, clearcoat: 0.2 }), [bagColor]);
  const labelRoughness = bagMaterial === 'foil' ? 0.26 : bagMaterial === 'kraft' ? 0.78 : 0.45;
  const labelMetalness = bagMaterial === 'foil' ? 0.75 : 0;
  const frontMat = useDisposable(() => slotSurfaceMaterial({ texture: frontSlot.texture, roughness: frontSlot.texture ? frontSlot.roughness : labelRoughness, metalness: labelMetalness, emissive: frontSlot.emissive, opacity: frontSlot.opacity, fallbackColor: bagColor, fallbackRoughness: labelRoughness, normalMap: bagMaterial === 'foil' ? getCrinkleNormalTexture() : null, normalScale: 0.15 }), [frontSlot.texture, frontSlot.roughness, frontSlot.emissive, frontSlot.opacity, bagColor, labelRoughness, labelMetalness, bagMaterial]);
  const backMat = useDisposable(() => slotSurfaceMaterial({ texture: backSlot.texture, roughness: backSlot.texture ? backSlot.roughness : labelRoughness, metalness: labelMetalness, emissive: backSlot.emissive, opacity: backSlot.opacity, fallbackColor: bagColor, fallbackRoughness: labelRoughness }), [backSlot.texture, backSlot.roughness, backSlot.emissive, backSlot.opacity, bagColor, labelRoughness, labelMetalness]);

  return (
    <group>
      <mesh geometry={bodyGeo} material={bagMat} castShadow receiveShadow />
      <mesh geometry={caps.bottom} material={bagMat} receiveShadow />
      <mesh geometry={caps.top} material={bagMat} receiveShadow />
      {frontSlot.texture && <mesh geometry={frontGeo} material={frontMat} receiveShadow />}
      {backSlot.texture && <mesh geometry={backGeo} material={backMat} receiveShadow />}
      {zipGeos.map((g, i) => <mesh key={i} geometry={g} material={zipMat} castShadow receiveShadow />)}
      {withValve && <mesh geometry={valveGeo} material={valveMat} position={[0, 15.4, -(valveDepth - 0.03)]} rotation={[-Math.PI / 2, 0, 0]} castShadow />}
    </group>
  );
}

export const pouchBagModel: ModelDefinition = {
  id: 'pack-pouch-bag',
  name: 'Stand-up Coffee Pouch',
  nameZh: '自立咖啡豆袋',
  category: 'packaging',
  tags: ['自立袋', '咖啡袋', '铝箔袋', '牛皮纸袋', '食品包装', '排气阀'],
  blurb: '风琴褶撑开一袋新烘的咖啡豆，排气阀正悄悄吐出烘焙香。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 52,
  slots: [
    { id: 'front', label: '袋身正面', accept: 'image', aspect: 0.7, roughness: 0.5 },
    { id: 'back', label: '袋身背面', accept: 'image', aspect: 0.7, roughness: 0.5 },
  ],
  params: [
    { key: 'bagMaterial', label: '袋身材质', type: 'select', default: 'kraft', group: '材质', options: [{ value: 'kraft', label: '牛皮纸' }, { value: 'matte', label: '哑光膜' }, { value: 'foil', label: '铝箔' }, { value: 'clear', label: '透明' }] },
    { key: 'bagColor', label: '袋身颜色', type: 'color', default: '#c69c6d', group: '材质' },
    { key: 'fullness', label: '填充饱满度', type: 'slider', default: 0.7, min: 0, max: 1, step: 0.05, group: '造型' },
    { key: 'withValve', label: '单向排气阀', type: 'toggle', default: true, group: '造型' },
  ],
  Component: PouchBag,
};
