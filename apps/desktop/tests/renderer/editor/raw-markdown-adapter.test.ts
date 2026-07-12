import { describe, expect, it } from 'vitest';

import {
  parseRawMarkdown,
  rawMarkdownAdapter,
  selectRawMarkdown,
  serializeRawMarkdown,
} from '../../../src/renderer/editor/raw-markdown-adapter.js';

describe('raw Markdown editor adapter', () => {
  it('round-trips supported Markdown without changing ordinary input', () => {
    const markdown = [
      '# Chapter 12',
      '',
      'A paragraph with *emphasis*, **strong text**, and [a link](https://example.com).',
      '',
      '> A restrained warning.',
      '',
      '- First beat',
      '- Second beat',
      '',
      '1. Enter the harbor',
      '2. Notice the silence',
      '',
      '***',
      '',
      'The scene continues.  ',
      '',
    ].join('\r\n');

    const document = parseRawMarkdown(markdown);

    expect(serializeRawMarkdown(document)).toBe(markdown);
    expect(rawMarkdownAdapter.serialize(rawMarkdownAdapter.parse(markdown))).toBe(markdown);
  });

  it('returns canonical half-open UTF-16 selections, including astral characters', () => {
    const document = parseRawMarkdown('A😀B');

    expect(selectRawMarkdown(document, 1, 3)).toEqual({
      end: 3,
      start: 1,
      text: '😀',
      unit: 'utf16-code-unit',
    });
    expect(selectRawMarkdown(document, 3, 1)).toEqual({
      end: 3,
      start: 1,
      text: '😀',
      unit: 'utf16-code-unit',
    });
  });

  it('clamps selections to the source and preserves collapsed ranges', () => {
    const document = parseRawMarkdown('harbor');

    expect(selectRawMarkdown(document, -20, 200)).toEqual({
      end: 6,
      start: 0,
      text: 'harbor',
      unit: 'utf16-code-unit',
    });
    expect(selectRawMarkdown(document, 4, 4)).toEqual({
      end: 4,
      start: 4,
      text: '',
      unit: 'utf16-code-unit',
    });
  });

  it('keeps a long chapter exact and selects near its end', () => {
    const paragraph = 'The fog pressed against the harbor wall while Mara kept walking.\n\n';
    const markdown = `# The Harbor\n\n${paragraph.repeat(8_000)}***\n\nThe last line.\n`;
    const document = rawMarkdownAdapter.parse(markdown);
    const start = markdown.lastIndexOf('The last line.');

    expect(rawMarkdownAdapter.serialize(document)).toBe(markdown);
    expect(rawMarkdownAdapter.select(document, start, start + 14)).toEqual({
      end: start + 14,
      start,
      text: 'The last line.',
      unit: 'utf16-code-unit',
    });
  });
});
