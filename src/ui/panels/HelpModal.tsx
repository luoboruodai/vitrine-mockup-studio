/**
 * S11 `ui-panels` — 帮助弹窗：中文快捷键说明 + 版本与隐私事实
 * 由 TopBar 帮助按钮或 `?` / `Cmd/Ctrl+/` 通过 HELP_EVENT 事件打开
 */

import { useEffect, useState } from 'react';
import type React from 'react';
import { Modal } from '@/ui/kit';
import { HELP_EVENT } from './hooks';
import pkg from '../../../package.json';

interface ShortcutItem {
  keys: string[];
  desc: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: '素材与工程',
    items: [
      { keys: ['拖入文件'], desc: '贴到当前目标槽位并入库，按 Esc 只入库不贴图' },
      { keys: ['⌘/Ctrl', 'V'], desc: '粘贴剪贴板图片或视频到目标槽位并入库' },
      { keys: ['⌘/Ctrl', 'E'], desc: '打开导出弹窗（导出弹窗内可复制 PNG 到剪贴板）' },
      { keys: ['⌘/Ctrl', 'O'], desc: '打开工程文件（.vitrine.json）' },
      { keys: ['⌘/Ctrl', 'S'], desc: '保存工程文件（.vitrine.json）' },
    ],
  },
  {
    title: '界面与编辑',
    items: [
      { keys: ['空格'], desc: '播放 / 暂停动画' },
      { keys: ['H'], desc: '隐藏 / 显示全部界面（⌘/Ctrl + Shift + H 同效，隐藏后按 H 恢复）' },
      { keys: ['Delete'], desc: '删除选中的样机或文字图层（不删除关键帧）' },
      { keys: ['⌘/Ctrl', 'Z'], desc: '撤销上一步操作' },
      { keys: ['⌘/Ctrl', '⇧', 'Z'], desc: '重做已撤销的操作' },
      { keys: ['?'], desc: '打开 / 关闭本帮助（⌘/Ctrl + / 同效）' },
      { keys: ['Esc'], desc: '关闭弹窗或浮层菜单' },
    ],
  },
  {
    title: '画布与时间轴',
    items: [
      { keys: ['左键拖拽'], desc: '旋转 3D 视角' },
      { keys: ['右键拖拽'], desc: '平移视角' },
      { keys: ['滚轮'], desc: '缩放视角' },
      { keys: ['拖拽文字'], desc: '移动文字位置（双击编辑内容）' },
      { keys: ['点击关键帧'], desc: '打开缓动设置（键盘聚焦后按 Enter 或空格亦可）' },
      { keys: ['← / →'], desc: '选中关键帧后按 1 帧移动（按住 Alt 微调 0.01 秒）' },
      { keys: ['Alt + 拖关键帧'], desc: '关闭吸附，自由拖动关键帧时间' },
      { keys: ['右键关键帧'], desc: '删除该关键帧（关键帧聚焦时按 Delete 亦可）' },
    ],
  },
];

const GROUP_LABEL_STYLE: React.CSSProperties = {
  fontSize: 'var(--af-text-xs)',
  fontWeight: 500,
  color: 'var(--af-text-dim)',
  letterSpacing: 0,
  marginBottom: 'var(--af-space-2)',
};

export function HelpModal(): React.JSX.Element {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onToggle = () => setOpen((v) => !v);
    window.addEventListener(HELP_EVENT, onToggle);
    return () => window.removeEventListener(HELP_EVENT, onToggle);
  }, []);

  return (
    <Modal open={open} title="帮助与快捷键" onClose={() => setOpen(false)} width={560}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--af-space-4)' }}>
        <p
          style={{
            margin: 0,
            fontSize: 'var(--af-text-sm)',
            color: 'var(--af-text-dim)',
            lineHeight: 'var(--af-leading-normal)',
          }}
        >
          所有素材与工程文件均在本地处理，不上传任何数据。输入框聚焦时单键快捷键不生效。
        </p>

        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <div style={GROUP_LABEL_STYLE}>{group.title}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--af-space-2)' }}>
              {group.items.map((s) => (
                <div
                  key={s.desc}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 'var(--af-space-3)',
                    minHeight: 20,
                    fontSize: 'var(--af-text-sm)',
                  }}
                >
                  <span style={{ color: 'var(--af-text-dim)', lineHeight: 1.45 }}>{s.desc}</span>
                  <span
                    style={{
                      display: 'inline-flex',
                      gap: 'var(--af-space-1)',
                      flexShrink: 0,
                    }}
                  >
                    {s.keys.map((k) => (
                      <kbd key={k} className="af-kbd">
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}

        <div
          style={{
            paddingTop: 'var(--af-space-3)',
            borderTop: '1px solid var(--af-line)',
            fontSize: 'var(--af-text-xs)',
            color: 'var(--af-text-dim)',
            fontFamily: 'var(--af-font-mono)',
            fontVariantNumeric: 'tabular-nums',
            lineHeight: 1.6,
          }}
        >
          v{pkg.version} · vitrine-mockup-studio
        </div>
      </div>
    </Modal>
  );
}
