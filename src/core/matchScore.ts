/**
 * matchScore（§14 v1 可解释实现）
 * 0.5·技能覆盖率 + 0.3·职责语义相似度 + 0.2·经历匹配度
 * embedding 接口预留；展示只给档位 + 缺失技能，不给精确百分比（防刷分）。
 */
import type { ParsedJd, ResumeContent } from './types';
import { allBullets } from './diff';

export type EmbedFn = (text: string) => Promise<number[]>;

const SYNONYM: Record<string, string> = {
  springboot: 'springboot', 'spring boot': 'springboot', k8s: 'kubernetes', golang: 'go',
  'java后端': 'java', '分布式': '分布式', es: 'elasticsearch', postgres: 'postgresql',
};
export function canonicalSkill(s: string): string {
  const k = s.trim().toLowerCase().replace(/\s+/g, ' ');
  return SYNONYM[k] ?? k;
}

/** 简历技能 ∩ JD技能 / |JD技能|（精确 + 同义词表） */
export function skillCoverage(content: ResumeContent, jd: ParsedJd): { score: number; matched: string[]; missing: string[] } {
  const text = `${allBullets(content).map((b) => b.text).join(' ')} ${content.title}`.toLowerCase();
  const jdSkills = [...new Set(jd.skills.map(canonicalSkill))];
  const matched = jdSkills.filter((s) => text.includes(s));
  const missing = jdSkills.filter((s) => !text.includes(s));
  return { score: jdSkills.length === 0 ? 0 : matched.length / jdSkills.length, matched, missing };
}

function bigrams(text: string): Map<string, number> {
  const clean = text.replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '').toLowerCase();
  const m = new Map<string, number>();
  for (let i = 0; i < clean.length - 1; i++) {
    const g = clean.slice(i, i + 2);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/** 确定性词面余弦（embedding 接口的 MOCK 兜底，保证可解释、可复现） */
export function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of a) { na += v * v; dot += v * (b.get(k) ?? 0); }
  for (const v of b.values()) nb += v * v;
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

export function dutySimilarity(content: ResumeContent, jd: ParsedJd, embed?: EmbedFn): number {
  // embed 为预留接口：真实实现应走 cosine(简历bullet embedding, JD职责 embedding)。此处 MOCK 用字二元组余弦。
  void embed;
  const resumeVec = bigrams(allBullets(content).map((b) => b.text).join(''));
  const jdVec = bigrams([...jd.duties, jd.title].join(''));
  return Math.min(1, cosine(resumeVec, jdVec) * 2.2);
}

/** 规则匹配：年限 / 学历 / 行业 */
export function experienceMatch(content: ResumeContent, jd: ParsedJd): number {
  const years = Number(content.title.match(/(\d+)\s*年/)?.[1] ?? 3);
  const yearScore = jd.years === undefined ? 0.8 : Math.min(1, years / jd.years);
  const all = allBullets(content).map((b) => b.text).join('');
  const eduScore = jd.education === undefined ? 0.8 : all.includes('本科') || all.includes('硕士') ? 1 : 0.4;
  const industryScore = jd.industry === undefined ? 0.8 : all.includes(jd.industry) ? 1 : 0.6;
  return (yearScore + eduScore + industryScore) / 3;
}

export interface MatchResult {
  raw: number;
  band: '高' | '中' | '低';
  missingSkills: string[];
  breakdown: { skills: number; duty: number; experience: number };
  disclaimer: string;
}

export function matchScore(content: ResumeContent, jd: ParsedJd, embed?: EmbedFn): MatchResult {
  const s = skillCoverage(content, jd);
  const d = dutySimilarity(content, jd, embed);
  const e = experienceMatch(content, jd);
  const raw = 0.5 * s.score + 0.3 * d + 0.2 * e;
  return {
    raw,
    band: raw >= 0.68 ? '高' : raw >= 0.45 ? '中' : '低',
    missingSkills: s.missing,
    breakdown: { skills: s.score, duty: d, experience: e },
    disclaimer: '仅供参考，不代表能否通过筛选',
  };
}
