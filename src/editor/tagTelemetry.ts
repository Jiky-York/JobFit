/**
 * 岗位画像标签行 · 上报层契约（P0-1 上线前置）
 *
 * 治理规则：事件名与属性**人工维护**，刻意不 import 任何核心层枚举（EventType / FUNNEL / REWRITE_STEPS）。
 * 这样核心层改词不会让埋点契约漂移；本文件是标签相关行为的**唯一**上报通道。
 */

/** 三事件名：任何第四种标签事件都必须先改这里，再改判读矩阵 */
export const TAG_EVENT_NAMES = [
  'profile_tag_viewed',
  'profile_tag_clicked',
  'profile_tag_corrected',
] as const;
export type TagEventName = (typeof TAG_EVENT_NAMES)[number];

/** field 的稳定取值（分析用），界面只显示中文标签，不露这些值 */
export const TAG_FIELDS = ['job', 'industry', 'stage'] as const;
export type TagField = (typeof TAG_FIELDS)[number];
export const TAG_FIELD_LABEL: Record<TagField, string> = {
  job: '岗位', industry: '行业', stage: '经验阶段',
};

interface Base { variantId: string; ts: string }

/** 可见时长口径：真实可见时长（IntersectionObserver ≥50% 面积），不是挂载时长 */
export interface TagViewed extends Base {
  type: 'profile_tag_viewed';
  tagCount: number;
  viewportMs: number;
  source: 'jd' | 'manual';
}
export interface TagClicked extends Base {
  type: 'profile_tag_clicked';
  field: TagField;
  action: 'expand' | 'edit' | 'dismiss';
}
export interface TagCorrected extends Base {
  type: 'profile_tag_corrected';
  field: TagField;
  /** from 恒为 parseJd 投影值，用于直接衡量岗位理解质量；to 为用户最终值 */
  from: string;
  to: string;
  tookMs: number;
  trigger: 'inline' | 'drawer';
}
export type TagEvent = TagViewed | TagClicked | TagCorrected;

const buffer: TagEvent[] = [];
let sink: ((e: TagEvent) => void) | null = null;

/** 宿主可选注入下游（不落库、不发网络）；测试与看板都从 readTagEvents 读同一份 */
export function setTagSink(fn: ((e: TagEvent) => void) | null): void { sink = fn; }
export function readTagEvents(): TagEvent[] { return [...buffer]; }
export function resetTagEvents(): void { buffer.length = 0; }

/**
 * 从下游持久化层恢复内存视图：替换而非追加，重复安装不会重复计数。
 * 刻意不走 sink —— 恢复不是一次新的上报，绝不二次落盘。
 */
export function hydrateTagEvents(events: readonly TagEvent[]): void {
  buffer.length = 0;
  for (const e of events) {
    if ((TAG_EVENT_NAMES as readonly string[]).includes(e.type) && e.variantId) buffer.push(e);
  }
}

/** 唯一上报通道：契约外事件名 / 无 variantId 一律拒绝，杜绝影子事件与断链漏斗 */
export function emitTagEvent(e: TagEvent): void {
  if (!(TAG_EVENT_NAMES as readonly string[]).includes(e.type)) {
    throw new Error(`标签事件不在契约内：${e.type}`);
  }
  if (!e.variantId) throw new Error('标签事件缺少 variantId，无法串成漏斗');
  buffer.push(e);
  sink?.(e);
}

/** 三事件共享 variantId 后串成的漏斗；判读矩阵只吃这里产出的三元组 */
export function tagFunnel(events: TagEvent[], variantId: string) {
  const own = events.filter((e) => e.variantId === variantId);
  const viewed = own.filter((e): e is TagViewed => e.type === 'profile_tag_viewed');
  return {
    viewed: viewed.length,
    clicked: own.filter((e) => e.type === 'profile_tag_clicked').length,
    corrected: own.filter((e) => e.type === 'profile_tag_corrected').length,
    viewportMs: viewed.reduce((n, e) => n + e.viewportMs, 0),
    manualSessions: viewed.filter((e) => e.source === 'manual').length,
  };
}

/* ───────── 可见时长：IntersectionObserver ≥50% 面积，不按挂载时长计 ───────── */

export interface VisibilityEntry { intersectionRatio: number }
export interface VisibilityObserver { observe(el: Element): void; disconnect(): void }
export type ObserverCtor = new (
  cb: (entries: VisibilityEntry[], observer: VisibilityObserver) => void,
  opts: { threshold: number },
) => VisibilityObserver;

/** 纯累加器：只把「可见」区间计入，可注入时钟做确定性验证 */
export class VisibleDuration {
  private total = 0;
  private since: number | null = null;
  constructor(private readonly now: () => number = () => Date.now()) {}
  mark(visible: boolean): void {
    const t = this.now();
    if (visible && this.since === null) this.since = t;
    else if (!visible && this.since !== null) { this.total += t - this.since; this.since = null; }
  }
  elapsed(): number { return this.total + (this.since === null ? 0 : this.now() - this.since); }
}

/**
 * 观察标签行的一次展示会话，结束时回调累计可见时长。
 * 无 IntersectionObserver 的环境（如测试 DOM）返回 0 —— 宁可记录「没看见」，也不冒充挂载时长。
 */
export function observeVisible(
  el: Element,
  onEnd: (viewportMs: number) => void,
  ctor?: ObserverCtor,
  /** 可选：可见时长快照回调，供下游在刷新中断时按真实累计时长结算，不按挂载时长冒充 */
  onCheckpoint?: (visibleMs: number) => void,
): () => void {
  const Ctor = ctor ?? (globalThis as typeof globalThis & { IntersectionObserver?: ObserverCtor }).IntersectionObserver;
  const d = new VisibleDuration();
  if (!Ctor) return () => onEnd(d.elapsed());
  const io = new Ctor((entries) => {
    for (const entry of entries) d.mark(entry.intersectionRatio >= 0.5);
    onCheckpoint?.(d.elapsed());
  }, { threshold: 0.5 });
  io.observe(el);
  return () => { io.disconnect(); const ms = d.elapsed(); onCheckpoint?.(ms); onEnd(ms); };
}
