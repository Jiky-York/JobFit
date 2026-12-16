/**
 * P1-3 · 多格式导出的纯文本出口（借鉴锤子简历多格式导出）。
 * 只读 ResumeContent，结构化重建为可复制/可邮寄的纯文本；不做图片化、不改内容。
 */
import type { ResumeContent } from '../core/types';

export function resumePlainText(content: ResumeContent): string {
  const lines: string[] = [content.name, content.title];
  const contact = [content.contact.city, content.contact.email, content.contact.phone].filter(Boolean).join(' · ');
  if (contact) lines.push(contact);
  for (const s of content.sections) {
    if (!s.bullets.length) continue;
    lines.push('', s.title);
    for (const b of s.bullets) if (b.text) lines.push(`· ${b.text}`);
  }
  return lines.join('\n').trim();
}
/** mailto 正文过长会被邮件客户端截断；只做长度保护，不伪造已发送 */
export function mailtoLink(subject: string, body: string, limit = 1800): string {
  const text = body.length > limit ? `${body.slice(0, limit)}\n…（内容较长，建议改用导出文件）` : body;
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}
