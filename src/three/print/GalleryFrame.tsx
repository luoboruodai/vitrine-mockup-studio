import { useMemo } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  DEG,
  createBeveledMatGeometry,
  createCurvedSheetGeometry,
  createMiteredFrameGeometry,
  mulberry32,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useDisposableList,
  useTactileMaterial,
  type MaterialPresetId,
} from './shared';

const ART_W = 30;
const ART_H = 40;
const FRAME_DEPTH = 2.4;

interface FrameStyle {
  preset: MaterialPresetId;
  color: string;
  roughness: number;
  metalness: number;
  bump: 'brushed' | 'noise' | null;
  wood?: { light: string; dark: string; seed: number };
}

const FRAME_STYLES: Record<string, FrameStyle> = {
  oak: {
    preset: 'paper',
    color: '#ffffff',
    roughness: 0.6,
    metalness: 0,
    bump: 'brushed',
    wood: { light: '#cfa574', dark: '#a87949', seed: 17 },
  },
  walnut: {
    preset: 'paper',
    color: '#ffffff',
    roughness: 0.52,
    metalness: 0,
    bump: 'brushed',
    wood: { light: '#6b4731', dark: '#3f2618', seed: 29 },
  },
  black: { preset: 'matte-plastic', color: '#1d1d20', roughness: 0.62, metalness: 0.05, bump: 'noise' },
  silver: { preset: 'aluminum', color: '#c5c9ce', roughness: 0.32, metalness: 0.88, bump: 'brushed' },
};

/** 程序化实木纹理（细年轮纤维，用于橡木 / 胡桃木画框） */
function createWoodGrainTexture(light: string, dark: string, seed: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rng = mulberry32(seed);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 180; i++) {
      const y = rng() * size;
      const amp = 1.5 + rng() * 5;
      const freq = 0.008 + rng() * 0.02;
      const phase = rng() * Math.PI * 2;
      ctx.strokeStyle = dark;
      ctx.globalAlpha = 0.08 + rng() * 0.22;
      ctx.lineWidth = 0.6 + rng() * 2.2;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 8) {
        const yy = y + Math.sin(x * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.08, 0.08);
  tex.needsUpdate = true;
  return tex;
}

