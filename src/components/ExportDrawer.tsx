import { useState } from 'react';
import type { ResumeContent, TemplateId, Variant } from '../core/types';
import { TEMPLATE_META, exportFileName } from '../core/export';
import ResumeDocument from './ResumeDocument';

interface Props {
  active: Variant | null;
  content: ResumeContent;
  templateId: TemplateId;
  onTemplate: (t: TemplateId) => void;
  onClose: () => void;
  onExportPdf: () => void;
  onExportDocx: () => void;
  onMarkApplied: () => void;
  exported: boolean;
}

export default function ExportDrawer(p: Props) {
  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [intent, setIntent] = useState('');
  const [submitted, setSubmitted] = useState(false);

  return (
    <div className="drawer-mask" onMouseDown={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
      <div className="drawer" role="dialog" aria-modal="true" aria-label="模板与导出">
        <div className="drawer-head">
          <h2>模板 · 导出 · 投递</h2>
          <span className="hint">同源渲染：预览与 PDF 来自同一棵 React Tree</span>
          <button className="btn btn-sm btn-ghost" style={{ marginLeft: 'auto' }} onClick={p.onClose}>✕ 关闭</button>
        </div>
        <div className="drawer-body">
          <div>
            <div className="panel-title" style={{ marginBottom: 10 }}>3 套免费模板</div>
            <div className="template-grid">
              {(Object.keys(TEMPLATE_META) as TemplateId[]).map((t) => (
                <button key={t} className={`template-card ${p.templateId === t ? 'active' : ''}`} onClick={() => p.onTemplate(t)}>
                  <strong>{TEMPLATE_META[t]!.name}</strong>
                  <small>{TEMPLATE_META[t]!.desc}</small>
                </button>
              ))}
            </div>
            <div className="hint" style={{ marginTop: 12, lineHeight: 1.7 }}>
              纯 CSS 无 JS · A4 / 18mm 16mm 页边距 · bullet 防断裂 · CJK 字体嵌入 · 文字可选中复制
            </div>
            <div className="card" style={{ padding: 12, marginTop: 14 }}>
              <div className="panel-title" style={{ marginBottom: 7 }}>导出规范</div>
              <div className="kv"><span>文件名</span><span>{exportFileName(p.content.name, 'pdf')}</span></div>
              <div className="kv"><span>套餐</span><span>FREE · PDF 带水印</span></div>
              <div className="kv"><span>DOCX</span><span>结构化重建（非像素级保真）</span></div>
              <div className="kv"><span>导出件保留</span><span>30 天</span></div>
            </div>
          </div>
          <div>
            <div className="preview-frame">
              <ResumeDocument content={p.content} templateId={p.templateId} />
            </div>
            {p.exported && (
              <div className="card survey">
                <h4>导出后 3 问（§24 应用内微问卷）</h4>
                <div className="survey-q">① 改写更贴合岗位吗？（1–5）</div>
                <div className="rating">{[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} className={rating === n ? 'on' : ''} onClick={() => setRating(n)}>{n}</button>
                ))}</div>
                <div className="survey-q">② 哪条不像你 / 编造了？</div>
                <input type="text" value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="开放填写，用于回灌难例集" />
                <div className="survey-q">③ 会投吗？</div>
                <div className="chips" style={{ marginTop: 0 }}>
                  {['会', '再改', '不会'].map((x) => (
                    <button className={`chip ${intent === x ? 'missing' : ''}`} key={x} onClick={() => setIntent(x)} style={{ cursor: 'pointer' }}>{x}</button>
                  ))}
                </div>
                <button className="btn btn-sm" style={{ marginTop: 10 }} onClick={() => setSubmitted(true)} disabled={submitted}>
                  {submitted ? '✓ 已记录，谢谢' : '提交反馈'}
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="drawer-actions">
          <button className="btn btn-primary" onClick={p.onExportPdf}>导出 PDF</button>
          <button className="btn" onClick={p.onExportDocx}>导出 DOCX</button>
          <div className="spacer" />
          {p.active?.status === 'applied' ? (
            <span className="badge badge-blue">✓ 已标记投递（北极星 +1）</span>
          ) : (
            <button className="btn" onClick={p.onMarkApplied}>标记已投递</button>
          )}
        </div>
      </div>
    </div>
  );
}
