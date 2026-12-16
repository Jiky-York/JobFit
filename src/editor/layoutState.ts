/**
 * 「压缩一页」排版参数快照层（可逆）。
 * 与内容层（Variant.diff / composeContent）分离：这里只存版面档位，不存也不改用户文字。
 * 独立 localStorage key，Ctrl+Z 撤销压缩 / 「恢复原始排版」都回到这里的前一份快照。
 */
import type { TemplateId } from '../core/types';
import type { LayoutParams } from './layoutEngine';

export const LAYOUT_KEY = 'resume-adapter:layout:v1';

export interface LayoutSnapshot {
  params: LayoutParams;
  templateId: TemplateId;
  /** 被折叠模块的用户可见名称，用于显式提示与一键展开 */
  foldedNames: string[];
  at: string;
}
export interface LayoutState {
  /** 压缩前的排版快照栈；每次压缩压一份 */
  stack: LayoutSnapshot[];
  current: LayoutSnapshot | null;
}
export function emptyLayoutState(): LayoutState { return { stack: [], current: null }; }

function normalizeParams(raw: unknown): LayoutParams | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as Partial<LayoutParams>;
  if (typeof x.blockGapPct !== 'number' || typeof x.lineHeight !== 'number') return null;
  return {
    blockGapPct: x.blockGapPct, lineHeight: x.lineHeight,
    marginTopMm: typeof x.marginTopMm === 'number' ? x.marginTopMm : 18,
    marginBottomMm: typeof x.marginBottomMm === 'number' ? x.marginBottomMm : 18,
    bodyFontPt: typeof x.bodyFontPt === 'number' ? x.bodyFontPt : 10.5,
    headingStep: typeof x.headingStep === 'number' ? x.headingStep : 0,
    wrapOptimize: x.wrapOptimize === true,
    folded: Array.isArray(x.folded) ? x.folded.filter((s): s is string => typeof s === 'string') : [],
    level: typeof x.level === 'number' ? x.level : -1,
  };
}
export function normalizeLayoutState(raw: unknown): LayoutState {
  const base = emptyLayoutState();
  if (!raw || typeof raw !== 'object') return base;
  const x = raw as Partial<LayoutState>;
  const snap = (v: unknown): LayoutSnapshot | null => {
    if (!v || typeof v !== 'object') return null;
    const y = v as Partial<LayoutSnapshot>;
    const params = normalizeParams(y.params);
    if (!params || typeof y.templateId !== 'string') return null;
    return {
      params, templateId: y.templateId as TemplateId,
      foldedNames: Array.isArray(y.foldedNames) ? y.foldedNames.filter((s): s is string => typeof s === 'string') : [],
      at: typeof y.at === 'string' ? y.at : '',
    };
  };
  return {
    stack: Array.isArray(x.stack) ? x.stack.map(snap).filter((s): s is LayoutSnapshot => s !== null) : [],
    current: snap(x.current),
  };
}
export function loadLayoutState(): LayoutState {
  try { return normalizeLayoutState(JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null')); }
  catch { return emptyLayoutState(); }
}
export function saveLayoutState(s: LayoutState): void {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(s)); } catch { /* 隐私模式内存态降级 */ }
}
export function clearLayoutState(): void {
  try { localStorage.removeItem(LAYOUT_KEY); } catch { /* noop */ }
}

/** 压缩前把旧快照压栈，再写入新快照；栈只保留最近 10 步 */
export function pushLayoutSnapshot(s: LayoutState, next: LayoutSnapshot): LayoutState {
  const stack = s.current ? [...s.stack, s.current] : s.stack;
  return { stack: stack.slice(-10), current: next };
}
/**
 * Ctrl+Z：回到压缩前档位；无历史时是空操作。
 * 换模板后 current 会被置空但快照仍在栈里，此时也要能撤回到换模板前的档位。
 */
export function undoLayoutSnapshot(s: LayoutState): LayoutState {
  if (!s.current && !s.stack.length) return s;
  const stack = [...s.stack];
  const prev = stack.pop() ?? null;
  return { stack, current: prev };
}
/** 「恢复原始排版」：清空历史并回到未压缩 */
export function restoreOriginalLayout(): LayoutState { return emptyLayoutState(); }
/** 模板切换时压缩参数按模板重置；把当前档位压栈保留历史，Ctrl+Z 仍可回到换模板前 */
export function resetLayoutForTemplate(s: LayoutState): LayoutState {
  if (!s.current) return s;
  return { stack: [...s.stack, s.current].slice(-10), current: null };
}
