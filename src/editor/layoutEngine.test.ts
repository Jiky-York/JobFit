// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../App';
import LivePreview from './LivePreview';
import PaperDocument from './PaperDocument';
import { composeContent } from './compose';
import { defaultEditor } from './editorState';
import { MASTER } from '../core/seed';
import {
  DEFAULT_CONTRACT, DEFAULT_LAYOUT_BASELINE, FOLD_LINES, LEVELS, LEVEL_TABLE, LIMITS,
  MM_PER_PX, PREVIEW_MM_PER_PX, OVERPAGE_TOLERANCE,
  applyLevel, availableHeightMm, compress, contentFingerprint, contractForTemplate, initialParams,
  isOverpage, layoutVars, levelStep, measureBlocksFromDom, pageGuideTopPx, paginate, scaledHeight,
  trimSuggestions, type LayoutBlock, type LayoutContract, type LayoutParams,
} from './layoutEngine';
import {
  LAYOUT_KEY, clearLayoutState, emptyLayoutState, loadLayoutState, normalizeLayoutState,
  pushLayoutSnapshot, resetLayoutForTemplate, restoreOriginalLayout, saveLayoutState,
  undoLayoutSnapshot, type LayoutSnapshot,
} from './layoutState';
import { clearPrefs } from './displayPrefs';
import { clearSkillChips } from './skillChips';

const srcFile = (...parts: string[]) => resolve(process.cwd(), 'src', ...parts);
/** 静态隔离只查代码，不查注释：注释里出现机制名是给维护者看的说明，不是依赖 */
const codeOnly = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const C = contractForTemplate('minimal');
const ed = defaultEditor('我的简历');
const CONTENT = composeContent(MASTER, { overrides: {} }, ed);
type PreviewProps = Parameters<typeof LivePreview>[0];
const NOOP = () => {};

function mk(n: number, heightMm = 20, patch: Partial<LayoutBlock> = {}): LayoutBlock[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `b-${i}`, heightMm, kind: 'bullet' as const, section: '工作经历', core: true,
    lines: 2, text: `第 ${i} 条工作内容，原文不改。`, ...patch,
  }));
}
function long(n = 30, heightMm = 20, patch: Partial<LayoutBlock> = {}): LayoutBlock[] { return mk(n, heightMm, patch); }

