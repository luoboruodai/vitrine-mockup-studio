/**
 * pack-cream-jar — 面霜罐（直径 6.5cm × 高 5cm）
 * 参考：research/refs/03-packaging_00.jpg（厚底磨砂玻璃罐 + 宽边金属旋盖）
 */

import { useMemo, type JSX } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import { useDisposable } from './shared/hooks';
import { ceramicMaterial, glassMaterial, metalMaterial, mixHex, plasticMaterial, slotSurfaceMaterial, woodMaterial } from './shared/materials';
import { readSlot, strParam } from './shared/params';
import { Profile, latheGeometry } from './shared/profile';
import { SlotPlane } from './shared/SlotPlane';
import { WrapLabel } from './shared/WrapLabel';

const JAR_R = 3.25;
const LID_R = 3.3;

function buildJarOuter(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 0.16)
    .lineTo(2.32, 0.16)
    // 内收足圈，让厚底投出利落的接触阴影
    .quadTo(2.56, 0.14, 2.66, 0.0, 8)
    .quadTo(JAR_R, 0.0, JAR_R, 0.42, 12)
    .lineTo(JAR_R, 3.02)
    .quadTo(JAR_R, 3.28, 3.02, 3.32, 10)
    .lineTo(3.02, 3.56)
    .points();
}

/** 厚壁罐身：内底抬高至 y=1.02，形成 1cm 实心玻璃厚底的折射感 */
function buildJarFull(): THREE.Vector2[] {
  const outer = buildJarOuter();
  const p = new Profile().moveTo(outer[0].x, outer[0].y);
  for (let i = 1; i < outer.length; i++) p.lineTo(outer[i].x, outer[i].y);
  return p
    .lineTo(2.84, 3.56)
    .lineTo(2.84, 1.32)
    .quadTo(2.84, 1.02, 2.52, 1.02, 10)
    .lineTo(0, 1.02)
    .points();
}

function buildCream(): THREE.Vector2[] {
  return new Profile()
    .moveTo(0, 1.04)
    .lineTo(2.81, 1.04)
    .lineTo(2.81, 3.14)
    .quadTo(2.6, 3.08, 2.1, 3.08, 8)
    .lineTo(0, 3.08)
    .points();
}

function buildLid(domed: boolean): THREE.Vector2[] {
  const p = new Profile()
    .moveTo(0, 3.66).lineTo(3.08, 3.66).lineTo(3.08, 3.38).lineTo(3.2, 3.38)
    .quadTo(LID_R, 3.4, LID_R, 3.5, 6);
  if (domed) {
    return p.lineTo(LID_R, 4.58).quadTo(LID_R, 4.82, 3.04, 4.86, 10)
      .cubicTo(2.25, 4.93, 1.05, 5.06, 0, 5.06, 20).points();
  }
  return p.lineTo(LID_R, 4.86).quadTo(LID_R, 5.0, 3.12, 5.0, 8).lineTo(0, 5.0).points();
}

function lidTopArtGeometry(domed: boolean): THREE.BufferGeometry {
  const rMax = 2.92;
  if (!domed) {
    const g = new THREE.CircleGeometry(2.95, 64);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 5.014, 0);
    return g;
  }
  const curve = new THREE.CubicBezierCurve(
    new THREE.Vector2(3.04, 4.86), new THREE.Vector2(2.25, 4.93), new THREE.Vector2(1.05, 5.06), new THREE.Vector2(0, 5.06),
  );
  const yAtR = (r: number): number => {
    let lo = 0, hi = 1;
    for (let k = 0; k < 18; k++) {
      const mid = (lo + hi) * 0.5;
      if (curve.getPoint(mid).x > r) lo = mid; else hi = mid;
    }
    return curve.getPoint((lo + hi) * 0.5).y + 0.014;
  };
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) { const r = rMax * (1 - i / 24); prof.push(new THREE.Vector2(r, yAtR(r))); }
  const geo = new THREE.LatheGeometry(prof, 64);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / (2 * rMax) + 0.5, -pos.getZ(i) / (2 * rMax) + 0.5);
  return geo;
}

function LidTopArtwork({ domed, color, slot }: { domed: boolean; color: string; slot: ModelRenderProps['slots'][string] | undefined }): JSX.Element {
  const view = readSlot(slot ? { s: slot } : {}, 's');
  const geometry = useDisposable(() => lidTopArtGeometry(domed), [domed]);
  const material = useDisposable(() => slotSurfaceMaterial({ texture: view.texture, roughness: domed ? 0.32 : 0.38, metalness: 0, fallbackColor: color }), [view.texture, domed, color]);
  return <mesh geometry={geometry} material={material} />;
}

