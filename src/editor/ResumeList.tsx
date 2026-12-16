import { useState } from 'react';
import type { AppState, TemplateId, Variant } from '../core/types';
import { TEMPLATE_META } from '../core/export';
import { diffSize } from '../core/diff';
import type { EditorState } from './editorState';
import { getEditor } from './editorState';
import {
  LANGUAGES, VISIBILITY, VISIBILITY_HINT, VISIBILITY_LABEL, canCreate, displayName, entryFor,
  searchVariants, type LibraryState, type Visibility,
} from './resumeLibrary';

type Panel = 'import' | 'new' | 'trash' | 'share' | 'translate' | 'visibility' | 'note' | null;
type ConfirmKind = 'copy' | 'delete' | 'restore' | 'empty';

interface Props {
  state: AppState;
  editor: EditorState;
  library: LibraryState;
  onOpen: (id: string) => void;
  onPickTemplate: (t: TemplateId, mode: 'import' | 'new') => void;
  onCopy: (id: string) => void;
  onDelete: (id: string) => void;
  onRestore: (id: string) => void;
  onEmptyTrash: () => void;
  onNote: (id: string, note: string) => void;
  onVisibility: (id: string, v: Visibility) => void;
  onTranslate: (id: string, lang: string) => void;
  onShare: () => void;
  onIncreaseLimit: () => void;
  onObserve: () => void;
  onMarkApplied: (id: string) => void;
}

const TEMPLATES: TemplateId[] = ['minimal', 'two-column', 'classic'];

function dateOf(iso: string): string {
  return iso ? iso.slice(0, 10) : '';
}

function Thumb() {
  return (
    <div className="lib-thumb" aria-hidden="true">
      <div className="lib-thumb-paper">
        <i className="lt-title" /><i className="lt-line" /><i className="lt-line short" />
        <i className="lt-head" /><i className="lt-line" /><i className="lt-line" /><i className="lt-line short" />
        <i className="lt-head" /><i className="lt-line" /><i className="lt-line short" />
      </div>
    </div>
  );
}

