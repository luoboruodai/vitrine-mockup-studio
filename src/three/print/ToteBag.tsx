import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  createRoundedRectShape,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useDisposableList,
  useTactileMaterial,
} from './shared';

const BAG_COLORS: Record<string, string> = {
  natural: '#e7dfcd',
  black: '#1e1e22',
  olive: '#5b6347',
};

interface BagDims {
  width: number;
  height: number;
  fullness: number;
}

/** 帆布袋参数化表面：u ∈ [0,1] 左→右，v ∈ [0,1] 底→顶，side = +1 正面 / -1 背面 */
function evalBagSurface(u: number, v: number, side: 1 | -1, dims: BagDims): THREE.Vector3 {
  const { width, height, fullness } = dims;
  // 上窄下宽微鼓轮廓
  const wScale = 0.955 + 0.065 * Math.sin(Math.pow(v, 0.85) * Math.PI * 0.82);
  const w = width * wScale;
  const x = (u - 0.5) * w;

  // 底角微提（装物后底部自然垂坠，底中保持 y = 0）
  const cornerTuck = fullness * 0.85 * Math.pow(Math.abs(u - 0.5) * 2, 2.4) * Math.pow(1 - v, 2.2);
  const y = v * height + cornerTuck;

  // 厚度包络：侧缝与上下收口，中下部鼓胀
  const baseHalf = 0.55 + fullness * 4.6;
  const vEnv = 0.28 + 0.72 * Math.sin(Math.pow(v, 0.78) * Math.PI);
  const uEnv = Math.pow(Math.max(0, Math.sin(u * Math.PI)), 0.42);
  let hz = baseHalf * vEnv * uEnv;

  // 提手拉扯产生的斜向软折痕与袋口微凹
  const pullL = Math.exp(-Math.pow(u - (0.27 - (1 - v) * 0.08), 2) / 0.0035);
  const pullR = Math.exp(-Math.pow(u - (0.73 + (1 - v) * 0.08), 2) / 0.0035);
  const crease = -0.24 * (0.35 + fullness * 0.65) * (pullL + pullR) * Math.sin(v * Math.PI);
  const topSag = -0.32 * Math.sin(u * Math.PI) * THREE.MathUtils.smoothstep(v, 0.62, 1.0);
  // 帆布自然微皱
  const wrinkle =
    0.08 * Math.sin(u * 11.0 + v * 6.5) * Math.sin(v * Math.PI) * (0.4 + fullness * 0.6);

  hz = Math.max(0.06, hz + crease + topSag + wrinkle);
  const z = side * hz * (side > 0 ? 1 : 0.92);
  return new THREE.Vector3(x, y, z);
}

function evalBagNormal(u: number, v: number, side: 1 | -1, dims: BagDims): THREE.Vector3 {
  const e = 1e-3;
  const pR = evalBagSurface(Math.min(1, u + e), v, side, dims);
  const pL = evalBagSurface(Math.max(0, u - e), v, side, dims);
  const pU = evalBagSurface(u, Math.min(1, v + e), side, dims);
  const pD = evalBagSurface(u, Math.max(0, v - e), side, dims);
  const du = pR.sub(pL);
  const dv = pU.sub(pD);
  const n = new THREE.Vector3().crossVectors(du, dv).normalize();
  if (side < 0) n.negate();
  return n;
}

