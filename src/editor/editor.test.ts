// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const srcFile = (...parts: string[]) => resolve(process.cwd(), 'src', ...parts);
// 验收清单必须随代码一起走，别再依赖仓库外的相对路径（CI 里不存在上层工作区）
const DESIGN_DOC = resolve(process.cwd(), 'spec', '简历适配器_可借鉴功能设计文档.md');
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import AiDrawer from './AiDrawer';
import App from '../App';
import Observability from '../components/Observability';
import HelpDrawer, { HELP_QUESTIONS } from './HelpDrawer';
import PaperDocument from './PaperDocument';
import LivePreview from './LivePreview';
import type { MatchResult } from '../core/matchScore';
import type { RiskFlag, Suggestion } from '../core/types';
import { composeContent, basicKey, sectionIds } from './compose';
import { clearEditor, defaultEditor, getEditor, loadEditor, withEditor, newId, extraKey, DEFAULT_ORDER } from './editorState';
import {
  clearDensity, clampZoom, densityVars, fitZoom, loadDensity, pageCount, saveDensity,
  PAPER_WIDTH_PX, ZOOM_MIN, ZOOM_MAX, ZOOM_STEP,
} from './renderControl';
import { judgeTagTriple, tripleScalars, VERDICT_ROWS, VERDICT_THRESHOLDS, type TagTriple } from './tagVerdict';
import {
  buildTagReport, downloadTagReport, tagReportCsv, tagReportJson,
  REPORT_DISCLAIMER, REPORT_FILENAME, REPORT_COLUMNS,
} from './tagReport';
import { MASTER } from '../core/seed';
import { loadState } from '../core/store';
import { applyOverride } from '../core/diff';
import {
  TAG_EVENT_NAMES, emitTagEvent, readTagEvents, resetTagEvents, tagFunnel,
  VisibleDuration, observeVisible, hydrateTagEvents, setTagSink,
  type ObserverCtor, type VisibilityEntry, type TagEvent,
} from './tagTelemetry';
import {
  TAG_EVENTS_KEY, TAG_SESSION_KEY, TAG_EVENT_LIMIT, appendTagEvent, clearTagStore, installTagStore,
  readSession, readStoredTagEvents, openSession, checkpointVisible, markSessionManual,
  settleSession, recoverInterruptedSession,
} from './tagStore';
import { clearTagDrafts, loadTagDraft, saveTagDraft } from './tagDraft';
import { projectProfile } from './ProfileTags';
import { clearPrefs } from './displayPrefs';
import { clearSkillChips } from './skillChips';

const ed = defaultEditor('字节-后端');

describe('v6 组合逻辑不触碰 v5 核心语义', () => {
  it('组合后主档案字节级不变（回归 §26 #3）', () => {
    const before = JSON.stringify(MASTER);
    composeContent(MASTER, applyOverride({ overrides: {} }, 'b-work-1', '改写内容'), ed);
    expect(JSON.stringify(MASTER)).toBe(before);
  });
  it('采纳/手改的 diff 覆盖生效，且不需要新增数据模型字段', () => {
    let diff = { overrides: {} };
    diff = applyOverride(diff, 'b-work-1', '手改后的工作经历');
    diff = applyOverride(diff, basicKey('name'), '李明');
    const c = composeContent(MASTER, diff, ed);
    expect(c.name).toBe('李明');
    expect(c.sections.find((s) => s.id === 'work')!.bullets[0]!.text).toBe('手改后的工作经历');
    expect(diff.overrides).toEqual({ 'b-work-1': '手改后的工作经历', '@basic:name': '李明' });
  });
  it('默认 6 个模块：5 个 master 分区 + 求职意向，且高频模块置顶', () => {
    expect(sectionIds(MASTER, ed)).toEqual(DEFAULT_ORDER);
    expect(composeContent(MASTER, { overrides: {} }, ed).sections).toHaveLength(6);
    expect(DEFAULT_ORDER.slice(0, 2)).toEqual(['basic', 'c-intention']);
  });
  it('v7 引导标记与封面/自荐信开关只属于 UI 状态，不进入 ResumeContent', () => {
    expect(ed.tipDismissed).toBe(false);
    const modified = withEditor({ byVariant: {} }, 'v1', (c) => ({ ...c, tipDismissed: true, theme: { ...c.theme, cover: true, letter: true } }));
    const v = modified.byVariant['v1']!;
    expect(v.tipDismissed).toBe(true);
    expect(v.theme.cover).toBe(true);
    const c = composeContent(MASTER, { overrides: {} }, v);
    expect(JSON.stringify(c)).not.toContain('cover');
    expect(JSON.stringify(c)).not.toContain('tipDismissed');
    expect(c.sections).toHaveLength(6);
  });
  it('旧存档补齐 v7 字段且不丢已有内容', () => {
    const legacy = { byVariant: { v1: { ...defaultEditor('旧名字'), docName: '保留的名字', zoom: 120 } } };
    const loaded = getEditor(legacy, 'v1');
    expect(loaded.docName).toBe('保留的名字');
    expect(loaded.zoom).toBe(120);
    expect(loaded.tipDismissed).toBe(false);
    expect(loaded.theme.cover).toBe(false);
  });
  it('显隐/排序只影响渲染顺序，不改内容', () => {
    const hidden = withEditor({ byVariant: {} }, 'v1', (c) => ({ ...c, hidden: ['education'], order: ['work', 'basic', ...DEFAULT_ORDER] }));
    const e = hidden.byVariant['v1']!;
    const c = composeContent(MASTER, { overrides: {} }, e);
    expect(c.sections.map((s) => s.id)).not.toContain('education');
    expect(c.sections[0]!.id).toBe('work');
    expect(c.sections[0]!.bullets).toHaveLength(MASTER.sections.find((s) => s.id === 'work')!.bullets.length);
  });
  it('新增条目文本存在 diff 里，删除 master bullet 只是隐藏', () => {
    const id = newId();
    const modified = withEditor({ byVariant: {} }, 'v1', (c) => ({ ...c, extras: { ...c.extras, work: [id] }, removed: ['b-work-4'] }));
    const e = modified.byVariant['v1']!;
    const diff = applyOverride({ overrides: {} }, extraKey(id), '新增的一条经历');
    const c = composeContent(MASTER, diff, e);
    const work = c.sections.find((s) => s.id === 'work')!;
    expect(work.bullets.some((b) => b.text === '新增的一条经历')).toBe(true);
    expect(work.bullets.some((b) => b.id === 'b-work-4')).toBe(false);
    expect(MASTER.sections.find((s) => s.id === 'work')!.bullets.some((b) => b.id === 'b-work-4')).toBe(true);
  });
  it('自定义模块（添加模块）参与组合', () => {
    const cid = newId('c'), bid = newId();
    const modified = withEditor({ byVariant: {} }, 'v1', (c) => ({
      ...c,
      order: [...c.order, cid],
      customSections: [...c.customSections, { id: cid, title: '证书', ids: [bid] }],
    }));
    const diff = applyOverride({ overrides: {} }, extraKey(bid), 'PMP 项目管理认证');
    const c = composeContent(MASTER, diff, modified.byVariant['v1']!);
    expect(c.sections.find((s) => s.id === cid)?.title).toBe('证书');
    expect(c.sections.find((s) => s.id === cid)?.bullets[0]?.text).toBe('PMP 项目管理认证');
  });
  it('bullet 拖拽排序只改渲染顺序', () => {
    const work = MASTER.sections.find((s) => s.id === 'work')!;
    const reversed = work.bullets.map((b) => b.id).reverse();
    const modified = withEditor({ byVariant: {} }, 'v1', (c) => ({ ...c, bulletOrder: { work: reversed } }));
    expect(composeContent(MASTER, { overrides: {} }, modified.byVariant['v1']!).sections.find((s) => s.id === 'work')!.bullets[0]!.id)
      .toBe(reversed[0]);
  });
  it('主题/缩放是纯 UI 状态，不进入 ResumeContent', () => {
    const modified = withEditor({ byVariant: {} }, 'v1', (c) => ({ ...c, theme: { color: '#000', font: 'serif', spacing: 2 }, zoom: 130 }));
    const c = composeContent(MASTER, { overrides: {} }, modified.byVariant['v1']!);
    expect(JSON.stringify(c)).not.toContain('#000');
    expect(JSON.stringify(c)).not.toContain('zoom');
  });
});

/* ────── 编辑页术语零暴露断言：逐帧 + 逐态遍历（禁止单帧快照代替） ────── */

/**
 * 用户可见层词表。刻意与核心层 REWRITE_STEPS 不同源、也不 import 它：
 * 核心层改词不应让界面断言漂移（防二阶事故），两套词表各自演进。
 */
