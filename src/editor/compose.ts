/**
 * 组合顺序：master（只读） → variant.diff（AI 采纳 + 手改） → UI 结构状态（显隐/排序/新增条目）。
 * 只产出渲染用的新对象；不写回 master，不改 v5 的 mergeDiff 语义。
 */
import type { ResumeContent, Section, SectionKey, VariantDiff } from '../core/types';
import { mergeDiff } from '../core/diff';
import { BASE_SECTIONS, type VariantEditor } from './editorState';

const EXTRA_DEFAULT: Record<string, string> = {
  'x-intention': '后端开发工程师 · 深圳 · 期望从事服务端研发',
};

export function basicKey(field: 'name' | 'title' | 'phone' | 'email' | 'city'): string {
  return `@basic:${field}`;
}

export function sectionTitle(id: string, master: ResumeContent, ed: VariantEditor): string {
  return master.sections.find((s) => s.id === id)?.title ?? ed.customSections.find((c) => c.id === id)?.title ?? id;
}

export function sectionIds(master: ResumeContent, ed: VariantEditor): string[] {
  const known = [...BASE_SECTIONS, ...ed.customSections.map((c) => c.id)];
  const ordered = ed.order.filter((id) => known.includes(id));
  return [...new Set([...ordered, ...known.filter((id) => !ordered.includes(id))])];
}

export function composeContent(master: ResumeContent, diff: VariantDiff, ed: VariantEditor): ResumeContent {
  const base = mergeDiff(master, diff);
  const ov = diff.overrides;
  const sections: Section[] = [];

  for (const sid of sectionIds(master, ed)) {
    if (ed.hidden.includes(sid)) continue;
    const masterSec = base.sections.find((s) => s.id === sid);
    const custom = ed.customSections.find((c) => c.id === sid);
    let bullets = masterSec ? masterSec.bullets.map((b) => ({ ...b })) : [];
    const extraIds = [...new Set([...(ed.extras[sid] ?? []), ...(custom?.ids ?? [])])];
    bullets = bullets.concat(extraIds.map((id) => ({
      id,
      text: ov[`@extra:${id}`] ?? EXTRA_DEFAULT[id] ?? '',
      confidence: 1,
    })));
    bullets = bullets.filter((b) => !ed.removed.includes(b.id));
    const ord = ed.bulletOrder[sid];
    if (ord) {
      const rank = new Map(ord.map((id, i) => [id, i] as const));
      bullets.sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
    }
    sections.push({ id: sid as SectionKey, title: sectionTitle(sid, master, ed), bullets });
  }

  return {
    name: ov[basicKey('name')] ?? base.name,
    title: ov[basicKey('title')] ?? base.title,
    contact: {
      phone: ov[basicKey('phone')] ?? base.contact.phone,
      email: ov[basicKey('email')] ?? base.contact.email,
      city: ov[basicKey('city')] ?? base.contact.city,
    },
    sections,
  };
}
