/**
 * 「我的简历」页的本地管理层（纯 UI 层）。
 *
 * 隔离原则：不进 src/core/* 领域模型，不改 AI 内核、diff 规则、editorState 结构。
 * 这里只管「卡片长什么样、谁被删了、能恢复成什么样」，简历内容仍由 AppState.variants
 * 与 Variant.diff 承载，主档案永不覆盖。
 */
import type { AppState, TemplateId, Variant } from '../core/types';
import type { EditorState } from './editorState';

export const LIBRARY_KEY = 'resume-adapter:library:v1';
export const DEFAULT_LIMIT = 20;
export const LIMIT_STEP = 5;
export const TRASH_LIMIT = 20;

export const VISIBILITY = ['hidden', 'recommend', 'public'] as const;
export type Visibility = (typeof VISIBILITY)[number];

export const VISIBILITY_LABEL: Record<Visibility, string> = {
  hidden: '平台不展示',
  recommend: '仅推荐职位',
  public: '展示简历（不含联系方式）',
};
export const VISIBILITY_HINT: Record<Visibility, string> = {
  hidden: '只有你自己能看到这份简历。',
  recommend: '平台会按岗位给你推荐机会，简历本身不公开。',
  public: '别人能看到内容，但不会显示联系方式。',
};

export const LANGUAGES = ['英语', '西班牙语', '日语', '韩语', '法语', '中文（简体）', '中文（繁体）'] as const;

export interface LibraryEntry {
  note?: string;
  visibility: Visibility;
  updatedAt?: string;
  /** 翻译另存的副本标记：原简历内容不变，只标目标语言 */
  language?: string;
}
export interface DeletedResume {
  variant: Variant;
  entry: LibraryEntry;
  deletedAt: string;
}
export interface LibraryState {
  limit: number;
  entries: Record<string, LibraryEntry>;
  trash: DeletedResume[];
}

export function emptyLibrary(): LibraryState {
  return { limit: DEFAULT_LIMIT, entries: {}, trash: [] };
}

function isVisibility(v: unknown): v is Visibility {
  return (VISIBILITY as readonly string[]).includes(String(v));
}
/** 存档读回统一过一遍规范化，避免脏数据把页面带崩（含旧版本残留） */
export function normalizeLibrary(raw: unknown): LibraryState {
  const base = emptyLibrary();
  if (!raw || typeof raw !== 'object') return base;
  const x = raw as Partial<LibraryState> & { limit?: unknown };
  const limit = Number(x.limit);
  const entries: Record<string, LibraryEntry> = {};
  if (x.entries && typeof x.entries === 'object') {
    for (const [id, e] of Object.entries(x.entries)) {
      if (!e || typeof e !== 'object') continue;
      const y = e as Partial<LibraryEntry>;
      entries[id] = {
        ...(typeof y.note === 'string' && y.note ? { note: y.note } : {}),
        visibility: isVisibility(y.visibility) ? y.visibility : 'hidden',
        ...(typeof y.updatedAt === 'string' ? { updatedAt: y.updatedAt } : {}),
        ...(typeof y.language === 'string' && y.language ? { language: y.language } : {}),
      };
    }
  }
  const trash: DeletedResume[] = [];
  if (Array.isArray(x.trash)) {
    for (const d of x.trash) {
      if (!d || typeof d !== 'object') continue;
      const y = d as Partial<DeletedResume>;
      const v = y.variant as Variant | undefined;
      if (!v || typeof v.id !== 'string' || !v.id) continue;
      trash.push({
        variant: v,
        entry: isVisibility(y.entry?.visibility)
          ? { ...(y.entry?.note ? { note: y.entry.note } : {}), visibility: y.entry!.visibility!, ...(y.entry?.language ? { language: y.entry.language } : {}) }
          : { visibility: 'hidden' },
        deletedAt: typeof y.deletedAt === 'string' ? y.deletedAt : '',
      });
    }
  }
  return { limit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : DEFAULT_LIMIT, entries, trash: trash.slice(0, TRASH_LIMIT) };
}

export function loadLibrary(): LibraryState {
  try {
    return normalizeLibrary(JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? 'null'));
  } catch {
    return emptyLibrary();
  }
}
export function saveLibrary(lib: LibraryState): void {
  try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib)); } catch { /* 离线演示：存档不可用时不影响使用 */ }
}
export function clearLibrary(): void {
  try { localStorage.removeItem(LIBRARY_KEY); } catch { /* 同上 */ }
}

export function entryFor(lib: LibraryState, id: string): LibraryEntry {
  return lib.entries[id] ?? { visibility: 'hidden' };
}
/** 备注不是独立字段，而是名称后缀：岗位 · 备注 —— 与全民简历卡片口径一致 */
export function displayName(v: Variant, lib: LibraryState): string {
  const note = entryFor(lib, v.id).note;
  return note ? `${v.name} · ${note}` : v.name;
}
export function canCreate(lib: LibraryState, used: number): boolean {
  return used < lib.limit;
}
export function increaseLimit(lib: LibraryState): LibraryState {
  return { ...lib, limit: lib.limit + LIMIT_STEP };
}
export function setNote(lib: LibraryState, id: string, note: string, at: string): LibraryState {
  const prev = entryFor(lib, id);
  const next: LibraryEntry = { ...prev, ...(note.trim() ? { note: note.trim() } : { note: undefined }), updatedAt: at };
  return { ...lib, entries: { ...lib.entries, [id]: next } };
}
export function setVisibility(lib: LibraryState, id: string, visibility: Visibility, at: string): LibraryState {
  return { ...lib, entries: { ...lib.entries, [id]: { ...entryFor(lib, id), visibility, updatedAt: at } } };
}
export function copyName(name: string): string {
  return `${name}_副本`;
}
export function translatedName(name: string, lang: string): string {
  return `${name}（${lang}）`;
}
/** 搜索姓名/备注/公司/岗位，内联展开，不做弹窗 */
export function searchVariants(variants: readonly Variant[], lib: LibraryState, query: string): Variant[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...variants];
  return variants.filter((v) => [v.name, displayName(v, lib), v.company, v.jdText].join(' ').toLowerCase().includes(q));
}

