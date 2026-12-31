import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  DEG,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useDisposableList,
  useTactileMaterial,
} from './shared';

const PAGE_W = 21;
const PAGE_H = 28;
const LAYERS_PER_SIDE = 10;

const PAPER_TONES: Record<string, { page: string; edge: string }> = {
  bone: { page: '#f5f1e8', edge: '#e8e2d5' },
  cream: { page: '#efe3ca', edge: '#e2d4b7' },
  recycled: { page: '#dcd8ce', edge: '#cbc6ba' },
};

/**
 * 生成单侧杂志内页薄壳（XZ 平面，法线朝 +Y）：
 * - 书脊位于 x = 0，外侧边缘位于 x = side * pageW
 * - 顶部位于 z = -pageH/2，底部位于 z = +pageH/2
 * - 左右页 UV 均为 0..1 正向俯视不镜像
 */
function createMagazinePageGeometry(opts: {
  side: -1 | 1;
  layerT: number; // 0 = 最底层贴封面, 1 = 最顶页
  openAngle: number;
  pageCurl: number;
  segX: number;
  segZ: number;
  thickness: number;
}): THREE.BufferGeometry {
  const { side, layerT, openAngle, pageCurl, segX, segZ, thickness } = opts;
  const tilt = DEG((180 - openAngle) * 0.5);
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  // 下层页略短，形成自然阶梯纸叠切口
  const trimInset = (1 - layerT) * 0.22;
  const effW = PAGE_W - trimInset;
  const effH = PAGE_H - trimInset * 0.6;

  const evalPt = (t: number, s: number): THREE.Vector3 => {
    // t: 0(书脊)..1(外缘), s: 0(底部 +Z)..1(顶部 -Z)
    const dist = t * effW;
    const x = side * (0.22 + dist * cosT);
    const z = (0.5 - s) * effH;

    // 书脊凹槽弧形隆起 + 外缘微翘 + 翻页角轻盈起伏
    const gutterArch = 1.05 * (1 - Math.exp(-t * 8.5)) * Math.exp(-t * 2.1);
    const outerLift = pageCurl * 1.15 * Math.pow(t, 2.5);
    const cornerFlutter =
      pageCurl * 0.55 * Math.pow(t, 2.2) * Math.pow(Math.abs(s - 0.5) * 2, 2.2);
    const stackLift = layerT * 0.52 * (0.25 + 0.75 * Math.pow(t, 0.65));
    const baseTiltY = dist * sinT;

    const y = 0.42 + baseTiltY + gutterArch + outerLift + cornerFlutter + stackLift;
    return new THREE.Vector3(x, y, z);
  };

  const cols = segX + 1;
  const rows = segZ + 1;
  const eps = 1e-3;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // 顶面 (+Y)
  for (let iz = 0; iz < rows; iz++) {
    const s = iz / segZ;
    for (let ix = 0; ix < cols; ix++) {
      const t = ix / segX;
      const p = evalPt(t, s);
      const ptR = evalPt(Math.min(1, t + eps), s);
      const ptL = evalPt(Math.max(0, t - eps), s);
      const ptU = evalPt(t, Math.min(1, s + eps));
      const ptD = evalPt(t, Math.max(0, s - eps));
      const dt = ptR.sub(ptL);
      const ds = ptU.sub(ptD);
      const n = new THREE.Vector3().crossVectors(ds, dt).normalize();
      if (side < 0) n.negate();
      if (n.y < 0) n.negate();

      positions.push(p.x, p.y + thickness * 0.5, p.z);
      normals.push(n.x, n.y, n.z);
      // 左页外缘为 u=0，书脊为 u=1；右页书脊为 u=0，外缘为 u=1
      const u = side > 0 ? t : 1 - t;
      uvs.push(u, s);
    }
  }
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (side > 0) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  // 外缘与上下切口（薄纸侧边，增强纸叠层次）
  const addSide = (pathT: [number, number][], outX: number, outZ: number, flip: boolean) => {
    const base = positions.length / 3;
    for (let k = 0; k < pathT.length; k++) {
      const [t, s] = pathT[k];
      const p = evalPt(t, s);
      const f = k / Math.max(1, pathT.length - 1);
      positions.push(p.x, p.y + thickness * 0.5, p.z);
      normals.push(outX, 0, outZ);
      uvs.push(f, 1);
      positions.push(p.x, p.y - thickness * 0.5, p.z);
      normals.push(outX, 0, outZ);
      uvs.push(f, 0);
    }
    for (let k = 0; k < pathT.length - 1; k++) {
      const a = base + k * 2;
      if (flip) {
        indices.push(a, a + 3, a + 1, a, a + 2, a + 3);
      } else {
        indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
  };
  const foreEdge: [number, number][] = [];
  const topEdge: [number, number][] = [];
  const bottomEdge: [number, number][] = [];
  for (let iz = 0; iz < rows; iz++) foreEdge.push([1, iz / segZ]);
  for (let ix = 0; ix < cols; ix++) {
    topEdge.push([ix / segX, 1]);
    bottomEdge.push([ix / segX, 0]);
  }
  addSide(foreEdge, side, 0, side < 0);
  addSide(topEdge, 0, -1, side > 0);
  addSide(bottomEdge, 0, 1, side < 0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function MagazineOpenComponent({ params, slots }: ModelRenderProps) {
  const openAngle = pNum(params, 'openAngle', 165);
  const pageCurl = pNum(params, 'pageCurl', 0.35);
  const paperTone = pStr(params, 'paperTone', 'bone');
  const leftMap = slotTex(slots, 'leftPage');
  const rightMap = slotTex(slots, 'rightPage');

  const tone = PAPER_TONES[paperTone] ?? PAPER_TONES.bone;

  // 每侧 10 层薄壳：顶层高精度承接贴图，下 9 层营造纸叠厚度
  const leftLayers = useDisposableList(
    () =>
      Array.from({ length: LAYERS_PER_SIDE }, (_, i) => {
        const isTop = i === LAYERS_PER_SIDE - 1;
        return createMagazinePageGeometry({
          side: -1,
          layerT: i / (LAYERS_PER_SIDE - 1),
          openAngle,
          pageCurl,
          segX: isTop ? 22 : 10,
          segZ: isTop ? 18 : 8,
          thickness: isTop ? 0.032 : 0.026,
        });
      }),
    [openAngle, pageCurl],
  );

  const rightLayers = useDisposableList(
    () =>
      Array.from({ length: LAYERS_PER_SIDE }, (_, i) => {
        const isTop = i === LAYERS_PER_SIDE - 1;
        return createMagazinePageGeometry({
          side: 1,
          layerT: i / (LAYERS_PER_SIDE - 1),
          openAngle,
          pageCurl,
          segX: isTop ? 22 : 10,
          segZ: isTop ? 18 : 8,
          thickness: isTop ? 0.032 : 0.026,
        });
      }),
    [openAngle, pageCurl],
  );

  // 软封底与书脊包覆（贴地 y = 0）
  const coverGeos = useDisposableList(() => {
    const boardGeo = new THREE.BoxGeometry(PAGE_W + 0.35, 0.06, PAGE_H + 0.4);
    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.55, 0.32, 0),
      new THREE.Vector3(-0.25, 0.08, 0),
      new THREE.Vector3(0, 0.03, 0),
      new THREE.Vector3(0.25, 0.08, 0),
      new THREE.Vector3(0.55, 0.32, 0),
    ]);
    const spineGeo = new THREE.TubeGeometry(spineCurve, 12, 0.07, 8, false);
    spineGeo.scale(1, 1, (PAGE_H + 0.4) / 0.14);
    spineGeo.translate(0, 0.05, 0);
    spineGeo.computeVertexNormals();
    return [boardGeo, spineGeo];
  }, []);
  const [coverBoardGeo, spineTubeGeo] = coverGeos;

  const leftTopMat = useTactileMaterial({
    preset: 'paper',
    color: tone.page,
    map: leftMap,
    roughness: 0.56,
    bumpKind: 'paper',
    bumpScale: 0.012,
    bumpRepeat: 4,
  });
  const rightTopMat = useTactileMaterial({
    preset: 'paper',
    color: tone.page,
    map: rightMap,
    roughness: 0.56,
    bumpKind: 'paper',
    bumpScale: 0.012,
    bumpRepeat: 4,
  });
  const innerPageMat = useTactileMaterial({
    preset: 'paper',
    color: tone.edge,
    roughness: 0.72,
    side: THREE.DoubleSide,
    bumpKind: 'paper',
    bumpScale: 0.016,
    bumpRepeat: 4,
  });
  const coverMat = useTactileMaterial({
    preset: 'paper',
    color: '#26262b',
    roughness: 0.65,
    bumpKind: 'paper',
    bumpScale: 0.02,
    bumpRepeat: 3,
  });

  const tiltRad = DEG((180 - openAngle) * 0.5);
  const halfBoard = (PAGE_W + 0.35) * 0.5;

  return (
    <group>
      {/* 左右软封底（随摊开角度倾斜） */}
      <mesh
        geometry={coverBoardGeo}
        material={coverMat}
        position={[-(0.22 + halfBoard * Math.cos(tiltRad)), 0.34 + halfBoard * Math.sin(tiltRad), 0]}
        rotation={[0, 0, -tiltRad]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={coverBoardGeo}
        material={coverMat}
        position={[0.22 + halfBoard * Math.cos(tiltRad), 0.34 + halfBoard * Math.sin(tiltRad), 0]}
        rotation={[0, 0, tiltRad]}
        castShadow
        receiveShadow
      />
      {/* 书脊底部弧形桥 */}
      <mesh geometry={spineTubeGeo} material={coverMat} castShadow receiveShadow />

      {/* 左侧 10 层书页 */}
      {leftLayers.map((geo, i) => (
        <mesh
          key={`L${i}`}
          geometry={geo}
          material={i === LAYERS_PER_SIDE - 1 ? leftTopMat : innerPageMat}
          castShadow={i === LAYERS_PER_SIDE - 1}
          receiveShadow
        />
      ))}
      {/* 右侧 10 层书页 */}
      {rightLayers.map((geo, i) => (
        <mesh
          key={`R${i}`}
          geometry={geo}
          material={i === LAYERS_PER_SIDE - 1 ? rightTopMat : innerPageMat}
          castShadow={i === LAYERS_PER_SIDE - 1}
          receiveShadow
        />
      ))}
    </group>
  );
}

export const MAGAZINE_OPEN_MODEL: ModelDefinition = {
  id: 'print-magazine-open',
  name: 'Open Indie Magazine',
  nameZh: '摊开独立杂志',
  category: 'print',
  tags: ['杂志', '跨页', '独立出版', 'Zine', '画册', '内页'],
  blurb: '书脊自然凹陷与十层纸叠侧切，还原独立刊物摊在案头的呼吸感。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 105,
  slots: [
    {
      id: 'leftPage',
      label: '左页版面',
      accept: 'both',
      aspect: PAGE_W / PAGE_H,
      roughness: 0.56,
    },
    {
      id: 'rightPage',
      label: '右页版面',
      accept: 'both',
      aspect: PAGE_W / PAGE_H,
      roughness: 0.56,
    },
  ],
  params: [
    {
      key: 'openAngle',
      label: '摊开角度',
      type: 'slider',
      default: 165,
      min: 120,
      max: 180,
      step: 1,
      unit: '°',
      group: '装订',
    },
    {
      key: 'pageCurl',
      label: '页面弧度',
      type: 'slider',
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.05,
      group: '装订',
    },
    {
      key: 'paperTone',
      label: '内页纸色',
      type: 'select',
      default: 'bone',
      group: '纸张',
      options: [
        { value: 'bone', label: '骨白纯质' },
        { value: 'cream', label: '暖调米黄' },
        { value: 'recycled', label: '再生灰纸' },
      ],
    },
  ],
  Component: MagazineOpenComponent,
};
