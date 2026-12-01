'use client';

import { useEffect, useRef, useState } from 'react';
import { saveProjectFile, saveUnreadableFile } from '@/domain/projectFiles';
import type { UnreadableEntry } from '@/domain/projectStore';
import { withPreferences } from '@/domain/preferences';
import { cloneProject, createBlankProject } from '@/domain/projectOps';
import { BUILTIN_TEMPLATES } from '@/domain/templates';
import { type Project, type StoredTemplate } from '@/domain/types';
import { ConfirmDialog } from './ConfirmDialog';
import { DeleteProject } from './DeleteProject';
import { HelpButton } from './Help';
import { SettingsButton } from './Settings';

export function StartScreen({
  projects,
  templates,
  unreadable,
  onCreate,
  onOpen,
  onOpenFiles,
  onSaveAll,
  onDuplicate,
  onDeleteProject,
  onDeleteTemplate,
  onDeleteUnreadable,
  onOpenLibrary,
}: {
  projects: Project[];
  templates: StoredTemplate[];
  unreadable: readonly UnreadableEntry[];
  onCreate: (project: Project) => void;
  onOpen: (id: string) => void;
  /** Read project files. Says what was opened, or why not. */
  onOpenFiles: (files: readonly File[]) => Promise<string>;
  onSaveAll: () => void;
  onDuplicate: (project: Project) => void;
  onDeleteProject: (id: string) => void;
  onDeleteTemplate: (id: string) => void;
  onDeleteUnreadable: (entry: UnreadableEntry) => void;
  onOpenLibrary: () => void;
}) {
  const [deleting, setDeleting] = useState<{ kind: 'project'; item: Project } | { kind: 'template'; item: StoredTemplate } | { kind: 'unreadable'; item: UnreadableEntry } | null>(null);
  const [opened, setOpened] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const recent = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <div className="start">
      <header className="topbar">
        <div className="brand">
          <span className="mark">HP</span>
          <div>
            <strong>HVAC Project Planner</strong>
            <span>Plan, check and schedule HVAC</span>
          </div>
        </div>
        <div className="top-actions">
          <button type="button" className="btn" onClick={onOpenLibrary}>
            Library
          </button>
          <HelpButton />
        </div>
      </header>
      <main className="start-grid">
        <section>
          <p className="kicker">Start</p>
          <h1>New project</h1>
          <div className="choice-list">
            <button type="button" className="choice" onClick={() => onCreate(withPreferences(createBlankProject()))}>
              <strong>Blank project</strong>
            </button>
            {BUILTIN_TEMPLATES.map(template => (
              <button key={template.id} type="button" className="choice" onClick={() => onCreate(withPreferences(template.create()))}>
                <strong>{template.name}</strong>
                <span>{template.description}</span>
              </button>
            ))}
          </div>
          {templates.length > 0 && (
            <>
              <h2>Saved templates</h2>
              <div className="choice-list">
                {templates.map(template => (
                  <article key={template.id} className="choice static">
                    <strong>{template.name}</strong>
                    <span>{template.description}</span>
                    <span className="button-row">
                      <button type="button" className="btn primary" onClick={() => onCreate(fromTemplate(template))}>
                        Start project
                      </button>
                      <button type="button" className="btn" onClick={() => setDeleting({ kind: 'template', item: template })}>
                        Delete template
                      </button>
                    </span>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
        <section>
          <p className="kicker">This browser</p>
          <header className="project-head">
            <h2>Projects</h2>
            <button type="button" className="btn" onClick={() => picker.current?.click()} title="Open a project file saved from this app">
              Open file
            </button>
            {projects.length + templates.length > 0 && (
              <button type="button" className="btn" onClick={onSaveAll} title="Every project and saved template in one file, to keep or take to another browser">
                Back up all
              </button>
            )}
            <input
              ref={picker}
              type="file"
              accept=".json,application/json"
              multiple
              hidden
              onChange={event => {
                const files = [...(event.target.files ?? [])];
                event.target.value = '';
                if (files.length > 0) void onOpenFiles(files).then(setOpened);
              }}
            />
          </header>
          {opened && (
            <p className="project-note" role="status">
              {opened}
            </p>
          )}
          {recent.length + unreadable.length === 0 ? (
            <p className="empty">No saved projects yet.</p>
          ) : (
            <ul className="project-list">
              {recent.map(project => (
                <ProjectRow key={project.id} project={project} onOpen={onOpen} onDuplicate={onDuplicate} onDelete={item => setDeleting({ kind: 'project', item })} />
              ))}
              {unreadable.map((entry, index) => (
                <li key={`unreadable-${index}`}>
                  <div className="project-main is-unreadable">
                    <strong>{entry.name}</strong>
                    <span>This {entry.what} can’t be read. It is kept as it is, and your other projects are fine.</span>
                  </div>
                  <RowMenu
                    label={entry.name}
                    items={[
                      { label: 'Save a copy of it', run: () => saveUnreadableFile(entry) },
                      { label: 'Delete', danger: true, run: () => setDeleting({ kind: 'unreadable', item: entry }) },
                    ]}
                  />
                </li>
              ))}
            </ul>
          )}
          <p className="muted project-where">
            Projects are kept in this browser only.{projects.length > 0 && ' Clearing its data deletes them: use Back up all, or ⋯ → Save project file.'}
          </p>
        </section>
      </main>
      <SettingsButton floating />
      {deleting?.kind === 'project' && <DeleteProject project={deleting.item} onConfirm={() => onDeleteProject(deleting.item.id)} onClose={() => setDeleting(null)} />}
      {deleting?.kind === 'template' && (
        <ConfirmDialog title={`Delete “${deleting.item.name}”?`} confirm="Delete template" onConfirm={() => onDeleteTemplate(deleting.item.id)} onClose={() => setDeleting(null)}>
          <p>Projects made from it stay. This can’t be undone.</p>
        </ConfirmDialog>
      )}
      {deleting?.kind === 'unreadable' && (
        <ConfirmDialog
          title={`Delete “${deleting.item.name}”?`}
          confirm="Delete"
          also={{ label: 'Save a copy first', run: () => saveUnreadableFile(deleting.item) }}
          onConfirm={() => onDeleteUnreadable(deleting.item)}
          onClose={() => setDeleting(null)}
        >
          <p>A later version of the app may be able to read it. This can’t be undone.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function ProjectRow({ project, onOpen, onDuplicate, onDelete }: { project: Project; onOpen: (id: string) => void; onDuplicate: (project: Project) => void; onDelete: (project: Project) => void }) {
  return (
    <li>
      <button type="button" className="project-main" onClick={() => onOpen(project.id)}>
        <strong>{project.name}</strong>
        <span>
          {project.createdFrom.label} · {project.rooms.length} {project.rooms.length === 1 ? 'space' : 'spaces'} · {project.equipment.length} {project.equipment.length === 1 ? 'item' : 'items'} · {project.units}
        </span>
      </button>
      <RowMenu
        label={project.name}
        items={[
          { label: 'Duplicate', run: () => onDuplicate(project) },
          { label: 'Save project file', run: () => saveProjectFile(project) },
          { label: 'Delete', danger: true, run: () => onDelete(project) },
        ]}
      />
    </li>
  );
}

/** What else can be done with a row. A click elsewhere or Escape closes it. */
function RowMenu({ label, items }: { label: string; items: readonly { label: string; danger?: boolean; run: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="menu" ref={box}>
      <button type="button" className="btn icon" aria-label={`More for ${label}`} aria-expanded={open} onClick={() => setOpen(value => !value)}>
        ⋯
      </button>
      {open && (
        <div className="menu-panel">
          {items.map(item => (
            <button
              key={item.label}
              type="button"
              className={item.danger ? 'danger' : undefined}
              onClick={() => {
                setOpen(false);
                item.run();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function fromTemplate(template: StoredTemplate): Project {
  return cloneProject(template.project, {
    name: template.name.replace(/ template$/i, ''),
    createdFrom: { kind: 'custom-template', templateId: template.id, label: template.name },
  });
}
