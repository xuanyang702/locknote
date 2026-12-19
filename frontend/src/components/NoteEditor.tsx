import { indexMarkdownHeadings } from '../markdownHeadings';
import { useId, useState, useLayoutEffect, useEffect, useCallback, useRef, type ClipboardEvent as ReactClipboardEvent, type DragEvent as ReactDragEvent, type ImgHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type CSSProperties, type ComponentProps, type UIEvent as ReactUIEvent } from 'react';
import { Eye, Edit3, Columns, Tag, History, Download, X, Plus, Check, ZoomIn, ZoomOut, ChevronUp, ChevronDown, Bold, Italic, Heading1, List, Copy, Scissors, Clipboard, ListTree, PanelRightClose, GripVertical, Trash2, Indent, SquareStack, Image as ImageIcon } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { Components, ExtraProps } from 'react-markdown';
import { MermaidDiagram } from './MermaidDiagram';
import { remarkFlowchartFences } from '../mermaid';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import { NoteMarkdownToolbar } from './NoteMarkdownToolbar';
import { NoteWysiwygEditor, type NoteWysiwygHandle, type BlockGeometry } from './NoteWysiwygEditor';
import { noteSanitizeSchema } from '../noteSanitizeSchema';
import {
  type BlockKind,
  convertLinesToBlock,
  deleteSelectedLines,
  insertDividerMarkdown,
  insertLineBelow,
  wrapAlignment,
  clearClassWrap,
  toggleClassWrap,
  wrapStrike,
  wrapUnderline,
} from '../markdownRichFormat';
import { useStore, EditorMode } from '../store';
import { formatMessage, useI18n } from '../i18n';
import { attachmentMarkdown, fileToDataURL, markdownUrlTransform, parseAttachmentId } from '../imageAttachments';
import { flushEditor, getEditorDraft, stageEditorSave } from '../editorFlush';
import { decodeTextBytes, detectTextEncoding, getDroppedTextTitle, isSupportedTextFile, TEXT_FILE_ENCODINGS, type TextFileEncoding } from '../droppedTextFile';
import { computeSyncedScrollTop, shouldIgnoreScrollEcho, type ScrollSyncSource } from '../scrollSync';
import { notes, tags } from '../../wailsjs/go/models';
import * as App from '../../wailsjs/go/main/App';
import { BrowserOpenURL, ClipboardGetText, ClipboardSetText } from '../../wailsjs/runtime/runtime';

const FONT_SCALE_STORAGE_KEY = 'locknote-editor-font-scale';
const MAX_TITLE_LENGTH = 80;
const HISTORY_BATCH_SIZE = 8;
const MIN_FONT_SCALE = 0.8;
const MAX_FONT_SCALE = 1.8;
const CONTEXT_MENU_WIDTH = 220;
const CONTEXT_MENU_EDIT_HEIGHT = 416;
const CONTEXT_MENU_PREVIEW_HEIGHT = 192;
const MAX_DROPPED_TEXT_FILE_SIZE = 10 * 1024 * 1024;
const TAG_COLORS = [
  '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b',
  '#ef4444', '#06b6d4', '#84cc16', '#6366f1', '#f97316',
];

const getLimitedTitle = (value: string) => value.slice(0, MAX_TITLE_LENGTH);
type EditableContextTarget = HTMLInputElement | HTMLTextAreaElement;
type EditorContextMenu = {
  x: number;
  y: number;
  mode: 'editable' | 'preview';
};
type EditorSnapshot = {
  title: string;
  content: string;
};
type PendingTextFile = {
  noteId: string;
  name: string;
  bytes: Uint8Array;
  encoding: TextFileEncoding;
  content: string;
  decodeError: boolean;
};
type ContextMenuButtonProps = {
  icon: ReactNode;
  children: ReactNode;
  onClick: () => void | Promise<void>;
};

const getTitleFontSize = (titleLength: number, scale: number) => {
  if (titleLength > 60) return `${1.25 * scale}rem`;
  if (titleLength > 40) return `${1.5 * scale}rem`;
  if (titleLength > 20) return `${1.75 * scale}rem`;
  return `${2 * scale}rem`;
};

const isEditableContextTarget = (target: EventTarget | null): target is EditableContextTarget => {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
};

const getBoundedContextMenuPosition = (clientX: number, clientY: number, estimatedHeight: number) => {
  const margin = 8;
  const maxX = Math.max(margin, window.innerWidth - CONTEXT_MENU_WIDTH - margin);
  const maxY = Math.max(margin, window.innerHeight - estimatedHeight - margin);
  return {
    x: Math.min(Math.max(clientX, margin), maxX),
    y: Math.min(Math.max(clientY, margin), maxY),
  };
};

function ContextMenuButton({ icon, children, onClick }: ContextMenuButtonProps) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
    >
      {icon}
      {children}
    </button>
  );
}

function ContextMenuDivider() {
  return <div className="my-1 h-px bg-gray-100" />;
}

/** Parse a stored image dimension (HTML width/height attribute) into pixels. */
function parseImageDimension(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d+(?:\.\d+)?)(px)?$/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return parsed > 0 ? parsed : null;
}

function AttachmentImage({ src, alt, title, width, height }: ImgHTMLAttributes<HTMLImageElement>) {
  // Wide default images (wider than the preview at 300px tall) are shown at full width
  // with automatic height so they keep their aspect ratio instead of being distorted.
  const [previewDefaultStyle, setPreviewDefaultStyle] = useState<CSSProperties | undefined>(undefined);
  const fitPreviewDefaultImage = useCallback((img: HTMLImageElement | null) => {
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const available = img.parentElement?.clientWidth ?? 0;
    if (!available) return;
    const wide = (img.naturalWidth / img.naturalHeight) * 300 > available;
    setPreviewDefaultStyle((prev) => {
      if (wide) return prev?.width === '100%' ? prev : { width: '100%', height: 'auto' };
      return prev === undefined ? prev : undefined;
    });
  }, []);
  const attachmentId = parseAttachmentId(src);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(attachmentId ? null : src ?? null);

  useEffect(() => {
    let cancelled = false;
    if (!attachmentId) {
      setResolvedSrc(src ?? null);
      return () => {
        cancelled = true;
      };
    }

    setResolvedSrc(null);
    App.GetAttachmentDataURL(attachmentId)
      .then((dataURL) => {
        if (!cancelled) {
          setResolvedSrc(dataURL);
        }
      })
      .catch((error) => {
        console.error('Failed to load attachment image:', error);
        if (!cancelled) {
          setResolvedSrc(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [attachmentId, src]);

  const [previewImageEl, setPreviewImageEl] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!previewImageEl) return;
    const fit = () => fitPreviewDefaultImage(previewImageEl);
    fit();
    previewImageEl.addEventListener('load', fit);
    const parent = previewImageEl.parentElement;
    const observer = typeof ResizeObserver !== 'undefined' && parent ? new ResizeObserver(fit) : null;
    if (observer && parent) observer.observe(parent);
    return () => {
      previewImageEl.removeEventListener('load', fit);
      observer?.disconnect();
    };
  }, [previewImageEl, resolvedSrc, fitPreviewDefaultImage]);

  if (!resolvedSrc) {
    return (
      <span className="inline-flex min-h-[5rem] min-w-[8rem] items-center justify-center rounded-lg border border-dashed border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-400">
        image
      </span>
    );
  }

  // Images resized by dragging in the editor are stored as <img width height>.
  // Show them at that size; everything else uses the default 300px height (see index.css).
  const storedWidth = parseImageDimension(width);
  const storedHeight = parseImageDimension(height);
  const resized = storedWidth !== null || storedHeight !== null;
  const sizeStyle: CSSProperties = {};
  if (storedWidth !== null) sizeStyle.width = `${storedWidth}px`;
  if (storedHeight !== null) sizeStyle.height = `${storedHeight}px`;
  if (storedWidth !== null && storedHeight === null) sizeStyle.height = 'auto';
  if (storedHeight !== null && storedWidth === null) sizeStyle.width = 'auto';

  return (
    <img
      src={resolvedSrc}
      alt={alt ?? ''}
      title={title}
      width={storedWidth ?? undefined}
      height={storedHeight ?? undefined}
      data-ln-img-sized={resized ? 'true' : undefined}
      style={resized ? sizeStyle : previewDefaultStyle}
      ref={resized ? undefined : setPreviewImageEl}
      className={`my-3 max-w-full rounded-lg border border-gray-100 object-contain${resized ? '' : ' ln-note-image-default'}`}
    />
  );
}

function PreviewCodeBlock({ node, children, ...props }: ComponentProps<'pre'> & ExtraProps) {
  const codeNode = node?.children.find((child) => child.type === 'element' && child.tagName === 'code');
  if (codeNode?.type === 'element') {
    const classes = codeNode.properties.className;
    if (Array.isArray(classes) && classes.some((name) => name === 'language-mermaid' || name === 'language-flowchart')) {
      const code = codeNode.children.map((child) => child.type === 'text' ? child.value : '').join('').replace(/\n$/, '');
      return <MermaidDiagram code={code} />;
    }
  }
  return <pre {...props}>{children}</pre>;
}

const markdownComponents: Components = {
  a: ({ href, children, ...props }) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        if (href?.startsWith('#')) return;
        event.preventDefault();
        if (href && /^(https?:|mailto:)/i.test(href)) BrowserOpenURL(href);
      }}
    >
      {children}
    </a>
  ),
  img: AttachmentImage,
  pre: PreviewCodeBlock,
  u: ({ children, ...props }) => <u {...props}>{children}</u>,
  mark: ({ children, className, ...props }) => <mark className={className} {...props}>{children}</mark>,
  span: ({ children, className, ...props }) => <span className={className} {...props}>{children}</span>,
  div: ({ children, className, ...props }) => <div className={className} {...props}>{children}</div>,
  details: ({ children, className, ...props }) => <details className={className} {...props}>{children}</details>,
  summary: ({ children, className, ...props }) => <summary className={className} {...props}>{children}</summary>,
  input: (props) => {
    if (props.type === 'checkbox') {
      return <input type="checkbox" checked={Boolean(props.checked)} disabled readOnly className="mr-2 align-middle" />;
    }
    return null;
  },
};

