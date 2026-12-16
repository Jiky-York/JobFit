/**
 * Fact-Check 三道闸门（§13）——真实性由本层独立判定，生成模型无权自评。
 * 闸门① 数字/实体白名单：确定性、零成本 → FABRICATION（硬拦）
 * 闸门② NLI 蕴含校验：MOCK 下用确定性保守代理实现，接模型时只换 entailment() → REVIEW
 * 闸门③ 关键词堆砌：密度 > 0.4 且无经历支撑 → REVIEW
 * 合并优先级：FABRICATION > REVIEW > NONE
 */

import type { ParsedJd, RiskFlag, Suggestion, SuggestionDraft } from './types';

export type EntityKind = 'number' | 'org' | 'school' | 'cert' | 'tech';
export interface Entity { text: string; norm: string; kind: EntityKind }

const TECH_ALIASES: Record<string, string> = {
  java: 'java', 'spring boot': 'springboot', springboot: 'springboot', 'spring cloud': 'springcloud',
  springcloud: 'springcloud', mysql: 'mysql', redis: 'redis', kafka: 'kafka', docker: 'docker',
  kubernetes: 'kubernetes', k8s: 'kubernetes', go: 'go', golang: 'go', grpc: 'grpc',
  postgresql: 'postgresql', postgres: 'postgresql', '分布式事务': '分布式事务',
  '微服务': '微服务', '高并发': '高并发', '消息队列': '消息队列', elasticsearch: 'elasticsearch',
  'es': 'elasticsearch', 'flink': 'flink', 'clickhouse': 'clickhouse', 'python': 'python',
};
/** 泛化概念（高并发/微服务）不视为「技术专有名词实体」，只用于③的支撑度判断，避免误杀 */
const GENERIC_CONCEPTS = new Set(['微服务', '高并发']);
const TECH_KEYS = Object.keys(TECH_ALIASES)
  .filter((k) => !GENERIC_CONCEPTS.has(TECH_ALIASES[k] as string))
  .sort((a, b) => b.length - a.length);

const CERT_RE = /(PMP|CPA|CFA|AWS\s*认证|阿里云\s*认证|软考(?:高级)?|TOEFL|IELTS|OCP)/gi;
const SCHOOL_RE = /[\u4e00-\u9fa5]{2,12}(?:大学|学院)/g;
const ORG_RE = /[\u4e00-\u9fa5A-Za-z0-9]{2,12}(?:有限公司|科技有限公司|集团|科技)/g;
const COMPANY_NAMES = ['字节跳动', '腾讯', '阿里巴巴', '百度', '美团', '京东', '华为', '蚂蚁集团', '小红书', '拼多多'];

export function normalize(text: string): string {
  return text.toLowerCase().replace(/[\s\u3000]/g, '').replace(/％/g, '%').replace(/[，。；：、（）()]/g, '');
}

/** 数字必须独立出现：k8s / S3 这类技术名词里的数字不算数字实体 */
const NUM_RE = /(?<![A-Za-z0-9])\d+(?:\.\d+)?/g;

export function numericValues(text: string): string[] {
  return [...text.matchAll(NUM_RE)].map((m) => m[0]);
}

