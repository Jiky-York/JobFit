import { useEffect, useRef, useState } from 'react';
import { parseJd } from '../core/ai';
import type { ParsedJd } from '../core/types';
import {
  TAG_FIELDS, TAG_FIELD_LABEL, emitTagEvent, observeVisible,
  type TagField, type ObserverCtor,
} from './tagTelemetry';
import { clearTagOverride, loadTagDraft, saveTagDraft } from './tagDraft';
import { checkpointVisible, markSessionManual, openSession, settleSession } from './tagStore';

interface Props {
  variantId: string;
  /** 由 App 已算好的 parseJd 结果投影；不传时退化为按 jdText 现算，行为不变 */
  jd?: ParsedJd;
  jdText: string;
  /** 可测性注入：让可见时长在无 IntersectionObserver 的 DOM 环境里也能被确定性驱动 */
  observerCtor?: ObserverCtor;
}

/** 只做投影，不改 parseJd、不写回数据模型；「未识别」也是用户语言 */
export function projectProfile(jd: ParsedJd): Record<TagField, string> {
  return {
    job: jd.title || '未识别',
    industry: jd.industry ?? '未识别',
    stage: Number.isFinite(jd.years) ? `${jd.years}年以上` : '未识别',
  };
}

export default function ProfileTags(p: Props) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [overrides, setOverrides] = useState<Partial<Record<TagField, string>>>(
    () => loadTagDraft(p.variantId).tags ?? {},
  );
  const [editingField, setEditingField] = useState<TagField | null>(null);
  const [draft, setDraft] = useState('');
  const openedAt = useRef(0);
  const overridesRef = useRef(overrides);
  overridesRef.current = overrides;

  const program = projectProfile(p.jd ?? parseJd(p.jdText));
  const shown: Record<TagField, string> = {
    job: overrides.job ?? program.job,
    industry: overrides.industry ?? program.industry,
    stage: overrides.stage ?? program.stage,
  };
  const canReport = p.variantId.trim().length > 0;
  const report = (e: Parameters<typeof emitTagEvent>[0]) => { if (canReport) emitTagEvent(e); };
  const ts = () => new Date().toISOString();

  /** 一次展示会话结束时才上报 viewed：viewportMs 为累计真实可见时长，快照供刷新中断补结算 */
  useEffect(() => {
    const el = rowRef.current;
    if (!el || !canReport) return;
    openSession(p.variantId);
    return observeVisible(el, (viewportMs) => settleSession(
      p.variantId, viewportMs, Object.keys(overridesRef.current).length ? 'manual' : 'jd',
    ), p.observerCtor, checkpointVisible);
    // 只在展示会话边界重挂；标签值变化不应重置可见时长
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.variantId, p.observerCtor]);

  const expand = (field: TagField) => {
    setEditingField(field);
    setDraft(shown[field]);
    openedAt.current = Date.now();
    report({ type: 'profile_tag_clicked', variantId: p.variantId, field, action: 'expand', ts: ts() });
  };

  /** 只有用户主动确认改动才发 corrected；程序回填（jdText 变化 / 草稿恢复）一律不发 */
  const confirm = () => {
    if (!editingField) return;
    const field = editingField;
    const to = draft.trim();
    report({ type: 'profile_tag_clicked', variantId: p.variantId, field, action: 'edit', ts: ts() });
    if (to && to !== shown[field]) {
      markSessionManual();
      report({
        type: 'profile_tag_corrected',
        variantId: p.variantId,
        field,
        from: program[field],
        to,
        tookMs: Math.max(0, Date.now() - openedAt.current),
        trigger: 'inline',
        ts: ts(),
      });
      setOverrides((o) => ({ ...o, [field]: to }));
      saveTagDraft(p.variantId, { tags: { [field]: to } });
    }
    setEditingField(null);
  };

  const dismiss = () => {
    if (!editingField) return;
    const field = editingField;
    report({ type: 'profile_tag_clicked', variantId: p.variantId, field, action: 'dismiss', ts: ts() });
    setOverrides((o) => { const n = { ...o }; delete n[field]; return n; });
    clearTagOverride(p.variantId, field);
    setEditingField(null);
  };

  return (
    <div className="ed-tag-row" ref={rowRef}>
      <span className="ed-tag-label">岗位画像</span>
      {TAG_FIELDS.map((field) => (
        <button
          key={field}
          className={`ed-tag-chip ${overrides[field] ? 'edited' : ''}`}
          onClick={() => expand(field)}
          title={`核对${TAG_FIELD_LABEL[field]}`}
        >
          {TAG_FIELD_LABEL[field]}：{shown[field]}
        </button>
      ))}
      {editingField && (
        <div className="ed-tag-edit">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={`修改${TAG_FIELD_LABEL[editingField]}`}
            placeholder="填写你认为更准确的说法"
          />
          <button className="btn btn-sm btn-primary" onClick={confirm}>确认</button>
          <button className="btn btn-sm btn-ghost" onClick={dismiss}>恢复默认</button>
        </div>
      )}
    </div>
  );
}
