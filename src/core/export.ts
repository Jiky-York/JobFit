/** §17 导出规范：同源渲染 → 打印 PDF；DOCX 结构化重建（非像素级保真） */
import type { ResumeContent } from './types';

export function exportFileName(name: string | undefined, ext: 'pdf' | 'docx'): string {
  return name?.trim() ? `${name.trim()}的简历.${ext}` : `我的简历.${ext}`;
}

/** 模板 contract 的 DOM 契约：render(ResumeContent, TemplateId) → React Tree（见 components/ResumeDocument.tsx） */
export const TEMPLATE_META: Record<string, { name: string; desc: string }> = {
  minimal: { name: '简约', desc: '单栏 · 适合技术岗' },
  'two-column': { name: '双栏', desc: '侧栏信息 · 信息密度高' },
  classic: { name: '经典', desc: '传统排版 · 稳妥' },
};

/** DOCX 结构化重建：MOCK 用 Word 可识别的 HTML 生成 .doc，明确告知非像素级保真 */
export function buildDocxHtml(content: ResumeContent): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const sections = content.sections.map((s) =>
    `<h2>${esc(s.title)}</h2><ul>${s.bullets.map((b) => `<li>${esc(b.text)}</li>`).join('')}</ul>`).join('');
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(content.name)}</title></head><body><h1>${esc(content.name)}</h1><p>${esc(content.title)} · ${esc(content.contact.city)} · ${esc(content.contact.email)}</p>${sections}</body></html>`;
}

export function downloadText(filename: string, text: string, mime = 'application/msword'): void {
  const blob = new Blob(['\ufeff', text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
