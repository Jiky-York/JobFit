/**
 * P1-2 · 可移除标签（借鉴 100分简历第 6 步快选 chip / 可移除标签的交互形态）。
 * 只表达 matchScore 已经算出的缺失技能清单：不改算法、不改内容、不显示精确百分比、不新增 AI 入口。
 * 「忽略」是纯 UI 的显示偏好，独立 key；恢复后原清单原样回来。
 */
const KEY = 'resume-adapter:skillchips:v1';

export interface SkillChipState { byVariant: Record<string, string[]> }

export function emptySkillChips(): SkillChipState { return { byVariant: {} }; }

export function normalizeSkillChips(raw: unknown): SkillChipState {
  const base = emptySkillChips();
  if (!raw || typeof raw !== 'object') return base;
  const x = raw as { byVariant?: unknown };
  if (!x.byVariant || typeof x.byVariant !== 'object' || Array.isArray(x.byVariant)) return base;
  const byVariant: Record<string, string[]> = {};
  for (const [id, list] of Object.entries(x.byVariant as Record<string, unknown>)) {
    if (!id || !Array.isArray(list)) continue;
    byVariant[id] = [...new Set(list.filter((s): s is string => typeof s === 'string' && s.length > 0 && s.length <= 40))];
  }
  return { byVariant };
}
export function loadSkillChips(): SkillChipState {
  try { return normalizeSkillChips(JSON.parse(localStorage.getItem(KEY) ?? 'null')); }
  catch { return emptySkillChips(); }
}
export function saveSkillChips(s: SkillChipState): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 隐私模式下内存态降级 */ }
}
export function clearSkillChips(): void {
  try { localStorage.removeItem(KEY); } catch { /* noop */ }
}
export function ignoredSkills(s: SkillChipState, variantId: string): string[] {
  return [...(s.byVariant[variantId] ?? [])];
}
/** 可见清单：从算法给的清单里滤掉用户忽略的，绝不做增删改算法结果 */
export function visibleSkills(missingSkills: readonly string[], ignored: readonly string[]): string[] {
  return missingSkills.filter((s) => !ignored.includes(s));
}
export function dismissSkill(s: SkillChipState, variantId: string, skill: string): SkillChipState {
  const cur = ignoredSkills(s, variantId);
  if (!skill || cur.includes(skill)) return s;
  return { byVariant: { ...s.byVariant, [variantId]: [...cur, skill] } };
}
export function restoreSkill(s: SkillChipState, variantId: string, skill: string): SkillChipState {
  return { byVariant: { ...s.byVariant, [variantId]: ignoredSkills(s, variantId).filter((x) => x !== skill) } };
}
export function restoreAllSkills(s: SkillChipState, variantId: string): SkillChipState {
  return { byVariant: { ...s.byVariant, [variantId]: [] } };
}
