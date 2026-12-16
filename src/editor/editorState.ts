/**
 * v6 编辑器「纯 UI 结构状态」：模块显隐/排序/新增条目/缩进/主题/缩放/文档名。
 * 刻意不进 v5 数据模型：ResumeContent 内容一律经 Variant.diff 表达，主档案永不覆盖。
 * 本文件不 import 任何 AI / Fact-Check / eval 逻辑。
 * v7：增加一次性引导标记、封面/自荐信开关；高频模块置顶、模块默认折叠由 FormPanel 决定。
 */
import { MASTER } from '../core/seed';

export interface CustomSection { id: string; title: string; ids: string[] }
export interface Theme { color: string; font: string; spacing: number; cover?: boolean; letter?: boolean }
export interface VariantEditor {
  docName: string;
  hidden: string[];
  order: string[];
  bulletOrder: Record<string, string[]>;
  indents: Record<string, number>;
  extras: Record<string, string[]>;
  customSections: CustomSection[];
  removed: string[];
  theme: Theme;
  zoom: number;
  /** v7 首次引导 tooltip 是否已被关闭，关闭后不再出现 */
  tipDismissed?: boolean;
}
export interface EditorState { byVariant: Record<string, VariantEditor> }

const KEY = 'resume-adapter:editor:v6';
export const BASE_SECTIONS = MASTER.sections.map((s) => s.id);
export const DEFAULT_THEME: Theme = { color: '#3358d4', font: 'sans', spacing: 1, cover: false, letter: false };
/** v7 高频模块置顶：基本信息 → 求职意向 → 工作 → 项目 → 教育 → 技能 */
export const DEFAULT_ORDER = ['basic', 'c-intention', 'work', 'project', 'education', 'skills'];

export function defaultEditor(docName = '我的简历'): VariantEditor {
  return {
    docName,
    hidden: [],
    order: [...DEFAULT_ORDER],
    bulletOrder: {},
    indents: {},
    extras: { 'c-intention': ['x-intention'] },
    customSections: [{ id: 'c-intention', title: '求职意向', ids: ['x-intention'] }],
    removed: [],
    theme: { ...DEFAULT_THEME },
    zoom: 100,
    tipDismissed: false,
  };
}

export function loadEditor(): EditorState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { byVariant: {} };
    const parsed = JSON.parse(raw) as Partial<EditorState>;
    return { byVariant: parsed.byVariant ?? {} };
  } catch {
    return { byVariant: {} };
  }
}

export function saveEditor(e: EditorState): void {
  try { localStorage.setItem(KEY, JSON.stringify(e)); } catch { /* 隐私模式下内存态降级 */ }
}

export function clearEditor(): void {
  try { localStorage.removeItem(KEY); } catch { /* noop */ }
}

export function getEditor(e: EditorState, variantId: string, docName?: string): VariantEditor {
  const raw = e.byVariant[variantId];
  if (!raw) return defaultEditor(docName);
  // 旧存档补齐 v7 新增字段，不丢已有内容
  return { ...defaultEditor(docName), ...raw, theme: { ...DEFAULT_THEME, ...raw.theme } };
}

export function withEditor(e: EditorState, variantId: string, fn: (cur: VariantEditor) => VariantEditor, docName?: string): EditorState {
  const cur = getEditor(e, variantId, docName);
  const next = fn({ ...cur, theme: { ...cur.theme }, bulletOrder: { ...cur.bulletOrder }, extras: { ...cur.extras }, indents: { ...cur.indents } });
  return { byVariant: { ...e.byVariant, [variantId]: next } };
}

export const PRESET_MODULES = ['科研经历', '证书', '自我评价', '语言', '兴趣'] as const;

export function newId(prefix = 'x'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function extraKey(id: string): string { return `@extra:${id}`; }
