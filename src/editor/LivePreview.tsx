import { useEffect, useRef, useState } from 'react';
import type { ResumeContent, TemplateId } from '../core/types';
import type { Theme } from './editorState';
import { fitZoom, PAPER_WIDTH_PX, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, type DensityMode } from './renderControl';
import {
  availableHeightMm, contractForTemplate, measureBlocksFromDom, pageGuideTopPx, paginate,
  type LayoutBlock, type LayoutParams,
} from './layoutEngine';
import PaperDocument from './PaperDocument';
import type { DisplayPrefs } from './displayPrefs';

interface Props {
  content: ResumeContent;
  templateId: TemplateId;
  theme: Theme;
  indents: Record<string, number>;
  zoom: number;
  /** P0-2：显示密度由 App 持有，预览与打印同源共用（不再是压缩入口） */
  density: DensityMode;
  onDensity: (m: DensityMode) => void;
  /** 详情页三个 slider 的显示偏好；预览与打印同源 */
  prefs?: DisplayPrefs | null;
  highlightId: string | null;
  onZoom: (n: number) => void;
  onLocate: (id: string) => void;
  onInlineEdit: (key: string, text: string) => void;
  /** 排版重排引擎产出的当前档位；null = 原始排版 */
  layout?: LayoutParams | null;
  compressed?: boolean;
  /** 压到最低档仍超页：诚实兜底，绝不裁切 */
  overflow?: { lines: number; labels: string[] } | null;
  foldedNames?: string[];
  onCompress?: (blocks: LayoutBlock[]) => void;
  onUndo?: () => void;
  onGoTrim?: () => void;
}

type ResizeCtor = new (cb: () => void) => { observe(el: Element): void; disconnect(): void };

/** 把画布与纸张的真实尺寸换成适配比例；无真实尺寸（测试 DOM）时返回 null 不触发 */
function autoZoom(canvas: HTMLDivElement | null, paper: HTMLDivElement | null): number | null {
  if (!canvas || !canvas.clientWidth || !canvas.clientHeight) return null;
  return fitZoom(canvas.clientWidth, PAPER_WIDTH_PX, canvas.clientHeight, paper?.scrollHeight ?? 0);
}
/** 纸张上内边距（100% 缩放下的 CSS px）；无样式环境（测试 DOM）退回默认版式值 */
function paperPadTop(paper: HTMLDivElement | null): number {
  const doc = paper?.querySelector('.paper-doc');
  const v = doc ? parseFloat(getComputedStyle(doc).paddingTop) : NaN;
  return Number.isFinite(v) && v > 0 ? v : 38;
}

