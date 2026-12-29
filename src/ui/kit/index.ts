/**
 * Vitrine · 范样橱窗 — 基础组件库统一出口（契约 §3.6）
 *
 * 零外部 UI 库依赖（仅 react / clsx / lucide-react），全部组件支持
 * className 追加与 disabled，键盘可访问。
 */

export { Panel, type PanelProps } from './Panel';
export { Section, type SectionProps } from './Section';
export { Slider, type SliderProps } from './Slider';
export {
  ColorField,
  VITRINE_SWATCHES,
  DEFAULT_COLOR_PRESETS,
  type ColorFieldProps,
  type SwatchPreset,
} from './ColorField';
export { Toggle, type ToggleProps } from './Toggle';
export { Segmented, type SegmentedProps, type SegmentedOption } from './Segmented';
export { SelectField, type SelectFieldProps, type SelectOption } from './SelectField';
export { NumberField, type NumberFieldProps } from './NumberField';
export { TextField, type TextFieldProps } from './TextField';
export { IconButton, type IconButtonProps, type IconButtonVariant } from './IconButton';
export { Button, type ButtonProps, type ButtonVariant, type ButtonSize } from './Button';
export { Modal, type ModalProps } from './Modal';
export { ToastHost } from './ToastHost';
export { ParamControls, type ParamControlsProps } from './ParamControls';
export { Tooltip, type TooltipProps, type TooltipPlacement } from './Tooltip';
export { useDelayedFlag } from './utils';
