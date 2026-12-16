import { useEffect, useState } from 'react';
import type { ResumeContent, Section } from '../core/types';
import { basicKey } from './compose';
import { PRESET_MODULES, type VariantEditor } from './editorState';
import { HINT_FIELDS, filterHints, hintList, hintListId } from './basicHints';
import ModuleCard from './ModuleCard';
import SelectionToolbar from './SelectionToolbar';

interface Props {
  content: ResumeContent;
  sections: Section[];
  ed: VariantEditor;
  highlightId: string | null;
  locateReq: { id: string; ts: number } | null;
  quotaMessage: string;
  loadingModules: boolean;
  errorModule: string | null;
  onRetry: () => void;
  onDismissTip: () => void;
  onEditBasic: (key: string, text: string) => void;
  onEditBullet: (id: string, text: string) => void;
  onAddBullet: (sid: string) => void;
  onRemoveBullet: (id: string) => void;
  onReorderBullet: (sid: string, from: string, to: string) => void;
  onIndent: (id: string) => void;
  onToggleHide: (sid: string) => void;
  onDeleteModule: (sid: string) => void;
  onReorderModule: (from: string, to: string) => void;
  onAddModule: (title: string) => void;
  onRestore: (sid: string) => void;
  onOpenAi: () => void;
  onOpenHelp: () => void;
  onExplain: (text: string) => void;
  knownSections: { id: string; title: string }[];
}

interface Selection { x: number; y: number; text: string }

