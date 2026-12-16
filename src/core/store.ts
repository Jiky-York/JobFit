/** 浏览器侧持久化（§9 数据模型的本地投影）：主档案永不覆盖，变体只存 diff */
import type { AppState } from './types';
import { createInitialState } from './seed';

const KEY = 'resume-adapter:v5';

export function loadState(): AppState {
  const fresh = createInitialState();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh;
    const saved = JSON.parse(raw) as Partial<AppState>;
    if (!saved.master || !Array.isArray(saved.variants)) return fresh;
    // master 始终取只读事实源，避免历史数据被写脏
    return { ...fresh, ...saved, master: fresh.master };
  } catch {
    return fresh;
  }
}

export function saveState(state: AppState): void {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 隐私模式下静默降级为内存态 */ }
}

export function clearState(): void {
  try { localStorage.removeItem(KEY); } catch { /* noop */ }
}

/** 铁律① 的运行时守卫：任何写入前校验主档案字节级未变 */
export function assertMasterUnchanged(prev: AppState, next: AppState): void {
  if (JSON.stringify(prev.master) !== JSON.stringify(next.master)) {
    throw new Error('MASTER_IMMUTABLE_VIOLATION: 主档案不允许被覆盖');
  }
}
