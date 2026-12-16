/**
 * 三指标判读层（§8.2）：与上报层分离，只读 tagFunnel 产出的三元组，不写任何事件。
 * 治理硬约束：任何「标签好不好」的结论都必须带 triple；单看修正率一律不下结论。
 * 刻意不 import 核心层枚举，也不引用 10 人评审团评分表（两张表互不举证）。
 */

export interface TagTriple {
  viewed: number;
  clicked: number;
  corrected: number;
  viewportMs: number;
  manualSessions: number;
}

/** 口径集中于此，改阈值必须改这里而非改每条结论 */
export const VERDICT_THRESHOLDS = {
  correctionHigh: 0.3,      // 每次展示的修正次数
  dwellHighMs: 3000,        // 每次展示的平均可见时长
  clicksHighPerView: 1,     // 每次展示的点击次数
} as const;

export type VerdictKey = 'no_data' | 'unseen' | 'accurate' | 'weak_read' | 'usable';

export interface Verdict {
  key: VerdictKey;
  title: string;
  read: string;
  action: string;
  /** 结论的证据：三元组 + 三个归一化标量，缺一不可 */
  triple: {
    viewed: number;
    clicked: number;
    corrected: number;
    viewportMs: number;
    correctionRate: number;
    dwellMsPerView: number;
    clicksPerView: number;
  };
}

/** §8.2 判读矩阵的四行，供看板展示与逐态断言共用（唯一合法结论来源） */
export const VERDICT_ROWS: { correction: string; dwell: string; click: string; key: VerdictKey; conclusion: string; action: string }[] = [
  { correction: '低', dwell: '低', click: '低', key: 'unseen', conclusion: '没人看', action: '改信息架构/位置，不动岗位识别' },
  { correction: '低', dwell: '高', click: '高', key: 'accurate', conclusion: '确实准', action: '可解读为理解够好' },
  { correction: '高', dwell: '任意', click: '高', key: 'weak_read', conclusion: '岗位识别偏弱', action: '优先优化岗位识别' },
  { correction: '中', dwell: '中', click: '中', key: 'usable', conclusion: '可用但无感', action: '暂不动，观察已投递数' },
];

/** 把三元组归一化成可比较的三个标量；无展示会话时全部为 0，绝不伪造停留 */
export function tripleScalars(t: TagTriple): Verdict['triple'] {
  const viewed = Math.max(0, t.viewed);
  // 没有展示会话时，点击/修正/停留都不算证据：绝不伪造「看过但没改」
  const live = viewed > 0 ? 1 : 0;
  return {
    viewed,
    clicked: Math.max(0, t.clicked) * live,
    corrected: Math.max(0, t.corrected) * live,
    viewportMs: Math.max(0, t.viewportMs) * live,
    correctionRate: viewed ? Math.max(0, t.corrected) / viewed : 0,
    dwellMsPerView: viewed ? Math.max(0, t.viewportMs) / viewed : 0,
    clicksPerView: viewed ? Math.max(0, t.clicked) / viewed : 0,
  };
}

export function judgeTagTriple(t: TagTriple): Verdict {
  const triple = tripleScalars(t);
  const base = { triple };
  if (triple.viewed === 0) {
    return {
      ...base, key: 'no_data', title: '暂无数据，不下结论',
      read: '还没有一次标签展示记录，「准不准」和「有没有人看」都无法区分。',
      action: '先跑灰度，收集看见 / 点击 / 修正三元组',
    };
  }
  const highCorrection = triple.correctionRate >= VERDICT_THRESHOLDS.correctionHigh;
  const highDwell = triple.dwellMsPerView >= VERDICT_THRESHOLDS.dwellHighMs;
  const highClick = triple.clicksPerView >= VERDICT_THRESHOLDS.clicksHighPerView;

  let row = VERDICT_ROWS.find((r) => r.key === 'usable')!;
  if (highCorrection && highClick) row = VERDICT_ROWS.find((r) => r.key === 'weak_read')!;
  else if (!highCorrection && !highDwell && !highClick) row = VERDICT_ROWS.find((r) => r.key === 'unseen')!;
  else if (!highCorrection && highDwell && highClick) row = VERDICT_ROWS.find((r) => r.key === 'accurate')!;

  return {
    ...base,
    key: row.key,
    title: row.conclusion,
    read: `修正 ${triple.corrected} / 点击 ${triple.clicked} / 被看见 ${triple.viewed} 次 · 累计可见 ${Math.round(triple.viewportMs)} 毫秒。${row.conclusion}。`,
    action: row.action,
  };
}

/** 用户语言事件名：看板最近事件表用，避免开发态看板与编辑页共用机制词 */
export const TAG_EVENT_LABEL: Record<string, string> = {
  profile_tag_viewed: '看了一眼标签',
  profile_tag_clicked: '点了标签',
  profile_tag_corrected: '改了标签',
};
