import { useState } from 'react';
import type { MatchResult } from '../core/matchScore';
import type { ParsedJd, RiskFlag, Suggestion } from '../core/types';
import type { Strength } from '../core/ai';
import ProfileTags from './ProfileTags';
import { emptySkillChips, ignoredSkills, visibleSkills, type SkillChipState } from './skillChips';
import type { ObserverCtor } from './tagTelemetry';

interface Props {
  suggestions: Suggestion[];
  score: MatchResult;
  jdText: string;
  jdMode: 'text' | 'link';
  onJdText: (s: string) => void;
  onJdMode: (m: 'text' | 'link') => void;
  onRewrite: () => void;
  loading: number | null;
  /** 受控进度帧（可测性）：注入时覆盖 loading 的显示语义；不注入则完全沿用原有计时器驱动行为 */
  stepIndex?: number | null;
  error: string | null;
  onErrorAction: (code: string) => void;
  quotaMessage: string;
  strength: Strength;
  onStrength: (s: Strength) => void;
  onAdopt: (s: Suggestion, text: string, edited: boolean) => void;
  onReject: (s: Suggestion) => void;
  onCheckEdit: (s: Suggestion, text: string) => { riskFlag: RiskFlag; reasons: string[] };
  onClose: () => void;
  /** P0-1 岗位画像标签行：由已有 parseJd 结果投影，可选以保持既有非受控用法不变 */
  jd?: ParsedJd;
  variantId?: string;
  /** 可测性注入：驱动可见时长观察器，不注入时沿用浏览器 IntersectionObserver */
  tagObserverCtor?: ObserverCtor;
  /** P1-2：纯 UI 的「不再提示」清单；缺省时按空清单渲染，既有非受控用法不变 */
  skillChips?: SkillChipState;
  onDismissSkill?: (skill: string) => void;
  onRestoreSkills?: () => void;
}

const CHANGE: Record<string, string> = { wording: '措辞清理', verb_upgrade: '动词升级', keyword_align: '贴合岗位', quantify: '量化重述', reorder: '语序调整' };
const RISK: Record<RiskFlag, string> = { NONE: '✓ 可采纳', REVIEW: '⚠ 请确认', FABRICATION: '⛔ 已拦截' };
const STRENGTH: Record<Strength, string> = { conservative: '轻微', standard: '适中', aggressive: '明显' };
/** 进度只讲用户语言；核心层 REWRITE_STEPS 仅用于驱动节奏，不在界面暴露后台机制 */
const QUIET_STEPS = ['读懂你的经历', '对照岗位要求', '整理改写措辞', '逐条核对内容'] as const;

/** 静默运行：用户看不到后台机制，只在被拦时看到一句中性提示 */
function quietReason(s: Suggestion): string {
  if (s.riskFlag === 'FABRICATION') return '这条建议引入了原文没有的信息，请确认是否属实。';
  if (s.riskFlag === 'REVIEW') return '这条建议可能需要你核实一下，改后再采纳。';
  return '';
}