/** 用户可见层词表，与引擎实现名不同源；属性位也要判红 */
const JARGON = [
  'Fact-Check', '三道闸门', 'NLI', '变体', '主档案', 'diff', 'riskFlag', 'variantId',
  'parseJd', 'editorState', 'composeContent', 'DensityMode', 'tagFunnel', 'tagStore',
  'layoutEngine', 'LayoutParams', 'LayoutContract', 'LayoutBlock', 'LEVEL_TABLE',
  'paginate', 'keepWithNext', 'blockGapPct', 'overflowMm', 'folded', 'layoutId',
  'resume-adapter:layout', 'getBoundingClientRect',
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
afterEach(() => { mounted.splice(0).forEach((m) => m.unmount()); clearLayoutState(); clearPrefs(); clearSkillChips(); });

const PREVIEW: PreviewProps = {
  content: CONTENT, templateId: 'minimal', theme: ed.theme, indents: {}, zoom: 100,
  density: 'normal', onDensity: NOOP, highlightId: null, onZoom: NOOP, onLocate: NOOP, onInlineEdit: NOOP,
  onCompress: NOOP, onUndo: NOOP, onGoTrim: NOOP,
};
/** 让 jsdom 有真实盒子高度：注入 getBoundingClientRect，用完还原；zoomPercent 模拟 CSS 缩放对 rect 的等比放大 */
function withRect(fn: () => void, heightPx = 120, zoomPercent = 100): void {
  const proto = Element.prototype;
  const orig = proto.getBoundingClientRect;
  const h = heightPx * (zoomPercent / 100);
  proto.getBoundingClientRect = function () {
    return { width: 400, height: h, top: 0, left: 0, right: 400, bottom: h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  };
  try { fn(); } finally { proto.getBoundingClientRect = orig; }
}

/* ────── A4 版面预算模型 ────── */
describe('A4 预算模型与模板 contract', () => {
  it('可用内容高度 = 297 − 上边距 − 下边距，页边距降级后变大', () => {
    expect(availableHeightMm(C, initialParams(C))).toBe(261);
    const p = applyLevel(initialParams(C), 2, [], C)!;
    expect(p.marginTopMm).toBe(16);
    expect(availableHeightMm(C, p)).toBe(265);
    const p2 = applyLevel(p, 2, [], C)!;
    expect(p2.marginTopMm).toBe(14);
    expect(availableHeightMm(C, p2)).toBe(269);
    expect(DEFAULT_CONTRACT.pageWidthMm).toBe(210);
    expect(DEFAULT_CONTRACT.pageHeightMm).toBe(297);
  });
  it('2% 容差避免浮点抖动误判', () => {
    expect(OVERPAGE_TOLERANCE).toBe(1.02);
    expect(isOverpage(261 * 1.01, 261)).toBe(false);
    expect(isOverpage(261 * 1.03, 261)).toBe(true);
    expect(isOverpage(261, 261)).toBe(false);
  });
  it('参数来自模板 contract，三个模板基线不同但下限共用', () => {
    expect(contractForTemplate('two-column').margin.left).toBe(14);
    expect(contractForTemplate('classic').headingFontPt).toBe(15);
    expect(contractForTemplate('minimal')).toEqual(DEFAULT_CONTRACT);
    for (const t of ['minimal', 'two-column', 'classic'] as const) {
      const c = contractForTemplate(t);
      expect(c.margin.top).toBeGreaterThanOrEqual(LIMITS.marginMm);
      expect(c.bodyFontPt).toBeGreaterThanOrEqual(LIMITS.bodyFontPt);
    }
  });
  it('mm/px 换算为 96ppi 口径，分页虚线随缩放线性重定位', () => {
    expect(MM_PER_PX).toBeCloseTo(25.4 / 96, 6);
    // 预览纸张是 A4 的缩小版（560px 代表 210mm），虚线必须用预览坐标，不能用打印 96ppi 坐标
    expect(PREVIEW_MM_PER_PX).toBeCloseTo(210 / 560, 6);
    const mm = DEFAULT_CONTRACT.pageHeightMm - DEFAULT_CONTRACT.margin.bottom - DEFAULT_CONTRACT.margin.top;
    expect(pageGuideTopPx(mm, 100)).toBeCloseTo(mm / PREVIEW_MM_PER_PX, 4);
    expect(pageGuideTopPx(mm, 200)).toBeCloseTo(2 * pageGuideTopPx(mm, 100), 4);
    expect(pageGuideTopPx(mm, 100, 38)).toBeCloseTo(38 + mm / PREVIEW_MM_PER_PX, 4);
    expect(pageGuideTopPx(mm, 200, 38)).toBeCloseTo(2 * pageGuideTopPx(mm, 100, 38), 4);
    expect(pageGuideTopPx(-5, 100)).toBe(0);
  });
});

/* ────── L0–L6 降级阶梯 ────── */
describe('L0–L6 降级阶梯 · 逐级重测与下限守护', () => {
  it('从 L0 开始，第一级是收紧区块间距', () => {
    const r = compress(long(20), C);
    expect(r.trace[0]?.level).toBe('L0');
    expect(r.trace[0]?.params.blockGapPct).toBe(80);
    expect(LEVELS).toEqual(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6']);
  });
  it('每级施加后重新测量，一旦 ≤ 可用高度立即停止', () => {
    // 造一个「初始超页、降级几档后刚好进一页」的输入，才有逐级重测轨迹可验
    const r = compress(mk(14, 20), C);
    expect(r.ok).toBe(true);
    expect(r.trace.length).toBeLessThan(LEVEL_TABLE.L0.length + LEVEL_TABLE.L1.length);
    expect(r.pages).toBe(1);
    expect(r.trace.at(-1)?.totalMm).toBeLessThanOrEqual(availableHeightMm(C, r.params));
  });
  it('下限守住：字号 ≥9pt、行距 ≥1.2、页边距 ≥12mm、间距 ≥65%', () => {
    const r = compress(long(80, 40), C);
    for (const s of r.trace) {
      expect(s.params.bodyFontPt).toBeGreaterThanOrEqual(LIMITS.bodyFontPt);
      expect(s.params.lineHeight).toBeGreaterThanOrEqual(LIMITS.lineHeight);
      expect(s.params.marginTopMm).toBeGreaterThanOrEqual(LIMITS.marginMm);
      expect(s.params.marginBottomMm).toBeGreaterThanOrEqual(LIMITS.marginMm);
      expect(s.params.blockGapPct).toBeGreaterThanOrEqual(LIMITS.blockGapPct);
      expect(s.params.headingStep).toBeGreaterThanOrEqual(LIMITS.headingStep);
    }
    expect(levelStep(r.params, 3, C)).toBe(2);
  });
  it('每级到下限才进入下一级；L5 只施加一次', () => {
    let p: LayoutParams = initialParams(C);
    const blocks = long(60, 40);
    expect(applyLevel(p, 0, blocks, C)!.blockGapPct).toBe(80);
    p = applyLevel(p, 0, blocks, C)!; p = applyLevel(p, 0, blocks, C)!;
    expect(applyLevel(p, 0, blocks, C)).toBeNull();
    expect(applyLevel({ ...p, wrapOptimize: true }, 5, blocks, C)).toBeNull();
  });
  it('可以从已有档位继续压缩（后续编辑又超页时重新压缩）', () => {
    // first 必须停在中间档位，才看得出「从已有档位继续往下压」
    const first = compress(long(14), C);
    expect(first.params.level).toBeLessThan(5);
    const second = compress(long(60, 40), C, first.params);
    expect(second.params.level).toBeGreaterThanOrEqual(first.params.level);
    expect(second.trace[0]?.params.level).toBeGreaterThanOrEqual(first.params.level);
  });
  it('渲染出口单调收紧：基线 11.5px 只降不升，且守住可读下限', () => {
    const r = compress(long(80, 40), C);
    const vars = layoutVars(r.params, C);
    const B = DEFAULT_LAYOUT_BASELINE;
    // 压缩不得把字放大：10.5pt 曾被当成 14px，反而比 11.5px 基线更大（浏览器实测缺陷）
    expect(parseFloat(vars['--doc-font']!)).toBeLessThanOrEqual(B.fontSize);
    expect(parseFloat(vars['--doc-font']!)).toBeGreaterThanOrEqual(B.fontSize * LIMITS.bodyFontPt / C.bodyFontPt);
    expect(Number(vars['--doc-leading'])).toBeLessThanOrEqual(B.lineHeight);
    expect(Number(vars['--doc-leading'])).toBeGreaterThanOrEqual(1.2);
    expect(parseFloat(vars['--doc-gap']!)).toBeLessThanOrEqual(B.gap);
    expect(parseFloat(vars['--doc-pad-y']!)).toBeLessThanOrEqual(B.padY);
    expect(parseFloat(vars['--doc-pad-y']!)).toBeGreaterThan(0);
    expect(parseFloat(vars['--doc-heading']!)).toBeLessThanOrEqual(B.headingFontPx!);
    // 显示密度是另一套基线，降级比例必须乘在它上面，而不是覆盖成 normal 基线
    const compact = layoutVars(r.params, C, { ...B, fontSize: 10.5, gap: 3, lineHeight: 1.45, padY: 26 });
    expect(parseFloat(compact['--doc-font']!)).toBeLessThanOrEqual(10.5);
    expect(parseFloat(compact['--doc-gap']!)).toBeLessThanOrEqual(3);
    // 原始档位 = 基线本身，不得有任何偏移
    expect(layoutVars(initialParams(C), C)).toEqual(layoutVars(initialParams(C), C, B));
    expect(parseFloat(layoutVars(initialParams(C), C)['--doc-font']!)).toBe(B.fontSize);
  });
});

/* ────── 不可拆内容与贪心装箱 ────── */
describe('不可拆内容保护 · 贪心装箱', () => {
  it('块高度序列 → 分页结果可单测，每个块只出现一次且不跨页断裂', () => {
    const blocks = long(20, 30);
    const r = paginate(blocks, availableHeightMm(C, initialParams(C)), initialParams(C), C);
    const ids = r.pages.flatMap((pg) => pg.blockIds);
    expect(ids).toEqual(blocks.map((b) => b.id));
    expect(r.pages.length).toBeGreaterThan(1);
    expect(r.breaksMm).toHaveLength(r.pages.length - 1);
    expect(r.pages.every((pg) => pg.usedMm <= availableHeightMm(C, initialParams(C)) + 1)).toBe(true);
    // 多条虚线位置必须各不相同，不能都指向第一页边界
    expect(new Set(r.breaksMm).size).toBe(r.breaksMm.length);
    expect(r.breaksMm[1]!).toBeGreaterThan(r.breaksMm[0]!);
  });
  it('keep-with-next：标题与其首行同页', () => {
    const head = { id: 'h', heightMm: 12, kind: 'heading' as const, keepWithNext: true, core: true, text: '小标题' };
    const first = { id: 'f', heightMm: 20, kind: 'bullet' as const, core: true, text: '首行' };
    const blocks = [...long(10, 30), head, first, ...long(5, 30)];
    const r = paginate(blocks, 120, initialParams(C), C);
    const pg = r.pages.find((x) => x.blockIds.includes('h'))!;
    expect(pg.blockIds).toContain('f');
  });
  it('图片 / 表格行 / 证照 / 二维码整块换页，允许上页留白', () => {
    const blocks: LayoutBlock[] = [
      { id: 'a', heightMm: 90, kind: 'bullet', core: true, text: 'A' },
      { id: 'img', heightMm: 110, kind: 'image', text: '图' },
      { id: 'tiny', heightMm: 10, kind: 'bullet', core: true, text: '小' },
    ];
    const r = paginate(blocks, 120, initialParams(C), C);
    const imgPage = r.pages.find((pg) => pg.blockIds.includes('img'))!;
    expect(imgPage.blockIds).toEqual(['img']);
    expect(r.pages[0]!.usedMm).toBeLessThan(120); // 上页留白优于断行
  });
  it('scaledHeight 随档位变小但不为负，折叠只作用于非核心且封顶 N 行', () => {
    const b: LayoutBlock = { id: 'x', heightMm: 200, kind: 'bullet', section: '兴趣爱好', lines: 20, text: '长文本' };
    const p = initialParams(C);
    expect(scaledHeight(b, p, C)).toBe(200);
    const folded = { ...p, folded: ['兴趣爱好'], bodyFontPt: 10 };
    expect(scaledHeight(b, folded, C)).toBeCloseTo(C.lineMm * (10 / C.bodyFontPt) * FOLD_LINES, 4);
    expect(scaledHeight({ ...b, core: true }, folded, C)).toBeGreaterThan(100);
  });
  it('核心模块永不折叠：只走 L0–L5', () => {
    const blocks: LayoutBlock[] = [
      ...long(30, 30, { section: '工作经历', core: true }),
      ...long(10, 30, { section: '兴趣爱好', core: false }),
    ];
    const r = compress(blocks, C);
    for (const f of r.folded) {
      expect(f).not.toMatch(/基本信息|教育|工作|项目|技能/);
      expect(f).toBe('兴趣爱好');
    }
  });
});

/* ────── 只读不改 / 折叠提示 / 诚实兜底 ────── */
describe('只读不改用户数据 · 折叠提示 · 压不动兜底', () => {
  it('压缩前后原文逐字一致，且输入块数组未被改写', () => {
    const blocks = long(40, 30);
    const before = JSON.stringify(blocks);
    const fp = contentFingerprint(blocks);
    const r = compress(blocks, C);
    expect(r.fingerprint).toBe(fp);
    expect(JSON.stringify(blocks)).toBe(before);
    expect(r.ok).toBe(false); // 极端超页时也不裁切
    expect(r.params.folded.length ? 'folded' : 'plain').toBeTruthy();
  });
  it('L6 折叠非核心模块显式返回模块名，可提示可展开', () => {
    const blocks = [...long(18, 20, { section: '工作经历', core: true }), ...long(8, 40, { section: '自我评价', core: false })];
    const r = compress(blocks, C);
    expect(r.folded).toContain('自我评价');
    expect(r.params.level).toBeGreaterThanOrEqual(0);
  });
  it('压到最低档仍超页 → 超出约 N 行 + 删减建议，绝不裁切', () => {
    const blocks = long(80, 60, { core: true });
    const r = compress(blocks, C);
    expect(r.ok).toBe(false);
    expect(r.pages).toBeGreaterThan(1);
    expect(r.overflowLines).toBeGreaterThan(0);
    expect(r.suggestions.length).toBeGreaterThan(0);
    expect(r.fingerprint).toBe(contentFingerprint(blocks));
    const s = trimSuggestions(blocks);
    expect(s.ids.length).toBeGreaterThan(0);
    expect(s.labels.length).toBe(s.ids.length);
  });
  it('同源渲染：加不加版面档位，纸张文字与条目数完全一致', () => {
    const r = compress(long(30, 30), C);
    const a = mountEl(createElement(PaperDocument, { content: CONTENT, templateId: 'minimal', theme: ed.theme }));
    const text = a.container.textContent, n = a.container.querySelectorAll('.paper-bullet').length;
    a.unmount();
    const b = mountEl(createElement(PaperDocument, { content: CONTENT, templateId: 'minimal', theme: ed.theme, layout: r.params }));
    expect(b.container.textContent).toBe(text);
    expect(b.container.querySelectorAll('.paper-bullet').length).toBe(n);
    expect(b.container.querySelector('.paper-doc')?.getAttribute('style')).toContain('--doc-font');
  });
  it('折叠态只加呈现 class，原文仍在 DOM', () => {
    const title = CONTENT.sections[CONTENT.sections.length - 1]!.title;
    const p = { ...initialParams(C), folded: [title] };
    const m = mountEl(createElement(PaperDocument, { content: CONTENT, templateId: 'minimal', theme: ed.theme, layout: p }));
    expect(m.container.querySelector('.paper-section.paper-folded')).not.toBeNull();
    expect(m.container.textContent).toContain(CONTENT.sections[CONTENT.sections.length - 1]!.bullets[0]!.text);
  });
});

/* ────── 可逆快照与 Ctrl+Z ────── */
describe('可逆 · 版面参数快照', () => {
  const snap = (patch: Partial<LayoutSnapshot> = {}): LayoutSnapshot => ({
    params: { ...initialParams(C), level: 0, blockGapPct: 80 }, templateId: 'minimal', foldedNames: [], at: '2026-12-15T10:00:00Z', ...patch,
  });
  it('push → undo → 恢复原始排版；独立 key 刷新不丢', () => {
    let s = emptyLayoutState();
    s = pushLayoutSnapshot(s, snap());
    expect(s.current?.params.blockGapPct).toBe(80);
    saveLayoutState(s);
    expect(localStorage.getItem(LAYOUT_KEY)).toContain('blockGapPct');
    expect(loadLayoutState().current?.params.blockGapPct).toBe(80);
    s = undoLayoutSnapshot(s);
    expect(s.current).toBeNull();
    expect(restoreOriginalLayout()).toEqual(emptyLayoutState());
    clearLayoutState();
    expect(loadLayoutState()).toEqual(emptyLayoutState());
  });
  it('模板切换按模板重置压缩参数，保留历史且真的撤得回来', () => {
    const s = resetLayoutForTemplate(pushLayoutSnapshot(emptyLayoutState(), snap()));
    expect(s.current).toBeNull();
    expect(s.stack.length).toBeGreaterThan(0);
    // 浏览器实测：历史留在栈里但 current 为空时 Ctrl+Z 曾被挡住，等于「保留历史」是空话
    const back = undoLayoutSnapshot(s);
    expect(back.current?.params.blockGapPct).toBe(80);
    expect(back.stack).toHaveLength(0);
    expect(undoLayoutSnapshot(emptyLayoutState())).toEqual(emptyLayoutState());
    expect(readFileSync(srcFile('App.tsx'), 'utf8')).toMatch(/if \(!layout\.current && !layout\.stack\.length\) return;/);
  });
  it('脏存档不会把页面带崩', () => {
    expect(normalizeLayoutState({ stack: [null, {}], current: { params: { blockGapPct: 65, lineHeight: 1.25 } } })).toEqual(emptyLayoutState());
    expect(normalizeLayoutState({ current: snap(), stack: [] }).current?.templateId).toBe('minimal');
  });
  it('Ctrl+Z 撤销压缩；输入框内不抢原生撤销', () => {
    saveLayoutState(pushLayoutSnapshot(emptyLayoutState(), snap()));
    const m = mountEl(createElement(App));
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); });
    expect(m.container.textContent).toContain('已撤销压缩，恢复原始排版');
    m.unmount();
    saveLayoutState(pushLayoutSnapshot(emptyLayoutState(), snap()));
    const m2 = mountEl(createElement(App));
    const input = m2.container.querySelector('input');
    act(() => { input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); });
    expect(m2.container.textContent).not.toContain('已撤销压缩');
  });
});