function cloneVariant(v: Variant, id: string, name: string, at: string, patch: Partial<Variant> = {}): Variant {
  return { ...v, id, name, createdAt: at, status: 'draft', diff: { overrides: { ...v.diff.overrides } }, ...patch };
}
function cloneEditor(editor: EditorState, from: string, to: string, name: string): EditorState {
  const src = editor.byVariant[from];
  if (!src) return editor;
  return { ...editor, byVariant: { ...editor.byVariant, [to]: { ...src, docName: name } } };
}
function nextId(prefix: string, at: string): string {
  return `${prefix}-${at}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface LibraryTxn {
  state: AppState;
  lib: LibraryState;
  /** 只有需要复制编辑器结构的动作才带；缺省表示编辑器状态保持不动 */
  editor?: EditorState;
  id: string;
}

/** 新建 / 导入：先选模板，再落一份新简历；受份数上限约束 */
export function createFromTemplate(state: AppState, lib: LibraryState, editor: EditorState, t: TemplateId, at: string, now = Date.now()): LibraryTxn {
  const id = nextId('v', String(now));
  const name = `简历 ${state.variants.length + 1}`;
  return {
    state: { ...state, activeVariantId: id, variants: [...state.variants, {
      id, name, company: '', jdText: '', templateId: t, diff: { overrides: {} }, status: 'draft', createdAt: at,
    }] },
    lib, editor, id,
  };
}

/** 复制：内容、版式、编辑器结构一起复制，命名 _副本 */
export function copyVariant(state: AppState, lib: LibraryState, editor: EditorState, id: string, at: string, now = Date.now()): LibraryTxn {
  const src = state.variants.find((v) => v.id === id);
  if (!src) return { state, lib, editor, id: '' };
  const newId = nextId('v', String(now));
  const name = copyName(src.name);
  const e = entryFor(lib, id);
  return {
    state: { ...state, activeVariantId: newId, variants: [cloneVariant(src, newId, name, at), ...state.variants] },
    lib: { ...lib, entries: { ...lib.entries, [newId]: { visibility: 'hidden', updatedAt: at, ...(e.language ? { language: e.language } : {}) } } },
    editor: cloneEditor(editor, id, newId, name),
    id: newId,
  };
}

/** 翻译：另存一份新简历、原简历不变；离线演示不伪造译文，只标目标语言 */
export function translateVariant(state: AppState, lib: LibraryState, editor: EditorState, id: string, lang: string, at: string, now = Date.now()): LibraryTxn {
  const src = state.variants.find((v) => v.id === id);
  if (!src) return { state, lib, editor, id: '' };
  const newId = nextId('v', String(now));
  const name = translatedName(src.name, lang);
  return {
    state: { ...state, activeVariantId: newId, variants: [cloneVariant(src, newId, name, at), ...state.variants] },
    lib: { ...lib, entries: { ...lib.entries, [newId]: { visibility: 'hidden', language: lang, updatedAt: at } } },
    editor: cloneEditor(editor, id, newId, name),
    id: newId,
  };
}

/** 删除＝进回收站（可恢复），且备注/展示设置一起带走一起回来 */
export function moveToTrash(state: AppState, lib: LibraryState, id: string, at: string): LibraryTxn {
  const v = state.variants.find((x) => x.id === id);
  if (!v) return { state, lib, id: '' };
  const rest = state.variants.filter((x) => x.id !== id);
  return {
    state: { ...state, variants: rest, activeVariantId: state.activeVariantId === id ? (rest[0]?.id ?? '') : state.activeVariantId },
    lib: {
      ...lib,
      entries: { ...lib.entries, [id]: { ...entryFor(lib, id), updatedAt: at } },
      trash: [{ variant: v, entry: entryFor(lib, id), deletedAt: at }, ...lib.trash].slice(0, TRASH_LIMIT),
    },
    id,
  };
}

/** 恢复：把整份简历与它的备注/展示设置一起放回去，不重置名称 */
export function restoreFromTrash(state: AppState, lib: LibraryState, id: string): LibraryTxn {
  const d = lib.trash.find((x) => x.variant.id === id);
  if (!d) return { state, lib, id: '' };
  return {
    state: { ...state, activeVariantId: d.variant.id, variants: [d.variant, ...state.variants] },
    lib: { ...lib, entries: { ...lib.entries, [id]: d.entry }, trash: lib.trash.filter((x) => x.variant.id !== id) },
    id: d.variant.id,
  };
}

export function emptyTrash(lib: LibraryState): LibraryState {
  return { ...lib, trash: [] };
}
