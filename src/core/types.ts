/**
 * 领域类型（对应主提示词 §9 数据模型的浏览器侧投影）
 * 铁律：MasterProfile 唯一事实源，Variant 只存 diff，Suggestion 的 riskFlag 只能由 factcheck 层写入。
 */

export type SectionKey = 'basic' | 'education' | 'work' | 'project' | 'skills';

export interface Bullet {
  id: string;
  text: string;
  /** 解析置信度；<0.7 标黄「请核对」 */
  confidence: number;
}

export interface Section {
  id: SectionKey;
  title: string;
  bullets: Bullet[];
}

export interface ResumeContent {
  name: string;
  title: string;
  contact: { phone: string; email: string; city: string };
  sections: Section[];
}

/** 变体相对主档案的增量 diff：只覆盖 bullet 文本，绝不写回主档案 */
export interface VariantDiff {
  overrides: Record<string, string>;
}

export type TemplateId = 'minimal' | 'two-column' | 'classic';

export interface Variant {
  id: string;
  name: string;
  company: string;
  jdText: string;
  templateId: TemplateId;
  diff: VariantDiff;
  status: 'draft' | 'applied';
  createdAt: string;
  appliedAt?: string;
}

export interface ParsedJd {
  title: string;
  company: string;
  skills: string[];
  duties: string[];
  years?: number;
  education?: string;
  industry?: string;
  raw: string;
}

export type ChangeType = 'wording' | 'verb_upgrade' | 'keyword_align' | 'quantify' | 'reorder';
export type RiskFlag = 'NONE' | 'REVIEW' | 'FABRICATION';

/** AI 原始产出：不含 riskFlag —— 生成模型无权自评 */
export interface SuggestionDraft {
  id: string;
  bulletId: string;
  original: string;
  suggested: string;
  changeType: ChangeType;
  promptVersion: string;
}

/** 过完三道闸门后的建议：risk 由系统判定 */
export interface Suggestion extends SuggestionDraft {
  riskFlag: RiskFlag;
  reasons: string[];
  gate: { entity: boolean; nli: boolean; density: boolean };
  /** FABRICATION 禁止采纳；REVIEW 只能改后采纳并二次确认 */
  oneClickAdopt: boolean;
}

export interface AiJob {
  id: string;
  type: 'PARSE_JD' | 'JD_REWRITE' | 'FACT_CHECK' | 'PARSE_RESUME';
  model: string;
  promptVersion: string;
  tokens: number;
  costUsd: number;
  createdAt: string;
}

export type EventType =
  | 'IMPORT_DONE'
  | 'REWRITE_TRIGGERED'
  | 'SUGGESTION_ACCEPTED'
  | 'SUGGESTION_REJECTED'
  | 'SUGGESTION_EDITED_ACCEPTED'
  | 'EXPORT_PDF'
  | 'EXPORT_DOCX'
  | 'MARK_APPLIED';

export interface TrackEvent {
  id: string;
  type: EventType;
  ts: string;
  variantId?: string;
}

export type Plan = 'FREE' | 'PRO' | 'VIP';
export interface QuotaUsage {
  plan: Plan;
  period: string; // YYYY-MM
  rewriteUsed: number;
}

export interface AppState {
  master: ResumeContent;
  variants: Variant[];
  activeVariantId: string | null;
  suggestions: Record<string, Suggestion[]>;
  jobs: AiJob[];
  events: TrackEvent[];
  quota: QuotaUsage;
  onboarded: boolean;
  strength: 'conservative' | 'standard' | 'aggressive';
  flags: { exp_rewrite_strength_default: boolean; exp_match_score_visible: boolean; exp_template_order: boolean };
}