export default function FormPanel(p: Props) {
  // v7 §1.6 模块默认折叠：只有首模块（基本信息）默认展开
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [addOpen, setAddOpen] = useState(false);
  const [dragModule, setDragModule] = useState<string | null>(null);
  const [sel, setSel] = useState<Selection | null>(null);
  const basicCollapsed = collapsed['basic'] ?? false;

  useEffect(() => {
    if (!p.locateReq) return;
    const el = document.querySelector(`[data-anchor="${p.locateReq.id}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const input = el.querySelector('input');
    if (input) (input as HTMLInputElement).focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.locateReq?.ts]);

  // 选中文本 → 浮动小工具条（input/textarea 的 selectionStart 与 DOM selection 都覆盖）
  useEffect(() => {
    const detect = () => {
      const ae = document.activeElement;
      if (ae instanceof HTMLInputElement || ae instanceof HTMLTextAreaElement) {
        const a = ae.selectionStart ?? 0, b = ae.selectionEnd ?? 0;
        if (b > a && ae.closest('.ed-form-scroll, .paper-doc')) {
          const r = ae.getBoundingClientRect();
          setSel({ x: Math.min(window.innerWidth - 100, r.left + Math.min(r.width / 2, 150)), y: Math.max(46, r.top - 6), text: ae.value.slice(a, b) });
          return;
        }
      }
      const s = window.getSelection();
      const text = s?.toString().trim() ?? '';
      const node = s?.anchorNode instanceof Element ? s.anchorNode : s?.anchorNode?.parentElement;
      if (text && s && s.rangeCount > 0 && node?.closest('.ed-form-scroll, .paper-doc')) {
        const r = s.getRangeAt(0).getBoundingClientRect();
        setSel({ x: Math.min(window.innerWidth - 100, r.left + r.width / 2), y: Math.max(46, r.top - 6), text });
        return;
      }
      setSel(null);
    };
    document.addEventListener('mouseup', detect);
    document.addEventListener('keyup', detect);
    return () => { document.removeEventListener('mouseup', detect); document.removeEventListener('keyup', detect); };
  }, []);

  const basics: { key: string; label: string; value: string }[] = [
    { key: basicKey('name'), label: '姓名', value: p.content.name },
    { key: basicKey('title'), label: '求职头衔', value: p.content.title },
    { key: basicKey('phone'), label: '电话', value: p.content.contact.phone },
    { key: basicKey('email'), label: '邮箱', value: p.content.contact.email },
    { key: basicKey('city'), label: '城市', value: p.content.contact.city },
  ];
  const hiddenMasters = p.knownSections.filter((s) => p.ed.hidden.includes(s.id));
  // P1-1：候选来自本地词表，随输入收敛；不发起任何请求，也不新增字段
  const basicValues = Object.fromEntries(basics.map((b) => [b.key, b.value])) as Record<string, string>;

  return (
    <div className="ed-form">
      <div className="ed-form-scroll">
        <div className="card ed-basics" data-anchor="basic">
          <div className="ed-basics-title">
            <button onClick={() => setCollapsed((c) => ({ ...c, basic: !basicCollapsed }))} aria-expanded={!basicCollapsed}>
              <span className={`mod-chevron ${basicCollapsed ? '' : 'open'}`}>▸</span> 基本信息
            </button>
            {!p.ed.tipDismissed && (
              <span className="ed-first-tip">先填基本信息 <button onClick={p.onDismissTip} aria-label="关闭引导">×</button></span>
            )}
          </div>
          {!basicCollapsed && (
            <div className="ed-basics-grid">
              {basics.map((b) => (
                <label key={b.key} data-anchor={b.key} className={p.highlightId === b.key ? 'is-highlight' : ''}>
                  <span>{b.label}</span>
                  <input value={b.value} onChange={(e) => p.onEditBasic(b.key, e.target.value)} aria-label={b.label}
                    list={hintList(b.key).length ? hintListId(b.key) : undefined} />
                </label>
              ))}
              {HINT_FIELDS.map((k) => (
                <datalist key={k} id={hintListId(k)}>
                  {filterHints(hintList(k), basicValues[k] ?? '', 8).map((v) => <option key={v} value={v} />)}
                </datalist>
              ))}
            </div>
          )}
        </div>

        {p.sections.map((s) => (
          <ModuleCard
            key={s.id} section={s}
            isCustom={p.ed.customSections.some((c) => c.id === s.id)}
            collapsed={collapsed[s.id] ?? true}
            loading={p.loadingModules}
            error={p.errorModule === s.id}
            highlightId={p.highlightId}
            indents={p.ed.indents}
            onToggleCollapse={() => setCollapsed((c) => ({ ...c, [s.id]: !(c[s.id] ?? true) }))}
            onToggleHide={() => p.onToggleHide(s.id)}
            onDelete={() => p.onDeleteModule(s.id)}
            onModuleDragStart={() => setDragModule(s.id)}
            onModuleDrop={() => { if (dragModule) p.onReorderModule(dragModule, s.id); setDragModule(null); }}
            onEditBullet={p.onEditBullet}
            onAddBullet={() => p.onAddBullet(s.id)}
            onRemoveBullet={p.onRemoveBullet}
            onReorderBullet={(from, to) => p.onReorderBullet(s.id, from, to)}
            onIndent={p.onIndent}
            onRetry={p.onRetry}
          />
        ))}

        <div className="ed-add-wrap">
          <button className="ed-add-module" onClick={() => setAddOpen((o) => !o)}>+ 添加模块</button>
          {addOpen && (
            <div className="ed-add-menu">
              <div className="ed-add-label">预设模块</div>
              {PRESET_MODULES.map((m) => <button key={m} onClick={() => { p.onAddModule(m); setAddOpen(false); }}>{m}</button>)}
              <button onClick={() => { p.onAddModule('自定义模块'); setAddOpen(false); }}>＋ 自定义模块</button>
              {hiddenMasters.length > 0 && <div className="ed-add-label">恢复已隐藏</div>}
              {hiddenMasters.map((s) => <button key={s.id} onClick={() => { p.onRestore(s.id); setAddOpen(false); }}>↩ {s.title}</button>)}
            </div>
          )}
        </div>
      </div>

      <div className="ed-ai-entry-wrap">
        <button className="ed-ai-entry" onClick={p.onOpenAi}>
          <span className="ed-ai-spark" aria-hidden="true">✨</span>
          <span className="ed-ai-text"><strong>贴入岗位 JD，帮我改写</strong><small>针对性调整措辞，逐条由你确认</small></span>
          <span className="ed-ai-arrow" aria-hidden="true">→</span>
        </button>
        <div className="ed-ai-quota">{p.quotaMessage}</div>
        <button className="ed-help-link" onClick={p.onOpenHelp}>使用帮助 · 5 个常见问题</button>
      </div>

      {sel && (
        <SelectionToolbar x={sel.x} y={sel.y}
          onPolish={() => { setSel(null); p.onOpenAi(); }}
          onExplain={() => { setSel(null); p.onExplain(sel.text); }} />
      )}
    </div>
  );
}
