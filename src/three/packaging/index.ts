/**
 * 包装与器物样机库（席位 S05）
 * 9 个纯程序化包装模型，单位厘米，底部稳落 y=0。
 */

import type { ModelDefinition } from '@/types/scene';
import { serumPumpModel } from './SerumPumpBottle';
import { dropperBottleModel } from './DropperBottleSet';
import { creamJarModel } from './CreamJar';
import { cosmeticTubeModel } from './CosmeticTube';
import { beverageCanModel } from './BeverageCan';
import { rigidGiftBoxModel } from './RigidGiftBox';
import { mailerBoxModel } from './MailerBox';
import { pouchBagModel } from './PouchBag';
import { candleJarModel } from './CandleJar';

export const PACKAGING_MODELS: ModelDefinition[] = [
  serumPumpModel,
  dropperBottleModel,
  creamJarModel,
  cosmeticTubeModel,
  beverageCanModel,
  rigidGiftBoxModel,
  mailerBoxModel,
  pouchBagModel,
  candleJarModel,
];

export {
  SerumPumpBottle,
  serumPumpModel,
} from './SerumPumpBottle';
export {
  DropperBottleSet,
  dropperBottleModel,
} from './DropperBottleSet';
export {
  CreamJar,
  creamJarModel,
} from './CreamJar';
export {
  CosmeticTube,
  cosmeticTubeModel,
} from './CosmeticTube';
export {
  BeverageCan,
  beverageCanModel,
} from './BeverageCan';
export {
  RigidGiftBox,
  rigidGiftBoxModel,
} from './RigidGiftBox';
export {
  MailerBox,
  mailerBoxModel,
} from './MailerBox';
export {
  PouchBag,
  pouchBagModel,
} from './PouchBag';
export {
  CandleJar,
  candleJarModel,
} from './CandleJar';
