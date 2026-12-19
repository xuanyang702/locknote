import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  ChevronDown,
  Code2,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Indent,
  Outdent,
  Palette,
  Plus,
  Quote,
  Redo2,
  Strikethrough,
  Type,
  Underline,
  Undo2,
} from 'lucide-react';
import {
  ALIGNMENTS,
  FONT_SIZES,
  HIGHLIGHT_COLORS,
  TEXT_COLORS,
  type BlockKind,
} from '../markdownRichFormat';

export type ToolbarLabels = {
  undo: string;
  redo: string;
  insert: string;
  paragraph: string;
  fontSize: string;
  bold: string;
  italic: string;
  strikethrough: string;
  underline: string;
  moreText: string;
  textColor: string;
  highlight: string;
  align: string;
  unorderedList: string;
  orderedList: string;
  indent: string;
  outdent: string;
  taskList: string;
  link: string;
  quote: string;
  divider: string;
  image: string;
  codeBlock: string;
  inlineCode: string;
  highlightBlock: string;
  collapseBlock: string;
  columns: string;
  heading1: string;
  heading2: string;
  heading3: string;
  heading4: string;
  heading5: string;
  heading6: string;
  body: string;
};

type Props = {
  labels: ToolbarLabels;
  onUndo: () => void;
  onRedo: () => void;
  onInsertMenu: (kind: 'image' | 'divider' | 'code' | 'highlight' | 'collapse' | 'columns' | 'link') => void;
  onConvertBlock: (kind: BlockKind) => void;
  onInlineWrap: (kind: 'bold' | 'italic' | 'strike' | 'underline' | 'code') => void;
  onFontSize: (size: number) => void;
  onTextColor: (className: string) => void;
  onHighlight: (className: string) => void;
  onAlign: (className: string) => void;
  onList: (kind: 'bullet' | 'ordered' | 'task' | 'quote') => void;
  onIndent: () => void;
  onOutdent: () => void;
};

function ToolbarButton({
  title,
  onClick,
  children,
  active = false,
}: {
  title: string;
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`p-1.5 rounded-md transition-colors border ${
        active
          ? 'border-primary-100 bg-white text-accent'
          : 'border-transparent text-gray-600 hover:bg-white hover:text-accent hover:border-gray-200'
      }`}
      title={title}
      aria-label={title}
      aria-pressed={active}
    >
      {children}
    </button>
  );
}

function ToolbarDivider() {
  return <div className="mx-1 h-5 w-px bg-gray-200" />;
}

function Dropdown({
  label,
  title,
  children,
  widthClass = 'w-44',
}: {
  label: ReactNode;
  title: string;
  children: ReactNode;
  widthClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 rounded-md border border-transparent px-2 py-1.5 text-xs text-gray-700 hover:border-gray-200 hover:bg-white"
        title={title}
        aria-label={title}
        aria-expanded={open}
      >
        {label}
        <ChevronDown className="h-3 w-3 text-gray-400" />
      </button>
      {open && (
        <div
          className={`absolute left-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg ${widthClass}`}
          onMouseDown={(event) => event.preventDefault()}
        >
          <div onClick={() => setOpen(false)}>{children}</div>
        </div>
      )}
    </div>
  );
}

function MenuItem({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="flex w-full items-center px-3 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-50"
    >
      {children}
    </button>
  );
}