/** 实体抽取：数字 / 百分比 / 金额 / 时间区间 / 公司名 / 学校名 / 证书名 / 技术专有名词 */
export function extractEntities(text: string): Entity[] {
  const out: Entity[] = [];
  const seen = new Set<string>();
  const push = (raw: string, kind: EntityKind, norm: string) => {
    const key = `${kind}:${norm}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ text: raw, norm, kind });
  };

  for (const m of text.matchAll(/(?<![A-Za-z0-9])\d+(?:\.\d+)?\s*(?:%|年|个月|万|亿|元|ms|qps|QPS|倍|人|次|k|K|w|W|s)?/g)) {
    const digits = m[0].match(/\d+(?:\.\d+)?/)?.[0];
    if (digits) push(m[0].trim(), 'number', digits);
  }
  for (const m of text.matchAll(CERT_RE)) push(m[0], 'cert', normalize(m[0]));
  for (const m of text.matchAll(SCHOOL_RE)) push(m[0], 'school', normalize(m[0]));
  for (const m of text.matchAll(ORG_RE)) push(m[0], 'org', normalize(m[0]));
  for (const name of COMPANY_NAMES) {
    if (text.includes(name)) push(name, 'org', normalize(name));
  }
  const lower = text.toLowerCase();
  for (const key of TECH_KEYS) {
    if (lower.includes(key)) push(key, 'tech', TECH_ALIASES[key] as string);
  }
  return out;
}

export interface Ground {
  normText: string;
  numbers: Set<string>;
  tech: Set<string>;
  entities: Set<string>;
}

/** 依据来源 = original + master（§13.1 isGrounded） */
export function buildGround(original: string, masterText: string): Ground {
  const joined = `${original} ${masterText}`;
  const ents = extractEntities(joined);
  return {
    normText: normalize(joined),
    numbers: new Set(numericValues(joined)),
    tech: new Set(ents.filter((e) => e.kind === 'tech').map((e) => e.norm)),
    entities: new Set(ents.map((e) => `${e.kind}:${e.norm}`)),
  };
}

export function isGrounded(entity: Entity, ground: Ground): boolean {
  if (entity.kind === 'number') return ground.numbers.has(entity.norm);
  if (entity.kind === 'tech') return ground.tech.has(entity.norm);
  return ground.entities.has(`${entity.kind}:${entity.norm}`) || ground.normText.includes(entity.norm);
}

export interface GateResult {
  entity: { passed: boolean; ungrounded: Entity[] };
  nli: { contradictionScore: number; signals: string[] };
  density: { value: number; supportRatio: number; hits: number };
  riskFlag: RiskFlag;
  reasons: string[];
}

const ESCALATIONS: [string, string][] = [
  ['参与', '主导'], ['协助', '负责'], ['配合', '独立完成'], ['熟悉', '精通'], ['了解', '深入掌握'], ['参与', '负责'],
];
const OUTCOME_RE = /(?:使|让|带来|实现|提升|降低|下降)(?:[^，。；]{0,24})\d|(?:从0到1|独立搭建|带领团队|主导落地|全链路负责|首席架构)/;

/** NLI 蕴含校验接口：MOCK 用确定性保守代理；接 NLI 模型时替换实现即可 */
export function entailment(original: string, suggested: string): { contradictionScore: number; signals: string[] } {
  const signals: string[] = [];
  let score = 0;
  for (const [weak, strong] of ESCALATIONS) {
    if (original.includes(weak) && suggested.includes(strong) && !original.includes(strong)) {
      signals.push(`动词夸大「${weak}→${strong}」`);
      score = Math.max(score, 0.86);
    }
  }
  if (OUTCOME_RE.test(suggested) && !OUTCOME_RE.test(original)) {
    signals.push('新增未被原文蕴含的成果/职责声明');
    score = score > 0 ? Math.min(1, score + 0.6) : 0.86;
  }
  return { contradictionScore: Math.min(1, score), signals };
}

function keywordsOf(jd: ParsedJd): string[] {
  const dutyWords = jd.duties.flatMap((d) => [...d.matchAll(/[\u4e00-\u9fa5]{2,6}/g)].map((m) => m[0]));
  return [...new Set([...jd.skills, ...dutyWords.slice(0, 24)])].filter((k) => k.length >= 2);
}

/**
 * 支撑度只看被改写的 original（该条经历）本身：主档案技能栏里列过关键词，不等于这条经历支撑了它。
 * 这是 MOCK 的保守口径，宁可标 REVIEW 也不放过堆砌。
 */
export function keywordDensity(suggested: string, jd: ParsedJd, supportText: string): { value: number; supportRatio: number; hits: number } {
  const keywords = keywordsOf(jd);
  const normSuggested = normalize(suggested);
  const hits = keywords.filter((k) => normSuggested.includes(normalize(k)));
  // 内容单元：中文按双字近似词长，英文按单词；避免长技术名词把堆砌密度稀释掉
  const cjk = (suggested.match(/[\u4e00-\u9fa5]/g) ?? []).length;
  const latin = (suggested.match(/[a-zA-Z]+/g) ?? []).length;
  const tokens = Math.max(1, Math.round(cjk / 2) + latin);
  const normSupport = normalize(supportText);
  const groundedHits = hits.filter((k) => normSupport.includes(normalize(k))).length;
  return { value: hits.length / tokens, supportRatio: hits.length === 0 ? 1 : groundedHits / hits.length, hits: hits.length };
}

/** 三道闸门主入口 */
export function runGates(draft: SuggestionDraft, masterText: string, jd: ParsedJd): GateResult {
  const ground = buildGround(draft.original, masterText);
  const ungrounded = extractEntities(draft.suggested).filter((e) => !isGrounded(e, ground));
  const nli = entailment(draft.original, draft.suggested);
  const density = keywordDensity(draft.suggested, jd, draft.original);

  const reasons: string[] = [];
  const entityPassed = ungrounded.length === 0;
  if (!entityPassed) {
    reasons.push(`闸门① 引入了原文没有的信息：${ungrounded.map((e) => e.text).join('、')}，请确认是否属实`);
  }
  const nliFlag = nli.contradictionScore > 0.8;
  if (nliFlag) reasons.push(`闸门② 语义未被原文蕴含（${nli.signals.join('；')}），请核实`);
  const densityFlag = density.value > 0.4 && density.supportRatio < 0.5;
  if (densityFlag) reasons.push('闸门③ 关键词密度偏高且缺少经历支撑，请核实');

  const riskFlag: RiskFlag = !entityPassed ? 'FABRICATION' : nliFlag || densityFlag ? 'REVIEW' : 'NONE';
  return {
    entity: { passed: entityPassed, ungrounded },
    nli,
    density,
    riskFlag,
    reasons,
  };
}

export function factCheck(draft: SuggestionDraft, masterText: string, jd: ParsedJd): Suggestion {
  const g = runGates(draft, masterText, jd);
  return {
    ...draft,
    riskFlag: g.riskFlag,
    reasons: g.reasons.length ? g.reasons : ['三道闸门通过，未发现新增实体或语义夸大'],
    gate: { entity: !g.entity.passed, nli: g.nli.contradictionScore > 0.8, density: g.density.value > 0.4 && g.density.supportRatio < 0.5 },
    oneClickAdopt: g.riskFlag === 'NONE',
  };
}
