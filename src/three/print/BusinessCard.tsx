import { useMemo } from 'react';
import * as THREE from 'three';
import type { ModelDefinition, ModelRenderProps } from '@/types/scene';
import {
  DEG,
  createBusinessCardGeometry,
  mulberry32,
  pNum,
  pStr,
  slotTex,
  useDisposable,
  useTactileMaterial,
} from './shared';

const CARD_W = 9;
const CARD_H = 5.4;
const CARD_T = 0.04;
const CARD_GAP = 0.0025;

const PAPER_STOCKS: Record<
  string,
  { preset: 'paper' | 'kraft'; color: string; roughness: number; bumpScale: number }
> = {
  cotton: { preset: 'paper', color: '#f6f2e9', roughness: 0.8, bumpScale: 0.022 },
  black: { preset: 'paper', color: '#1b1b1f', roughness: 0.72, bumpScale: 0.018 },
  kraft: { preset: 'kraft', color: '#c49462', roughness: 0.86, bumpScale: 0.028 },
};

function BusinessCardComponent({ params, slots }: ModelRenderProps) {
  const stackCount = Math.round(Math.max(1, Math.min(30, pNum(params, 'stackCount', 16))));
  const spread = pNum(params, 'spread', 0.35);
  const cornerRadius = pNum(params, 'cornerRadius', 0.2);
  const paperWeight = pStr(params, 'paperWeight', 'cotton');
  const edgeColor = pStr(params, 'edgeColor', '#d8ff4a');

  const frontMap = slotTex(slots, 'front');
  const backMap = slotTex(slots, 'back');

  const stock = PAPER_STOCKS[paperWeight] ?? PAPER_STOCKS.cotton;

  const cardGeo = useDisposable(
    () => createBusinessCardGeometry(CARD_W, CARD_H, CARD_T, cornerRadius),
    [cornerRadius],
  );

  const frontMat = useTactileMaterial({
    preset: stock.preset,
    color: stock.color,
    map: frontMap,
    roughness: stock.roughness,
    bumpKind: 'paper',
    bumpScale: stock.bumpScale,
    bumpRepeat: 3,
  });

  const backMat = useTactileMaterial({
    preset: stock.preset,
    color: stock.color,
    map: backMap,
    roughness: stock.roughness,
    bumpKind: 'paper',
    bumpScale: stock.bumpScale,
    bumpRepeat: 3,
  });

  const edgeMat = useTactileMaterial({
    preset: 'paper',
    color: edgeColor,
    roughness: 0.68,
    bumpKind: 'paper',
    bumpScale: 0.012,
    bumpRepeat: 2,
  });

  const cardMaterials = useMemo(
    () => [frontMat, backMat, edgeMat],
    [frontMat, backMat, edgeMat],
  );

  // 确定性微错位扇形叠放
  const stackPoses = useMemo(() => {
    const rng = mulberry32(2026);
    return Array.from({ length: stackCount }, (_, i) => {
      const t = stackCount > 1 ? i / (stackCount - 1) : 0;
      const fanAngle = (t - 0.5) * spread * DEG(9);
      const jitterAngle = (rng() - 0.5) * spread * DEG(7);
      const jx = (rng() - 0.5) * spread * 0.48;
      const jz = (rng() - 0.5) * spread * 0.36;
      const y = CARD_T * 0.5 + i * (CARD_T + CARD_GAP);
      return {
        pos: [jx, y, jz] as [number, number, number],
        rotY: fanAngle + jitterAngle,
      };
    });
  }, [stackCount, spread]);

  const stackTopY = stackCount * (CARD_T + CARD_GAP);
  const heroY = stackTopY + 2.5;

  return (
    <group>
      {stackPoses.map((pose, i) => (
        <mesh
          key={i}
          geometry={cardGeo}
          material={cardMaterials}
          position={pose.pos}
          rotation={[0, pose.rotY, 0]}
          castShadow
          receiveShadow
        />
      ))}
      {/* 顶部悬浮展示名片 */}
      <mesh
        geometry={cardGeo}
        material={cardMaterials}
        position={[0.35, heroY, -0.2]}
        rotation={[DEG(-7), DEG(14), DEG(-5)]}
        castShadow
        receiveShadow
      />
    </group>
  );
}

export const BUSINESS_CARD_MODEL: ModelDefinition = {
  id: 'print-business-card',
  name: 'Business Card Stack',
  nameZh: '名片叠放组',
  category: 'print',
  tags: ['名片', '文具', 'VI', '刷边', '棉纸', '品牌'],
  blurb: '厚重棉纸扇形微错叠放，荧光刷边与一张悬浮名片勾勒品牌锋芒。',
  defaultTransform: {
    position: [0, 0, 0],
    rotation: [0, -12, 0],
    scale: [1, 1, 1],
  },
  focusDistance: 25,
  slots: [
    {
      id: 'front',
      label: '名片正面',
      accept: 'image',
      aspect: CARD_W / CARD_H,
      roughness: 0.76,
    },
    {
      id: 'back',
      label: '名片背面',
      accept: 'image',
      aspect: CARD_W / CARD_H,
      roughness: 0.76,
    },
  ],
  params: [
    {
      key: 'stackCount',
      label: '叠放张数',
      type: 'slider',
      default: 16,
      min: 1,
      max: 30,
      step: 1,
      group: '叠放',
    },
    {
      key: 'spread',
      label: '扇形错位',
      type: 'slider',
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.05,
      group: '叠放',
    },
    {
      key: 'cornerRadius',
      label: '圆角半径',
      type: 'slider',
      default: 0.2,
      min: 0,
      max: 0.45,
      step: 0.05,
      unit: 'cm',
      group: '纸张',
    },
    {
      key: 'paperWeight',
      label: '纸张材质',
      type: 'select',
      default: 'cotton',
      group: '纸张',
      options: [
        { value: 'cotton', label: '高磅棉纸' },
        { value: 'black', label: '深邃黑卡' },
        { value: 'kraft', label: '原色牛皮' },
      ],
    },
    {
      key: 'edgeColor',
      label: '刷边颜色',
      type: 'color',
      default: '#d8ff4a',
      group: '工艺',
    },
  ],
  Component: BusinessCardComponent,
};
