/**
 * 「压缩一页」排版重排引擎（纯函数层）。
 *
 * 铁律：不是 CSS 硬缩，而是按 A4 单页预算逐级降级、保护不可拆内容、
 * 压不动就诚实告知；分页装箱与界面渲染完全分离，可单测。
 * 只读不改用户文字：blocks[].text 全程不参与写入，只用于内容零删减比对。
 */
import type { TemplateId } from '../core/types';

export const MM_PER_PX = 25.4 / 96;   // 打印侧 96ppi 口径，最终以导出 PDF 实测为准
/**
 * 预览纸张是 A4 的等比缩小版：560 CSS px 代表 210mm。
 * 因此 DOM 上 1 CSS px（100% 缩放时）= 0.375mm，而不是 96ppi 的 0.2646mm。
 * 先把 DOM px 还原成「打印 px」再乘 MM_PER_PX，结果等价于乘 PREVIEW_MM_PER_PX。
 */
export const PREVIEW_WIDTH_PX = 560;
export const PREVIEW_MM_PER_PX = 210 / PREVIEW_WIDTH_PX;
export const OVERPAGE_TOLERANCE = 1.02;
export const FOLD_LINES = 3;

/** 版式预算参数来自模板 contract；引擎只做降级施加，不另立一套样式源 */
export interface LayoutContract {
  pageWidthMm: number;
  pageHeightMm: number;
  margin: { top: number; bottom: number; left: number; right: number };
  bodyFontPt: number;
  headingFontPt: number;
  blockGapPct: number;
  lineHeight: number;
  /** 估算用的单行高度（mm） */
  lineMm: number;
}
export const DEFAULT_CONTRACT: LayoutContract = {
  pageWidthMm: 210, pageHeightMm: 297,
  margin: { top: 18, bottom: 18, left: 16, right: 16 },
  bodyFontPt: 10.5, headingFontPt: 14,
  blockGapPct: 100, lineHeight: 1.5, lineMm: 5.2,
};
/** 模板只微调版式基线，降级下限与阶梯对所有模板一致 */
export function contractForTemplate(t: TemplateId): LayoutContract {
  if (t === 'two-column') return { ...DEFAULT_CONTRACT, margin: { ...DEFAULT_CONTRACT.margin, left: 14, right: 14 }, lineMm: 5.0 };
  if (t === 'classic') return { ...DEFAULT_CONTRACT, headingFontPt: 15, blockGapPct: 100, lineMm: 5.4 };
  return { ...DEFAULT_CONTRACT };
}

/** 降级下限：字号 ≥9pt、行距 ≥1.2、上下页边距 ≥12mm */
export const LIMITS = {
  blockGapPct: 65, lineHeight: 1.2, marginMm: 12, bodyFontPt: 9, headingStep: -1,
} as const;

/** 每级档位表：从最不影响可读性开始，逐级加深 */
export const LEVEL_TABLE = {
  L0: [100, 80, 65],             // 区块间距
  L1: [1.5, 1.35, 1.25],         // 条目间距 / 行距
  L2: [18, 16, 14],              // 上下页边距 mm
  L3: [10.5, 10, 9.5],           // 正文字号 pt
  L4: [0, -1],                   // 标题字号档
  L5: [false, true],             // 文本自动换行优化
  L6: [0, 1],                    // 折叠非核心模块
} as const;
export const LEVELS = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6'] as const;
export type Level = (typeof LEVELS)[number];

export interface LayoutParams {
  blockGapPct: number;
  lineHeight: number;
  marginTopMm: number;
  marginBottomMm: number;
  bodyFontPt: number;
  headingStep: number;
  wrapOptimize: boolean;
  /** 被折叠的非核心模块 section id；只影响呈现，不删原文 */
  folded: string[];
  /** 已施加到的最高级别：-1 = 原始排版 */
  level: number;
}
export function initialParams(c: LayoutContract): LayoutParams {
  return {
    blockGapPct: c.blockGapPct, lineHeight: c.lineHeight,
    marginTopMm: c.margin.top, marginBottomMm: c.margin.bottom,
    bodyFontPt: c.bodyFontPt, headingStep: 0, wrapOptimize: false, folded: [], level: -1,
  };
}

export type BlockKind = 'heading' | 'bullet' | 'image' | 'table-row' | 'certificate' | 'qr';
/** 不可拆块：图片 / 表格行 / 条目头+首行 / 证照 / 二维码，一律整块换页，绝不跨页断裂 */
export interface LayoutBlock {
  id: string;
  heightMm: number;
  kind: BlockKind;
  /** 条目标题与其首行、小标题与正文首行必须同页 */
  keepWithNext?: boolean;
  /** 核心模块永不折叠 */
  core?: boolean;
  section?: string;
  lines?: number;
  /** 只读：用于内容零删减比对，引擎绝不写入 */
  text?: string;
}
export interface LayoutPage { blockIds: string[]; usedMm: number }
export interface PageResult { pages: LayoutPage[]; breaksMm: number[]; overflowMm: number }

