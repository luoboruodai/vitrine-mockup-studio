import { useMemo } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  createPaperStackTexture,
  createRoundedRectShape,
  pBool,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useDisposableList,
  useTactileMaterial,
} from './shared';

const COVER_W = 22;
const COVER_H = 28.5;
const BOARD_T = 0.28;
const OVERHANG = 0.32; // 飘口
const BAND_H = 8.5;
const BAND_Y = 7.2;

const COVER_FINISH: Record<string, { preset: 'fabric' | 'paper' | 'leather'; roughness: number; bump: 'fabric' | 'paper' | 'noise'; bumpScale: number; repeat: number }> = {
  cloth: { preset: 'fabric', roughness: 0.86, bump: 'fabric', bumpScale: 0.032, repeat: 8 },
  paper: { preset: 'paper', roughness: 0.74, bump: 'paper', bumpScale: 0.024, repeat: 6 },
  leather: { preset: 'leather', roughness: 0.56, bump: 'noise', bumpScale: 0.03, repeat: 7 },
};

/** 圆背书脊（UV 正向：面对书脊时 u 从左到右、v 从下到上） */
function createRoundedSpineGeometry(
  xLeft: number,
  depth: number,
  height: number,
  bulge: number,
  segArc = 20,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfD = depth * 0.5;

  for (let iy = 0; iy <= 1; iy++) {
    const v = iy;
    const y = v * height;
    for (let ia = 0; ia <= segArc; ia++) {
      const u = ia / segArc;
      const theta = -Math.PI * 0.5 + u * Math.PI; // -90°(前 +Z) .. +90°(后 -Z)
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const x = xLeft - cosT * bulge;
      const z = -sinT * halfD;
      positions.push(x, y, z);
      const n = new THREE.Vector3(-cosT / bulge, 0, -sinT / halfD).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(1 - u, v);
    }
  }
  const cols = segArc + 1;
  for (let ia = 0; ia < segArc; ia++) {
    const a = ia;
    const b = ia + 1;
    const c = cols + ia;
    const d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/** 环绕式腰封（连续展开 UV，正面/背面均无镜像） */
function createBellyBandGeometry(
  width: number,
  depth: number,
  bulge: number,
  bandY: number,
  bandH: number,
  gap = 0.06,
): THREE.BufferGeometry {
  const hw = width * 0.5 + gap;
  const hd = depth * 0.5 + gap;
  const spineR = bulge + gap;

  // 截面周长路径（XZ 平面，逆时针：正左→正右→右缘→背右→背左→书脊）
  const pts: THREE.Vector2[] = [];
  // 正面：左(-hw, +hd) → 右(+hw, +hd)
  const frontSteps = 16;
  for (let i = 0; i <= frontSteps; i++) {
    pts.push(new THREE.Vector2(-hw + (2 * hw * i) / frontSteps, hd));
  }
  // 右切口：(+hw, +hd) → (+hw, -hd)
  pts.push(new THREE.Vector2(hw, -hd));
  // 背面：右(+hw, -hd) → 左(-hw, -hd)
  for (let i = 1; i <= frontSteps; i++) {
    pts.push(new THREE.Vector2(hw - (2 * hw * i) / frontSteps, -hd));
  }
  // 圆背书脊：(-hw, -hd) 绕弧线回 (-hw, +hd)
  const arcSteps = 14;
  for (let i = 1; i < arcSteps; i++) {
    const t = i / arcSteps;
    const theta = Math.PI * 0.5 - t * Math.PI; // +90°(后) .. -90°(前)
    pts.push(new THREE.Vector2(-hw - Math.cos(theta) * spineR, -Math.sin(theta) * hd));
  }

  const dists: number[] = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i % pts.length];
    dists.push(dists[i - 1] + a.distanceTo(b));
  }
  const total = dists[dists.length - 1];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= pts.length; i++) {
    const p = pts[i % pts.length];
    const prev = pts[(i - 1 + pts.length) % pts.length];
    const next = pts[(i + 1) % pts.length];
    const tangent = new THREE.Vector2().subVectors(next, prev).normalize();
    // 外法线（XZ 平面逆时针切线右转 90°）
    const nx = -tangent.y;
    const nz = tangent.x;
    const u = dists[i] / total;

    positions.push(p.x, bandY - bandH * 0.5, p.y);
    normals.push(nx, 0, nz);
    uvs.push(u, 0);

    positions.push(p.x, bandY + bandH * 0.5, p.y);
    normals.push(nx, 0, nz);
    uvs.push(u, 1);
  }
  for (let i = 0; i < pts.length; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function BookHardcoverComponent({ params, slots }: ModelRenderProps) {
  const coverMaterial = pStr(params, 'coverMaterial', 'cloth');
  const coverColor = pStr(params, 'coverColor', '#d85a28');
  const thickness = pNum(params, 'thickness', 3.6);
  const foilColor = pStr(params, 'foilColor', '#d6b25e');
  const showBand = pBool(params, 'showBand', true);

  const coverMap = slotTex(slots, 'cover');
  const spineMap = slotTex(slots, 'spine');
  const bandMap = slotTex(slots, 'band');

  const finish = COVER_FINISH[coverMaterial] ?? COVER_FINISH.cloth;
  const halfW = COVER_W * 0.5;
  const halfD = thickness * 0.5;
  const spineBulge = 0.24 + thickness * 0.06;
  const boardW = COVER_W - 0.16;

  // 硬壳封面与封底（带微圆角，正面标准 0..1 UV）
  const boardGeo = useDisposable(() => {
    const shape = createRoundedRectShape(boardW, COVER_H, 0.18);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: BOARD_T,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 1,
      curveSegments: 4,
    });
    // 规范化 UV 到 0..1，原点在左下角，底边对齐 y = 0
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      pos.setXYZ(i, x + boardW * 0.5, y + COVER_H * 0.5, z);
      const nz = norm.getZ(i);
      if (Math.abs(nz) > 0.5) {
        const u = (x + boardW * 0.5) / boardW;
        const v = (y + COVER_H * 0.5) / COVER_H;
        // 背面 (-Z) 观察时水平翻转，确保不镜像
        uv.setXY(i, nz > 0 ? u : 1 - u, v);
      } else {
        uv.setXY(i, (x + y) * 0.1, z / BOARD_T);
      }
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    geo.computeBoundingSphere();
    return geo;
  }, [boardW]);

  const spineGeo = useDisposable(
    () => createRoundedSpineGeometry(-halfW + 0.16, thickness, COVER_H, spineBulge, 22),
    [halfW, thickness, spineBulge],
  );

  // 内页纸叠与堵头布
  const pageBlockDepth = Math.max(0.6, thickness - BOARD_T * 2 - 0.14);
  const pageBlockW = COVER_W - OVERHANG - 0.55;
  const pageBlockH = COVER_H - OVERHANG * 2;

  const innerGeos = useDisposableList(
    () => [
      new THREE.BoxGeometry(pageBlockW, pageBlockH, pageBlockDepth, 1, 1, 1),
      new THREE.CylinderGeometry(0.16, 0.16, pageBlockDepth + 0.04, 10),
    ],
    [pageBlockW, pageBlockH, pageBlockDepth],
  );
  const [pageBlockGeo, headbandGeo] = innerGeos;

  const bandGeo = useDisposable(
    () => createBellyBandGeometry(COVER_W - 0.1, thickness + 0.04, spineBulge, BAND_Y, BAND_H, 0.07),
    [thickness, spineBulge],
  );

  // 烫金装饰线与书槽
  const foilGeos = useDisposableList(() => {
    const inset = 1.35;
    const fw = COVER_W - 0.16 - inset * 2;
    const fh = COVER_H - inset * 2;
    const line = 0.075;
    return [
      new THREE.BoxGeometry(fw, line, 0.03), // 0: top / bottom rule
      new THREE.BoxGeometry(line, fh, 0.03), // 1: left / right rule
      new THREE.BoxGeometry(0.14, COVER_H - 0.4, 0.012), // 2: hinge groove
      createRoundedSpineGeometry(-halfW + 0.15, thickness + 0.02, 0.1, spineBulge + 0.025, 18), // 3: curved spine foil band
    ];
  }, [halfW, thickness, spineBulge]);
  const [foilHGeo, foilVGeo, grooveGeo, spineBandGeo] = foilGeos;

  const pageStackTex = useDisposable(
    () => createPaperStackTexture(Math.round(36 + thickness * 16), '#efe8da', true, 11),
    [thickness],
  );

  const coverMat = useTactileMaterial({
    preset: finish.preset,
    color: coverColor,
    map: coverMap,
    roughness: finish.roughness,
    bumpKind: finish.bump,
    bumpScale: finish.bumpScale,
    bumpRepeat: finish.repeat,
  });

  const spineMat = useTactileMaterial({
    preset: finish.preset,
    color: coverColor,
    map: spineMap,
    roughness: finish.roughness,
    bumpKind: finish.bump,
    bumpScale: finish.bumpScale,
    bumpRepeat: finish.repeat,
    side: THREE.DoubleSide,
  });

  const pageEdgeMat = useDisposable(() => {
    const mat = new THREE.MeshStandardMaterial({
      color: '#f4eee2',
      map: pageStackTex,
      bumpMap: pageStackTex,
      bumpScale: 0.035,
      roughness: 0.82,
      metalness: 0,
    });
    return mat;
  }, [pageStackTex]);

  const headbandMat = useTactileMaterial({
    preset: 'fabric',
    color: '#2b2b30',
    roughness: 0.85,
    bumpKind: 'ribbed',
    bumpScale: 0.04,
    bumpRepeat: 2,
  });

  const foilMat = useTactileMaterial({
    preset: 'gold',
    color: foilColor,
    roughness: 0.26,
    metalness: 0.92,
    bumpKind: null,
  });

  const grooveMat = useTactileMaterial({
    preset: finish.preset,
    color: new THREE.Color(coverColor).multiplyScalar(0.62).getStyle(),
    roughness: 0.9,
    bumpKind: null,
  });

  const bandMat = useTactileMaterial({
    preset: 'paper',
    color: '#f5f1e6',
    map: bandMap,
    roughness: 0.62,
    side: THREE.DoubleSide,
    bumpKind: 'paper',
    bumpScale: 0.015,
    bumpRepeat: 4,
  });

  const foilInset = 1.35;
  const boardCenterX = -halfW + 0.16 + boardW * 0.5;
  const fw = boardW - foilInset * 2;
  const fh = COVER_H - foilInset * 2;
  const grooveX = -halfW + 1.15;

  return (
    <group>
      {/* 前硬壳封面 */}
      <mesh
        geometry={boardGeo}
        material={coverMat}
        position={[-halfW + 0.16, 0, halfD - BOARD_T]}
        castShadow
        receiveShadow
      />
      {/* 后硬壳封底（绕 Y 轴 180°，背面 UV 不镜像） */}
      <mesh
        geometry={boardGeo}
        material={coverMat}
        position={[halfW - 0.16, 0, -halfD + BOARD_T]}
        rotation={[0, Math.PI, 0]}
        castShadow
        receiveShadow
      />
      {/* 圆背书脊 */}
      <mesh geometry={spineGeo} material={spineMat} castShadow receiveShadow />

      {/* 内页纸叠（ recessed 飘口） */}
      <mesh
        geometry={pageBlockGeo}
        material={pageEdgeMat}
        position={[-halfW + 0.55 + pageBlockW * 0.5, COVER_H * 0.5, 0]}
        castShadow
        receiveShadow
      />
      {/* 上下堵头布 */}
      <mesh
        geometry={headbandGeo}
        material={headbandMat}
        position={[-halfW + 0.52, COVER_H - OVERHANG - 0.08, 0]}
        rotation={[Math.PI * 0.5, 0, 0]}
      />
      <mesh
        geometry={headbandGeo}
        material={headbandMat}
        position={[-halfW + 0.52, OVERHANG + 0.08, 0]}
        rotation={[Math.PI * 0.5, 0, 0]}
      />

      {/* 前后书槽压痕 */}
      <mesh
        geometry={grooveGeo}
        material={grooveMat}
        position={[grooveX, COVER_H * 0.5, halfD + 0.033]}
      />
      <mesh
        geometry={grooveGeo}
        material={grooveMat}
        position={[grooveX, COVER_H * 0.5, -halfD - 0.033]}
      />

      {/* 封面烫金压印装饰框 */}
      <mesh
        geometry={foilHGeo}
        material={foilMat}
        position={[boardCenterX, COVER_H - foilInset, halfD + 0.034]}
      />
      <mesh
        geometry={foilHGeo}
        material={foilMat}
        position={[boardCenterX, foilInset, halfD + 0.034]}
      />
      <mesh
        geometry={foilVGeo}
        material={foilMat}
        position={[boardCenterX - fw * 0.5, COVER_H * 0.5, halfD + 0.034]}
      />
      <mesh
        geometry={foilVGeo}
        material={foilMat}
        position={[boardCenterX + fw * 0.5, COVER_H * 0.5, halfD + 0.034]}
      />
      {/* 书脊上下烫金箍线（贴合圆背弧度） */}
      <mesh
        geometry={spineBandGeo}
        material={foilMat}
        position={[0, COVER_H * 0.82, 0]}
      />
      <mesh
        geometry={spineBandGeo}
        material={foilMat}
        position={[0, COVER_H * 0.18, 0]}
      />

      {/* 可选环绕腰封 */}
      {showBand && (
        <mesh geometry={bandGeo} material={bandMat} castShadow receiveShadow />
      )}
    </group>
  );
}

