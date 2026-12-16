/**
 * 小样本内部走查 · 多样本汇总层（迭代 v4）
 * 只读已结算的三事件，按 variantId 串成多份三元组，逐份交判读矩阵；不写事件、不改阈值、不下 H1 结论。
 * 刻意与判读层 / 上报层分离：判读权仍只在 tagVerdict，上报仍只有 emitTagEvent。
 */
import { downloadText } from '../core/export';
import { tagFunnel, type TagEvent } from './tagTelemetry';
import { judgeTagTriple, type Verdict } from './tagVerdict';

/** 口径标注：任何导出件与看板都必须带上，防止本地演示样本被当成灰度实证 */
export const REPORT_DISCLAIMER = '本地演示样本，非灰度实证；结论必须引用三元组';
export const REPORT_FILENAME = '岗位画像_三元组汇总.csv';

export interface TagReportRow {
  variantId: string;
  viewed: number;
  clicked: number;
  corrected: number;
  viewportMs: number;
  correctionRate: number;
  dwellMsPerView: number;
  clicksPerView: number;
  verdictKey: Verdict['key'];
  verdict: string;
  action: string;
}

/** 按 variantId 分组，稳定排序保证导出件可比对；无 variantId 的事件不进入任何一份 */
export function buildTagReport(events: readonly TagEvent[]): TagReportRow[] {
  const ids = [...new Set(events.filter((e) => e.variantId).map((e) => e.variantId))].sort();
  return ids.map((variantId) => {
    const f = tagFunnel([...events], variantId);
    const v = judgeTagTriple(f);
    return {
      variantId,
      viewed: f.viewed, clicked: f.clicked, corrected: f.corrected, viewportMs: f.viewportMs,
      correctionRate: v.triple.correctionRate,
      dwellMsPerView: v.triple.dwellMsPerView,
      clicksPerView: v.triple.clicksPerView,
      verdictKey: v.key,
      verdict: v.title,
      action: v.action,
    };
  });
}

export const REPORT_COLUMNS = [
  '简历', '被看见', '点击', '修正', '可见时长(毫秒)',
  '修正率/曝光', '平均停留(毫秒)/曝光', '点击/曝光', '判读', '建议',
] as const;

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV 用用户语言表头；口径标注写在第一行，导出件单独流传也不会失去治理边界 */
export function tagReportCsv(rows: readonly TagReportRow[]): string {
  const head = [`# ${REPORT_DISCLAIMER}`, REPORT_COLUMNS.join(',')];
  const body = rows.map((r) => [
    r.variantId, r.viewed, r.clicked, r.corrected, Math.round(r.viewportMs),
    r.correctionRate.toFixed(2), Math.round(r.dwellMsPerView), r.clicksPerView.toFixed(2),
    r.verdict, r.action,
  ].map(csvCell).join(','));
  return [...head, ...body].join('\n');
}

/** JSON 供命令行判读演练与后续分析；不含时间戳，保证可测性 */
export function tagReportJson(rows: readonly TagReportRow[]): string {
  return JSON.stringify({ disclaimer: REPORT_DISCLAIMER, rows }, null, 2);
}

/** 下载可注入：离线环境（如测试 DOM）不支持 Blob URL 时返回 false，不抛错打断看板 */
export function downloadTagReport(
  rows: readonly TagReportRow[],
  download: (filename: string, text: string, mime?: string) => void = downloadText,
): boolean {
  try { download(REPORT_FILENAME, tagReportCsv(rows), 'text/csv'); return true; }
  catch { return false; }
}
