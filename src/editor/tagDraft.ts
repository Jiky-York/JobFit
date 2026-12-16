/**
 * 标签行草稿持久化（纯 UI 层，独立 localStorage key）
 *
 * 反向清单 #1：任何「向导退出」都保留进度，绝不出现「确认关闭将重置所有选项」。
 * 刻意不动 editorState 与 src/core/*，避免把埋点伴生的草稿混进 v5/v6 数据模型。
 */
import type { TagField } from './tagTelemetry';

const KEY = 'resume-adapter:tagdraft:v1';

export interface TagDraft {
  jdText?: string;
  tags?: Partial<Record<TagField, string>>;
}
type DraftMap = Record<string, TagDraft>;

function read(): DraftMap {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed as DraftMap : {};
  } catch { return {}; }
}
function write(all: DraftMap): void {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* 隐私模式 / MOCK：静默降级，不弹窗 */ }
}

export function loadTagDraft(variantId: string): TagDraft {
  return read()[variantId] ?? {};
}
export function saveTagDraft(variantId: string, patch: TagDraft): void {
  if (!variantId) return;
  const all = read();
  const cur = all[variantId] ?? {};
  all[variantId] = {
    ...cur,
    ...patch,
    ...(patch.tags ? { tags: { ...cur.tags, ...patch.tags } } : {}),
  };
  write(all);
}
export function clearTagOverride(variantId: string, field: TagField): void {
  if (!variantId) return;
  const all = read();
  const cur = all[variantId];
  if (!cur?.tags) return;
  const tags = { ...cur.tags };
  delete tags[field];
  all[variantId] = { ...cur, tags };
  write(all);
}
/** 供 App 初始化 JD 文本：优先当前变体的草稿，其次任意一份已有草稿 */
export function loadDraftJd(variantId?: string): string | undefined {
  const all = read();
  if (variantId && all[variantId]?.jdText) return all[variantId]!.jdText;
  return Object.values(all).find((d) => !!d.jdText)?.jdText;
}
export function clearTagDrafts(): void {
  try { localStorage.removeItem(KEY); } catch { /* 静默降级 */ }
}