/* ────── DOM 估算 / 逐态零机制词 ────── */
describe('DOM 估算与逐态零机制词', () => {
  it('无真实尺寸返回空数组；有尺寸时产出块且保留原文', () => {
    expect(measureBlocksFromDom(null)).toEqual([]);
    const m = mountEl(createElement(PaperDocument, { content: CONTENT, templateId: 'minimal', theme: ed.theme }));
    withRect(() => {
      const blocks = measureBlocksFromDom(m.container.querySelector('.paper-doc'));
      expect(blocks.length).toBeGreaterThan(0);
      expect(blocks.some((b) => b.kind === 'heading')).toBe(true);
      expect(blocks.every((b) => b.heightMm > 0)).toBe(true);
      expect(contentFingerprint(blocks)).toContain('工作');
    }, 90);
  });
  it('原子块不重复计数：标题数 = 模块数，id 唯一；缩放还原后高度一致', () => {
    const m = mountEl(createElement(PaperDocument, { content: CONTENT, templateId: 'minimal', theme: ed.theme }));
    withRect(() => {
      const root = m.container.querySelector('.paper-doc');
      const at100 = measureBlocksFromDom(root, 100);
      expect(at100.filter((b) => b.kind === 'heading')).toHaveLength(CONTENT.sections.length);
      expect(new Set(at100.map((b) => b.id)).size).toBe(at100.length);
      // 真实浏览器在 200% 时 rect 等比放大；还原后必须得到完全相同的物理高度
      withRect(() => {
        const at200 = measureBlocksFromDom(root, 200);
        expect(at200.map((b) => b.heightMm)).toEqual(at100.map((b) => b.heightMm));
        expect(paginate(at200, availableHeightMm(C, initialParams(C)), initialParams(C), C).pages.length)
          .toBe(paginate(at100, availableHeightMm(C, initialParams(C)), initialParams(C), C).pages.length);
      }, 120, 200);
    }, 120);
  });
  it('同一份简历缩放 100%→200% 页数不变，虚线仍随缩放移动', () => {
    const at = (zoom: number) => {
      let badge = '', top = '';
      withRect(() => {
        const m = mountEl(createElement(LivePreview, { ...PREVIEW, zoom }));
        badge = m.container.querySelector('.ed-page-badge')?.textContent ?? '';
        top = (m.container.querySelector('.ed-page-guide') as HTMLElement | null)?.style.top ?? '';
        assertNoJargon(m.container, `缩放 ${zoom}% 态`);
        m.unmount();
      }, 60, zoom);
      return { badge, top };
    };
    const a = at(100), b = at(200);
    expect(a.badge).toMatch(/第\d+页/);
    expect(b.badge).toBe(a.badge);
    expect(b.top).not.toBe(a.top);
  });
  it('≤1 页不渲染压缩入口与分页虚线', () => {
    const m = mountEl(createElement(LivePreview, PREVIEW));
    expect(m.container.textContent).not.toContain('压缩一页');
    expect(m.container.querySelector('.ed-page-guide')).toBeNull();
    expect(m.container.querySelector('.ed-page-badge')).toBeNull();
    assertNoJargon(m.container, '≤1页态');
  });
  it('超页态：橙色徽标 + 压缩入口 + 分页虚线随缩放重定位 + 压缩中', () => {
    withRect(() => {
      const m = mountEl(createElement(LivePreview, PREVIEW));
      expect(m.container.querySelector('.ed-page-badge')?.textContent).toMatch(/第\d+页/);
      expect(m.container.querySelector('.ed-page-guide')).not.toBeNull();
      expect(m.container.textContent).toContain('第1页结束');
      const top100 = (m.container.querySelector('.ed-page-guide') as HTMLElement).style.top;
      assertNoJargon(m.container, '超页态');
      m.unmount();
      const m2 = mountEl(createElement(LivePreview, { ...PREVIEW, zoom: 200 }));
      const top200 = (m2.container.querySelector('.ed-page-guide') as HTMLElement).style.top;
      expect(top200).not.toBe(top100);
      const btn = [...m2.container.querySelectorAll('.ed-tool-btn')].find((b) => b.textContent === '压缩一页')!;
      act(() => { (btn as HTMLElement).click(); });
      expect(m2.container.textContent).toContain('重排中…');
      assertNoJargon(m2.container, '重排中态');
    }, 120);
  });
  it('已压缩态 / 折叠提示 / 兜底提示逐态零机制词', () => {
    const p = { ...initialParams(C), level: 3, bodyFontPt: 10, lineHeight: 1.35 };
    const states: [PreviewProps, string][] = [
      [{ ...PREVIEW, layout: p, compressed: true }, '已压缩态'],
      [{ ...PREVIEW, layout: { ...p, folded: ['兴趣爱好'] }, compressed: true, foldedNames: ['兴趣爱好'] }, '折叠提示态'],
      [{ ...PREVIEW, layout: p, compressed: true, overflow: { lines: 8, labels: ['自我评价 · 较长的一条'] } }, '兜底提示态'],
    ];
    for (const [props, scope] of states) {
      const m = mountEl(createElement(LivePreview, props));
      assertNoJargon(m.container, scope);
      m.unmount();
    }
    const m = mountEl(createElement(LivePreview, { ...PREVIEW, layout: p, compressed: true, foldedNames: ['兴趣爱好'] }));
    expect(m.container.textContent).toContain('已折叠：兴趣爱好');
    expect(m.container.textContent).toContain('撤销压缩 · 恢复原始排版');
    const n = mountEl(createElement(LivePreview, { ...PREVIEW, overflow: { lines: 8, labels: ['自我评价 · 较长的一条'] } }));
    expect(n.container.textContent).toContain('已压缩到极限，仍超出约 8 行');
    expect(n.container.textContent).toContain('内容没有裁切');
    expect(n.container.textContent).toContain('去删减');
  });
});

