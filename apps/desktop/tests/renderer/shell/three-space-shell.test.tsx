import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { ThreeSpaceShell } from '../../../src/renderer/shell/three-space-shell.js';
import type { WorkspaceSpace } from '../../../src/renderer/state/workspace-state.js';

function render(selectedSpace: WorkspaceSpace): string {
  return renderToStaticMarkup(
    <ThreeSpaceShell
      health={{ label: 'Desktop connected', tone: 'connected' }}
      onSelectSpace={vi.fn()}
      selectedSpace={selectedSpace}
    />,
  );
}

describe('three-space shell', () => {
  it.each([
    ['project', 'Project', 'No writing projects yet'],
    ['work', 'Work', 'The desk is waiting for a project'],
    ['collaboration', 'Collaboration', 'Collaboration is quiet for now'],
  ] as const)('renders %s as the selected semantic workspace', (space, label, emptyTitle) => {
    const markup = render(space);

    expect(markup).toContain('<nav aria-label="Workspace spaces">');
    expect(markup).toContain(`aria-controls="workspace-space-${space}" aria-pressed="true"`);
    expect(markup).toContain(`id="workspace-space-${space}-title">${label}</h2>`);
    expect(markup).toContain(`<h3>${emptyTitle}</h3>`);
    expect(markup).toContain('role="status"');
    expect(markup).toContain('Desktop connected');
  });

  it('keeps all three named regions in the document and hides inactive regions', () => {
    const markup = render('work');

    for (const space of ['project', 'work', 'collaboration']) {
      expect(markup).toContain(`id="workspace-space-${space}"`);
    }
    expect(markup.match(/ hidden=""/g)).toHaveLength(2);
    expect(markup.match(/aria-pressed="false"/g)).toHaveLength(2);
  });

  it('uses honest empty-state copy without invented manuscripts or collaborators', () => {
    const markup = render('project');

    expect(markup).toContain('Create and open project work arrives in the next product slice.');
    expect(markup).toContain('Sharing and review are not connected in this build.');
    expect(markup).not.toContain('Chapter 1');
    expect(markup).not.toContain('Jane');
    expect(markup).not.toContain('AI suggestion');
  });

  it('renders a retry action only when supplied', () => {
    const withoutRetry = render('project');
    const withRetry = renderToStaticMarkup(
      <ThreeSpaceShell
        health={{ label: 'Desktop connection unavailable', onRetry: vi.fn(), tone: 'unavailable' }}
        onSelectSpace={vi.fn()}
        selectedSpace="project"
      />,
    );

    expect(withoutRetry).not.toContain('Try again');
    expect(withRetry).toContain('Try again');
    expect(withRetry).toContain('data-tone="unavailable"');
  });
});
