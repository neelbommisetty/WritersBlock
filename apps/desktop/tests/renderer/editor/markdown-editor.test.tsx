import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { MarkdownEditor } from '../../../src/renderer/editor/markdown-editor.js';

describe('Markdown editor', () => {
  it('renders an accessible controlled raw Markdown surface', () => {
    const markdown = '# Opening\n\nA **quiet** beginning.';
    const markup = renderToStaticMarkup(
      <MarkdownEditor onChange={vi.fn()} onSelectionChange={vi.fn()} value={markdown} />,
    );

    const labelTarget = markup.match(/<label[^>]*for="([^"]+)"/)?.[1];

    expect(labelTarget).toBeDefined();
    expect(markup).toContain(`<textarea aria-describedby="${labelTarget}-description"`);
    expect(markup).toContain(`id="${labelTarget}"`);
    expect(markup).toContain('spellCheck="true"');
    expect(markup).toContain('wrap="soft"');
    expect(markup).toContain('# Opening\n\nA **quiet** beginning.</textarea>');
    expect(markup).toContain('Formatting marks remain part of the text.');
  });

  it('supports a specific label and an honestly disabled surface', () => {
    const markup = renderToStaticMarkup(
      <MarkdownEditor
        disabled
        label="Chapter 12 Markdown"
        onChange={vi.fn()}
        onSelectionChange={vi.fn()}
        value=""
      />,
    );

    expect(markup).toContain('Chapter 12 Markdown');
    expect(markup).toContain('<textarea');
    expect(markup).toContain(' disabled=""');
  });
});
