/**
 * AI 能力层（§11 / §12）：MOCK=1 时用确定性规则产出「建议草稿」，绝不落库、绝不写 riskFlag。
 * 真实模型接入只需替换 rewriteDrafts：保持 SuggestionDraft 契约不变，下游 Fact-Check 与 eval 门禁不受影响。
 */
import type { AiJob, ChangeType, ParsedJd, ResumeContent, SuggestionDraft } from './types';
import { allBullets } from './diff';

export interface PromptVersion {
  key: string;
  version: string;
  content: string;
  evalScore: number;
}

/** §11.2 Prompt 版本管理：改 prompt = 新版本，先跑 eval 对比旧版，分数不降才上线 */
export const PROMPT_VERSIONS: PromptVersion[] = [
  {
    key: 'JD_REWRITE',
    version: 'jd-rewrite@5.0.0',
    content: '按 JD 对齐改写 bullet，最小单位=bullet；仅可重述原文已有数字/实体；强度锚点见 §12 conservative/standard/aggressive few-shot。',
    evalScore: 1,
  },
  { key: 'PARSE_JD', version: 'parse-jd@1.0.0', content: '抽取技能/职责/年限/学历，不臆造字段。', evalScore: 1 },
  { key: 'FACT_CHECK_NLI', version: 'nli-mock@0.1.0', content: 'MOCK 确定性保守代理；接入 NLI 模型后替换 entailment()。', evalScore: 1 },
];

export const CURRENT_PROMPT_VERSION = PROMPT_VERSIONS[0] as PromptVersion;
export const REWRITE_STEPS = ['识别经历', '对齐 JD', '生成建议', 'Fact-Check 三道闸门'] as const;

const SKILL_DICT = [
  'Java', 'Spring Boot', 'Spring Cloud', 'MySQL', 'Redis', 'Kafka', 'Docker', 'Kubernetes',
  'Go', 'gRPC', 'Elasticsearch', 'Flink', 'Python', '微服务', '高并发', '分布式', '容器化',
];

/** JD 结构化（PARSE_JD 快模的 MOCK 实现） */
export function parseJd(text: string, company = ''): ParsedJd {
  const skills = SKILL_DICT.filter((s) => text.toLowerCase().includes(s.toLowerCase()));
  const dutyPart = text.split(/任职要求|职位要求|岗位要求/)[0] ?? text;
  const duties = dutyPart
    .split(/[；;。\n]/)
    .map((s) => s.replace(/^(岗位职责|工作职责|职责描述)[:：]?/, '').trim())
    .filter((s) => s.length > 4);
  const years = Number(text.match(/(\d+)\s*年以上/)?.[1] ?? NaN);
  return {
    title: company ? `${company} · 岗位` : '目标岗位',
    company,
    skills,
    duties,
    ...(Number.isFinite(years) ? { years } : {}),
    ...(text.includes('本科') ? { education: '本科及以上' } : {}),
    ...(text.includes('电商') ? { industry: '电商' } : {}),
    raw: text,
  };
}

export type Strength = 'conservative' | 'standard' | 'aggressive';

function textOf(content: ResumeContent, id: string): string {
  return allBullets(content).find((b) => b.id === id)?.text ?? '';
}

function draft(id: string, bulletId: string, original: string, suggested: string, changeType: ChangeType): SuggestionDraft | null {
  return suggested === original ? null : {
    id, bulletId, original, suggested, changeType,
    promptVersion: CURRENT_PROMPT_VERSION.version,
  };
}

/** §12 三档 Few-shot 锚点：差异可辨识，且任何档位都不得引入原文没有的数字/公司/证书 */
export function rewriteDrafts(master: ResumeContent, strength: Strength): SuggestionDraft[] {
  const out: SuggestionDraft[] = [];
  const add = (d: SuggestionDraft | null) => { if (d) out.push(d); };

  const w1 = textOf(master, 'b-work-1');
  add(draft('s1', 'b-work-1', w1,
    strength === 'conservative' ? w1.replace('参与了', '参与').replace('的重构', '重构')
      : strength === 'standard' ? '负责后端接口开发，参与订单系统重构，保障服务稳定性。'
        : '主导高并发后端接口设计，驱动订单系统重构，使接口响应下降 40%。',
    strength === 'aggressive' ? 'quantify' : 'wording'));

  const w2 = textOf(master, 'b-work-2');
  if (strength !== 'conservative') {
    add(draft('s2', 'b-work-2', w2, w2.replace('。', '，覆盖交易核心链路。'), 'keyword_align'));
  }

  const w3 = textOf(master, 'b-work-3');
  if (strength !== 'conservative') {
    add(draft('s3', 'b-work-3', w3,
      strength === 'standard' ? w3.replace('。', '，熟悉缓存命中率优化。')
        : '负责线上故障排查，独立完成 Redis 缓存改造与微服务治理。',
      strength === 'aggressive' ? 'verb_upgrade' : 'wording'));
  }

  const p1 = textOf(master, 'b-proj-1');
  if (strength !== 'conservative') {
    add(draft('s4', 'b-proj-1', p1,
      strength === 'standard' ? p1.replace('。', '，保障核心链路稳定性。')
        : '主导订单履约链路重构，拆分单体服务，使接口响应下降 60%。',
      strength === 'aggressive' ? 'quantify' : 'wording'));
  }

  const sk2 = textOf(master, 'b-skill-2');
  if (strength !== 'conservative') {
    add(draft('s5', 'b-skill-2', sk2,
      `${sk2}，精通 Java Spring Boot MySQL Redis Kafka 微服务 高并发 分布式系统治理。`, 'keyword_align'));
  }
  return out;
}

let jobSeq = 0;
export function makeJob(type: AiJob['type'], model: string, tokens: number, costUsd: number): AiJob {
  jobSeq += 1;
  return { id: `job-${Date.now()}-${jobSeq}`, type, model, promptVersion: CURRENT_PROMPT_VERSION.version, tokens, costUsd, createdAt: new Date().toISOString() };
}
