import React, { type ChangeEvent, type SyntheticEvent, useId } from 'react';

import {
  parseRawMarkdown,
  selectRawMarkdown,
  type RawMarkdownSelection,
} from './raw-markdown-adapter.js';

export interface MarkdownEditorProps {
  readonly disabled?: boolean;
  readonly label?: string;
  readonly onChange: (markdown: string) => void;
  readonly onSelectionChange: (selection: RawMarkdownSelection) => void;
  readonly value: string;
}

export function MarkdownEditor({
  disabled = false,
  label = 'Manuscript Markdown',
  onChange,
  onSelectionChange,
  value,
}: MarkdownEditorProps) {
  const generatedId = useId();
  const editorId = `markdown-editor-${generatedId}`;
  const descriptionId = `${editorId}-description`;

  const reportSelection = (target: HTMLTextAreaElement): void => {
    onSelectionChange(
      selectRawMarkdown(parseRawMarkdown(target.value), target.selectionStart, target.selectionEnd),
    );
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>): void => {
    onChange(event.currentTarget.value);
    reportSelection(event.currentTarget);
  };

  const handleSelect = (event: SyntheticEvent<HTMLTextAreaElement>): void => {
    reportSelection(event.currentTarget);
  };

  return (
    <div className="markdown-editor">
      <label className="markdown-editor__label" htmlFor={editorId}>
        {label}
      </label>
      <p className="markdown-editor__description" id={descriptionId}>
        Edit the manuscript as raw Markdown. Formatting marks remain part of the text.
      </p>
      <textarea
        aria-describedby={descriptionId}
        className="markdown-editor__surface"
        disabled={disabled}
        id={editorId}
        onChange={handleChange}
        onSelect={handleSelect}
        rows={24}
        spellCheck
        value={value}
        wrap="soft"
      />
    </div>
  );
}
