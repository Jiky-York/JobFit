import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { ResumeContent, TemplateId } from '../core/types';
import { basicKey } from './compose';
import type { Theme } from './editorState';
import type { DensityMode } from './renderControl';
import { contractForTemplate, initialParams, layoutVars, type LayoutParams } from './layoutEngine';
import { prefsBaseline, type DisplayPrefs } from './displayPrefs';

interface Props {
  content: ResumeContent;
  templateId: TemplateId;
  theme: Theme;
  indents?: Record<string, number>;
  /** P0-2 纯显示密度：只写 CSS 变量，不改变 content / 结构 / 条目数 */
  density?: DensityMode;
  /** 排版重排引擎产出的版面档位（渲染出口）；缺省为原始排版 */
  layout?: LayoutParams | null;
  /** 详情页三个 slider 的显示偏好；缺省沿用未压缩基线 */
  prefs?: DisplayPrefs | null;
  interactive?: boolean;
  highlightId?: string | null;
  onLocate?: (id: string) => void;
  onInlineEdit?: (key: string, text: string) => void;
}

/** 纸张同源渲染：预览、点击定位、就地编辑、打印 PDF 共用这一棵树（沿用 v5 模板 contract） */
export default function PaperDocument({ content, templateId, theme, indents = {}, density = 'normal', layout = null, prefs = null, interactive = false, highlightId, onLocate, onInlineEdit }: Props) {
  const [editing, setEditing] = useState<{ key: string; value: string } | null>(null);

  const c = contractForTemplate(templateId);
  // 三个 slider 提供渲染基线；压缩档位只是乘在基线上的 ≤1 降级比例，两者天然叠加不打架
  const base = prefsBaseline(prefs, theme.spacing, density);
  const engine = layoutVars(layout ?? initialParams(c), c, base);
  const style = {
    '--doc-accent': theme.color,
    ...engine,
    fontFamily: theme.font === 'serif' ? '"Songti SC", "SimSun", serif' : '-apple-system, "PingFang SC", "Noto Sans CJK SC", sans-serif',
  } as CSSProperties;

  const commit = () => {
    if (editing && onInlineEdit) onInlineEdit(editing.key, editing.value);
    setEditing(null);
  };
  const field = (key: string, text: string, className: string, tag: 'h1' | 'div' = 'div') => {
    const active = editing?.key === key;
    const common = {
      className: `${className} ${highlightId === key ? 'is-highlight' : ''}`,
      onClick: () => interactive && onLocate?.(key),
      onDoubleClick: () => interactive && setEditing({ key, value: text }),
      title: interactive ? '点一下定位到左侧 · 双击直接改' : undefined,
    };
    if (active) {
      return <input key={key} className="paper-inline-input" autoFocus value={editing.value}
        onChange={(e) => setEditing({ key, value: e.target.value })}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(null); }} />;
    }
    return tag === 'h1' ? <h1 {...common}>{text}</h1> : <div {...common}>{text}</div>;
  };

  const sections = content.sections;
  const block = (id: string) => {
    const s = sections.find((x) => x.id === id);
    if (!s) return null;
    return (
      <section className={`paper-section ${layout?.folded.includes(s.title) ? 'paper-folded' : ''}`} key={s.id}
        data-layout-id={s.id}>
        <h2 onClick={() => interactive && onLocate?.(s.id)} title={interactive ? '点标题定位到左侧模块' : undefined}>{s.title}</h2>
        <ul>
          {s.bullets.map((b) => {
            const active = editing?.key === b.id;
            return (
              <li key={b.id} className={`paper-bullet ${highlightId === b.id ? 'is-highlight' : ''}`}
                data-layout-id={b.id}
                style={{ paddingLeft: `${(indents[b.id] ?? 0) * 16}px` }}
                onClick={() => interactive && onLocate?.(b.id)}
                onDoubleClick={() => interactive && setEditing({ key: b.id, value: b.text })}
                title={interactive ? '点一下定位到左侧 · 双击直接改' : undefined}>
                {active ? (
                  <input className="paper-inline-input" autoFocus value={editing.value}
                    onChange={(e) => setEditing({ key: b.id, value: e.target.value })}
                    onBlur={commit}
                    onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(null); }} />
                ) : b.text || '（空，双击填写）'}
                {interactive && !active && <button className="paper-edit-hint" aria-label="就地编辑"
                  onClick={(e) => { e.stopPropagation(); setEditing({ key: b.id, value: b.text }); }}>✎</button>}
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  return (
    <article className={`paper-doc tpl-${templateId}`} style={style}>
      {theme.cover && (
        <div className="paper-cover">
          <div className="paper-cover-name">{content.name}</div>
          <div className="paper-cover-role">{content.title}</div>
          <div className="paper-cover-rule" />
        </div>
      )}
      <header className="paper-header">
        {field(basicKey('name'), content.name, 'paper-name', 'h1')}
        {field(basicKey('title'), content.title, 'paper-role')}
        <div className="paper-contact">
          {(['city', 'email', 'phone'] as const).map((k) => (
            <span key={k} onClick={() => interactive && onLocate?.(basicKey(k))}
              onDoubleClick={() => interactive && setEditing({ key: basicKey(k), value: content.contact[k] })}
              title={interactive ? '双击直接改' : undefined}>{content.contact[k]}</span>
          ))}
        </div>
        <div className="paper-rule" />
      </header>
      {templateId === 'two-column' ? (
        <div className="paper-cols">
          <div className="paper-side">{sections.filter((s) => ['basic', 'education', 'skills'].includes(s.id)).map((s) => block(s.id))}</div>
          <div className="paper-main">{sections.filter((s) => !['basic', 'education', 'skills'].includes(s.id)).map((s) => block(s.id))}</div>
        </div>
      ) : (
        <div className="paper-main">{sections.map((s) => block(s.id))}</div>
      )}
      {theme.letter && (
        <section className="paper-letter"><h2>自荐信</h2><div className="paper-letter-box" /></section>
      )}
    </article>
  );
}