/* ────── 给测试写测试 / 隔离 ────── */
describe('给测试写测试 · 自检反例与静态隔离', () => {
  it('后台词藏在 title / aria-label / data-* 属性位也必判红', () => {
    expect(findJargon(junk('<button title="layoutEngine" data-x="LEVEL_TABLE">压缩一页</button>')))
      .toEqual(expect.arrayContaining(['layoutEngine', 'LEVEL_TABLE']));
    expect(() => assertNoJargon(junk('<div aria-label="blockGapPct">第1页结束</div>'), '属性反例')).toThrow(/blockGapPct/);
    expect(junk('<div aria-label="blockGapPct">第1页结束</div>').textContent).not.toContain('blockGapPct');
  });
  it('用户语言与样式钩子不误判', () => {
    expect(findJargon(junk('<div class="ed-page-guide"><span>第1页结束</span></div>'))).toEqual([]);
    expect(findJargon(junk('<div>已压缩 · 第1/1页 · 重排中… · 撤销压缩 · 约 1 页 · 估算，以导出为准</div>'))).toEqual([]);
  });
  it('变异自检：把「内容没有裁切」改成机制词必判红，说明断言不是摆设', () => {
    const mutant = junk('<div class="ed-compress-note">已压到 paginate 的 overflowMm 上限</div>');
    expect(findJargon(mutant)).toEqual(expect.arrayContaining(['paginate', 'overflowMm']));
    expect(() => assertNoJargon(mutant, '变异体')).toThrow(/paginate/);
  });
  it('引擎不用 CSS 冒充：不含 transform:scale / zoom / 全局 line-height 缩放，也不 import React 或核心层', () => {
    const src = codeOnly(readFileSync(srcFile('editor', 'layoutEngine.ts'), 'utf8'));
    expect(src).not.toMatch(/transform\s*:\s*scale|\bzoom\b|React|createElement/);
    expect(src).not.toMatch(/from ['"]\.\.\/core\/(factcheck|ai|analytics|quota|diff|store)/);
    const state = codeOnly(readFileSync(srcFile('editor', 'layoutState.ts'), 'utf8'));
    expect(state).not.toMatch(/composeContent|applyOverride|Variant\.diff/);
    const css = readFileSync(srcFile('styles.css'), 'utf8');
    expect(css).toContain('.ed-page-guide');
    expect(css).toContain('.paper-section.paper-folded');
  });
  it('版面档位与内容层分离：不改 composeContent 产物', () => {
    const before = JSON.stringify(CONTENT);
    compress(long(60, 40), C);
    expect(JSON.stringify(composeContent(MASTER, { overrides: {} }, ed))).toBe(before);
    expect(readFileSync(srcFile('editor', 'compose.ts'), 'utf8')).not.toMatch(/layoutEngine|LayoutParams/);
  });
});
