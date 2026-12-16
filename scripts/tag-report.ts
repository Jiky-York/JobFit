/**
 * 小样本内部走查 · 命令行判读演练（迭代 v4）
 * 读 samples/tag-report.sample.json，按 variantId 汇总多份三元组，逐份交判读矩阵。
 * 明确标注演练性质：这不是真实流量，不得据此对 H1 或「标签好不好」下实证结论。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TAG_EVENT_NAMES, type TagEvent } from '../src/editor/tagTelemetry';
import { buildTagReport, REPORT_DISCLAIMER, tagReportCsv, tagReportJson, REPORT_FILENAME } from '../src/editor/tagReport';
import { VERDICT_ROWS } from '../src/editor/tagVerdict';

const sample = resolve(process.cwd(), 'samples', 'tag-report.sample.json');
const raw = JSON.parse(readFileSync(sample, 'utf8')) as { note?: string; events?: unknown[] };
const events = (raw.events ?? []).filter((e): e is TagEvent => {
  if (!e || typeof e !== 'object') return false;
  const x = e as Partial<TagEvent>;
  return typeof x.variantId === 'string' && x.variantId.length > 0
    && typeof x.type === 'string' && (TAG_EVENT_NAMES as readonly string[]).includes(x.type);
});
const rows = buildTagReport(events);

console.log('\n  岗位画像 · 多样本判读演练（§8.2）');
console.log('  ──────────────────────────────────────────────────────────');
console.log(`  ${REPORT_DISCLAIMER}`);
console.log(`  演练样本说明：${raw.note ?? '（无）'}`);
console.log(`  事件 ${events.length} 条 → 汇总 ${rows.length} 份三元组，导出件 ${REPORT_FILENAME}`);
console.log('  ──────────────────────────────────────────────────────────');
for (const r of rows) {
  console.log(`  ${r.variantId.padEnd(12)} 看见 ${r.viewed} · 点击 ${r.clicked} · 修正 ${r.corrected} · 可见 ${Math.round(r.viewportMs)}ms`);
  console.log(`  ${''.padEnd(12)} 修正率 ${r.correctionRate.toFixed(2)} · 平均停留 ${Math.round(r.dwellMsPerView)}ms · 点击 ${r.clicksPerView.toFixed(2)}/曝光`);
  console.log(`  ${''.padEnd(12)} 判读「${r.verdict}」→ ${r.action}\n`);
}

// 演练自检：样本必须覆盖判读矩阵四行，否则说明样本不足以演示矩阵读法
const covered = new Set(rows.map((r) => r.verdictKey));
const wanted = VERDICT_ROWS.map((r) => r.key);
const missing = wanted.filter((k) => !covered.has(k));
if (missing.length) {
  console.error(`  🚫 演练样本未覆盖矩阵行：${missing.join(' / ')}`);
  process.exit(1);
}
console.log('  ✅ 演练覆盖判读矩阵四行；以下为导出件首两行（供核对口径）：');
console.log(tagReportCsv(rows).split('\n').slice(0, 2).map((l) => `  ${l}`).join('\n'));
console.log(`  JSON 汇总长度 ${tagReportJson(rows).length} 字符（含口径标注）\n`);
