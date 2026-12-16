import type { AppState } from '../core/types';
import { diffSize } from '../core/diff';
import { TEMPLATE_META } from '../core/export';

export default function Library({ state, onOpen, onMarkApplied }: { state: AppState; onOpen: (id: string) => void; onMarkApplied: (id: string) => void }) {
  return (
    <div className="view">
      <div className="view-head">
        <h1>简历库 · 变体</h1>
        <p>变体只存相对主档案的 diff，数量无限；模板只是渲染皮肤，与内容解耦。</p>
      </div>
      <div className="card view-card" style={{ marginBottom: 16, maxWidth: 1080, marginLeft: 'auto', marginRight: 'auto' }}>
        <h3>主档案（唯一事实源）</h3>
        <div className="kv"><span>{state.master.name} · {state.master.title}</span><span>🔒 永不覆盖</span></div>
        <div className="hint" style={{ marginTop: 8 }}>{state.master.sections.length} 个分区 · {state.master.sections.reduce((n, s) => n + s.bullets.length, 0)} 条 bullet</div>
      </div>
      <div className="variant-grid" style={{ maxWidth: 1080, margin: '0 auto' }}>
        {state.variants.map((v) => (
          <div className="card lib-card" key={v.id}>
            <h3>{v.name}</h3>
            <div className="meta">{v.company} · {v.status === 'applied' ? '✓ 已投递' : '草稿'} · 模板 {TEMPLATE_META[v.templateId]?.name}</div>
            <div className="jd-line">{v.jdText}</div>
            <div className="kv"><span>diff 条数</span><span>Δ{diffSize(v.diff)}</span></div>
            <div className="action-row" style={{ marginTop: 10 }}>
              <button className="btn btn-sm btn-primary" onClick={() => onOpen(v.id)}>打开工作台</button>
              {v.status !== 'applied' && <button className="btn btn-sm" onClick={() => onMarkApplied(v.id)}>标记投递</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