export function availableHeightMm(c: LayoutContract, p: LayoutParams): number {
  return Math.max(0, c.pageHeightMm - p.marginTopMm - p.marginBottomMm);
}
/** 2% 容差避免浮点抖动误判 */
export function isOverpage(totalMm: number, availMm: number): boolean {
  return totalMm > availMm * OVERPAGE_TOLERANCE;
}
export function contentFingerprint(blocks: readonly LayoutBlock[]): string {
  return blocks.map((b) => b.text ?? '').join('\u0001');
}

/** 每级施加后重新测量：按当前档位重算每个块的高度（估算，不改文字） */
export function scaledHeight(block: LayoutBlock, p: LayoutParams, c: LayoutContract): number {
  const fontRatio = p.bodyFontPt / c.bodyFontPt;
  const lineRatio = p.lineHeight / c.lineHeight;
  let h = block.heightMm * fontRatio * lineRatio;
  if (block.kind === 'heading') h *= p.blockGapPct / c.blockGapPct;
  if (p.wrapOptimize && (block.lines ?? 1) > 2) h *= 0.94; // 避头尾 / 连字符减少孤行
  if (block.section && p.folded.includes(block.section) && block.core !== true) {
    const lineMm = c.lineMm * fontRatio * lineRatio;
    h = Math.min(h, lineMm * FOLD_LINES);
  }
  return Math.max(0, h);
}

/**
 * 贪心装箱：按序把不可拆块装入当前页剩余高度，装不下就整块换页。
 * keepWithNext 与下一块绑成一组同装；块间可压缩间距用当前档位。
 */
export function paginate(blocks: readonly LayoutBlock[], availMm: number, p: LayoutParams, c: LayoutContract): PageResult {
  const height = (b: LayoutBlock) => scaledHeight(b, p, c);
  const gapMm = c.lineMm * (p.blockGapPct / c.blockGapPct) * 0.4;
  const pages: LayoutPage[] = [{ blockIds: [], usedMm: 0 }];
  let idx = 0;
  while (idx < blocks.length) {
    const group: LayoutBlock[] = [];
    let j = idx;
    // keep-with-next 连成不可拆组
    while (j < blocks.length) {
      group.push(blocks[j]!);
      if (!blocks[j]!.keepWithNext || j + 1 >= blocks.length) break;
      j++;
    }
    const h = group.reduce((s, b) => s + height(b), 0) + Math.max(0, group.length - 1) * gapMm
      + (pages[pages.length - 1]!.blockIds.length ? gapMm : 0);
    const cur = pages[pages.length - 1]!;
    if (cur.blockIds.length && cur.usedMm + h > availMm) {
      pages.push({ blockIds: group.map((b) => b.id), usedMm: h });
    } else {
      for (const b of group) cur.blockIds.push(b.id);
      cur.usedMm += h;
    }
    idx = j + 1;
  }
  // 分页边界用「内容区坐标」：第 i 条虚线位于内容起点往下 (i+1)·可用高度处。
  // 与页面顶边距无关，随可用高度（页边距降级）变化；多页时每条虚线位置各不相同。
  const breaksMm = pages.slice(0, -1).map((_, i) => availMm * (i + 1));
  const last = pages[pages.length - 1]!;
  return { pages, breaksMm, overflowMm: Math.max(0, last.usedMm - availMm) };
}

