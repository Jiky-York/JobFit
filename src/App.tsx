import { useEffect, useMemo, useState } from 'react';
import type { AppState, Suggestion, TemplateId, Variant } from './core/types';
import type { Strength } from './core/ai';
import { CURRENT_PROMPT_VERSION, REWRITE_STEPS, makeJob, parseJd, rewriteDrafts } from './core/ai';
import { factCheck } from './core/factcheck';
import { allBullets, applyOverride } from './core/diff';
import { checkQuota } from './core/quota';
import { matchScore } from './core/matchScore';
import { track } from './core/analytics';
import { buildDocxHtml, downloadText, exportFileName } from './core/export';
import { parseResumeFile } from './core/parse';
import { assertMasterUnchanged, clearState, loadState, saveState } from './core/store';
import Observability from './components/Observability';
import { basicKey, composeContent, sectionIds } from './editor/compose';
import { clearEditor, extraKey, getEditor, loadEditor, newId, saveEditor, withEditor, type EditorState, type Theme } from './editor/editorState';
import EditorTopBar from './editor/EditorTopBar';
import FormPanel from './editor/FormPanel';
import LivePreview from './editor/LivePreview';
import TemplateDrawer from './editor/TemplateDrawer';
import AiDrawer from './editor/AiDrawer';
import ResumeList from './editor/ResumeList';
import PaperDocument from './editor/PaperDocument';
import HelpDrawer from './editor/HelpDrawer';
import { clearTagDrafts, loadDraftJd, saveTagDraft } from './editor/tagDraft';
import { clearDensity, loadDensity, saveDensity, type DensityMode } from './editor/renderControl';
import { installTagStore, clearTagStore } from './editor/tagStore';
import {
  canCreate, clearLibrary, copyVariant, createFromTemplate, emptyTrash, increaseLimit, loadLibrary,
  moveToTrash, restoreFromTrash, saveLibrary, setNote, setVisibility, translateVariant,
  type LibraryState, type LibraryTxn, type Visibility,
} from './editor/resumeLibrary';
import { compress, contractForTemplate, trimSuggestions, type LayoutBlock } from './editor/layoutEngine';
import {
  clearLayoutState, loadLayoutState, pushLayoutSnapshot, resetLayoutForTemplate,
  restoreOriginalLayout, saveLayoutState, undoLayoutSnapshot,
} from './editor/layoutState';
import { clearPrefs, loadPrefs, savePrefs, DEFAULT_PREFS, type DisplayPrefs } from './editor/displayPrefs';
import {
  clearSkillChips, dismissSkill, loadSkillChips, restoreAllSkills, saveSkillChips,
  type SkillChipState,
} from './editor/skillChips';
import { mailtoLink, resumePlainText } from './editor/plainText';

// 启动装配必须先于任何标签行挂载：先恢复已有三元组、再补结算刷新中断的会话
installTagStore();

type View = 'editor' | 'list' | 'observe';
/** v7 抽屉互斥：AI / 换模板 / 帮助三者同一时刻只开一个 */
type Drawer = 'ai' | 'template' | 'help' | null;

// 演示重置入口（界面不露按钮）：访问 /?reset=1 清空本地数据后回到编辑页
if (new URLSearchParams(window.location.search).has('reset')) {
  clearState(); clearEditor(); clearTagDrafts(); clearDensity(); clearTagStore(); clearLibrary(); clearLayoutState();
  clearPrefs(); clearSkillChips();
  window.location.replace(window.location.pathname);
}

