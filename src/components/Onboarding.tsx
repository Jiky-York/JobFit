/** §5 Onboarding 三选一；激活定义 = 首次 JD 改写并至少采纳 1 条 */
export type OnboardChoice = 'upload' | 'scratch' | 'skip';

export default function Onboarding({ onChoose }: { onChoose: (c: OnboardChoice) => void }) {
  return (
    <div className="onboard-mask" role="dialog" aria-modal="true" aria-labelledby="onboard-title">
      <div className="onboard-card">
        <div className="onboard-eyebrow">简历适配工作台 · 第一步</div>
        <h2 id="onboard-title">先有一份真实底稿，才谈得上「按岗位改写」</h2>
        <p>主档案是唯一事实源，永不覆盖；每个岗位只存一份差异（diff）。你想怎么开始？</p>
        <div className="onboard-options">
          <button className="onboard-opt" onClick={() => onChoose('upload')}>
            <span className="onboard-icon" aria-hidden="true">📄</span>
            <strong>上传已有简历</strong>
            <small>PDF / DOCX / 图片，自动解析；低置信字段会标黄请你核对。</small>
          </button>
          <button className="onboard-opt" onClick={() => onChoose('scratch')}>
            <span className="onboard-icon" aria-hidden="true">✍️</span>
            <strong>从零填写</strong>
            <small>引导式分段录入，逐段确认，不产生任何编造内容。</small>
          </button>
          <button className="onboard-opt" onClick={() => onChoose('skip')}>
            <span className="onboard-icon" aria-hidden="true">👀</span>
            <strong>跳过，看示例档案</strong>
            <small>用示例主档案 + 3 个真实风格 JD，直接体验 Aha 时刻。</small>
          </button>
        </div>
        <div className="onboard-foot">
          <span>🔒</span> 三条铁律：主档案永不覆盖 · AI 只出建议不落库 · 真实性由独立 Fact-Check 层判定
        </div>
      </div>
    </div>
  );
}
