import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  DEG,
  createCurvedSheetGeometry,
  pBool,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useTactileMaterial,
} from './shared';

const POSTER_W = 42;
const POSTER_H = 59.4;
const POSTER_BOTTOM_Y = 24;
const POSTER_CENTER_Y = POSTER_BOTTOM_Y + POSTER_H * 0.5;
const HAND_LOCAL_Y_EDGE = 10.2;

// ───────────────────────── 纸张曲面（与 Blender 雕刻时使用的纸面方程完全一致） ─────────────────────────

function posterOffset(u: number, v: number, curl: number): [number, number, number] {
  const nx = (u - 0.5) * 2;
  const ny = (v - 0.5) * 2;
  const edgeCurl = curl * 2.6 * Math.pow(Math.abs(nx), 2.2);
  const diagTwist = curl * 1.15 * nx * ny;
  const topSag = -0.55 * (1 - nx * nx * 0.6) * Math.max(0, ny) * (0.4 + curl * 0.8);
  const wave = Math.sin(nx * Math.PI * 1.3 + ny * 0.8) * 0.22 * curl;
  return [0, topSag, edgeCurl + diagTwist + wave];
}

function paperPoint(u: number, v: number, curl: number, out = new THREE.Vector3()): THREE.Vector3 {
  const [, dy, dz] = posterOffset(u, v, curl);
  return out.set((u - 0.5) * POSTER_W, POSTER_CENTER_Y + (v - 0.5) * POSTER_H + dy, dz);
}

function paperNormal(u: number, v: number, curl: number, out = new THREE.Vector3()): THREE.Vector3 {
  const du = paperPoint(Math.min(1, u + 0.002), v, curl).sub(paperPoint(Math.max(0, u - 0.002), v, curl));
  const dv = paperPoint(u, Math.min(1, v + 0.002), curl).sub(paperPoint(u, Math.max(0, v - 0.002), curl));
  out.crossVectors(du, dv).normalize();
  if (out.z < 0) out.negate();
  return out;
}

// ───────────────────────── Blender 原创写实手 GLB 按需加载（动态 import 分包 / 单例缓存 / 非阻断失败提示与重试） ─────────────────────────

interface HandMeshPair {
  skin: THREE.BufferGeometry;
  nails: THREE.BufferGeometry;
}

interface HandGlbAsset {
  topRight: HandMeshPair;
  bottomLeft: HandMeshPair;
  normalMap: THREE.Texture | null;
}

let cachedHandAsset: HandGlbAsset | null = null;
let handLoadPromise: Promise<HandGlbAsset | null> | null = null;
let handFailureToastId: string | null = null;
const handAssetListeners = new Set<() => void>();

function emitHandAssetChange(): void {
  for (const fn of Array.from(handAssetListeners)) {
    try {
      fn();
    } catch {
      // 单个订阅者异常不影响其余订阅者
    }
  }
}

