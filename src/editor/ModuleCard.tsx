import type { Section } from '../core/types';

interface Props {
  section: Section;
  isCustom: boolean;
  collapsed: boolean;
  loading: boolean;
  error: boolean;
  highlightId: string | null;
  indents: Record<string, number>;
  onToggleCollapse: () => void;
  onToggleHide: () => void;
  onDelete: () => void;
  onModuleDragStart: () => void;
  onModuleDrop: () => void;
  onEditBullet: (id: string, text: string) => void;
  onAddBullet: () => void;
  onRemoveBullet: (id: string) => void;
  onReorderBullet: (from: string, to: string) => void;
  onIndent: (id: string) => void;
  onRetry: () => void;
}

export default function ModuleCard(p: Props) {
  const s = p.section;
  return (
    <section className={`mod-card ${p.highlightId === s.id ? 'is-highlight' : ''}`} data-anchor={s.id}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); p.onModuleDrop(); }}>
      <div className="mod-head">
        <span className="mod-grip" draggable onDragStart={p.onModuleDragStart} title="拖动调整模块顺序" aria-label="拖动排序">⠿</span>
        <button className="mod-title" onClick={p.onToggleCollapse} aria-expanded={!p.collapsed}>
          <span className={`mod-chevron ${p.collapsed ? '' : 'open'}`}>▸</span> {s.title}
        </button>
        <span className="mod-count">{s.bullets.length}</span>
        <div className="mod-tools">
          <button onClick={p.onToggleHide} title="隐藏模块" aria-label="隐藏模块">👁</button>
          <button onClick={p.onDelete} title={p.isCustom ? '删除模块' : '移除模块（可再添加）'} aria-label="删除模块">🗑</button>
        </div>
      </div>
      {!p.collapsed && (
        <div className="mod-body">
          {p.loading ? (
            <div className="mod-skeleton">
              <div className="skeleton" style={{ width: '94%' }} /><div className="skeleton" style={{ width: '76%' }} /><div className="skeleton" style={{ width: '86%' }} />
            </div>
          ) : p.error ? (
            <div className="mod-error">
              <span>这一段没能载入，内容没有丢失。</span>
              <button className="btn btn-sm" onClick={p.onRetry}>重试</button>
            </div>
          ) : s.bullets.length === 0 ? (
            <div className="mod-empty">
              <button className="mod-empty-add" onClick={p.onAddBullet}>点击添加第一项</button>
            </div>
          ) : (
            <div className="mod-bullets">
              {s.bullets.map((b) => (
                <div key={b.id} className={`mod-bullet ${b.confidence < 0.7 ? 'low' : ''} ${p.highlightId === b.id ? 'is-highlight' : ''}`}
                  data-anchor={b.id} draggable
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', b.id); }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); const from = e.dataTransfer.getData('text/plain'); if (from) p.onReorderBullet(from, b.id); }}
                  style={{ paddingLeft: `${(p.indents[b.id] ?? 0) * 16}px` }}>
                  <span className="mod-grip small" aria-hidden="true">⠿</span>
                  <input value={b.text} placeholder="写点什么…" aria-label={`${s.title} 内容`}
                    onChange={(e) => p.onEditBullet(b.id, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab') { e.preventDefault(); p.onIndent(b.id); }
                      if (e.key === 'Enter') { e.preventDefault(); p.onAddBullet(); }
                    }} />
                  {b.confidence < 0.7 && <span className="badge badge-yellow" title={`置信度 ${b.confidence}`}>⚠ 请核对</span>}
                  <button className="mod-bullet-del" onClick={() => p.onRemoveBullet(b.id)} title="删除这条" aria-label="删除这条">×</button>
                </div>
              ))}
            </div>
          )}
          {!p.loading && !p.error && (
            <button className="mod-add" onClick={p.onAddBullet}>+ 添加{p.isCustom ? '一条' : '条目'}</button>
          )}
        </div>
      )}
    </section>
  );
}
