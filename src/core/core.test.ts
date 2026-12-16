import { describe, it, expect } from 'vitest';
import { mergeDiff, applyOverride, pruneDiff, diffSize, allBullets } from './diff';
import { matchScore, skillCoverage, canonicalSkill, experienceMatch, dutySimilarity } from './matchScore';
import { checkQuota, idempotencyKey, hashText } from './quota';
import { parseJd, rewriteDrafts, PROMPT_VERSIONS } from './ai';
import { factCheck } from './factcheck';
import { funnelCounts, northStar, costBoard, isActivated } from './analytics';
import { exportFileName, buildDocxHtml } from './export';
import { parseResumeFile } from './parse';
import { JD_SAMPLES, MASTER, createInitialState, PLAN_QUOTA } from './seed';
import type { AppState } from './types';

const jd = parseJd(JD_SAMPLES[0]!.text, JD_SAMPLES[0]!.company);
const masterText = allBullets(MASTER).map((b) => b.text).join(' ');

describe('变体 diff（铁律①）', () => {
  it('合并后主档案对象不变', () => {
    const before = JSON.stringify(MASTER);
    const merged = mergeDiff(MASTER, applyOverride({ overrides: {} }, 'b-work-1', '改写后的接口描述'));
    expect(merged.sections[2]!.bullets[0]!.text).toBe('改写后的接口描述');
    expect(MASTER.sections[2]!.bullets[0]!.text).toContain('参与了订单系统');
    expect(JSON.stringify(MASTER)).toBe(before);
  });
  it('pruneDiff 去掉与主档案相同的覆盖项', () => {
    const diff = applyOverride({ overrides: { 'b-work-1': '新文本' } }, 'b-work-2', MASTER.sections[2]!.bullets[1]!.text);
    expect(diffSize(pruneDiff(MASTER, diff))).toBe(1);
  });
  it('多次采纳只累加覆盖项，不产生全量快照', () => {
    let diff = { overrides: {} };
    diff = applyOverride(diff, 'b-work-1', 'A');
    diff = applyOverride(diff, 'b-work-1', 'B');
    expect(diff).toEqual({ overrides: { 'b-work-1': 'B' } });
  });
});

describe('matchScore（§14）', () => {
  it('权重为 0.5/0.3/0.2 且可解释', () => {
    const r = matchScore(MASTER, jd);
    expect(r.raw).toBeCloseTo(0.5 * r.breakdown.skills + 0.3 * r.breakdown.duty + 0.2 * r.breakdown.experience, 6);
    expect(['高', '中', '低']).toContain(r.band);
    expect(r.disclaimer).toContain('不代表能否通过筛选');
  });
  it('技能覆盖率用同义词表归一', () => {
    expect(canonicalSkill('Spring Boot')).toBe(canonicalSkill('springboot'));
    expect(skillCoverage(MASTER, jd).matched).toContain('java');
    expect(skillCoverage(MASTER, jd).missing.length).toBeGreaterThanOrEqual(0);
  });
  it('职责相似度与经历匹配在 [0,1]', () => {
    expect(dutySimilarity(MASTER, jd)).toBeGreaterThanOrEqual(0);
    expect(dutySimilarity(MASTER, jd)).toBeLessThanOrEqual(1);
    expect(experienceMatch(MASTER, jd)).toBeLessThanOrEqual(1);
  });
  it('缺失技能清单随采纳变多而变少（相对可解释）', () => {
    const before = matchScore(MASTER, jd).missingSkills.length;
    const enriched = mergeDiff(MASTER, { overrides: { 'b-skill-1': 'Java / Spring Boot / MySQL / Redis / Kafka / Docker / Kubernetes / 微服务治理' } });
    expect(matchScore(enriched, jd).missingSkills.length).toBeLessThanOrEqual(before);
  });
});