export default function LivePreview(p: Props) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const autoFitted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pages, setPages] = useState(1);
  const [busy, setBusy] = useState(false);
  const [breaksMm, setBreaksMm] = useState<number[]>([]);
  const params = p.layout;

  // 首次挂载自动适配一次：画布远大于纸张时把纸张放大到合理比例，避免缩成缩略图。
  // 用户手动调过缩放（非默认 100）就不接管；画布无真实尺寸时不触发。
  useEffect(() => {
    if (autoFitted.current || p.zoom !== 100) return;
    const fit = autoZoom(canvasRef.current, paperRef.current);
    if (fit === null) return;
    autoFitted.current = true;
    if (fit !== p.zoom) p.onZoom(fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.zoom]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // 页数＝引擎按当前档位贪心装箱的结果；DOM 高度只是前端估算，最终以导出 PDF 实测为准。
  useEffect(() => {
    const measure = () => {
      const c = contractForTemplate(p.templateId);
      const q = params ?? null;
      const base = q ?? {
        blockGapPct: c.blockGapPct, lineHeight: c.lineHeight, marginTopMm: c.margin.top,
        marginBottomMm: c.margin.bottom, bodyFontPt: c.bodyFontPt, headingStep: 0,
        wrapOptimize: false, folded: [], level: -1,
      };
      const blocks = measureBlocksFromDom(paperRef.current, p.zoom);
      if (!blocks.length) { setPages(1); setBreaksMm([]); return; }
      const r = paginate(blocks, availableHeightMm(c, base), base, c);
      setPages(r.pages.length);
      setBreaksMm(r.breaksMm);
    };
    measure();
    const el = paperRef.current;
    const RO = (globalThis as typeof globalThis & { ResizeObserver?: ResizeCtor }).ResizeObserver;
    if (!RO || !el) return;
    const ro = new RO(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.zoom, p.density, p.content, p.theme, p.templateId, p.layout, p.prefs]);

  const fitScreen = () => {
    const fit = autoZoom(canvasRef.current, paperRef.current);
    p.onZoom(fit ?? fitZoom(canvasRef.current?.clientWidth ?? 0));
  };
  const startCompress = () => {
    if (!p.onCompress || busy) return;
    setBusy(true);
    timer.current = setTimeout(() => {
      p.onCompress?.(measureBlocksFromDom(paperRef.current, p.zoom));
      setBusy(false);
    }, 200);
  };
  const undo = () => { if (timer.current) clearTimeout(timer.current); setBusy(false); p.onUndo?.(); };

  const over = pages > 1;
  const guideTop = breaksMm.length
    ? pageGuideTopPx(breaksMm[0]!, p.zoom, paperPadTop(paperRef.current))
    : null;
  const folded = p.foldedNames ?? [];

  return (
    <div className="ed-preview">
      <div className="ed-preview-head">
        <strong>实时预览</strong>
        <span className="hint">点文字定位到左侧 · 双击可直接改</span>
        {over && <span className="ed-page-badge" role="status">第{pages}页</span>}
        {!over && p.compressed && <span className="ed-page-badge done" role="status">已压缩 · 第1/1页</span>}
      </div>
      <div className="ed-preview-canvas" ref={canvasRef}>
        {over && guideTop !== null && (
          <div className="ed-page-guide" style={{ top: `calc(26px + ${guideTop}px)` }} aria-hidden="true">
            <span>第1页结束</span>
          </div>
        )}
        <div className="ed-paper-scale" ref={paperRef} style={{ zoom: p.zoom / 100 }}>
          <PaperDocument content={p.content} templateId={p.templateId} theme={p.theme} indents={p.indents}
            density={p.density} prefs={p.prefs} layout={p.layout}
            interactive highlightId={p.highlightId} onLocate={p.onLocate} onInlineEdit={p.onInlineEdit} />
        </div>
      </div>
      {p.overflow && (
        <div className="ed-compress-note" role="status">
          <span>已压缩到极限，仍超出约 {p.overflow.lines} 行。建议删减：{p.overflow.labels.join('、') || '较长的内容'}。内容没有裁切。</span>
          <button className="ed-tool-btn" onClick={p.onGoTrim}>去删减</button>
        </div>
      )}
      {folded.length > 0 && (
        <div className="ed-compress-note mild" role="status">
          <span>已折叠：{folded.join('、')}，原文没有删除。</span>
          <button className="ed-tool-btn" onClick={undo}>一键展开</button>
        </div>
      )}
      <div className="ed-preview-tools">
        {(over || p.compressed) && (
          <button className="ed-tool-btn" aria-pressed={p.compressed} onClick={undo}>撤销压缩 · 恢复原始排版</button>
        )}
        {over && (
          <button className={`ed-tool-btn ${busy ? 'busy' : ''}`} disabled={busy} onClick={startCompress}>
            {busy ? '重排中…' : p.compressed ? '重新压缩' : '压缩一页'}
          </button>
        )}
        <button className="ed-tool-btn" onClick={fitScreen}>适配屏幕</button>
        <span className="hint">缩放</span>
        <input type="range" min={ZOOM_MIN} max={ZOOM_MAX} step={ZOOM_STEP} value={p.zoom}
          onChange={(e) => p.onZoom(Number(e.target.value))} aria-label="预览缩放" />
        <span className="ed-zoom-num">{p.zoom}%</span>
        <span className="ed-page-hint">{over ? `内容较长，按页分成 ${pages} 页` : '约 1 页'} · 估算，以导出为准</span>
      </div>
    </div>
  );
}
