import type { Strength } from '../core/ai';
import type { AppState, Variant } from '../core/types';
import { diffSize } from '../core/diff';

interface Props {
  state: AppState;
  active: Variant | null;
  onSelect: (id: string) => void;
  onNewVariant: () => void;
  onStrength: (s: Strength) => void;
}

const LABEL: Record<Strength, string> = { conservative: '保守', standard: '标准', aggressive: '激进' };

export default function LeftPanel({ state, active, onSelect, onNewVariant, onStrength }: Props) {
  return (
    <aside className="panel-left" aria-label="档案树">
      <div className="panel-head">
        <div className="panel-title">档案树</div>
        <div className="panel-sub" style={{ color: '#8b9ab5' }}>一份主档案 · N 个 JD 变体</div>
      </div>

      <div className="rail-label">主档案 · MASTER</div>
      <div className="master-node">
        <div className="ico" aria-hidden="true">📁</div>
        <div>
          <strong>{state.master.name}</strong>
          <small>{state.master.title}</small>
        </div>
        <span className="lock-tag" title="唯一事实源，AI 永不覆盖">🔒 只读</span>
      </div>

      <div className="rail-label">JD 变体 · {state.variants.length}</div>
      <div className="variant-list">
        {state.variants.map((v) => (
          <button key={v.id} className={`variant-node ${active?.id === v.id ? 'active' : ''}`} onClick={() => onSelect(v.id)}>
            <span className={`dot ${v.status === 'applied' ? 'applied' : ''}`} aria-hidden="true" />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.name}</span>
            <span className="diff-count">Δ{diffSize(v.diff)}</span>
          </button>
        ))}
      </div>
      <button className="new-variant-btn" onClick={onNewVariant}>+ 新建变体</button>

      <div className="rail-bottom">
        <div className="rail-label">改写强度 · exp_rewrite_strength_default</div>
        <div className="strength-picker" role="group" aria-label="改写强度">
          {(Object.keys(LABEL) as Strength[]).map((s) => (
            <button key={s} className={`strength-opt ${state.strength === s ? 'active' : ''}`} onClick={() => onStrength(s)}>
              {LABEL[s]}
            </button>
          ))}
        </div>
        <div className="rail-note">
          保守仅清理措辞；标准升级动词；激进重述已有数字。任何档位新增实体都会被闸门①拦下。
        </div>
      </div>
    </aside>
  );
}
