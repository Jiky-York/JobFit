import { useState } from 'react';
import type { ResumeContent, Variant } from '../core/types';
import { ERROR_ACTIONS } from '../core/parse';

interface Props {
  active: Variant | null;
  content: ResumeContent;
  jdText: string;
  jdMode: 'text' | 'link';
  onJdText: (s: string) => void;
  onJdMode: (m: 'text' | 'link') => void;
  onRewrite: () => void;
  loading: number | null;
  error: string | null;
  onErrorAction: (code: string) => void;
  quotaMessage: string;
  onOpenExport: () => void;
  imported: { route: string[]; low: number; degraded: boolean } | null;
  lowIds: Set<string>;
}

export default function CenterPanel(p: Props) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [order, setOrder] = useState<Record<string, string[]>>({});
  const [dragging, setDragging] = useState<{ section: string; id: string } | null>(null);

  const bulletsOf = (sectionId: string, ids: string[]) => {
    const saved = order[sectionId];
    return saved ?? ids;
  };

  const reorder = (sectionId: string, from: string, to: string) => {
    const current = order[sectionId] ?? p.content.sections.find((s) => s.id === sectionId)?.bullets.map((b) => b.id) ?? [];
    const next = [...current];
    const i = next.indexOf(from), j = next.indexOf(to);
    if (i < 0 || j < 0 || i === j) return;
    next.splice(i, 1);
    next.splice(j, 0, from);
    setOrder((o) => ({ ...o, [sectionId]: next }));
  };

  return (
    <main className="panel-center" aria-label="编辑区">
      <div className="panel-head">
        <div className="panel-title">
          {p.active ? p.active.name : '未选择变体'}
          {p.active?.status === 'applied' && <span className="badge badge-blue">已投递</span>}
        </div>
        <div className="panel-sub">逐条采纳后写入变体 diff · 主档案始终只读</div>
      </div>
      <div className="panel-body">
        <div className="card jd-card">
          <div className="jd-head">
            <div className="panel-title">目标岗位 JD</div>
            <div className="seg" role="tablist" aria-label="JD 输入方式">
              <button className={p.jdMode === 'text' ? 'active' : ''} onClick={() => p.onJdMode('text')}>粘贴文本</button>
              <button className={p.jdMode === 'link' ? 'active' : ''} onClick={() => p.onJdMode('link')}>链接</button>
            </div>
          </div>
          {p.jdMode === 'text' ? (
            <textarea className="jd-textarea" value={p.jdText} onChange={(e) => p.onJdText(e.target.value)} placeholder="粘贴岗位职责与任职要求…" aria-label="JD 文本" />
          ) : (
            <input className="jd-textarea" style={{ minHeight: 38, height: 38 }} defaultValue="https://example.com/jobs/123456" aria-label="JD 链接" readOnly />
          )}
          <div className="action-row">
            <button className="btn btn-primary" onClick={p.onRewrite} disabled={p.loading !== null}>
              {p.loading !== null ? '改写中…' : '开始 JD 改写'}
            </button>
            <button className="btn" onClick={p.onOpenExport}>选模板 / 导出</button>
            <span className="hint">{p.quotaMessage} · MOCK 加速演示</span>
          </div>
          {p.error && (
            <div className="error-box" role="alert">
              <strong>{p.error}</strong>
              <p>{ERROR_ACTIONS[p.error] ?? '请重试，或改用手动录入兜底。'}</p>
              <button className="btn btn-sm" onClick={() => p.onErrorAction(p.error as string)}>
                {p.error === 'QUOTA_EXCEEDED' ? '升级到 PRO（演示）' : '重试 / 改粘贴文本'}
              </button>
            </div>
          )}
        </div>

        {p.imported && (
          <div className="card" style={{ padding: '11px 14px', marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 5 }}>解析降级管线</div>
            <div className="hint">{p.imported.route.join(' → ')}</div>
            {p.imported.low > 0 && <div className="hint" style={{ color: 'var(--amber)', marginTop: 4 }}>⚠️ {p.imported.low} 个字段置信度 &lt; 0.7，已标黄「请核对」（Partial 态）</div>}
          </div>
        )}

        {p.content.sections.map((s) => {
          const ids = bulletsOf(s.id, s.bullets.map((b) => b.id));
          const byId = new Map(s.bullets.map((b) => [b.id, b]));
          const isCollapsed = collapsed[s.id] ?? false;
          return (
            <section className="card section-card" key={s.id}>
              <div className="section-head">
                <h3>{s.title}</h3>
                <span className="count">{s.bullets.length} 条</span>
                <button className="chevron" onClick={() => setCollapsed((c) => ({ ...c, [s.id]: !isCollapsed }))} aria-expanded={!isCollapsed}>
                  {isCollapsed ? '展开 ▾' : '折叠 ▴'}
                </button>
              </div>
              {!isCollapsed && (
                <div className="bullet-list">
                  {ids.map((id) => {
                    const b = byId.get(id);
                    if (!b) return null;
                    const overridden = p.active?.diff.overrides[id] !== undefined;
                    const low = b.confidence < 0.7 || p.lowIds.has(id);
                    return (
                      <div
                        key={id}
                        className={`bullet ${low ? 'low' : ''} ${overridden ? 'overridden' : ''}`}
                        draggable
                        onDragStart={() => setDragging({ section: s.id, id })}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => { if (dragging?.section === s.id) reorder(s.id, dragging.id, id); setDragging(null); }}
                        onDragEnd={() => setDragging(null)}
                      >
                        <span className="drag-handle" title="仅调整当前视图顺序，不写回主档案" aria-hidden="true">⠿</span>
                        <span className="bullet-text">{b.text}</span>
                        {low && <span className="badge badge-yellow" title={`置信度 ${b.confidence}`}>⚠ 请核对</span>}
                        {overridden && <span className="badge badge-blue">已适配</span>}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
        <div className="hint" style={{ marginTop: 14, textAlign: 'center' }}>
          🔒 以上内容由主档案 + 变体 diff 合并渲染；AI 建议不会自动写入
        </div>
      </div>
    </main>
  );
}