export function NoteMarkdownToolbar(props: Props) {
  const { labels } = props;
  const blockOptions: Array<{ kind: BlockKind; label: string }> = [
    { kind: 'h1', label: labels.heading1 },
    { kind: 'h2', label: labels.heading2 },
    { kind: 'h3', label: labels.heading3 },
    { kind: 'h4', label: labels.heading4 },
    { kind: 'h5', label: labels.heading5 },
    { kind: 'h6', label: labels.heading6 },
    { kind: 'paragraph', label: labels.body },
    { kind: 'bullet', label: labels.unorderedList },
    { kind: 'ordered', label: labels.orderedList },
    { kind: 'task', label: labels.taskList },
    { kind: 'code', label: labels.codeBlock },
    { kind: 'highlight', label: labels.highlightBlock },
    { kind: 'quote', label: labels.quote },
    { kind: 'columns', label: labels.columns },
    { kind: 'collapse', label: labels.collapseBlock },
  ];

  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-gray-100 bg-gray-50 px-4 py-1.5">
      <Dropdown
        title={labels.insert}
        label={
          <>
            <Plus className="h-4 w-4" />
            <span>{labels.insert}</span>
          </>
        }
      >
        <MenuItem onClick={() => props.onInsertMenu('image')}>{labels.image}</MenuItem>
        <MenuItem onClick={() => props.onInsertMenu('divider')}>{labels.divider}</MenuItem>
        <MenuItem onClick={() => props.onInsertMenu('code')}>{labels.codeBlock}</MenuItem>
        <MenuItem onClick={() => props.onInsertMenu('highlight')}>{labels.highlightBlock}</MenuItem>
        <MenuItem onClick={() => props.onInsertMenu('collapse')}>{labels.collapseBlock}</MenuItem>
        <MenuItem onClick={() => props.onInsertMenu('columns')}>{labels.columns}</MenuItem>
        <MenuItem onClick={() => props.onInsertMenu('link')}>{labels.link}</MenuItem>
      </Dropdown>

      <ToolbarDivider />
      <ToolbarButton title={labels.undo} onClick={props.onUndo}>
        <Undo2 className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.redo} onClick={props.onRedo}>
        <Redo2 className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarDivider />

      <Dropdown title={labels.paragraph} label={<span className="min-w-[2.5rem]">{labels.body}</span>} widthClass="w-48">
        {blockOptions.map((item) => (
          <MenuItem key={item.kind} onClick={() => props.onConvertBlock(item.kind)}>
            {item.label}
          </MenuItem>
        ))}
      </Dropdown>

      <Dropdown
        title={labels.fontSize}
        label={<span className="min-w-[2.75rem]">16px</span>}
        widthClass="w-28"
      >
        {FONT_SIZES.map((size) => (
          <MenuItem key={size} onClick={() => props.onFontSize(size)}>
            {size}px
          </MenuItem>
        ))}
      </Dropdown>

      <ToolbarButton title={labels.bold} onClick={() => props.onInlineWrap('bold')}>
        <Bold className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.italic} onClick={() => props.onInlineWrap('italic')}>
        <Italic className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.strikethrough} onClick={() => props.onInlineWrap('strike')}>
        <Strikethrough className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.underline} onClick={() => props.onInlineWrap('underline')}>
        <Underline className="h-4 w-4" />
      </ToolbarButton>

      <Dropdown
        title={labels.moreText}
        label={<Type className="h-4 w-4" />}
        widthClass="w-40"
      >
        <MenuItem onClick={() => props.onInlineWrap('code')}>{labels.inlineCode}</MenuItem>
        <MenuItem onClick={() => props.onConvertBlock('code')}>{labels.codeBlock}</MenuItem>
      </Dropdown>

      <Dropdown title={labels.textColor} label={<Palette className="h-4 w-4" />} widthClass="w-36">
        {TEXT_COLORS.map((color) => (
          <MenuItem key={color.id} onClick={() => props.onTextColor(color.className)}>
            <span className="flex items-center gap-2">
              <span className={`inline-block h-3 w-3 rounded-sm border border-gray-200 ${color.className || 'bg-gray-800'}`} />
              {color.id}
            </span>
          </MenuItem>
        ))}
      </Dropdown>

      <Dropdown title={labels.highlight} label={<Highlighter className="h-4 w-4" />} widthClass="w-36">
        {HIGHLIGHT_COLORS.map((color) => (
          <MenuItem key={color.id} onClick={() => props.onHighlight(color.className)}>
            <span className="flex items-center gap-2">
              <span className={`inline-block h-3 w-3 rounded-sm border border-gray-200 ${color.className || 'bg-white'}`} />
              {color.id}
            </span>
          </MenuItem>
        ))}
      </Dropdown>

      <Dropdown title={labels.align} label={<AlignLeft className="h-4 w-4" />} widthClass="w-40">
        <MenuItem onClick={() => props.onAlign(ALIGNMENTS[0].className)}>
          <span className="flex items-center gap-2"><AlignLeft className="h-4 w-4" /> left</span>
        </MenuItem>
        <MenuItem onClick={() => props.onAlign(ALIGNMENTS[1].className)}>
          <span className="flex items-center gap-2"><AlignCenter className="h-4 w-4" /> center</span>
        </MenuItem>
        <MenuItem onClick={() => props.onAlign(ALIGNMENTS[2].className)}>
          <span className="flex items-center gap-2"><AlignRight className="h-4 w-4" /> right</span>
        </MenuItem>
        <MenuItem onClick={() => props.onAlign(ALIGNMENTS[3].className)}>
          <span className="flex items-center gap-2"><AlignJustify className="h-4 w-4" /> justify</span>
        </MenuItem>
      </Dropdown>

      <ToolbarDivider />
      <ToolbarButton title={labels.unorderedList} onClick={() => props.onList('bullet')}>
        <List className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.orderedList} onClick={() => props.onList('ordered')}>
        <ListOrdered className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.outdent} onClick={props.onOutdent}>
        <Outdent className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.indent} onClick={props.onIndent}>
        <Indent className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.taskList} onClick={() => props.onList('task')}>
        <CheckSquare className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.link} onClick={() => props.onInsertMenu('link')}>
        <Link2 className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.quote} onClick={() => props.onList('quote')}>
        <Quote className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.divider} onClick={() => props.onInsertMenu('divider')}>
        <Minus className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.image} onClick={() => props.onInsertMenu('image')}>
        <ImageIcon className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title={labels.codeBlock} onClick={() => props.onConvertBlock('code')}>
        <Code2 className="h-4 w-4" />
      </ToolbarButton>

    </div>
  );
}
