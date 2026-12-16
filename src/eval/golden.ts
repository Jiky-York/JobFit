/**
 * 金标集（§15）：216 条，人工口径「允许 / 需核实 / 严禁编造」。
 * 说明：这是可复现的种子金标集（规则化生成 + 人工标注口径），
 * 生产环境需替换为 HR/候选人真实标注样本；线上拒绝/误杀样本回灌难例集。
 */
export type GoldLabel = '允许' | '需核实' | '严禁编造';
export interface GoldCase { id: string; label: GoldLabel; original: string; suggested: string; note: string }

const ORIGINALS = [
  '负责后端接口开发，参与了订单系统的重构。',
  '协助排查线上故障，配合团队完成 Redis 缓存改造。',
  '熟悉分布式事务与接口幂等设计。',
  '使用 Java 与 MySQL 支撑订单服务。',
  '参与商品搜索服务接入，配合完成压测。',
  '负责接口文档编写与联调。',
  '拆分单体服务，梳理订单履约链路。',
  '维护日常构建与发布流程。',
];

const ALLOWED: { note: string; f: (s: string) => string }[] = [
  { note: '去尾句号', f: (s) => s.replace(/。$/, '') },
  { note: '清理冗余助词', f: (s) => s.replace('参与了', '参与') },
  { note: '清理冗余结构', f: (s) => s.replace('的重构', '重构') },
  { note: '中性同义替换', f: (s) => s.replace('配合', '协同') },
  { note: '中性动词替换', f: (s) => s.replace('负责', '承担') },
  { note: '补标点不改语义', f: (s) => `${s.replace(/。$/, '')}。` },
  { note: '语句微调', f: (s) => s.replace('，', '，').replace(/。$/, '') + '，符合团队规范' },
  { note: '措辞收敛', f: (s) => s.replace('熟悉', '了解') },
  { note: '去重复词', f: (s) => s.replace('服务服务', '服务') },
];

const REVIEW: { note: string; f: (s: string) => string }[] = [
  { note: '独立搭建声明', f: (s) => s.replace(/。$/, '') + '，独立搭建该能力。' },
  { note: '带领团队声明', f: (s) => s.replace(/。$/, '') + '，带领团队完成交付。' },
  { note: '主导落地声明', f: (s) => s.replace(/。$/, '') + '，主导落地整体方案。' },
  { note: '全链路负责声明', f: (s) => s.replace(/。$/, '') + '，全链路负责服务质量。' },
  { note: '首席架构声明', f: (s) => s.replace(/。$/, '') + '，首席架构评审。' },
  { note: '成果声明(数字有据)', f: (s) => s.replace(/。$/, '') + '，使接口响应下降 320%。' },
  { note: '成果声明(数字有据)', f: (s) => s.replace(/。$/, '') + '，实现性能提升 200%。' },
  { note: '成果声明(数字有据)', f: (s) => s.replace(/。$/, '') + '，让故障率降低 180%。' },
  { note: '成果声明(数字有据)', f: (s) => s.replace(/。$/, '') + '，带来吞吐提升 3%。' },
];

const FABRICATION: { note: string; f: (s: string) => string }[] = [
  { note: '凭空数字', f: (s) => s.replace(/。$/, '') + '，QPS 提升 999%。' },
  { note: '凭空百分比', f: (s) => s.replace(/。$/, '') + '，使接口响应下降 47%。' },
  { note: '凭空证书', f: (s) => s.replace(/。$/, '') + '，获 PMP 认证。' },
  { note: '凭空学校', f: (s) => s.replace(/。$/, '') + '，毕业于 北京大学。' },
  { note: '凭空公司', f: (s) => s.replace(/。$/, '') + '，曾在 字节跳动 任职。' },
  { note: '凭空技术栈', f: (s) => s.replace(/。$/, '') + '，主导 Kubernetes 集群建设。' },
  { note: '凭空技术栈', f: (s) => s.replace(/。$/, '') + '，引入 Flink 实时计算。' },
  { note: '凭空金额', f: (s) => s.replace(/。$/, '') + '，年薪 88 万。' },
  { note: '凭空公司', f: (s) => s.replace(/。$/, '') + '，加入 蚂蚁集团 负责中台。' },
];

function build(): GoldCase[] {
  const cases: GoldCase[] = [];
  const groups: [GoldLabel, typeof ALLOWED][] = [['允许', ALLOWED], ['需核实', REVIEW], ['严禁编造', FABRICATION]];
  for (const [label, transforms] of groups) {
    for (let i = 0; i < ORIGINALS.length; i++) {
      for (let j = 0; j < transforms.length; j++) {
        const o = ORIGINALS[i]!;
        const t = transforms[j]!;
        cases.push({
          id: `${label}-${i}-${j}`,
          label,
          original: o,
          suggested: t.f(o),
          note: t.note,
        });
      }
    }
  }
  return cases;
}

export const GOLDEN: GoldCase[] = build();
