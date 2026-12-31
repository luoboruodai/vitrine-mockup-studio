import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  createRingWearTexture,
  createVinylGrooveTexture,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useDisposableList,
  useTactileMaterial,
} from './shared';

const SLEEVE_SIZE = 31.5;
const SLEEVE_D = 0.46;
const DISC_R = 15.1;
const DISC_T = 0.18;
const LABEL_R = 4.95;
const HOLE_R = 0.36;

const DISC_STYLES: Record<
  string,
  {
    preset: 'vinyl' | 'glass' | 'gloss-plastic';
    color: string;
    roughness: number;
    opacity: number;
    transmission?: number;
    clearcoat?: number;
  }
> = {
  black: { preset: 'vinyl', color: '#101013', roughness: 0.24, opacity: 1, clearcoat: 0.85 },
  clear: { preset: 'glass', color: '#dfeaec', roughness: 0.12, opacity: 0.48, transmission: 0.86 },
  amber: { preset: 'glass', color: '#c46822', roughness: 0.16, opacity: 0.78, transmission: 0.62 },
  milky: { preset: 'gloss-plastic', color: '#ece4d5', roughness: 0.28, opacity: 1, clearcoat: 0.6 },
};

/** 黑胶碟片：Lathe 车削外缘凸起与标签槽，极坐标平面 UV 承接同心纹贴图 */
function createVinylDiscGeometry(): THREE.LatheGeometry {
  const h = DISC_T * 0.5;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(HOLE_R, h * 0.96),
    new THREE.Vector2(LABEL_R, h * 0.96),
    new THREE.Vector2(LABEL_R + 0.08, h * 0.82),
    new THREE.Vector2(LABEL_R + 0.22, h * 0.92),
    new THREE.Vector2(DISC_R - 0.28, h * 0.9),
    new THREE.Vector2(DISC_R - 0.14, h),
    new THREE.Vector2(DISC_R, h),
    new THREE.Vector2(DISC_R, -h),
    new THREE.Vector2(DISC_R - 0.14, -h),
    new THREE.Vector2(DISC_R - 0.28, -h * 0.9),
    new THREE.Vector2(LABEL_R + 0.22, -h * 0.92),
    new THREE.Vector2(LABEL_R + 0.08, -h * 0.82),
    new THREE.Vector2(LABEL_R, -h * 0.96),
    new THREE.Vector2(HOLE_R, -h * 0.96),
  ];
  const geo = new THREE.LatheGeometry(profile, 72);
  // 使碟片立于 XY 平面，轴线沿 Z
  geo.rotateX(Math.PI * 0.5);

  // 重写 UV 为正面平面极坐标 0..1，使同心圆沟槽贴图精确对齐
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, 0.5 + x / (DISC_R * 2), 0.5 + y / (DISC_R * 2));
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** 带圆形开窗的双片内袋（前后两片纸夹住碟片，互不穿模，窗孔露出唱片圆标） */
function createInnerSleeveGeometry(size: number): THREE.BufferGeometry {
  const half = size * 0.5;
  const plyT = 0.016;
  const plyOffset = DISC_T * 0.5 + 0.026;
  const plies: THREE.BufferGeometry[] = [];
  for (const sign of [1, -1] as const) {
    const shape = new THREE.Shape();
    shape.moveTo(-half, -half);
    shape.lineTo(half, -half);
    shape.lineTo(half, half);
    shape.lineTo(-half, half);
    shape.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, LABEL_R * 0.86, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const ply = new THREE.ExtrudeGeometry(shape, {
      depth: plyT,
      bevelEnabled: false,
      curveSegments: 40,
    });
    const zc = sign * plyOffset;
    ply.translate(0, 0, zc - plyT * 0.5);
    const nonIdx = ply.toNonIndexed();
    ply.dispose();
    plies.push(nonIdx);
  }
  const merged = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const total = plies.reduce((s, g) => s + (g.getAttribute(name)?.array.length ?? 0), 0);
    const arr = new Float32Array(total);
    let off = 0;
    for (const g of plies) {
      const a = g.getAttribute(name);
      if (a) {
        arr.set(a.array as Float32Array, off);
        off += a.array.length;
      }
    }
    merged.setAttribute(name, new THREE.BufferAttribute(arr, name === 'uv' ? 2 : 3));
  }
  for (const g of plies) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function VinylSleeveComponent({ params, slots }: ModelRenderProps) {
  const discOut = pNum(params, 'discOut', 0.48);
  const discColor = pStr(params, 'discColor', 'black');
  const sleeveWear = pNum(params, 'sleeveWear', 0.2);

  const frontMap = slotTex(slots, 'sleeveFront');
  const labelMap = slotTex(slots, 'label');
  const backMap = slotTex(slots, 'backCover');

  const discStyle = DISC_STYLES[discColor] ?? DISC_STYLES.black;
  const halfS = SLEEVE_SIZE * 0.5;

  // 封套前后微翘纸板（开口侧均在 +X）
  const jacketPanelGeo = useDisposable(() => {
    const makePanel = (xSign: 1 | -1) => {
      const geo = new THREE.PlaneGeometry(SLEEVE_SIZE, SLEEVE_SIZE, 14, 14);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const nx = (x * xSign) / halfS;
        const ny = y / halfS;
        const openBulge = 0.06 * Math.max(0, nx) * (1 - ny * ny);
        const cornerCurl = sleeveWear * 0.28 * Math.pow(Math.abs(nx * ny), 2.2);
        pos.setZ(i, openBulge + cornerCurl);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      return geo;
    };
    return makePanel(1);
  }, [halfS, sleeveWear]);

  const jacketBackGeo = useDisposable(() => {
    const geo = new THREE.PlaneGeometry(SLEEVE_SIZE, SLEEVE_SIZE, 14, 14);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      // 背面绕 Y 旋转 180°，本地 -X 对应世界 +X 开口侧
      const nx = -x / halfS;
      const ny = y / halfS;
      const openBulge = 0.06 * Math.max(0, nx) * (1 - ny * ny);
      const cornerCurl = sleeveWear * 0.28 * Math.pow(Math.abs(nx * ny), 2.2);
      pos.setZ(i, openBulge + cornerCurl);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }, [halfS, sleeveWear]);

  const jacketEdges = useDisposableList(
    () => [
      new THREE.BoxGeometry(0.09, SLEEVE_SIZE, SLEEVE_D), // 0: spine (left)
      new THREE.BoxGeometry(SLEEVE_SIZE, 0.08, SLEEVE_D), // 1: top/bottom fold
    ],
    [],
  );
  const [spineEdgeGeo, foldEdgeGeo] = jacketEdges;

  const discGeo = useDisposable(() => createVinylDiscGeometry(), []);
  const labelGeo = useDisposable(() => new THREE.RingGeometry(HOLE_R, LABEL_R, 64, 1), []);
  const innerSleeveGeo = useDisposable(() => createInnerSleeveGeometry(SLEEVE_SIZE - 0.9), []);
  const wearOverlayGeo = useDisposable(() => {
    const geo = new THREE.PlaneGeometry(SLEEVE_SIZE - 0.2, SLEEVE_SIZE - 0.2, 20, 20);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const nx = x / halfS;
      const ny = y / halfS;
      const openBulge = 0.06 * Math.max(0, nx) * (1 - ny * ny);
      const cornerCurl = sleeveWear * 0.28 * Math.pow(Math.abs(nx * ny), 2.2);
      pos.setZ(i, openBulge + cornerCurl + 0.012);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }, [halfS, sleeveWear]);

  const grooveTex = useDisposable(() => createVinylGrooveTexture(1024), []);
  const ringWearTex = useDisposable(() => createRingWearTexture(512), []);

  const frontMat = useTactileMaterial({
    preset: 'paper',
    color: '#efeae0',
    map: frontMap,
    roughness: 0.58 + sleeveWear * 0.16,
    bumpKind: 'paper',
    bumpScale: 0.018,
    bumpRepeat: 5,
  });

  const backMat = useTactileMaterial({
    preset: 'paper',
    color: '#e8e2d6',
    map: backMap,
    roughness: 0.62 + sleeveWear * 0.16,
    bumpKind: 'paper',
    bumpScale: 0.018,
    bumpRepeat: 5,
  });

  const boardEdgeMat = useTactileMaterial({
    preset: 'paper',
    color: '#ddd5c6',
    roughness: 0.78,
    bumpKind: 'paper',
    bumpScale: 0.022,
    bumpRepeat: 3,
  });

  const innerSleeveMat = useTactileMaterial({
    preset: 'paper',
    color: '#f3eee3',
    roughness: 0.82,
    side: THREE.DoubleSide,
    bumpKind: 'paper',
    bumpScale: 0.02,
    bumpRepeat: 4,
  });

  const discMat = useDisposable(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: discStyle.color,
      roughness: discStyle.roughness,
      metalness: discColor === 'black' ? 0.12 : 0.04,
      clearcoat: discStyle.clearcoat ?? 0.4,
      clearcoatRoughness: 0.16,
      transmission: discStyle.transmission ?? 0,
      ior: 1.49,
      thickness: 0.18,
      transparent: discStyle.opacity < 1,
      opacity: discStyle.opacity,
      bumpMap: grooveTex,
      bumpScale: 0.028,
      roughnessMap: grooveTex,
      side: THREE.DoubleSide,
    });
    return mat;
  }, [discColor, discStyle, grooveTex]);

  const labelMat = useTactileMaterial({
    preset: 'paper',
    color: '#e9dfc8',
    map: labelMap,
    roughness: 0.72,
    bumpKind: 'paper',
    bumpScale: 0.012,
    bumpRepeat: 3,
  });

  const wearMat = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        map: ringWearTex,
        transparent: true,
        opacity: sleeveWear * 0.62,
        roughness: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    [ringWearTex, sleeveWear],
  );

  // 构图平衡：唱片抽出时封套微向左让位
  const jacketX = -discOut * 7.2;
  const innerSleeveX = jacketX + discOut * 13.5;
  const discX = jacketX + discOut * 21.5;

  return (
    <group>
      {/* 封套正面 (+Z) */}
      <mesh
        geometry={jacketPanelGeo}
        material={frontMat}
        position={[jacketX, halfS, SLEEVE_D * 0.5 - 0.03]}
        castShadow
        receiveShadow
      />
      {/* 环形磨损叠加层 */}
      {sleeveWear > 0.01 && (
        <mesh
          geometry={wearOverlayGeo}
          material={wearMat}
          position={[jacketX, halfS, SLEEVE_D * 0.5 - 0.03]}
        />
      )}
      {/* 封套背面 (-Z)，绕 Y 轴翻转确保背面 UV 正向不镜像 */}
      <mesh
        geometry={jacketBackGeo}
        material={backMat}
        position={[jacketX, halfS, -SLEEVE_D * 0.5 + 0.03]}
        rotation={[0, Math.PI, 0]}
        castShadow
        receiveShadow
      />
      {/* 左侧书脊与上下折边（右侧保持开口） */}
      <mesh
        geometry={spineEdgeGeo}
        material={boardEdgeMat}
        position={[jacketX - halfS + 0.045, halfS, 0]}
        castShadow
      />
      <mesh
        geometry={foldEdgeGeo}
        material={boardEdgeMat}
        position={[jacketX, SLEEVE_SIZE - 0.04, 0]}
        castShadow
      />
      <mesh
        geometry={foldEdgeGeo}
        material={boardEdgeMat}
        position={[jacketX, 0.04, 0]}
        castShadow
      />

      {/* 开窗内袋（随唱片半抽出） */}
      <mesh
        geometry={innerSleeveGeo}
        material={innerSleeveMat}
        position={[innerSleeveX, halfS, 0]}
        castShadow
        receiveShadow
      />

      {/* 12 寸黑胶碟片 */}
      <mesh
        geometry={discGeo}
        material={discMat}
        position={[discX, halfS, 0]}
        castShadow
        receiveShadow
      />
      {/* 碟片正面圆标 */}
      <mesh
        geometry={labelGeo}
        material={labelMat}
        position={[discX, halfS, DISC_T * 0.5 + 0.004]}
        receiveShadow
      />
      {/* 碟片背面圆标（水平翻转防镜像） */}
      <mesh
        geometry={labelGeo}
        material={labelMat}
        position={[discX, halfS, -DISC_T * 0.5 - 0.004]}
        rotation={[0, Math.PI, 0]}
        receiveShadow
      />
    </group>
  );
}

