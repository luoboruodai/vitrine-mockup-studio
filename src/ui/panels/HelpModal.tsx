/**
 * S11 `ui-panels` — 帮助弹窗：中文快捷键说明 + 关于
 * 由 TopBar 帮助按钮或 `?` / `Cmd/Ctrl+/` 通过 HELP_EVENT 事件打开
 */

import { useEffect, useState } from 'react';
import type React from 'react';
import { Modal } from '@/ui/kit';
import { HELP_EVENT } from './hooks';

const SHORTCUTS: { keys: string[]; desc: string }[] = [
  { keys: ['空格'], desc: '播放 / 暂停动画' },
  { keys: ['Delete'], desc: '删除选中的样机、文字或时间轴关键帧' },
  { keys: ['H'], desc: '隐藏 / 显示全部界面（HUD）' },
  { keys: ['⌘/Ctrl', 'E'], desc: '打开导出弹窗' },
  { keys: ['⌘/Ctrl', 'O'], desc: '打开工程文件（.vitrine.json）' },
  { keys: ['⌘/Ctrl', 'S'], desc: '保存工程文件（.vitrine.json）' },
  { keys: ['⌘/Ctrl', 'Z'], desc: '撤销上一步操作' },
  { keys: ['⌘/Ctrl', '⇧', 'Z'], desc: '重做已撤销的操作' },
  { keys: ['⌘/Ctrl', '⇧', 'H'], desc: '快速隐藏 / 显示界面' },
  { keys: ['?'], desc: '打开 / 关闭本帮助' },
  { keys: ['⌘/Ctrl', '/'], desc: '打开本帮助（菜单快捷键）' },
  { keys: ['Esc'], desc: '关闭本帮助弹窗' },
  { keys: ['左键拖拽'], desc: '旋转 3D 视角' },
  { keys: ['右键拖拽'], desc: '平移视角' },
  { keys: ['滚轮'], desc: '缩放视角' },
  { keys: ['拖拽文字'], desc: '调整文字图层位置（双击编辑内容）' },
  { keys: ['Alt + 拖关键帧'], desc: '关闭帧吸附，自由微调关键帧时间' },
  { keys: ['右键关键帧'], desc: '删除该关键帧' },
  { keys: ['拖入文件'], desc: '把图片/视频拖入窗口导入素材' },
];

export function HelpModal(): React.JSX.Element {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onToggle = () => setOpen((v) => !v);
    window.addEventListener(HELP_EVENT, onToggle);
    return () => window.removeEventListener(HELP_EVENT, onToggle);
  }, []);

  return (
    <Modal open={open} title="Vitrine · 范样橱窗" onClose={() => setOpen(false)} width={520}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <div
            style={{
              fontFamily: 'var(--af-font-serif)',
              fontSize: 18,
              fontWeight: 600,
              color: 'var(--af-text)',
            }}
          >
            Vitrine · 范样橱窗
          </div>
          <div style={{ fontSize: 12, color: 'var(--af-text-dim)', marginTop: 4, lineHeight: 1.6 }}>
            跨平台 3D 样机陈列工具 —— 深夜画廊 × 独立杂志 × 陶土工作室。
            实时 3D 样机渲染与动态海报工作台。程序化建模、物理光影、海报级文字排版、
            两点式动画与高级关键帧时间轴，支持高分辨率静态图与透明通道视频导出。
          </div>
        </div>

        <div className="af-divider" />

        <div>
          <div className="af-section__title" style={{ marginBottom: 8 }}>快捷键与操作</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {SHORTCUTS.map((s) => (
              <div
                key={s.desc}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  fontSize: 12,
                }}
              >
                <span style={{ color: 'var(--af-text-dim)' }}>{s.desc}</span>
                <span style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                  {s.keys.map((k) => (
                    <kbd key={k} className="af-kbd">
                      {k}
                    </kbd>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="af-divider" />

        <div
          style={{
            fontSize: 11,
            color: 'var(--af-text-mute)',
            fontFamily: 'var(--af-font-mono)',
            lineHeight: 1.6,
          }}
        >
          v1.0.0 · vitrine-mockup-studio
          <br />
          所有素材与工程文件均在本地处理，不上传任何数据。
        </div>
      </div>
    </Modal>
  );
}
