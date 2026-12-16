import type { AppState, ResumeContent, Variant, TemplateId } from './types';

export const MASTER: ResumeContent = {
  name: '张明远',
  title: '后端工程师 · 3 年经验',
  contact: { phone: '138****2046', email: 'zhangmy@example.com', city: '深圳' },
  sections: [
    {
      id: 'basic',
      title: '个人信息',
      bullets: [
        { id: 'b-basic-1', text: '张明远，后端工程师，3 年互联网服务端开发经验', confidence: 1 },
        { id: 'b-basic-2', text: '本科，计算机科学与技术，深圳', confidence: 0.92 },
      ],
    },
    {
      id: 'education',
      title: '教育经历',
      bullets: [
        { id: 'b-edu-1', text: '2016–2020 华南理工大学 计算机科学与技术 本科', confidence: 0.95 },
      ],
    },
    {
      id: 'work',
      title: '工作经历',
      bullets: [
        { id: 'b-work-1', text: '负责后端接口开发，参与了订单系统的重构。', confidence: 0.96 },
        { id: 'b-work-2', text: '使用 Java、Spring Boot 与 MySQL 支撑日均 200 万次请求。', confidence: 0.88 },
        { id: 'b-work-3', text: '协助排查线上故障，配合团队完成 Redis 缓存改造。', confidence: 0.72 },
        { id: 'b-work-4', text: '2021–2024 某电商科技有限公司 后端工程师', confidence: 0.9 },
      ],
    },
    {
      id: 'project',
      title: '项目经历',
      bullets: [
        { id: 'b-proj-1', text: '订单履约链路优化：拆分单体服务，接口平均响应从 320ms 降至 180ms。', confidence: 0.93 },
        { id: 'b-proj-2', text: '参与商品搜索服务接入 Kafka 消息队列，配合完成压测。', confidence: 0.84 },
      ],
    },
    {
      id: 'skills',
      title: '技能清单',
      bullets: [
        { id: 'b-skill-1', text: 'Java / Spring Boot / MySQL / Redis / Kafka / Docker', confidence: 0.97 },
        { id: 'b-skill-2', text: '熟悉分布式事务与接口幂等设计', confidence: 0.86 },
      ],
    },
  ],
};

export const JD_SAMPLES: { company: string; title: string; text: string; templateId: TemplateId }[] = [
  {
    company: '字节跳动',
    title: '后端开发工程师（电商）',
    templateId: 'minimal',
    text: '岗位职责：负责电商交易链路的后端服务设计与开发，持续优化高并发接口性能；参与订单系统重构，保障核心链路稳定性。任职要求：3 年以上 Java 后端经验，熟练使用 Spring Boot、MySQL、Redis，熟悉 Kafka 消息队列与分布式系统，有高并发、微服务治理经验优先；本科及以上学历。',
  },
  {
    company: '腾讯',
    title: '后台开发工程师',
    templateId: 'two-column',
    text: '负责后台服务架构设计与接口开发，保障服务高可用；优化缓存与数据库访问性能。要求：熟悉 Go / Java、Redis、MySQL，理解微服务与容器化部署（Docker / Kubernetes），具备线上故障排查能力，3 年以上经验。',
  },
  {
    company: '阿里巴巴',
    title: 'Java 研发工程师',
    templateId: 'classic',
    text: '负责交易中台 Java 服务研发，参与分布式事务与消息中间件建设；要求精通 Java、Spring Cloud、MySQL、Kafka，有大规模分布式系统和高并发治理经验，本科及以上，3 年以上相关经验。',
  },
];

function variant(id: string, name: string, company: string, templateId: TemplateId, jdText: string, idx: number): Variant {
  return {
    id,
    name,
    company,
    templateId,
    jdText,
    diff: { overrides: {} },
    status: 'draft',
    createdAt: new Date(Date.UTC(2026, 11, 1 + idx)).toISOString(),
  };
}

export function createInitialState(): AppState {
  const now = new Date();
  return {
    master: MASTER,
    variants: JD_SAMPLES.map((j, i) => variant(`v-${i + 1}`, `${j.company}-${j.title.slice(0, 4)}`, j.company, j.templateId, j.text, i)),
    activeVariantId: 'v-1',
    suggestions: {},
    jobs: [],
    events: [],
    quota: { plan: 'FREE', period: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, rewriteUsed: 0 },
    onboarded: false,
    strength: 'standard',
    flags: { exp_rewrite_strength_default: true, exp_match_score_visible: true, exp_template_order: false },
  };
}

export const PLAN_QUOTA: Record<AppState['quota']['plan'], number> = { FREE: 3, PRO: 40, VIP: 120 };
