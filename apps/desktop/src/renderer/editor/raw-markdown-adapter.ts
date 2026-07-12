export interface RawMarkdownDocument {
  readonly source: string;
}

export interface RawMarkdownSelection {
  /** Half-open UTF-16 code-unit range `[start, end)`. */
  readonly end: number;
  readonly start: number;
  readonly text: string;
  readonly unit: 'utf16-code-unit';
}

function clampOffset(offset: number, length: number): number {
  if (!Number.isFinite(offset)) return 0;
  return Math.min(length, Math.max(0, Math.trunc(offset)));
}

export function parseRawMarkdown(source: string): RawMarkdownDocument {
  return { source };
}

export function serializeRawMarkdown(document: RawMarkdownDocument): string {
  return document.source;
}

export function selectRawMarkdown(
  document: RawMarkdownDocument,
  firstOffset: number,
  secondOffset: number,
): RawMarkdownSelection {
  const first = clampOffset(firstOffset, document.source.length);
  const second = clampOffset(secondOffset, document.source.length);
  const start = Math.min(first, second);
  const end = Math.max(first, second);

  return {
    end,
    start,
    text: document.source.slice(start, end),
    unit: 'utf16-code-unit',
  };
}

export const rawMarkdownAdapter = Object.freeze({
  parse: parseRawMarkdown,
  select: selectRawMarkdown,
  serialize: serializeRawMarkdown,
});
