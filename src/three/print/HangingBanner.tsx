import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  createCurvedSheetGeometry,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useDisposableList,
  useTactileMaterial,
} from './shared';

const RATIOS: Record<string, { w: number; h: number }> = {
  '1:2': { w: 36, h: 72 },
  '2:3': { w: 40, h: 60 },
  '3:4': { w: 42, h: 56 },
};

const ROD_FINISHES: Record<
  string,
  { preset: 'aluminum' | 'matte-plastic' | 'gold'; color: string; roughness: number; metalness: number }
> = {
  silver: { preset: 'aluminum', color: '#c8ccd2', roughness: 0.3, metalness: 0.88 },
  black: { preset: 'matte-plastic', color: '#222327', roughness: 0.48, metalness: 0.35 },
  gold: { preset: 'gold', color: '#cba86a', roughness: 0.28, metalness: 0.9 },
};

const BOTTOM_ROD_Y = 2.8;
const FABRIC_BOTTOM_Y = BOTTOM_ROD_Y + 0.45;
const CORD_RISE = 14;

function HangingBannerComponent({ params, slots }: ModelRenderProps) {
  const fabricColor = pStr(params, 'fabricColor', '#e4ff54');
  const sway = pNum(params, 'sway', 0.35);
  const rodFinish = pStr(params, 'rodFinish', 'silver');
  const ratio = pStr(params, 'ratio', '1:2');

  const bannerMap = slotTex(slots, 'banner');
  const dims = RATIOS[ratio] ?? RATIOS['1:2'];
  const rod = ROD_FINISHES[rodFinish] ?? ROD_FINISHES.silver;

  const rodLen = dims.w + 3.2;
  const topRodY = FABRIC_BOTTOM_Y + dims.h + 0.42;
  const fabricCenterY = FABRIC_BOTTOM_Y + dims.h * 0.5;
  const anchorX = dims.w * 0.36;

  // 垂坠微摆喷绘布（上下被挂杆夹持固定，中段随重力与微风起伏）
  const fabricGeo = useDisposable(
    () =>
      createCurvedSheetGeometry({
        width: dims.w,
        height: dims.h,
        thickness: 0.045,
        segX: 20,
        segY: 34,
        deform: (u, v) => {
          const nx = (u - 0.5) * 2;
          // 上下端被挂杆锁死，中段包络最大
          const pinEnv = Math.sin(v * Math.PI);
          // 柔和纵向垂波 + 微侧摆 + 重力前弓
          const wave = sway * 1.25 * pinEnv * Math.sin(nx * 2.1 + v * 2.6);
          const crossSway = sway * 0.65 * Math.sin(v * Math.PI * 1.5) * nx;
          const bow = 0.55 * pinEnv * (0.4 + sway * 0.6);
          return [crossSway, 0, wave + bow];
        },
      }),
    [dims.w, dims.h, sway],
  );

  // 上下铝合金挂杆、端盖、双挂绳、吊环与鸡眼扣
  const hardwareGeos = useDisposableList(() => {
    const rodGeo = new THREE.CylinderGeometry(0.52, 0.52, rodLen, 20, 1);
    rodGeo.rotateZ(Math.PI * 0.5);
    const capGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.32, 20, 1);
    capGeo.rotateZ(Math.PI * 0.5);
    const railSlotGeo = new THREE.BoxGeometry(rodLen - 0.6, 0.16, 0.2);

    const apex = new THREE.Vector3(0, topRodY + CORD_RISE, 0);
    const cordL = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-anchorX, topRodY + 0.45, 0),
      new THREE.Vector3(-anchorX * 0.48, topRodY + CORD_RISE * 0.52, 0),
      apex,
    ]);
    const cordR = new THREE.CatmullRomCurve3([
      new THREE.Vector3(anchorX, topRodY + 0.45, 0),
      new THREE.Vector3(anchorX * 0.48, topRodY + CORD_RISE * 0.52, 0),
      apex,
    ]);
    const cordLGeo = new THREE.TubeGeometry(cordL, 14, 0.085, 6, false);
    const cordRGeo = new THREE.TubeGeometry(cordR, 14, 0.085, 6, false);
    const ringGeo = new THREE.TorusGeometry(0.62, 0.11, 8, 20);
    const eyeletGeo = new THREE.TorusGeometry(0.22, 0.06, 6, 14);

    return [rodGeo, capGeo, railSlotGeo, cordLGeo, cordRGeo, ringGeo, eyeletGeo];
  }, [rodLen, topRodY, anchorX]);
  const [rodGeo, capGeo, railSlotGeo, cordLGeo, cordRGeo, ringGeo, eyeletGeo] = hardwareGeos;

  const fabricMat = useTactileMaterial({
    preset: 'fabric',
    color: fabricColor,
    map: bannerMap,
    roughness: 0.76,
    bumpKind: 'fabric',
    bumpScale: 0.028,
    bumpRepeat: 10,
    sheen: 0.2,
  });

  const rodMat = useTactileMaterial({
    preset: rod.preset,
    color: rod.color,
    roughness: rod.roughness,
    metalness: rod.metalness,
    bumpKind: rodFinish === 'silver' ? 'brushed' : null,
    bumpScale: 0.012,
    bumpRepeat: 6,
  });

  const cordMat = useTactileMaterial({
    preset: 'fabric',
    color: '#2c2d31',
    roughness: 0.88,
    bumpKind: null,
  });

  return (
    <group>
      {/* 喷绘布主体（正面标准 0..1 UV） */}
      <mesh
        geometry={fabricGeo}
        material={fabricMat}
        position={[0, fabricCenterY, 0]}
        castShadow
        receiveShadow
      />

      {/* 顶部挂杆与端盖 */}
      <mesh geometry={rodGeo} material={rodMat} position={[0, topRodY, 0]} castShadow />
      <mesh geometry={railSlotGeo} material={rodMat} position={[0, topRodY - 0.42, 0.35]} />
      <mesh geometry={capGeo} material={rodMat} position={[-rodLen * 0.5 - 0.12, topRodY, 0]} />
      <mesh geometry={capGeo} material={rodMat} position={[rodLen * 0.5 + 0.12, topRodY, 0]} />

      {/* 底部配重挂杆与端盖 */}
      <mesh geometry={rodGeo} material={rodMat} position={[0, BOTTOM_ROD_Y, 0]} castShadow />
      <mesh geometry={railSlotGeo} material={rodMat} position={[0, BOTTOM_ROD_Y + 0.42, 0.35]} />
      <mesh geometry={capGeo} material={rodMat} position={[-rodLen * 0.5 - 0.12, BOTTOM_ROD_Y, 0]} />
      <mesh geometry={capGeo} material={rodMat} position={[rodLen * 0.5 + 0.12, BOTTOM_ROD_Y, 0]} />

      {/* 顶部双挂绳与金属吊环 */}
      <mesh geometry={cordLGeo} material={cordMat} castShadow />
      <mesh geometry={cordRGeo} material={cordMat} castShadow />
      <mesh
        geometry={ringGeo}
        material={rodMat}
        position={[0, topRodY + CORD_RISE + 0.5, 0]}
        castShadow
      />
      {/* 挂绳与挂杆连接鸡眼扣 */}
      <mesh
        geometry={eyeletGeo}
        material={rodMat}
        position={[-anchorX, topRodY + 0.52, 0]}
      />
      <mesh
        geometry={eyeletGeo}
        material={rodMat}
        position={[anchorX, topRodY + 0.52, 0]}
      />
    </group>
  );
}

