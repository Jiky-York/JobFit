import type { QuotaUsage } from './types';
import { PLAN_QUOTA } from './seed';

export interface QuotaResult {
  allowed: boolean;
  remaining: number;
  code?: 'QUOTA_EXCEEDED';
  message: string;
}

/** 配额只卡 AI 调用，档案/变体/导出/标记投递均不消耗（§18） */
export function checkQuota(usage: QuotaUsage, period: string): QuotaResult {
  const effective = usage.period === period ? usage : { ...usage, period, rewriteUsed: 0 };
  const limit = PLAN_QUOTA[effective.plan];
  const remaining = Math.max(0, limit - effective.rewriteUsed);
  if (remaining === 0) {
    return { allowed: false, remaining: 0, code: 'QUOTA_EXCEEDED', message: `本月 ${limit} 次 JD 改写已用完，可升级套餐或等待下月重置` };
  }
  return { allowed: true, remaining, message: `本月剩余 ${remaining} 次 JD 改写` };
}

/** 幂等键：resumeHash + jdHash（§18 中间件链 checkQuota → idempotency → handler） */
export function idempotencyKey(resumeHash: string, jdHash: string): string {
  return `${resumeHash}:${jdHash}`;
}

export function hashText(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
