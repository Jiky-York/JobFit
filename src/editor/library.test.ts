// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import ResumeList from './ResumeList';
import { MASTER, createInitialState } from '../core/seed';
import type { AppState, TemplateId } from '../core/types';
import type { EditorState } from './editorState';
import { defaultEditor } from './editorState';
import {
  LIBRARY_KEY, DEFAULT_LIMIT, LIMIT_STEP, VISIBILITY, VISIBILITY_LABEL, LANGUAGES,
  canCreate, clearLibrary, copyName, copyVariant, createFromTemplate, displayName, emptyLibrary,
  emptyTrash, entryFor, increaseLimit, loadLibrary, moveToTrash, normalizeLibrary, restoreFromTrash,
  saveLibrary, searchVariants, setNote, setVisibility, translateVariant, translatedName,
  type LibraryState,
} from './resumeLibrary';

const srcFile = (...parts: string[]) => resolve(process.cwd(), 'src', ...parts);
const AT = '2026-12-15T09:00:00.000Z';
const NOOP = () => {};

/** 「我的简历」页可见层词表：与核心层、管理层实现名不同源，人工维护 */
const JARGON = [
  'Fact-Check', '三道闸门', 'NLI', '变体', '主档案', 'diff', 'riskFlag', 'override',
  'matchScore', 'MASTER', 'QUOTA_EXCEEDED', 'REWRITE_STEPS', 'parseJd', 'variantId',
  'profile_tag_viewed', 'viewportMs', 'editorState', 'composeContent', 'DensityMode',
  'tagFunnel', 'judgeTagTriple', 'tagStore', 'tagevents', 'tagReport',
  'resumeLibrary', 'LibraryState', 'LibraryTxn', 'LIBRARY_KEY', 'emptyLibrary',
  'AppState', 'EditorState', 'TemplateId', 'TEMPLATE_META', 'createdAt', 'visibility',
  'resume-adapter:library',
] as const;