const JARGON = [
  'Fact-Check', 'factcheck', '三道闸门', '闸门', 'NLI', '蕴含校验',
  '变体', '主档案', 'diff', 'riskFlag', 'override', 'overrides',
  'PromptVersion', 'matchScore', 'MASTER', 'SuggestionDraft',
  '幂等键', 'QUOTA_EXCEEDED', 'FABRICATION_BLOCKED',
  // 本项目实际用过的内部实现名（人工维护，与核心层常量不同源）
  'REWRITE_STEPS', 'oneClickAdopt', 'entailment', 'keywordDensity',
  'pruneDiff', 'idempotencyKey', 'funnelCounts', 'northStar',
  'canonicalSkill', 'PARSE_FAILED', 'AI_TIMEOUT', 'MASTER_IMMUTABLE_VIOLATION',
  // 埋点契约是后台词，绝不能出现在用户可见层（仅属性位泄漏也要判红）
  'profile_tag_viewed', 'profile_tag_clicked', 'profile_tag_corrected',
  'viewportMs', 'variantId', 'parseJd', 'IntersectionObserver', 'TAG_FIELDS',
  // P0-2 / P1-5 / 判读层引入的后台实现名，同样不允许出现在编辑页任何态
  'editorState', 'composeContent', 'DensityMode', 'renderControl',
  'tagFunnel', 'judgeTagTriple', 'tripleScalars', 'VERDICT_ROWS',
  // 迭代 v3 下游持久化层的后台词
  'tagStore', 'tagevents', 'tagsession',
  // 迭代 v4 汇总层的后台实现名
  'tagReport', 'REPORT_DISCLAIMER',
  // 竞品优点吸收（迭代 v8）引入的后台实现名
  'basicHints', 'CITY_HINTS', 'ROLE_HINTS', 'hintList', 'filterHints',
  'skillChips', 'skillchips', 'SkillChipState', 'dismissSkill', 'restoreAllSkills',
  'displayPrefs', 'displayprefs', 'prefsBaseline', 'PREFS_LIMITS', 'LayoutBaseline',
  'resumePlainText', 'mailtoLink', 'missingSkills',
  // 浏览器走查实拍：导出菜单小字与 toast 里仍有工程说明文案（瞬时态也要零机制词）
  '解析降级', '降级管线', '结构化重建', '需服务端', '需要服务端', '没有服务端',
  '离线演示未接入', 'PARSE_RESUME', 'mammoth',
] as const;