function PreviewMarkdown({ markdown, fontSize, compact = false }: { markdown: string; fontSize: string; compact?: boolean }) {
  const { t } = useI18n();
  const headingPrefix = useId();
  const [tocOpen, setTocOpen] = useState(!compact);
  const [tocMaxHeight, setTocMaxHeight] = useState(0);
  const [activeHeadingId, setActiveHeadingId] = useState('');
  const previewRef = useRef<HTMLDivElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const [toc, setToc] = useState<Array<{ id: string; text: string; level: number; element: HTMLElement }>>([]);
  useLayoutEffect(() => {
    const headings = articleRef.current?.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6');
    setToc(indexMarkdownHeadings(headings ?? [], headingPrefix));
  }, [markdown, headingPrefix]);
  useLayoutEffect(() => {
    const scrollContainer = previewRef.current?.parentElement;
    if (!scrollContainer) return;

    const updateTocHeight = () => {
      const style = window.getComputedStyle(scrollContainer);
      const verticalPadding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      setTocMaxHeight(Math.max(0, scrollContainer.clientHeight - verticalPadding - 16));
    };
    updateTocHeight();
    const observer = new ResizeObserver(updateTocHeight);
    observer.observe(scrollContainer);
    return () => observer.disconnect();
  }, []);
  // 滚动时高亮当前所在章节，目录才有"位置感"
  useEffect(() => {
    const scrollContainer = previewRef.current?.parentElement;
    if (!scrollContainer || toc.length === 0) return;

    let frame = 0;
    const updateActiveHeading = () => {
      frame = 0;
      const containerTop = scrollContainer.getBoundingClientRect().top;
      let nextId = toc[0]?.id ?? '';
      for (const item of toc) {
        if (item.element.getBoundingClientRect().top - containerTop > 24) break;
        nextId = item.id;
      }
      setActiveHeadingId((current) => (current === nextId ? current : nextId));
    };
    const scheduleUpdate = () => {
      if (frame) return;
      frame = requestAnimationFrame(updateActiveHeading);
    };

    updateActiveHeading();
    scrollContainer.addEventListener('scroll', scheduleUpdate, { passive: true });
    return () => {
      scrollContainer.removeEventListener('scroll', scheduleUpdate);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [toc]);
  const jumpToHeading = (event: ReactMouseEvent<HTMLAnchorElement>, id: string) => {
    event.preventDefault();
    const headingElement = toc.find((item) => item.id === id)?.element;
    let scrollContainer = previewRef.current?.parentElement ?? null;
    while (scrollContainer && scrollContainer !== document.body) {
      const overflowY = window.getComputedStyle(scrollContainer).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll') break;
      scrollContainer = scrollContainer.parentElement;
    }
    if (headingElement && scrollContainer) {
      const article = articleRef.current;
      if (article) article.style.paddingBottom = `${scrollContainer.clientHeight}px`;
      const containerRect = scrollContainer.getBoundingClientRect();
      const headingRect = headingElement.getBoundingClientRect();
      const targetTop = scrollContainer.scrollTop + headingRect.top - containerRect.top - scrollContainer.clientTop;
      scrollContainer.scrollTo({ top: targetTop, behavior: 'instant' as ScrollBehavior });
    }
  };

  return (
    <div ref={previewRef} className={`flex min-w-0 ${compact ? 'gap-4' : 'gap-6'}`} style={{ fontSize }}>
      <article ref={articleRef} className="min-w-0 flex-1">
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkFlowchartFences]}
          rehypePlugins={[rehypeRaw, [rehypeSanitize, noteSanitizeSchema]]}
          components={markdownComponents}
          urlTransform={markdownUrlTransform}
        >
          {markdown}
        </ReactMarkdown>
      </article>
      {toc.length > 0 && (
        <aside
          data-markdown-toc="true"
          className={`shrink-0 border-l border-gray-100 bg-white ${
            tocOpen
              ? compact
                ? 'w-[clamp(7.5rem,30%,11rem)] pl-2'
                : 'w-44 pl-3'
              : 'w-9'
          }`}
        >
          <div className="sticky top-4 flex flex-col" style={{ maxHeight: tocMaxHeight || undefined }}>
            <div className={`mb-2 flex items-center ${tocOpen ? 'justify-between gap-1 pr-1' : 'justify-center'}`}>
              {tocOpen && (
                <span className="flex min-w-0 items-center gap-1 text-[11px] font-semibold tracking-wide text-gray-400">
                  <ListTree className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t.editor.tableOfContents}</span>
                </span>
              )}
              <button
                type="button"
                onClick={() => setTocOpen((open) => !open)}
                className="shrink-0 rounded-md p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
                title={tocOpen ? t.editor.collapseTableOfContents : t.editor.expandTableOfContents}
                aria-label={tocOpen ? t.editor.collapseTableOfContents : t.editor.expandTableOfContents}
                aria-expanded={tocOpen}
              >
                {tocOpen ? <PanelRightClose className="h-3.5 w-3.5" /> : <ListTree className="h-3.5 w-3.5" />}
              </button>
            </div>
            {tocOpen && (
              <nav className="min-h-0 space-y-0.5 overflow-y-auto pb-2 pr-1">
                {toc.map((item) => {
                  const isActive = item.id === activeHeadingId;
                  return (
                    <a
                      key={item.id}
                      href={`#${item.id}`}
                      onClick={(event) => jumpToHeading(event, item.id)}
                      title={item.text}
                      aria-current={isActive ? 'location' : undefined}
                      className={`block truncate rounded-md py-1 pr-1 transition-colors ${
                        compact ? 'text-[12px]' : 'text-[13px]'
                      } ${
                        isActive
                          ? 'bg-primary-50 font-medium text-accent'
                          : 'text-gray-500 hover:bg-gray-50 hover:text-gray-700'
                      }`}
                      style={{ paddingLeft: `${6 + (item.level - 1) * 10}px` }}
                    >
                      {item.text}
                    </a>
                  );
                })}
              </nav>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}

interface NoteEditorProps {
  variant?: 'workspace' | 'modal';
  note?: notes.Note | null;
  onNoteChange?: (note: notes.Note | null) => void;
  onNotesReloaded?: (notes: notes.Note[]) => void;
  onRequestClose?: () => void;
  closeRequestToken?: number;
}

export function NoteEditor({
  variant = 'workspace',
  note,
  onNoteChange,
  onNotesReloaded,
  onRequestClose,
  closeRequestToken,
}: NoteEditorProps = {}) {
  const {
    selectedNote: storeSelectedNote,
    setSelectedNote: setStoreSelectedNote,
    editorMode,
    setEditorMode,
    tags: allTags,
    setTags,
    setNotes,
  } = useStore();

  const { t, language } = useI18n();
  const isControlledNote = note !== undefined;
  const selectedNote = isControlledNote ? note : storeSelectedNote;

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [showTagMenu, setShowTagMenu] = useState(false);
  const [showCreateTagDialog, setShowCreateTagDialog] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_COLORS[0]);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<notes.Note[]>([]);
  const [visibleHistoryCount, setVisibleHistoryCount] = useState(HISTORY_BATCH_SIZE);
  const [previewHistory, setPreviewHistory] = useState<notes.Note | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [pendingTextFile, setPendingTextFile] = useState<PendingTextFile | null>(null);
  const [encodingMenuOpen, setEncodingMenuOpen] = useState(false);
  const [fontScale, setFontScale] = useState(1);
  const [showMarkdownToolbar, setShowMarkdownToolbar] = useState(true);
  const [contextMenu, setContextMenu] = useState<EditorContextMenu | null>(null);
  const [blockMenu, setBlockMenu] = useState<{ x: number; y: number; submenu: 'root' | 'convert' } | null>(null);
  const [activeBlockGeometry, setActiveBlockGeometry] = useState<BlockGeometry | null>(null);
  const editorSurfaceRef = useRef<HTMLDivElement | null>(null);
  const [draftNoteId, setDraftNoteId] = useState<string | undefined>();
  const latestDraftRef = useRef({ selectedNote, title, content });
  latestDraftRef.current = { selectedNote, title, content };
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);
  const tagMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const wysiwygRef = useRef<NoteWysiwygHandle | null>(null);
  const lastWysiwygMarkdownRef = useRef('');
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollSyncRef = useRef<{ source: ScrollSyncSource | null; at: number }>({ source: null, at: 0 });
  const encodingTriggerRef = useRef<HTMLButtonElement | null>(null);
  const contextMenuTargetRef = useRef<EditableContextTarget | null>(null);
  const undoStackRef = useRef<EditorSnapshot[]>([]);
  const redoStackRef = useRef<EditorSnapshot[]>([]);
  const undoNoteIdRef = useRef(selectedNote?.id);
  const blockMenuRef = useRef<HTMLDivElement | null>(null);
  const previousCloseRequestTokenRef = useRef(closeRequestToken);

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      if (useStore.getState().isUnlocked) {
        void flushEditor().catch((error) => console.error('Failed to save editor draft:', error));
      }
    };
  }, []);

  const updateSelectedNote = useCallback((nextNote: notes.Note | null) => {
    if (isControlledNote) {
      onNoteChange?.(nextNote);
      return;
    }
    setStoreSelectedNote(nextNote);
  }, [isControlledNote, onNoteChange, setStoreSelectedNote]);

  const closeCreateTagDialog = () => {
    setShowCreateTagDialog(false);
    setNewTagName('');
    setNewTagColor(TAG_COLORS[0]);
  };

  useLayoutEffect(() => {
    if (undoNoteIdRef.current !== selectedNote?.id) {
      undoStackRef.current = [];
      redoStackRef.current = [];
      undoNoteIdRef.current = selectedNote?.id;
    }
    if (selectedNote) {
      const draft = getEditorDraft(selectedNote.id);
      setTitle(draft?.title ?? getLimitedTitle(selectedNote.title || ''));
      setContent(draft?.content ?? (selectedNote.content || ''));
    } else {
      setTitle('');
      setContent('');
    }
    setDraftNoteId(selectedNote?.id);
  }, [selectedNote]);

  useEffect(() => {
    setPendingTextFile(null);
  }, [selectedNote?.id]);


  useEffect(() => {
    const surface = wysiwygRef.current;
    if (!surface) return;
    if (content === lastWysiwygMarkdownRef.current) return;
    lastWysiwygMarkdownRef.current = content;
    surface.setMarkdown(content);
  }, [content, selectedNote?.id]);

  const pushUndoSnapshot = () => {
    const snapshot: EditorSnapshot = { title, content };
    const stack = undoStackRef.current;
    const last = stack[stack.length - 1];
    if (last && last.title === snapshot.title && last.content === snapshot.content) return;
    undoStackRef.current = [...stack.slice(-49), snapshot];
    redoStackRef.current = [];
  };

  const captureCurrentSnapshot = (): EditorSnapshot => ({ title, content });

  const undoLastEdit = (target: EditableContextTarget | null = contentTextareaRef.current) => {
    const previous = undoStackRef.current.pop();
    if (!previous) return false;
    redoStackRef.current = [...redoStackRef.current.slice(-49), captureCurrentSnapshot()];
    setTitle(previous.title);
    setContent(previous.content);
    if (target) {
      const nextValue = target === titleInputRef.current ? previous.title : previous.content;
      restoreEditableSelection(target, nextValue.length, nextValue.length);
    }
    return true;
  };

  const redoLastEdit = (target: EditableContextTarget | null = contentTextareaRef.current) => {
    const next = redoStackRef.current.pop();
    if (!next) return false;
    undoStackRef.current = [...undoStackRef.current.slice(-49), captureCurrentSnapshot()];
    setTitle(next.title);
    setContent(next.content);
    if (target) {
      const nextValue = target === titleInputRef.current ? next.title : next.content;
      restoreEditableSelection(target, nextValue.length, nextValue.length);
    }
    return true;
  };

  const handleEditorUndoShortcut = (event: ReactKeyboardEvent<EditableContextTarget>) => {
    const key = event.key.toLowerCase();
    const mod = event.metaKey || event.ctrlKey;
    if (mod && key === 'z' && event.shiftKey) {
      const didRedo = redoLastEdit(event.currentTarget);
      if (!didRedo) return false;
      event.preventDefault();
      return true;
    }
    if (mod && key === 'z' && !event.shiftKey) {
      const didUndo = undoLastEdit(event.currentTarget);
      if (!didUndo) return false;
      event.preventDefault();
      return true;
    }
    if (mod && key === 'y') {
      const didRedo = redoLastEdit(event.currentTarget);
      if (!didRedo) return false;
      event.preventDefault();
      return true;
    }
    return false;
  };


  const handleTitleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (handleEditorUndoShortcut(event)) return;
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem(FONT_SCALE_STORAGE_KEY);
      if (!saved) return;
      const parsed = Number(saved);
      if (Number.isFinite(parsed) && parsed >= MIN_FONT_SCALE && parsed <= MAX_FONT_SCALE) {
        setFontScale(parsed);
      }
    } catch {
      // ignore localStorage read errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(FONT_SCALE_STORAGE_KEY, String(fontScale));
    } catch {
      // ignore localStorage write errors
    }
  }, [fontScale]);


  useEffect(() => {
    if (!showTagMenu) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (showCreateTagDialog) return;
      const container = tagMenuContainerRef.current;
      if (!container) return;
      if (container.contains(event.target as Node)) return;
      setShowTagMenu(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (showCreateTagDialog) return;
      if (event.key === 'Escape') {
        setShowTagMenu(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showTagMenu, showCreateTagDialog]);

  useEffect(() => {
    if (!contextMenu) return;

    const closeContextMenu = () => {
      setContextMenu(null);
    };

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const container = contextMenuRef.current;
      if (container?.contains(event.target as Node)) return;
      closeContextMenu();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeContextMenu();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('scroll', closeContextMenu, true);
    window.addEventListener('resize', closeContextMenu);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('scroll', closeContextMenu, true);
      window.removeEventListener('resize', closeContextMenu);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!showCreateTagDialog) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeCreateTagDialog();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showCreateTagDialog]);

  useEffect(() => {
    if (!showHistory && !confirmRestoreId) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (confirmRestoreId) {
          setConfirmRestoreId(null);
        } else {
          setShowHistory(false);
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showHistory, confirmRestoreId]);

  useEffect(() => {
    if (!pendingTextFile) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (encodingMenuOpen) {
        setEncodingMenuOpen(false);
        encodingTriggerRef.current?.focus();
      } else {
        setPendingTextFile(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [pendingTextFile, encodingMenuOpen]);

  const saveNote = useCallback(async (): Promise<boolean> => {
    setIsSaving(true);
    try {
      await flushEditor();
      return true;
    } catch (error) {
      alert(`${t.common.error}：${String(error)}`);
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [t.common.error]);

  useLayoutEffect(() => {
    if (!selectedNote || selectedNote.id !== draftNoteId) return;
    const pending = getEditorDraft(selectedNote.id);
    if (pending?.title === title && pending.content === content) return;
    if (!pending && title === getLimitedTitle(selectedNote.title || '') && content === selectedNote.content) return;

    stageEditorSave(selectedNote.id, { title, content }, async () => {
      const updated = await App.UpdateNote(selectedNote.id, title, content);
      const current = latestDraftRef.current;
      if (mountedRef.current && current.selectedNote?.id === selectedNote.id &&
          current.title === title && current.content === content) {
        updateSelectedNote(updated);
      }
      void App.ListNotes().then((notesList) => {
        const safeNotes = notesList || [];
        setNotes(safeNotes);
        onNotesReloaded?.(safeNotes);
      }).catch((error) => console.error('Failed to refresh notes:', error));
    });

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      saveTimeoutRef.current = null;
      void saveNote();
    }, 800);
  }, [title, content, selectedNote, draftNoteId, saveNote, updateSelectedNote, setNotes, onNotesReloaded]);

  const handleAddTag = async (tag: tags.Tag) => {
    if (!selectedNote) return;

    try {
      await App.AddTagToNote(selectedNote.id, tag.id);
      const updated = await App.GetNote(selectedNote.id);
      updateSelectedNote(updated);
      const notesList = await App.ListNotes();
      const safeNotes = notesList || [];
      setNotes(safeNotes);
      onNotesReloaded?.(safeNotes);
    } catch (error) {
      console.error('Failed to add tag:', error);
    }
  };

  const handleRemoveTag = async (tagId: string) => {
    if (!selectedNote) return;

    try {
      await App.RemoveTagFromNote(selectedNote.id, tagId);
      const updated = await App.GetNote(selectedNote.id);
      updateSelectedNote(updated);
      const notesList = await App.ListNotes();
      const safeNotes = notesList || [];
      setNotes(safeNotes);
      onNotesReloaded?.(safeNotes);
    } catch (error) {
      console.error('Failed to remove tag:', error);
    }
  };

  const handleCreateTagFromEditor = async () => {
    if (!selectedNote || !newTagName.trim()) return;

    try {
      const createdTag = await App.CreateTag(newTagName.trim(), newTagColor);
      const updatedTags = await App.ListTags();
      setTags(updatedTags || []);
      await App.AddTagToNote(selectedNote.id, createdTag.id);
      const updated = await App.GetNote(selectedNote.id);
      updateSelectedNote(updated);
      const notesList = await App.ListNotes();
      const safeNotes = notesList || [];
      setNotes(safeNotes);
      onNotesReloaded?.(safeNotes);
      closeCreateTagDialog();
      setShowTagMenu(true);
    } catch (error) {
      console.error('Failed to create tag:', error);
      alert(`${t.common.error}：${String(error)}`);
    }
  };

  const handleShowHistory = async () => {
    if (!selectedNote) return;

    try {
      const historyList = await App.GetNoteHistory(selectedNote.id);
      setHistory(historyList || []);
      setVisibleHistoryCount(HISTORY_BATCH_SIZE);
      setPreviewHistory(null);
      setShowHistory(true);
    } catch (error) {
      console.error('Failed to load history:', error);
    }
  };

  const handleRestoreClick = (historyId: string) => {
    setConfirmRestoreId(historyId);
  };

  const handleConfirmRestore = async () => {
    if (!selectedNote || !confirmRestoreId) return;

    try {
      const restored = await App.RestoreNoteFromHistory(selectedNote.id, confirmRestoreId);
      updateSelectedNote(restored);
      setTitle(restored.title);
      setContent(restored.content);
      setConfirmRestoreId(null);
      setPreviewHistory(null);
      setShowHistory(false);
    } catch (error) {
      console.error('Failed to restore history:', error);
    }
  };

  const handleExport = async () => {
    if (!selectedNote) return;

    try {
      const path = await App.ExportNoteAsMarkdown(selectedNote.id);
      if (path) {
        alert(`${t.common.success}：${path}`);
      }
    } catch (error) {
      console.error('Failed to export:', error);
    }
  };

  const writeTextToClipboard = async (value: string) => {
    if (!value) return;
    try {
      await ClipboardSetText(value);
    } catch {
      await navigator.clipboard?.writeText?.(value);
    }
  };

  const readTextFromClipboard = async () => {
    try {
      return await ClipboardGetText();
    } catch {
      return await navigator.clipboard?.readText?.() ?? '';
    }
  };

  const getEditableSelection = (target: EditableContextTarget) => {
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? start;
    return {
      start,
      end,
      text: target.value.slice(start, end),
    };
  };

  const restoreEditableSelection = (
    target: EditableContextTarget,
    selectionStart: number,
    selectionEnd: number,
  ) => {
    requestAnimationFrame(() => {
      const safeStart = Math.min(selectionStart, target.value.length);
      const safeEnd = Math.min(selectionEnd, target.value.length);
      target.focus();
      target.setSelectionRange(safeStart, safeEnd);
    });
  };

  const replaceEditableSelection = (target: EditableContextTarget, replacement: string) => {
    const { start, end } = getEditableSelection(target);
    const nextRawValue = `${target.value.slice(0, start)}${replacement}${target.value.slice(end)}`;
    const nextValue = target === titleInputRef.current ? getLimitedTitle(nextRawValue) : nextRawValue;
    const nextCursorPosition = Math.min(start + replacement.length, nextValue.length);

    if (nextValue === target.value) return;
    pushUndoSnapshot();
    if (target === titleInputRef.current) {
      setTitle(nextValue);
    } else {
      setContent(nextValue);
    }
    restoreEditableSelection(target, nextCursorPosition, nextCursorPosition);
  };

  const handleEditorContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();

    const target = event.target;
    const editableTarget = isEditableContextTarget(target) ? target : null;
    const mode = editableTarget ? 'editable' : 'preview';
    const position = getBoundedContextMenuPosition(
      event.clientX,
      event.clientY,
      mode === 'editable' ? CONTEXT_MENU_EDIT_HEIGHT : CONTEXT_MENU_PREVIEW_HEIGHT,
    );

    contextMenuTargetRef.current = editableTarget;
    setContextMenu({ ...position, mode });
  };

  const handleCopyFromContextMenu = async () => {
    const target = contextMenuTargetRef.current;
    const text = target ? getEditableSelection(target).text : window.getSelection()?.toString() ?? '';
    await writeTextToClipboard(text);
    setContextMenu(null);
  };

  const handleCutFromContextMenu = async () => {
    const target = contextMenuTargetRef.current;
    if (!target) {
      setContextMenu(null);
      return;
    }

    const selection = getEditableSelection(target);
    await writeTextToClipboard(selection.text);
    if (selection.text) {
      replaceEditableSelection(target, '');
    }
    setContextMenu(null);
  };

  const handlePasteFromContextMenu = async () => {
    const target = contextMenuTargetRef.current;
    if (!target) {
      setContextMenu(null);
      return;
    }

    const clipboardText = await readTextFromClipboard();
    if (clipboardText) {
      replaceEditableSelection(target, clipboardText);
    }
    setContextMenu(null);
  };

  const handleSelectAllFromContextMenu = () => {
    const target = contextMenuTargetRef.current;
    if (target) {
      target.focus();
      target.select();
    }
    setContextMenu(null);
  };

  const handleCopyMarkdownFromContextMenu = async () => {
    await writeTextToClipboard(content);
    setContextMenu(null);
  };

  const handleShowHistoryFromContextMenu = () => {
    setContextMenu(null);
    handleShowHistory();
  };

  const handleExportFromContextMenu = () => {
    setContextMenu(null);
    handleExport();
  };

  const handleZoomIn = () => {
    setFontScale((prev) => Math.min(prev + 0.1, MAX_FONT_SCALE));
  };

  const handleZoomOut = () => {
    setFontScale((prev) => Math.max(prev - 0.1, MIN_FONT_SCALE));
  };

  const applyMarkdown = (before: string, after = '', placeholder = '') => {
    const surface = wysiwygRef.current;
    if (surface) {
      const selected = surface.getSelectionMarkdown();
      surface.insertMarkdown(`${before}${selected || placeholder}${after}`);
      return;
    }
    const textarea = contentTextareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.slice(start, end);
    const insertText = `${before}${selected || placeholder}${after}`;
    textarea.focus();
    textarea.setRangeText(insertText, start, end, 'select');
    const nextContent = textarea.value;
    pushUndoSnapshot();
    setContent(nextContent);

    requestAnimationFrame(() => {
      textarea.focus();
      const selectionStart = start + before.length;
      const selectionEnd = selectionStart + (selected || placeholder).length;
      textarea.setSelectionRange(selectionStart, selectionEnd);
    });
  };

  const replaceSelectionOrPlaceholder = (builder: (selected: string) => string, placeholder = '') => {
    const surface = wysiwygRef.current;
    if (surface) {
      surface.wrapSelectionHtml(builder, placeholder);
      return;
    }
    const textarea = contentTextareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.slice(start, end);
    const insertText = builder(selected || placeholder);
    textarea.focus();
    textarea.setRangeText(insertText, start, end, 'select');
    pushUndoSnapshot();
    setContent(textarea.value);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start, start + insertText.length);
    });
  };

  const replaceSelectedLines = (mapper: (lines: string[]) => string) => {
    const surface = wysiwygRef.current;
    if (surface) {
      const selected = surface.getSelectionMarkdown();
      const nextBlock = mapper((selected || '').split('\n'));
      surface.insertMarkdown(nextBlock);
      return;
    }
    const textarea = contentTextareaRef.current;
    if (!textarea) return;
    const { value, selectionStart, selectionEnd } = textarea;
    const { lineStart, lineEnd } = getSelectedLineRange(value, selectionStart, selectionEnd);
    const selectedBlock = value.slice(lineStart, lineEnd);
    const nextBlock = mapper(selectedBlock.split('\n'));
    const nextValue = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
    updateTextareaValue(textarea, nextValue, lineStart, lineStart + nextBlock.length);
  };

  const convertCurrentBlock = (kind: BlockKind) => {
    const surface = wysiwygRef.current;
    if (surface) {
      surface.convertBlock(kind);
      setBlockMenu(null);
      return;
    }
    replaceSelectedLines((lines) => convertLinesToBlock(lines, kind));
    setBlockMenu(null);
  };

  const handleInlineWrap = (kind: 'bold' | 'italic' | 'strike' | 'underline' | 'code') => {
    const surface = wysiwygRef.current;
    if (surface) {
      if (kind === 'bold') surface.applyTextFormat('bold');
      else if (kind === 'italic') surface.applyTextFormat('italic');
      else if (kind === 'strike') surface.applyTextFormat('strikethrough');
      else if (kind === 'underline') surface.applyTextFormat('underline');
      else surface.applyTextFormat('code');
      return;
    }
    if (kind === 'bold') applyMarkdown('**', '**', '粗体');
    else if (kind === 'italic') applyMarkdown('*', '*', '斜体');
    else if (kind === 'strike') replaceSelectionOrPlaceholder((text) => wrapStrike(text), '删除线');
    else if (kind === 'underline') replaceSelectionOrPlaceholder((text) => wrapUnderline(text), '下划线');
    else applyMarkdown('`', '`', 'code');
  };

  const handleToolbarInsert = (kind: 'image' | 'divider' | 'code' | 'highlight' | 'collapse' | 'columns' | 'link') => {
    if (kind === 'image') {
      void handleInsertImage();
      return;
    }
    const surface = wysiwygRef.current;
    if (kind === 'link') {
      if (surface) {
        const selected = surface.getSelectionMarkdown() || '链接文字';
        surface.insertMarkdown('[' + selected + '](https://)');
        return;
      }
      applyMarkdown('[', '](https://)', '链接文字');
      return;
    }
    if (kind === 'divider') {
      if (surface) {
        surface.insertDivider();
        return;
      }
      insertMarkdownAtCursor(insertDividerMarkdown().trim());
      return;
    }
    if (kind === 'code' && surface) {
      surface.insertCodeBlock();
      return;
    }
    convertCurrentBlock(kind === 'code' ? 'code' : kind === 'highlight' ? 'highlight' : kind === 'collapse' ? 'collapse' : 'columns');
  };

  const handleFontSize = (size: number) => {
    replaceSelectionOrPlaceholder((text) => toggleClassWrap(text, 'ln-fs-' + String(size)), '文本');
  };

  const handleTextColor = (className: string) => {
    if (!className) {
      replaceSelectionOrPlaceholder((text) => clearClassWrap(text, 'ln-color-'), '文本');
      return;
    }
    replaceSelectionOrPlaceholder((text) => toggleClassWrap(text, className), '文本');
  };

  const handleHighlightColor = (className: string) => {
    if (!className) {
      replaceSelectionOrPlaceholder((text) => clearClassWrap(text, 'ln-bg-', 'mark'), '高亮');
      return;
    }
    replaceSelectionOrPlaceholder((text) => toggleClassWrap(text, className, 'mark'), '高亮');
  };

  const handleAlign = (className: string) => {
    const surface = wysiwygRef.current;
    if (surface) {
      const selected = surface.getSelectionMarkdown() || '文本';
      surface.insertMarkdown(wrapAlignment(selected, className));
      return;
    }
    replaceSelectedLines((lines) => wrapAlignment(lines.join('\n'), className));
  };

  const handleListAction = (kind: 'bullet' | 'ordered' | 'task' | 'quote') => {
    const surface = wysiwygRef.current;
    if (surface) {
      surface.applyList(kind);
      return;
    }
    convertCurrentBlock(kind === 'bullet' ? 'bullet' : kind === 'ordered' ? 'ordered' : kind === 'task' ? 'task' : 'quote');
  };


  const openBlockMenuAt = (clientX: number, clientY: number) => {
    // Select the aligned WYSIWYG block first so convert/delete/copy target it.
    wysiwygRef.current?.selectCurrentBlock();
    setBlockMenu({ x: clientX, y: clientY, submenu: 'root' });
  };

  const handleBlockDelete = () => {
    const surface = wysiwygRef.current;
    if (surface) {
      surface.deleteCurrentBlock();
      setBlockMenu(null);
      return;
    }
    const textarea = contentTextareaRef.current;
    if (!textarea) return;
    const result = deleteSelectedLines(textarea.value, textarea.selectionStart, textarea.selectionEnd);
    updateTextareaValue(textarea, result.nextValue, result.cursor, result.cursor);
    setBlockMenu(null);
  };

  const handleBlockCopy = async () => {
    const surface = wysiwygRef.current;
    if (surface) {
      surface.selectCurrentBlock();
      const blockMd = surface.getCurrentBlockMarkdown() || surface.getSelectionMarkdown();
      if (blockMd) await writeTextToClipboard(blockMd);
      setBlockMenu(null);
      return;
    }
    const textarea = contentTextareaRef.current;
    if (!textarea) return;
    const { lineStart, lineEnd } = getSelectedLineRange(textarea.value, textarea.selectionStart, textarea.selectionEnd);
    await writeTextToClipboard(textarea.value.slice(lineStart, lineEnd));
    setBlockMenu(null);
  };

  const handleBlockCut = async () => {
    const surface = wysiwygRef.current;
    if (surface) {
      surface.selectCurrentBlock();
      const blockMd = surface.getCurrentBlockMarkdown() || surface.getSelectionMarkdown();
      if (blockMd) await writeTextToClipboard(blockMd);
      surface.deleteCurrentBlock();
      setBlockMenu(null);
      return;
    }
    const textarea = contentTextareaRef.current;
    if (!textarea) return;
    const { lineStart, lineEnd } = getSelectedLineRange(textarea.value, textarea.selectionStart, textarea.selectionEnd);
    await writeTextToClipboard(textarea.value.slice(lineStart, lineEnd));
    handleBlockDelete();
  };

  const handleBlockInsertBelow = () => {
    const surface = wysiwygRef.current;
    if (surface) {
      surface.insertParagraphBelow();
      setBlockMenu(null);
      return;
    }
    const textarea = contentTextareaRef.current;
    if (!textarea) return;
    const result = insertLineBelow(textarea.value, textarea.selectionStart, textarea.selectionEnd, '');
    updateTextareaValue(textarea, result.nextValue, result.cursor, result.cursor);
    setBlockMenu(null);
  };

  const handleBlockIndent = () => {
    if (wysiwygRef.current) {
      wysiwygRef.current.selectCurrentBlock();
      wysiwygRef.current.indent();
      setBlockMenu(null);
      return;
    }
    const textarea = contentTextareaRef.current;
    if (!textarea) return;
    indentSelectedLines(textarea);
    setBlockMenu(null);
  };

  const handleBlockGeometryChange = (geometry: BlockGeometry | null) => {
    if (!geometry) {
      setActiveBlockGeometry(null);
      return;
    }
    const pane = editorSurfaceRef.current;
    if (!pane) {
      setActiveBlockGeometry(geometry);
      return;
    }
    const paneRect = pane.getBoundingClientRect();
    // Store pane-relative coordinates so the handle aligns without re-reading layout in render.
    setActiveBlockGeometry({
      top: geometry.top - paneRect.top,
      left: geometry.left - paneRect.left,
      height: geometry.height,
      width: geometry.width,
    });
  };

  const insertMarkdownAtCursor = (markdown: string) => {
    const surface = wysiwygRef.current;
    const insertion = content && !content.endsWith('\n') ? `\n${markdown}\n` : `${markdown}\n`;
    if (surface) {
      surface.insertMarkdown(insertion);
      return;
    }
    const textarea = contentTextareaRef.current;
    if (!textarea) {
      pushUndoSnapshot();
      setContent((current) => current + insertion);
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    textarea.focus();
    textarea.setRangeText(insertion, start, end, 'end');
    const nextContent = textarea.value;
    pushUndoSnapshot();
    setContent(nextContent);
  };

  const createAttachmentFromFile = async (file: File) => {
    if (!selectedNote || !file.type.startsWith('image/')) return;
    const dataURL = await fileToDataURL(file);
    const attachment = await App.CreateImageFromDataURL(
      selectedNote.id,
      file.name || `image-${Date.now()}`,
      dataURL,
    );
    insertMarkdownAtCursor(attachmentMarkdown(attachment));
  };

  const handleInsertImage = async () => {
    if (!selectedNote) return;
    try {
      const attachment = await App.ImportImage(selectedNote.id);
      if (attachment) {
        insertMarkdownAtCursor(attachmentMarkdown(attachment));
      }
    } catch (error) {
      console.error('Failed to import image:', error);
      alert(`${t.common.error}：${String(error)}`);
    }
  };

  const updateTextareaValue = (
    textarea: HTMLTextAreaElement,
    nextValue: string,
    selectionStart: number,
    selectionEnd: number,
  ) => {
    textarea.value = nextValue;
    textarea.setSelectionRange(selectionStart, selectionEnd);
    pushUndoSnapshot();
    setContent(nextValue);
  };

  const getSelectedLineRange = (value: string, start: number, end: number) => {
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    let lineEnd = value.indexOf('\n', end);
    if (lineEnd === -1) {
      lineEnd = value.length;
    }
    return { lineStart, lineEnd };
  };

  const indentSelectedLines = (textarea: HTMLTextAreaElement) => {
    const { value, selectionStart, selectionEnd } = textarea;
    const { lineStart, lineEnd } = getSelectedLineRange(value, selectionStart, selectionEnd);
    const selectedBlock = value.slice(lineStart, lineEnd);
    const lines = selectedBlock.split('\n');
    const updatedLines = lines.map((line) => `\t${line}`);
    const nextBlock = updatedLines.join('\n');
    const nextValue = `${value.slice(0, lineStart)}${nextBlock}${value.slice(lineEnd)}`;
    const nextSelectionStart = selectionStart + 1;
    const nextSelectionEnd = selectionEnd + lines.length;
    updateTextareaValue(textarea, nextValue, nextSelectionStart, nextSelectionEnd);
  };

  const outdentSelectedLines = (textarea: HTMLTextAreaElement) => {
    const { value, selectionStart, selectionEnd } = textarea;
    const { lineStart, lineEnd } = getSelectedLineRange(value, selectionStart, selectionEnd);
    const selectedBlock = value.slice(lineStart, lineEnd);
    const lines = selectedBlock.split('\n');
    let removedBeforeSelectionStart = 0;
    let removedTotal = 0;
    const updatedLines = lines.map((line, index) => {
      if (line.startsWith('\t')) {
        removedTotal += 1;
        if (index === 0 && selectionStart > lineStart) {
          removedBeforeSelectionStart = 1;
        }
        return line.slice(1);
      }
      if (line.startsWith('  ')) {
        removedTotal += 2;
        if (index === 0 && selectionStart > lineStart) {
          removedBeforeSelectionStart = Math.min(2, selectionStart - lineStart);
        }
        return line.slice(2);
      }
      return line;
    });
    const nextBlock = updatedLines.join('\n');
    const nextValue = `${value.slice(0, lineStart)}${nextBlock}${value.slice(lineEnd)}`;
    const nextSelectionStart = Math.max(lineStart, selectionStart - removedBeforeSelectionStart);
    const nextSelectionEnd = Math.max(nextSelectionStart, selectionEnd - removedTotal);
    updateTextareaValue(textarea, nextValue, nextSelectionStart, nextSelectionEnd);
  };

  const toggleHeadingOnSelectedLines = (textarea: HTMLTextAreaElement) => {
    const { value, selectionStart, selectionEnd } = textarea;
    const { lineStart, lineEnd } = getSelectedLineRange(value, selectionStart, selectionEnd);
    const selectedBlock = value.slice(lineStart, lineEnd);
    const lines = selectedBlock.split('\n');
    const shouldRemoveHeading = lines.every((line) => line.trim().length === 0 || line.startsWith('# '));
    let deltaStart = 0;
    let deltaEnd = 0;
    const updatedLines = lines.map((line, index) => {
      if (line.trim().length === 0) {
        return line;
      }
      if (shouldRemoveHeading) {
        if (line.startsWith('# ')) {
          if (index === 0 && selectionStart > lineStart) {
            deltaStart -= Math.min(2, selectionStart - lineStart);
          }
          deltaEnd -= 2;
          return line.slice(2);
        }
        return line;
      }
      if (index === 0 && selectionStart > lineStart) {
        deltaStart += 2;
      }
      deltaEnd += 2;
      return `# ${line}`;
    });
    const nextBlock = updatedLines.join('\n');
    const nextValue = `${value.slice(0, lineStart)}${nextBlock}${value.slice(lineEnd)}`;
    const nextSelectionStart = Math.max(lineStart, selectionStart + deltaStart);
    const nextSelectionEnd = Math.max(nextSelectionStart, selectionEnd + deltaEnd);
    updateTextareaValue(textarea, nextValue, nextSelectionStart, nextSelectionEnd);
  };

  const handleContentKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (handleEditorUndoShortcut(event)) return;

    const textarea = event.currentTarget;

    if (event.key === 'Tab') {
      event.preventDefault();
      if (event.shiftKey) {
        outdentSelectedLines(textarea);
      } else {
        indentSelectedLines(textarea);
      }
      return;
    }

    if ((event.metaKey || event.ctrlKey) && event.key === '/') {
      event.preventDefault();
      toggleHeadingOnSelectedLines(textarea);
    }
  };

  const handleContentPaste = (event: ReactClipboardEvent<HTMLElement>) => {
    const imageItem = Array.from(event.clipboardData.items).find((item) => item.type.startsWith('image/'));
    const file = imageItem?.getAsFile();
    if (!file) return;

    event.preventDefault();
    createAttachmentFromFile(file).catch((error) => {
      console.error('Failed to paste image:', error);
      alert(`${t.common.error}：${String(error)}`);
    });
  };

  const handleContentDrop = async (event: ReactDragEvent<HTMLElement>) => {
    const files = Array.from(event.dataTransfer.files);
    if (files.length === 0) return;
    event.preventDefault();
    if (files.length !== 1) {
      alert(t.editor.dropSingleFile);
      return;
    }

    const file = files[0];
    if (file.type.startsWith('image/')) {
      createAttachmentFromFile(file).catch((error) => {
        console.error('Failed to drop image:', error);
        alert(`${t.common.error}：${String(error)}`);
      });
      return;
    }
    if (!isSupportedTextFile(file.name)) {
      alert(t.editor.dropUnsupportedFile);
      return;
    }
    if (file.size === 0) {
      alert(t.editor.dropEmptyFile);
      return;
    }
    if (file.size > MAX_DROPPED_TEXT_FILE_SIZE) {
      alert(t.editor.dropFileTooLarge);
      return;
    }

    const noteId = selectedNote?.id;
    if (!noteId) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (latestDraftRef.current.selectedNote?.id !== noteId) return;
      let encoding: TextFileEncoding = 'gb18030';
      let content = '';
      let decodeError = false;
      try {
        encoding = detectTextEncoding(bytes);
        content = decodeTextBytes(bytes, encoding);
      } catch {
        decodeError = true;
      }
      setPendingTextFile({ noteId, name: file.name, bytes, encoding, content, decodeError });
      setEncodingMenuOpen(false);
    } catch (error) {
      console.error('Failed to read dropped text file:', error);
      alert(`${t.common.error}：${String(error)}`);
    }
  };

  const handleDroppedTextEncodingChange = (encoding: TextFileEncoding) => {
    setPendingTextFile((pending) => {
      if (!pending) return null;
      try {
        return { ...pending, encoding, content: decodeTextBytes(pending.bytes, encoding), decodeError: false };
      } catch {
        return { ...pending, encoding, content: '', decodeError: true };
      }
    });
    setEncodingMenuOpen(false);
    encodingTriggerRef.current?.focus();
  };

  const handleConfirmDroppedText = () => {
    if (!pendingTextFile || pendingTextFile.decodeError || selectedNote?.id !== pendingTextFile.noteId) return;
    pushUndoSnapshot();
    const importedTitle = getDroppedTextTitle(pendingTextFile.content, MAX_TITLE_LENGTH);
    if (importedTitle) setTitle(importedTitle);
    setContent(pendingTextFile.content);
    setPendingTextFile(null);
    setEncodingMenuOpen(false);
  };

  const handleTitleChange = (value: string) => {
    const nextTitle = getLimitedTitle(value);
    if (nextTitle === title) return;
    pushUndoSnapshot();
    setTitle(nextTitle);
  };

  const handleContentChange = (value: string) => {
    if (value === content) return;
    pushUndoSnapshot();
    setContent(value);
  };

  // 分屏时把一侧的滚动位置按比例同步到另一侧。
  // 源码栏是等宽纯文本、预览栏是排版后的富文本，两边高度对不上，
  // 所以用"滚到可滚动范围的百分之几"来对齐，而不是逐行对齐。
  const syncScrollFrom = (source: ScrollSyncSource) => {
    const editorScroll = wysiwygRef.current?.getScrollElement() ?? contentTextareaRef.current;
    const preview = previewScrollRef.current;
    if (!editorScroll || !preview) return;

    const now = performance.now();
    if (shouldIgnoreScrollEcho(scrollSyncRef.current, source, now)) return;

    const from = source === 'editor' ? editorScroll : preview;
    const to = source === 'editor' ? preview : editorScroll;
    const nextScrollTop = computeSyncedScrollTop(from, to);
    if (nextScrollTop === null || Math.abs(to.scrollTop - nextScrollTop) < 1) return;

    scrollSyncRef.current = { source, at: now };
    to.scrollTop = nextScrollTop;
  };

  void handleContentKeyDown;
  void handleContentChange;

  const handleContentScroll = () => {
    wysiwygRef.current?.refreshBlockGeometry();
    if (editorMode === 'split') {
      syncScrollFrom('editor');
    }
  };

  const handlePreviewScroll = () => {
    if (editorMode === 'split') {
      syncScrollFrom('preview');
    }
  };

  const handleRequestClose = async () => {
    if (!onRequestClose) return;
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    if (selectedNote) {
      const saved = await saveNote();
      if (!saved) return;
    }
    onRequestClose();
  };

  useEffect(() => {
    if (closeRequestToken === previousCloseRequestTokenRef.current) return;
    previousCloseRequestTokenRef.current = closeRequestToken;
    if (!closeRequestToken) return;
    handleRequestClose();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeRequestToken]);

  const modeButtons: { mode: EditorMode; icon: React.ReactNode; label: string }[] = [
    { mode: 'edit', icon: <Edit3 className="w-4 h-4" />, label: t.editor.edit },
    { mode: 'preview', icon: <Eye className="w-4 h-4" />, label: t.editor.preview },
    { mode: 'split', icon: <Columns className="w-4 h-4" />, label: t.editor.split },
  ];

  const noteTags = selectedNote?.tags || [];
  const availableTags = allTags.filter((t) => !noteTags.some((nt) => nt.id === t.id));
  const toolbarLabels = {
    undo: t.editor.markdownToolbar.undo,
    redo: t.editor.markdownToolbar.redo,
    insert: t.editor.markdownToolbar.insert,
    paragraph: t.editor.markdownToolbar.paragraph,
    fontSize: t.editor.markdownToolbar.fontSize,
    bold: t.editor.markdownToolbar.bold,
    italic: t.editor.markdownToolbar.italic,
    strikethrough: t.editor.markdownToolbar.strikethrough,
    underline: t.editor.markdownToolbar.underline,
    moreText: t.editor.markdownToolbar.moreText,
    textColor: t.editor.markdownToolbar.textColor,
    highlight: t.editor.markdownToolbar.highlight,
    align: t.editor.markdownToolbar.align,
    unorderedList: t.editor.markdownToolbar.unorderedList,
    orderedList: t.editor.markdownToolbar.orderedList,
    indent: t.editor.markdownToolbar.indent,
    outdent: t.editor.markdownToolbar.outdent,
    taskList: t.editor.markdownToolbar.taskList,
    link: t.editor.markdownToolbar.link,
    quote: t.editor.markdownToolbar.quote,
    divider: t.editor.markdownToolbar.divider,
    image: t.editor.markdownToolbar.image,
    codeBlock: t.editor.markdownToolbar.codeBlock,
    inlineCode: t.editor.markdownToolbar.inlineCode,
    highlightBlock: t.editor.markdownToolbar.highlightBlock,
    collapseBlock: t.editor.markdownToolbar.collapseBlock,
    columns: t.editor.markdownToolbar.columns,
    heading1: t.editor.markdownToolbar.heading1,
    heading2: t.editor.markdownToolbar.heading2,
    heading3: t.editor.markdownToolbar.heading3,
    heading4: t.editor.markdownToolbar.heading4,
    heading5: t.editor.markdownToolbar.heading5,
    heading6: t.editor.markdownToolbar.heading6,
    body: t.editor.markdownToolbar.body,
  };

  const titleFontSize = getTitleFontSize(title.length, fontScale);
  const contentFontSize = `${0.875 * fontScale}rem`;
  const previewFontSize = `${1 * fontScale}rem`;
  const fontPercent = `${Math.round(fontScale * 100)}%`;
  const bodyCharacterCount = content.trim().length;
  // Source-line gutter removed: block handle uses rendered WYSIWYG geometry instead.
  const visibleHistory = history.slice(0, visibleHistoryCount);
  const hasMoreHistory = visibleHistoryCount < history.length;

  const handleHistoryScroll = (event: ReactUIEvent<HTMLDivElement>) => {
    const target = event.currentTarget;
    const distanceFromBottom = target.scrollHeight - target.scrollTop - target.clientHeight;
    if (distanceFromBottom > 48 || !hasMoreHistory) return;
    setVisibleHistoryCount((count) => Math.min(count + HISTORY_BATCH_SIZE, history.length));
  };

  useEffect(() => {
    if (!blockMenu) return;
    const onDown = (event: MouseEvent) => {
      if (blockMenuRef.current?.contains(event.target as Node)) return;
      setBlockMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBlockMenu(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [blockMenu]);

  const handleCreateNewNote = async () => {
    try {
      const note = await App.CreateNote(t.noteList.newNote, '');
      const updatedNotes = await App.ListNotes();
      setNotes(updatedNotes || []);
      updateSelectedNote(note);
      setEditorMode('edit');
    } catch (error) {
      console.error('Failed to create note:', error);
      alert(`${t.common.error}：${String(error)}`);
    }
  };

  if (!selectedNote) {
    return (
      <div className={`${variant === 'modal' ? 'flex h-full min-h-0' : 'flex-1 flex'} items-center justify-center bg-gray-50 relative`}>
        <div className="text-center text-gray-400">
          <Edit3 className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p>{t.editor.selectNote}</p>
          <p className="text-sm mt-1">{t.editor.selectNoteTip}</p>
        </div>
        {variant === 'workspace' ? (
          <button
            onClick={handleCreateNewNote}
            className="fixed bottom-8 right-8 w-14 h-14 rounded-full bg-accent text-white shadow-lg hover:bg-primary-600 hover:shadow-xl transition-all flex items-center justify-center group"
            title={t.noteList.newNote}
          >
            <Plus className="w-6 h-6 group-hover:scale-110 transition-transform" />
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div
      data-note-editor-surface="true"
      onContextMenu={handleEditorContextMenu}
      className={`${variant === 'modal' ? 'flex h-full min-h-0 min-w-0' : 'flex-1 flex min-h-0 min-w-0 overflow-hidden'} flex-col bg-white`}
    >
      <div className="flex items-center justify-between px-6 py-3 border-b border-gray-100">
        <div className="flex items-center gap-2">
          {modeButtons.map((btn) => (
            <button
              key={btn.mode}
              onClick={() => setEditorMode(btn.mode)}
              className={`px-3 py-1.5 rounded-lg text-sm flex items-center gap-1.5 transition-colors ${
                editorMode === btn.mode
                  ? 'bg-primary-100 text-accent'
                  : 'text-gray-500 hover:bg-gray-100'
              }`}
            >
              {btn.icon}
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {isSaving && <span className="text-xs text-gray-400">{t.common.loading}</span>}

          <span className="whitespace-nowrap text-xs font-medium text-gray-400 select-none">
            {formatMessage(t.editor.wordCount, { count: bodyCharacterCount })}
          </span>

          <button
            onClick={handleZoomOut}
            className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors"
            title={formatMessage(t.editor.zoomOutTooltip, { percent: fontPercent })}
            aria-label={formatMessage(t.editor.zoomOutTooltip, { percent: fontPercent })}
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <span className="min-w-[3.5rem] text-center text-xs font-medium text-gray-500 select-none">
            {fontPercent}
          </span>

          <button
            onClick={handleZoomIn}
            className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors"
            title={formatMessage(t.editor.zoomInTooltip, { percent: fontPercent })}
            aria-label={formatMessage(t.editor.zoomInTooltip, { percent: fontPercent })}
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          {editorMode !== 'preview' && (
            <button
              onClick={() => setShowMarkdownToolbar((prev) => !prev)}
              className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors"
              title={showMarkdownToolbar ? t.editor.collapseMarkdownToolbar : t.editor.expandMarkdownToolbar}
              aria-label={showMarkdownToolbar ? t.editor.collapseMarkdownToolbar : t.editor.expandMarkdownToolbar}
            >
              {showMarkdownToolbar ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          )}

          <div className="relative" ref={tagMenuContainerRef}>
            <button
              onClick={() => setShowTagMenu(!showTagMenu)}
              className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors"
              title={t.editor.tagsTooltip}
              aria-label={t.editor.tagsTooltip}
            >
              <Tag className="w-4 h-4" />
            </button>

            {showTagMenu && (
              <div className="absolute right-0 top-10 bg-white border border-gray-200 rounded-lg shadow-lg py-2 z-20 min-w-[220px]">
                <div className="px-3 pb-2 border-b border-gray-100">
                  <p className="text-xs text-gray-500 font-medium">{t.editor.currentTags}</p>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {noteTags.length === 0 ? (
                      <span className="text-xs text-gray-400">{t.editor.noTags}</span>
                    ) : (
                      noteTags.map((tag) => (
                        <span
                          key={tag.id}
                          className="text-xs px-2 py-1 rounded flex items-center gap-1"
                          style={{ backgroundColor: tag.color + '20', color: tag.color }}
                        >
                          {tag.name}
                          <button
                            onClick={() => handleRemoveTag(tag.id)}
                            className="hover:opacity-70"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="px-3 pt-2">
                  <p className="text-xs text-gray-500 font-medium mb-2">{t.editor.addTag}</p>
                  <div className="max-h-[24rem] overflow-y-auto">
                    {availableTags.length === 0 ? (
                      <div className="px-2 py-1.5 text-xs text-gray-400">{t.editor.noTags}</div>
                    ) : (
                      availableTags.map((tag) => (
                        <button
                          key={tag.id}
                          onClick={() => handleAddTag(tag)}
                          className="w-full text-left px-2 py-1.5 text-sm hover:bg-gray-50 rounded flex items-center gap-2"
                        >
                          <span
                            className="w-3 h-3 rounded-full"
                            style={{ backgroundColor: tag.color }}
                          />
                          <span className="min-w-0 flex-1 truncate">{tag.name}</span>
                          <Plus className="w-3 h-3 ml-auto flex-shrink-0 text-gray-400" />
                        </button>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-2 border-t border-gray-100 px-3 pt-2">
                  <button
                    onClick={() => setShowCreateTagDialog(true)}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-accent transition-colors hover:bg-primary-50"
                  >
                    <Plus className="h-3.5 w-3.5 flex-shrink-0" />
                    {t.tags.newTag}
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={handleShowHistory}
            className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors"
            title={t.editor.historyTooltip}
            aria-label={t.editor.historyTooltip}
          >
            <History className="w-4 h-4" />
          </button>

          <button
            onClick={handleExport}
            className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors"
            title={t.editor.exportTooltip}
            aria-label={t.editor.exportTooltip}
          >
            <Download className="w-4 h-4" />
          </button>

        </div>
      </div>

      {(editorMode === 'edit' || editorMode === 'split') && showMarkdownToolbar && (
        <NoteMarkdownToolbar
          labels={toolbarLabels}
          onUndo={() => { if (wysiwygRef.current) { wysiwygRef.current.undo(); return; } undoLastEdit(contentTextareaRef.current); }}
          onRedo={() => { if (wysiwygRef.current) { wysiwygRef.current.redo(); return; } redoLastEdit(contentTextareaRef.current); }}
          onInsertMenu={handleToolbarInsert}
          onConvertBlock={convertCurrentBlock}
          onInlineWrap={handleInlineWrap}
          onFontSize={handleFontSize}
          onTextColor={handleTextColor}
          onHighlight={handleHighlightColor}
          onAlign={handleAlign}
          onList={handleListAction}
          onIndent={() => { if (wysiwygRef.current) { wysiwygRef.current.indent(); return; } const ta = contentTextareaRef.current; if (ta) indentSelectedLines(ta); }}
          onOutdent={() => { if (wysiwygRef.current) { wysiwygRef.current.outdent(); return; } const ta = contentTextareaRef.current; if (ta) outdentSelectedLines(ta); }}
        />
      )}



      <div
        className={`min-h-0 min-w-0 flex-1 overflow-hidden ${editorMode === 'split' ? 'grid grid-rows-[minmax(0,1fr)]' : 'flex'}`}
        style={{
          gridTemplateColumns: editorMode === 'split' ? 'minmax(0, 1fr) minmax(0, 1fr)' : undefined,
        }}
      >
        {(editorMode === 'edit' || editorMode === 'split') && (
          <div
            data-editor-pane="markdown"
            className={`flex min-h-0 flex-col ${editorMode === 'split' ? 'min-w-0 border-r border-gray-100' : 'min-w-0 flex-1'}`}
          >
            <input
              ref={titleInputRef}
              type="text"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              onKeyDown={handleTitleKeyDown}
              maxLength={MAX_TITLE_LENGTH}
              className="px-6 py-4 font-bold border-b border-gray-100 focus:outline-none"
              style={{ fontSize: titleFontSize }}
              placeholder={t.editor.titlePlaceholder}
            />
                        <div ref={editorSurfaceRef} className="relative flex min-h-0 flex-1 overflow-hidden">
              <div
                className="pointer-events-none relative z-10 w-8 shrink-0 overflow-hidden border-r border-gray-100 bg-gray-50"
                aria-hidden={!activeBlockGeometry}
              >
                {activeBlockGeometry && activeBlockGeometry.top + 24 > 0 && (
                    <button
                      type="button"
                      className="pointer-events-auto absolute left-1/2 flex -translate-x-1/2 items-center justify-center rounded p-0.5 text-gray-400 hover:bg-white hover:text-accent"
                      style={{
                        top: activeBlockGeometry.top,
                        // Align with first line of the block (Yuque-style), not mid-height of tall blocks.
                        height: '1.5rem',
                        width: '1.5rem',
                      }}
                      title={t.editor.blockMenu.open}
                      aria-label={t.editor.blockMenu.open}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        const rect = event.currentTarget.getBoundingClientRect();
                        openBlockMenuAt(rect.right + 4, rect.top);
                      }}
                    >
                      <GripVertical className="h-3.5 w-3.5" />
                    </button>
                )}
              </div>
              <div
                className="min-h-0 min-w-0 flex-1 flex flex-col"
                onPaste={handleContentPaste}
                onDrop={handleContentDrop}
                onDragOver={(event) => event.preventDefault()}
              >
                <NoteWysiwygEditor
                  ref={wysiwygRef}
                  markdown={content}
                  fontSize={contentFontSize}
                  lockBlockTracking={Boolean(blockMenu)}
                  placeholder={t.editor.contentPlaceholder}
                  onChange={(value, meta) => {
                    if (meta.initialNormalize) {
                      lastWysiwygMarkdownRef.current = value;
                      if (value !== content) {
                        setContent(value);
                      }
                      return;
                    }
                    if (value === content) return;
                    lastWysiwygMarkdownRef.current = value;
                    // Lexical owns content undo; avoid double snapshot spam on every keystroke.
                    setContent(value);
                  }}
                  onScroll={handleContentScroll}
                  onBlockGeometryChange={handleBlockGeometryChange}
                />
              </div>
            </div>

          </div>
        )}

        {(editorMode === 'preview' || editorMode === 'split') && (
          <div
            data-editor-pane="preview"
            className={`flex min-h-0 flex-col overflow-hidden ${editorMode === 'split' ? 'min-w-0' : 'min-w-0 flex-1'}`}
          >
            <div className="px-6 py-4 border-b border-gray-100">
              <h1 className="font-bold text-gray-800" style={{ fontSize: titleFontSize }}>
                {title || t.noteList.untitled}
              </h1>
            </div>
            <div
              ref={previewScrollRef}
              onScroll={handlePreviewScroll}
              className="min-h-0 flex-1 px-6 py-4 markdown-preview overflow-y-auto"
              style={{ fontSize: previewFontSize }}
            >
              <PreviewMarkdown key={editorMode} markdown={content || `*${t.noteList.noContent}*`} fontSize={previewFontSize} compact={editorMode === 'split'} />
            </div>
          </div>
        )}
      </div>

            {blockMenu && (
        <div
          ref={blockMenuRef}
          role="menu"
          className="fixed z-[1000] w-[220px] overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-xl"
          style={{ left: blockMenu.x, top: blockMenu.y }}
          onMouseDown={(event) => event.preventDefault()}
        >
          {blockMenu.submenu === 'root' ? (
            <>
              <ContextMenuButton
                icon={<SquareStack className="h-4 w-4 text-gray-400" />}
                onClick={() => setBlockMenu({ ...blockMenu, submenu: 'convert' })}
              >
                {t.editor.blockMenu.convert}
              </ContextMenuButton>
              <ContextMenuButton icon={<Trash2 className="h-4 w-4 text-gray-400" />} onClick={handleBlockDelete}>
                {t.editor.blockMenu.delete}
              </ContextMenuButton>
              <ContextMenuButton icon={<Copy className="h-4 w-4 text-gray-400" />} onClick={() => { void handleBlockCopy(); }}>
                {t.editor.blockMenu.copy}
              </ContextMenuButton>
              <ContextMenuButton icon={<Scissors className="h-4 w-4 text-gray-400" />} onClick={() => { void handleBlockCut(); }}>
                {t.editor.blockMenu.cut}
              </ContextMenuButton>
              <ContextMenuButton icon={<Indent className="h-4 w-4 text-gray-400" />} onClick={handleBlockIndent}>
                {t.editor.blockMenu.indent}
              </ContextMenuButton>
              <ContextMenuButton icon={<Plus className="h-4 w-4 text-gray-400" />} onClick={handleBlockInsertBelow}>
                {t.editor.blockMenu.insertBelow}
              </ContextMenuButton>
            </>
          ) : (
            <>
              {([
                ['h1', t.editor.markdownToolbar.heading1, 'H1'],
                ['h2', t.editor.markdownToolbar.heading2, 'H2'],
                ['h3', t.editor.markdownToolbar.heading3, 'H3'],
                ['h4', t.editor.markdownToolbar.heading4, 'H4'],
                ['h5', t.editor.markdownToolbar.heading5, 'H5'],
                ['h6', t.editor.markdownToolbar.heading6, 'H6'],
                ['paragraph', t.editor.markdownToolbar.body, '正文'],
                ['bullet', t.editor.markdownToolbar.unorderedList, '•'],
                ['ordered', t.editor.markdownToolbar.orderedList, '1.'],
                ['task', t.editor.markdownToolbar.taskList, '☑'],
                ['code', t.editor.markdownToolbar.codeBlock, '</>'],
                ['highlight', t.editor.markdownToolbar.highlightBlock, '高亮'],
                ['quote', t.editor.markdownToolbar.quote, '“'],
                ['columns', t.editor.markdownToolbar.columns, '分栏'],
                ['collapse', t.editor.markdownToolbar.collapseBlock, '折叠'],
              ] as Array<[BlockKind, string, string]>).map(([kind, label, mark]) => (
                <ContextMenuButton
                  key={kind}
                  icon={<span className="inline-block w-4 text-center text-[10px] leading-none text-gray-400">{mark}</span>}
                  onClick={() => convertCurrentBlock(kind)}
                >
                  {label}
                </ContextMenuButton>
              ))}
            </>
          )}
        </div>
      )}


      {contextMenu && (
        <div
          ref={contextMenuRef}
          role="menu"
          data-note-editor-context-menu="true"
          className="fixed z-[1000] w-[220px] overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-xl"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {contextMenu.mode === 'editable' ? (
            <>
              <ContextMenuButton
                icon={<Copy className="h-4 w-4 text-gray-400" />}
                onClick={handleCopyFromContextMenu}
              >
                {t.editor.contextCopy}
              </ContextMenuButton>
              <ContextMenuButton
                icon={<Scissors className="h-4 w-4 text-gray-400" />}
                onClick={handleCutFromContextMenu}
              >
                {t.editor.contextCut}
              </ContextMenuButton>
              <ContextMenuButton
                icon={<Clipboard className="h-4 w-4 text-gray-400" />}
                onClick={handlePasteFromContextMenu}
              >
                {t.editor.contextPaste}
              </ContextMenuButton>
              <ContextMenuButton
                icon={<Check className="h-4 w-4 text-gray-400" />}
                onClick={handleSelectAllFromContextMenu}
              >
                {t.editor.contextSelectAll}
              </ContextMenuButton>

              {contextMenuTargetRef.current === contentTextareaRef.current && (
                <>
                  <ContextMenuDivider />
                  <ContextMenuButton
                    icon={<Bold className="h-4 w-4 text-gray-400" />}
                    onClick={() => {
                      applyMarkdown('**', '**', 'bold');
                      setContextMenu(null);
                    }}
                  >
                    {t.editor.contextBold}
                  </ContextMenuButton>
                  <ContextMenuButton
                    icon={<Italic className="h-4 w-4 text-gray-400" />}
                    onClick={() => {
                      applyMarkdown('*', '*', 'italic');
                      setContextMenu(null);
                    }}
                  >
                    {t.editor.contextItalic}
                  </ContextMenuButton>
                  <ContextMenuButton
                    icon={<Heading1 className="h-4 w-4 text-gray-400" />}
                    onClick={() => {
                      applyMarkdown('# ', '', t.editor.titlePlaceholder);
                      setContextMenu(null);
                    }}
                  >
                    {t.editor.contextHeading}
                  </ContextMenuButton>
                  <ContextMenuButton
                    icon={<List className="h-4 w-4 text-gray-400" />}
                    onClick={() => {
                      applyMarkdown('- ', '', t.noteList.newNote);
                      setContextMenu(null);
                    }}
                  >
                    {t.editor.contextList}
                  </ContextMenuButton>
                  <ContextMenuButton
                    icon={<ImageIcon className="h-4 w-4 text-gray-400" />}
                    onClick={() => {
                      setContextMenu(null);
                      handleInsertImage();
                    }}
                  >
                    {t.editor.contextInsertImage}
                  </ContextMenuButton>
                </>
              )}

              <ContextMenuDivider />
              <ContextMenuButton
                icon={<History className="h-4 w-4 text-gray-400" />}
                onClick={handleShowHistoryFromContextMenu}
              >
                {t.editor.contextShowHistory}
              </ContextMenuButton>
              <ContextMenuButton
                icon={<Download className="h-4 w-4 text-gray-400" />}
                onClick={handleExportFromContextMenu}
              >
                {t.editor.contextExportMd}
              </ContextMenuButton>
            </>
          ) : (
            <>
              <ContextMenuButton
                icon={<Copy className="h-4 w-4 text-gray-400" />}
                onClick={handleCopyFromContextMenu}
              >
                {t.editor.contextCopy}
              </ContextMenuButton>
              <ContextMenuButton
                icon={<Clipboard className="h-4 w-4 text-gray-400" />}
                onClick={handleCopyMarkdownFromContextMenu}
              >
                {t.editor.contextCopyMarkdown}
              </ContextMenuButton>
              <ContextMenuDivider />
              <ContextMenuButton
                icon={<History className="h-4 w-4 text-gray-400" />}
                onClick={handleShowHistoryFromContextMenu}
              >
                {t.editor.contextShowHistory}
              </ContextMenuButton>
              <ContextMenuButton
                icon={<Download className="h-4 w-4 text-gray-400" />}
                onClick={handleExportFromContextMenu}
              >
                {t.editor.contextExportMd}
              </ContextMenuButton>
            </>
          )}
        </div>
      )}

      {showCreateTagDialog && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 px-4"
          onClick={closeCreateTagDialog}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-[420px] bg-white rounded-xl shadow-xl border border-gray-200 p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <h3 className="text-sm font-semibold text-gray-900">{t.tags.newTag}</h3>
              <button
                onClick={closeCreateTagDialog}
                title={t.common.close}
                aria-label={t.common.close}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-700">{t.tags.tagName}</label>
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCreateTagFromEditor();
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      closeCreateTagDialog();
                    }
                  }}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-accent"
                  placeholder={t.tags.tagNamePlaceholder}
                  autoFocus
                />
              </div>
              <div>
                <label className="mb-2 block text-xs font-medium text-gray-700">{t.tags.tagColor}</label>
                <div className="flex flex-wrap gap-2">
                  {TAG_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewTagColor(c)}
                      className={`h-7 w-7 rounded-full transition-all ${
                        newTagColor === c ? 'ring-2 ring-offset-2 ring-gray-400' : ''
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={c}
                    />
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={closeCreateTagDialog}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-100"
                >
                  <X className="h-3.5 w-3.5" />
                  {t.common.cancel}
                </button>
                <button
                  onClick={handleCreateTagFromEditor}
                  disabled={!newTagName.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  {t.common.create}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showHistory && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          onClick={() => {
            setPreviewHistory(null);
            setShowHistory(false);
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            className="flex h-full w-full max-w-[420px] flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-shrink-0 items-center justify-between border-b border-gray-100 px-5 py-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-gray-800">{t.editor.historyTitle}</h3>
                <p className="mt-1 text-xs text-gray-500">
                  {formatMessage(t.editor.historyCount, { count: history.length })}
                </p>
              </div>
              <button
                onClick={() => {
                  setPreviewHistory(null);
                  setShowHistory(false);
                }}
                className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100"
                title={t.common.close}
                aria-label={t.common.close}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-scroll" onScroll={handleHistoryScroll}>
              {history.length === 0 ? (
                <div className="p-6 text-center text-sm text-gray-400">
                  <p>{t.editor.historyEmpty}</p>
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {visibleHistory.map((h) => (
                    <div key={h.id} className="p-4 transition-colors hover:bg-gray-50">
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-gray-800">{h.title || t.noteList.untitled}</p>
                          <p className="mt-1 text-xs text-gray-500">
                            {new Date(h.createdAt).toLocaleString(language)}
                          </p>
                        </div>
                        <div className="flex flex-shrink-0 items-center gap-2">
                          <button
                            onClick={() => setPreviewHistory(h)}
                            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:bg-white hover:text-accent"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {t.editor.historyPreview}
                          </button>
                          <button
                            onClick={() => handleRestoreClick(h.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-600"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t.editor.historyRestore}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {hasMoreHistory && (
                    <div className="px-4 py-3 text-center text-xs text-gray-400">
                      {t.editor.historyLoadMore}
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {previewHistory && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 px-4"
          onClick={() => setPreviewHistory(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-shrink-0 items-start justify-between gap-4 border-b border-gray-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-gray-500">{t.editor.historyPreview}</p>
                <h3 className="mt-1 truncate text-base font-semibold text-gray-900">
                  {previewHistory.title || t.noteList.untitled}
                </h3>
                <p className="mt-1 text-xs text-gray-500">
                  {t.editor.historyBackupTime}：{new Date(previewHistory.createdAt).toLocaleString(language)}
                </p>
              </div>
              <button
                onClick={() => setPreviewHistory(null)}
                className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100"
                title={t.common.close}
                aria-label={t.common.close}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 markdown-preview">
              <PreviewMarkdown markdown={previewHistory.content || `*${t.noteList.noContent}*`} fontSize={previewFontSize} />
            </div>
          </div>
        </div>
      )}

      {confirmRestoreId && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30"
          onClick={() => setConfirmRestoreId(null)}
        >
          <div
            className="w-[360px] bg-white rounded-xl shadow-xl border border-gray-200 p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-sm font-semibold text-gray-900">{t.editor.historyRestoreConfirm}</div>
            <div className="mt-2 text-sm text-gray-600">
              {t.editor.historyRestoreConfirm}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                className="px-3 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50"
                onClick={() => setConfirmRestoreId(null)}
              >
                {t.common.cancel}
              </button>
              <button
                className="px-3 py-2 text-sm rounded-lg bg-accent text-white hover:bg-primary-600"
                onClick={handleConfirmRestore}
              >
                {t.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingTextFile && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/30 p-4"
          onClick={() => setPendingTextFile(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dropped-text-title"
            className="w-full max-w-lg rounded-lg border border-gray-200 bg-white p-5 shadow-xl"
            onClick={(event) => {
              event.stopPropagation();
              if (!(event.target as HTMLElement).closest('[data-encoding-menu]')) setEncodingMenuOpen(false);
            }}
          >
            <h2 id="dropped-text-title" className="text-base font-semibold text-gray-900">
              {t.editor.dropConfirmTitle}
            </h2>
            <p className="mt-2 break-all text-sm text-gray-700">{pendingTextFile.name}</p>
            <p className="mt-1 text-sm text-gray-600">{t.editor.dropConfirmDesc}</p>
            <span id="dropped-text-encoding-label" className="mt-4 block text-sm font-medium text-gray-700">
              {t.editor.dropEncoding}
            </span>
            <div className="relative mt-1" data-encoding-menu>
              <button
                ref={encodingTriggerRef}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={encodingMenuOpen}
                aria-labelledby="dropped-text-encoding-label"
                className="flex w-full items-center justify-between gap-3 rounded border border-gray-300 bg-white px-3 py-2 text-left text-sm text-gray-800 transition-colors hover:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                onClick={() => setEncodingMenuOpen((open) => !open)}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  event.preventDefault();
                  setEncodingMenuOpen(true);
                  requestAnimationFrame(() => {
                    document.querySelector<HTMLButtonElement>('[data-encoding-menu] [aria-selected="true"]')?.focus();
                  });
                }}
              >
                <span>{TEXT_FILE_ENCODINGS.find(({ value }) => value === pendingTextFile.encoding)?.label}</span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-gray-500 transition-transform ${encodingMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              {encodingMenuOpen && (
                <div
                  role="listbox"
                  aria-labelledby="dropped-text-encoding-label"
                  className="absolute left-0 right-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded border border-gray-200 bg-white p-1 shadow-lg"
                  onKeyDown={(event) => {
                    const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'));
                    const current = options.indexOf(document.activeElement as HTMLButtonElement);
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                      event.preventDefault();
                      options[(current + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length]?.focus();
                    } else if (event.key === 'Home' || event.key === 'End') {
                      event.preventDefault();
                      options[event.key === 'Home' ? 0 : options.length - 1]?.focus();
                    }
                  }}
                >
                  {TEXT_FILE_ENCODINGS.map(({ value, label }) => (
                    <button
                      key={value}
                      type="button"
                      role="option"
                      aria-selected={pendingTextFile.encoding === value}
                      className="flex w-full items-center justify-between rounded px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none"
                      onClick={() => handleDroppedTextEncodingChange(value)}
                    >
                      <span>{label}</span>
                      {pendingTextFile.encoding === value && <Check className="h-4 w-4 shrink-0 text-accent" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <p className="mt-3 text-xs text-gray-500">{t.editor.dropPreview}</p>
            <pre className="mt-1 max-h-40 min-h-20 overflow-auto whitespace-pre-wrap break-words rounded border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
              {pendingTextFile.decodeError ? t.editor.dropDecodeError : pendingTextFile.content.slice(0, 800)}
            </pre>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                className="rounded border border-gray-200 px-3 py-2 text-sm hover:bg-gray-50"
                onClick={() => setPendingTextFile(null)}
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                className="rounded bg-accent px-3 py-2 text-sm text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={pendingTextFile.decodeError}
                onClick={handleConfirmDroppedText}
              >
                {t.editor.dropReplaceContent}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
