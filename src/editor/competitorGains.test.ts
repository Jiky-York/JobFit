// @vitest-environment jsdom
/**
 * 竞品优点吸收（迭代 v8）逐态断言。
 * 口径沿用长期约定：凡「零 X」结论必须逐帧 + 逐态遍历，扫 innerHTML 全量属性位；
 * 词表是用户可见层词表，刻意与核心层常量不同源；并给测试写测试 + 变异自检。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import FormPanel from './FormPanel';
import AiDrawer from './AiDrawer';
import TemplateDrawer from './TemplateDrawer';
import EditorTopBar from './EditorTopBar';
import PaperDocument from './PaperDocument';
import App from '../App';
import { basicKey, composeContent } from './compose';
import { defaultEditor } from './editorState';
import { MASTER } from '../core/seed';
import type { MatchResult } from '../core/matchScore';
import { CITY_HINTS, ROLE_HINTS, filterHints, hintList, hintListId, quickHints } from './basicHints';
import {
  clearSkillChips, dismissSkill, emptySkillChips, ignoredSkills, loadSkillChips,
  normalizeSkillChips, restoreAllSkills, restoreSkill, saveSkillChips, visibleSkills,
} from './skillChips';
import { mailtoLink, resumePlainText } from './plainText';
import {
  DEFAULT_PREFS, PREFS_KEY, PREFS_LIMITS, clearPrefs, loadPrefs, normalizePrefs,
  prefsBaseline, savePrefs, type DisplayPrefs,
} from './displayPrefs';
import { contractForTemplate, initialParams, layoutVars } from './layoutEngine';

const srcFile = (...parts: string[]) => resolve(process.cwd(), 'src', ...parts);
const NOOP = () => {};
const ed = defaultEditor('我的简历');
const CONTENT = composeContent(MASTER, { overrides: {} }, ed);
const C = contractForTemplate('minimal');

/** 用户可见层词表（人工维护，与核心层实现名不同源） */
const JARGON = [
  'Fact-Check', '三道闸门', 'NLI', '变体', '主档案', 'diff', 'riskFlag', 'variantId',
  'parseJd', 'matchScore', 'missingSkills', 'editorState', 'composeContent',
  'basicHints', 'CITY_HINTS', 'ROLE_HINTS', 'hintList', 'filterHints',
  'skillChips', 'skillchips', 'dismissSkill', 'restoreAllSkills', 'visibleSkills',
  'displayPrefs', 'displayprefs', 'prefsBaseline', 'PREFS_LIMITS', 'LayoutBaseline',
  'resumePlainText', 'mailtoLink', 'tagStore', 'tagFunnel', 'layoutEngine',
  // 浏览器走查实拍：菜单小字里的工程说明也要判红
  '解析降级', '降级管线', '结构化重建', '需服务端', '需要服务端', '没有服务端',
] as const;
function hasWord(hay: string, word: string): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(word)) return hay.includes(word);
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![A-Za-z0-9_])${esc}(?![A-Za-z0-9_-])`).test(hay);
}
function findJargon(c: HTMLElement): string[] {
  const hay = `${c.innerHTML}\n${c.textContent ?? ''}`;
  return JARGON.filter((w) => hasWord(hay, w));
}
function assertNoJargon(c: HTMLElement, scope: string): void {
  const hits = findJargon(c);
  if (hits.length) throw new Error(`[${scope}] 用户可见层出现机制词：${hits.join(' / ')}\n片段：${c.innerHTML.slice(0, 400)}`);
}
function junk(html: string): HTMLElement { const c = document.createElement('div'); c.innerHTML = html; return c; }
const codeOnly = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
interface Mounted { container: HTMLElement; unmount: () => void }
const mounted: Mounted[] = [];
function mountEl(el: React.ReactElement): Mounted {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(el); });
  const m: Mounted = { container, unmount: () => { act(() => { root.unmount(); }); container.remove(); } };
  mounted.push(m);
  return m;
}
function clickIn(c: HTMLElement, selector: string): void {
  const el = c.querySelector(selector);
  if (!el) throw new Error(`找不到可点击元素：${selector}`);
  act(() => { (el as HTMLElement).click(); });
}
afterEach(() => { mounted.splice(0).forEach((m) => m.unmount()); clearPrefs(); clearSkillChips(); });

type FormProps = Parameters<typeof FormPanel>[0];
const FORM: FormProps = {
  content: CONTENT, sections: CONTENT.sections, ed, highlightId: null, locateReq: null,
  quotaMessage: '本月还可改写 3 次', loadingModules: false, errorModule: null,
  onRetry: NOOP, onDismissTip: NOOP, onEditBasic: NOOP, onEditBullet: NOOP,
  onAddBullet: NOOP, onRemoveBullet: NOOP, onReorderBullet: NOOP, onIndent: NOOP,
  onToggleHide: NOOP, onDeleteModule: NOOP, onReorderModule: NOOP, onAddModule: NOOP,
  onRestore: NOOP, onOpenAi: NOOP, onOpenHelp: NOOP, onExplain: NOOP,
  knownSections: CONTENT.sections.map((s) => ({ id: s.id, title: s.title })),
};
type AiProps = Parameters<typeof AiDrawer>[0];
const SCORE: MatchResult = {
  raw: 0.61, band: '中', missingSkills: ['Kafka', 'Flink', 'Docker'],
  breakdown: { skills: 0.7, duty: 0.5, experience: 0.6 },
  disclaimer: '仅供参考，不代表能否通过筛选',
};
const AI: AiProps = {
  suggestions: [], score: SCORE, jdText: '', jdMode: 'text', onJdText: NOOP, onJdMode: NOOP,
  onRewrite: NOOP, loading: null, error: null, onErrorAction: NOOP,
  quotaMessage: '本月还可改写 3 次', strength: 'standard', onStrength: NOOP,
  onAdopt: NOOP, onReject: NOOP, onCheckEdit: () => ({ riskFlag: 'NONE', reasons: [] }),
  onClose: NOOP, variantId: 'v-1',
};
type TplProps = Parameters<typeof TemplateDrawer>[0];
const TPL: TplProps = {
  templateId: 'minimal', theme: ed.theme, prefs: DEFAULT_PREFS,
  onPrefs: NOOP, onResetPrefs: NOOP, onTemplate: NOOP, onTheme: NOOP, onClose: NOOP,
};
type TopProps = Parameters<typeof EditorTopBar>[0];
const TOP: TopProps = {
  docName: '我的简历', onDocName: NOOP, saveStatus: 'saved', onBack: NOOP,
  exportOpen: false, onToggleExport: NOOP, onOpenTemplate: NOOP, templateOpen: false,
  onExportPdf: NOOP, onExportDocx: NOOP, onExportTxt: NOOP, onCopyResume: NOOP,
  onMarkApplied: NOOP, onImport: NOOP, onShare: NOOP, onEmail: NOOP,
  applied: false, primaryMuted: false,
};

/* ────── P1-1 基本信息联想输入（WonderCV） ────── */
describe('P1-1 本地词表联想输入 · 零网络 / 零模型字段', () => {
  it('只有求职头衔与城市有候选，id 稳定可复现', () => {
    expect(hintList(basicKey('city'))).toEqual(CITY_HINTS);
    expect(hintList(basicKey('title'))).toEqual(ROLE_HINTS);
    expect(hintList(basicKey('name'))).toEqual([]);
    expect(hintListId(basicKey('city'))).toBe('hint-city');
    expect(hintListId(basicKey('title'))).toBe('hint-title');
  });
  it('候选前缀优先、随输入收敛、封顶且不改原词表', () => {
    const before = JSON.stringify(CITY_HINTS);
    expect(filterHints(CITY_HINTS, '上')[0]).toBe('上海');
    expect(filterHints(ROLE_HINTS, '后端')[0]).toBe('后端工程师');
    expect(filterHints(CITY_HINTS, '深')).toEqual(['深圳']);
    expect(filterHints(CITY_HINTS, '', 3)).toEqual(['深圳', '北京', '上海']);
    // 填过完整值或无匹配时仍给常见项，候选不会消失
    expect(filterHints(CITY_HINTS, '不存在的城市', 3)).toEqual(['深圳', '北京', '上海']);
    expect(filterHints(ROLE_HINTS, '后端工程师 · 3 年经验', 3)).toEqual(quickHints(ROLE_HINTS, 3));
    expect(filterHints(CITY_HINTS, '', 100).length).toBeLessThanOrEqual(100);
    expect(JSON.stringify(CITY_HINTS)).toBe(before);
    expect(quickHints(ROLE_HINTS, 3)).toEqual(['后端工程师', '前端工程师', '全栈工程师']);
  });
  it('基本信息展开态：两个候选表、绑定正确、其余字段不挂候选', () => {
    const m = mountEl(createElement(FormPanel, FORM));
    const lists = m.container.querySelectorAll('datalist');
    expect(lists).toHaveLength(2);
    expect(m.container.querySelector(`input[aria-label="城市"]`)?.getAttribute('list')).toBe('hint-city');
    expect(m.container.querySelector(`input[aria-label="求职头衔"]`)?.getAttribute('list')).toBe('hint-title');
    expect(m.container.querySelector(`input[aria-label="姓名"]`)?.getAttribute('list')).toBeNull();
    expect(m.container.querySelectorAll('#hint-city option').length).toBeGreaterThan(0);
    assertNoJargon(m.container, '基本信息展开态');
  });
  it('输入收敛态：候选跟着当前值变，且仍无机制词', () => {
    const city = { ...CONTENT, contact: { ...CONTENT.contact, city: '上' } };
    const m = mountEl(createElement(FormPanel, { ...FORM, content: city }));
    const opts = [...m.container.querySelectorAll('#hint-city option')].map((o) => o.getAttribute('value'));
    expect(opts).toEqual(['上海']);
    expect(m.container.querySelectorAll('#hint-title option').length).toBeGreaterThan(1);
    assertNoJargon(m.container, '输入收敛态');
  });
  it('静态隔离：本地词表层不发请求、不 import 核心实现、不露机制词', () => {
    const s = codeOnly(readFileSync(srcFile('editor', 'basicHints.ts'), 'utf8'));
    expect(s).not.toMatch(/fetch|XMLHttpRequest|axios|from ['"]\.\.\/core\/(factcheck|ai|analytics|quota|diff|store)/);
    for (const w of JARGON) expect(CITY_HINTS.join('') + ROLE_HINTS.join('')).not.toContain(w);
  });
});

/* ────── P1-2 可移除技能标签（100分） ────── */
describe('P1-2 可移除标签 · 只表达已有清单', () => {
  const base = emptySkillChips();
  it('脏存档降级、去重、长度保护', () => {
    expect(normalizeSkillChips(null)).toEqual(base);
    expect(normalizeSkillChips({ byVariant: [] })).toEqual(base);
    expect(normalizeSkillChips({ byVariant: { v1: ['Kafka', 'Kafka', 3, 'x'.repeat(80)] } }).byVariant['v1'])
      .toEqual(['Kafka']);
  });
  it('独立 key 刷新不丢；忽略与恢复都是纯函数', () => {
    const a = dismissSkill(base, 'v1', 'Kafka');
    const b = dismissSkill(a, 'v1', 'Flink');
    saveSkillChips(b);
    expect(localStorage.getItem('resume-adapter:skillchips:v1')).toContain('Kafka');
    expect(ignoredSkills(loadSkillChips(), 'v1')).toEqual(['Kafka', 'Flink']);
    expect(dismissSkill(b, 'v1', 'Kafka')).toEqual(b);
    expect(ignoredSkills(restoreSkill(b, 'v1', 'Kafka'), 'v1')).toEqual(['Flink']);
    expect(ignoredSkills(restoreAllSkills(b, 'v1'), 'v1')).toEqual([]);
    expect(ignoredSkills(a, 'v1')).toEqual(['Kafka']);
    clearSkillChips();
    expect(loadSkillChips()).toEqual(base);
  });
  it('可见清单只读过滤：算法给的清单一个字不改', () => {
    const list = SCORE.missingSkills;
    const before = JSON.stringify(list);
    expect(visibleSkills(list, ['Kafka'])).toEqual(['Flink', 'Docker']);
    expect(visibleSkills(list, list)).toEqual([]);
    expect(JSON.stringify(list)).toBe(before);
  });
  it('AI 抽屉逐态：有缺失 / 忽略部分 / 全忽略 三态零机制词', () => {
    const states: [AiProps, string][] = [
      [{ ...AI }, '有缺失态'],
      [{ ...AI, skillChips: dismissSkill(base, 'v-1', 'Kafka') }, '忽略部分态'],
      [{ ...AI, skillChips: { byVariant: { 'v-1': [...SCORE.missingSkills] } } }, '全忽略态'],
    ];
    for (const [props, scope] of states) {
      const m = mountEl(createElement(AiDrawer, props));
      assertNoJargon(m.container, scope);
      expect(m.container.textContent).not.toMatch(/\d+%|\d+\.\d+%/); // 不显示精确百分比
      expect(m.container.querySelectorAll('.ed-ai-entry')).toHaveLength(0); // 不新增 AI 入口
      m.unmount();
    }
  });
  it('点掉一枚只发技能名；恢复按钮只发一次意图，不改内容', () => {
    const seen: string[] = [];
    let restored = 0;
    const m = mountEl(createElement(AiDrawer, {
      ...AI, skillChips: dismissSkill(base, 'v-1', 'Kafka'),
      onDismissSkill: (s) => seen.push(s), onRestoreSkills: () => { restored++; },
    }));
    expect(m.container.querySelectorAll('.ed-skill-chip')).toHaveLength(2);
    expect(m.container.textContent).toContain('已忽略 1 个 · 全部恢复');
    clickIn(m.container, '.ed-skill-chip');
    expect(seen).toEqual(['Flink']);
    clickIn(m.container, '.ed-skill-restore');
    expect(restored).toBe(1);
    assertNoJargon(m.container, '交互后态');
  });
  it('静态隔离：忽略清单不 import 算法层，也不写回内容层', () => {
    const s = codeOnly(readFileSync(srcFile('editor', 'skillChips.ts'), 'utf8'));
    expect(s).not.toMatch(/matchScore|factcheck|composeContent|applyOverride|from ['"]\.\.\/core\//);
  });
});

/* ────── P1-3 多格式导出 + 发邮箱（锤子） ────── */
describe('P1-3 导出菜单补齐 · 不加顶栏按钮', () => {
  it('纯文本包含姓名/头衔/联系方式与全部可见条目，且无机制词', () => {
    const t = resumePlainText(CONTENT);
    expect(t).toContain(CONTENT.name);
    expect(t).toContain(CONTENT.title);
    expect(t).toContain(CONTENT.contact.city);
    for (const s of CONTENT.sections) {
      expect(t).toContain(s.title);
      for (const b of s.bullets) if (b.text) expect(t).toContain(b.text);
    }
    for (const w of JARGON) expect(t).not.toContain(w);
  });
  it('邮件链接编码正确、超长有保护，且不伪造已发送', () => {
    const link = mailtoLink('张三 · 后端工程师', '第一行\n第二行');
    expect(link.startsWith('mailto:?subject=')).toBe(true);
    expect(link).toContain(encodeURIComponent('第一行'));
    const long = mailtoLink('标题', '啊'.repeat(3000), 100);
    expect(decodeURIComponent(long)).toContain('内容较长');
    expect(long.length).toBeLessThan(2000);
  });
  it('菜单开态：新三项都在、发到邮箱文案可用、顶栏可见按钮 ≤2', () => {
    const m = mountEl(createElement(EditorTopBar, { ...TOP, exportOpen: true }));
    const labels = [...m.container.querySelectorAll('.ed-export-menu button')].map((b) => b.textContent ?? '');
    expect(labels.some((s) => s.includes('导出纯文本'))).toBe(true);
    expect(labels.some((s) => s.includes('复制全文'))).toBe(true);
    expect(labels.some((s) => s.includes('导出 DOCX'))).toBe(true);
    expect(labels.some((s) => s.includes('发到邮箱') && s.includes('打开邮件应用'))).toBe(true);
    expect(labels.join(' ')).not.toMatch(/需服务端|需要服务端|没有服务端|降级管线|结构化重建/);
    expect(labels.some((s) => s.includes('导入简历') && s.includes('手改'))).toBe(true);
    expect(m.container.querySelectorAll('.ed-top-right > button, .ed-export-wrap > button')).toHaveLength(2);
    assertNoJargon(m.container, '导出菜单开态');
  });
  it('菜单关态与顶栏逐态零机制词', () => {
    const m = mountEl(createElement(EditorTopBar, TOP));
    expect(m.container.querySelector('.ed-export-menu')).toBeNull();
    assertNoJargon(m.container, '菜单关态');
  });
  it('无剪贴板环境点「复制全文」给降级提示，不崩', () => {
    const m = mountEl(createElement(App));
    clickIn(m.container, '.ed-primary');
    clickIn(m.container, '.ed-export-menu button:nth-child(4)');
    expect(m.container.textContent).toMatch(/全文已复制|当前环境不支持直接复制/);
    assertNoJargon(m.container, '复制降级态');
  });
  it('静态隔离：纯文本出口只 import 领域类型，不 import 核心实现', () => {
    const s = codeOnly(readFileSync(srcFile('editor', 'plainText.ts'), 'utf8'));
    expect(s).toMatch(/import type \{ ResumeContent \}/);
    expect(s).not.toMatch(/from ['"]\.\.\/core\/(factcheck|ai|analytics|quota|diff|store|matchScore)/);
  });
});

/* ────── 详情页三个 slider（全民简历 §3.11） ────── */
describe('详情页排版微调 · 单一浮出形态 / 即时生效 / 预览打印同源', () => {
  it('归一化守住三个范围，脏存档退回标准值', () => {
    expect(normalizePrefs({ gapPx: 999, leading: 0, padPx: -3 }))
      .toEqual({ gapPx: PREFS_LIMITS.gap.max, leading: PREFS_LIMITS.leading.min, padPx: PREFS_LIMITS.pad.min });
    expect(normalizePrefs({ gapPx: 'x' })).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS).toEqual({ gapPx: 5, leading: 1.72, padPx: 38 });
  });
  it('独立 key 刷新不丢；清空回到标准值', () => {
    const p: DisplayPrefs = { gapPx: 22, leading: 1.45, padPx: 60 };
    savePrefs(p);
    expect(localStorage.getItem(PREFS_KEY)).toContain('gapPx');
    expect(loadPrefs()).toEqual(p);
    clearPrefs();
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
  });
  it('slider 值充当渲染基线，显示密度只提供字号基线', () => {
    const p: DisplayPrefs = { gapPx: 22, leading: 1.45, padPx: 60 };
    expect(prefsBaseline(p, 1, 'normal')).toEqual({ gap: 22, fontSize: 11.5, lineHeight: 1.45, padY: 60, headingFontPx: 12.5 });
    expect(prefsBaseline(p, 1, 'compact').fontSize).toBe(10.5);
    expect(prefsBaseline(null, 1, 'normal')).toEqual({ gap: 5, fontSize: 11.5, lineHeight: 1.72, padY: 38, headingFontPx: 12.5 });
  });
  it('与压缩引擎叠加不打架：档位比例仍 ≤1，下限守住', () => {
    const p: DisplayPrefs = { gapPx: 30, leading: 1.9, padPx: 60 };
    const base = prefsBaseline(p, 1, 'normal');
    const vars = layoutVars({ ...initialParams(C), blockGapPct: 65, lineHeight: 1.25, bodyFontPt: 9.5 }, C, base);
    expect(parseFloat(vars['--doc-gap']!)).toBeLessThanOrEqual(base.gap);
    expect(Number(vars['--doc-leading'])).toBeLessThanOrEqual(base.lineHeight);
    expect(parseFloat(vars['--doc-font']!)).toBeGreaterThanOrEqual(base.fontSize * 9 / C.bodyFontPt);
    expect(parseFloat(vars['--doc-pad-y']!)).toBeLessThanOrEqual(base.padY);
  });
  it('同源渲染：加不加 slider 值，纸张文字与条目数完全一致', () => {
    const a = mountEl(createElement(PaperDocument, { content: CONTENT, templateId: 'minimal', theme: ed.theme }));
    const text = a.container.textContent, n = a.container.querySelectorAll('.paper-bullet').length;
    a.unmount();
    const b = mountEl(createElement(PaperDocument, {
      content: CONTENT, templateId: 'minimal', theme: ed.theme,
      prefs: { gapPx: 30, leading: 1.9, padPx: 60 },
    }));
    expect(b.container.textContent).toBe(text);
    expect(b.container.querySelectorAll('.paper-bullet').length).toBe(n);
    const style = b.container.querySelector('.paper-doc')?.getAttribute('style') ?? '';
    expect(style).toContain('--doc-gap: 30.0px');
    expect(style).toContain('--doc-leading: 1.900');
    expect(style).toContain('--doc-pad-y: 60.0px');
    assertNoJargon(b.container, '纸张 slider 态');
  });
  it('换模板抽屉逐态：模板 / 更多设置 / 间距 / 主题色 / 字体 / 封面 全无机制词', () => {
    const m = mountEl(createElement(TemplateDrawer, TPL));
    assertNoJargon(m.container, '模板态');
    clickIn(m.container, '.ed-tpl-more');
    assertNoJargon(m.container, '更多设置态');
    const tabs = [...m.container.querySelectorAll('.ed-tpl-tabs-more button')];
    for (const t of tabs) {
      act(() => { (t as HTMLElement).click(); });
      assertNoJargon(m.container, `二级设置 ${t.textContent}`);
    }
    act(() => { (tabs[2] as HTMLElement).click(); });
    expect(m.container.querySelectorAll('.ed-spacing-row input[type=range]')).toHaveLength(3);
    expect(m.container.querySelector('.ed-spacing-reset')).not.toBeNull();
  });
  it('拖动即时回调 + 重置回调，三个 slider 值域与全民简历一致', () => {
    const seen: Partial<DisplayPrefs>[] = [];
    let reset = 0;
    const m = mountEl(createElement(TemplateDrawer, {
      ...TPL, onPrefs: (x) => seen.push(x), onResetPrefs: () => { reset++; },
    }));
    clickIn(m.container, '.ed-tpl-more');
    const tabs = [...m.container.querySelectorAll('.ed-tpl-tabs-more button')];
    act(() => { (tabs[2] as HTMLElement).click(); });
    const ranges = [...m.container.querySelectorAll('.ed-spacing-row input[type=range]')] as HTMLInputElement[];
    expect(ranges.map((r) => [r.min, r.max])).toEqual([['5', '50'], ['1.3', '2.2'], ['10', '80']]);
    act(() => {
      const el = ranges[0]!;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, '30');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(seen.some((x) => x.gapPx === 30)).toBe(true);
    clickIn(m.container, '.ed-spacing-reset');
    expect(reset).toBe(1);
    assertNoJargon(m.container, '重置态');
  });
  it('App 接线：抽屉拖 slider → 预览与打印同源变量同步变化', () => {
    const m = mountEl(createElement(App));
    clickIn(m.container, '.ed-secondary');
    clickIn(m.container, '.ed-tpl-more');
    const tabs = [...m.container.querySelectorAll('.ed-tpl-tabs-more button')];
    act(() => { (tabs[2] as HTMLElement).click(); });
    const before = m.container.querySelector('.print-root .paper-doc')?.getAttribute('style') ?? '';
    const range = m.container.querySelector('.ed-spacing-row input[type=range]') as HTMLInputElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(range, '40');
      range.dispatchEvent(new Event('input', { bubbles: true }));
      range.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const after = m.container.querySelector('.print-root .paper-doc')?.getAttribute('style') ?? '';
    expect(after).not.toBe(before);
    expect(after).toContain('--doc-gap: 40.0px');
    expect(m.container.querySelector('.ed-preview .paper-doc')?.getAttribute('style')).toContain('--doc-gap: 40.0px');
    assertNoJargon(m.container, 'App slider 态');
  });
});

/* ────── 给测试写测试 / 静态隔离 ────── */
describe('给测试写测试 · 自检反例与隔离', () => {
  it('后台词藏在 title / aria-label / data-* 属性位也必判红', () => {
    expect(findJargon(junk('<button title="displayPrefs" data-x="hintList">导出纯文本</button>')))
      .toEqual(expect.arrayContaining(['displayPrefs', 'hintList']));
    expect(() => assertNoJargon(junk('<div aria-label="missingSkills">岗位里提到，简历里还没有</div>'), '属性反例'))
      .toThrow(/missingSkills/);
    expect(junk('<div aria-label="missingSkills">岗位里提到，简历里还没有</div>').textContent).not.toContain('missingSkills');
  });
  it('用户语言与样式钩子不误判', () => {
    expect(findJargon(junk('<div class="ed-skill-row"><span>岗位里提到，简历里还没有</span><button class="ed-skill-chip">Kafka ×</button></div>'))).toEqual([]);
    expect(findJargon(junk('<div class="ed-spacing-row"><span>恢复标准排版 · 导出纯文本 · 打开邮件应用</span></div>'))).toEqual([]);
  });
  it('变异自检：把提示文案改成机制词必判红，说明断言不是摆设', () => {
    const mutant = junk('<div class="ed-skill-label">missingSkills 来自 matchScore</div>');
    expect(findJargon(mutant)).toEqual(expect.arrayContaining(['missingSkills', 'matchScore']));
    expect(() => assertNoJargon(mutant, '变异体')).toThrow(/matchScore/);
  });
  it('四个新层都在 editor 层，不改 core 与 compose 产物', () => {
    const files = ['basicHints.ts', 'skillChips.ts', 'plainText.ts', 'displayPrefs.ts'];
    for (const f of files) {
      const s = codeOnly(readFileSync(srcFile('editor', f), 'utf8'));
      expect(s).not.toMatch(/from ['"]\.\.\/core\/(factcheck|ai|analytics|quota|diff|store|matchScore)/);
      expect(s).not.toMatch(/React|createElement|fetch\(/);
    }
    expect(readFileSync(srcFile('editor', 'compose.ts'), 'utf8')).not.toMatch(/basicHints|skillChips|displayPrefs|plainText/);
    expect(readFileSync(srcFile('App.tsx'), 'utf8')).toMatch(/clearPrefs\(\); clearSkillChips\(\);/);
    const before = JSON.stringify(CONTENT);
    expect(JSON.stringify(composeContent(MASTER, { overrides: {} }, ed))).toBe(before);
  });
});