/** 将 ?inline 生成的 data URI（或兜底普通 URL）解码为 ArrayBuffer，避免 Electron file:// 下 fetch 被 CORS 拦截 */
async function decodeGlbBytes(source: string): Promise<ArrayBuffer> {
  if (source.startsWith('data:')) {
    const comma = source.indexOf(',');
    const payload = source.slice(comma + 1);
    const binary = source.slice(0, comma).includes(';base64')
      ? atob(payload)
      : decodeURIComponent(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }
  const res = await fetch(source);
  if (!res.ok) throw new Error(`hand.glb HTTP ${res.status}`);
  return res.arrayBuffer();
}

function findMeshByName(root: THREE.Object3D, exact: string, materialName: string, handTag: string): THREE.Mesh | null {
  const direct = root.getObjectByName(exact);
  if (direct && (direct as THREE.Mesh).isMesh) return direct as THREE.Mesh;
  let found: THREE.Mesh | null = null;
  root.traverse((obj) => {
    if (found) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const matMatch = mats.some((m) => m && m.name === materialName);
    if (mesh.name.startsWith(exact) || (matMatch && mesh.parent && mesh.parent.name.includes(handTag)) || (matMatch && mesh.name.includes(handTag))) {
      found = mesh;
    }
  });
  return found;
}

/** 非阻断失败提示：走全局 toast 通道并附「重试」入口，不抛异常、不登记导出锁（动态引入 store 避免 registry 循环依赖） */
function showHandFailureToast(): void {
  void import('@/store/sceneStore')
    .then(({ useSceneStore }) => {
      const existing = handFailureToastId;
      if (existing && useSceneStore.getState().toasts.some((t) => t.id === existing)) return;
      const prevIds = new Set(useSceneStore.getState().toasts.map((t) => t.id));
      useSceneStore.getState().toast('手部模型加载失败，海报仍可正常编辑与导出', 'error');
      const after = useSceneStore.getState().toasts;
      const created = after.find((t) => !prevIds.has(t.id)) ?? after[after.length - 1];
      if (!created) return;
      const id = created.id;
      handFailureToastId = id;
      useSceneStore.setState((s) => {
        const target = s.toasts.find((t) => t.id === id);
        if (target) {
          Object.assign(target, {
            duration: 12000,
            action: {
              label: '重试',
              onClick: () => {
                retryHandGlbLoad();
              },
            },
          });
        }
      });
    })
    .catch(() => {});
}

function dismissHandFailureToast(): void {
  const id = handFailureToastId;
  handFailureToastId = null;
  if (!id) return;
  void import('@/store/sceneStore')
    .then(({ useSceneStore }) => {
      useSceneStore.getState().dismissToast(id);
    })
    .catch(() => {});
}

function retryHandGlbLoad(): void {
  if (cachedHandAsset) return;
  handLoadPromise = null;
  void loadHandGlb();
}

function loadHandGlb(): Promise<HandGlbAsset | null> {
  if (cachedHandAsset) return Promise.resolve(cachedHandAsset);
  if (handLoadPromise) return handLoadPromise;

  const pending = (async (): Promise<HandGlbAsset | null> => {
    try {
      // 按需动态 import：仍用 ?inline 规避 Electron file:// CORS，同时让 Vite 将 2MB 模型拆到独立异步 chunk，不进主包
      const mod = await import('@/assets/models/hand.glb?inline');
      const handGlbSource = (mod as { default?: unknown }).default;
      if (typeof handGlbSource !== 'string' || !handGlbSource) throw new Error('hand.glb inline 资源为空');
      const buffer = await decodeGlbBytes(handGlbSource);
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        new GLTFLoader().parse(buffer, '', resolve, (err) => reject(err instanceof Error ? err : new Error(String(err))));
      });
      const scene = gltf.scene;
      const trSkin = findMeshByName(scene, 'HandTopRightSkin', 'HandSkin', 'TopRight');
      const trNails = findMeshByName(scene, 'HandTopRightNails', 'HandNails', 'TopRight');
      const blSkin = findMeshByName(scene, 'HandBottomLeftSkin', 'HandSkin', 'BottomLeft');
      const blNails = findMeshByName(scene, 'HandBottomLeftNails', 'HandNails', 'BottomLeft');
      if (!trSkin || !trNails || !blSkin || !blNails) throw new Error('hand.glb 缺少手部网格');

      for (const m of [trSkin, trNails, blSkin, blNails]) {
        if (!m.geometry.getAttribute('position')) throw new Error('hand.glb 网格缺少顶点数据');
        m.geometry.computeBoundingBox();
        m.geometry.computeBoundingSphere();
      }
      const skinMat = (Array.isArray(trSkin.material) ? trSkin.material[0] : trSkin.material) as THREE.MeshStandardMaterial | undefined;
      const normalMap = skinMat && skinMat.normalMap ? skinMat.normalMap : null;
      if (normalMap) {
        normalMap.wrapS = THREE.RepeatWrapping;
        normalMap.wrapT = THREE.RepeatWrapping;
        normalMap.needsUpdate = true;
      }
      const asset: HandGlbAsset = {
        topRight: { skin: trSkin.geometry, nails: trNails.geometry },
        bottomLeft: { skin: blSkin.geometry, nails: blNails.geometry },
        normalMap,
      };
      cachedHandAsset = asset;
      return asset;
    } catch {
      // 加载或解析失败绝不向上抛错（避免 ModelErrorBoundary 锁导出或画布黑屏），保留海报可编辑渲染并给出非阻断重试提示
      return null;
    }
  })();

  handLoadPromise = pending;
  void pending.then((asset) => {
    if (handLoadPromise === pending) handLoadPromise = null;
    if (asset) {
      dismissHandFailureToast();
    } else if (!cachedHandAsset) {
      showHandFailureToast();
    }
    emitHandAssetChange();
  });
  return pending;
}

