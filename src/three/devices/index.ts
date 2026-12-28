/**
 * S03 `models-device` — 9 个高精度程序化数码设备与悬浮 UI 样机
 * 默认初始样机 `device-phone-pro` 置于首位
 */

import type { ModelDefinition } from '@/types/scene';
import { PHONE_PRO_MODEL } from './PhonePro';
import { PHONE_DUO_MODEL } from './PhoneDuo';
import { PHONE_FLIP_MODEL } from './PhoneFlip';
import { TABLET_PRO_MODEL } from './TabletPro';
import { LAPTOP_PRO_MODEL } from './LaptopPro';
import { WATCH_ULTRA_MODEL } from './WatchUltra';
import { MONITOR_STUDIO_MODEL } from './MonitorStudio';
import { GLASS_CARD_MODEL } from './GlassCard';
import { FLOATING_SCREENS_MODEL } from './FloatingScreens';

export const DEVICE_MODELS: ModelDefinition[] = [
  PHONE_PRO_MODEL,
  PHONE_DUO_MODEL,
  PHONE_FLIP_MODEL,
  TABLET_PRO_MODEL,
  LAPTOP_PRO_MODEL,
  WATCH_ULTRA_MODEL,
  MONITOR_STUDIO_MODEL,
  GLASS_CARD_MODEL,
  FLOATING_SCREENS_MODEL,
];

export {
  PHONE_PRO_MODEL,
  PHONE_DUO_MODEL,
  PHONE_FLIP_MODEL,
  TABLET_PRO_MODEL,
  LAPTOP_PRO_MODEL,
  WATCH_ULTRA_MODEL,
  MONITOR_STUDIO_MODEL,
  GLASS_CARD_MODEL,
  FLOATING_SCREENS_MODEL,
};