export default function ResumeList(p: Props) {
  const [panel, setPanel] = useState<Panel>(null);
  const [panelId, setPanelId] = useState('');
  const [menuId, setMenuId] = useState('');
  const [confirm, setConfirm] = useState<{ kind: ConfirmKind; id: string } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [visDraft, setVisDraft] = useState<Visibility>('hidden');
  const [langDraft, setLangDraft] = useState<string>(LANGUAGES[0]);

  const used = p.state.variants.length;
  const shown = searchVariants(p.state.variants, p.library, query);
  const target = p.state.variants.find((v) => v.id === panelId) ?? null;
  const trash = p.library.trash;
  const shareUrl = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}?resume=${panelId}`;

  const openPanel = (which: Exclude<Panel, null>, id = '') => {
    setPanel(which); setPanelId(id); setMenuId(''); setConfirm(null);
    if (which === 'note') setNoteDraft(entryFor(p.library, id).note ?? '');
    if (which === 'visibility') setVisDraft(entryFor(p.library, id).visibility);
    if (which === 'translate') setLangDraft(LANGUAGES[0]);
  };
  const closePanel = () => { setPanel(null); setPanelId(''); setConfirm(null); };

  const runConfirm = () => {
    if (!confirm) return;
    if (confirm.kind === 'copy') p.onCopy(confirm.id);
    if (confirm.kind === 'delete') p.onDelete(confirm.id);
    if (confirm.kind === 'restore') p.onRestore(confirm.id);
    if (confirm.kind === 'empty') p.onEmptyTrash();
    setConfirm(null);
  };
  const confirmText: Record<ConfirmKind, string> = {
    copy: '确定新建一份相同的简历吗？原简历不变。',
    delete: '确定删掉这份简历吗？会先放进回收站，之后还能恢复。',
    restore: '确定恢复此简历吗？名称、备注和展示设置都一起回来。',
    empty: '确定清空回收站吗？清空后这些简历就无法恢复了。',
  };

  const card = (v: Variant) => {
    const e = entryFor(p.library, v.id);
    const ed = getEditor(p.editor, v.id, v.name);
    return (
      <div className="lib-doc" key={v.id}>
        <button className="lib-thumb-btn" onClick={() => p.onOpen(v.id)} aria-label={`编辑${displayName(v, p.library)}`}><Thumb /></button>
        <div className="lib-doc-main">
          <div className="lib-doc-title">
            <button className="lib-name" onClick={() => p.onOpen(v.id)}>{displayName(v, p.library)}</button>
            <button className="lib-note" onClick={() => openPanel('note', v.id)} aria-label={e.note ? '修改备注' : '添加备注'}>
              ✎ {e.note ? '修改 备注' : '添加 备注'}
            </button>
          </div>
          <div className="lib-sub">{v.jdText ? `${v.company || '未指定公司'} · ${v.jdText.slice(0, 24)}` : '求职意向暂未完善'}</div>
          <div className="lib-meta">
            <button className="lib-vis" onClick={() => openPanel('visibility', v.id)}>{VISIBILITY_LABEL[e.visibility]} ∨</button>
            <span>{dateOf(v.createdAt)} 创建</span>
            <span>{ed.docName !== v.name ? ed.docName : `${diffSize(v.diff)} 处调整`}</span>
            {v.status === 'applied' && <span className="lib-applied">✓ 已投递</span>}
            {e.language && <span className="lib-lang">{e.language}</span>}
          </div>
        </div>
        <div className="lib-doc-actions">
          <button className="btn btn-sm btn-primary" onClick={() => p.onOpen(v.id)}>编辑与下载</button>
          <button className="btn btn-sm" onClick={() => setConfirm({ kind: 'copy', id: v.id })}>复制</button>
          <button className="btn btn-sm" onClick={() => openPanel('translate', v.id)}>翻译</button>
          <div className="lib-more-wrap">
            <button className="btn btn-sm" aria-label="更多操作" aria-expanded={menuId === v.id}
              onClick={() => setMenuId(menuId === v.id ? '' : v.id)}>⋯</button>
            {menuId === v.id && (
              <div className="lib-menu">
                <button onClick={() => openPanel('share', v.id)}>分享简历</button>
                {v.status !== 'applied' && <button onClick={() => { setMenuId(''); p.onMarkApplied(v.id); }}>标记已投递</button>}
                <button className="danger" onClick={() => { setMenuId(''); setConfirm({ kind: 'delete', id: v.id }); }}>删除简历</button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="view lib-view">
      <div className="lib-head">
        <h1>我的简历</h1>
        <div className="lib-head-actions">
          <button className="btn" onClick={() => openPanel('import')}>导入简历</button>
          <button className="btn btn-primary" onClick={() => openPanel('new')}>+ 新建简历</button>
          <button className="btn" onClick={() => openPanel('trash')}>回收站{trash.length ? `（${trash.length}）` : ''}</button>
        </div>
      </div>
      <div className="lib-quota">
        <span>已用 {used} / {p.library.limit} 份</span>
        <button className="lib-link" onClick={p.onIncreaseLimit}>增加上限</button>
        <button className="lib-link" onClick={p.onObserve}>观测看板</button>
        <button className="lib-search-toggle" onClick={() => { setSearchOpen(!searchOpen); setQuery(''); }} aria-label={searchOpen ? '收起搜索' : '搜索简历'}>
          {searchOpen ? '收起' : '⌕'}
        </button>
      </div>
      {searchOpen && (
        <div className="lib-search">
          <input aria-label="搜索姓名或备注" placeholder="搜索姓名或备注" value={query} onChange={(e) => setQuery(e.target.value)} />
          <span className="hint">共 {shown.length} 份</span>
        </div>
      )}
      {!canCreate(p.library, used) && <div className="lib-notice">已达 {p.library.limit} 份上限，点「增加上限」可继续新建。</div>}

      <div className="lib-docs">
        {shown.map(card)}
        {!shown.length && <div className="lib-empty">{query ? '没有找到匹配的简历。' : '还没有简历，点「+ 新建简历」开始。'}</div>}
      </div>

      {confirm && (
        <div className="lib-confirm" role="alertdialog" aria-label="请确认">
          <span>{confirmText[confirm.kind]}</span>
          <button className="btn btn-sm" onClick={() => setConfirm(null)}>取消</button>
          <button className={`btn btn-sm ${confirm.kind === 'delete' || confirm.kind === 'empty' ? 'btn-danger' : 'btn-primary'}`} onClick={runConfirm}>确定</button>
        </div>
      )}

      {(panel === 'import' || panel === 'new') && (
        <div className="lib-overlay" onClick={closePanel}>
          <div className="lib-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={panel === 'import' ? '选择导入的简历模板' : '新建简历'}>
            <div className="lib-panel-head">
              <strong>{panel === 'import' ? '选择导入的简历模板' : '新建简历 · 先挑一个排版'}</strong>
              <button onClick={closePanel} aria-label="关闭">✕</button>
            </div>
            <p className="hint">{panel === 'import' ? '选一个排版作为导入起点，内容随后在编辑器里补。' : '只换排版，内容不会变；之后随时可以换。'}</p>
            <div className="lib-tpl-grid">
              {TEMPLATES.map((t) => (
                <div className="lib-tpl" key={t}>
                  <div className={`lib-tpl-preview tpl-${t}`}><Thumb /></div>
                  <strong>{TEMPLATE_META[t]?.name}</strong>
                  <span className="hint">{TEMPLATE_META[t]?.desc}</span>
                  <button className="btn btn-sm btn-primary" onClick={() => { const mode = panel; closePanel(); p.onPickTemplate(t, mode ?? 'new'); }}>
                    {panel === 'import' ? '用此模板导入' : '使用模板'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {panel === 'trash' && (
        <div className="lib-overlay" onClick={closePanel}>
          <div className="lib-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="简历回收站">
            <div className="lib-panel-head"><strong>简历回收站</strong><button onClick={closePanel} aria-label="关闭">✕</button></div>
            <p className="hint">删除的简历只在这台设备临时保存，随时可能被系统清理。</p>
            <div className="lib-panel-bar"><strong>最近删除的简历</strong><button className="lib-link" onClick={() => setConfirm({ kind: 'empty', id: '' })} disabled={!trash.length}>清空回收站</button></div>
            {trash.map((d) => (
              <div className="lib-trash-row" key={d.variant.id}>
                <span>姓名：{d.variant.name}，岗位：{d.variant.company || '未指定'}，删除于 {dateOf(d.deletedAt)}</span>
                <button className="btn btn-sm btn-primary" onClick={() => setConfirm({ kind: 'restore', id: d.variant.id })}>恢复</button>
              </div>
            ))}
            {!trash.length && <div className="lib-empty">暂无数据！</div>}
          </div>
        </div>
      )}

      {panel === 'share' && (
        <div className="lib-overlay" onClick={closePanel}>
          <div className="lib-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="分享简历">
            <div className="lib-panel-head"><strong>分享专属简历网址</strong><button onClick={closePanel} aria-label="关闭">✕</button></div>
            <p className="hint">复制链接，即可把这份简历分享给别人。</p>
            <div className="lib-field-label">网址访问权限</div>
            <div className="lib-share-state">仅自己可见 · 本地演示不对外开放</div>
            <div className="lib-field-label">{target ? displayName(target, p.library) : '这份简历'}的网址</div>
            <input className="lib-readonly" readOnly value={shareUrl} aria-label="简历网址" />
            <button className="btn btn-primary" onClick={p.onShare}>复制网址</button>
            <div className="lib-warn">请仅分享给可信任的人。简历包含个人信息，公开传播可能带来骚扰电话或信息泄露风险。</div>
          </div>
        </div>
      )}

      {panel === 'translate' && (
        <div className="lib-overlay" onClick={closePanel}>
          <div className="lib-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="翻译简历">
            <div className="lib-panel-head"><strong>翻译简历</strong><button onClick={closePanel} aria-label="关闭">✕</button></div>
            <p className="hint">译文将另存为新简历，原简历不变。</p>
            <div className="lib-field-label">目标语言</div>
            <div className="lib-lang-grid">
              {LANGUAGES.map((l) => (
                <button key={l} className={`lib-lang-card ${langDraft === l ? 'active' : ''}`} aria-pressed={langDraft === l} onClick={() => setLangDraft(l)}>{l}</button>
              ))}
            </div>
            <div className="lib-panel-foot">
              <span className="hint">离线演示不调用翻译服务，内容保持原样，只标注目标语言。</span>
              <button className="btn btn-primary" onClick={() => { const id = panelId, lang = langDraft; closePanel(); p.onTranslate(id, lang); }}>开始翻译 →</button>
            </div>
          </div>
        </div>
      )}

      {panel === 'visibility' && (
        <div className="lib-overlay" onClick={closePanel}>
          <div className="lib-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="展示设置">
            <div className="lib-panel-head"><strong>平台简历展示设置</strong><button onClick={closePanel} aria-label="关闭">✕</button></div>
            <div className="lib-vis-options">
              {VISIBILITY.map((v) => (
                <button key={v} className={`lib-vis-opt ${visDraft === v ? 'active' : ''}`} aria-pressed={visDraft === v} onClick={() => setVisDraft(v)}>
                  <strong>{VISIBILITY_LABEL[v]}</strong><span>{VISIBILITY_HINT[v]}</span>
                </button>
              ))}
            </div>
            <div className="lib-panel-foot"><span className="hint">只保存在这台设备，不会真的对外发布。</span>
              <button className="btn btn-sm" onClick={closePanel}>取消</button>
              <button className="btn btn-sm btn-primary" onClick={() => { const id = panelId; const v = visDraft; closePanel(); p.onVisibility(id, v); }}>保存</button>
            </div>
          </div>
        </div>
      )}

      {panel === 'note' && (
        <div className="lib-overlay" onClick={closePanel}>
          <div className="lib-panel narrow" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="简历备注">
            <div className="lib-panel-head"><strong>{entryFor(p.library, panelId).note ? '修改简历备注' : '添加简历备注'}</strong><button onClick={closePanel} aria-label="关闭">✕</button></div>
            <input className="lib-note-input" placeholder="请输入简历备注" value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} aria-label="简历备注" />
            <div className="lib-panel-foot"><span className="hint">备注会显示在简历名称后面。</span>
              <button className="btn btn-sm" onClick={closePanel}>取消</button>
              <button className="btn btn-sm btn-primary" onClick={() => { const id = panelId; const n = noteDraft; closePanel(); p.onNote(id, n); }}>确定</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
