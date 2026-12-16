/**
 * P0-2 渲染控制：只管「缩放」与「显示密度」，绝不碰内容、diff、主档案或 editorState 结构。
 * 纯函数集中在这一层，便于逐态断言「压缩一页」前后内容输出字节级一致。
 * 独立 localStorage key，与 v6 的 editorState、P0-1 的 tagDraft 互不干扰。
 */
export const A4_PAGE_PX = 1123;       // A4 297mm @ 96dpi
export const PAPER_WIDTH_PX = 560;    // 与 .ed-paper-scale 的基准宽度一致
export const CANVAS_PADDING_PX = 56;  // .ed-preview-canvas 左右 padding 44 + 12 滚动条余量
export const CANVAS_PAD_Y_PX = 66;    // 与 .ed-preview-canvas 上下 padding 一致（26 + 40）
/** 手动微调与自动适配共用这一组边界；宽画布/大 CSS 视口下允许放大到 250%，避免纸张缩成缩略图 */
export const ZOOM_MIN = 50;
export const ZOOM_MAX = 250;
export const ZOOM_STEP = 5;

export type DensityMode = 'normal' | 'compact';
const KEY = 'resume-adapter:render:v1';

/** 缩放只允许 50..250 且 5 的倍数，与工具条 slider 的 min/max/step 对齐 */
export function clampZoom(n: number): number {
  if (!Number.isFinite(n)) return 100;
  const stepped = Math.round(n / ZOOM_STEP) * ZOOM_STEP;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, stepped));
}

/**
 * 适配屏幕：按「可用宽度」与「可用高度」反推缩放，取较小比例，保证纸张既填满又不高出可视区。
 * 不传高度参数时退化为只按宽度（既有调用与单测口径不变）。
 */
export function fitZoom(
  availableWidth: number,
  paperWidth = PAPER_WIDTH_PX,
  availableHeight?: number,
  paperHeight?: number,
): number {
  const usableW = Math.max(0, availableWidth - CANVAS_PADDING_PX);
  const byWidth = (usableW / Math.max(1, paperWidth)) * 100;
  const usableH = availableHeight === undefined ? undefined : Math.max(0, availableHeight - CANVAS_PAD_Y_PX);
  const byHeight = usableH !== undefined && paperHeight && paperHeight > 0
    ? (usableH / paperHeight) * 100
    : Number.POSITIVE_INFINITY;
  return clampZoom(Math.min(byWidth, byHeight));
}

/**
 * 页数估计：paperHeightPx 为当前缩放下的纸张布局高度，pageHeightPx 按缩放同比缩放。
 * 只用于工具条的用户语言提示，不参与任何裁切或分页决策；超一页时保留自然分页。
 */
export function pageCount(paperHeightPx: number, zoomPercent = 100, pageHeightPx = A4_PAGE_PX): number {
  const scale = Math.max(1, zoomPercent) / 100;
  const h = Math.max(0, paperHeightPx);
  return Math.max(1, Math.ceil(h / Math.max(1, pageHeightPx * scale)));
}

export interface DensityVars {
  gap: number;        // 模块间距
  fontSize: number;   // 正文字号
  lineHeight: number; // 行距
  padY: number;       // 页内上下留白
}

/** 压缩一页 = 收紧排版密度；不改一个字、不隐藏任何条目，内容超页时仍按 A4 自然分页 */
export function densityVars(spacing: number, mode: DensityMode): DensityVars {
  const baseGap = Math.max(1, spacing) * 5;
  if (mode === 'compact') {
    return { gap: Math.max(2, Math.round(baseGap * 0.6)), fontSize: 10.5, lineHeight: 1.45, padY: 26 };
  }
  return { gap: baseGap, fontSize: 11.5, lineHeight: 1.72, padY: 38 };
}

export function loadDensity(): DensityMode {
  try { return localStorage.getItem(KEY) === 'compact' ? 'compact' : 'normal'; }
  catch { return 'normal'; }
}
export function saveDensity(mode: DensityMode): void {
  try { localStorage.setItem(KEY, mode); } catch { /* 隐私模式下内存态降级 */ }
}
export function clearDensity(): void {
  try { localStorage.removeItem(KEY); } catch { /* noop */ }
}