function useHandGlbAsset(): HandGlbAsset | null {
  const [asset, setAsset] = useState<HandGlbAsset | null>(() => cachedHandAsset);
  useEffect(() => {
    let alive = true;
    const onChange = (): void => {
      if (!alive) return;
      if (cachedHandAsset) setAsset(cachedHandAsset);
      void import('../stage/canvasBridge')
        .then((m) => m.requestStageRedraw(2))
        .catch(() => {});
    };
    handAssetListeners.add(onChange);
    if (cachedHandAsset) setAsset(cachedHandAsset);
    else void loadHandGlb();
    return () => {
      alive = false;
      handAssetListeners.delete(onChange);
    };
  }, []);
  return asset;
}

// ───────────────────────── 皮肤次表面 wrap lighting 材质（零高频噪声斑点，肤色材质染色） ─────────────────────────

function createHandSkinMaterial(handTone: string, normalMap: THREE.Texture | null): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: handTone,
    vertexColors: true,
    roughness: 0.52,
    metalness: 0,
    normalMap,
    normalScale: new THREE.Vector2(0.22, 0.22),
    ior: 1.42,
    specularIntensity: 0.45,
    sheen: 0.3,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color('#ffc8ad'),
    clearcoat: 0.05,
    clearcoatRoughness: 0.55,
  });

  mat.onBeforeCompile = (shader) => {
    const src = THREE.ShaderChunk.lights_physical_pars_fragment;
    if (src.includes('void RE_Direct_Physical(') && src.includes('#define RE_Direct')) {
      const renamed = src.replace('void RE_Direct_Physical(', 'void RE_Direct_Physical_Base(');
      const wrapper = /* glsl */ `
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_Physical_Base( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float rawNL = dot( geometryNormal, directLight.direction );
  float wrapK = 0.45;
  float wN = saturate( ( rawNL + wrapK ) / ( 1.0 + wrapK ) );
  float baseN = saturate( rawNL );
  float wrapExtra = max( 0.0, wN * wN - baseN * baseN );
  vec3 hemoglobin = vec3( 1.0, 0.4, 0.27 );
  vec3 sssBase = material.diffuseColor * hemoglobin;
  reflectedLight.directDiffuse += directLight.color * sssBase * wrapExtra * 0.95 * RECIPROCAL_PI;
  float backScatter = pow( saturate( ( 0.4 - rawNL ) / 1.4 ), 2.0 );
  reflectedLight.directDiffuse += directLight.color * sssBase * backScatter * 0.32 * RECIPROCAL_PI;
}
`;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_pars_fragment>',
        renamed.replace('#define RE_Direct', `${wrapper}\n#define RE_Direct`),
      );
    }
  };
  mat.customProgramCacheKey = () => 'poster-hand-glb-skin-v1';
  // 注意：normalMap 为跨实例共享的 GLB 缓存贴图，不注册进 trackMaterialTextures，避免 handTone 变化释放材质时连带释放共享贴图
  return mat;
}

// ───────────────────────── 海报角部放置（与雕刻时求解关节纸面净距所用变换严格一致） ─────────────────────────

interface HandPlacementSpec {
  variant: 'topRight' | 'bottomLeft';
  edge: 'right' | 'left' | 'bottom';
  anchorU: number;
  anchorV: number;
  yawDeg: number;
}

// 左右侧缘对握：海报整体抬高至底边 y=24，双前臂分别自左下、右下自然延伸出画（由画框边缘裁切），不再穿地或悬露断口
const PLACEMENTS: readonly HandPlacementSpec[] = [
  // 右手捏右侧缘：拇指压正面（+Z），四指绕边托背面（-Z），前臂向右下方自然延伸出画
  { variant: 'topRight', edge: 'right', anchorU: 1.0, anchorV: 0.44, yawDeg: -63 },
  // 左手捏左侧缘：真实左手几何（非负缩放镜像）托捏左边，拇指压正面，前臂向左下方自然延伸出画
  { variant: 'bottomLeft', edge: 'left', anchorU: 0.0, anchorV: 0.26, yawDeg: 59 },
];

