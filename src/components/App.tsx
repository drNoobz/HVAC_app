'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { setProjectProducts } from '@/domain/catalog';
import { setProjectConstructions } from '@/domain/constructionLibrary';
import { keepItems, openItemStore } from '@/domain/itemStore';
import { createId, nowIso } from '@/domain/ids';
import { cloneProject, freeProjectName } from '@/domain/projectOps';
import { addOpened, copyOfProject, readProjectFile, saveAllFile, saveStoreFile } from '@/domain/projectFiles';
import { emptyState, loadPlanner, mergeStored, PROJECTS_KEY, readPlanner, sameState, savePlanner, type PlannerState, type ReadProblem, type SaveProblem, type UnreadableEntry } from '@/domain/projectStore';
import type { Project, StoredTemplate } from '@/domain/types';
import { ConfirmDialog } from './ConfirmDialog';
import { LibraryPanel } from './LibraryPanel';
import { HelpButton } from './Help';
import { SettingsButton } from './Settings';
import { useThemeSync } from '@/domain/theme';
import { SaveNotice } from './SaveNotice';
import { StartScreen } from './StartScreen';
import { Studio, type EditHistory } from './Studio';

export default function App() {
  const router = useRouter();
  const params = useSearchParams();
  const projectId = params.get('project');
  const [ready, setReady] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [templates, setTemplates] = useState<StoredTemplate[]>([]);
  const [unreadable, setUnreadable] = useState<readonly UnreadableEntry[]>([]);
  /** The store could not be read. Nothing is written over it until the user starts without it. */
  const [readProblem, setReadProblem] = useState<ReadProblem | null>(null);
  const [startingOver, setStartingOver] = useState(false);
  const [saveProblem, setSaveProblem] = useState<SaveProblem | null>(null);
  const [retry, setRetry] = useState(0);
  /** What this tab last read or wrote: what differs from it is this tab's own change. */
  const stored = useRef<{ raw: string | null; state: PlannerState }>({ raw: null, state: emptyState() });
  const current = useRef<PlannerState>(emptyState());
  current.current = { projects, templates, unreadable: unreadable as UnreadableEntry[] };
  const show = useCallback((state: PlannerState) => {
    setProjects(state.projects);
    setTemplates(state.templates);
    setUnreadable(state.unreadable);
  }, []);
  /** Undo steps of each project, kept while this page is open: going back to the start page does not lose them. */
  const histories = useRef(new Map<string, EditHistory>());
  const [libraryOpen, setLibraryOpen] = useState(false);
  useThemeSync();

  useEffect(() => {
    // Over the plan and the 3D view a pinch zooms those, not the page. Everywhere else the browser's zoom is the user's.
    const block = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      if (event.target instanceof Element && event.target.closest('.stage-canvas')) event.preventDefault();
    };
    window.addEventListener('wheel', block, { capture: true, passive: false });
    return () => window.removeEventListener('wheel', block, { capture: true });
  }, []);

  useEffect(() => {
    let gone = false;
    void openItemStore().then(() => {
      if (gone) return;
      const { raw, read } = loadPlanner(keepItems);
      if (read.ok) {
        stored.current = { raw, state: read.state };
        show(read.state);
        setReady(true);
      } else if (read.problem === 'blocked') {
        setSaveProblem('blocked');
        setReady(true);
      } else {
        stored.current = { raw, state: emptyState() };
        setReadProblem(read.problem);
      }
    });
    return () => {
      gone = true;
    };
  }, [show]);

  useEffect(() => {
    if (!ready || sameState(current.current, stored.current.state)) return;
    const saved = savePlanner(current.current, stored.current.state, stored.current.raw, keepItems);
    if (!saved.ok) {
      setSaveProblem(saved.problem);
      return;
    }
    stored.current = { raw: saved.raw, state: saved.state };
    setSaveProblem(null);
    if (!sameState(saved.state, current.current)) show(saved.state);
  }, [ready, projects, templates, unreadable, retry, show]);

  // Another tab saved: take what it changed, and keep what this tab has not saved yet.
  useEffect(() => {
    if (!ready) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== PROJECTS_KEY || event.newValue == null) return;
      const read = readPlanner(event.newValue, keepItems);
      if (!read.ok) return;
      const merged = mergeStored(current.current, stored.current.state, read.state);
      const before = new Map(current.current.projects.map(item => [item.id, item]));
      // Undo must not bring back what was there before the other tab's change.
      for (const item of merged.projects) if (before.get(item.id)?.updatedAt !== item.updatedAt) histories.current.delete(item.id);
      stored.current = { raw: event.newValue, state: read.state };
      show(merged);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [ready, show]);

  useEffect(() => {
    if (!saveProblem) return;
    const ask = (event: BeforeUnloadEvent) => {
      if (!sameState(current.current, stored.current.state)) event.preventDefault();
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [saveProblem]);

  if (readProblem) {
    return (
      <div className="boot">
        <div className="boot-card">
          <h1>Your saved projects can’t be opened</h1>
          <p>
            {readProblem === 'newer'
              ? 'They were saved by a newer version of this app. Reload the page to get it.'
              : 'What this browser has stored for the app is damaged.'}{' '}
            Nothing has been changed or deleted. Save a copy before anything else.
          </p>
          <div className="button-row">
            <button type="button" className="btn primary" onClick={() => saveStoreFile()}>
              Save a copy
            </button>
            <button type="button" className="btn" onClick={() => window.location.reload()}>
              Reload
            </button>
            <button type="button" className="btn danger" onClick={() => setStartingOver(true)}>
              Start without them
            </button>
          </div>
        </div>
        {startingOver && (
          <ConfirmDialog
            title="Start without your saved projects?"
            confirm="Start without them"
            also={{ label: 'Save a copy first', run: () => saveStoreFile() }}
            onConfirm={() => {
              setReadProblem(null);
              setReady(true);
            }}
            onClose={() => setStartingOver(false)}
          >
            <p>The first project you make replaces what is stored. This can’t be undone.</p>
          </ConfirmDialog>
        )}
      </div>
    );
  }

  if (!ready) return <div className="boot">Loading workspace…</div>;

  const open = (id: string) => {
    setLibraryOpen(false);
    router.push(`/?project=${encodeURIComponent(id)}`);
  };
  const project = projects.find(item => item.id === projectId) ?? null;
  // Before anything below looks a product up.
  setProjectProducts(project?.products);
  setProjectConstructions(project?.constructions);

  const notice = saveProblem && !sameState(current.current, stored.current.state) && (
    <SaveNotice problem={saveProblem} onSaveFile={() => saveAllFile(current.current)} onRetry={() => setRetry(value => value + 1)} />
  );
  const historyOf = (id: string): EditHistory => {
    const kept = histories.current.get(id);
    if (kept) return kept;
    const fresh: EditHistory = { past: [], future: [] };
    histories.current.set(id, fresh);
    return fresh;
  };
  const openFiles = async (files: readonly File[]): Promise<string> => {
    const said: string[] = [];
    const state = emptyState();
    for (const file of files) {
      const read = readProjectFile(file.name, await file.text(), keepItems);
      if (!read.ok) {
        said.push(read.message);
        continue;
      }
      state.projects.push(...read.state.projects);
      state.templates.push(...read.state.templates);
      if (read.state.unreadable.length > 0) said.push(`Left out of ${file.name}, because they can’t be read: ${read.state.unreadable.map(item => item.name).join(', ')}.`);
    }
    const now = current.current;
    const opened = addOpened(now.projects, now.templates, state);
    if (opened.added.length + state.templates.length > 0) {
      setProjects(opened.projects);
      setTemplates(opened.templates);
      const names = opened.added.map(item => item.name);
      const also = state.templates.length > 0 ? `${state.templates.length} saved template${state.templates.length === 1 ? '' : 's'}` : '';
      said.unshift(`Opened ${[...(names.length > 3 ? [`${names.length} projects`] : names), ...(also ? [also] : [])].join(', ')}.`);
    }
    return said.join(' ');
  };

  if (!projectId && libraryOpen) {
    return (
      <div className="start">
        {notice}
        <header className="topbar">
          <div className="brand">
            <span className="mark">HP</span>
            <div>
              <strong>HVAC Project Planner</strong>
              <span>Library</span>
            </div>
          </div>
          <div className="top-actions">
            <button type="button" className="btn" onClick={() => setLibraryOpen(false)}>
              Back
            </button>
            <HelpButton />
          </div>
        </header>
        <LibraryPanel projects={projects} />
        <SettingsButton floating />
      </div>
    );
  }

  if (!projectId) {
    return (
      <>
      <StartScreen
        projects={projects}
        templates={templates}
        unreadable={unreadable}
        onOpenFiles={openFiles}
        onSaveAll={() => saveAllFile(current.current)}
        onDuplicate={item => setProjects(list => [copyOfProject(item, list), ...list])}
        onDeleteUnreadable={entry => setUnreadable(list => list.filter(item => item !== entry))}
        onCreate={next => {
          setProjects(list => [{ ...next, name: freeProjectName(next.name, list) }, ...list]);
          open(next.id);
        }}
        onOpen={open}
        onDeleteProject={id => setProjects(list => list.filter(item => item.id !== id))}
        onDeleteTemplate={id => setTemplates(list => list.filter(item => item.id !== id))}
        onOpenLibrary={() => setLibraryOpen(true)}
      />
      {notice}
      </>
    );
  }

  if (!project) {
    return (
      <div className="boot">
        <p>That project is not stored in this browser.</p>
        <button type="button" className="btn" onClick={() => router.push('/')}>
          Back to projects
        </button>
      </div>
    );
  }

  return (
    <>
    <Studio
      project={project}
      history={historyOf(project.id)}
      onDuplicate={() => {
        const copy = copyOfProject(project, projects);
        setProjects(list => [copy, ...list]);
        open(copy.id);
      }}
      projects={projects}
      templates={templates}
      onChange={next =>
        setProjects(list => list.map(item => (item.id === next.id ? { ...keepItems(next), preliminary: true, updatedAt: nowIso() } : item)))
      }
      onBack={() => router.push('/')}
      onSaveTemplate={name => {
        const snapshot = cloneProject(project, { name });
        const template: StoredTemplate = {
          id: createId('tpl'),
          name,
          description: '',
          updatedAt: nowIso(),
          project: snapshot,
        };
        setTemplates(list => [template, ...list]);
      }}
      onUpdateTemplate={() => {
        const templateId = project.createdFrom.templateId;
        if (!templateId) return;
        setTemplates(list =>
          list.map(item =>
            item.id === templateId ? { ...item, updatedAt: nowIso(), project: cloneProject(project, { name: item.name }) } : item
          )
        );
      }}
      onDeleteProject={() => {
        setProjects(list => list.filter(item => item.id !== project.id));
        histories.current.delete(project.id);
        router.push('/');
      }}
    />
    {notice}
    </>
  );
}