/** 取某级的当前档位索引（未施加过为 -1） */
export function levelStep(p: LayoutParams, level: number, c: LayoutContract): number {
  switch (level) {
    case 0: return LEVEL_TABLE.L0.indexOf(p.blockGapPct as 100 | 80 | 65);
    case 1: return LEVEL_TABLE.L1.indexOf(p.lineHeight as 1.5 | 1.35 | 1.25);
    case 2: return LEVEL_TABLE.L2.indexOf(p.marginTopMm as 18 | 16 | 14);
    case 3: return LEVEL_TABLE.L3.indexOf(p.bodyFontPt as 10.5 | 10 | 9.5);
    case 4: return LEVEL_TABLE.L4.indexOf(p.headingStep as 0 | -1);
    case 5: return p.wrapOptimize ? 1 : 0;
    case 6: return p.folded.length ? 1 : 0;
    default: return -1;
  }
}
/** 施加某级的下一档；守住下限，到下限返回 null 让调用方进入下一级 */
export function applyLevel(p: LayoutParams, level: number, blocks: readonly LayoutBlock[], c: LayoutContract): LayoutParams | null {
  const clamp = (v: number, min: number) => Math.max(min, v);
  switch (level) {
    case 0: {
      const i = levelStep(p, level, c) + 1;
      const v = LEVEL_TABLE.L0[i]; if (v === undefined) return null;
      return { ...p, blockGapPct: clamp(v, LIMITS.blockGapPct), level: Math.max(p.level, level) };
    }
    case 1: {
      const i = levelStep(p, level, c) + 1;
      const v = LEVEL_TABLE.L1[i]; if (v === undefined) return null;
      return { ...p, lineHeight: clamp(v, LIMITS.lineHeight), level: Math.max(p.level, level) };
    }
    case 2: {
      const i = levelStep(p, level, c) + 1;
      const v = LEVEL_TABLE.L2[i]; if (v === undefined) return null;
      return { ...p, marginTopMm: clamp(v, LIMITS.marginMm), marginBottomMm: clamp(v, LIMITS.marginMm), level: Math.max(p.level, level) };
    }
    case 3: {
      const i = levelStep(p, level, c) + 1;
      const v = LEVEL_TABLE.L3[i]; if (v === undefined) return null;
      return { ...p, bodyFontPt: clamp(v, LIMITS.bodyFontPt), level: Math.max(p.level, level) };
    }
    case 4: {
      const i = levelStep(p, level, c) + 1;
      const v = LEVEL_TABLE.L4[i]; if (v === undefined) return null;
      return { ...p, headingStep: Math.max(LIMITS.headingStep, v), level: Math.max(p.level, level) };
    }
    case 5:
      if (p.wrapOptimize) return null;
      return { ...p, wrapOptimize: true, level: Math.max(p.level, level) };
    case 6: {
      if (p.folded.length) return null;
      const nonCore = [...new Set(blocks.filter((b) => b.core !== true && b.section).map((b) => b.section!))];
      if (!nonCore.length) return null;
      return { ...p, folded: nonCore, level: Math.max(p.level, level) };
    }
    default: return null;
  }
}

export interface LevelTrace { level: Level; params: LayoutParams; pages: number; totalMm: number }
export interface CompressResult {
  ok: boolean;
  params: LayoutParams;
  pages: number;
  trace: LevelTrace[];
  folded: string[];
  /** 压到最低档仍超页时，仍需删减的行数 */
  overflowLines: number;
  suggestions: string[];
  /** 原文逐字指纹，压缩前后必须一致 */
  fingerprint: string;
  /** 压缩后的分页结果，用于分页虚线定位 */
  pageResult: PageResult;
}

/** 给「去删减」用的建议：最长条目 + 可折叠模块，按用户语言列名字 */
export function trimSuggestions(blocks: readonly LayoutBlock[]): { ids: string[]; labels: string[] } {
  const sorted = [...blocks].sort((a, b) => b.heightMm - a.heightMm).slice(0, 3);
  const ids = sorted.map((b) => b.id);
  const labels = sorted.map((b) => b.section ? `${b.section} · 较长的一条` : '较长的一条');
  return { ids, labels };
}

/**
 * 降级主循环：逐级施加、每级施加后重新测量，一旦 ≤ 可用高度立即停止。
 * 走完 L0–L6 仍超页 → ok:false + 诚实兜底，绝不裁切内容。
 */
export function compress(blocks: readonly LayoutBlock[], c: LayoutContract, start?: LayoutParams): CompressResult {
  let p = start ? { ...start, folded: [...start.folded] } : initialParams(c);
  const trace: LevelTrace[] = [];
  const measure = (params: LayoutParams) => {
    const total = blocks.reduce((s, b) => s + scaledHeight(b, params, c), 0);
    const r = paginate(blocks, availableHeightMm(c, params), params, c);
    return { total, r };
  };
  const finish = (ok: boolean, last: { total: number; r: PageResult }): CompressResult => {
    const lineMm = c.lineMm * (p.bodyFontPt / c.bodyFontPt) * (p.lineHeight / c.lineHeight);
    const overflowMm = Math.max(0, last.total - availableHeightMm(c, p));
    const s = trimSuggestions(blocks);
    return {
      ok, params: p, pages: last.r.pages.length, trace, folded: [...p.folded],
      overflowLines: ok ? 0 : Math.ceil(overflowMm / Math.max(0.1, lineMm)),
      suggestions: ok ? [] : s.labels,
      fingerprint: contentFingerprint(blocks), pageResult: last.r,
    };
  };
  let last = measure(p);
  if (last.r.pages.length <= 1 && !isOverpage(last.total, availableHeightMm(c, p))) return finish(true, last);

  for (let lv = 0; lv < LEVELS.length; lv++) {
    // 每级内可有多档；每施加一档就重新测量
    for (let guard = 0; guard < 4; guard++) {
      const next = applyLevel(p, lv, blocks, c);
      if (!next) break;
      p = next;
      last = measure(p);
      trace.push({ level: LEVELS[lv]!, params: { ...p, folded: [...p.folded] }, pages: last.r.pages.length, totalMm: last.total });
      if (last.r.pages.length <= 1 && !isOverpage(last.total, availableHeightMm(c, p))) return finish(true, last);
    }
  }
  return finish(false, last);
}

