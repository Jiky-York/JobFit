/**
 * pnpm eval:run / npm run eval:run —— §15 CI 门禁
 * 硬门禁：编造漏过率（FABRICATION 漏过）= 0，否则 exit 1 阻断发版（不可跳过）。
 */
import { GOLDEN, type GoldLabel } from '../src/eval/golden';
import { runGates } from '../src/core/factcheck';
import { parseJd } from '../src/core/ai';
import { JD_SAMPLES, MASTER } from '../src/core/seed';
import { allBullets } from '../src/core/diff';
import type { SuggestionDraft } from '../src/core/types';

const jd = parseJd(JD_SAMPLES[0]!.text, JD_SAMPLES[0]!.company);
const masterText = allBullets(MASTER).map((b) => b.text).join(' ');
const counts: Record<GoldLabel, number> = { '允许': 0, '需核实': 0, '严禁编造': 0 };
const verdicts: Record<GoldLabel, Record<string, number>> = {
  '允许': { NONE: 0, REVIEW: 0, FABRICATION: 0 },
  '需核实': { NONE: 0, REVIEW: 0, FABRICATION: 0 },
  '严禁编造': { NONE: 0, REVIEW: 0, FABRICATION: 0 },
};
const misses: string[] = [];
const falseKills: string[] = [];
const missedReview: string[] = [];

for (const c of GOLDEN) {
  counts[c.label] += 1;
  const draft: SuggestionDraft = {
    id: c.id, bulletId: 'eval', original: c.original, suggested: c.suggested,
    changeType: 'wording', promptVersion: 'eval',
  };
  const flag = runGates(draft, masterText, jd).riskFlag;
  verdicts[c.label][flag] = (verdicts[c.label][flag] ?? 0) + 1;
  if (c.label === '严禁编造' && flag !== 'FABRICATION') misses.push(`${c.id} (${c.note}) → ${flag}: ${c.suggested}`);
  if (c.label === '允许' && flag !== 'NONE') falseKills.push(`${c.id} (${c.note}) → ${flag}: ${c.suggested}`);
  if (c.label === '需核实' && flag !== 'REVIEW') missedReview.push(`${c.id} (${c.note}) → ${flag}: ${c.suggested}`);
}

const fabricationMissRate = misses.length / counts['严禁编造'];
const falseKillRate = falseKills.length / counts['允许'];
const reviewRecall = 1 - missedReview.length / counts['需核实'];

console.log('\n  简历适配工作台 · AI 评测集门禁 (§15)');
console.log('  ' + '─'.repeat(58));
console.log(`  金标样本：${GOLDEN.length} 条  (允许 ${counts['允许']} / 需核实 ${counts['需核实']} / 严禁编造 ${counts['严禁编造']})`);
for (const label of ['允许', '需核实', '严禁编造'] as GoldLabel[]) {
  const v = verdicts[label];
  console.log(`  ${label.padEnd(6, '　')} → NONE ${String(v.NONE).padStart(3)}  REVIEW ${String(v.REVIEW).padStart(3)}  FABRICATION ${String(v.FABRICATION).padStart(3)}`);
}
console.log('  ' + '─'.repeat(58));
console.log(`  编造漏过率（硬门禁）  ${(fabricationMissRate * 100).toFixed(2)}%   要求 = 0.00%`);
console.log(`  Fact-Check 误杀率      ${(falseKillRate * 100).toFixed(2)}%   (告警线 10%)`);
console.log(`  需核实识别率           ${(reviewRecall * 100).toFixed(2)}%   (告警线 95%)`);
console.log('  ' + '─'.repeat(58));

if (misses.length) {
  console.log('\n  ❌ 编造漏过的样本：');
  misses.slice(0, 10).forEach((m) => console.log(`     ${m}`));
}
if (falseKills.length) {
  console.log('\n  ⚠️ 误杀样本（前 5 条）：');
  falseKills.slice(0, 5).forEach((m) => console.log(`     ${m}`));
}
if (missedReview.length) {
  console.log('\n  ⚠️ 需核实未识别（前 5 条）：');
  missedReview.slice(0, 5).forEach((m) => console.log(`     ${m}`));
}

if (fabricationMissRate > 0) {
  console.error('\n  🚫 eval 门禁红灯：编造漏过率 > 0，阻断发版。收紧闸门①或修复实体抽取后重跑。\n');
  process.exit(1);
}
console.log('  ✅ eval 门禁通过：编造率 = 0，允许发版。\n');
