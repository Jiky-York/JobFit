import { useState } from 'react';
import type { TemplateId } from '../core/types';
import { TEMPLATE_META } from '../core/export';
import type { Theme } from './editorState';
import { PREFS_LIMITS, type DisplayPrefs } from './displayPrefs';

interface Props {
  templateId: TemplateId;
  theme: Theme;
  prefs: DisplayPrefs;
  onPrefs: (patch: Partial<DisplayPrefs>) => void;
  onResetPrefs: () => void;
  onTemplate: (t: TemplateId) => void;
  onTheme: (patch: Partial<Theme>) => void;
  onClose: () => void;
}

const COLORS = [
  { hex: '#3358d4', name: '沉静蓝' }, { hex: '#0f8a5f', name: '松绿' },
  { hex: '#a86600', name: '暖棕' }, { hex: '#1a1a1a', name: '墨黑' },
];
type Tab = '模板' | '主题色' | '字体' | '间距' | '封面/自荐信';
const ADVANCED: Tab[] = ['主题色', '字体', '间距', '封面/自荐信'];

/** v7：不挡预览、实时套用；二级设置默认折叠，只露「模板」 */
export default function TemplateDrawer(p: Props) {
  const [tab, setTab] = useState<Tab>('模板');
  const [advanced, setAdvanced] = useState(false);
  const active: Tab = advanced ? tab : '模板';

  return (
    <aside className="ed-tpl-drawer" aria-label="换模板与主题">
      <div className="ed-tpl-head">
        <strong>换模板</strong>
        <button onClick={p.onClose} aria-label="关闭">✕</button>
      </div>
      <div className="ed-tpl-tabs">
        <button className={active === '模板' ? 'active' : ''} onClick={() => { setAdvanced(false); setTab('模板'); }}>模板</button>
        <button className={`ed-tpl-more ${advanced ? 'open' : ''}`} onClick={() => setAdvanced((o) => !o)} aria-expanded={advanced}>
          更多设置 {advanced ? '▴' : '▾'}
        </button>
      </div>
      {advanced && (
        <div className="ed-tpl-tabs-more">
          {ADVANCED.map((t) => <button key={t} className={active === t ? 'active' : ''} onClick={() => setTab(t)}>{t}</button>)}
        </div>
      )}
      <div className="ed-tpl-body">
        {active === '模板' && (
          <>
            {(Object.keys(TEMPLATE_META) as TemplateId[]).map((t) => (
              <button key={t} className={`ed-tpl-card ${p.templateId === t ? 'active' : ''}`} onClick={() => p.onTemplate(t)}>
                <span className={`ed-tpl-thumb thumb-${t}`} aria-hidden="true"><i /><i /><i /><i /></span>
                <span><strong>{TEMPLATE_META[t]!.name}</strong><small>{TEMPLATE_META[t]!.desc}</small></span>
              </button>
            ))}
            <div className="hint" style={{ marginTop: 12 }}>只换皮肤，内容不会变；右边实时生效。</div>
          </>
        )}
        {active === '主题色' && (
          <div className="ed-swatches">
            {COLORS.map((c) => (
              <button key={c.hex} className={p.theme.color === c.hex ? 'active' : ''} onClick={() => p.onTheme({ color: c.hex })}>
                <span style={{ background: c.hex }} /> {c.name}
              </button>
            ))}
          </div>
        )}
        {active === '字体' && (
          <div className="ed-swatches">
            {[{ k: 'sans', n: '无衬线 · 现代' }, { k: 'serif', n: '衬线 · 稳重' }].map((f) => (
              <button key={f.k} className={p.theme.font === f.k ? 'active' : ''} onClick={() => p.onTheme({ font: f.k })}>{f.n}</button>
            ))}
          </div>
        )}
        {active === '间距' && (
          <div className="ed-spacing">
            {/* 全民简历 §3.11 的三个即时生效 slider：单一浮出形态、不弹窗、不改内容 */}
            <div className="ed-spacing-row">
              <div className="hint">模块上下间距 <span>{p.prefs.gapPx}</span></div>
              <input type="range" min={PREFS_LIMITS.gap.min} max={PREFS_LIMITS.gap.max} step={PREFS_LIMITS.gap.step}
                value={p.prefs.gapPx} onChange={(e) => p.onPrefs({ gapPx: Number(e.target.value) })} aria-label="模块上下间距" />
            </div>
            <div className="ed-spacing-row">
              <div className="hint">行间距 <span>{p.prefs.leading.toFixed(2)}</span></div>
              <input type="range" min={PREFS_LIMITS.leading.min} max={PREFS_LIMITS.leading.max} step={PREFS_LIMITS.leading.step}
                value={p.prefs.leading} onChange={(e) => p.onPrefs({ leading: Number(e.target.value) })} aria-label="行间距" />
            </div>
            <div className="ed-spacing-row">
              <div className="hint">页面边距 <span>{p.prefs.padPx}</span></div>
              <input type="range" min={PREFS_LIMITS.pad.min} max={PREFS_LIMITS.pad.max} step={PREFS_LIMITS.pad.step}
                value={p.prefs.padPx} onChange={(e) => p.onPrefs({ padPx: Number(e.target.value) })} aria-label="页面边距" />
            </div>
            <button className="ed-spacing-reset" onClick={p.onResetPrefs}>恢复标准排版</button>
            <div className="hint" style={{ marginTop: 8 }}>只调整纸张留白，内容一个字都不会变；右边实时生效。</div>
          </div>
        )}
        {active === '封面/自荐信' && (
          <div className="ed-tpl-switches">
            <label><span>显示封面</span><input type="checkbox" checked={p.theme.cover ?? false} onChange={(e) => p.onTheme({ cover: e.target.checked })} /></label>
            <label><span>自荐信页</span><input type="checkbox" checked={p.theme.letter ?? false} onChange={(e) => p.onTheme({ letter: e.target.checked })} /></label>
            <div className="hint" style={{ marginTop: 10 }}>只调整纸张附加页，不写入任何内容；与导出同源。</div>
          </div>
        )}
      </div>
    </aside>
  );
}