/** 构建完整袋身（前片 + 后片 + 两侧内折风琴边 + 底部 + 袋口翻边） */
function createToteBodyGeometry(dims: BagDims): THREE.BufferGeometry {
  const segU = 28;
  const segV = 24;
  const segD = 6;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addPanel = (side: 1 | -1) => {
    const base = positions.length / 3;
    const cols = segU + 1;
    const rows = segV + 1;
    for (let iv = 0; iv < rows; iv++) {
      const v = iv / segV;
      for (let iu = 0; iu < cols; iu++) {
        const u = iu / segU;
        const p = evalBagSurface(u, v, side, dims);
        const n = evalBagNormal(u, v, side, dims);
        positions.push(p.x, p.y, p.z);
        normals.push(n.x, n.y, n.z);
        uvs.push(side > 0 ? u : 1 - u, v);
      }
    }
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = base + iv * cols + iu;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (side > 0) {
          indices.push(a, b, d, a, d, c);
        } else {
          indices.push(a, d, b, a, c, d);
        }
      }
    }
  };

  addPanel(1);
  addPanel(-1);

  // 两侧内折风琴边（u = 0 左侧，u = 1 右侧）
  const addGusset = (uSide: 0 | 1) => {
    const base = positions.length / 3;
    const cols = segD + 1;
    const rows = segV + 1;
    const outX = uSide === 0 ? -1 : 1;
    for (let iv = 0; iv < rows; iv++) {
      const v = iv / segV;
      const pf = evalBagSurface(uSide, v, 1, dims);
      const pb = evalBagSurface(uSide, v, -1, dims);
      for (let id = 0; id < cols; id++) {
        const t = id / segD; // 0(前)..1(后)
        const p = new THREE.Vector3().lerpVectors(pf, pb, t);
        // 中部向内折入风琴褶
        const pinch = Math.sin(t * Math.PI) * (0.65 - dims.fullness * 0.35) * Math.sin(v * Math.PI * 0.85 + 0.15);
        p.x -= outX * pinch;
        positions.push(p.x, p.y, p.z);
        normals.push(outX, 0, 0);
        uvs.push(t, v);
      }
    }
    for (let iv = 0; iv < segV; iv++) {
      for (let id = 0; id < segD; id++) {
        const a = base + iv * cols + id;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (uSide === 0) {
          indices.push(a, d, b, a, c, d);
        } else {
          indices.push(a, b, d, a, d, c);
        }
      }
    }
  };
  addGusset(0);
  addGusset(1);

  // 底部封底（v = 0）
  {
    const base = positions.length / 3;
    const cols = segU + 1;
    const rows = segD + 1;
    for (let id = 0; id < rows; id++) {
      const t = id / segD;
      for (let iu = 0; iu < cols; iu++) {
        const u = iu / segU;
        const pf = evalBagSurface(u, 0, 1, dims);
        const pb = evalBagSurface(u, 0, -1, dims);
        const p = new THREE.Vector3().lerpVectors(pf, pb, t);
        positions.push(p.x, p.y, p.z);
        normals.push(0, -1, 0);
        uvs.push(u, t);
      }
    }
    for (let id = 0; id < segD; id++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = base + id * cols + iu;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, d, b, a, c, d);
      }
    }
  }

  // 袋口翻边（顶部 2.4cm 加厚折边环，连接前后片顶缘）
  {
    const base = positions.length / 3;
    const rimPts: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      rimPts.push({ p: evalBagSurface(u, 1, 1, dims), n: evalBagNormal(u, 1, 1, dims) });
    }
    for (let i = 1; i <= segD; i++) {
      const t = i / segD;
      const pf = evalBagSurface(1, 1, 1, dims);
      const pb = evalBagSurface(1, 1, -1, dims);
      rimPts.push({ p: new THREE.Vector3().lerpVectors(pf, pb, t), n: new THREE.Vector3(1, 0.3, 0).normalize() });
    }
    for (let i = 1; i <= segU; i++) {
      const u = 1 - i / segU;
      rimPts.push({ p: evalBagSurface(u, 1, -1, dims), n: evalBagNormal(u, 1, -1, dims) });
    }
    for (let i = 1; i < segD; i++) {
      const t = i / segD;
      const pb = evalBagSurface(0, 1, -1, dims);
      const pf = evalBagSurface(0, 1, 1, dims);
      rimPts.push({ p: new THREE.Vector3().lerpVectors(pb, pf, t), n: new THREE.Vector3(-1, 0.3, 0).normalize() });
    }
    const count = rimPts.length;
    for (let i = 0; i <= count; i++) {
      const rp = rimPts[i % count];
      // 外翻边上下缘（宽 2.4cm，微凸 0.14cm）
      positions.push(rp.p.x + rp.n.x * 0.14, rp.p.y, rp.p.z + rp.n.z * 0.14);
      normals.push(rp.n.x, rp.n.y, rp.n.z);
      uvs.push(i / count, 1);
      positions.push(rp.p.x + rp.n.x * 0.1, rp.p.y - 2.4, rp.p.z + rp.n.z * 0.1);
      normals.push(rp.n.x, rp.n.y, rp.n.z);
      uvs.push(i / count, 0);
    }
    for (let i = 0; i < count; i++) {
      const a = base + i * 2;
      indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/** 贴合袋身前片曲面的 3:4 丝网印区域（标准 0..1 正向 UV） */
function createTotePrintPatchGeometry(dims: BagDims): THREE.BufferGeometry {
  const printW = dims.width * 0.68;
  const printH = (printW * 4) / 3;
  const u0 = 0.16;
  const u1 = 0.84;
  const vSpan = Math.min(0.78, printH / dims.height);
  const vCenter = 0.46;
  const v0 = Math.max(0.08, vCenter - vSpan * 0.5);
  const v1 = Math.min(0.88, v0 + vSpan);

  const segU = 20;
  const segV = 24;
  const cols = segU + 1;
  const rows = segV + 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv < rows; iv++) {
    const tv = iv / segV;
    const v = v0 + tv * (v1 - v0);
    for (let iu = 0; iu < cols; iu++) {
      const tu = iu / segU;
      const u = u0 + tu * (u1 - u0);
      const p = evalBagSurface(u, v, 1, dims);
      const n = evalBagNormal(u, v, 1, dims);
      positions.push(p.x + n.x * 0.035, p.y + n.y * 0.035, p.z + n.z * 0.035);
      normals.push(n.x, n.y, n.z);
      uvs.push(tu, tv);
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

const TAB_ANCHORS: { side: 1 | -1; u: number }[] = [
  { side: 1, u: 0.27 },
  { side: 1, u: 0.73 },
  { side: -1, u: 0.27 },
  { side: -1, u: 0.73 },
];

/** 贴合袋身曲面的提手加固贴布（0.05cm 外偏，正反面法线与绕序一致） */
function createConformalTabGeometry(uCenter: number, side: 1 | -1, dims: BagDims): THREE.BufferGeometry {
  const segU = 8;
  const segV = 10;
  const du = 0.04;
  const dv = 0.044;
  const vC = 0.91;
  const cols = segU + 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let iv = 0; iv <= segV; iv++) {
    const v = Math.max(0.02, Math.min(0.99, vC + (iv / segV - 0.5) * 2 * dv));
    for (let iu = 0; iu <= segU; iu++) {
      const u = Math.max(0.02, Math.min(0.98, uCenter + (iu / segU - 0.5) * 2 * du));
      const p = evalBagSurface(u, v, side, dims);
      const n = evalBagNormal(u, v, side, dims);
      positions.push(p.x + n.x * 0.05, p.y + n.y * 0.05, p.z + n.z * 0.05);
      normals.push(n.x, n.y, n.z);
      uvs.push(iu / segU, iv / segV);
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (side > 0) indices.push(a, b, d, a, d, c);
      else indices.push(a, d, b, a, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/** 扁织带提手（沿悬链拱线挤出扁圆角截面） */
function createStrapGeometry(
  dims: BagDims,
  side: 1 | -1,
  strapLength: number,
): THREE.ExtrudeGeometry {
  const uL = 0.27;
  const uR = 0.73;
  const pL = evalBagSurface(uL, 0.92, side, dims);
  const pR = evalBagSurface(uR, 0.92, side, dims);
  const nL = evalBagNormal(uL, 0.92, side, dims);
  const nR = evalBagNormal(uR, 0.92, side, dims);
  const start = pL.clone().addScaledVector(nL, 0.16);
  const end = pR.clone().addScaledVector(nR, 0.16);

  const apexY = dims.height + strapLength;
  const midZ = side * (0.8 + dims.fullness * 0.6);
  const curve = new THREE.CatmullRomCurve3([
    start,
    new THREE.Vector3(start.x * 0.96, start.y + 2.6, start.z + side * 0.25),
    new THREE.Vector3(start.x * 0.62, dims.height + strapLength * 0.72, midZ),
    new THREE.Vector3(0, apexY, midZ * 0.65),
    new THREE.Vector3(end.x * 0.62, dims.height + strapLength * 0.72, midZ),
    new THREE.Vector3(end.x * 0.96, end.y + 2.6, end.z + side * 0.25),
    end,
  ]);

  const profile = createRoundedRectShape(2.5, 0.22, 0.09);
  return new THREE.ExtrudeGeometry(profile, {
    steps: 44,
    bevelEnabled: false,
    extrudePath: curve,
    curveSegments: 4,
  });
}

function ToteBagComponent({ params, slots }: ModelRenderProps) {
  const bagColor = pStr(params, 'bagColor', 'natural');
  const bagWidth = pNum(params, 'bagWidth', 36);
  const bagHeight = pNum(params, 'bagHeight', 40);
  const strapLength = pNum(params, 'strapLength', 27);
  const fullness = pNum(params, 'fullness', 0.45);
  const printMap = slotTex(slots, 'printArea');

  const colorHex = BAG_COLORS[bagColor] ?? BAG_COLORS.natural;
  const dims: BagDims = { width: bagWidth, height: bagHeight, fullness };

  const bodyGeo = useDisposable(
    () => createToteBodyGeometry(dims),
    [bagWidth, bagHeight, fullness],
  );

  const printPatchGeo = useDisposable(
    () => createTotePrintPatchGeometry(dims),
    [bagWidth, bagHeight, fullness],
  );

  const strapGeos = useDisposableList(
    () => [
      createStrapGeometry(dims, 1, strapLength),
      createStrapGeometry(dims, -1, strapLength),
    ],
    [bagWidth, bagHeight, fullness, strapLength],
  );
  const [frontStrapGeo, backStrapGeo] = strapGeos;

  // 侧边车线滚边
  const detailGeos = useDisposableList(() => {
    const seamL = new THREE.CatmullRomCurve3(
      Array.from({ length: 13 }, (_, i) => evalBagSurface(0, i / 12, 1, dims)),
    );
    const seamR = new THREE.CatmullRomCurve3(
      Array.from({ length: 13 }, (_, i) => evalBagSurface(1, i / 12, 1, dims)),
    );
    return [
      new THREE.TubeGeometry(seamL, 20, 0.055, 6, false),
      new THREE.TubeGeometry(seamR, 20, 0.055, 6, false),
    ];
  }, [bagWidth, bagHeight, fullness]);
  const [seamLGeo, seamRGeo] = detailGeos;

  // 提手根部打枣加固贴布（贴合袋面曲率，避免平贴布片边角切入帆布）
  const tabGeos = useDisposableList(
    () => TAB_ANCHORS.map((a) => createConformalTabGeometry(a.u, a.side, dims)),
    [bagWidth, bagHeight, fullness],
  );

  const canvasMat = useTactileMaterial({
    preset: 'fabric',
    color: colorHex,
    roughness: 0.9,
    bumpKind: 'fabric',
    bumpScale: 0.04,
    bumpRepeat: 10,
    sheen: 0.25,
  });

  const strapMat = useTactileMaterial({
    preset: 'fabric',
    color: new THREE.Color(colorHex).multiplyScalar(0.94).getStyle(),
    roughness: 0.92,
    bumpKind: 'ribbed',
    bumpScale: 0.035,
    bumpRepeat: 6,
  });

  const seamMat = useTactileMaterial({
    preset: 'fabric',
    color: new THREE.Color(colorHex).multiplyScalar(0.78).getStyle(),
    roughness: 0.94,
    bumpKind: null,
  });

  const printMat = useTactileMaterial({
    preset: 'fabric',
    color: '#ffffff',
    map: printMap,
    roughness: 0.86,
    bumpKind: 'fabric',
    bumpScale: 0.032,
    bumpRepeat: 8,
    polygonOffset: true,
  });

  return (
    <group>
      <mesh geometry={bodyGeo} material={canvasMat} castShadow receiveShadow />
      {/* 扁织带前后提手 */}
      <mesh geometry={frontStrapGeo} material={strapMat} castShadow receiveShadow />
      <mesh geometry={backStrapGeo} material={strapMat} castShadow receiveShadow />
      {/* 侧边车线压痕 */}
      <mesh geometry={seamLGeo} material={seamMat} />
      <mesh geometry={seamRGeo} material={seamMat} />
      {/* 四处提手加固贴布 */}
      {tabGeos.map((geo, i) => (
        <mesh key={i} geometry={geo} material={strapMat} receiveShadow />
      ))}
      {/* 正面 3:4 印花区（仅放置素材时显示） */}
      {printMap && (
        <mesh geometry={printPatchGeo} material={printMat} receiveShadow />
      )}
    </group>
  );
}

export const TOTE_BAG_MODEL: ModelDefinition = {
  id: 'print-tote-bag',
  name: 'Canvas Tote Bag',
  nameZh: '帆布手提袋',
  category: 'print',
  tags: ['帆布包', '手提袋', 'Tote', '周边', '画廊', '丝网印'],
  blurb: '原胚帆布配扁织带悬链提手，侧缝车线与微鼓袋身盛满看展后的画册。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -16, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 165,
  slots: [
    {
      id: 'printArea',
      label: '正面印花区',
      accept: 'image',
      aspect: 3 / 4,
      roughness: 0.86,
    },
  ],
  params: [
    {
      key: 'bagColor',
      label: '帆布颜色',
      type: 'select',
      default: 'natural',
      group: '袋身',
      options: [
        { value: 'natural', label: '原胚米白' },
        { value: 'black', label: '墨黑帆布' },
        { value: 'olive', label: '橄榄绿' },
      ],
    },
    {
      key: 'bagWidth',
      label: '袋身宽度',
      type: 'slider',
      default: 36,
      min: 28,
      max: 44,
      step: 1,
      unit: 'cm',
      group: '尺寸',
    },
    {
      key: 'bagHeight',
      label: '袋身高度',
      type: 'slider',
      default: 40,
      min: 32,
      max: 46,
      step: 1,
      unit: 'cm',
      group: '尺寸',
    },
    {
      key: 'strapLength',
      label: '提手长度',
      type: 'slider',
      default: 27,
      min: 18,
      max: 36,
      step: 1,
      unit: 'cm',
      group: '尺寸',
    },
    {
      key: 'fullness',
      label: '鼓胀程度',
      type: 'slider',
      default: 0.45,
      min: 0,
      max: 1,
      step: 0.05,
      group: '袋身',
    },
  ],
  Component: ToteBagComponent,
};
