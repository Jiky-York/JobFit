import { useState } from 'react';

/** P1-5：抄「产品使用说明」抽屉形态 + 全民简历「常见问题」的 5 问，只抄形态不抄语法 */
const GROUPS: { title: string; items: { q: string; a: string }[] }[] = [
  {
    title: '填写与保存',
    items: [
      { q: '怎么保存？', a: '不需要手动保存。改完就自动存好，左上角会显示「已保存」，下次打开还在。' },
      { q: '怎么导出？', a: '点右上角「预览 · 导出」，在里面挑一个格式就行；纸张上看到的内容就是导出的内容。' },
    ],
  },
  {
    title: '调整内容',
    items: [
      { q: '怎么隐藏模块？', a: '在左边模块标题那一排点「隐藏」，右边纸张会立刻不显示它，内容没有删掉。' },
      { q: '隐藏后怎么显示？', a: '点左下「+ 添加模块」，在「恢复已隐藏」里点回那个模块即可。' },
      { q: '怎么调顺序？', a: '把左边的模块拖到想要的位置，或用模块里的箭头微调，右边纸张会一起变。' },
    ],
  },
];

export const HELP_QUESTIONS = GROUPS.flatMap((g) => g.items.map((i) => i.q));

export default function HelpDrawer({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="ed-help-drawer">
      <div className="ed-help-head">
        <strong>使用帮助</strong>
        <button onClick={onClose} aria-label="收起帮助">×</button>
      </div>
      <div className="ed-help-scroll">
        <p className="hint">点一下问题看答案，随时可以收起，纸张不受影响。</p>
        {GROUPS.map((g) => (
          <div className="ed-help-group" key={g.title}>
            <div className="ed-help-group-title">{g.title}</div>
            {g.items.map((it) => (
              <div className={`ed-help-item ${open === it.q ? 'open' : ''}`} key={it.q}>
                <button onClick={() => setOpen(open === it.q ? null : it.q)} aria-expanded={open === it.q}>{it.q}</button>
                {open === it.q && <p>{it.a}</p>}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
