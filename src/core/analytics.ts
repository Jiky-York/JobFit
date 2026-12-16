/** §18 北极星 + §22 漏斗埋点：北极星 = 已标记「已投递」的变体数（非导出数） */
import type { AppState, EventType, TrackEvent, Variant } from './types';

export const FUNNEL: { type: EventType; label: string }[] = [
  { type: 'IMPORT_DONE', label: '导入完成' },
  { type: 'REWRITE_TRIGGERED', label: '改写触发' },
  { type: 'SUGGESTION_ACCEPTED', label: '采纳建议' },
  { type: 'EXPORT_PDF', label: '导出' },
  { type: 'MARK_APPLIED', label: '标记投递' },
];

let seq = 0;
export function track(type: EventType, variantId?: string): TrackEvent {
  seq += 1;
  return { id: `ev-${Date.now()}-${seq}`, type, ts: new Date().toISOString(), ...(variantId ? { variantId } : {}) };
}

export function funnelCounts(events: TrackEvent[]): Record<EventType, number> {
  const base = {} as Record<EventType, number>;
  for (const f of FUNNEL) base[f.type] = 0;
  base.SUGGESTION_REJECTED = 0;
  base.SUGGESTION_EDITED_ACCEPTED = 0;
  base.EXPORT_DOCX = 0;
  for (const e of events) base[e.type] = (base[e.type] ?? 0) + 1;
  return base;
}

export function northStar(variants: Variant[]): number {
  return variants.filter((v) => v.status === 'applied').length;
}

export function costBoard(jobs: AppState['jobs']): { totalUsd: number; tokens: number; byModel: Record<string, number> } {
  const byModel: Record<string, number> = {};
  let totalUsd = 0, tokens = 0;
  for (const j of jobs) {
    totalUsd += j.costUsd;
    tokens += j.tokens;
    byModel[j.model] = (byModel[j.model] ?? 0) + j.costUsd;
  }
  return { totalUsd, tokens, byModel };
}

/** 激活定义（§5）：完成首次 JD 改写并至少采纳 1 条 */
export function isActivated(state: AppState): boolean {
  return funnelCounts(state.events).REWRITE_TRIGGERED > 0 &&
    (funnelCounts(state.events).SUGGESTION_ACCEPTED + funnelCounts(state.events).SUGGESTION_EDITED_ACCEPTED) > 0;
}
