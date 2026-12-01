'use client';

/**
 * Help: every guide of the app, opened from the top right of every screen. Guides and their sections are listed on the
 * left with a search over all of them. Settings holds preferences only, never help.
 */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { matchesSearch } from '@/domain/searchWords';
import { PROBLEMS, TUTORIALS } from '@/tutorials';
import type { Tutorial, TutorialBlock, TutorialSection, TutorialStep } from '@/tutorials/types';
import { SearchBox } from './SideSearch';
import { useEscape } from './useEscape';

const HOME = 'home';
const PROBLEMS_PAGE = 'problems';

const sectionPage = (tutorial: Tutorial, section: TutorialSection) => `${tutorial.id}/${section.id}`;

/** Every section of every guide, in reading order. */
const GUIDE_PAGES = TUTORIALS.flatMap(tutorial => tutorial.sections.map((section, index) => ({ id: sectionPage(tutorial, section), tutorial, section, index })));
type GuidePage = (typeof GUIDE_PAGES)[number];

const stepAnchor = (page: GuidePage, stepId: string) => `tut-${page.tutorial.id}-${page.section.id}-${stepId}`;

/** Where Help was last, so a reader comes back to the section they are following. */
let lastPage = HOME;

const blockText = (block: TutorialBlock): string => (block.kind === 'list' ? block.items.join(' ') : block.kind === 'table' ? [...block.head, ...block.rows.flat()].join(' ') : block.text);
const stepText = (page: GuidePage, step: TutorialStep) =>
  [page.tutorial.title, page.section.title, step.title, step.intro ?? '', ...(step.callouts ?? []), ...(step.after ?? []).map(blockText)].join(' ').replace(/[*`]/g, '');

/** The steps and problems a search finds. */
function searchHelp(query: string) {
  const steps = GUIDE_PAGES.flatMap(page => page.section.steps.filter(step => matchesSearch(query, stepText(page, step))).map(step => ({ page, step })));
  // Steps named by the words first.
  const named = (step: TutorialStep) => (matchesSearch(query, step.title) ? 0 : 1);
  return { steps: steps.sort((a, b) => named(a.step) - named(b.step)), problems: PROBLEMS.some(block => matchesSearch(query, blockText(block))) };
}

/** Opens Help. A narrow window shows the icon alone. */
export function HelpButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn ghost help-button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label="Help" title="Help: guides and common problems">
        <HelpIcon />
        <span>Help</span>
      </button>
      {open && createPortal(<HelpWindow onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function HelpWindow({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState(lastPage);
  const [query, setQuery] = useState('');
  const [goTo, setGoTo] = useState<string | null>(null);
  const content = useRef<HTMLElement>(null);
  const guide = GUIDE_PAGES.find(item => item.id === page);
  const found = useMemo(() => (query.trim() ? searchHelp(query) : null), [query]);
  const open = (id: string) => {
    lastPage = id;
    setPage(id);
    setQuery('');
    content.current?.scrollTo({ top: 0 });
  };
  useEscape(onClose);
  // A search result opens its section at the step.
  useEffect(() => {
    if (!goTo) return;
    document.getElementById(goTo)?.scrollIntoView({ block: 'start' });
    setGoTo(null);
  }, [goTo]);
  const item = (id: string, label: ReactNode) => {
    const on = id === page && !found;
    return (
      <button key={id} type="button" className={on ? 'active' : ''} aria-current={on ? 'page' : undefined} onClick={() => open(id)}>
        {label}
      </button>
    );
  };
  return (
    <div className="win-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <div className="win" role="dialog" aria-modal="true" aria-label="Help">
        <nav className="win-nav" aria-label="Help pages">
          <h2>Help</h2>
          <SearchBox label="Search help" value={query} onChange={setQuery} />
          {item(HOME, 'All guides')}
          {TUTORIALS.map(tutorial => (
            <div key={tutorial.id} className="help-guide" role="group" aria-label={tutorial.title}>
              <h3>{tutorial.title}</h3>
              {tutorial.sections.map((section, index) =>
                item(
                  sectionPage(tutorial, section),
                  <>
                    <span className="help-guide-number">{index + 1}</span>
                    {section.title}
                  </>,
                ),
              )}
            </div>
          ))}
          <div className="help-guide is-plain">{item(PROBLEMS_PAGE, 'Fix a problem')}</div>
        </nav>
        <section className="win-content" ref={content}>
          <button type="button" className="win-close" onClick={onClose} aria-label="Close help">
            ×
          </button>
          {found ? (
            <div className="howto">
              <h1>Search</h1>
              {found.steps.length === 0 && !found.problems && <p className="howto-lead">Nothing in Help matches “{query.trim()}”.</p>}
              <ul className="help-found">
                {found.steps.map(({ page: at, step }) => (
                  <li key={stepAnchor(at, step.id)}>
                    <button
                      type="button"
                      onClick={() => {
                        open(at.id);
                        setGoTo(stepAnchor(at, step.id));
                      }}
                    >
                      <strong>{step.title}</strong>
                      <span>
                        {at.tutorial.title} › {at.section.title}
                      </span>
                    </button>
                  </li>
                ))}
                {found.problems && (
                  <li>
                    <button type="button" onClick={() => open(PROBLEMS_PAGE)}>
                      <strong>Fix a problem</strong>
                      <span>Common problems</span>
                    </button>
                  </li>
                )}
              </ul>
            </div>
          ) : guide ? (
            <SectionView key={guide.id} page={guide} onOpen={open} />
          ) : page === PROBLEMS_PAGE ? (
            <Problems onOpen={open} />
          ) : (
            <Home onOpen={open} />
          )}
        </section>
      </div>
    </div>
  );
}

const stepCount = (section: TutorialSection) => `${section.steps.length} ${section.steps.length === 1 ? 'step' : 'steps'} · about ${section.minutes} min`;

function Home({ onOpen }: { onOpen: (page: string) => void }) {
  return (
    <div className="howto">
      <h1>Help</h1>
      <p className="howto-lead">Step-by-step guides with pictures from the app. Each picture has numbered markers that match the steps under it. Pick a section, or search.</p>
      {TUTORIALS.map(tutorial => (
        <section key={tutorial.id} className="howto-guide">
          <h2>{tutorial.title}</h2>
          <p className="howto-lead">{tutorial.summary}</p>
          <div className="howto-cards">
            {tutorial.sections.map((section, index) => {
              const cover = section.steps.find(step => step.image)?.image;
              return (
                <button key={section.id} type="button" className="howto-card" onClick={() => onOpen(sectionPage(tutorial, section))}>
                  {cover && <img src={`${tutorial.imageDir}/${cover}`} alt="" loading="lazy" />}
                  <strong>
                    {index + 1}. {section.title}
                  </strong>
                  <span>{section.summary}</span>
                  <small>{stepCount(section)}</small>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <section className="howto-guide">
        <h2>Fix a problem</h2>
        <p className="howto-lead">What to do when something goes wrong.</p>
        <button type="button" className="btn" onClick={() => onOpen(PROBLEMS_PAGE)}>
          Common problems
        </button>
      </section>
    </div>
  );
}

function Problems({ onOpen }: { onOpen: (page: string) => void }) {
  return (
    <article className="tutorial">
      <button type="button" className="tutorial-back" onClick={() => onOpen(HOME)}>
        ‹ All guides
      </button>
      <h1>Fix a problem</h1>
      <Blocks blocks={PROBLEMS} />
    </article>
  );
}

function SectionView({ page, onOpen }: { page: GuidePage; onOpen: (page: string) => void }) {
  const { tutorial, section, index } = page;
  const near = (offset: number) => GUIDE_PAGES.find(item => item.tutorial === tutorial && item.index === index + offset);
  const previous = near(-1);
  const next = near(1);
  return (
    <article className="tutorial">
      <button type="button" className="tutorial-back" onClick={() => onOpen(HOME)}>
        ‹ All guides
      </button>
      <p className="tutorial-guide">{tutorial.title}</p>
      <h1>
        {index + 1}. {section.title}
      </h1>
      <p className="tutorial-meta">{stepCount(section)}</p>
      {section.intro && <Blocks blocks={section.intro} />}
      {section.steps.length > 1 && (
        <ol className="tutorial-toc">
          {section.steps.map(step => (
            <li key={step.id}>
              <a
                href={`#${stepAnchor(page, step.id)}`}
                onClick={event => {
                  // Scroll inside the dialog; leave the app's URL alone.
                  event.preventDefault();
                  document.getElementById(stepAnchor(page, step.id))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              >
                {step.title}
              </a>
            </li>
          ))}
        </ol>
      )}
      {section.steps.map((step, number) => (
        <section key={step.id} id={stepAnchor(page, step.id)} className="tutorial-step">
          <h2>
            <span className="tutorial-step-number">{number + 1}</span>
            {step.title}
          </h2>
          {step.intro && <p>{rich(step.intro)}</p>}
          {step.image && (
            <a className="tutorial-shot" href={`${tutorial.imageDir}/${step.image}`} target="_blank" rel="noreferrer" title="Open full size">
              <img src={`${tutorial.imageDir}/${step.image}`} alt={step.alt ?? step.title} loading="lazy" />
            </a>
          )}
          {step.callouts && step.callouts.length > 0 && (
            <ol className="tutorial-callouts">
              {step.callouts.map((text, n) => (
                <li key={n}>
                  <span className="tutorial-marker" aria-hidden="true">
                    {n + 1}
                  </span>
                  <span>{rich(text)}</span>
                </li>
              ))}
            </ol>
          )}
          {step.after && <Blocks blocks={step.after} />}
        </section>
      ))}
      {section.outro?.map(part => (
        <section key={part.title} className="tutorial-step">
          <h2>{part.title}</h2>
          <Blocks blocks={part.blocks} />
        </section>
      ))}
      <nav className="tutorial-pager" aria-label="Sections of this guide">
        {previous && (
          <button type="button" className="btn" onClick={() => onOpen(previous.id)}>
            ‹ {previous.section.title}
          </button>
        )}
        {next && (
          <button type="button" className="btn primary" onClick={() => onOpen(next.id)}>
            {next.section.title} ›
          </button>
        )}
      </nav>
    </article>
  );
}

function Blocks({ blocks }: { blocks: readonly TutorialBlock[] }) {
  return (
    <>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'p':
            return <p key={index}>{rich(block.text)}</p>;
          case 'note':
            return (
              <p key={index} className="tutorial-note">
                {rich(block.text)}
              </p>
            );
          case 'list':
            return (
              <ul key={index}>
                {block.items.map((item, n) => (
                  <li key={n}>{rich(item)}</li>
                ))}
              </ul>
            );
          case 'table':
            return (
              <table key={index} className="tutorial-table">
                <thead>
                  <tr>
                    {block.head.map(cell => (
                      <th key={cell}>{rich(cell)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) => (
                        <td key={c}>{rich(cell)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
        }
      })}
    </>
  );
}

/** **bold** and `code` inside tutorial text. */
function rich(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

function HelpIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M9.3 9.2a2.8 2.8 0 0 1 5.4.9c0 1.9-2.7 2.3-2.7 4" />
      <path d="M12 17.2v.1" />
    </svg>
  );
}
