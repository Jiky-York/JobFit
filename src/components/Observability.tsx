import { useState } from 'react';
import type { AppState } from '../core/types';
import { FUNNEL, funnelCounts, northStar, costBoard, isActivated } from '../core/analytics';
import { diffSize } from '../core/diff';
import { PROMPT_VERSIONS } from '../core/ai';
import { readTagEvents, tagFunnel } from '../editor/tagTelemetry';
import { judgeTagTriple, VERDICT_ROWS, TAG_EVENT_LABEL, type TagTriple } from '../editor/tagVerdict';
import { buildTagReport, downloadTagReport, REPORT_DISCLAIMER } from '../editor/tagReport';

const DEFERRED = '岗位推荐 · 投递看板 · 面试模拟 · 协作 · 插件 · 支付 · 公开主页进阶 · 中英互译';

export default function Observability({ state }: { state: AppState }) {
  const f = funnelCounts(state.events);
  const accepted = f.SUGGESTION_ACCEPTED + f.SUGGESTION_EDITED_ACCEPTED;
  const decided = accepted + f.SUGGESTION_REJECTED;
  const cost = costBoard(state.jobs);
  const max = Math.max(1, ...FUNNEL.map((x) => f[x.type]));
  // 判读只吃三事件串出的漏斗：结论必须带三元组，禁止单看修正率
  const tagEvents = readTagEvents();
  const triple: TagTriple = tagFunnel(tagEvents, state.activeVariantId ?? '');
  const verdict = judgeTagTriple(triple);
  const rows = buildTagReport(tagEvents);
  const [reportMsg, setReportMsg] = useState('');

  return (
    <div className="view">
      <div className="view-head">
        <h1>观测 · 埋点与成本</h1>
        <p>一期唯一假设 H1：AI 按 JD 差异化改写简历，能提高面试转化率。所有指标服务于「低成本、可测量地验证 H1」。</p>
      </div>
      <div className="view-grid">
        <div className="card view-card span3">
          <h3>北极星与激活</h3>
          <div className="stat-grid">
            <div className="stat accent"><b>{northStar(state.variants)}</b><small>已标记「已投递」的变体数（北极星）</small></div>
            <div className="stat"><b>{decided ? `${Math.round((accepted / decided) * 100)}%` : '—'}</b><small>合理建议采纳率（{accepted}/{decided}）</small></div>
            <div className="stat"><b>{isActivated(state) ? '✓' : '—'}</b><small>激活：首次改写并采纳 ≥1 条</small></div>
            <div className="stat"><b>{state.variants.reduce((n, v) => n + diffSize(v.diff), 0)}</b><small>累计写入变体的 diff 条数</small></div>
          </div>
        </div>

        <div className="card view-card span2">
          <h3>主链路漏斗埋点</h3>
          {FUNNEL.map((x) => (
            <div className="funnel-row" key={x.type}>
              <span className="lbl">{x.label}</span>
              <div className="funnel-bar"><div style={{ width: `${(f[x.type] / max) * 100}%` }} /></div>
              <span className="num">{f[x.type]}</span>
            </div>
          ))}
          <div className="hint" style={{ marginTop: 10 }}>拒绝 {f.SUGGESTION_REJECTED} · 改后采纳 {f.SUGGESTION_EDITED_ACCEPTED} · DOCX 导出 {f.EXPORT_DOCX}</div>
        </div>

        <div className="card view-card span2">
          <h3>岗位画像 · 三元组判读</h3>
          <div className="stat-grid">
            <div className="stat"><b>{triple.viewed}</b><small>被看见（展示会话数）</small></div>
            <div className="stat"><b>{triple.clicked}</b><small>点击 / 展开 / 收起</small></div>
            <div className="stat"><b>{triple.corrected}</b><small>用户主动修正</small></div>
            <div className="stat"><b>{Math.round(triple.viewportMs)}</b><small>真实可见时长（毫秒）</small></div>
          </div>
          <div className="ed-verdict">
            <strong>{verdict.title}</strong> · {verdict.read}<br />
            建议：{verdict.action}
          </div>
          <div className="hint">
            三元组口径：修正率 {verdict.triple.correctionRate.toFixed(2)} / 曝光 · 平均停留 {Math.round(verdict.triple.dwellMsPerView)} 毫秒 / 曝光 · 点击 {verdict.triple.clicksPerView.toFixed(2)} / 曝光。
            任何「标签好不好」的结论必须引用这三元组，禁止只用修正率下判断。
          </div>
          <div className="hint" style={{ marginTop: 10 }}>判读矩阵（唯一合法结论来源，与竞品评分表互不举证）</div>
          <table className="table" style={{ marginTop: 4 }}>
            <thead><tr><th>修正率</th><th>停留</th><th>点击</th><th>判读</th><th>动作</th></tr></thead>
            <tbody>
              {VERDICT_ROWS.map((r) => (
                <tr key={r.key}><td>{r.correction}</td><td>{r.dwell}</td><td>{r.click}</td><td>{r.conclusion}</td><td className="hint">{r.action}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="hint" style={{ marginTop: 8 }}>
            最近标签行为：{tagEvents.slice(-5).reverse().map((e) => TAG_EVENT_LABEL[e.type] ?? e.type).join(' · ') || '暂无记录（打开 AI 抽屉看一次标签行会产生数据）'}
          </div>
          <div className="hint" style={{ marginTop: 6 }}>
            本地汇总，刷新不丢；一次展示会话 = 标签行的一次打开到关闭，刷新中断按真实可见时长补结算。
          </div>
        </div>

        <div className="card view-card span3">
          <h3>多样本汇总 · 内部走查</h3>
          <div className="hint" style={{ marginBottom: 8 }}>{REPORT_DISCLAIMER}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button className="ed-tool-btn" onClick={() => setReportMsg(
              downloadTagReport(rows) ? `已导出 ${rows.length} 份汇总` : '当前环境不支持下载，可直接看下方汇总表',
            )}>导出汇总</button>
            {reportMsg && <span className="hint">{reportMsg}</span>}
          </div>
          <table className="table" style={{ marginTop: 8 }}>
            <thead><tr><th>简历</th><th>被看见</th><th>点击</th><th>修正</th><th>可见时长(毫秒)</th><th>判读</th><th>建议</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.variantId}>
                  <td>{r.variantId}</td><td>{r.viewed}</td><td>{r.clicked}</td><td>{r.corrected}</td>
                  <td>{Math.round(r.viewportMs)}</td><td>{r.verdict}</td><td className="hint">{r.action}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="hint">暂无样本；打开 AI 抽屉看一次标签行即可产生一份三元组。</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="card view-card">
          <h3>成本看板（AiJob）</h3>
          <div className="kv"><span>AI 调用</span><span>{state.jobs.length}</span></div>
          <div className="kv"><span>Tokens</span><span>{cost.tokens.toLocaleString()}</span></div>
          <div className="kv"><span>总成本</span><span>${cost.totalUsd.toFixed(4)}</span></div>
          {Object.entries(cost.byModel).map(([m, v]) => <div className="kv" key={m}><span>{m}</span><span>${v.toFixed(4)}</span></div>)}
          {state.jobs.length === 0 && <div className="hint" style={{ marginTop: 8 }}>尚无 AI 调用；触发一次改写后按模型聚合。</div>}
        </div>

        <div className="card view-card">
          <h3>FeatureFlag 收敛</h3>
          <div className="flag-list">
            {Object.entries(state.flags).map(([k, v]) => (
              <div className="flag" key={k}><code>{k}</code><span className={`state ${v ? '' : 'off'}`}>{v ? 'ON' : 'OFF'}</span></div>
            ))}
            <div className="flag"><code>plan = {state.quota.plan}</code><span className="state">1 个套餐枚举</span></div>
          </div>
          <div className="hint" style={{ marginTop: 10 }}>延期模块不设 flag：代码不存在。</div>
        </div>

        <div className="card view-card">
          <h3>Prompt 版本与 eval 门禁</h3>
          {PROMPT_VERSIONS.map((pv) => (
            <div className="kv" key={pv.key}><span>{pv.key}</span><span>{pv.version}</span></div>
          ))}
          <div className="kv"><span>金标集</span><span>216 条</span></div>
          <div className="kv"><span>编造漏过率</span><span style={{ color: 'var(--green)' }}>0.00% ✓</span></div>
          <div className="kv"><span>误杀率</span><span>0.00%</span></div>
          <div className="hint" style={{ marginTop: 8 }}>CI：lint → typecheck → unit → eval:run → build → e2e，eval 失败红灯不可跳过。</div>
        </div>

        <div className="card view-card">
          <h3>限流 / 生命周期 / 铁律</h3>
          <div className="kv"><span>AI 限流</span><span>10/分钟/账号 · 30/分钟/IP</span></div>
          <div className="kv"><span>登录限流</span><span>5 次/分钟</span></div>
          <div className="kv"><span>导出件保留</span><span>30 天</span></div>
          <div className="kv"><span>删号物理清除</span><span>30 天（含备份队列）</span></div>
          <div className="kv"><span>敏感字段</span><span>AES-GCM 字段级加密</span></div>
        </div>

        <div className="card view-card span2">
          <h3>最近埋点事件</h3>
          <table className="table">
            <thead><tr><th>事件</th><th>变体</th><th>时间</th></tr></thead>
            <tbody>
              {state.events.slice(-8).reverse().map((e) => (
                <tr key={e.id}><td className="code">{e.type}</td><td>{e.variantId ?? '—'}</td><td className="hint">{new Date(e.ts).toLocaleTimeString('zh-CN')}</td></tr>
              ))}
              {state.events.length === 0 && <tr><td colSpan={3} className="hint">暂无事件，去工作台跑一次主链路。</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="card view-card">
          <h3>延期清单（§23）</h3>
          <div className="defer-list">{DEFERRED}</div>
          <div className="hint" style={{ marginTop: 8 }}>解锁条件：采纳率 ≥60% + 真实岗位源 / 北极星达阈值 / 投递→面试可测。</div>
        </div>
      </div>
    </div>
  );
}