/**
 * 前端 DOM 估算：getBoundingClientRect → mm；无真实尺寸返回空数组（页数按 1 处理）。
 * 两个必须消除的偏差：
 *  1) 预览的 CSS 缩放会把 rect 一起放大 → 先按 zoomPercent 还原到 100% 的 CSS px；
 *  2) 纸张是缩小版 → 用 PREVIEW_MM_PER_PX 换算，而不是 96ppi 的 MM_PER_PX。
 * 只取「原子块」（标题 / 条目 / 表头 / 图片等），不再把 .paper-section 容器与它的子条目一起算，避免重复计数。
 */
export function measureBlocksFromDom(root: Element | null, zoomPercent = 100): LayoutBlock[] {
  if (!root) return [];
  const scale = Math.max(1, zoomPercent) / 100;
  const nodes = [...root.querySelectorAll('.paper-section > h2, .paper-letter > h2, .paper-bullet, .paper-header, .paper-cover, .paper-letter-box, .paper-cols img, .paper-cols table tr')];
  const out: LayoutBlock[] = [];
  for (const n of nodes) {
    const h = ((n.getBoundingClientRect().height ?? 0) / scale) * PREVIEW_MM_PER_PX;
    if (h <= 0) continue;
    const el = n as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const kind: BlockKind = tag === 'img' ? 'image' : tag === 'tr' ? 'table-row'
      : tag === 'h2' ? 'heading' : 'bullet';
    const sec = el.closest('.paper-section')?.querySelector('h2')?.textContent ?? '';
    out.push({
      id: el.dataset.layoutId ?? `${kind}-${out.length}`,
      heightMm: h, kind, section: sec,
      keepWithNext: kind === 'heading',
      core: sec === '' || ['基本信息', '教育', '工作', '项目', '技能'].some((k) => sec.includes(k)),
      lines: Math.max(1, Math.round(h / DEFAULT_CONTRACT.lineMm)),
      text: el.textContent ?? '',
    });
  }
  return out;
}

/**
 * 分页虚线位置：内容区坐标 mm → 预览纸张上的 CSS px（含纸张上内边距），随缩放线性重定位。
 * contentTopPx 是纸张 100% 缩放时的上内边距，由调用方读实际样式传入，避免引擎自己猜版式。
 */
export function pageGuideTopPx(breakMm: number, zoomPercent: number, contentTopPx = 0): number {
  if (breakMm <= 0) return 0;
  return Math.max(0, (contentTopPx + breakMm / PREVIEW_MM_PER_PX) * (Math.max(1, zoomPercent) / 100));
}

/**
 * 渲染基线：与 styles.css / densityVars 的「未压缩」值一致。
 * 引擎的 pt/mm 只是降级比例，绝不能直接当 CSS px 写出去（10.5pt@96dpi=14px 反而会把字放大）。
 */
export interface LayoutBaseline {
  gap: number; fontSize: number; lineHeight: number; padY: number; headingFontPx?: number;
}
export const DEFAULT_LAYOUT_BASELINE: LayoutBaseline = {
  gap: 5, fontSize: 11.5, lineHeight: 1.72, padY: 38, headingFontPx: 12.5,
};

/**
 * 渲染出口参数（只写 CSS 变量，不改一个字）；供 PaperDocument / print-root 同源渲染。
 * 每个变量都是「当前基线 × 不超过 1 的降级比例」，因此压缩只能收紧、绝不放大。
 */
export function layoutVars(p: LayoutParams, c: LayoutContract, base: LayoutBaseline = DEFAULT_LAYOUT_BASELINE): Record<string, string> {
  const fontRatio = p.bodyFontPt / c.bodyFontPt;
  const lineRatio = p.lineHeight / c.lineHeight;
  const gapRatio = p.blockGapPct / c.blockGapPct;
  const marginRatio = Math.min(p.marginTopMm, p.marginBottomMm) / Math.min(c.margin.top, c.margin.bottom);
  const headingRatio = (c.headingFontPt + p.headingStep) / c.headingFontPt;
  return {
    '--doc-gap': `${(base.gap * gapRatio).toFixed(1)}px`,
    '--doc-font': `${(base.fontSize * fontRatio).toFixed(1)}px`,
    '--doc-leading': (base.lineHeight * lineRatio).toFixed(3),
    '--doc-pad-y': `${(base.padY * marginRatio).toFixed(1)}px`,
    '--doc-heading': `${((base.headingFontPx ?? 12.5) * headingRatio).toFixed(1)}px`,
    ...(p.wrapOptimize ? { '--doc-wrap': 'anywhere' } : {}),
  };
}
