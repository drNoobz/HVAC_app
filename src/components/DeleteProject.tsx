'use client';

import { saveProjectFile } from '@/domain/projectFiles';
import type { Project } from '@/domain/types';
import { ConfirmDialog } from './ConfirmDialog';

/** Asked wherever a project can be deleted. */
export function DeleteProject({ project, onConfirm, onClose }: { project: Project; onConfirm: () => void; onClose: () => void }) {
  return (
    <ConfirmDialog
      title={`Delete “${project.name || 'Untitled project'}”?`}
      confirm="Delete project"
      also={{ label: 'Save a project file first', run: () => saveProjectFile(project) }}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <p>It is removed from this browser, with everything in it. This can’t be undone.</p>
    </ConfirmDialog>
  );
}