/** 英文词按词边界匹配；尾部边界含 '-'，使 class="diff-old" 这类样式钩子不算可见机制词 */
function hasWord(hay: string, word: string): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(word)) return hay.includes(word);
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![A-Za-z0-9_])${esc}(?![A-Za-z0-9_-])`).test(hay);
}

/** innerHTML 全量匹配（覆盖 title / aria-label / placeholder / data-* 等属性），textContent 兜底 */
function findJargon(c: HTMLElement): string[] {
  const hay = `${c.innerHTML}\n${c.textContent ?? ''}`;
  return JARGON.filter((w) => hasWord(hay, w));
}

/** 命中即点名违规词与片段，避免「永远绿」的摆设断言 */
function assertNoJargon(c: HTMLElement, scope: string): void {
  const hits = findJargon(c);
  if (hits.length) {
    throw new Error(`[${scope}] 用户可见层出现机制词：${hits.join(' / ')}\n片段：${c.innerHTML.slice(0, 500)}`);
  }
}

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type DrawerProps = Parameters<typeof AiDrawer>[0];

const NOOP = () => {};
const SCORE: MatchResult = {
  raw: 0.61, band: '中', missingSkills: ['Kafka'],
  breakdown: { skills: 0.7, duty: 0.5, experience: 0.6 },
  disclaimer: '仅供参考，不代表能否通过筛选',
};
const REVIEW: Suggestion = {
  id: 'sg-1', bulletId: 'b-work-1', original: '负责后端接口开发', suggested: '主导后端接口设计',
  changeType: 'keyword_align', promptVersion: 'v1', riskFlag: 'REVIEW', reasons: [],
  gate: { entity: false, nli: true, density: false }, oneClickAdopt: false,
};
const BLOCKED: Suggestion = {
  ...REVIEW, id: 'sg-2', riskFlag: 'FABRICATION', oneClickAdopt: false,
};
const BASE: DrawerProps = {
  suggestions: [], score: SCORE, jdText: '岗位职责：负责电商交易链路的后端服务设计与开发，持续优化高并发接口性能。',
  jdMode: 'text', onJdText: NOOP, onJdMode: NOOP, onRewrite: NOOP,
  loading: null, error: null, onErrorAction: NOOP, quotaMessage: '本月还能改写 2 次',
  strength: 'standard', onStrength: NOOP, onAdopt: NOOP, onReject: NOOP,
  onCheckEdit: () => ({ riskFlag: 'NONE' as RiskFlag, reasons: [] }), onClose: NOOP,
};

interface Mounted { container: HTMLElement; rerender: (next: DrawerProps) => void; unmount: () => void }
const mounted: Mounted[] = [];

/** 真实 DOM 挂载 + 同一容器 rerender 逐帧，不依赖任何真实计时器 */
function mount(props: DrawerProps): Mounted {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(createElement(AiDrawer, props)); });
  const m: Mounted = {
    container,
    rerender: (next) => act(() => { root.render(createElement(AiDrawer, next)); }),
    unmount: () => { act(() => { root.unmount(); }); container.remove(); },
  };
  mounted.push(m);
  return m;
}
afterEach(() => {
  mounted.splice(0).forEach((m) => m.unmount());
  clearTagStore(); resetTagEvents(); clearDensity(); clearEditor(); clearPrefs(); clearSkillChips();
  installTagStore(); // 每个用例都从「已装下游、磁盘干净」的状态起步
});

function junk(html: string): HTMLElement {
  const c = document.createElement('div');
  c.innerHTML = html;
  return c;
}

/** 完整编辑页挂载：一次覆盖顶栏 / 表单 / 实时预览 / 纸张 / 抽屉 */
function mountApp(): Mounted {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(createElement(App)); });
  const m: Mounted = {
    container,
    rerender: () => act(() => { root.render(createElement(App)); }),
    unmount: () => { act(() => { root.unmount(); }); container.remove(); },
  };
  mounted.push(m);
  return m;
}

function clickIn(c: HTMLElement, selector: string): void {
  const el = c.querySelector(selector);
  if (!el) throw new Error(`找不到可点击元素：${selector}`);
  act(() => { (el as HTMLElement).click(); });
}

function clickEl(el: Element): void { act(() => { (el as HTMLElement).click(); }); }

/** 挂载任意组件（看板 / 纸张 / 帮助抽屉），复用同一套 act + 卸载清理 */
function mountElement(el: ReactElement): Mounted {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(el); });
  const m: Mounted = {
    container,
    rerender: () => act(() => { root.render(el); }),
    unmount: () => { act(() => { root.unmount(); }); container.remove(); },
  };
  mounted.push(m);
  return m;
}

describe('术语零暴露 · 生成过程逐帧遍历（受控 stepIndex）', () => {
  it('stepIndex 0..3 每帧挂载并全量扫描，重点覆盖末帧', () => {
    const m = mount({ ...BASE, stepIndex: 0 });
    for (let i = 0; i < 4; i++) {
      m.rerender({ ...BASE, stepIndex: i });
      assertNoJargon(m.container, `生成中第 ${i} 帧`);
      expect(m.container.querySelector('.ed-progress')).not.toBeNull();
      expect(m.container.querySelector('.progress-step.current')?.textContent).toBeTruthy();
    }
    // 末帧正是 v7 曾漏过「三道闸门」的那一帧
    expect(m.container.innerHTML).toContain('逐条核对内容');
    expect(m.container.querySelectorAll('.progress-step.done')).toHaveLength(3);
    assertNoJargon(m.container, '生成中末帧（历史缺陷位）');
  });

  it('不注入 stepIndex 时行为完全不变：4 步节奏、按钮禁用、逐帧 DOM 与受控一致', () => {
    const controlled = mount({ ...BASE, stepIndex: 0 });
    const legacy = mount({ ...BASE, loading: 0 });
    for (let i = 0; i < 4; i++) {
      controlled.rerender({ ...BASE, stepIndex: i });
      legacy.rerender({ ...BASE, loading: i });
      expect(legacy.container.innerHTML).toBe(controlled.container.innerHTML);
      expect(legacy.container.querySelector('button.btn-primary')?.hasAttribute('disabled')).toBe(true);
      expect(legacy.container.textContent).toContain('整理建议中…');
      assertNoJargon(legacy.container, `非受控第 ${i} 帧`);
    }
    legacy.rerender({ ...BASE, loading: null });
    expect(legacy.container.textContent).toContain('生成建议');
    assertNoJargon(legacy.container, '非受控完成态');
  });
});

describe('术语零暴露 · 逐态遍历', () => {
  const STATES: { name: string; props: DrawerProps }[] = [
    { name: '完成态 done', props: { ...BASE, stepIndex: null, suggestions: [REVIEW, BLOCKED] } },
    { name: '错误态 error', props: { ...BASE, stepIndex: null, error: 'QUOTA_EXCEEDED' } },
    { name: '空态 empty', props: { ...BASE, stepIndex: null, suggestions: [] } },
    // 流式态 = 中间帧 + 骨架占位 + 已有建议持续可见 + 链接输入属性
    { name: '流式态 streaming', props: { ...BASE, stepIndex: 2, loading: 2, jdMode: 'link', suggestions: [REVIEW] } },
  ];

  for (const s of STATES) {
    it(`${s.name} 挂载后 innerHTML 全量扫描通过`, () => {
      const m = mount(s.props);
      assertNoJargon(m.container, s.name);
      expect(m.container.innerHTML.length).toBeGreaterThan(0);
    });
  }

  it('完成态确实渲染了属性里的用户语言拦截文案，且不被误判', () => {
    const m = mount({ ...BASE, suggestions: [REVIEW, BLOCKED] });
    expect(m.container.innerHTML).toContain('title="含原文没有的信息"');
    expect(m.container.querySelector('button[title="含原文没有的信息"]')?.hasAttribute('disabled')).toBe(true);
    assertNoJargon(m.container, '完成态属性复核');
  });
});

describe('术语零暴露 · 编辑页可见层整体（逐态遍历）', () => {
  it('默认态 / 换模板抽屉态 / 导出菜单态 各自全量扫描', () => {
    const m = mountApp();
    expect(m.container.querySelector('.ed-topbar')).not.toBeNull();
    expect(m.container.querySelector('.paper-doc')).not.toBeNull();
    assertNoJargon(m.container, '编辑页默认态');

    clickIn(m.container, '.ed-secondary');
    expect(m.container.querySelector('.ed-tpl-drawer')).not.toBeNull();
    assertNoJargon(m.container, '编辑页 · 换模板抽屉态');

    clickIn(m.container, '.ed-secondary');
    clickIn(m.container, '.ed-primary');
    expect(m.container.querySelector('.ed-export-menu')).not.toBeNull();
    assertNoJargon(m.container, '编辑页 · 导出菜单态');
  });

  /** 浏览器走查发现的瞬时态：菜单点了会关、toast 会出现；逐态而不是只看默认帧 */
  it('导出菜单点击后的 toast 态逐条零机制词，且说人话', () => {
    const m = mountApp();
    const menuButton = (label: string): HTMLElement => {
      if (!m.container.querySelector('.ed-export-menu')) clickIn(m.container, '.ed-primary');
      const b = [...m.container.querySelectorAll('.ed-export-menu button')]
        .find((el) => (el.textContent ?? '').startsWith(label));
      if (!b) throw new Error(`导出菜单里找不到：${label}`);
      return b as HTMLElement;
    };
    for (const label of ['导入简历', '分享链接']) {
      const before = m.container.querySelector('.toast')?.textContent ?? '';
      clickEl(menuButton(label));
      expect(m.container.querySelector('.ed-export-menu')).toBeNull();
      const t = m.container.querySelector('.toast');
      expect(t, `${label} 应给出一句提示`).not.toBeNull();
      expect(t!.textContent).not.toBe(before);
      expect(t!.textContent!.length).toBeGreaterThan(4);
      assertNoJargon(m.container, `编辑页 · ${label} 后的提示态`);
    }
  });
});

describe('给测试写测试 · 自检反例', () => {
  it('注入含「Fact-Check」的 DOM 必判红，并点名违规词', () => {
    const c = junk('<button title="Fact-Check 三道闸门">写入变体 diff</button>');
    expect(findJargon(c)).toContain('Fact-Check');
    expect(findJargon(c)).toContain('三道闸门');
    expect(findJargon(c)).toContain('变体');
    expect(findJargon(c)).toContain('diff');
    expect(() => assertNoJargon(c, '反例')).toThrow(/Fact-Check/);
  });

  it('术语只藏在 title/aria-label/data-* 属性时也能抓到（纯 textContent 会漏）', () => {
    const c = junk('<button aria-label="NLI 蕴含校验" data-gate="闸门" title="riskFlag"></button>');
    expect(c.textContent).not.toContain('NLI');
    expect(findJargon(c)).toEqual(expect.arrayContaining(['NLI', '闸门', 'riskFlag']));
    expect(() => assertNoJargon(c, '属性反例')).toThrow(/NLI/);
  });

  it('用户语言不得误判（含真实组件各态与样式钩子 class="diff-old"）', () => {
    const c = junk('<button title="含原文没有的信息" class="diff-old">每条都由你决定要不要用</button>');
    expect(findJargon(c)).toEqual([]);
    expect(() => assertNoJargon(c, '用户语言')).not.toThrow();
    expect(hasWord('class="diff-old"', 'diff')).toBe(false);
    expect(hasWord('title="写入变体 diff"', 'diff')).toBe(true);
  });

  it('词表与核心层常量不同源：不 import REWRITE_STEPS，且能命中其末步文案', () => {
    expect(() => assertNoJargon(junk('<div>Fact-Check 三道闸门</div>'), '历史缺陷复现')).toThrow(/三道闸门/);
    expect(JARGON).toContain('Fact-Check');
  });

  it('补入的内部实现名同样会判红（属性位与文本位）', () => {
    const c = junk('<button title="oneClickAdopt / pruneDiff">提示：idempotencyKey</button>');
    expect(findJargon(c)).toEqual(expect.arrayContaining(['oneClickAdopt', 'pruneDiff', 'idempotencyKey']));
    expect(() => assertNoJargon(c, '内部实现名反例')).toThrow(/oneClickAdopt/);
  });

  it('浏览器走查发现的菜单小字与 toast 工程说明同样会判红', () => {
    const c = junk('<small>解析降级管线</small><small>结构化重建</small><div role="status">分享链接需要服务端</div>');
    expect(findJargon(c)).toEqual(expect.arrayContaining(['解析降级', '降级管线', '结构化重建', '需要服务端']));
    expect(() => assertNoJargon(c, '走查缺陷复现')).toThrow(/结构化重建/);
    // 「服务端」本身是简历里的正常用户语言（如「服务端研发」），不能误判
    expect(findJargon(junk('<li>3 年互联网服务端开发经验</li>'))).toEqual([]);
  });
});

/* ────── P0-1 埋点契约：上线前置，先定判读权再定 UI ────── */

const VID = 'v-tag-test';
const JD = {
  title: '电商 · 岗位', company: '电商', skills: ['Java'], duties: ['负责交易链路'],
  years: 3, education: '本科及以上', industry: '电商', raw: '岗位职责：负责电商交易链路。3年以上经验，本科。',
};
const TAGGED: DrawerProps = { ...BASE, variantId: VID, jd: JD };

function typeInto(c: HTMLElement, selector: string, value: string): void {
  const el = c.querySelector(selector) as HTMLInputElement | null;
  if (!el) throw new Error(`找不到输入框：${selector}`);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/** 可控 IntersectionObserver 替身：阈值与回调都能被断言 */
function fakeIO() {
  let cb: ((entries: VisibilityEntry[], o: { observe(el: Element): void; disconnect(): void }) => void) | null = null;
  let threshold = -1;
  const ctor = function (this: unknown, c: typeof cb, opts: { threshold: number }) {
    cb = c; threshold = opts.threshold;
    return { observe: () => {}, disconnect: () => {} };
  } as unknown as ObserverCtor;
  return {
    ctor,
    get threshold() { return threshold; },
    push: (ratio: number) => cb?.([{ intersectionRatio: ratio }], { observe: () => {}, disconnect: () => {} }),
  };
}

describe('埋点契约 · 三事件唯一通道', () => {
  it('事件名恰为 3 个且无重复，契约外事件与缺 variantId 一律拒绝', () => {
    expect(TAG_EVENT_NAMES).toEqual(['profile_tag_viewed', 'profile_tag_clicked', 'profile_tag_corrected']);
    expect(new Set(TAG_EVENT_NAMES).size).toBe(TAG_EVENT_NAMES.length);
    expect(() => emitTagEvent({ type: 'profile_tag_hovered' } as unknown as TagEvent)).toThrow(/不在契约内/);
    expect(() => emitTagEvent({ type: 'profile_tag_clicked', variantId: '', field: 'job', action: 'expand', ts: '' }))
      .toThrow(/variantId/);
  });

  it('三事件共享同一 variantId，可串成漏斗（其它变体不混入）', () => {
    const base = { variantId: VID, ts: '2026-12-15T00:00:00.000Z' };
    emitTagEvent({ ...base, type: 'profile_tag_viewed', tagCount: 3, viewportMs: 420, source: 'jd' });
    emitTagEvent({ ...base, type: 'profile_tag_clicked', field: 'job', action: 'expand' });
    emitTagEvent({ ...base, type: 'profile_tag_corrected', field: 'job', from: '电商 · 岗位', to: '后端开发', tookMs: 900, trigger: 'inline' });
    emitTagEvent({ ...base, variantId: 'other', type: 'profile_tag_viewed', tagCount: 3, viewportMs: 9999, source: 'jd' });
    expect(tagFunnel(readTagEvents(), VID)).toEqual({
      viewed: 1, clicked: 1, corrected: 1, viewportMs: 420, manualSessions: 0,
    });
  });

  it('emitTagEvent 是唯一上报通道：组件源码里出现的事件名全在契约内', () => {
    const files = ['ProfileTags.tsx', 'AiDrawer.tsx', 'tagTelemetry.ts'];
    const found = new Set<string>();
    for (const f of files) {
      const src = readFileSync(srcFile('editor', f), 'utf8');
      for (const m of src.matchAll(/profile_tag_[a-z_]+/g)) found.add(m[0]);
      if (f === 'tagTelemetry.ts') expect(src).not.toMatch(/from ['"]\.\.\/core\//);
    }
    expect([...found].sort()).toEqual([...TAG_EVENT_NAMES].sort());
  });

  it('埋点不污染 src/core/*：核心层无标签事件、无上报层引用', () => {
    const names = readdirSync(srcFile('core')).filter((f) => f.endsWith('.ts'));
    expect(names.length).toBeGreaterThan(5);
    for (const f of names) {
      const src = readFileSync(srcFile('core', f), 'utf8');
      expect(src).not.toMatch(/profile_tag_|tagTelemetry|tagDraft/);
    }
  });
});

describe('埋点契约 · viewportMs 是可见时长而非挂载时长', () => {
  it('≥50% 面积才计：可见 300ms，挂载 1000ms，只上报 300', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1000);
      const io = fakeIO();
      const seen: number[] = [];
      const end = observeVisible(document.createElement('div'), (ms) => seen.push(ms), io.ctor);
      expect(io.threshold).toBe(0.5);
      vi.setSystemTime(1100); io.push(0.4);   // 不足 50%，不计
      vi.setSystemTime(1200); io.push(0.6);   // 进入可见
      vi.setSystemTime(1500); io.push(0.3);   // 离开可见，累计 300
      vi.setSystemTime(2000); end();          // 挂载共 1000ms
      expect(seen).toEqual([300]);
    } finally { vi.useRealTimers(); }
  });

  it('无观察器环境记 0，不冒充挂载时长', () => {
    const seen: number[] = [];
    const end = observeVisible(document.createElement('div'), (ms) => seen.push(ms));
    end();
    expect(seen).toEqual([0]);
  });

  it('VisibleDuration 只累加可见区间，多次进出不重复计', () => {
    let now = 0;
    const d = new VisibleDuration(() => now);
    now = 100; d.mark(true);
    now = 250; d.mark(false);
    now = 800; d.mark(true);
    now = 900; expect(d.elapsed()).toBe(250);
    now = 950; d.mark(false);
    expect(d.elapsed()).toBe(300);
  });
});

describe('岗位画像标签行 · 逐帧逐态零机制词', () => {
  const STATES2: { name: string; props: DrawerProps }[] = [
    { name: '默认态', props: TAGGED },
    { name: '生成中第 0 帧', props: { ...TAGGED, stepIndex: 0 } },
    { name: '生成中末帧', props: { ...TAGGED, stepIndex: 3 } },
    { name: '完成态', props: { ...TAGGED, suggestions: [REVIEW, BLOCKED] } },
    { name: '错误态', props: { ...TAGGED, error: 'QUOTA_EXCEEDED' } },
    { name: '空态', props: { ...TAGGED, suggestions: [] } },
    { name: '流式态', props: { ...TAGGED, stepIndex: 2, jdMode: 'link', suggestions: [REVIEW] } },
  ];
  for (const s of STATES2) {
    it(`${s.name}：3 枚用户语言标签齐全且 innerHTML 全量扫描通过`, () => {
      const m = mount(s.props);
      expect(m.container.querySelectorAll('.ed-tag-chip')).toHaveLength(3);
      expect(m.container.textContent).toContain('岗位画像');
      expect(m.container.textContent).toContain('岗位：');
      expect(m.container.textContent).toContain('行业：');
      expect(m.container.textContent).toContain('经验阶段：');
      assertNoJargon(m.container, `标签行 · ${s.name}`);
    });
  }

  it('逐态遍历编辑态：展开输入框后仍零机制词，且不弹窗', () => {
    const m = mount(TAGGED);
    clickIn(m.container, '.ed-tag-chip');
    expect(m.container.querySelector('.ed-tag-edit')).not.toBeNull();
    assertNoJargon(m.container, '标签行 · 编辑态');
    expect(m.container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('完整编辑页打开 AI 抽屉后仍零机制词（唯一 AI 入口不变）', () => {
    const m = mountApp();
    clickIn(m.container, '.ed-ai-entry');
    expect(m.container.querySelector('.ed-ai-drawer')).not.toBeNull();
    expect(m.container.querySelectorAll('.ed-tag-chip')).toHaveLength(3);
    assertNoJargon(m.container, '编辑页 · AI 抽屉 + 标签行态');
  });

  it('自检反例：标签行里混入后台事件名或机制词必判红，用户语言不误判', () => {
    expect(findJargon(junk('<button title="profile_tag_viewed">岗位：电商 · 岗位</button>'))).toContain('profile_tag_viewed');
    expect(() => assertNoJargon(junk('<div data-x="parseJd">行业：电商</div>'), '标签行反例')).toThrow(/parseJd/);
    expect(findJargon(junk('<div>岗位画像 · 岗位：电商 · 岗位 · 行业：电商 · 经验阶段：3年以上</div>'))).toEqual([]);
  });
});

describe('岗位画像标签行 · 修正事件只在用户主动改时发', () => {
  it('程序回填（JD 变化 / 草稿恢复）不发 corrected', () => {
    const m = mount(TAGGED);
    m.rerender({ ...TAGGED, jdText: '岗位职责：Java 后端，5年以上经验。' });
    m.rerender({ ...TAGGED, jd: { ...JD, title: '金融 · 岗位', years: 5, industry: '金融' } });
    expect(m.container.textContent).toContain('岗位：金融 · 岗位');
    expect(readTagEvents().filter((e) => e.type === 'profile_tag_corrected')).toHaveLength(0);
  });

  it('主动修正发 corrected：from 为投影值、to 为用户值、tookMs 非负、trigger=inline', () => {
    const m = mount(TAGGED);
    clickIn(m.container, '.ed-tag-chip');
    typeInto(m.container, '.ed-tag-edit input', '后端开发工程师');
    clickIn(m.container, '.ed-tag-edit .btn-primary');
    const corrected = readTagEvents().filter((e) => e.type === 'profile_tag_corrected');
    expect(corrected).toHaveLength(1);
    const e = corrected[0]!;
    expect(e.variantId).toBe(VID);
    if (e.type === 'profile_tag_corrected') {
      expect(e.field).toBe('job');
      expect(e.from).toBe('电商 · 岗位');
      expect(e.to).toBe('后端开发工程师');
      expect(e.tookMs).toBeGreaterThanOrEqual(0);
      expect(e.trigger).toBe('inline');
    }
    const clicks = readTagEvents().filter((x) => x.type === 'profile_tag_clicked');
    expect(clicks.map((x) => x.type === 'profile_tag_clicked' && x.action)).toEqual(['expand', 'edit']);
    expect(m.container.textContent).toContain('岗位：后端开发工程师');
  });

  it('等值确认不发 corrected；恢复默认发 dismiss 且不残留覆盖', () => {
    const m = mount(TAGGED);
    clickIn(m.container, '.ed-tag-chip');
    clickIn(m.container, '.ed-tag-edit .btn-primary');
    expect(readTagEvents().filter((e) => e.type === 'profile_tag_corrected')).toHaveLength(0);
    clickIn(m.container, '.ed-tag-chip');
    typeInto(m.container, '.ed-tag-edit input', '后端开发');
    clickIn(m.container, '.ed-tag-edit .btn-primary');
    clickIn(m.container, '.ed-tag-chip');
    clickIn(m.container, '.ed-tag-edit .btn-ghost');
    expect(readTagEvents().some((e) => e.type === 'profile_tag_clicked' && e.action === 'dismiss')).toBe(true);
    expect(m.container.textContent).toContain('岗位：电商 · 岗位');
    expect(loadTagDraft(VID).tags?.job).toBeUndefined();
  });

  it('反向清单 #1：抽屉退出 / 重挂载后草稿与标签修正都保留，无「重置」文案', () => {
    clearTagDrafts();
    saveTagDraft(VID, { jdText: '岗位职责：Java 后端。', tags: { industry: '互联网' } });
    const m = mount({ ...TAGGED, jdText: '岗位职责：Java 后端。' });
    expect(m.container.textContent).toContain('行业：互联网');
    expect(m.container.textContent).not.toContain('重置所有选项');
    m.unmount();
    expect(loadTagDraft(VID).jdText).toBe('岗位职责：Java 后端。');
    const m2 = mount({ ...TAGGED, jdText: '岗位职责：Java 后端。' });
    expect(m2.container.textContent).toContain('行业：互联网');
    clearTagDrafts();
  });

  it('viewed 在展示会话结束时上报：tagCount=3、viewportMs 不冒充挂载时长、source 随人工修正变 manual', () => {
    const m = mount(TAGGED);
    clickIn(m.container, '.ed-tag-chip');
    typeInto(m.container, '.ed-tag-edit input', '后端开发');
    clickIn(m.container, '.ed-tag-edit .btn-primary');
    m.unmount();
    const viewed = readTagEvents().filter((e) => e.type === 'profile_tag_viewed');
    expect(viewed).toHaveLength(1);
    const v = viewed[0]!;
    if (v.type === 'profile_tag_viewed') {
      expect(v.variantId).toBe(VID);
      expect(v.tagCount).toBe(3);
      expect(v.source).toBe('manual');
      expect(v.viewportMs).toBe(0); // jsdom 无观察器：宁可记 0，不记挂载时长
    }
  });

  it('投影只做读取：parseJd 结果不被改写，三个标签都有用户语言回退', () => {
    const before = JSON.stringify(JD);
    const profile = projectProfile(JD);
    expect(profile).toEqual({ job: '电商 · 岗位', industry: '电商', stage: '3年以上' });
    expect(projectProfile({ ...JD, industry: undefined, years: undefined }).industry).toBe('未识别');
    expect(projectProfile({ ...JD, industry: undefined, years: undefined }).stage).toBe('未识别');
    expect(JSON.stringify(JD)).toBe(before);
  });
});

describe('反向清单 · 4 条验收勾选项', () => {
  it('① 向导退出保留进度（草稿持久化）', () => {
    clearTagDrafts();
    saveTagDraft(VID, { jdText: '草稿内容', tags: { stage: '1-3年' } });
    expect(loadTagDraft(VID)).toEqual({ jdText: '草稿内容', tags: { stage: '1-3年' } });
    clearTagDrafts();
    expect(loadTagDraft(VID)).toEqual({});
  });

  it('② 界面不露机制词（含新增埋点词表，逐态扫描）', () => {
    const m = mountApp();
    clickIn(m.container, '.ed-ai-entry');
    clickIn(m.container, '.ed-tag-chip');
    assertNoJargon(m.container, '反向清单 · 无机制词');
  });

  it('③ AI 不自评：草稿类型不含 riskFlag，判权只在 factcheck 层', () => {
    const types = readFileSync(srcFile('core', 'types.ts'), 'utf8');
    const block = types.slice(types.indexOf('export interface SuggestionDraft'), types.indexOf('export interface Suggestion '));
    expect(block).not.toContain('riskFlag');
    expect(readFileSync(srcFile('core', 'factcheck.ts'), 'utf8')).toContain('riskFlag');
  });

  it('④ 无占位预览 / 无水印：编辑页纸张为同源真实内容', () => {
    const m = mountApp();
    expect(m.container.querySelector('.paper-doc')).not.toBeNull();
    expect(m.container.textContent).not.toContain('xx姓名');
    expect(m.container.textContent).not.toContain('下载版本无水印');
    expect(m.container.textContent).toContain('张明远');
  });

  it('自检反例：验收文档必须随仓库走，不许再指回上层工作区', () => {
    expect(existsSync(DESIGN_DOC)).toBe(true);
    expect(DESIGN_DOC.startsWith(resolve(process.cwd(), 'spec'))).toBe(true);
    // 拼出来，避免自检反例自己把禁用串写进源码造成自引用误判
    const forbidden = `'../${'简历适配器_可借鉴功能设计文档'}.md'`;
    expect(readFileSync(srcFile('editor', 'editor.test.ts'), 'utf8')).not.toContain(forbidden);
  });

  it('判读矩阵与反向清单已写入最终设计文档（验收清单可勾）', () => {
    const doc = readFileSync(DESIGN_DOC, 'utf8');
    expect(doc).toContain('判读矩阵');
    expect(doc).toContain('profile_tag_viewed');
    expect(doc).toContain('profile_tag_corrected');
    expect(doc).toContain('低修正 + 零停留');
    expect(doc).toContain('反向清单');
  });
});

/* ────── P0-2 渲染控制：只改显示密度，逐态断言内容零变化 ────── */

type PreviewProps = Parameters<typeof LivePreview>[0];
const PREVIEW: PreviewProps = {
  content: composeContent(MASTER, { overrides: {} }, ed),
  templateId: 'minimal', theme: ed.theme, indents: {}, zoom: 100,
  density: 'normal', onDensity: NOOP, highlightId: null,
  onZoom: NOOP, onLocate: NOOP, onInlineEdit: NOOP,
};

describe('P0-2 渲染控制 · 纯逻辑', () => {
  it('适配屏幕按可用宽度反推缩放，5 的倍数且封顶封底（50..250）', () => {
    expect(fitZoom(560 + 56)).toBe(100);
    expect(fitZoom(280)).toBe(ZOOM_MIN);
    expect(fitZoom(2000)).toBe(ZOOM_MAX);
    expect(fitZoom(0)).toBe(ZOOM_MIN);
    expect(clampZoom(103)).toBe(105);
    expect(clampZoom(300)).toBe(ZOOM_MAX);
    expect(clampZoom(10)).toBe(ZOOM_MIN);
    expect(clampZoom(Number.NaN)).toBe(100);
    expect(clampZoom(fitZoom(1000)) % ZOOM_STEP).toBe(0);
    expect(PAPER_WIDTH_PX).toBe(560);
  });

  it('宽高综合适配：矮视口按高度收敛，宽画布能放大到 250%', () => {
    // 宽画布 + 矮视口：高度比 (1000-66)/900 ≈ 104% 生效，不再被宽度比 349% 带飞
    expect(fitZoom(2000, 560, 1000, 900)).toBe(105);
    // 宽画布 + 高视口：按宽度比放大到上限
    expect(fitZoom(2000, 560, 4000, 900)).toBe(ZOOM_MAX);
    // 不传高度时退化为只按宽度，既有调用口径不变
    expect(fitZoom(2000)).toBe(fitZoom(2000, 560, Number.POSITIVE_INFINITY, 0));
    expect(fitZoom(700, 560, 500, 0)).toBe(fitZoom(700));
    expect(fitZoom(2000, 560, 1000, 900)).toBeLessThan(fitZoom(2000));
  });

  it('页数估计只用于提示：超一页保留分页，绝不裁字', () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(1123)).toBe(1);
    expect(pageCount(1124)).toBe(2);
    expect(pageCount(2246)).toBe(2);
    expect(pageCount(1123, 70)).toBe(2);
    expect(pageCount(2000, 130)).toBe(2);
  });

  it('压缩一页只收紧密度：各项都变小但仍为正，不含任何隐藏/裁切语义', () => {
    const n = densityVars(1, 'normal'), c = densityVars(1, 'compact');
    expect(c.gap).toBeLessThan(n.gap);
    expect(c.fontSize).toBeLessThan(n.fontSize);
    expect(c.lineHeight).toBeLessThan(n.lineHeight);
    expect(c.padY).toBeLessThan(n.padY);
    expect(Object.values(c).every((v) => v > 0)).toBe(true);
    expect(densityVars(3, 'normal').gap).toBeGreaterThan(n.gap);
    const src = readFileSync(srcFile('editor', 'renderControl.ts'), 'utf8');
    expect(src).not.toMatch(/composeContent|applyOverride|display:\s*none|overflow:\s*hidden|text-overflow/);
  });
});

describe('P0-2 渲染控制 · 逐态断言内容零变化', () => {
  it('同源纸张：normal → compact 文字与条目数完全一致，只有 CSS 变量变', () => {
    const before = JSON.stringify(composeContent(MASTER, { overrides: {} }, ed));
    const a = mountElement(createElement(LivePreview, PREVIEW));
    const docA = a.container.querySelector('.paper-doc')!;
    const textA = docA.textContent, bulletsA = a.container.querySelectorAll('.paper-bullet').length;
    expect(docA.getAttribute('style')).toContain('--doc-font: 11.5px');
    a.unmount();
    const b = mountElement(createElement(LivePreview, { ...PREVIEW, density: 'compact' }));
    const docB = b.container.querySelector('.paper-doc')!;
    expect(docB.getAttribute('style')).toContain('--doc-font: 10.5px');
    expect(docB.textContent).toBe(textA);
    expect(b.container.querySelectorAll('.paper-bullet').length).toBe(bulletsA);
    expect(bulletsA).toBeGreaterThan(0);
    expect(JSON.stringify(composeContent(MASTER, { overrides: {} }, ed))).toBe(before);
    assertNoJargon(b.container, '纸张 · 压缩一页态');
  });

  it('打印同源：PaperDocument 单独挂载时压缩前后文本一致（打印 CSS 仍可覆盖 padding）', () => {
    const base = { content: PREVIEW.content, templateId: 'minimal' as const, theme: ed.theme };
    const a = mountElement(createElement(PaperDocument, { ...base, density: 'normal' }));
    const text = a.container.textContent;
    const bullets = a.container.querySelectorAll('.paper-bullet').length;
    a.unmount();
    const b = mountElement(createElement(PaperDocument, { ...base, density: 'compact' }));
    expect(b.container.textContent).toBe(text);
    expect(b.container.querySelectorAll('.paper-bullet').length).toBe(bullets);
    expect(bullets).toBeGreaterThan(0);
    expect(readFileSync(resolve(process.cwd(), 'src', 'styles.css'), 'utf8')).toContain('@media print');
  });

  it('完整编辑页：≤1 页不渲染压缩入口；适配屏幕态打印根节点也不改字', () => {
    const m = mountApp();
    const paperText = () => m.container.querySelector('.ed-preview .paper-doc')?.textContent;
    const printText = () => m.container.querySelector('.print-root .paper-doc')?.textContent;
    const t0 = paperText(), p0 = printText();
    assertNoJargon(m.container, '预览工具条 · 默认态');

    // 新口径：压缩由排版重排引擎驱动，只有超页才出现入口（测试 DOM 无真实尺寸 → 1 页）
    const btns = [...m.container.querySelectorAll('.ed-tool-btn')];
    expect(btns.map((b) => b.textContent)).toEqual(['适配屏幕']);
    expect(m.container.textContent).not.toContain('压缩一页');
    expect(m.container.querySelector('.ed-page-guide')).toBeNull();
    expect(m.container.querySelector('.ed-page-hint')?.textContent).toContain('约 1 页');

    clickEl(btns[0]!);
    const slider = m.container.querySelector('input[aria-label="预览缩放"]') as HTMLInputElement;
    expect(slider.min).toBe(String(ZOOM_MIN));
    expect(slider.max).toBe(String(ZOOM_MAX));
    expect(slider.step).toBe(String(ZOOM_STEP));
    expect(slider.value).toBe(String(ZOOM_MIN)); // 测试 DOM 无真实尺寸，退化为只按宽度
    expect(paperText()).toBe(t0);
    expect(printText()).toBe(p0);
    assertNoJargon(m.container, '预览工具条 · 适配屏幕态');
    expect(m.container.querySelectorAll('.ed-top-right button').length).toBeLessThanOrEqual(2);
  });

  it('密度偏好独立 key：刷新（重挂载）不丢，且绝不进 editorState / 核心层', () => {
    clearDensity();
    saveDensity('compact');
    const m = mountApp();
    expect(m.container.querySelector('.ed-preview .paper-doc')?.getAttribute('style')).toContain('10.5px');
    m.unmount();
    const m2 = mountApp();
    expect(loadDensity()).toBe('compact');
    expect(m2.container.querySelector('.ed-preview .paper-doc')?.getAttribute('style')).toContain('10.5px');
    expect(JSON.stringify(loadEditor())).not.toContain('compact');
    expect(readFileSync(srcFile('editor', 'editorState.ts'), 'utf8')).not.toMatch(/renderControl|density/);
    for (const f of readdirSync(srcFile('core')).filter((x) => x.endsWith('.ts'))) {
      expect(readFileSync(srcFile('core', f), 'utf8')).not.toMatch(/renderControl|DensityMode/);
    }
  });
});

/* ────── P1-5 内联帮助抽屉：新增「帮助抽屉态」进入逐帧逐态遍历 ────── */

describe('P1-5 帮助抽屉 · 逐态零机制词与三者互斥', () => {
  it('5 问是用户语言、两组分类，文案不含任何后台机制词', () => {
    expect(HELP_QUESTIONS).toEqual(['怎么保存？', '怎么导出？', '怎么隐藏模块？', '隐藏后怎么显示？', '怎么调顺序？']);
    const m = mountElement(createElement(HelpDrawer, { onClose: NOOP }));
    expect(m.container.querySelectorAll('.ed-help-item')).toHaveLength(5);
    expect(m.container.querySelectorAll('.ed-help-group')).toHaveLength(2);
    assertNoJargon(m.container, '帮助抽屉 · 组件态');
  });

  it('帮助抽屉 5 个展开态逐个扫描：不遮挡纸张、不弹窗、可随时收起', () => {
    const m = mountApp();
    clickIn(m.container, '.ed-help-link');
    expect(m.container.querySelector('.ed-help-drawer')).not.toBeNull();
    expect(m.container.querySelector('.paper-doc')).not.toBeNull();
    expect(m.container.querySelector('[role="dialog"]')).toBeNull();
    assertNoJargon(m.container, '帮助抽屉 · 收起态');
    const items = [...m.container.querySelectorAll('.ed-help-item > button')];
    for (const [i, btn] of items.entries()) {
      clickEl(btn);
      expect(m.container.querySelectorAll('.ed-help-item.open')).toHaveLength(1);
      expect(m.container.querySelector('.ed-help-item.open p')?.textContent?.length).toBeGreaterThan(8);
      assertNoJargon(m.container, `帮助抽屉 · 第 ${i + 1} 问展开态`);
    }
    clickIn(m.container, '.ed-help-head button');
    expect(m.container.querySelector('.ed-help-drawer')).toBeNull();
  });

  it('AI / 换模板 / 帮助三者互斥，顶栏与 AI 入口不新增按钮', () => {
    const m = mountApp();
    const open = () => ['ed-help-drawer', 'ed-ai-drawer', 'ed-tpl-drawer']
      .filter((c) => m.container.querySelector(`.${c}`)).length;
    expect(m.container.querySelectorAll('.ed-top-right button').length).toBeLessThanOrEqual(2);
    clickIn(m.container, '.ed-help-link');
    expect(open()).toBe(1);
    expect(m.container.querySelector('.ed-help-drawer')).not.toBeNull();
    clickIn(m.container, '.ed-ai-entry');
    expect(open()).toBe(1);
    expect(m.container.querySelector('.ed-ai-drawer')).not.toBeNull();
    clickIn(m.container, '.ed-ai-back');
    expect(open()).toBe(0);
    clickIn(m.container, '.ed-secondary');
    expect(open()).toBe(1);
    expect(m.container.querySelector('.ed-tpl-drawer')).not.toBeNull();
    clickIn(m.container, '.ed-secondary');
    expect(open()).toBe(0);
    expect(m.container.querySelectorAll('.ed-ai-entry').length).toBeLessThanOrEqual(1);
  });

  it('自检反例：帮助/渲染/判读的后台词藏在属性位也必判红，用户语言不误判', () => {
    expect(() => assertNoJargon(junk('<button data-mode="DensityMode">压缩一页</button>'), '渲染反例')).toThrow(/DensityMode/);
    expect(() => assertNoJargon(junk('<div title="tagFunnel">使用帮助</div>'), '判读反例')).toThrow(/tagFunnel/);
    expect(findJargon(junk('<div aria-label="composeContent">怎么调顺序？</div>'))).toContain('composeContent');
    expect(findJargon(junk('<div>压缩一页 · 适配屏幕 · 使用帮助 · 约 1 页 · 怎么保存？</div>'))).toEqual([]);
  });
});

/* ────── 三元组判读矩阵：唯一合法结论来源，单指标不得下结论 ────── */

const T = (patch: Partial<TagTriple>): TagTriple => ({ viewed: 10, clicked: 0, corrected: 0, viewportMs: 0, manualSessions: 0, ...patch });

describe('三元组判读矩阵 · 四条矩阵行 + 无数据', () => {
  it('低修正 + 零停留 = 没人看；低修正 + 高停留 + 高点击 = 确实准（同一修正率两种相反判读）', () => {
    const unseen = judgeTagTriple(T({}));
    const accurate = judgeTagTriple(T({ clicked: 15, viewportMs: 40000 }));
    expect(unseen.key).toBe('unseen');
    expect(unseen.title).toBe('没人看');
    expect(unseen.action).toContain('不动岗位识别');
    expect(accurate.key).toBe('accurate');
    expect(accurate.title).toBe('确实准');
    expect(unseen.triple.correctionRate).toBe(accurate.triple.correctionRate); // 修正率相同，结论相反 → 单指标不可用
  });

  it('高修正 + 高点击 = 岗位识别偏弱；中中中 = 可用但无感', () => {
    const weak = judgeTagTriple(T({ clicked: 20, corrected: 5, viewportMs: 40000 }));
    expect(weak.key).toBe('weak_read');
    expect(weak.action).toContain('优先优化岗位识别');
    const usable = judgeTagTriple(T({ clicked: 12, corrected: 1, viewportMs: 20000 }));
    expect(usable.key).toBe('usable');
    expect(usable.title).toBe('可用但无感');
  });

  it('无展示会话时不下结论，三元组全部为 0，绝不伪造停留', () => {
    const v = judgeTagTriple(T({ viewed: 0, clicked: 9, corrected: 3, viewportMs: 99999 }));
    expect(v.key).toBe('no_data');
    expect(v.title).toContain('不下结论');
    expect(v.triple.viewportMs).toBe(0);
    expect(tripleScalars(T({ viewed: 0, clicked: 9 })).clicksPerView).toBe(0);
  });

  it('结论必须引用三元组：读句带三项原始计数，且判读层只读不写事件', () => {
    const v = judgeTagTriple(T({ clicked: 20, corrected: 5, viewportMs: 40000 }));
    expect(v.read).toContain('修正 5');
    expect(v.read).toContain('点击 20');
    expect(v.read).toContain('被看见 10');
    expect(v.read).toContain('累计可见 40000');
    expect(v.triple).toEqual(expect.objectContaining({ viewed: 10, clicked: 20, corrected: 5, viewportMs: 40000 }));
    const src = readFileSync(srcFile('editor', 'tagVerdict.ts'), 'utf8');
    expect(src).not.toMatch(/emitTagEvent|from ['"]\.\.\/core\//);
    expect(VERDICT_ROWS.map((r) => r.key)).toEqual(['unseen', 'accurate', 'weak_read', 'usable']);
    expect(VERDICT_THRESHOLDS.dwellHighMs).toBe(3000);
  });

  it('观测看板接三元组：无数据不下结论，有高停留 + 点击才判「确实准」', () => {
    const state = loadState();
    const vid = state.activeVariantId ?? '';
    expect(vid).not.toBe('');
    const m0 = mountElement(createElement(Observability, { state }));
    expect(m0.container.textContent).toContain('岗位画像 · 三元组判读');
    expect(m0.container.textContent).toContain('暂无数据，不下结论');
    expect(m0.container.textContent).toContain('判读矩阵');
    m0.unmount();
    const ts = '2026-12-15T00:00:00.000Z';
    emitTagEvent({ type: 'profile_tag_viewed', variantId: vid, tagCount: 3, viewportMs: 5000, source: 'jd', ts });
    emitTagEvent({ type: 'profile_tag_clicked', variantId: vid, field: 'job', action: 'expand', ts });
    const m1 = mountElement(createElement(Observability, { state }));
    expect(m1.container.textContent).toContain('确实准');
    expect(m1.container.textContent).toContain('三元组');
    expect(m1.container.textContent).toContain('看了一眼标签');
  });
});

/* ────── 迭代 v3：上报下游持久化 + 会话边界（灰度唯一硬阻断） ────── */

const TS = '2026-12-15T09:00:00.000Z';
const VIEWED_420: TagEvent = {
  type: 'profile_tag_viewed', variantId: VID, tagCount: 3, viewportMs: 420, source: 'jd', ts: TS,
};
const CLICKED: TagEvent = { type: 'profile_tag_clicked', variantId: VID, field: 'job', action: 'expand', ts: TS };
const CORRECTED: TagEvent = {
  type: 'profile_tag_corrected', variantId: VID, field: 'job', from: '电商 · 岗位',
  to: '后端开发', tookMs: 900, trigger: 'inline', ts: TS,
};

describe('下游持久化 · 刷新不丢且仍是唯一上报通道', () => {
  it('emitTagEvent 经 sink 自动落盘；模拟刷新后三元组与原判读完全一致', () => {
    installTagStore();
    for (const e of [VIEWED_420, CLICKED, CORRECTED]) emitTagEvent(e);
    const f = tagFunnel(readTagEvents(), VID);
    expect(f).toEqual({ viewed: 1, clicked: 1, corrected: 1, viewportMs: 420, manualSessions: 0 });
    expect(readStoredTagEvents()).toHaveLength(3);
    const read = judgeTagTriple(f).read;

    resetTagEvents();                    // 模拟刷新：内存 buffer 清空
    expect(readTagEvents()).toHaveLength(0);
    installTagStore();                   // 应用启动装配
    expect(tagFunnel(readTagEvents(), VID)).toEqual(f);
    expect(judgeTagTriple(tagFunnel(readTagEvents(), VID)).read).toBe(read);
    expect(readStoredTagEvents()).toHaveLength(3); // 恢复不再二次落盘
  });

  it('hydrate 是替换而非追加，重复安装不会重复计数', () => {
    appendTagEvent(VIEWED_420);
    expect(readTagEvents()).toHaveLength(0); // 落盘 ≠ 一次新的内存上报
    installTagStore();
    expect(readTagEvents()).toEqual([VIEWED_420]);
    installTagStore();
    expect(readTagEvents()).toEqual([VIEWED_420]);
    expect(readStoredTagEvents()).toHaveLength(1);
    hydrateTagEvents([]);
    expect(readTagEvents()).toEqual([]);
  });

  it('坏数据不进漏斗：契约外事件名 / 无 variantId / 非法 JSON 一律不恢复', () => {
    localStorage.setItem(TAG_EVENTS_KEY, JSON.stringify([
      { type: 'profile_tag_hovered', variantId: VID },
      { type: 'profile_tag_clicked', variantId: '', field: 'job', action: 'expand' },
      { ...CLICKED },
    ]));
    expect(readStoredTagEvents()).toEqual([CLICKED]);
    localStorage.setItem(TAG_EVENTS_KEY, '{bad json');
    expect(readStoredTagEvents()).toEqual([]);
    localStorage.setItem(TAG_SESSION_KEY, '{bad json');
    expect(readSession()).toBeNull();
    expect(() => installTagStore()).not.toThrow();
    expect(readTagEvents()).toEqual([]);
  });

  it('离线存储有上限，只保留最近 TAG_EVENT_LIMIT 条', () => {
    for (let i = 0; i < TAG_EVENT_LIMIT + 12; i++) appendTagEvent({ ...CLICKED, ts: `${TS}-${i}` });
    expect(readStoredTagEvents()).toHaveLength(TAG_EVENT_LIMIT);
    expect(readStoredTagEvents().at(-1)?.ts).toBe(`${TS}-${TAG_EVENT_LIMIT + 11}`);
  });

  it('三事件契约不变、上报层仍是唯一通道，core 与上报层零污染', () => {
    expect(TAG_EVENT_NAMES).toEqual(['profile_tag_viewed', 'profile_tag_clicked', 'profile_tag_corrected']);
    const files = ['ProfileTags.tsx', 'AiDrawer.tsx', 'tagTelemetry.ts', 'tagStore.ts'];
    const found = new Set<string>();
    for (const f of files) {
      const src = readFileSync(srcFile('editor', f), 'utf8');
      for (const m of src.matchAll(/profile_tag_[a-z_]+/g)) found.add(m[0]);
    }
    expect([...found].sort()).toEqual([...TAG_EVENT_NAMES].sort());
    expect(readFileSync(srcFile('editor', 'tagStore.ts'), 'utf8')).not.toMatch(/from ['"]\.\.\/core\//);
    expect(readFileSync(srcFile('editor', 'tagTelemetry.ts'), 'utf8')).not.toMatch(/tagStore|localStorage/);
    for (const f of readdirSync(srcFile('core')).filter((x) => x.endsWith('.ts'))) {
      expect(readFileSync(srcFile('core', f), 'utf8')).not.toMatch(/tagStore|tagevents|tagsession/);
    }
  });

  it('契约外事件与缺 variantId 仍被唯一通道拒绝，且不会落盘', () => {
    installTagStore();
    expect(() => emitTagEvent({ type: 'profile_tag_hovered' } as unknown as TagEvent)).toThrow(/不在契约内/);
    expect(() => emitTagEvent({ ...CLICKED, variantId: '' })).toThrow(/variantId/);
    expect(readStoredTagEvents()).toEqual([]);
  });
});

describe('会话边界 · 可见时长快照不冒充挂载时长', () => {
  it('checkpoint 由观察器回调驱动，cleanup 时补最后一次快照', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1000);
      const io = fakeIO();
      const cps: number[] = [], seen: number[] = [];
      const end = observeVisible(document.createElement('div'), (ms) => seen.push(ms), io.ctor, (ms) => cps.push(ms));
      expect(io.threshold).toBe(0.5);
      vi.setSystemTime(1200); io.push(0.6); expect(cps.at(-1)).toBe(0);
      vi.setSystemTime(1500); io.push(0.3); expect(cps.at(-1)).toBe(300);
      vi.setSystemTime(1900); end();
      expect(cps.at(-1)).toBe(300);
      expect(seen).toEqual([300]);
    } finally { vi.useRealTimers(); }
  });

  it('刷新中断补结算：挂在 1000ms，可见仅 300ms，只补 300；source 随人工修正变 manual', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1000);
      installTagStore();
      openSession(VID);
      expect(readSession()).toMatchObject({ variantId: VID, visibleMs: 0, source: 'jd' });
      checkpointVisible(300);
      checkpointVisible(200);            // 单调不回退
      expect(readSession()?.visibleMs).toBe(300);
      markSessionManual();
      expect(readSession()?.source).toBe('manual');
      vi.setSystemTime(2000);            // 挂载总时长 1000ms

      resetTagEvents(); installTagStore(); // 刷新后启动装配
      const v = readTagEvents().filter((e) => e.type === 'profile_tag_viewed');
      expect(v).toHaveLength(1);
      const e = v[0]!;
      if (e.type === 'profile_tag_viewed') {
        expect(e.viewportMs).toBe(300);  // 不是 1000，不冒充挂载时长
        expect(e.source).toBe('manual');
        expect(e.tagCount).toBe(3);
        expect(e.variantId).toBe(VID);
      }
      expect(readSession()).toBeNull();
      expect(readStoredTagEvents()).toHaveLength(1);
      recoverInterruptedSession();       // 重复补结算不会凭空造第二次
      expect(readTagEvents()).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });

  it('无快照 / 空 variantId 不补结算；settleSession 正常结束走唯一通道', () => {
    installTagStore();
    recoverInterruptedSession();
    expect(readTagEvents()).toHaveLength(0);
    settleSession('', 9999, 'jd');
    expect(readTagEvents()).toHaveLength(0);
    settleSession(VID, 420, 'jd');
    expect(readTagEvents()).toEqual([expect.objectContaining({ type: 'profile_tag_viewed', viewportMs: 420 })]);
    expect(readStoredTagEvents()).toHaveLength(1);
    expect(readSession()).toBeNull();
  });

  it('切变体不合并会话：旧会话按旧 variantId 结算，新会话独立开启', () => {
    installTagStore();
    const m = mount({ ...TAGGED, variantId: 'v-A' });
    expect(readSession()?.variantId).toBe('v-A');
    m.rerender({ ...TAGGED, variantId: 'v-B' });
    expect(readStoredTagEvents().filter((e) => e.type === 'profile_tag_viewed').map((e) => e.variantId)).toEqual(['v-A']);
    expect(readSession()?.variantId).toBe('v-B');
    m.unmount();
    expect(readStoredTagEvents().filter((e) => e.type === 'profile_tag_viewed').map((e) => e.variantId)).toEqual(['v-A', 'v-B']);
    expect(readSession()).toBeNull();
    expect(tagFunnel(readStoredTagEvents(), 'v-A').viewed).toBe(1);
    expect(tagFunnel(readStoredTagEvents(), 'v-B').viewed).toBe(1);
  });

  it('无观察器环境仍记 0，不因持久化而伪造停留', () => {
    installTagStore();
    const m = mount(TAGGED);
    m.unmount();
    const v = readTagEvents().filter((e) => e.type === 'profile_tag_viewed');
    expect(v).toHaveLength(1);
    if (v[0]?.type === 'profile_tag_viewed') expect(v[0].viewportMs).toBe(0);
    expect(readStoredTagEvents()).toHaveLength(1);
  });
});

describe('下游持久化 · 逐态扫描与看板刷新可读', () => {
  it('编辑页默认 / AI 抽屉 / 帮助抽屉 / 压缩一页 各态无后台词', () => {
    const m = mountApp();
    assertNoJargon(m.container, '下游装配 · 默认态');
    clickIn(m.container, '.ed-ai-entry');
    assertNoJargon(m.container, '下游装配 · AI 抽屉态');
    clickIn(m.container, '.ed-help-link');
    assertNoJargon(m.container, '下游装配 · 帮助抽屉态');
    clickIn(m.container, '.ed-help-link');
    clickIn(m.container, '.ed-tool-btn');
    assertNoJargon(m.container, '下游装配 · 压缩一页态');
  });

  it('自检反例：持久化 key 与实现名藏在属性位也必判红，用户语言不误判', () => {
    expect(() => assertNoJargon(junk('<div data-key="resume-adapter:tagevents:v1">使用帮助</div>'), '下游反例')).toThrow(/tagevents/);
    expect(findJargon(junk('<button title="tagStore">压缩一页</button>'))).toContain('tagStore');
    expect(findJargon(junk('<div>已保存 · 刚刚 · 约 1 页 · 使用帮助</div>'))).toEqual([]);
  });

  it('观测看板在刷新语义后仍读到同一份三元组与判读', () => {
    installTagStore();
    const state = loadState();
    const vid = state.activeVariantId ?? '';
    emitTagEvent({ ...VIEWED_420, variantId: vid, viewportMs: 5000 });
    emitTagEvent({ ...CLICKED, variantId: vid });
    const m0 = mountElement(createElement(Observability, { state }));
    expect(m0.container.textContent).toContain('确实准');
    m0.unmount();

    resetTagEvents(); installTagStore();
    const m1 = mountElement(createElement(Observability, { state }));
    expect(m1.container.textContent).toContain('确实准');
    expect(m1.container.textContent).toContain('本地汇总，刷新不丢');
    expect(m1.container.textContent).toContain('三元组');
  });
});

/* ────── 迭代 v4：小样本内部走查 · 多样本汇总与判读演练 ────── */

const SAMPLE = JSON.parse(
  readFileSync(resolve(process.cwd(), 'samples', 'tag-report.sample.json'), 'utf8'),
) as { note: string; events: TagEvent[] };

describe('多样本汇总 · 判读演练覆盖矩阵四行', () => {
  it('演练样本按 variantId 汇总成 4 份三元组，各自判读恰覆盖矩阵四行', () => {
    const rows = buildTagReport(SAMPLE.events);
    expect(rows.map((r) => r.variantId)).toEqual(['v-demo-A', 'v-demo-B', 'v-demo-C', 'v-demo-D']);
    expect(rows.map((r) => r.verdictKey)).toEqual(['unseen', 'accurate', 'weak_read', 'usable']);
    expect(SAMPLE.note).toContain('非真实流量');
    expect(SAMPLE.events).toHaveLength(11);
  });

  it('每份汇总都带完整三元组与归一化标量，结论与判读层一致', () => {
    const rows = buildTagReport(SAMPLE.events);
    const b = rows[1]!;
    expect(b).toMatchObject({ viewed: 1, clicked: 2, corrected: 0, viewportMs: 5000, verdict: '确实准' });
    expect(b.dwellMsPerView).toBe(5000);
    expect(b.clicksPerView).toBe(2);
    expect(b.action).toContain('理解够好');
    const c = rows[2]!;
    expect(c.correctionRate).toBe(1);
    expect(c.verdict).toBe('岗位识别偏弱');
    expect(judgeTagTriple(tagFunnel(SAMPLE.events, c.variantId)).read).toContain('修正 1');
  });

  it('多样本互不串味：新增一份变体只多一行，不改动既有三元组', () => {
    const before = buildTagReport(SAMPLE.events);
    const after = buildTagReport([...SAMPLE.events, VIEWED_420]);
    expect(after).toHaveLength(before.length + 1);
    expect(after.filter((r) => r.variantId !== VID)).toEqual(before);
    expect(after.find((r) => r.variantId === VID)).toMatchObject({ viewportMs: 420, viewed: 1 });
  });

  it('无 variantId 不进入任何汇总；空事件集返回空表', () => {
    expect(buildTagReport([])).toEqual([]);
    expect(buildTagReport([{ ...CLICKED, variantId: '' } as TagEvent])).toEqual([]);
  });

  it('CSV 首行口径标注、表头用户语言、行数 = 样本 + 2', () => {
    const rows = buildTagReport(SAMPLE.events);
    const lines = tagReportCsv(rows).split('\n');
    expect(lines[0]).toBe(`# ${REPORT_DISCLAIMER}`);
    expect(lines[1]).toBe(REPORT_COLUMNS.join(','));
    expect(lines).toHaveLength(rows.length + 2);
    expect(tagReportCsv(rows)).toContain('确实准');
    expect(tagReportCsv(rows)).toContain('v-demo-B');
  });

  it('CSV 特殊字符转义：引号与逗号不破坏列结构', () => {
    const rows = buildTagReport([{ ...CLICKED, variantId: 'v,"x' }]);
    expect(tagReportCsv(rows).split('\n')[2]).toContain('"v,""x"');
  });

  it('JSON 汇总带口径标注且可反序列化；无时间戳保证可测性', () => {
    const rows = buildTagReport(SAMPLE.events);
    const parsed = JSON.parse(tagReportJson(rows)) as { disclaimer: string; rows: typeof rows };
    expect(parsed.disclaimer).toBe(REPORT_DISCLAIMER);
    expect(parsed.rows).toEqual(rows);
    expect(tagReportJson(rows)).not.toContain('generatedAt');
  });

  it('导出走可注入下载：文件名 / mime / 口径标注齐全，环境不支持时返回 false 不抛错', () => {
    const rows = buildTagReport(SAMPLE.events);
    const calls: { f: string; t: string; m?: string }[] = [];
    expect(downloadTagReport(rows, (f, t, m) => { calls.push({ f, t, m }); })).toBe(true);
    expect(calls[0]?.f).toBe(REPORT_FILENAME);
    expect(calls[0]?.m).toBe('text/csv');
    expect(calls[0]?.t).toContain(REPORT_DISCLAIMER);
    expect(downloadTagReport(rows, () => { throw new Error('no blob url'); })).toBe(false);
  });

  it('汇总层只读不写：不碰上报通道、判读层与 core', () => {
    const src = readFileSync(srcFile('editor', 'tagReport.ts'), 'utf8');
    expect(src).not.toMatch(/emitTagEvent\(|setTagSink\(|localStorage\./);
    expect(readFileSync(srcFile('editor', 'tagVerdict.ts'), 'utf8')).not.toMatch(/tagReport/);
    for (const f of readdirSync(srcFile('core')).filter((x) => x.endsWith('.ts'))) {
      expect(readFileSync(srcFile('core', f), 'utf8')).not.toMatch(/tagReport|buildTagReport/);
    }
  });
});

