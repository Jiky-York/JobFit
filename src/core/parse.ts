/**
 * 解析降级管线（§16）：PDF→文本层(空/乱→转图 OCR) / DOCX→mammoth / 图片→OCR
 * → PARSE_RESUME 归一化 → 低置信(<0.7)字段标黄。MOCK 下模拟各分支结果。
 */
import type { ResumeContent } from './types';
import { MASTER } from './seed';

export type FileKind = 'pdf' | 'docx' | 'image';
export interface ParseResult {
  content: ResumeContent;
  route: string[];
  lowConfidenceFields: number;
  degraded: boolean;
  error?: 'PARSE_FAILED';
}

export function parseResumeFile(filename: string, kind: FileKind, ocrFails = false): ParseResult {
  const route: string[] = [];
  if (kind === 'pdf') route.push('PDF 文本层');
  if (kind === 'docx') route.push('DOCX → mammoth');
  if (kind === 'image') route.push('图片 → OCR');
  if ((kind === 'pdf' && filename.includes('scan')) || kind === 'image') {
    route.push('文本层不可用 → 转图 OCR（最多重试 2 次）');
  }

  const content: ResumeContent = {
    ...MASTER,
    sections: MASTER.sections.map((s) => ({
      ...s,
      bullets: s.bullets.map((b, i) => ({
        ...b,
        // OCR 分支置信度更低，触发「低置信字段标黄 + 请核对」（Partial 态）
        confidence: kind === 'image' ? Math.max(0.45, b.confidence - 0.3) : kind === 'pdf' ? Math.max(0.6, b.confidence - 0.12 - (i % 3) * 0.06) : b.confidence,
      })),
    })),
  };
  const low = content.sections.flatMap((s) => s.bullets).filter((b) => b.confidence < 0.7).length;
  route.push('PARSE_RESUME 归一化', low > 0 ? `${low} 个字段标黄「请核对」` : '字段置信度正常');

  if (ocrFails) {
    return { content, route, lowConfidenceFields: low, degraded: true, error: 'PARSE_FAILED' };
  }
  return { content, route, lowConfidenceFields: low, degraded: route.some((r) => r.includes('OCR')) };
}

export const ERROR_ACTIONS: Record<string, string> = {
  QUOTA_EXCEEDED: '引导升级，展示剩余次数',
  PARSE_FAILED: '转手动录入',
  AI_TIMEOUT: '重试 / 降档模型',
  JD_FETCH_FAILED: '提示改粘贴文本',
  FABRICATION_BLOCKED: '高亮该条，禁止采纳',
};