function GalleryFrameComponent({ params, slots }: ModelRenderProps) {
  const frameColor = pStr(params, 'frameColor', 'oak');
  const frameWidth = pNum(params, 'frameWidth', 2.0);
  const matWidth = pNum(params, 'matWidth', 4.5);
  const matColor = pStr(params, 'matColor', '#f5f2ea');
  const lean = pNum(params, 'lean', 6);

  const artworkMap = slotTex(slots, 'artwork');
  const style = FRAME_STYLES[frameColor] ?? FRAME_STYLES.oak;

  const outerW = ART_W + matWidth * 2 + frameWidth * 2;
  const outerH = ART_H + matWidth * 2 + frameWidth * 2;
  const innerW = outerW - frameWidth * 2;
  const innerH = outerH - frameWidth * 2;

  // 主画框 + 内唇边（45° 斜切榫接）
  const frameGeos = useDisposableList(
    () => [
      createMiteredFrameGeometry(outerW, outerH, frameWidth, FRAME_DEPTH, 0.07),
      createMiteredFrameGeometry(
        outerW - frameWidth * 1.45,
        outerH - frameWidth * 1.45,
        0.26,
        0.36,
        0.03,
      ),
    ],
    [outerW, outerH, frameWidth],
  );
  const [mainFrameGeo, lipFrameGeo] = frameGeos;

  // 卡纸衬边（含 45° 斜切露白内芯）
  const matGeo = useDisposable(
    () =>
      matWidth > 0.05
        ? createBeveledMatGeometry(
            innerW + 0.12,
            innerH + 0.12,
            ART_W - 0.5,
            ART_H - 0.5,
            0.2,
            0.28,
          )
        : null,
    [innerW, innerH, matWidth],
  );

  // 艺术微喷画芯（极轻微纸面起伏）
  const artGeo = useDisposable(
    () =>
      createCurvedSheetGeometry({
        width: ART_W,
        height: ART_H,
        thickness: 0.024,
        segX: 12,
        segY: 16,
        deform: (u, v) => {
          const nx = (u - 0.5) * 2;
          const ny = (v - 0.5) * 2;
          return [0, 0, 0.035 * Math.cos(nx * Math.PI * 0.5) * Math.cos(ny * Math.PI * 0.5)];
        },
      }),
    [],
  );

  // 亚克力面板、背板、挂画线、D 形环与防滑垫
  const hardwareGeos = useDisposableList(() => {
    const acrylicGeo = new THREE.PlaneGeometry(innerW + 0.2, innerH + 0.2);
    const backGeo = new THREE.BoxGeometry(innerW + 0.3, innerH + 0.3, 0.18);
    const wireY = outerH * 0.28;
    const wireSpan = outerW * 0.34;
    const wireCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-wireSpan, wireY, -FRAME_DEPTH * 0.5 - 0.35),
      new THREE.Vector3(-wireSpan * 0.45, wireY + 3.6, -FRAME_DEPTH * 0.5 - 0.95),
      new THREE.Vector3(0, wireY + 4.4, -FRAME_DEPTH * 0.5 - 1.15),
      new THREE.Vector3(wireSpan * 0.45, wireY + 3.6, -FRAME_DEPTH * 0.5 - 0.95),
      new THREE.Vector3(wireSpan, wireY, -FRAME_DEPTH * 0.5 - 0.35),
    ]);
    const wireGeo = new THREE.TubeGeometry(wireCurve, 28, 0.075, 6, false);
    const ringGeo = new THREE.TorusGeometry(0.42, 0.09, 8, 18);
    const bumperGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.42, 14);
    return [acrylicGeo, backGeo, wireGeo, ringGeo, bumperGeo];
  }, [innerW, innerH, outerW, outerH]);
  const [acrylicGeo, backGeo, wireGeo, ringGeo, bumperGeo] = hardwareGeos;

  const woodTex = useDisposable(
    () =>
      style.wood
        ? createWoodGrainTexture(style.wood.light, style.wood.dark, style.wood.seed)
        : null,
    [style],
  );

  const frameMat = useTactileMaterial({
    preset: style.preset,
    color: style.color,
    map: woodTex,
    roughness: style.roughness,
    metalness: style.metalness,
    bumpKind: style.bump,
    bumpScale: frameColor === 'silver' ? 0.01 : 0.022,
    bumpRepeat: style.wood ? 5 : 8,
  });

  const lipMat = useTactileMaterial({
    preset: style.preset,
    color: style.wood ? '#f2e6d8' : new THREE.Color(style.color).multiplyScalar(1.08).getStyle(),
    map: woodTex,
    roughness: Math.max(0.24, style.roughness - 0.08),
    metalness: style.metalness,
    bumpKind: null,
  });

  const matFaceMat = useTactileMaterial({
    preset: 'paper',
    color: matColor,
    roughness: 0.9,
    bumpKind: 'paper',
    bumpScale: 0.014,
    bumpRepeat: 6,
  });

  const matBevelMat = useTactileMaterial({
    preset: 'paper',
    color: new THREE.Color(matColor).lerp(new THREE.Color('#ffffff'), 0.45).getStyle(),
    roughness: 0.94,
    bumpKind: null,
  });

  const matBoardMaterials = useMemo(
    () => [matFaceMat, matBevelMat],
    [matFaceMat, matBevelMat],
  );

  const artMat = useTactileMaterial({
    preset: 'paper',
    color: '#f6f3ec',
    map: artworkMap,
    roughness: 0.56,
    bumpKind: 'paper',
    bumpScale: 0.012,
    bumpRepeat: 5,
  });

  const acrylicMat = useDisposable(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.05,
        metalness: 0,
        transmission: 0.94,
        ior: 1.49,
        thickness: 0.2,
        transparent: true,
        opacity: 0.2,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        depthWrite: false,
      }),
    [],
  );

  const backMat = useTactileMaterial({
    preset: 'kraft',
    color: '#8a7358',
    roughness: 0.88,
    bumpKind: 'paper',
    bumpScale: 0.025,
    bumpRepeat: 3,
  });

  const wireMat = useTactileMaterial({
    preset: 'brushed-metal',
    color: '#8f949b',
    roughness: 0.35,
    metalness: 0.9,
    bumpKind: null,
  });

  const bumperMat = useTactileMaterial({
    preset: 'matte-plastic',
    color: '#262629',
    roughness: 0.92,
    bumpKind: null,
  });

  return (
    // 底部中心为旋转支点，斜靠时底边始终贴地 y = 0
    <group rotation={[-DEG(lean), 0, 0]}>
      <group position={[0, outerH * 0.5, 0]}>
        {/* 45° 榫接主画框 */}
        <mesh geometry={mainFrameGeo} material={frameMat} castShadow receiveShadow />
        {/* 内侧框唇 */}
        <mesh
          geometry={lipFrameGeo}
          material={lipMat}
          position={[0, 0, FRAME_DEPTH * 0.5 - 0.24]}
        />
        {/* 背板 */}
        <mesh
          geometry={backGeo}
          material={backMat}
          position={[0, 0, -FRAME_DEPTH * 0.5 + 0.22]}
          receiveShadow
        />
        {/* 画芯 */}
        <mesh
          geometry={artGeo}
          material={artMat}
          position={[0, 0, 0.12]}
          receiveShadow
        />
        {/* 斜切卡纸衬边 */}
        {matGeo && (
          <mesh
            geometry={matGeo}
            material={matBoardMaterials}
            position={[0, 0, 0.36]}
            castShadow
            receiveShadow
          />
        )}
        {/* 亚克力微反光面板 */}
        <mesh
          geometry={acrylicGeo}
          material={acrylicMat}
          position={[0, 0, 0.62]}
        />
        {/* 背面挂画钢丝与 D 形挂环 */}
        <mesh geometry={wireGeo} material={wireMat} castShadow />
        <mesh
          geometry={ringGeo}
          material={wireMat}
          position={[-outerW * 0.34, outerH * 0.28, -FRAME_DEPTH * 0.5 - 0.22]}
        />
        <mesh
          geometry={ringGeo}
          material={wireMat}
          position={[outerW * 0.34, outerH * 0.28, -FRAME_DEPTH * 0.5 - 0.22]}
        />
        {/* 底部防滑软垫 */}
        <mesh
          geometry={bumperGeo}
          material={bumperMat}
          position={[-outerW * 0.36, -outerH * 0.5 + 2.2, -FRAME_DEPTH * 0.5 - 0.2]}
          rotation={[Math.PI * 0.5, 0, 0]}
        />
        <mesh
          geometry={bumperGeo}
          material={bumperMat}
          position={[outerW * 0.36, -outerH * 0.5 + 2.2, -FRAME_DEPTH * 0.5 - 0.2]}
          rotation={[Math.PI * 0.5, 0, 0]}
        />
      </group>
    </group>
  );
}

