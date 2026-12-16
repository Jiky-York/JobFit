import type { ResumeContent, VariantDiff } from './types';

/** 合并增量 diff，返回新对象；绝不修改 master（§3 铁律①） */
export function mergeDiff(master: ResumeContent, diff: VariantDiff): ResumeContent {
  return {
    ...master,
    sections: master.sections.map((section) => ({
      ...section,
      bullets: section.bullets.map((b) =>
        Object.prototype.hasOwnProperty.call(diff.overrides, b.id)
          ? { ...b, text: diff.overrides[b.id] as string, confidence: 1 }
          : { ...b },
      ),
    })),
  };
}

/** 采纳一条建议 → 写变体 diff，返回新 diff */
export function applyOverride(diff: VariantDiff, bulletId: string, text: string): VariantDiff {
  return { overrides: { ...diff.overrides, [bulletId]: text } };
}

/** 只保留相对 master 真正发生变化的覆盖项，防止 diff 膨胀 */
export function pruneDiff(master: ResumeContent, diff: VariantDiff): VariantDiff {
  const originals = new Map(master.sections.flatMap((s) => s.bullets.map((b) => [b.id, b.text] as const)));
  const overrides: Record<string, string> = {};
  for (const [id, text] of Object.entries(diff.overrides)) {
    if (originals.get(id) !== text) overrides[id] = text;
  }
  return { overrides };
}

export function diffSize(diff: VariantDiff): number {
  return Object.keys(diff.overrides).length;
}

export function allBullets(content: ResumeContent): { id: string; text: string; confidence: number; section: string }[] {
  return content.sections.flatMap((s) => s.bullets.map((b) => ({ ...b, section: s.title })));
}
