/** §17 模板 contract：render(ResumeContent, TemplateId) → React Tree；纯 CSS 无 JS，同源渲染供预览与打印复用 */
import type { ResumeContent, TemplateId } from '../core/types';

export default function ResumeDocument({ content, templateId }: { content: ResumeContent; templateId: TemplateId }) {
  const cls = templateId === 'two-column' ? 'tpl-two-column' : templateId === 'classic' ? 'tpl-classic' : '';
  const sections = content.sections;
  const side = templateId === 'two-column';

  const block = (id: string) => {
    const s = sections.find((x) => x.id === id);
    if (!s) return null;
    return (
      <section className="section" key={s.id}>
        <h2>{s.title}</h2>
        <ul>{s.bullets.map((b) => <li className="bullet" key={b.id}>{b.text}</li>)}</ul>
      </section>
    );
  };

  return (
    <article className={`resume-doc ${cls}`}>
      <header className="doc-header">
        <h1>{content.name}</h1>
        <div className="doc-title">{content.title}</div>
        <div className="doc-contact">{content.contact.city} · {content.contact.email} · {content.contact.phone}</div>
        <div className="doc-rule" />
      </header>
      {side ? (
        <>
          <div className="doc-side">{block('basic')}{block('education')}{block('skills')}</div>
          <div className="doc-main">{block('work')}{block('project')}</div>
        </>
      ) : (
        <div className="doc-main">{sections.map((s) => (
          <section className="section" key={s.id}>
            <h2>{s.title}</h2>
            <ul>{s.bullets.map((b) => <li className="bullet" key={b.id}>{b.text}</li>)}</ul>
          </section>
        ))}</div>
      )}
    </article>
  );
}