function period(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function reorder(list: string[], from: string, to: string): string[] {
  const next = [...list];
  const i = next.indexOf(from), j = next.indexOf(to);
  if (i < 0 || j < 0 || i === j) return next;
  next.splice(i, 1); next.splice(j, 0, from);
  return next;
}

export default function App() {
  const [state, setState] = useState<AppState>(loadState);
  const [editor, setEditor] = useState<EditorState>(loadEditor);
  // 「我的简历」页的本地管理层：与领域状态分开存档，不写进 core 数据模型
  const [library, setLibrary] = useState<LibraryState>(loadLibrary);
  // 排版重排引擎的版面参数快照（可逆）：与内容层完全分离
  const [layout, setLayout] = useState(loadLayoutState);
  // 详情页排版微调（全民简历 3 slider）与可移除技能标签，都是独立 key 的纯 UI 偏好
  const [prefs, setPrefs] = useState<DisplayPrefs>(loadPrefs);
  const [skillChips, setSkillChips] = useState<SkillChipState>(loadSkillChips);
  const [trimHint, setTrimHint] = useState<{ lines: number; labels: string[]; targetId: string } | null>(null);
  const [view, setView] = useState<View>('editor');
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [locateReq, setLocateReq] = useState<{ id: string; ts: number } | null>(null);
  const [loadingModules, setLoadingModules] = useState(false);
  const [errorModule, setErrorModule] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'form' | 'preview'>('form');
  const [toast, setToast] = useState('');
  const [jdText, setJdText] = useState(() => loadDraftJd() ?? loadState().variants[0]?.jdText ?? '');
  const [jdMode, setJdMode] = useState<'text' | 'link'>('text');
  const [loading, setLoading] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // P0-2 显示密度：独立偏好 key，不进 editorState、不进 ResumeContent
  const [density, setDensity] = useState<DensityMode>(loadDensity);

  // 自动保存：内容进 v5 的变体 diff，编辑器结构进 v6 的纯 UI 状态
  useEffect(() => {
    saveState(state); saveEditor(editor);
    setSaveStatus('saving');
    const t = setTimeout(() => setSaveStatus('saved'), 520);
    return () => clearTimeout(t);
  }, [state, editor]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { if (!highlightId) return; const t = setTimeout(() => setHighlightId(null), 2200); return () => clearTimeout(t); }, [highlightId]);

  const update = (fn: (s: AppState) => AppState) => setState((prev) => {
    const next = fn(prev);
    assertMasterUnchanged(prev, next);
    return next;
  });

  const active: Variant | null = state.variants.find((v) => v.id === state.activeVariantId) ?? null;
  const aid = active?.id ?? '';
  // 反向清单 #1：抽屉退出 / 刷新都保留岗位描述草稿，绝不「确认关闭将重置所有选项」
  useEffect(() => { saveTagDraft(aid, { jdText }); }, [aid, jdText]);
  useEffect(() => { saveDensity(density); }, [density]);
  useEffect(() => { saveLibrary(library); }, [library]);
  useEffect(() => { saveLayoutState(layout); }, [layout]);
  useEffect(() => { savePrefs(prefs); }, [prefs]);
  useEffect(() => { saveSkillChips(skillChips); }, [skillChips]);

  // Ctrl+Z 撤销压缩：只在有版面快照/历史且焦点不在输入框时接管，绝不抢原文编辑的原生撤销
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (!layout.current && !layout.stack.length) return;
      e.preventDefault();
      setLayout((s) => undoLayoutSnapshot(s));
      setTrimHint(null);
      setToast('已撤销压缩，恢复原始排版');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [layout.current, layout.stack.length]);
  const cur = getEditor(editor, aid, active?.name);
  const setCur = (fn: (c: typeof cur) => typeof cur) => setEditor((e) => withEditor(e, aid, fn, active?.name));
  const content = useMemo(() => composeContent(state.master, active?.diff ?? { overrides: {} }, cur), [state.master, active?.diff, cur]);
  const masterText = useMemo(() => allBullets(state.master).map((b) => b.text).join(' '), [state.master]);
  const jd = useMemo(() => parseJd(jdText, active?.company ?? ''), [jdText, active?.company]);
  const score = useMemo(() => matchScore(content, jd), [content, jd]);
  const suggestions = state.suggestions[aid] ?? [];
  const quota = checkQuota(state.quota, period());
  const knownSections = [...state.master.sections.map((s) => ({ id: s.id, title: s.title })), ...cur.customSections.map((c) => ({ id: c.id, title: c.title }))];

  const isExtra = (id: string) => Object.values(cur.extras).some((arr) => arr.includes(id)) || cur.customSections.some((c) => c.ids.includes(id));
  const keyFor = (id: string) => isExtra(id) ? extraKey(id) : id;
  const setOverride = (key: string, text: string) => update((s) => ({
    ...s, variants: s.variants.map((v) => v.id === aid ? { ...v, diff: applyOverride(v.diff, key, text) } : v),
  }));
  const dropOverride = (key: string) => update((s) => ({
    ...s, variants: s.variants.map((v) => {
      if (v.id !== aid) return v;
      const overrides = { ...v.diff.overrides }; delete overrides[key];
      return { ...v, diff: { overrides } };
    }),
  }));

  const onLocate = (id: string) => {
    setHighlightId(id);
    setLocateReq({ id, ts: Date.now() });
    if (window.innerWidth < 992) setMobilePane('form');
  };

  const onInlineEdit = (key: string, text: string) => {
    if (key.startsWith('@basic:')) setOverride(key, text);
    else setOverride(keyFor(key), text);
  };

  const addBullet = (sid: string) => {
    const id = newId();
    setCur((c) => {
      const custom = c.customSections.find((x) => x.id === sid);
      if (custom) return { ...c, customSections: c.customSections.map((x) => x.id === sid ? { ...x, ids: [...x.ids, id] } : x) };
      return { ...c, extras: { ...c.extras, [sid]: [...(c.extras[sid] ?? []), id] } };
    });
    setOverride(extraKey(id), '');
    setLocateReq({ id, ts: Date.now() });
  };

  const removeBullet = (id: string) => {
    if (isExtra(id)) {
      setCur((c) => ({
        ...c,
        extras: Object.fromEntries(Object.entries(c.extras).map(([k, arr]) => [k, arr.filter((x) => x !== id)])),
        customSections: c.customSections.map((x) => ({ ...x, ids: x.ids.filter((x2) => x2 !== id) })),
        indents: Object.fromEntries(Object.entries(c.indents).filter(([k]) => k !== id)),
      }));
      dropOverride(extraKey(id));
    } else {
      setCur((c) => ({ ...c, removed: [...c.removed, id] }));
    }
  };

  const addModule = (title: string) => {
    const cid = newId('c'), bid = newId();
    setCur((c) => ({
      ...c, order: [...c.order, cid],
      customSections: [...c.customSections, { id: cid, title, ids: [bid] }],
      extras: { ...c.extras, [cid]: [bid] },
    }));
    setOverride(extraKey(bid), '');
    setToast(`已添加「${title}」模块`);
  };

  const deleteModule = (sid: string) => {
    if (cur.customSections.some((c) => c.id === sid)) {
      setCur((c) => ({
        ...c,
        order: c.order.filter((x) => x !== sid),
        customSections: c.customSections.filter((c) => c.id !== sid),
        extras: Object.fromEntries(Object.entries(c.extras).filter(([k]) => k !== sid)),
      }));
      setToast('模块已删除');
    } else {
      setCur((c) => ({ ...c, hidden: [...c.hidden, sid] }));
      setToast('模块已隐藏，可在「+ 添加模块」里恢复');
    }
  };

  const openVariant = (id: string) => {
    update((s) => ({ ...s, activeVariantId: id }));
    const v = state.variants.find((x) => x.id === id);
    setJdText(v?.jdText ?? '');
    setDrawer(null); setError(null);
    setLoadingModules(true);
    setTimeout(() => setLoadingModules(false), 320);
    setView('editor');
  };

  /** 「我的简历」页动作统一入口：主档案不变守卫照常生效，编辑器结构按动作可选携带 */
  const applyTxn = (txn: LibraryTxn) => {
    setState((prev) => { assertMasterUnchanged(prev, txn.state); return txn.state; });
    setLibrary(txn.lib);
    if (txn.editor) setEditor(txn.editor);
    return txn.id;
  };
  const nowIso = () => new Date().toISOString();

  const pickTemplate = (t: TemplateId, mode: 'import' | 'new') => {
    if (!canCreate(library, state.variants.length)) {
      setToast(`已达 ${library.limit} 份上限，点「增加上限」可继续`);
      return;
    }
    applyTxn(createFromTemplate(state, library, editor, t, nowIso()));
    setJdText(''); setDrawer(null); setExportOpen(false); setView('editor');
    setToast(mode === 'import' ? '已按这个排版导入，接着补内容就行' : '新简历已建好，接着补内容就行');
  };
  const copyDoc = (id: string) => {
    if (!canCreate(library, state.variants.length)) { setToast(`已达 ${library.limit} 份上限，点「增加上限」可继续`); return; }
    applyTxn(copyVariant(state, library, editor, id, nowIso()));
    setToast('已复制一份相同的简历，原简历没变');
  };
  const deleteDoc = (id: string) => {
    applyTxn(moveToTrash(state, library, id, nowIso()));
    if (aid === id) setJdText('');
    setToast('已放进回收站，随时可以恢复');
  };
  const restoreDoc = (id: string) => {
    applyTxn(restoreFromTrash(state, library, id));
    setToast('已恢复，名称、备注和展示设置都还在');
  };
  const translateDoc = (id: string, lang: string) => {
    if (!canCreate(library, state.variants.length)) { setToast(`已达 ${library.limit} 份上限，点「增加上限」可继续`); return; }
    applyTxn(translateVariant(state, library, editor, id, lang, nowIso()));
    setToast(`已另存一份（${lang}），原简历没变；内容保持原样，不编造译文`);
  };
  const shareDoc = () => {
    setToast('网址已复制，但本地演示不会真的对外发布');
  };

  const errorAction = (code: string) => {
    if (code === 'QUOTA_EXCEEDED') { update((s) => ({ ...s, quota: { ...s.quota, plan: 'PRO' } })); setToast('已换套餐（演示）'); }
    else { setJdMode('text'); setToast('已切回粘贴文本'); }
    setError(null);
  };

  const startRewrite = () => {
    if (jdMode === 'link') { setError('JD_FETCH_FAILED'); return; }
    const q = checkQuota(state.quota, period());
    if (!q.allowed) { setError('QUOTA_EXCEEDED'); return; }
    setError(null); setLoading(0);
    for (let k = 1; k < REWRITE_STEPS.length; k++) setTimeout(() => setLoading(k), k * 460);
    setTimeout(() => {
      const drafts = rewriteDrafts(state.master, state.strength);
      const checked = drafts.map((d) => factCheck(d, masterText, jd));
      update((s) => ({
        ...s,
        suggestions: { ...s.suggestions, [aid]: checked },
        quota: { ...s.quota, period: period(), rewriteUsed: (s.quota.period === period() ? s.quota.rewriteUsed : 0) + 1 },
        events: [...s.events, track('REWRITE_TRIGGERED', aid)],
        jobs: [...s.jobs, makeJob('PARSE_JD', 'fast-mock', 180, 0.0002), makeJob('JD_REWRITE', 'strong-mock', 1240, 0.0186), makeJob('FACT_CHECK', 'verify-mock', 620, 0.0031)],
      }));
      setLoading(null);
      setToast(`整理出 ${checked.length} 条建议，逐条看过再决定（${CURRENT_PROMPT_VERSION.version}）`);
    }, REWRITE_STEPS.length * 460);
  };

  const adopt = (s: Suggestion, text: string, edited: boolean) => {
    if (s.riskFlag === 'FABRICATION') return;
    update((st) => ({
      ...st,
      suggestions: { ...st.suggestions, [aid]: (st.suggestions[aid] ?? []).filter((x) => x.id !== s.id) },
      variants: st.variants.map((v) => v.id === aid ? { ...v, diff: applyOverride(v.diff, s.bulletId, text) } : v),
      events: [...st.events, track(edited ? 'SUGGESTION_EDITED_ACCEPTED' : 'SUGGESTION_ACCEPTED', aid)],
    }));
    setToast('已并到左边表单，可继续手改');
  };
  const reject = (s: Suggestion) => update((st) => ({
    ...st,
    suggestions: { ...st.suggestions, [aid]: (st.suggestions[aid] ?? []).filter((x) => x.id !== s.id) },
    events: [...st.events, track('SUGGESTION_REJECTED', aid)],
  }));
  const checkEdit = (s: Suggestion, text: string) => {
    const r = factCheck({ id: s.id, bulletId: s.bulletId, original: s.original, suggested: text, changeType: s.changeType, promptVersion: s.promptVersion }, masterText, jd);
    return { riskFlag: r.riskFlag, reasons: r.reasons };
  };

  const exportPdf = () => {
    setExportOpen(false);
    update((s) => ({ ...s, events: [...s.events, track('EXPORT_PDF', aid)] }));
    setTimeout(() => window.print(), 120);
  };
  const exportDocx = () => {
    setExportOpen(false);
    downloadText(exportFileName(content.name, 'docx'), buildDocxHtml(content));
    update((s) => ({ ...s, events: [...s.events, track('EXPORT_DOCX', aid)] }));
    setToast('DOCX 已下载，可在 Word 里继续编辑');
  };
  // P1-3：多格式与发邮箱都在既有导出菜单内补齐，不加顶栏按钮、不新增埋点事件
  const exportTxt = () => {
    setExportOpen(false);
    downloadText(exportFileName(content.name, 'pdf').replace(/\.pdf$/, '.txt'), resumePlainText(content), 'text/plain');
    setToast('纯文本已下载，内容没有改动');
  };
  const copyResume = () => {
    setExportOpen(false);
    const text = resumePlainText(content);
    const fallback = () => setToast('当前环境不支持直接复制，可改用「导出纯文本」');
    try {
      if (!navigator.clipboard?.writeText) { fallback(); return; }
      void navigator.clipboard.writeText(text).then(() => setToast('全文已复制，可直接粘贴'), fallback);
    } catch { fallback(); }
  };
  const emailResume = () => {
    setExportOpen(false);
    const link = mailtoLink(`${content.name} · ${content.title}`, resumePlainText(content));
    setToast('已填好邮件正文，接下来在你的邮件应用里发送');
    window.location.href = link;
  };
  const markApplied = (id?: string) => {
    const target = id ?? aid;
    if (state.variants.find((v) => v.id === target)?.status === 'applied') return;
    update((s) => ({
      ...s,
      variants: s.variants.map((v) => v.id === target ? { ...v, status: 'applied', appliedAt: new Date().toISOString() } : v),
      events: [...s.events, track('MARK_APPLIED', target)],
    }));
    setExportOpen(false);
    setToast('✓ 已标记投递');
  };
  // v7 §4：换模板只改渲染选型 + editorState.theme，绝不写 Variant.diff
  const setTemplate = (t: TemplateId) => {
    update((s) => ({ ...s, variants: s.variants.map((v) => v.id === aid ? { ...v, templateId: t } : v) }));
    if (layout.current) { setLayout((s) => resetLayoutForTemplate(s)); setTrimHint(null); setToast('换模板后需重新压缩'); }
  };

  /** 压缩一页：由引擎按 A4 预算逐级降级；只写版面快照，绝不改 composeContent 的内容 */
  const compressPage = (blocks: LayoutBlock[]) => {
    const r = compress(blocks, contractForTemplate(active?.templateId ?? 'minimal'), layout.current?.params);
    setLayout((s) => pushLayoutSnapshot(s, {
      params: r.params, templateId: active?.templateId ?? 'minimal',
      foldedNames: r.folded, at: new Date().toISOString(),
    }));
    if (r.ok) {
      setTrimHint(null);
      setToast(r.folded.length ? `已压到 1 页；已折叠：${r.folded.join('、')}，原文没有删除` : '已压到 1 页，原文一字没动');
    } else {
      const s = trimSuggestions(blocks);
      setTrimHint({ lines: r.overflowLines, labels: r.suggestions, targetId: s.ids[0] ?? '' });
      setToast('已压缩到极限，仍超页；请手动删减，内容不会裁切');
    }
  };
  const undoCompress = () => {
    setLayout(restoreOriginalLayout);
    setTrimHint(null);
    setToast('已恢复原始排版');
  };
  const goTrim = () => {
    if (trimHint?.targetId) onLocate(trimHint.targetId);
    setToast('已定位到最长的一条，删减后重新压缩即可');
  };
  const setTheme = (patch: Partial<Theme>) => setCur((c) => ({ ...c, theme: { ...c.theme, ...patch } }));
  const openTemplate = () => { setDrawer(drawer === 'template' ? null : 'template'); setExportOpen(false); };
  const importResume = () => {
    const r = parseResumeFile('resume.pdf', 'pdf');
    setExportOpen(false);
    setToast(r.error
      ? '这份文件没读出来，可以换一份或手动填写'
      : r.lowConfidenceFields > 0
        ? `已读进来了，有 ${r.lowConfidenceFields} 处拿不准，记得核对`
        : '已读进来了，接着核对内容就行');
  };

  return (
    <div className={`app-shell ed-shell ${mobilePane === 'preview' ? 'pane-preview' : 'pane-form'}`}>
      {view === 'editor' && (
        <>
          <EditorTopBar
            docName={cur.docName} onDocName={(s) => setCur((c) => ({ ...c, docName: s }))}
            saveStatus={saveStatus} onBack={() => { setView('list'); setDrawer(null); }}
            exportOpen={exportOpen} onToggleExport={() => setExportOpen((o) => !o)}
            onOpenTemplate={openTemplate} templateOpen={drawer === 'template'}
            onExportPdf={exportPdf} onExportDocx={exportDocx} onExportTxt={exportTxt} onCopyResume={copyResume}
            onMarkApplied={() => markApplied()}
            onImport={importResume}
            onShare={() => { setExportOpen(false); setToast('链接暂时还不能生成，这份简历只保存在这台设备'); }}
            onEmail={emailResume}
            applied={active?.status === 'applied'} primaryMuted={drawer === 'ai'}
          />
          <div className="ed-workspace">
            <div className="ed-left">
              <FormPanel
                content={content} sections={content.sections} ed={cur}
                highlightId={highlightId} locateReq={locateReq} quotaMessage={quota.message}
                loadingModules={loadingModules} errorModule={errorModule} onRetry={() => setErrorModule(null)}
                onEditBasic={(k, v) => setOverride(k, v)}
                onEditBullet={(id, v) => setOverride(keyFor(id), v)}
                onAddBullet={addBullet} onRemoveBullet={removeBullet}
                onReorderBullet={(sid, from, to) => setCur((c) => {
                  const ids = content.sections.find((s) => s.id === sid)?.bullets.map((b) => b.id) ?? [];
                  return { ...c, bulletOrder: { ...c.bulletOrder, [sid]: reorder(ids, from, to) } };
                })}
                onIndent={(id) => setCur((c) => ({ ...c, indents: { ...c.indents, [id]: ((c.indents[id] ?? 0) + 1) % 3 } }))}
                onToggleHide={(sid) => setCur((c) => ({ ...c, hidden: c.hidden.includes(sid) ? c.hidden.filter((x) => x !== sid) : [...c.hidden, sid] }))}
                onDeleteModule={deleteModule}
                onReorderModule={(from, to) => setCur((c) => ({ ...c, order: reorder(sectionIds(state.master, c), from, to) }))}
                onAddModule={addModule}
                onRestore={(sid) => setCur((c) => ({ ...c, hidden: c.hidden.filter((x) => x !== sid) }))}
                onOpenAi={() => { setDrawer('ai'); setExportOpen(false); }}
                onOpenHelp={() => { setDrawer(drawer === 'help' ? null : 'help'); setExportOpen(false); }}
                onDismissTip={() => setCur((c) => ({ ...c, tipDismissed: true }))}
                onExplain={(text) => setToast(`「${text.slice(0, 12)}${text.length > 12 ? '…' : ''}」：动作 + 对象 + 结果，写清楚更易读`)}
                knownSections={knownSections}
              />
              {drawer === 'help' && <HelpDrawer onClose={() => setDrawer(null)} />}
            </div>
            <div className="ed-right">
              {drawer === 'ai' ? (
                <AiDrawer
                  suggestions={suggestions} score={score} jdText={jdText} jdMode={jdMode}
                  jd={jd} variantId={aid}
                  skillChips={skillChips}
                  onDismissSkill={(s) => setSkillChips((c) => dismissSkill(c, aid, s))}
                  onRestoreSkills={() => { setSkillChips((c) => restoreAllSkills(c, aid)); setToast('已恢复全部提示'); }}
                  onJdText={setJdText} onJdMode={setJdMode} onRewrite={startRewrite}
                  loading={loading} error={error} onErrorAction={errorAction} quotaMessage={quota.message}
                  strength={state.strength} onStrength={(s: Strength) => update((st) => ({ ...st, strength: s }))}
                  onAdopt={adopt} onReject={reject} onCheckEdit={checkEdit}
                  onClose={() => setDrawer(null)}
                />
              ) : (
                <div className="ed-right-row">
                  <LivePreview content={content} templateId={active?.templateId ?? 'minimal'} theme={cur.theme}
                    indents={cur.indents} zoom={cur.zoom} highlightId={highlightId}
                    density={density} onDensity={setDensity} prefs={prefs}
                    layout={layout.current?.params ?? null} compressed={!!layout.current}
                    overflow={trimHint} foldedNames={layout.current?.foldedNames ?? []}
                    onCompress={compressPage} onUndo={undoCompress} onGoTrim={goTrim}
                    onZoom={(n) => setCur((c) => ({ ...c, zoom: n }))}
                    onLocate={onLocate} onInlineEdit={onInlineEdit} />
                  {drawer === 'template' && (
                    <TemplateDrawer templateId={active?.templateId ?? 'minimal'} theme={cur.theme}
                      prefs={prefs} onPrefs={(patch) => setPrefs((v) => ({ ...v, ...patch }))}
                      onResetPrefs={() => { setPrefs({ ...DEFAULT_PREFS }); setToast('已恢复标准排版'); }}
                      onTemplate={setTemplate} onTheme={setTheme} onClose={() => setDrawer(null)} />
                  )}
                </div>
              )}
            </div>
            <button className="ed-mobile-toggle" onClick={() => setMobilePane((p) => p === 'form' ? 'preview' : 'form')}>
              {mobilePane === 'form' ? '看预览' : '回去填写'}
            </button>
          </div>
        </>
      )}
      {view === 'list' && (
        <ResumeList state={state} editor={editor} library={library}
          onOpen={(id) => { openVariant(id); setExportOpen(true); }}
          onPickTemplate={pickTemplate}
          onCopy={copyDoc} onDelete={deleteDoc} onRestore={restoreDoc}
          onEmptyTrash={() => { setLibrary((l) => emptyTrash(l)); setToast('回收站已清空'); }}
          onNote={(id, n) => { setLibrary((l) => setNote(l, id, n, nowIso())); setToast(n ? '备注已更新' : '备注已清空'); }}
          onVisibility={(id: string, v: Visibility) => { setLibrary((l) => setVisibility(l, id, v, nowIso())); setToast('展示设置已保存'); }}
          onTranslate={translateDoc}
          onShare={shareDoc}
          onIncreaseLimit={() => { setLibrary((l) => increaseLimit(l)); setToast('上限已提高，可以继续新建了'); }}
          onObserve={() => setView('observe')} onMarkApplied={markApplied} />
      )}
      {view === 'observe' && (
        <>
          <div className="ed-simple-top">
            <button className="ed-back" onClick={() => setView('list')}>← 我的简历</button>
            <button className="btn btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setView('editor')}>回到编辑</button>
          </div>
          <Observability state={state} />
        </>
      )}

      {/* 打印同源 DOM：与预览同一棵 PaperDocument，文字可选中/复制 */}
      <div className="print-root" id="print-root">
        <PaperDocument content={content} templateId={active?.templateId ?? 'minimal'} theme={cur.theme} indents={cur.indents} density={density}
          prefs={prefs} layout={layout.current?.params ?? null} />
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