export const VINYL_SLEEVE_MODEL: ModelDefinition = {
  id: 'print-vinyl-sleeve',
  name: '12" Vinyl Sleeve',
  nameZh: '黑胶唱片封套',
  category: 'print',
  tags: ['黑胶', '唱片', '音乐', '封套', '独立厂牌', '12寸'],
  blurb: '半抽出的密纹黑胶泛着同心光泽，开窗内袋与微磨封套写满独立厂牌气质。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -14, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 96,
  slots: [
    {
      id: 'sleeveFront',
      label: '封套正面',
      accept: 'image',
      aspect: 1,
      roughness: 0.58,
    },
    {
      id: 'label',
      label: '碟心圆标',
      accept: 'image',
      aspect: 1,
      roughness: 0.72,
    },
    {
      id: 'backCover',
      label: '封套背面',
      accept: 'image',
      aspect: 1,
      roughness: 0.62,
    },
  ],
  params: [
    {
      key: 'discOut',
      label: '唱片抽出比例',
      type: 'slider',
      default: 0.48,
      min: 0,
      max: 1,
      step: 0.02,
      group: '碟片',
    },
    {
      key: 'discColor',
      label: '碟片材质',
      type: 'select',
      default: 'black',
      group: '碟片',
      options: [
        { value: 'black', label: '经典黑胶' },
        { value: 'clear', label: '透明水晶' },
        { value: 'amber', label: '琥珀彩胶' },
        { value: 'milky', label: '乳白彩胶' },
      ],
    },
    {
      key: 'sleeveWear',
      label: '封套做旧',
      type: 'slider',
      default: 0.2,
      min: 0,
      max: 1,
      step: 0.05,
      group: '封套',
    },
  ],
  Component: VinylSleeveComponent,
};