export const GALLERY_FRAME_MODEL: ModelDefinition = {
  id: 'print-gallery-frame',
  name: 'Gallery Picture Frame',
  nameZh: '画廊装裱画框',
  category: 'print',
  tags: ['画框', '装裱', '卡纸', '画廊', '斜靠', '艺术微喷'],
  blurb: '45° 榫接窄框配斜切露白卡纸与微反光亚克力，斜靠墙角的画廊一角。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -22, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 125,
  slots: [
    {
      id: 'artwork',
      label: '画芯作品',
      accept: 'image',
      aspect: ART_W / ART_H,
      roughness: 0.56,
    },
  ],
  params: [
    {
      key: 'frameColor',
      label: '画框材质',
      type: 'select',
      default: 'oak',
      group: '画框',
      options: [
        { value: 'oak', label: '原木橡木' },
        { value: 'walnut', label: '深胡桃木' },
        { value: 'black', label: '极简哑黑' },
        { value: 'silver', label: '拉丝银铝' },
      ],
    },
    {
      key: 'frameWidth',
      label: '框条宽度',
      type: 'slider',
      default: 2.0,
      min: 1,
      max: 4,
      step: 0.1,
      unit: 'cm',
      group: '画框',
    },
    {
      key: 'matWidth',
      label: '卡纸宽度',
      type: 'slider',
      default: 4.5,
      min: 0,
      max: 8,
      step: 0.5,
      unit: 'cm',
      group: '卡纸',
    },
    {
      key: 'matColor',
      label: '卡纸颜色',
      type: 'color',
      default: '#f5f2ea',
      group: '卡纸',
    },
    {
      key: 'lean',
      label: '斜靠角度',
      type: 'slider',
      default: 6,
      min: 0,
      max: 15,
      step: 0.5,
      unit: '°',
      group: '陈列',
    },
  ],
  Component: GalleryFrameComponent,
};