describe('多样本汇总 · 看板逐态与自检反例', () => {
  it('看板出现多样本汇总卡片与口径标注，导出按钮点击不打断看板', () => {
    installTagStore();
    const state = loadState();
    const vid = state.activeVariantId ?? '';
    emitTagEvent({ ...VIEWED_420, variantId: vid, viewportMs: 5000 });
    emitTagEvent({ ...CLICKED, variantId: vid });
    const m = mountElement(createElement(Observability, { state }));
    expect(m.container.textContent).toContain('多样本汇总 · 内部走查');
    expect(m.container.textContent).toContain(REPORT_DISCLAIMER);
    expect(m.container.textContent).toContain(vid);
    expect(m.container.querySelectorAll('.table').length).toBeGreaterThanOrEqual(3);
    clickIn(m.container, '.ed-tool-btn');
    expect(/已导出 \d+ 份汇总|当前环境不支持下载/.test(m.container.textContent ?? '')).toBe(true);
    // 零机制词红线只管编辑页用户可见层；这里只扫本轮新增的汇总卡片本身
    const card = m.container.querySelector('.ed-tool-btn')?.closest('.card');
    expect(card).not.toBeNull();
    assertNoJargon(card as HTMLElement, '看板 · 多样本汇总卡片');
  });

  it('自检反例：汇总实现名藏在属性位必判红，用户语言表头不误判', () => {
    expect(() => assertNoJargon(junk('<div data-x="tagReport">多样本汇总</div>'), '汇总反例')).toThrow(/tagReport/);
    expect(findJargon(junk('<th>REPORT_DISCLAIMER</th>'))).toContain('REPORT_DISCLAIMER');
    expect(findJargon(junk('<div>简历 · 被看见 · 点击 · 修正 · 判读 · 建议</div>'))).toEqual([]);
  });

  it('演练脚本样本与设计文档判读矩阵同源可勾', () => {
    const doc = readFileSync(DESIGN_DOC, 'utf8');
    expect(doc).toContain('三指标判读矩阵');
    expect(doc).toContain('低修正 + 零停留');
    const script = readFileSync(resolve(process.cwd(), 'scripts', 'tag-report.ts'), 'utf8');
    expect(script).toContain('buildTagReport');
    expect(script).toContain('VERDICT_ROWS');
    expect(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')).toContain('report:tags');
  });
});

/* ────── 迭代 v5：屏幕大小自适应（宽高综合适配 + 首次自动适配） ────── */

describe('屏幕大小自适应 · 逐态与边界', () => {
  it('默认态在无真实画布尺寸时不自动改缩放；slider 与常量、纸张基准宽度一致', () => {
    const m = mountApp();
    const slider = m.container.querySelector('input[aria-label="预览缩放"]') as HTMLInputElement;
    expect(slider.value).toBe('100');
    expect(slider.min).toBe('50');
    expect(slider.max).toBe('250');
    expect(slider.step).toBe('5');
    expect(m.container.querySelector('.ed-paper-scale .paper-doc')).not.toBeNull();
    assertNoJargon(m.container, '自适应 · 默认态');
  });

  it('自动适配只在画布有真实尺寸时触发一次，且不会覆盖用户手动缩放', () => {
    // 给测试 DOM 注入真实画布尺寸；jsdom 的纸张 scrollHeight 为 0 → 高度约束退化为只按宽度
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 2000 });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 1200 });
    try {
      expect(fitZoom(2000, PAPER_WIDTH_PX, 1200, 900)).toBe(125);
      const auto: number[] = [];
      mountElement(createElement(LivePreview, { ...PREVIEW, zoom: 100, onZoom: (n) => auto.push(n) }));
      expect(auto).toEqual([ZOOM_MAX]); // 宽画布 → 放大到 250%，而不是锁死在 130%
      const manual: number[] = [];
      mountElement(createElement(LivePreview, { ...PREVIEW, zoom: 130, onZoom: (n) => manual.push(n) }));
      expect(manual).toEqual([]);       // 用户手动调过缩放就不接管
    } finally {
      // 移除 shadow getter，恢复 jsdom 原型链上的原始定义
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
    }
    const css = readFileSync(resolve(process.cwd(), 'src', 'styles.css'), 'utf8');
    expect(css).not.toContain('.ed-paper-scale { width: 520px }');
    expect(css).toContain('.ed-paper-scale { width: 560px; }');
  });

  it('打印同源不受缩放影响：打印根没有缩放包裹层', () => {
    const m = mountApp();
    expect(m.container.querySelector('.print-root .paper-doc')).not.toBeNull();
    expect(m.container.querySelector('.print-root .ed-paper-scale')).toBeNull();
    const before = m.container.querySelector('.print-root .paper-doc')?.textContent;
    clickEl([...m.container.querySelectorAll('.ed-tool-btn')].find((b) => b.textContent === '适配屏幕')!);
    expect(m.container.querySelector('.print-root .paper-doc')?.textContent).toBe(before);
    assertNoJargon(m.container, '自适应 · 适配屏幕态');
  });

  it('缩放范围 / 适配屏幕组合后，纸张文字仍与初始一致（压缩入口不冒充）', () => {
    const m = mountApp();
    const t0 = m.container.querySelector('.ed-preview .paper-doc')?.textContent;
    const fit = [...m.container.querySelectorAll('.ed-tool-btn')].find((b) => b.textContent === '适配屏幕')!;
    clickEl(fit);
    const slider = m.container.querySelector('input[aria-label="预览缩放"]') as HTMLInputElement;
    expect(Number(slider.value)).toBeGreaterThanOrEqual(ZOOM_MIN);
    expect(Number(slider.value)).toBeLessThanOrEqual(ZOOM_MAX);
    expect(m.container.querySelector('.ed-preview .paper-doc')?.textContent).toBe(t0);
    expect(m.container.textContent).toContain('约 1 页');
    expect(m.container.textContent).not.toContain('压缩一页');
  });
});
