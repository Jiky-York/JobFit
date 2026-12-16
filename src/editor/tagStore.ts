/**
 * 三事件上报的「下游持久化」层（迭代 v3）：本地汇总，不发网络、不接数仓、不落服务端。
 * 解决 v2 遗留的灰度唯一硬阻断：刷新后 readTagEvents() 不再被清空，三元组可累积。
 *
 * 会话边界（回答 v2 §10）：
 *  - 一次展示会话 = 标签行在 AI 抽屉里的一次挂载，结束于关闭抽屉 / 切变体 / 组件卸载。
 *  - 切变体不合并会话：variantId 变化即开启新快照，旧会话在 cleanup 时按旧 variantId 结算。
 *  - 刷新属于「中断」：用 IntersectionObserver ≥50% 累计的 visibleMs 快照补发一次 viewed，
 *    绝不按 Date.now() - openedAt 的挂载时长冒充可见时长。
 */
import {
  TAG_EVENT_NAMES, TAG_FIELDS, emitTagEvent, hydrateTagEvents, setTagSink, type TagEvent,
} from './tagTelemetry';

export const TAG_EVENTS_KEY = 'resume-adapter:tagevents:v1';
export const TAG_SESSION_KEY = 'resume-adapter:tagsession:v1';
/** 离线演示的存储上限：只保留最近 N 条，防止本地无限增长 */
export const TAG_EVENT_LIMIT = 500;

export interface TagSession {
  variantId: string;
  visibleMs: number;
  source: 'jd' | 'manual';
  openedAt: string;
}

function parse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

/** 坏数据不进入漏斗：契约外事件名 / 无 variantId 一律丢弃 */
export function readStoredTagEvents(): TagEvent[] {
  const raw = parse<unknown>(safeGet(TAG_EVENTS_KEY), []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((e): e is TagEvent => {
    if (!e || typeof e !== 'object') return false;
    const x = e as Partial<TagEvent>;
    return typeof x.variantId === 'string' && x.variantId.length > 0
      && typeof x.type === 'string' && (TAG_EVENT_NAMES as readonly string[]).includes(x.type);
  }).slice(-TAG_EVENT_LIMIT);
}

export function appendTagEvent(e: TagEvent): void {
  if (!(TAG_EVENT_NAMES as readonly string[]).includes(e.type) || !e.variantId) return;
  const next = [...readStoredTagEvents(), e].slice(-TAG_EVENT_LIMIT);
  safeSet(TAG_EVENTS_KEY, JSON.stringify(next));
}

export function readSession(): TagSession | null {
  const s = parse<TagSession | null>(safeGet(TAG_SESSION_KEY), null);
  if (!s || typeof s.variantId !== 'string' || !s.variantId || typeof s.visibleMs !== 'number') return null;
  return {
    variantId: s.variantId,
    visibleMs: Math.max(0, s.visibleMs),
    source: s.source === 'manual' ? 'manual' : 'jd',
    openedAt: typeof s.openedAt === 'string' ? s.openedAt : new Date().toISOString(),
  };
}

export function saveSession(s: TagSession | null): void {
  if (!s) { safeRemove(TAG_SESSION_KEY); return; }
  safeSet(TAG_SESSION_KEY, JSON.stringify(s));
}

/** 会话开始：只记边界与归零的累计可见时长，不记任何时长推断 */
export function openSession(variantId: string): void {
  if (!variantId) return;
  saveSession({ variantId, visibleMs: 0, source: 'jd', openedAt: new Date().toISOString() });
}

/** 每次可见状态变化写一次真实累计值；单调不回退 */
export function checkpointVisible(visibleMs: number): void {
  const s = readSession();
  if (!s || !Number.isFinite(visibleMs)) return;
  const ms = Math.max(0, visibleMs);
  if (ms <= s.visibleMs) return;
  saveSession({ ...s, visibleMs: ms });
}

export function markSessionManual(): void {
  const s = readSession();
  if (s) saveSession({ ...s, source: 'manual' });
}

/** 正常结算：走唯一上报通道 emitTagEvent（sink 自动落盘），随后清快照 */
export function settleSession(variantId: string, viewportMs: number, source: 'jd' | 'manual'): void {
  saveSession(null);
  if (!variantId) return;
  emitTagEvent({
    type: 'profile_tag_viewed', variantId, tagCount: TAG_FIELDS.length,
    viewportMs: Math.max(0, viewportMs), source, ts: new Date().toISOString(),
  });
}

/** 刷新中断补结算：只用快照里的真实可见时长；无快照、无 variantId 一律不补 */
export function recoverInterruptedSession(): void {
  const s = readSession();
  if (!s) return;
  settleSession(s.variantId, s.visibleMs, s.source);
}

/** 安装下游：恢复内存视图 → 装 sink → 补结算中断会话。重复安装不会重复计数 */
export function installTagStore(): void {
  hydrateTagEvents(readStoredTagEvents());
  setTagSink(appendTagEvent);
  recoverInterruptedSession();
}

export function clearTagStore(): void {
  safeRemove(TAG_EVENTS_KEY);
  safeRemove(TAG_SESSION_KEY);
  setTagSink(null);
}

function safeGet(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k: string, v: string): void { try { localStorage.setItem(k, v); } catch { /* 隐私模式内存态降级 */ } }
function safeRemove(k: string): void { try { localStorage.removeItem(k); } catch { /* noop */ } }