export const HANGING_BANNER_MODEL: ModelDefinition = {
  id: 'print-hanging-banner',
  name: 'Hanging Exhibition Banner',
  nameZh: '悬挂展览吊旗',
  category: 'print',
  tags: ['吊旗', '展陈', '喷绘布', '荧光色', '画廊', '挂杆'],
  blurb: '铝合金上下挂杆悬起垂坠喷绘布，荧光底色与微摆弧度点亮展厅动线。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -10, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 215,
  slots: [
    {
      id: 'banner',
      label: '吊旗画面',
      accept: 'both',
      aspect: 0.5,
      roughness: 0.76,
    },
  ],
  params: [
    {
      key: 'ratio',
      label: '幅面比例',
      type: 'select',
      default: '1:2',
      group: '尺寸',
      options: [
        { value: '1:2', label: '1:2 竖长旗' },
        { value: '2:3', label: '2:3 标准旗' },
        { value: '3:4', label: '3:4 海报旗' },
      ],
    },
    {
      key: 'fabricColor',
      label: '布料底色',
      type: 'color',
      default: '#e4ff54',
      group: '布料',
    },
    {
      key: 'sway',
      label: '垂坠摆动',
      type: 'slider',
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.05,
      group: '布料',
    },
    {
      key: 'rodFinish',
      label: '挂杆工艺',
      type: 'select',
      default: 'silver',
      group: '五金',
      options: [
        { value: 'silver', label: '拉丝银铝' },
        { value: 'black', label: '阳极哑黑' },
        { value: 'gold', label: '香槟铜金' },
      ],
    },
  ],
  Component: HangingBannerComponent,
};
