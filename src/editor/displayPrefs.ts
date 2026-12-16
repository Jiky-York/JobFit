/**
 * 详情页排版微调（借鉴全民简历 §3.11 三个 slider + 重置）。
 * 纯 UI 显示偏好：独立 key，不进 ResumeContent、不进 editorState 结构、不写 Variant.diff。
 * 三个 slider 直接充当渲染基线，压缩引擎的降级比例仍乘在这套基线上（两者不打架）。
 */
import { densityVars, type DensityMode } from './renderControl';
import type { LayoutBaseline } from './layoutEngine';

export const PREFS_KEY = 'resume-adapter:displayprefs:v1';
export interface DisplayPrefs {
  /** 模块上下间距 px（全民简历 5–50） */
  gapPx: number;
  /** 行间距（全民简历 1.3–2.2） */
  leading: number;
  /** 页面上下边距 px（全民简历 10–80） */
  padPx: number;
}
export const PREFS_LIMITS = {
  gap: { min: 5, max: 50, step: 1 },
  leading: { min: 1.3, max: 2.2, step: 0.05 },
  pad: { min: 10, max: 80, step: 1 },
} as const;
/** 与 styles.css / densityVars 的未压缩基线一致 */
export const DEFAULT_PREFS: DisplayPrefs = { gapPx: 5, leading: 1.72, padPx: 38 };

function clampNum(n: unknown, min: number, max: number, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
export function normalizePrefs(raw: unknown): DisplayPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS };
  const x = raw as Partial<DisplayPrefs>;
  return {
    gapPx: clampNum(x.gapPx, PREFS_LIMITS.gap.min, PREFS_LIMITS.gap.max, DEFAULT_PREFS.gapPx),
    leading: clampNum(x.leading, PREFS_LIMITS.leading.min, PREFS_LIMITS.leading.max, DEFAULT_PREFS.leading),
    padPx: clampNum(x.padPx, PREFS_LIMITS.pad.min, PREFS_LIMITS.pad.max, DEFAULT_PREFS.padPx),
  };
}
export function loadPrefs(): DisplayPrefs {
  try { return normalizePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null')); }
  catch { return { ...DEFAULT_PREFS }; }
}
export function savePrefs(p: DisplayPrefs): void {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* 隐私模式下内存态降级 */ }
}
export function clearPrefs(): void {
  try { localStorage.removeItem(PREFS_KEY); } catch { /* noop */ }
}
/**
 * 把 slider 值变成渲染基线；spacing / density 只提供字号基线，其余三项由 slider 接管。
 * 与 layoutVars 共用同一个 LayoutBaseline 形状，压缩时天然按当前基线等比收紧。
 */
export function prefsBaseline(p: DisplayPrefs | null, spacing: number, density: DensityMode): LayoutBaseline {
  const d = densityVars(spacing, density);
  return {
    gap: p?.gapPx ?? d.gap,
    fontSize: d.fontSize,
    lineHeight: p?.leading ?? d.lineHeight,
    padY: p?.padPx ?? d.padY,
    headingFontPx: 12.5,
  };
}