export default function AiDrawer(p: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [editMsg, setEditMsg] = useState('');

  /** 不传 stepIndex === 现有非受控用法：load 由上层 setTimeout 逐帧推进，行为不变 */
  const frame: number | null = p.stepIndex !== undefined ? p.stepIndex : p.loading;
  // 只表达算法已给出的清单；忽略/恢复都是显示偏好，不改算法、不改内容
  const chips = p.skillChips ?? emptySkillChips();
  const ignored = ignoredSkills(chips, p.variantId ?? '');
  const missing = visibleSkills(p.score.missingSkills, ignored);

  const submit = (s: Suggestion) => {
    const check = p.onCheckEdit(s, text);
    if (check.riskFlag === 'FABRICATION') { setEditMsg('这条仍引入了原文没有的信息，请确认后再试。'); return; }
    if (check.riskFlag === 'REVIEW' && !confirmed) { setEditMsg('请先勾选「我已确认属实」。'); return; }
    p.onAdopt(s, text.trim(), true);
    setEditing(null); setEditMsg('');
  };

  return (
    <aside className="ed-ai-drawer" aria-label="AI 改写">
      <div className="ed-ai-head">
        <button className="ed-ai-back" onClick={p.onClose}>← 对照预览</button>
        <strong>贴入岗位 JD，帮我改写</strong>
        <span className="hint">{p.quotaMessage}</span>
      </div>
      <div className="ed-ai-scroll">
        <div className="card ed-jd-card">
          <div className="ed-jd-head">
            <span>目标岗位描述</span>
            <div className="seg">
              <button className={p.jdMode === 'text' ? 'active' : ''} onClick={() => p.onJdMode('text')}>粘贴文本</button>
              <button className={p.jdMode === 'link' ? 'active' : ''} onClick={() => p.onJdMode('link')}>链接</button>
            </div>
          </div>
          {p.jdMode === 'text' ? (
            <textarea value={p.jdText} onChange={(e) => p.onJdText(e.target.value)} placeholder="把岗位描述贴进来…" aria-label="JD 文本" />
          ) : (
            <input readOnly defaultValue="https://example.com/jobs/123456" aria-label="JD 链接" />
          )}
          <ProfileTags variantId={p.variantId ?? ''} jd={p.jd} jdText={p.jdText} observerCtor={p.tagObserverCtor} />
          {(missing.length > 0 || ignored.length > 0) && (
            <div className="ed-skill-row">
              {missing.length > 0 && <span className="ed-skill-label">岗位里提到，简历里还没有</span>}
              <div className="ed-skill-chips">
                {missing.map((s) => (
                  <button key={s} className="ed-skill-chip" onClick={() => p.onDismissSkill?.(s)} aria-label={`不再提示 ${s}`}>
                    {s}<span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
              {ignored.length > 0 && (
                <button className="ed-skill-restore" onClick={p.onRestoreSkills}>已忽略 {ignored.length} 个 · 全部恢复</button>
              )}
            </div>
          )}
          <div className="ed-jd-actions">
            <button className="btn btn-primary" onClick={p.onRewrite} disabled={frame !== null}>
              {frame !== null ? '整理建议中…' : '生成建议'}
            </button>
            <span className="hint">岗位贴合度：{p.score.band}（仅供参考）</span>
            <div className="seg ed-strength" role="group" aria-label="改写力度">
              {(Object.keys(STRENGTH) as Strength[]).map((s) => (
                <button key={s} className={p.strength === s ? 'active' : ''} onClick={() => p.onStrength(s)}>{STRENGTH[s]}</button>
              ))}
            </div>
          </div>
          {p.error && (
            <div className="error-box" role="alert">
              <strong>{p.error === 'QUOTA_EXCEEDED' ? '本月次数用完了' : '链接没能读到内容'}</strong>
              <p>{p.error === 'QUOTA_EXCEEDED' ? '可以换个套餐继续，或等下月重置。' : '直接粘贴岗位文本会更稳。'}</p>
              <button className="btn btn-sm" onClick={() => p.onErrorAction(p.error as string)}>
                {p.error === 'QUOTA_EXCEEDED' ? '换套餐继续（演示）' : '改粘贴文本'}
              </button>
            </div>
          )}
        </div>

        {frame !== null && (
          <div className="card ed-progress">
            <div className="progress-steps">
              {QUIET_STEPS.map((s, i) => (
                <div key={s} className={`progress-step ${i < frame! ? 'done' : i === frame ? 'current' : ''}`}>
                  <span className="step-dot">{i < frame! ? '✓' : i + 1}</span>{s}
                </div>
              ))}
            </div>
            <div className="skeleton" style={{ width: '90%', marginTop: 12 }} /><div className="skeleton" style={{ width: '70%', marginTop: 7 }} />
          </div>
        )}

        {frame === null && p.suggestions.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon">✦</div>
            <div className="empty-title">还没有建议</div>
            <p>贴好岗位描述，点「生成建议」。<br />每条都由你决定要不要用。</p>
          </div>
        )}

        {p.suggestions.map((s) => {
          const blocked = s.riskFlag === 'FABRICATION';
          return (
            <div className={`card sug-card risk-${s.riskFlag}`} key={s.id}>
              <div className="sug-head">
                <span className={`risk risk-${s.riskFlag.toLowerCase()}`}>{RISK[s.riskFlag]}</span>
                <span className="change-tag">{CHANGE[s.changeType] ?? s.changeType}</span>
              </div>
              <div className="diff-old">{s.original}</div>
              <span className="arrow-down">↓</span>
              <div className={`diff-new ${blocked ? 'fabricated' : ''}`}>{s.suggested}</div>
              {s.riskFlag !== 'NONE' && <div className="reasons">{quietReason(s)}</div>}
              <div className="sug-actions">
                <button className="btn btn-sm btn-primary" disabled={!s.oneClickAdopt} title={blocked ? '含原文没有的信息' : '采纳'} onClick={() => p.onAdopt(s, s.suggested, false)}>✅ 采纳</button>
                <button className="btn btn-sm" onClick={() => { setEditing(editing === s.id ? null : s.id); setText(s.suggested); setConfirmed(false); setEditMsg(''); }}>✏️ 改后采纳</button>
                <button className="btn btn-sm btn-ghost btn-danger" onClick={() => p.onReject(s)}>❌ 拒绝</button>
              </div>
              {editing === s.id && (
                <div className="edit-box">
                  <textarea value={text} onChange={(e) => { setText(e.target.value); setEditMsg(''); }} aria-label="改后采纳的文本" />
                  <label className="confirm-line"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> 我已确认属实</label>
                  <div style={{ display: 'flex', gap: 7 }}>
                    <button className="btn btn-sm btn-primary" onClick={() => submit(s)}>确认采纳</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => setEditing(null)}>取消</button>
                  </div>
                  {editMsg && <div className="error-box" style={{ marginTop: 8 }}><p style={{ margin: 0 }}>{editMsg}</p></div>}
                </div>
              )}
            </div>
          );
        })}
        {p.suggestions.length > 0 && <div className="hint" style={{ textAlign: 'center', marginTop: 10 }}>采纳的内容会并到左边表单，可以继续手改。</div>}
      </div>
    </aside>
  );
}