function computeHandTransform(ps: HandPlacementSpec, yEdge: number, curl: number): { position: [number, number, number]; quaternion: [number, number, number, number] } {
  const P = paperPoint(ps.anchorU, ps.anchorV, curl);
  const N = paperNormal(ps.anchorU, ps.anchorV, curl);
  const du = paperPoint(Math.min(1, ps.anchorU + 0.002), ps.anchorV, curl).sub(paperPoint(Math.max(0, ps.anchorU - 0.002), ps.anchorV, curl));
  const dv = paperPoint(ps.anchorU, Math.min(1, ps.anchorV + 0.002), curl).sub(paperPoint(ps.anchorU, Math.max(0, ps.anchorV - 0.002), curl));
  const baseY = (ps.edge === 'right' ? du.negate() : ps.edge === 'left' ? du : dv).normalize();
  baseY.addScaledVector(N, -baseY.dot(N)).normalize();
  const Y_h = baseY.applyAxisAngle(N, DEG(ps.yawDeg)).normalize();
  const Z_h = N.clone();
  const X_h = new THREE.Vector3().crossVectors(Y_h, Z_h).normalize();
  Z_h.crossVectors(X_h, Y_h).normalize();
  const R = new THREE.Matrix4().makeBasis(X_h, Y_h, Z_h);
  const anchorLocal = new THREE.Vector3(0, yEdge, 0).applyMatrix4(R);
  const pos = P.clone().sub(anchorLocal);
  const q = new THREE.Quaternion().setFromRotationMatrix(R);
  return { position: [pos.x, pos.y, pos.z], quaternion: [q.x, q.y, q.z, q.w] };
}

function PosterHandComponent({ params, slots }: ModelRenderProps) {
  const curl = pNum(params, 'curl', 0.35);
  const showHands = pBool(params, 'showHands', true);
  const paperTint = pStr(params, 'paperTint', '#f6f3eb');
  const handTone = pStr(params, 'handTone', '#c78d72');
  const posterMap = slotTex(slots, 'poster');

  const handAsset = useHandGlbAsset();

  const posterGeo = useDisposable(
    () =>
      createCurvedSheetGeometry({
        width: POSTER_W,
        height: POSTER_H,
        thickness: 0.028,
        segX: 32,
        segY: 42,
        deform: (u, v) => posterOffset(u, v, curl),
      }),
    [curl],
  );

  const posterMat = useTactileMaterial({
    preset: 'paper',
    color: paperTint,
    map: posterMap,
    roughness: 0.58,
    bumpKind: 'paper',
    bumpScale: 0.014,
    bumpRepeat: 5,
  });

  const normalMap = handAsset ? handAsset.normalMap : null;
  const handMat = useDisposable(() => createHandSkinMaterial(handTone, normalMap), [handTone, normalMap]);
  const nailMat = useDisposable(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#ffffff').lerp(new THREE.Color(handTone), 0.18),
        vertexColors: true,
        roughness: 0.3,
        metalness: 0,
        ior: 1.52,
        clearcoat: 0.65,
        clearcoatRoughness: 0.2,
        specularIntensity: 0.55,
      }),
    [handTone],
  );

  const transforms = useMemo(
    () => PLACEMENTS.map((ps) => computeHandTransform(ps, HAND_LOCAL_Y_EDGE, curl)),
    [curl],
  );

  const pairs = handAsset
    ? [handAsset.topRight, handAsset.bottomLeft]
    : null;

  return (
    <group>
      <mesh
        geometry={posterGeo}
        material={posterMat}
        position={[0, POSTER_CENTER_Y, 0]}
        castShadow
        receiveShadow
      />
      {showHands && pairs && (
        <>
          {pairs.map((pair, i) => (
            <group key={i} position={transforms[i].position} quaternion={transforms[i].quaternion}>
              <mesh geometry={pair.skin} material={handMat} castShadow receiveShadow />
              <mesh geometry={pair.nails} material={nailMat} castShadow receiveShadow />
            </group>
          ))}
        </>
      )}
    </group>
  );
}

export const POSTER_HAND_MODEL: ModelDefinition = {
  id: 'print-poster-hand',
  name: 'Hand-Held A2 Poster',
  nameZh: '双手持握海报',
  category: 'print',
  tags: ['海报', '手持', 'A2', '铜版纸', '独立出版', '写实手部'],
  blurb: '微卷厚铜版纸与写实捏持双手，定格画廊布展时的专注一瞬。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -6, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 160,
  slots: [
    {
      id: 'poster',
      label: '海报正面',
      accept: 'both',
      aspect: POSTER_W / POSTER_H,
      roughness: 0.58,
    },
  ],
  params: [
    {
      key: 'curl',
      label: '纸张卷曲度',
      type: 'slider',
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.05,
      group: '纸张',
    },
    {
      key: 'paperTint',
      label: '纸张底色',
      type: 'color',
      default: '#f6f3eb',
      group: '纸张',
    },
    {
      key: 'showHands',
      label: '显示手部',
      type: 'toggle',
      default: true,
      group: '手部',
    },
    {
      key: 'handTone',
      label: '手部肤色',
      type: 'color',
      default: '#c78d72',
      group: '手部',
    },
  ],
  Component: PosterHandComponent,
};
