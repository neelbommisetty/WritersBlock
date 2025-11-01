'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Content, Editor } from '@tiptap/react';
import { EditorContent, useEditor } from '@tiptap/react';
import CharacterCount from '@tiptap/extension-character-count';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import type { LucideIcon } from 'lucide-react';
import {
  Bold,
  Code2,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
  Underline as UnderlineIcon,
  Pilcrow,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type EditorContentValue = Content;
type EditorJSON = ReturnType<Editor['getJSON']>;

export interface StoryForgeEditorSnapshot {
  readonly json: EditorJSON;
  readonly text: string;
  readonly html: string;
  readonly characterCount: number;
}

export interface StoryForgeEditorProps {
  readonly initialContent?: EditorContentValue;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly maxCharacters?: number;
  readonly statusMessage?: string;
  readonly className?: string;
  readonly onUpdate?: (snapshot: StoryForgeEditorSnapshot) => void;
  readonly footerSlot?: React.ReactNode;
}

interface ToolbarButtonConfig {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly command: (editor: Editor) => void;
  readonly isActive?: (editor: Editor) => boolean;
  readonly isEnabled?: (editor: Editor) => boolean;
}

const DEFAULT_PLACEHOLDER =
  'Step into the Story Forge—pour every spark, tangent, or fragment and let the draft take shape.';

const DEFAULT_MAX_CHARACTERS = 4000;

const buildSnapshot = (editor: Editor): StoryForgeEditorSnapshot => ({
  json: editor.getJSON(),
  text: editor.getText(),
  html: editor.getHTML(),
  characterCount: editor.storage.characterCount?.characters() ?? editor.getText().length,
});

type HeadingLevel = Parameters<Editor['commands']['toggleHeading']>[0]['level'];

const toggleHeading = (level: HeadingLevel) => (editor: Editor) => {
  editor.chain().focus().toggleHeading({ level }).run();
};

const setParagraph = (editor: Editor) => {
  editor.chain().focus().setParagraph().run();
};

const insertHorizontalRule = (editor: Editor) => {
  editor.chain().focus().setHorizontalRule().run();
};

const toolbarConfig: ToolbarButtonConfig[] = [
  {
    icon: Pilcrow,
    label: 'Paragraph',
    command: setParagraph,
    isActive: (editor) => editor.isActive('paragraph'),
    isEnabled: (editor) => editor.can().chain().focus().setParagraph().run(),
  },
  {
    icon: Heading2,
    label: 'Heading 2',
    command: toggleHeading(2),
    isActive: (editor) => editor.isActive('heading', { level: 2 }),
    isEnabled: (editor) => editor.can().chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    icon: Heading3,
    label: 'Heading 3',
    command: toggleHeading(3 as HeadingLevel),
    isActive: (editor) => editor.isActive('heading', { level: 3 }),
    isEnabled: (editor) => editor.can().chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    icon: Bold,
    label: 'Bold',
    command: (editor) => editor.chain().focus().toggleBold().run(),
    isActive: (editor) => editor.isActive('bold'),
    isEnabled: (editor) => editor.can().chain().focus().toggleBold().run(),
  },
  {
    icon: Italic,
    label: 'Italic',
    command: (editor) => editor.chain().focus().toggleItalic().run(),
    isActive: (editor) => editor.isActive('italic'),
    isEnabled: (editor) => editor.can().chain().focus().toggleItalic().run(),
  },
  {
    icon: UnderlineIcon,
    label: 'Underline',
    command: (editor) => editor.chain().focus().toggleUnderline().run(),
    isActive: (editor) => editor.isActive('underline'),
    isEnabled: (editor) => editor.can().chain().focus().toggleUnderline().run(),
  },
  {
    icon: Strikethrough,
    label: 'Strikethrough',
    command: (editor) => editor.chain().focus().toggleStrike().run(),
    isActive: (editor) => editor.isActive('strike'),
    isEnabled: (editor) => editor.can().chain().focus().toggleStrike().run(),
  },
  {
    icon: Code2,
    label: 'Code',
    command: (editor) => editor.chain().focus().toggleCode().run(),
    isActive: (editor) => editor.isActive('code'),
    isEnabled: (editor) => editor.can().chain().focus().toggleCode().run(),
  },
  {
    icon: Quote,
    label: 'Block quote',
    command: (editor) => editor.chain().focus().toggleBlockquote().run(),
    isActive: (editor) => editor.isActive('blockquote'),
    isEnabled: (editor) => editor.can().chain().focus().toggleBlockquote().run(),
  },
  {
    icon: List,
    label: 'Bullet list',
    command: (editor) => editor.chain().focus().toggleBulletList().run(),
    isActive: (editor) => editor.isActive('bulletList'),
    isEnabled: (editor) => editor.can().chain().focus().toggleBulletList().run(),
  },
  {
    icon: ListOrdered,
    label: 'Numbered list',
    command: (editor) => editor.chain().focus().toggleOrderedList().run(),
    isActive: (editor) => editor.isActive('orderedList'),
    isEnabled: (editor) => editor.can().chain().focus().toggleOrderedList().run(),
  },
  {
    icon: Minus,
    label: 'Divider',
    command: insertHorizontalRule,
    isEnabled: (editor) => editor.can().chain().focus().setHorizontalRule().run(),
  },
];

const buildEditorExtensions = (placeholder: string, maxCharacters: number) => [
  StarterKit.configure({
    heading: {
      levels: [2, 3],
    },
  }),
  Underline,
  Placeholder.configure({
    placeholder,
    showOnlyWhenEditable: true,
  }),
  CharacterCount.configure({
    limit: maxCharacters,
  }),
];

export const StoryForgeEditor = ({
  className,
  disabled = false,
  footerSlot,
  initialContent,
  maxCharacters = DEFAULT_MAX_CHARACTERS,
  onUpdate,
  placeholder = DEFAULT_PLACEHOLDER,
  statusMessage,
}: StoryForgeEditorProps) => {
  const [characterCount, setCharacterCount] = useState(0);

  const extensions = useMemo(
    () => buildEditorExtensions(placeholder, maxCharacters),
    [placeholder, maxCharacters],
  );

  const editor = useEditor(
    {
      extensions,
      content: initialContent ?? '',
      editable: !disabled,
      onCreate: ({ editor }) => {
        setCharacterCount(buildSnapshot(editor).characterCount);
      },
      onUpdate: ({ editor }) => {
        const snapshot = buildSnapshot(editor);
        setCharacterCount(snapshot.characterCount);
        onUpdate?.(snapshot);
      },
      onSelectionUpdate: ({ editor }) => {
        setCharacterCount((prev) => {
          const next = editor.storage.characterCount?.characters() ?? prev;
          return next;
        });
      },
      immediatelyRender: false,
    },
    [disabled, extensions],
  );

  useEffect(() => {
    if (!editor) {
      return;
    }
    editor.setEditable(!disabled);
  }, [disabled, editor]);

  useEffect(() => {
    if (!editor) {
      return;
    }
    if (initialContent === undefined) {
      return;
    }

    editor.commands.setContent(initialContent, { emitUpdate: false });
    setCharacterCount(buildSnapshot(editor).characterCount);
  }, [editor, initialContent]);

  const limitLabel =
    maxCharacters > 0 ? `${characterCount.toLocaleString()} / ${maxCharacters.toLocaleString()}` : '';

  const undoDisabled = disabled || !editor?.can().chain().focus().undo().run();
  const redoDisabled = disabled || !editor?.can().chain().focus().redo().run();

  return (
    <section
      aria-disabled={disabled}
      className={cn(
        'flex w-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm',
        'flex-1 min-h-0',
        disabled && 'opacity-80 saturate-75',
        className,
      )}
      role="group"
    >
      <div className="flex-shrink-0 flex flex-wrap items-center gap-1 border-b border-border bg-muted/20 px-3 py-2">
        {toolbarConfig.map(({ command, icon: Icon, isActive, isEnabled, label }) => {
          const active = Boolean(editor && isActive?.(editor));
          const unavailable = disabled || !editor || (isEnabled ? !isEnabled(editor) : false);

          return (
            <Button
              key={label}
              aria-label={label}
              aria-pressed={active}
              className={cn(
                'h-8 w-8 px-0 text-foreground',
                active && 'bg-primary/15 text-primary',
              )}
              disabled={unavailable}
              size="sm"
              type="button"
              variant="ghost"
              onMouseDown={(event) => {
                event.preventDefault();
                if (!editor || unavailable) {
                  return;
                }
                command(editor);
              }}
            >
              <Icon className="h-4 w-4" />
            </Button>
          );
        })}
        <span className="ml-auto flex items-center gap-1">
          <Button
            aria-label="Undo"
            className="h-8 w-8 px-0"
            disabled={undoDisabled}
            size="sm"
            type="button"
            variant="ghost"
            onMouseDown={(event) => {
              event.preventDefault();
              if (!editor || undoDisabled) {
                return;
              }
              editor.chain().focus().undo().run();
            }}
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            aria-label="Redo"
            className="h-8 w-8 px-0"
            disabled={redoDisabled}
            size="sm"
            type="button"
            variant="ghost"
            onMouseDown={(event) => {
              event.preventDefault();
              if (!editor || redoDisabled) {
                return;
              }
              editor.chain().focus().redo().run();
            }}
          >
            <Redo2 className="h-4 w-4" />
          </Button>
        </span>
      </div>
      <div className="story-forge-editor-scroll relative flex-1 min-h-0 overflow-y-auto">
        <EditorContent className="story-forge-editor px-4 py-5" editor={editor} />
      </div>
      <footer className="flex-shrink-0 flex flex-col gap-1 border-t border-border bg-muted/10 px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span>{statusMessage ?? 'Drafting in Story Forge mode'}</span>
        <div className="flex items-center gap-2">
          {footerSlot}
          {limitLabel && <span className="font-mono text-[11px] uppercase tracking-wide">{limitLabel}</span>}
        </div>
      </footer>
    </section>
  );
};

StoryForgeEditor.displayName = 'StoryForgeEditor';
