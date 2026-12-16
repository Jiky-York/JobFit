/**
 * P1-1 · 基本信息联想输入（借鉴 WonderCV 学校/专业 combobox 的「候选即点即用」）。
 * 纯本地词表：零网络请求、零模型调用、零新增数据模型字段；
 * 写入仍走既有 onEditBasic → Variant.diff.overrides 的手改规则。
 */
import { basicKey } from './compose';

/** 只放常见用户语言词，不放任何机制词；候选顺序＝常见度 */
export const CITY_HINTS = [
  '深圳', '北京', '上海', '广州', '杭州', '成都', '南京', '武汉', '西安', '苏州',
  '重庆', '长沙', '天津', '郑州', '合肥', '厦门', '青岛', '东莞', '佛山', '宁波',
] as const;
export const ROLE_HINTS = [
  '后端工程师', '前端工程师', '全栈工程师', 'Java 工程师', '数据工程师', '算法工程师',
  '产品经理', '测试工程师', '运维工程师', '客户端工程师', '架构师', '技术负责人',
] as const;

export const HINT_FIELDS = [basicKey('title'), basicKey('city')] as const;
export type HintField = (typeof HINT_FIELDS)[number];

export function hintList(key: string): readonly string[] {
  if (key === basicKey('city')) return CITY_HINTS;
  if (key === basicKey('title')) return ROLE_HINTS;
  return [];
}
/** datalist 的 id：同一个 key 稳定可复现，避免随机 id 破坏逐态断言 */
export function hintListId(key: string): string {
  return key === basicKey('city') ? 'hint-city' : 'hint-title';
}
/**
 * 输入中的候选：先前缀后包含、稳定排序、封顶。
 * 输入为空、或已填完整值/无匹配时，仍给前几个常见项 —— 聚焦就能点选换一个，
 * 不会出现「填过之后候选永远消失」的死角。
 */
export function filterHints(list: readonly string[], value: string, limit = 6): string[] {
  const q = value.trim().toLowerCase();
  const common = [...list.slice(0, limit)];
  if (!q) return common;
  const starts = list.filter((s) => s.toLowerCase().startsWith(q));
  const contains = list.filter((s) => !s.toLowerCase().startsWith(q) && s.toLowerCase().includes(q));
  const hits = [...starts, ...contains].slice(0, limit);
  return hits.length ? hits : common;
}
/** 快选 chip：只给最前面几个，点一下直接填，不弹窗不新增输入形态 */
export function quickHints(list: readonly string[], count = 4): string[] {
  return [...list.slice(0, count)];
}