export function CreamJar({ params, slots }: ModelRenderProps): JSX.Element {
  const jarMaterial = strParam(params, 'jarMaterial', 'frosted-glass');
  const jarColor = strParam(params, 'jarColor', '#f2ebe2');
  const lidColor = strParam(params, 'lidColor', '#d9b48c');
  const lidFinish = strParam(params, 'lidFinish', 'metal');
  const lidShape = strParam(params, 'lidShape', 'flat');

  const domed = lidShape === 'domed';
  const isTransparent = jarMaterial !== 'ceramic';
  const outerProfile = useMemo(() => buildJarOuter(), []);

  const jarGeo = useDisposable(() => latheGeometry(buildJarFull(), 64), []);
  const creamGeo = useDisposable(() => latheGeometry(buildCream(), 48), []);
  const lidGeo = useDisposable(() => latheGeometry(buildLid(domed), 64), [domed]);
  const threadGeo = useDisposable(() => new THREE.TorusGeometry(3.005, 0.035, 10, 64), []);
  const grooveGeo = useDisposable(() => new THREE.TorusGeometry(LID_R + 0.001, 0.009, 8, 72), []);
  const sealGeo = useDisposable(() => new THREE.CylinderGeometry(2.82, 2.82, 0.07, 48), []);
  const tabGeo = useDisposable(() => new THREE.CylinderGeometry(0.36, 0.36, 0.05, 24, 1, false, -Math.PI / 2, Math.PI), []);

  const jarMat = useDisposable(() => {
    switch (jarMaterial) {
      case 'ceramic':
        return ceramicMaterial({ color: jarColor, roughness: 0.5, glaze: 0.38, speckle: true });
      case 'acrylic':
        return glassMaterial({
          color: mixHex(jarColor, '#ffffff', 0.55),
          attenuationColor: jarColor,
          attenuationDistance: 4.5,
          ior: 1.49,
          roughness: 0.05,
          thickness: 0.8,
          transmission: 0.95,
        });
      case 'frosted-glass':
      default:
        return glassMaterial({
          color: mixHex(jarColor, '#ffffff', 0.66),
          attenuationColor: jarColor,
          attenuationDistance: 3.2,
          thickness: 0.95,
          frosted: true,
          transmission: 0.88,
        });
    }
  }, [jarMaterial, jarColor]);

  const lidMat = useDisposable(() => {
    switch (lidFinish) {
      case 'wood':
        return woodMaterial(lidColor, mixHex(lidColor, '#3b2413', 0.55), 0.46);
      case 'matte':
        return plasticMaterial({ color: lidColor, roughness: 0.62, clearcoat: 0.06, sheen: 0.18 });
      case 'metal':
      default:
        return metalMaterial({ color: lidColor, roughness: 0.18, anisotropy: 0.45 });
    }
  }, [lidFinish, lidColor]);

  const creamMat = useDisposable(
    () => plasticMaterial({ color: '#fbf7f0', roughness: 0.3, clearcoat: 0.28, sheen: 0.35 }),
    [],
  );
  const sealMat = useDisposable(
    () => plasticMaterial({ color: '#f7f5f0', roughness: 0.55, clearcoat: 0.1 }),
    [],
  );
  const grooveMat = useDisposable(
    () => plasticMaterial({ color: mixHex(jarColor, '#000000', 0.35), roughness: 0.8 }),
    [jarColor],
  );

  return (
    <group>
      {/* 厚底罐身 */}
      <mesh geometry={jarGeo} material={jarMat} castShadow={!isTransparent} receiveShadow />
      <mesh geometry={threadGeo} material={jarMat} position={[0, 3.44, 0]} rotation={[Math.PI / 2, 0, 0]} />

      {/* 罐内膏体与内盖垫片（透过玻璃/亚克力可见） */}
      {isTransparent && <mesh geometry={creamGeo} material={creamMat} renderOrder={1} />}
      <mesh geometry={sealGeo} material={sealMat} position={[0, 3.625, 0]} renderOrder={2} />
      <mesh
        geometry={tabGeo}
        material={sealMat}
        position={[0, 3.57, 2.3]}
        rotation={[0, 0, 0]}
        renderOrder={2}
      />

      {/* 罐身环绕标签（200°） */}
      <WrapLabel
        slot={slots.jarLabel}
        profile={outerProfile}
        yMin={1.2}
        yMax={3.1}
        wrapDeg={200}
        fallbackColor="#f5f2eb"
        roughness={0.5}
      />

      {/* 罐口分模缝 + 旋盖（平顶 / 微拱） */}
      <mesh geometry={grooveGeo} material={grooveMat} position={[0, 3.39, 0]} rotation={[Math.PI / 2, 0, 0]} />
      <mesh geometry={lidGeo} material={lidMat} castShadow receiveShadow />
      <LidTopArtwork domed={domed} color={lidColor} slot={slots.lidTop} />
    </group>
  );
}

export const creamJarModel: ModelDefinition = {
  id: 'pack-cream-jar',
  name: 'Cream Jar',
  nameZh: '面霜罐',
  category: 'packaging',
  tags: ['面霜', '护肤', '化妆品', '玻璃罐', '陶瓷', '木盖'],
  blurb: '厚底玻璃压着一罐柔润晚霜，旋开木盖，是睡前的仪式感。',
  defaultTransform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  focusDistance: 20,
  slots: [
    { id: 'jarLabel', label: '罐身标签', accept: 'image', aspect: 6, roughness: 0.5 },
    { id: 'lidTop', label: '盖顶贴图', accept: 'image', aspect: 1, roughness: 0.45 },
  ],
  params: [
    {
      key: 'jarMaterial',
      label: '罐身材质',
      type: 'select',
      default: 'frosted-glass',
      group: '罐身',
      options: [
        { value: 'frosted-glass', label: '磨砂玻璃' },
        { value: 'ceramic', label: '陶瓷' },
        { value: 'acrylic', label: '亚克力' },
      ],
    },
    { key: 'jarColor', label: '罐身颜色', type: 'color', default: '#f2ebe2', group: '罐身' },
    { key: 'lidColor', label: '盖子颜色', type: 'color', default: '#d9b48c', group: '旋盖' },
    {
      key: 'lidFinish',
      label: '盖子工艺',
      type: 'select',
      default: 'metal',
      group: '旋盖',
      options: [
        { value: 'metal', label: '金属' },
        { value: 'wood', label: '木纹' },
        { value: 'matte', label: '哑光' },
      ],
    },
    {
      key: 'lidShape',
      label: '盖顶造型',
      type: 'select',
      default: 'flat',
      group: '旋盖',
      options: [
        { value: 'flat', label: '平顶' },
        { value: 'domed', label: '微拱' },
      ],
    },
  ],
  Component: CreamJar,
};
