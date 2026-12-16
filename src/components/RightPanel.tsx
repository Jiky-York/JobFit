import { useState } from 'react';
import type { MatchResult } from '../core/matchScore';
import type { ParsedJd, RiskFlag, Suggestion } from '../core/types';
import { REWRITE_STEPS } from '../core/ai';

interface Props {
  suggestions: Suggestion[];
  score: MatchResult;
  jd: ParsedJd;
  loading: number | null;
  showScore: boolean;
  onAdopt: (s: Suggestion, text: string, edited: boolean) => void;
  onReject: (s: Suggestion) => void;
  onCheckEdit: (s: Suggestion, text: string) => { riskFlag: RiskFlag; reasons: string[] };
}

const CHANGE_LABEL: Record<string, string> = {
  wording: '措辞清理', verb_upgrade: '动词升级', keyword_align: '对齐 JD', quantify: '量化重述', reorder: '语序调整',
};
const RISK_LABEL: Record<RiskFlag, string> = { NONE: '✓ 通过', REVIEW: '⚠ 需核实', FABRICATION: '⛔ 编造拦截' };

export default function RightPanel(p: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [editError, setEditError] = useState('');

  const startEdit = (s: Suggestion) => {
    setEditingId(editingId === s.id ? null : s.id);
    setEditText(s.suggested);
    setConfirmed(false);
    setEditError('');
  };

  const submitEdit = (s: Suggestion) => {
    const check = p.onCheckEdit(s, editText);
    if (check.riskFlag === 'FABRICATION') {
      setEditError(`FABRICATION_BLOCKED：${check.reasons[0] ?? '仍含原文没有的信息'}，无法采纳。`);
      return;
    }
    if (check.riskFlag === 'REVIEW' && !confirmed) {
      setEditError('该条仍需核实，请勾选「我已确认属实」后再采纳。');
      return;
    }
    p.onAdopt(s, editText.trim(), true);
    setEditingId(null);
    setEditError('');
  };

  return (
    <aside className="panel-right" aria-label="AI 建议面板">
      <div className="panel-head">
        <div className="panel-title">AI 建议面板 <span className="badge badge-blue">{p.suggestions.length} 条待处理</span></div>
        <div className="panel-sub">只出建议不落库 · 采纳前先过 Fact-Check 三道闸门</div>
      </div>
      <div className="panel-body">
        {p.showScore && (
          <div className="card score-card">
            <div className="panel-title" style={{ marginBottom: 10 }}>岗位匹配度 · MatchScore</div>
            <div className="score-top">
              <div className={`band band-${p.score.band}`}>{p.score.band}</div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600 }}>相对档位（不显示精确百分比）</div>
                <div className="hint">0.5 技能覆盖 · 0.3 职责相似 · 0.2 经历匹配</div>
              </div>
            </div>
            <div className="score-rows">
              {([['技能覆盖', p.score.breakdown.skills], ['职责相似', p.score.breakdown.duty], ['经历匹配', p.score.breakdown.experience]] as const).map(([label, v]) => (
                <div className="score-row" key={label}>
                  <span>{label}</span>
                  <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.round(v * 100)}%` }} /></div>
                  <span style={{ width: 26, textAlign: 'right', color: 'var(--muted)' }}>{v >= 0.68 ? '较强' : v >= 0.4 ? '一般' : '较弱'}</span>
                </div>
              ))}
            </div>
            {p.score.missingSkills.length > 0 && (
              <>
                <div className="hint" style={{ marginTop: 11 }}>简历中未出现的 JD 技能：</div>
                <div className="chips">{p.score.missingSkills.map((s) => <span className="chip missing" key={s}>{s}</span>)}</div>
              </>
            )}
            <div className="disclaimer">ℹ️ {p.score.disclaimer}；展示为档位而非分数，避免为刷分堆关键词。</div>
          </div>
        )}

        <div className="card" style={{ padding: '12px 15px', marginBottom: 12 }}>
          <div className="panel-title" style={{ marginBottom: 8 }}>PARSE_JD 结构化</div>
          <div className="chips" style={{ marginTop: 0 }}>
            {p.jd.skills.length ? p.jd.skills.map((s) => <span className="chip" key={s}>{s}</span>) : <span className="hint">未识别到技能关键词</span>}
            {p.jd.years !== undefined && <span className="chip">{p.jd.years} 年以上</span>}
            {p.jd.education && <span className="chip">{p.jd.education}</span>}
          </div>
          <div className="hint" style={{ marginTop: 8 }}>职责 {p.jd.duties.length} 条 · 快模 20s / 温度 0 · 规则解析兜底</div>
        </div>

        {p.loading !== null && (
          <div className="card progress-card">
            <div className="panel-title">异步改写进度</div>
            <div className="hint">强模 45s 超时 · 失败重试 1 次降档 · MOCK 加速演示</div>
            <div className="progress-steps">
              {REWRITE_STEPS.map((step, i) => (
                <div className={`progress-step ${i < p.loading! ? 'done' : i === p.loading ? 'current' : ''}`} key={step}>
                  <span className="step-dot">{i < p.loading! ? '✓' : i + 1}</span>
                  {step}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 11 }}>
              <div className="skeleton" style={{ width: '92%' }} />
              <div className="skeleton" style={{ width: '74%' }} />
              <div className="skeleton" style={{ width: '83%' }} />
            </div>
          </div>
        )}

        {p.loading === null && p.suggestions.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">✦</div>
            <div className="empty-title">还没有 AI 建议</div>
            <p>粘贴或确认目标 JD，点击「开始 JD 改写」。<br />建议会逐条过 Fact-Check，再由你决定采纳与否。</p>
          </div>
        )}

        {p.suggestions.map((s) => {
          const blocked = s.riskFlag === 'FABRICATION';
          return (
            <div className={`card sug-card risk-${s.riskFlag}`} key={s.id}>
              <div className="sug-head">
                <span className={`risk risk-${s.riskFlag.toLowerCase()}`}>{RISK_LABEL[s.riskFlag]}</span>
                <span className="change-tag">{CHANGE_LABEL[s.changeType] ?? s.changeType}</span>
                <span className="code" style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{s.promptVersion}</span>
              </div>
              <div className="diff-old">{s.original}</div>
              <span className="arrow-down">↓</span>
              <div className={`diff-new ${blocked ? 'fabricated' : ''}`}>{s.suggested}</div>
              <div className="reasons">
                <b>{blocked ? 'FABRICATION_BLOCKED' : s.riskFlag === 'REVIEW' ? '请确认是否属实' : '核验说明'}</b> · {s.reasons.join('；')}
              </div>
              <div className="sug-actions">
                <button className="btn btn-sm btn-primary" disabled={!s.oneClickAdopt} title={blocked ? '含编造，禁止采纳' : s.riskFlag === 'REVIEW' ? '需改后采纳并二次确认' : '采纳并写入变体 diff'} onClick={() => p.onAdopt(s, s.suggested, false)}>
                  ✅ 采纳
                </button>
                <button className="btn btn-sm" onClick={() => startEdit(s)}>✏️ 改后采纳</button>
                <button className="btn btn-sm btn-ghost btn-danger" onClick={() => p.onReject(s)}>❌ 拒绝</button>
              </div>
              {editingId === s.id && (
                <div className="edit-box">
                  <div className="hint" style={{ marginBottom: 6 }}>编辑后将重新运行三道闸门；任何新数字/实体仍会被硬拦。</div>
                  <textarea value={editText} onChange={(e) => { setEditText(e.target.value); setEditError(''); }} aria-label="改后采纳的文本" />
                  <label className="confirm-line"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> 我已核实这条内容属实（REVIEW 二次确认）</label>
                  <div style={{ display: 'flex', gap: 7 }}>
                    <button className="btn btn-sm btn-primary" onClick={() => submitEdit(s)}>重新核验并采纳</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => setEditingId(null)}>取消</button>
                  </div>
                  {editError && <div className="error-box" style={{ marginTop: 8 }}><strong>核验未通过</strong><p>{editError}</p></div>}
                </div>
              )}
            </div>
          );
        })}
        {p.suggestions.length > 0 && (
          <div className="hint" style={{ marginTop: 14, textAlign: 'center' }}>
            ⛔ 编造禁采纳 · ⚠ 需核实只能改后采纳并二次确认 · ✓ 可一键采纳
          </div>
        )}
      </div>
    </aside>
  );
}