describe('配额与幂等（§18）', () => {
  it('FREE 3 次用尽返回 QUOTA_EXCEEDED', () => {
    expect(PLAN_QUOTA.FREE).toBe(3);
    expect(checkQuota({ plan: 'FREE', period: '2026-12', rewriteUsed: 2 }, '2026-12')).toMatchObject({ allowed: true, remaining: 1 });
    expect(checkQuota({ plan: 'FREE', period: '2026-12', rewriteUsed: 3 }, '2026-12')).toMatchObject({ allowed: false, code: 'QUOTA_EXCEEDED' });
  });
  it('跨月自动重置；PRO/VIP 额度更高', () => {
    expect(checkQuota({ plan: 'FREE', period: '2026-11', rewriteUsed: 3 }, '2026-12').remaining).toBe(3);
    expect(checkQuota({ plan: 'PRO', period: '2026-12', rewriteUsed: 3 }, '2026-12').remaining).toBe(37);
  });
  it('幂等键含 resumeHash+jdHash 且稳定', () => {
    expect(idempotencyKey(hashText('a'), hashText('b'))).toBe(idempotencyKey(hashText('a'), hashText('b')));
    expect(hashText('a')).not.toBe(hashText('b'));
  });
});

describe('AI 层与三档锚点（§12）', () => {
  it('保守档不改语义：不产生任何 REVIEW/FABRICATION', () => {
    for (const dr of rewriteDrafts(MASTER, 'conservative')) {
      expect(factCheck(dr, masterText, jd).riskFlag).toBe('NONE');
    }
  });
  it('激进档的凭空数字被闸门①拦下', () => {
    const bad = rewriteDrafts(MASTER, 'aggressive').find((dr) => dr.id === 's1')!;
    expect(factCheck(bad, masterText, jd).riskFlag).toBe('FABRICATION');
  });
  it('标准档至少有一条可一键采纳', () => {
    expect(rewriteDrafts(MASTER, 'standard').some((dr) => factCheck(dr, masterText, jd).riskFlag === 'NONE')).toBe(true);
  });
  it('草稿不含 riskFlag（生成模型无权自评）', () => {
    expect('riskFlag' in rewriteDrafts(MASTER, 'standard')[0]!).toBe(false);
    expect(PROMPT_VERSIONS[0]!.version).toBe('jd-rewrite@5.0.0');
  });
  it('JD 结构化不臆造字段', () => {
    expect(jd.skills).toContain('Java');
    expect(jd.years).toBe(3);
    expect(jd.education).toBe('本科及以上');
    expect(parseJd('随便一段文字').skills).toEqual([]);
  });
});

describe('埋点、北极星与导出', () => {
  it('北极星只数已投递变体，不数导出', () => {
    const state = createInitialState();
    state.events = [
      { id: '1', type: 'EXPORT_PDF', ts: '' }, { id: '2', type: 'EXPORT_PDF', ts: '' },
      { id: '3', type: 'MARK_APPLIED', ts: '', variantId: 'v-1' },
    ];
    state.variants[0]!.status = 'applied';
    expect(northStar(state.variants)).toBe(1);
    expect(funnelCounts(state.events).EXPORT_PDF).toBe(2);
    expect(costBoard(state.jobs).totalUsd).toBe(0);
  });
  it('激活定义 = 首次改写 + 至少采纳 1 条', () => {
    const s: AppState = createInitialState();
    s.events = [{ id: '1', type: 'REWRITE_TRIGGERED', ts: '' }];
    expect(isActivated(s)).toBe(false);
    s.events.push({ id: '2', type: 'SUGGESTION_ACCEPTED', ts: '' });
    expect(isActivated(s)).toBe(true);
  });
  it('文件名规则与 DOCX 结构化重建', () => {
    expect(exportFileName('张明远', 'pdf')).toBe('张明远的简历.pdf');
    expect(exportFileName('', 'docx')).toBe('我的简历.docx');
    expect(buildDocxHtml(MASTER)).toContain('<h2>工作经历</h2>');
  });
  it('解析降级：图片 OCR 会标黄低置信字段；失败转手动录入', () => {
    const ok = parseResumeFile('photo.png', 'image');
    expect(ok.degraded).toBe(true);
    expect(ok.lowConfidenceFields).toBeGreaterThan(0);
    expect(parseResumeFile('broken.png', 'image', true).error).toBe('PARSE_FAILED');
  });
});