export const BOOK_HARDCOVER_MODEL: ModelDefinition = {
  id: 'print-book-hardcover',
  name: 'Hardcover Art Book',
  nameZh: '精装画册',
  category: 'print',
  tags: ['画册', '精装书', '烫金', '腰封', '艺术书', '出版'],
  blurb: '圆背硬壳配飘口与细密纸叠，一抹烫金压印成就案头典藏画册。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -18, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 74,
  slots: [
    {
      id: 'cover',
      label: '封面画面',
      accept: 'image',
      aspect: COVER_W / COVER_H,
      roughness: 0.72,
    },
    {
      id: 'spine',
      label: '书脊画面',
      accept: 'image',
      aspect: 3.6 / COVER_H,
      roughness: 0.72,
    },
    {
      id: 'band',
      label: '腰封画面',
      accept: 'image',
      aspect: COVER_W / BAND_H,
      roughness: 0.62,
    },
  ],
  params: [
    {
      key: 'coverMaterial',
      label: '封面材质',
      type: 'select',
      default: 'cloth',
      group: '装帧',
      options: [
        { value: 'cloth', label: '亚麻布面' },
        { value: 'paper', label: '特种纸面' },
        { value: 'leather', label: '细纹皮革' },
      ],
    },
    {
      key: 'coverColor',
      label: '封面底色',
      type: 'color',
      default: '#d85a28',
      group: '装帧',
    },
    {
      key: 'thickness',
      label: '书籍厚度',
      type: 'slider',
      default: 3.6,
      min: 2,
      max: 6,
      step: 0.2,
      unit: 'cm',
      group: '装帧',
    },
    {
      key: 'foilColor',
      label: '烫金色泽',
      type: 'color',
      default: '#d6b25e',
      group: '工艺',
    },
    {
      key: 'showBand',
      label: '显示腰封',
      type: 'toggle',
      default: true,
      group: '工艺',
    },
  ],
  Component: BookHardcoverComponent,
};
