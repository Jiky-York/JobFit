import { useState } from 'react';

interface Props {
  docName: string;
  onDocName: (s: string) => void;
  saveStatus: 'saving' | 'saved';
  onBack: () => void;
  exportOpen: boolean;
  onToggleExport: () => void;
  onOpenTemplate: () => void;
  templateOpen: boolean;
  onExportPdf: () => void;
  onExportDocx: () => void;
  onExportTxt: () => void;
  onCopyResume: () => void;
  onMarkApplied: () => void;
  onImport: () => void;
  onShare: () => void;
  onEmail: () => void;
  applied: boolean;
  primaryMuted: boolean;
}

/** v7 顶栏：只有 [换模板] 与 [预览·导出↓] 两个按钮，其余全部入抽屉/菜单 */
export default function EditorTopBar(p: Props) {
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(p.docName);
  const commit = () => { p.onDocName(draft.trim() || '我的简历'); setRenaming(false); };

  return (
    <header className="ed-topbar">
      <button className="ed-back" onClick={p.onBack}>← 我的简历</button>
      <div className="ed-divider" />
      {renaming ? (
        <input className="ed-name-input" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)}
          onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setRenaming(false); }} />
      ) : (
        <button className="ed-name" onClick={() => { setDraft(p.docName); setRenaming(true); }} title="点击重命名">
          {p.docName} <span aria-hidden="true">✎</span>
        </button>
      )}
      <div className="ed-top-right">
        <span className={`ed-save ${p.saveStatus === 'saving' ? 'saving' : ''}`}>
          {p.saveStatus === 'saving' ? '保存中…' : '已保存 · 刚刚'}
        </span>
        <button className={`ed-secondary ${p.templateOpen ? 'active' : ''}`} onClick={p.onOpenTemplate} aria-expanded={p.templateOpen}>
          换模板
        </button>
        <div className="ed-export-wrap">
          <button className={`ed-primary ${p.primaryMuted ? 'muted' : ''}`} onClick={p.onToggleExport} aria-expanded={p.exportOpen}>
            预览 · 导出 ▾
          </button>
          {p.exportOpen && (
            <div className="ed-export-menu" role="menu">
              <button onClick={p.onExportPdf}>导出 PDF <small>与预览一致 · 文字可选中</small></button>
              <button onClick={p.onExportDocx}>导出 DOCX <small>可在 Word 里继续编辑</small></button>
              <button onClick={p.onExportTxt}>导出纯文本 <small>纯文字，方便粘贴</small></button>
              <button onClick={p.onCopyResume}>复制全文 <small>直接粘贴到别处</small></button>
              <button onClick={p.onMarkApplied} disabled={p.applied}>{p.applied ? '✓ 已标记投递' : '标记已投递'}</button>
              <div className="ed-menu-sep" />
              <button onClick={p.onImport}>导入简历 <small>识别不准的地方可以手改</small></button>
              <button onClick={p.onShare}>分享链接 <small>暂时还不能生成</small></button>
              <button onClick={p.onEmail}>发到邮箱 <small>打开邮件应用，正文已填好</small></button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
