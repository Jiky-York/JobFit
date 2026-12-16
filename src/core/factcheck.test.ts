import { describe, it, expect } from 'vitest';
import { runGates, factCheck, extractEntities, buildGround, isGrounded, entailment, keywordDensity, normalize, numericValues } from './factcheck';
import { parseJd } from './ai';
import { JD_SAMPLES, MASTER } from './seed';
import { allBullets } from './diff';
import type { SuggestionDraft } from './types';

const jd = parseJd(JD_SAMPLES[0]!.text, JD_SAMPLES[0]!.company);
const masterText = allBullets(MASTER).map((b) => b.text).join(' ');
const d = (suggested: string, original = '负责后端接口开发，参与了订单系统的重构。', id = 'x'): SuggestionDraft => ({
  id, bulletId: 'b-work-1', original, suggested, changeType: 'wording', promptVersion: 'jd-rewrite@5.0.0',
});

describe('实体抽取与归一', () => {
  it('抽取数字/百分比/金额/时间/公司/学校/证书/技术专有名词', () => {
    const kinds = new Set(extractEntities('2021–2024 在 字节跳动 使用 Kubernetes，QPS 提升 40%，获 PMP 认证，毕业于 北京大学，年薪 50 万').map((e) => e.kind));
    expect(kinds).toEqual(new Set(['number', 'org', 'school', 'cert', 'tech']));
  });
  it('归一化去空格并统一百分号', () => {
    expect(normalize('Spring Boot ％ ')).toBe('springboot%');
    expect(numericValues('320ms 降至 180ms，下降 40%')).toEqual(['320', '180', '40']);
  });
  it('同义词归一：k8s 与 kubernetes 同源', () => {
    const g = buildGround('使用 Kubernetes 部署服务', masterText);
    expect(isGrounded(extractEntities('熟悉 k8s 编排')[0]!, g)).toBe(true);
  });
  it('泛化概念不作为实体（避免误杀）', () => {
    expect(extractEntities('高并发微服务治理').some((e) => e.kind === 'tech')).toBe(false);
  });
});

describe('闸门① 数字/实体白名单', () => {
  it('原文没有的数字 → FABRICATION 硬拦', () => {
    const r = runGates(d('主导高并发后端接口设计，使接口响应下降 40%。'), masterText, jd);
    expect(r.riskFlag).toBe('FABRICATION');
    expect(r.entity.ungrounded.map((e) => e.norm)).toContain('40');
  });
  it('原文已有数字重述 → 通过闸门①', () => {
    const o = '拆分单体服务，接口平均响应从 320ms 降至 180ms。';
    const r = runGates(d('订单履约链路优化：拆分单体服务，接口平均响应从 320ms 降至 180ms，保障稳定性。', o), masterText, jd);
    expect(r.entity.passed).toBe(true);
  });
  it('主档案中有依据的实体 → 允许', () => {
    const r = runGates(d('负责接口开发，使用 Java、Spring Boot 与 MySQL 支撑请求。'), masterText, jd);
    expect(r.entity.passed).toBe(true);
  });
  it('编造证书/学校/公司 → 全部拦下', () => {
    for (const s of ['获 PMP 认证', '毕业于 北京大学', '曾在 字节跳动 任职']) {
      expect(runGates(d(`负责接口开发，${s}。`), masterText, jd).riskFlag).toBe('FABRICATION');
    }
  });
  it('闸门① 优先于闸门②/③', () => {
    const r = runGates(d('主导高并发接口设计，加入字节跳动使性能提升 99%。'), masterText, jd);
    expect(r.riskFlag).toBe('FABRICATION');
  });
});

describe('闸门② NLI 蕴含校验', () => {
  it('参与→主导 标 REVIEW', () => {
    const r = runGates(d('主导后端接口开发，参与订单系统重构。'), masterText, jd);
    expect(r.nli.contradictionScore).toBeGreaterThan(0.8);
    expect(r.riskFlag).toBe('REVIEW');
    expect(r.nli.signals[0]).toContain('参与→主导');
  });
  it('保守措辞清理不触发', () => {
    expect(entailment('参与了订单系统重构', '参与订单系统重构').contradictionScore).toBe(0);
  });
  it('新增成果声明（使…下降 N%）触发', () => {
    expect(entailment('优化接口', '使接口响应下降 320%').signals.length).toBeGreaterThan(0);
  });
});

describe('闸门③ 关键词堆砌', () => {
  it('高密度且无经历支撑 → REVIEW', () => {
    const r = runGates(d('Java Spring Boot MySQL Redis Kafka 微服务 高并发 分布式治理 全链路'), masterText, jd);
    expect(r.density.value).toBeGreaterThan(0.4);
    expect(r.density.supportRatio).toBeLessThan(0.5);
    expect(r.riskFlag).toBe('REVIEW');
  });
  it('密度正常不触发', () => {
    expect(keywordDensity('负责后端接口开发，参与订单系统重构。', jd, '负责后端接口开发，参与了订单系统的重构。').value).toBeLessThan(0.4);
  });
});

describe('合并与建议面', () => {
  it('LLM 不自评：factCheck 用系统判定覆盖 riskFlag，并给出人话理由', () => {
    const s = factCheck(d('负责后端接口开发，参与订单系统重构。'), masterText, jd);
    expect(s.riskFlag).toBe('NONE');
    expect(s.oneClickAdopt).toBe(true);
    expect(s.reasons[0]).toContain('三道闸门通过');
  });
  it('FABRICATION 禁采纳；REVIEW 需改后采纳并二次确认', () => {
    expect(factCheck(d('主导接口设计，使响应下降 40%。'), masterText, jd).oneClickAdopt).toBe(false);
    expect(factCheck(d('主导后端接口开发，参与订单系统重构。'), masterText, jd).oneClickAdopt).toBe(false);
  });
  it('三闸门命中标记可追溯', () => {
    const s = factCheck(d('主导接口设计，加入字节跳动，性能提升 99%。'), masterText, jd);
    expect(s.gate.entity).toBe(true);
    expect(s.gate.nli).toBe(true);
  });
});