function hasWord(hay: string, word: string): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(word)) return hay.includes(word);
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![A-Za-z0-9_])${esc}(?![A-Za-z0-9_-])`).test(hay);
}
/** innerHTML 全量扫属性 + textContent 兜底，命中即点名，避免永远绿的摆设断言 */
function findJargon(c: HTMLElement): string[] {
  const hay = `${c.innerHTML}\n${c.textContent ?? ''}`;
  return JARGON.filter((w) => hasWord(hay, w));
}
function assertNoJargon(c: HTMLElement, scope: string): void {
  const hits = findJargon(c);
  if (hits.length) throw new Error(`[${scope}] 用户可见层出现机制词：${hits.join(' / ')}\n片段：${c.innerHTML.slice(0, 400)}`);
}
function junk(html: string): HTMLElement {
  const c = document.createElement('div');
  c.innerHTML = html;
  return c;
}

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type Props = Parameters<typeof ResumeList>[0];
interface Mounted { container: HTMLElement; rerender: (p: Props) => void; unmount: () => void }
const mounted: Mounted[] = [];
function mount(p: Props): Mounted {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(createElement(ResumeList, p)); });
  const m: Mounted = {
    container,
    rerender: (next) => act(() => { root.render(createElement(ResumeList, next)); }),
    unmount: () => { act(() => { root.unmount(); }); container.remove(); },
  };
  mounted.push(m);
  return m;
}
afterEach(() => {
  mounted.splice(0).forEach((m) => m.unmount());
  clearLibrary();
});
function clickIn(c: HTMLElement, selector: string): void {
  const el = c.querySelector(selector);
  if (!el) throw new Error(`找不到可点击元素：${selector}`);
  act(() => { (el as HTMLElement).click(); });
}
function clickText(c: HTMLElement, text: string): void {
  const el = [...c.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes(text));
  if (!el) throw new Error(`找不到按钮文案：${text}`);
  act(() => { el.click(); });
}
function typeInto(c: HTMLElement, selector: string, value: string): void {
  const el = c.querySelector(selector) as HTMLInputElement | null;
  if (!el) throw new Error(`找不到输入框：${selector}`);
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const state0: AppState = createInitialState();
const editor0: EditorState = { byVariant: {} };
const lib0 = (patch: Partial<LibraryState> = {}): LibraryState => ({ ...emptyLibrary(), ...patch });
const props = (patch: Partial<Props> = {}): Props => ({
  state: state0, editor: editor0, library: lib0(),
  onOpen: NOOP, onPickTemplate: NOOP, onCopy: NOOP, onDelete: NOOP, onRestore: NOOP,
  onEmptyTrash: NOOP, onNote: NOOP, onVisibility: NOOP, onTranslate: NOOP,
  onShare: NOOP, onIncreaseLimit: NOOP, onObserve: NOOP, onMarkApplied: NOOP,
  ...patch,
});

/* ────── 隔离原则：核心层与既有编辑层只读，管理层独立 ────── */
describe('完整复刻的隔离边界', () => {
  it('核心层与管理层互不引用，主档案字节级不变', () => {
    for (const f of readdirSync(srcFile('core')).filter((x) => x.endsWith('.ts'))) {
      expect(readFileSync(srcFile('core', f), 'utf8')).not.toMatch(/resumeLibrary|LibraryState|LIBRARY_KEY/);
    }
    expect(readFileSync(srcFile('editor', 'editorState.ts'), 'utf8')).not.toMatch(/resumeLibrary|LibraryState/);
    const before = JSON.stringify(MASTER);
    const t = createFromTemplate(state0, lib0(), editor0, 'minimal', AT, 1);
    expect(JSON.stringify(MASTER)).toBe(before);
    expect(t.state.master).toEqual(state0.master);
  });
  it('管理层存档与既有偏好 key 互不覆盖', () => {
    const lib = setNote(lib0(), 'v-1', '前端岗位专用', AT);
    saveLibrary(lib);
    expect(localStorage.getItem(LIBRARY_KEY)).toContain('前端岗位专用');
    expect(localStorage.getItem('resume-adapter:editor:v6')).toBeNull();
    expect(loadLibrary()).toEqual(lib);
    clearLibrary();
    expect(loadLibrary()).toEqual(emptyLibrary());
  });
  it('脏存档不会把页面带崩：规范化后仍是合法三态', () => {
    const n = normalizeLibrary({ limit: 'oops', entries: { 'v-1': { visibility: ' bogus ', note: 42 } }, trash: [null, { variant: { id: 'v-9' } }] });
    expect(n.limit).toBe(DEFAULT_LIMIT);
    expect(n.entries['v-1']?.visibility).toBe('hidden');
    expect(n.trash).toHaveLength(1);
  });
});

/* ────── 份数 / 上限 / 备注 / 展示 / 搜索 ────── */
describe('页头与卡片元信息', () => {
  it('份数上限：默认 20，增加上限每次 +5，满额时拒绝新建', () => {
    const lib = lib0();
    expect(DEFAULT_LIMIT).toBe(20);
    expect(canCreate(lib, 19)).toBe(true);
    expect(canCreate(lib, 20)).toBe(false);
    const raised = increaseLimit(lib);
    expect(raised.limit).toBe(DEFAULT_LIMIT + LIMIT_STEP);
    expect(canCreate(raised, 20)).toBe(true);
  });
  it('备注不是独立字段而是名称后缀，清空备注回到原名', () => {
    let lib = setNote(lib0(), 'v-1', '  前端岗位专用  ', AT);
    expect(displayName(state0.variants[0]!, lib)).toBe(`${state0.variants[0]!.name} · 前端岗位专用`);
    lib = setNote(lib, 'v-1', '', AT);
    expect(displayName(state0.variants[0]!, lib)).toBe(state0.variants[0]!.name);
    expect(entryFor(lib, 'v-1').updatedAt).toBe(AT);
  });
  it('展示三态各有一句人话解释，默认平台不展示', () => {
    expect(VISIBILITY).toEqual(['hidden', 'recommend', 'public']);
    expect(entryFor(lib0(), 'v-1').visibility).toBe('hidden');
    const pub = setVisibility(lib0(), 'v-1', 'public', AT);
    expect(entryFor(pub, 'v-1').visibility).toBe('public');
    expect(VISIBILITY_LABEL.public).toContain('不含联系方式');
  });
  it('内联搜索命中名称/备注/公司，空词返回全部', () => {
    const lib = setNote(lib0(), 'v-2', '保研推免', AT);
    expect(searchVariants(state0.variants, lib, '')).toHaveLength(state0.variants.length);
    expect(searchVariants(state0.variants, lib, '保研推免').map((v) => v.id)).toEqual(['v-2']);
    expect(searchVariants(state0.variants, lib, state0.variants[0]!.company).length).toBeGreaterThan(0);
    expect(searchVariants(state0.variants, lib, '不存在的词')).toEqual([]);
  });
});

/* ────── 新建 / 导入 / 复制 / 翻译 / 删除 / 恢复 ────── */
describe('完整复刻的每条动作', () => {
  it('新建与导入都先选模板，落一份新简历且主档案不变', () => {
    for (const t of ['minimal', 'two-column', 'classic'] as TemplateId[]) {
      const r = createFromTemplate(state0, lib0(), editor0, t, AT, 7);
      expect(r.state.variants).toHaveLength(state0.variants.length + 1);
      expect(r.state.variants.at(-1)?.templateId).toBe(t);
      expect(r.state.master).toEqual(state0.master);
      expect(r.state.activeVariantId).toBe(r.id);
    }
  });
  it('复制：命名 _副本，内容与编辑器结构一起复制，原简历不变', () => {
    const ed: EditorState = { byVariant: { 'v-1': defaultEditor('字节-后端') } };
    const r = copyVariant(state0, lib0(), ed, 'v-1', AT, 9);
    expect(r.state.variants[0]?.name).toBe(copyName(state0.variants[0]!.name));
    expect(r.state.variants[0]?.diff).toEqual(state0.variants[0]!.diff);
    expect(r.state.variants[0]?.diff).not.toBe(state0.variants[0]!.diff);
    expect(r.editor?.byVariant[r.id]?.docName).toBe(copyName(state0.variants[0]!.name));
    expect(r.state.variants).toContainEqual(state0.variants[0]);
  });
  it('翻译：另存新简历、原简历不变、只标目标语言、不编造译文', () => {
    const r = translateVariant(state0, lib0(), editor0, 'v-1', '英语', AT, 11);
    expect(r.state.variants[0]?.name).toBe(translatedName(state0.variants[0]!.name, '英语'));
    expect(entryFor(r.lib, r.id).language).toBe('英语');
    expect(r.state.variants).toContainEqual(state0.variants[0]);
    expect(r.state.master).toEqual(state0.master);
  });
  it('删除进回收站可恢复：名称、备注、展示设置一起回来（修掉竞品恢复丢备注）', () => {
    let lib = setNote(lib0(), 'v-1', '前端岗位专用', AT);
    lib = setVisibility(lib, 'v-1', 'recommend', AT);
    const gone = moveToTrash(state0, lib, 'v-1', AT);
    expect(gone.state.variants.find((v) => v.id === 'v-1')).toBeUndefined();
    expect(gone.lib.trash[0]?.entry.note).toBe('前端岗位专用');
    expect(gone.state.activeVariantId).not.toBe('v-1');
    const back = restoreFromTrash(gone.state, gone.lib, 'v-1');
    expect(back.state.variants[0]).toEqual(state0.variants[0]);
    expect(displayName(back.state.variants[0]!, back.lib)).toBe(`${state0.variants[0]!.name} · 前端岗位专用`);
    expect(entryFor(back.lib, 'v-1').visibility).toBe('recommend');
    expect(back.lib.trash).toHaveLength(0);
  });
  it('清空回收站后无法恢复；对不存在 id 的动作是空操作', () => {
    const gone = moveToTrash(state0, lib0(), 'v-1', AT);
    const cleared = emptyTrash(gone.lib);
    expect(cleared.trash).toEqual([]);
    expect(restoreFromTrash(gone.state, cleared, 'v-1').state).toEqual(gone.state);
    expect(copyVariant(state0, lib0(), editor0, '不存在的', AT).id).toBe('');
  });
});

/* ────── 逐态遍历：每个入口 / 面板 / 确认条都零机制词 ────── */
describe('我的简历 · 逐态零机制词（禁止单帧快照代替）', () => {
  it('默认态含全部 12 个可见入口与卡片文案', () => {
    const m = mount(props());
    const t = m.container.textContent ?? '';
    for (const label of ['我的简历', '导入简历', '新建简历', '回收站', '增加上限', '观测看板',
      '编辑与下载', '复制', '翻译', '添加 备注', VISIBILITY_LABEL.hidden]) {
      expect(t).toContain(label);
    }
    expect(t).toContain(`已用 ${state0.variants.length} / 20 份`);
    assertNoJargon(m.container, '默认态');
    const blank: AppState = { ...state0, variants: [{ ...state0.variants[0]!, jdText: '' }] };
    const b = mount(props({ state: blank }));
    expect(b.container.textContent).toContain('求职意向暂未完善');
    assertNoJargon(b.container, '意向未完善态');
  });
  it('搜索打开/收起、命中/空结果逐态', () => {
    const m = mount(props({ library: setNote(lib0(), 'v-1', '前端岗位专用', AT) }));
    clickIn(m.container, '.lib-search-toggle');
    assertNoJargon(m.container, '搜索展开');
    typeInto(m.container, '.lib-search input', '前端岗位专用');
    expect(m.container.querySelectorAll('.lib-doc')).toHaveLength(1);
    assertNoJargon(m.container, '搜索命中');
    typeInto(m.container, '.lib-search input', '不存在的词');
    expect(m.container.textContent).toContain('没有找到匹配的简历');
    assertNoJargon(m.container, '搜索空结果');
    clickIn(m.container, '.lib-search-toggle');
    assertNoJargon(m.container, '搜索收起');
  });
  it('导入模板 / 新建模板 / 回收站空态 / 回收站有内容 / 清空确认逐态', () => {
    const withTrash = moveToTrash(state0, lib0(), 'v-1', AT);
    const m = mount(props({ state: withTrash.state, library: withTrash.lib }));
    for (const [selector, scope] of [
      ['.lib-head-actions .btn:nth-child(1)', '导入模板'],
      ['.lib-head-actions .btn:nth-child(2)', '新建模板'],
      ['.lib-head-actions .btn:nth-child(3)', '回收站有内容'],
    ] as const) {
      if (m.container.querySelector('.lib-panel')) clickIn(m.container, '.lib-panel-head button');
      clickIn(m.container, selector);
      assertNoJargon(m.container, scope);
    }
    expect(m.container.textContent).toContain('最近删除的简历');
    clickText(m.container, '清空回收站');
    assertNoJargon(m.container, '清空确认');
    clickText(m.container, '取消');
    const empty = mount(props({ library: emptyTrash(withTrash.lib) }));
    clickIn(empty.container, '.lib-head-actions .btn:nth-child(3)');
    expect(empty.container.textContent).toContain('暂无数据！');
    assertNoJargon(empty.container, '回收站空态');
  });
  it('备注 / 展示 / 翻译 / 分享 / 更多操作 / 删除确认逐态', () => {
    const m = mount(props({ library: setNote(lib0(), 'v-1', '前端岗位专用', AT) }));
    const steps: [string, string][] = [
      ['.lib-note', '备注面板'], ['.lib-vis', '展示设置'], ['.lib-doc-actions .btn:nth-child(3)', '翻译面板'],
      ['.lib-more-wrap > button', '更多操作'], ['.lib-menu button:nth-child(1)', '分享面板'],
    ];
    for (const [selector, scope] of steps) {
      if (m.container.querySelector('.lib-panel')) clickIn(m.container, '.lib-panel-head button');
      clickIn(m.container, selector);
      assertNoJargon(m.container, scope);
    }
    expect(m.container.textContent).toContain('请仅分享给可信任的人');
    clickIn(m.container, '.lib-panel-head button');
    clickIn(m.container, '.lib-more-wrap > button');
    clickIn(m.container, '.lib-menu .danger');
    expect(m.container.textContent).toContain('之后还能恢复');
    assertNoJargon(m.container, '删除确认');
    clickText(m.container, '取消');
    assertNoJargon(m.container, '删除取消');
  });
  it('复制确认与满额提示逐态', () => {
    const m = mount(props());
    clickIn(m.container, '.lib-doc-actions .btn:nth-child(2)');
    expect(m.container.textContent).toContain('原简历不变');
    assertNoJargon(m.container, '复制确认');
    const full = mount(props({ library: lib0({ limit: state0.variants.length }) }));
    expect(full.container.textContent).toContain('已达 3 份上限');
    assertNoJargon(full.container, '满额提示');
  });
  it('各面板内容都用了人话，且 7 种目标语言可枚举', () => {
    const m = mount(props());
    clickIn(m.container, '.lib-doc-actions .btn:nth-child(3)');
    const t = m.container.textContent ?? '';
    expect(t).toContain('译文将另存为新简历，原简历不变');
    expect(t).toContain('离线演示不调用翻译服务');
    for (const l of LANGUAGES) expect(t).toContain(l);
    expect(m.container.querySelectorAll('.lib-lang-card')).toHaveLength(LANGUAGES.length);
  });
});

/* ────── 给测试写测试 ────── */
describe('给测试写测试 · 自检反例与变异自检', () => {
  it('后台词藏在 title / aria-label / data-* 属性位也必判红', () => {
    expect(findJargon(junk('<button title="resumeLibrary" data-x="LIBRARY_KEY">编辑与下载</button>')))
      .toEqual(expect.arrayContaining(['resumeLibrary', 'LIBRARY_KEY']));
    expect(() => assertNoJargon(junk('<div aria-label="variantId">我的简历</div>'), '属性反例')).toThrow(/variantId/);
    expect(junk('<div aria-label="variantId">我的简历</div>').textContent).not.toContain('variantId');
  });
  it('用户语言与样式钩子不误判', () => {
    expect(findJargon(junk('<div class="lib-doc" data-mode="public">我的简历 · 平台不展示 ∨ · 编辑与下载</div>'))).toEqual([]);
    expect(findJargon(junk('<div>求职意向暂未完善 · 已用 3 / 20 份 · 增加上限</div>'))).toEqual([]);
  });
  it('变异自检：把「之后还能恢复」改成机制词必判红，说明断言不是摆设', () => {
    const mutant = junk('<div class="lib-confirm">确定删掉吗？会写进 resumeLibrary 的 trash 数组</div>');
    expect(findJargon(mutant)).toContain('resumeLibrary');
    expect(() => assertNoJargon(mutant, '变异体')).toThrow(/resumeLibrary/);
  });
  it('回归：确认条浮层层级必须高于面板遮罩（回收站内「恢复」可点）', () => {
    const css = readFileSync(srcFile('styles.css'), 'utf8');
    const rule = css.match(/\.lib-confirm\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/position:\s*fixed/);
    expect(rule).toMatch(/z-index:\s*40/);
    const overlay = css.match(/\.lib-overlay\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(overlay).toMatch(/z-index:\s*30/);
  });
  it('静态隔离：管理层不 import 事实核查 / AI / 上报层，不 import 编辑页组件', () => {
    const src = readFileSync(srcFile('editor', 'resumeLibrary.ts'), 'utf8');
    expect(src).not.toMatch(/from ['"]\.\.\/core\/(factcheck|ai|analytics|quota)/);
    expect(src).not.toMatch(/tagTelemetry|tagStore|AiDrawer|LivePreview/);
  });
});
