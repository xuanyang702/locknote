import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type MutableRefObject,
} from 'react';
import { parseAttachmentId } from '../imageAttachments';
import * as App from '../../wailsjs/go/main/App';
import {
  MDXEditor,
  type MDXEditorMethods,
  headingsPlugin,
  listsPlugin,
  quotePlugin,
  thematicBreakPlugin,
  markdownShortcutPlugin,
  linkPlugin,
  linkDialogPlugin,
  imagePlugin,
  tablePlugin,
  codeBlockPlugin,
  codeMirrorPlugin,
  realmPlugin,
  addComposerChild$,
  applyFormat$,
  convertSelectionToNode$,
  applyListType$,
  insertMarkdown$,
  insertCodeBlock$,
  insertThematicBreak$,
  activeEditor$,
  usePublisher,
  useCellValue,
  $createCodeBlockNode,
  $createGenericHTMLNode,
  $isGenericHTMLNode,
} from '@mdxeditor/editor';
import '@mdxeditor/editor/style.css';
import { $createHeadingNode, $createQuoteNode } from '@lexical/rich-text';
import { $isListItemNode, $isListNode } from '@lexical/list';
import {
  $createParagraphNode,
  $createTextNode,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isRootOrShadowRoot,
  $isTextNode,
  COMMAND_PRIORITY_HIGH,
  FORMAT_TEXT_COMMAND,
  INDENT_CONTENT_COMMAND,
  INSERT_PARAGRAPH_COMMAND,
  OUTDENT_CONTENT_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
  type ElementNode,
  type LexicalEditor,
  type LexicalNode,
  type TextFormatType,
} from 'lexical';
import type { BlockKind } from '../markdownRichFormat';
import { stripCompositionGaps } from '../compositionTextCleanup';
import { LockNoteCodeBlockEditor } from './LockNoteCodeBlockEditor';
import { installEditorDefaultImageFit } from '../noteImageSizing';

export type WysiwygTextFormat = 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code' | 'highlight';

/** Viewport-relative geometry of the active/hovered block for the left handle. */
export type BlockGeometry = {
  top: number;
  left: number;
  height: number;
  width: number;
};

export type NoteWysiwygHandle = {
  focus: () => void;
  getMarkdown: () => string;
  setMarkdown: (markdown: string) => void;
  insertMarkdown: (markdown: string) => void;
  getSelectionMarkdown: () => string;
  applyTextFormat: (format: WysiwygTextFormat) => void;
  convertBlock: (kind: BlockKind) => void;
  applyList: (kind: 'bullet' | 'ordered' | 'task' | 'quote' | '') => void;
  wrapSelectionHtml: (wrapper: (inner: string) => string, placeholder: string) => void;
  insertDivider: () => void;
  insertCodeBlock: () => void;
  indent: () => void;
  outdent: () => void;
  undo: () => void;
  redo: () => void;
  getScrollElement: () => HTMLElement | null;
  /** Select the whole Lexical block under the caret (or last hovered block). */
  selectCurrentBlock: () => boolean;
  deleteCurrentBlock: () => boolean;
  /** Markdown for the current block (selects it first). */
  getCurrentBlockMarkdown: () => string;
  insertParagraphBelow: () => boolean;
  /** Re-measure and emit block geometry relative to the viewport. */
  refreshBlockGeometry: () => void;
};

type BridgeApi = {
  applyFormat: (format: TextFormatType) => void;
  convertSelectionToNode: (factory: () => ElementNode) => void;
  applyListType: (type: '' | 'bullet' | 'number' | 'check') => void;
  insertMarkdown: (markdown: string) => void;
  insertCodeBlock: (options?: Partial<{ language: string; code: string }>) => void;
  insertThematicBreak: () => void;
  activeEditor: LexicalEditor | null;
};

function $getHandleBlock(node: LexicalNode): ElementNode | null {
  let current: LexicalNode | null = node;
  while (current) {
    if ($isListItemNode(current)) {
      return current;
    }
    const parent: LexicalNode | null = current.getParent();
    if (parent === null) return null;
    if ($isRootOrShadowRoot(parent)) {
      return $isElementNode(current) ? current : null;
    }
    current = parent;
  }
  return null;
}


function $htmlAttr(name: string, value: string) {
  // MDXEditor GenericHTMLNode.createDOM calls setAttribute(name, value); keep plain strings.
  return { type: 'mdxJsxAttribute' as const, name, value: String(value) };
}

function $replaceHandleBlock(block: ElementNode, replacement: LexicalNode) {
  if ($isListItemNode(block)) {
    const parent = block.getParent();
    if ($isListNode(parent) && parent.getChildrenSize() === 1) {
      parent.replace(replacement);
      return;
    }
    if ($isListNode(parent)) {
      parent.insertAfter(replacement);
      block.remove();
      if (parent.getChildrenSize() === 0) parent.remove();
      return;
    }
  }
  block.replace(replacement);
}


function $getAttrClass(node: { getAttributes: () => Array<{ name: string; value?: unknown }> }): string {
  const attrs = node.getAttributes();
  const hit = attrs.find((a) => a.name === 'class' || a.name === 'className');
  return String(hit?.value ?? '');
}

function $isInlineFormatWrapper(node: LexicalNode): node is ElementNode {
  if (!$isGenericHTMLNode(node) || !node.isInline()) return false;
  const tag = node.getTag();
  if (tag === 'mark' || tag === 'u') return true;
  if (tag === 'span') {
    return /(?:^|\s)ln-(?:color|bg|fs)-/.test($getAttrClass(node));
  }
  return false;
}

/** Strip Lexical text formats and ln-* / mark / u wrappers from a freshly created block. */
function $plainifyElement(root: ElementNode) {
  const children = root.getChildren();
  for (const child of children) {
    if ($isTextNode(child)) {
      child.setFormat(0);
      child.setStyle('');
      continue;
    }
    if ($isInlineFormatWrapper(child)) {
      const kids = child.getChildren();
      for (const k of kids) {
        child.insertBefore(k);
      }
      child.remove();
      for (const k of kids) {
        if ($isTextNode(k)) {
          k.setFormat(0);
          k.setStyle('');
        } else if ($isElementNode(k)) {
          $plainifyElement(k);
        }
      }
      continue;
    }
    if ($isElementNode(child)) {
      $plainifyElement(child);
    }
  }
}


/** Strip leftover IME NBSP gaps and merge adjacent same-format text nodes. */
function $cleanAndMergeTextTree(root: ElementNode) {
  const children = root.getChildren();
  for (const child of children) {
    if ($isTextNode(child)) {
      const cleaned = stripCompositionGaps(child.getTextContent());
      if (cleaned !== child.getTextContent()) {
        if (cleaned.length === 0) {
          child.remove();
          continue;
        }
        child.setTextContent(cleaned);
      }
    } else if ($isElementNode(child)) {
      $cleanAndMergeTextTree(child);
    }
  }
  const mergedKids = root.getChildren();
  for (let i = 0; i < mergedKids.length; i += 1) {
    const node = mergedKids[i];
    if (!$isTextNode(node)) continue;
    const prev = node.getPreviousSibling();
    if (
      $isTextNode(prev) &&
      prev.getFormat() === node.getFormat() &&
      prev.getStyle() === node.getStyle() &&
      prev.getMode() === node.getMode()
    ) {
      prev.setTextContent(prev.getTextContent() + node.getTextContent());
      node.remove();
    }
  }
  // Gaps can sit on a node boundary ("两" + NBSP + "个", or "两\u00A0" + "个").
  // Re-strip after merging so those become one string and the gap is removed.
  for (const child of root.getChildren()) {
    if (!$isTextNode(child)) continue;
    const cleaned = stripCompositionGaps(child.getTextContent());
    if (cleaned === child.getTextContent()) continue;
    if (cleaned.length === 0) child.remove();
    else child.setTextContent(cleaned);
  }
}

function $clampRangeSelectionOffsets() {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return;
  for (const point of [selection.anchor, selection.focus]) {
    if (point.type !== 'text') continue;
    const node = point.getNode();
    if (!$isTextNode(node)) continue;
    const size = node.getTextContentSize();
    if (point.offset > size) point.set(node.getKey(), size, 'text');
  }
}

function $unwrapMatchingInlineWrap(tag: string, className: string): boolean {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return false;
  let node: LexicalNode | null = selection.anchor.getNode();
  while (node) {
    if ($isGenericHTMLNode(node) && node.isInline() && node.getTag() === tag) {
      const cls = $getAttrClass(node);
      const match = className
        ? cls === className || cls.split(/\s+/).includes(className)
        : /(?:^|\s)ln-(?:color|bg|fs)-/.test(cls);
      if (match && $isElementNode(node)) {
        const kids = node.getChildren();
        for (const k of kids) node.insertBefore(k);
        node.remove();
        return true;
      }
    }
    node = node.getParent();
  }
  return false;
}

function $resolveTrackedBlock(_editor: LexicalEditor, trackedKey: string | null): ElementNode | null {
  if (trackedKey) {
    const node = $getNodeByKey(trackedKey);
    if (node) {
      const block = $getHandleBlock(node) || ($isElementNode(node) ? node : null);
      if (block) return block;
    }
  }
  const selection = $getSelection();
  if ($isRangeSelection(selection)) {
    return $getHandleBlock(selection.anchor.getNode());
  }
  return null;
}

function WysiwygBridge({ apiRef }: { apiRef: MutableRefObject<BridgeApi | null> }) {
  const applyFormat = usePublisher(applyFormat$);
  const convertSelectionToNode = usePublisher(convertSelectionToNode$);
  const applyListType = usePublisher(applyListType$);
  const insertMarkdown = usePublisher(insertMarkdown$);
  const insertCodeBlock = usePublisher(insertCodeBlock$);
  const insertThematicBreak = usePublisher(insertThematicBreak$);
  const activeEditor = useCellValue(activeEditor$);

  useEffect(() => {
    apiRef.current = {
      applyFormat,
      convertSelectionToNode,
      applyListType,
      insertMarkdown,
      insertCodeBlock: (options) => insertCodeBlock(options ?? {}),
      insertThematicBreak: () => insertThematicBreak(undefined as unknown as void),
      activeEditor,
    };
    return () => {
      apiRef.current = null;
    };
  }, [
    apiRef,
    applyFormat,
    convertSelectionToNode,
    applyListType,
    insertMarkdown,
    insertCodeBlock,
    insertThematicBreak,
    activeEditor,
  ]);

  return null;
}

type Props = {
  markdown: string;
  placeholder?: string;
  fontSize?: string;
  onChange: (markdown: string, meta: { initialNormalize: boolean }) => void;
  onScroll?: () => void;
  onBlockGeometryChange?: (geometry: BlockGeometry | null) => void;
  /** When true, hover must not retarget the tracked block (e.g. block menu open). */
  lockBlockTracking?: boolean;
  className?: string;
};

export const NoteWysiwygEditor = forwardRef<NoteWysiwygHandle, Props>(function NoteWysiwygEditor(
  { markdown, placeholder, fontSize, onChange, onScroll, onBlockGeometryChange, lockBlockTracking = false, className },
  ref,
) {
  const editorRef = useRef<MDXEditorMethods>(null);
  const bridgeRef = useRef<BridgeApi | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef(markdown);
  const trackedBlockKeyRef = useRef<string | null>(null);
  const onBlockGeometryChangeRef = useRef(onBlockGeometryChange);
  onBlockGeometryChangeRef.current = onBlockGeometryChange;

  const getContentEditable = useCallback((): HTMLElement | null => {
    const root = rootRef.current;
    if (!root) return null;
    return (
      root.querySelector<HTMLElement>('.ln-wysiwyg-content') ||
      root.querySelector<HTMLElement>('[contenteditable="true"]')
    );
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return installEditorDefaultImageFit(root);
  }, []);

  const getScrollParent = useCallback((): HTMLElement | null => {
    const root = rootRef.current;
    if (!root) return null;
    const editable = getContentEditable();
    return editable?.parentElement || root;
  }, [getContentEditable]);

  const emitGeometryForKey = useCallback((editor: LexicalEditor, key: string | null) => {
    const notify = onBlockGeometryChangeRef.current;
    if (!notify) return;
    if (!key) {
      notify(null);
      return;
    }
    const dom = editor.getElementByKey(key);
    if (!dom) {
      notify(null);
      return;
    }
    const rect = dom.getBoundingClientRect();
    if (rect.height <= 0) {
      notify(null);
      return;
    }
    // Prefer the first visible text line (Yuque-style). Code blocks have a language chrome
    // above the first code line; callouts/collapse have padding before text.
    const firstLine =
      dom.querySelector<HTMLElement>('.cm-line') ||
      dom.querySelector<HTMLElement>('.cm-content') ||
      dom.querySelector<HTMLElement>('summary') ||
      dom.querySelector<HTMLElement>('p, h1, h2, h3, h4, h5, h6, li, pre, code');
    let top = rect.top;
    if (firstLine && dom.contains(firstLine)) {
      const lineRect = firstLine.getBoundingClientRect();
      if (lineRect.height > 0) {
        top = lineRect.top;
      }
    } else {
      const style = window.getComputedStyle(dom);
      const paddingTop = Number.parseFloat(style.paddingTop) || 0;
      top = rect.top + paddingTop;
    }
    notify({
      top,
      left: rect.left,
      height: rect.height,
      width: rect.width,
    });
  }, []);

  const syncTrackedBlockFromSelection = useCallback(() => {
    const editor = bridgeRef.current?.activeEditor;
    if (!editor) return;
    editor.getEditorState().read(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      const block = $getHandleBlock(selection.anchor.getNode());
      const key = block?.getKey() ?? null;
      trackedBlockKeyRef.current = key;
      emitGeometryForKey(editor, key);
    });
  }, [emitGeometryForKey]);

  const selectBlockByKey = useCallback((editor: LexicalEditor, key: string): boolean => {
    let ok = false;
    editor.update(
      () => {
        const node = $getNodeByKey(key);
        if (!node || !$isElementNode(node)) return;
        const block = $getHandleBlock(node) || node;
        if (!$isElementNode(block)) return;
        const size = block.getChildrenSize();
        if (size > 0) {
          block.select(0, size);
        } else {
          block.selectEnd();
        }
        trackedBlockKeyRef.current = block.getKey();
        ok = true;
      },
      { discrete: true },
    );
    return ok;
  }, []);

  const runOnCurrentBlock = useCallback((mutate: (block: ElementNode) => void): boolean => {
    const editor = bridgeRef.current?.activeEditor;
    if (!editor) return false;
    let ok = false;
    editor.update(() => {
      let block: ElementNode | null = null;
      const tracked = trackedBlockKeyRef.current;
      if (tracked) {
        const dom = editor.getElementByKey(tracked);
        if (dom) {
          const lexicalNode = $getNearestNodeFromDOMNode(dom);
          if (lexicalNode) {
            block = $getHandleBlock(lexicalNode) || ($isElementNode(lexicalNode) ? lexicalNode : null);
          }
        }
      }
      if (!block) {
        const selection = $getSelection();
        if ($isRangeSelection(selection)) {
          block = $getHandleBlock(selection.anchor.getNode());
        }
      }
      if (!block) return;
      mutate(block);
      ok = true;
    });
    return ok;
  }, []);

  const bridgePlugin = useMemo(
    () =>
      realmPlugin<{ apiRef: MutableRefObject<BridgeApi | null> }>({
        init(realm, params) {
          if (!params) return;
          realm.pub(addComposerChild$, () => <WysiwygBridge apiRef={params.apiRef} />);
        },
      })({ apiRef: bridgeRef }),
    [],
  );

  const plugins = useMemo(
    () => [
      headingsPlugin({ allowedHeadingLevels: [1, 2, 3, 4, 5, 6] }),
      listsPlugin(),
      quotePlugin(),
      thematicBreakPlugin(),
      markdownShortcutPlugin(),
      linkPlugin(),
      linkDialogPlugin(),
      imagePlugin({
        // Show and keep width/height set by dragging the image resize handles.
        allowSetImageDimensions: true,
        imagePreviewHandler: async (src) => {
          const attachmentId = parseAttachmentId(src);
          if (!attachmentId) return src;
          try {
            return await App.GetAttachmentDataURL(attachmentId);
          } catch (error) {
            console.error('Failed to load attachment image:', error);
            return src;
          }
        },
      }),
      tablePlugin(),
      codeBlockPlugin({
        defaultCodeBlockLanguage: '',
        codeBlockEditorDescriptors: [
          {
            // Prefer our editor (format button + pair completion) over the default CodeMirror one.
            priority: 10,
            match: (_language, meta) => !meta,
            Editor: LockNoteCodeBlockEditor,
          },
        ],
      }),
      codeMirrorPlugin({
        codeBlockLanguages: {
          '': 'Plain text',
          js: 'JavaScript',
          ts: 'TypeScript',
          tsx: 'TSX',
          jsx: 'JSX',
          css: 'CSS',
          html: 'HTML',
          json: 'JSON',
          python: 'Python',
          go: 'Go',
          bash: 'Bash',
          shell: 'Shell',
          mermaid: 'Mermaid',
          flowchart: 'Flowchart',
        },
      }),
      bridgePlugin,
    ],
    [bridgePlugin],
  );

  useImperativeHandle(
    ref,
    (): NoteWysiwygHandle => ({
      focus: () => editorRef.current?.focus(),
      getMarkdown: () => editorRef.current?.getMarkdown() ?? '',
      setMarkdown: (value: string) => {
        lastEmittedRef.current = value;
        editorRef.current?.setMarkdown(value);
      },
      insertMarkdown: (value: string) => {
        bridgeRef.current?.insertMarkdown(value);
        editorRef.current?.focus();
      },
      getSelectionMarkdown: () => editorRef.current?.getSelectionMarkdown() ?? '',
      applyTextFormat: (format) => {
        const map: Record<WysiwygTextFormat, TextFormatType> = {
          bold: 'bold',
          italic: 'italic',
          underline: 'underline',
          strikethrough: 'strikethrough',
          code: 'code',
          highlight: 'highlight',
        };
        const lexical = bridgeRef.current?.activeEditor;
        const fmt = map[format];
        // FORMAT_TEXT_COMMAND toggles: second click removes the same format.
        if (lexical) {
          // Clean leftover IME gaps after the toggle. Doing it before changes text
          // length while the selection still points at the old offsets, and bold throws
          // instead of applying.
          lexical.dispatchCommand(FORMAT_TEXT_COMMAND, fmt);
          lexical.update(() => {
            const selection = $getSelection();
            if (!$isRangeSelection(selection)) return;
            const block = $getHandleBlock(selection.anchor.getNode());
            if (block) $cleanAndMergeTextTree(block);
            $clampRangeSelectionOffsets();
          });
        } else {
          bridgeRef.current?.applyFormat(fmt);
        }
        editorRef.current?.focus();
      },
      convertBlock: (kind) => {
        const bridge = bridgeRef.current;
        const ed = editorRef.current;
        const lexical = bridge?.activeEditor;
        if (!bridge || !ed || !lexical) return;

        const standard =
          kind === 'h1' || kind === 'h2' || kind === 'h3' || kind === 'h4' || kind === 'h5' || kind === 'h6' ||
          kind === 'paragraph' || kind === 'quote' || kind === 'bullet' || kind === 'ordered' || kind === 'task';

        if (standard) {
          const key = trackedBlockKeyRef.current;
          if (key) {
            selectBlockByKey(lexical, key);
          } else {
            runOnCurrentBlock((block) => {
              const size = block.getChildrenSize();
              if (size > 0) block.select(0, size);
              else block.selectEnd();
              trackedBlockKeyRef.current = block.getKey();
            });
          }
          if (kind === 'h1' || kind === 'h2' || kind === 'h3' || kind === 'h4' || kind === 'h5' || kind === 'h6') {
            bridge.convertSelectionToNode(() => $createHeadingNode(kind));
          } else if (kind === 'paragraph') {
            bridge.convertSelectionToNode(() => $createParagraphNode());
          } else if (kind === 'quote') {
            bridge.convertSelectionToNode(() => $createQuoteNode());
          } else if (kind === 'bullet') {
            bridge.applyListType('bullet');
          } else if (kind === 'ordered') {
            bridge.applyListType('number');
          } else if (kind === 'task') {
            bridge.applyListType('check');
          }
          ed.focus();
          requestAnimationFrame(() => syncTrackedBlockFromSelection());
          return;
        }

        lexical.update(
          () => {
            const block = $resolveTrackedBlock(lexical, trackedBlockKeyRef.current);
            if (!block) return;
            const text = block.getTextContent();
            const lines = text.split('\n');
            const first = (lines[0] || '').trim() || '折叠标题';
            const rest = lines.slice(1).join('\n').trim() || '折叠内容';

            let replacement: LexicalNode;
            if (kind === 'code') {
              replacement = $createCodeBlockNode({ code: text, language: '', meta: '' });
            } else if (kind === 'highlight') {
              const wrap = $createGenericHTMLNode('div', 'mdxJsxFlowElement', [
                $htmlAttr('class', 'ln-callout ln-callout-yellow'),
              ]);
              const p = $createParagraphNode();
              p.append($createTextNode(text || '高亮内容'));
              wrap.append(p);
              replacement = wrap;
            } else if (kind === 'collapse') {
              const details = $createGenericHTMLNode('details', 'mdxJsxFlowElement', [
                $htmlAttr('class', 'ln-collapse'),
              ]);
              const summary = $createGenericHTMLNode('summary', 'mdxJsxFlowElement', []);
              summary.append($createTextNode(first));
              details.append(summary);
              const body = $createParagraphNode();
              body.append($createTextNode(rest));
              details.append(body);
              replacement = details;
            } else if (kind === 'columns') {
              const cols = $createGenericHTMLNode('div', 'mdxJsxFlowElement', [
                $htmlAttr('class', 'ln-columns'),
              ]);
              const left = $createGenericHTMLNode('div', 'mdxJsxFlowElement', [
                $htmlAttr('class', 'ln-col'),
              ]);
              const right = $createGenericHTMLNode('div', 'mdxJsxFlowElement', [
                $htmlAttr('class', 'ln-col'),
              ]);
              const lp = $createParagraphNode();
              lp.append($createTextNode(text || '左栏'));
              left.append(lp);
              const rp = $createParagraphNode();
              rp.append($createTextNode('右栏'));
              right.append(rp);
              cols.append(left);
              cols.append(right);
              replacement = cols;
            } else {
              return;
            }

            $replaceHandleBlock(block, replacement);
            trackedBlockKeyRef.current = replacement.getKey();
            if ($isElementNode(replacement)) {
              replacement.selectEnd();
            } else {
              const selectable = replacement as unknown as { select?: () => void };
              selectable.select?.();
            }
          },
          { discrete: true },
        );
        ed.focus();
        requestAnimationFrame(() => syncTrackedBlockFromSelection());
      },
      applyList: (kind) => {
        const bridge = bridgeRef.current;
        if (!bridge) return;
        if (kind === 'quote') {
          bridge.convertSelectionToNode(() => $createQuoteNode());
        } else if (kind === 'bullet') {
          bridge.applyListType('bullet');
        } else if (kind === 'ordered') {
          bridge.applyListType('number');
        } else if (kind === 'task') {
          bridge.applyListType('check');
        } else {
          bridge.applyListType('');
        }
        editorRef.current?.focus();
      },
      wrapSelectionHtml: (wrapper, placeholder) => {
        const ed = editorRef.current;
        const bridge = bridgeRef.current;
        const lexical = bridge?.activeEditor;
        if (!ed || !bridge) return;

        // Detect <tag class="..."> wrappers so a second click can unwrap (toggle off).
        const probe = wrapper('__LN_TOGGLE__');
        const probeMatch = probe.match(/^<(span|mark|div|u) class="([^"]+)">__LN_TOGGLE__<\/\1>$/);
        if (probeMatch && lexical) {
          const tag = probeMatch[1];
          const className = probeMatch[2];
          let unwrapped = false;
          lexical.update(() => {
            unwrapped = $unwrapMatchingInlineWrap(tag, className);
          });
          if (unwrapped) {
            ed.focus();
            return;
          }
        }

        const selected = ed.getSelectionMarkdown();
        if (selected && probeMatch) {
          const tag = probeMatch[1];
          const className = probeMatch[2];
          const open = '<' + tag + ' class="' + className + '">';
          const close = '</' + tag + '>';
          if (selected.startsWith(open) && selected.endsWith(close)) {
            bridge.insertMarkdown(selected.slice(open.length, selected.length - close.length));
            ed.focus();
            return;
          }
        }

        const inner = selected || placeholder;
        bridge.insertMarkdown(wrapper(inner));
        ed.focus();
      },
      insertDivider: () => {
        bridgeRef.current?.insertThematicBreak();
        editorRef.current?.focus();
      },
      insertCodeBlock: () => {
        bridgeRef.current?.insertCodeBlock({ language: '', code: '' });
        editorRef.current?.focus();
      },
      indent: () => {
        bridgeRef.current?.activeEditor?.dispatchCommand(INDENT_CONTENT_COMMAND, undefined);
        editorRef.current?.focus();
      },
      outdent: () => {
        bridgeRef.current?.activeEditor?.dispatchCommand(OUTDENT_CONTENT_COMMAND, undefined);
        editorRef.current?.focus();
      },
      undo: () => {
        bridgeRef.current?.activeEditor?.dispatchCommand(UNDO_COMMAND, undefined);
      },
      redo: () => {
        bridgeRef.current?.activeEditor?.dispatchCommand(REDO_COMMAND, undefined);
      },
      getScrollElement: () => getScrollParent(),
      selectCurrentBlock: () => {
        const editor = bridgeRef.current?.activeEditor;
        if (!editor) return false;
        const key = trackedBlockKeyRef.current;
        if (key) return selectBlockByKey(editor, key);
        return runOnCurrentBlock((block) => {
          const size = block.getChildrenSize();
          if (size > 0) block.select(0, size);
          else block.selectEnd();
          trackedBlockKeyRef.current = block.getKey();
        });
      },
      deleteCurrentBlock: () => {
        const editor = bridgeRef.current?.activeEditor;
        if (!editor) return false;
        let ok = false;
        editor.update(() => {
          let block: ElementNode | null = null;
          const tracked = trackedBlockKeyRef.current;
          if (tracked) {
            const dom = editor.getElementByKey(tracked);
            if (dom) {
              const lexicalNode = $getNearestNodeFromDOMNode(dom);
              if (lexicalNode) {
                block = $getHandleBlock(lexicalNode) || ($isElementNode(lexicalNode) ? lexicalNode : null);
              }
            }
          }
          if (!block) {
            const selection = $getSelection();
            if ($isRangeSelection(selection)) {
              block = $getHandleBlock(selection.anchor.getNode());
            }
          }
          if (!block) return;

          const parent = block.getParent();
          const next = block.getNextSibling();
          const prev = block.getPreviousSibling();
          block.remove();

          // If we removed the last list item, clean up empty list.
          if (parent && $isListNode(parent) && parent.getChildrenSize() === 0) {
            const listNext = parent.getNextSibling();
            const listPrev = parent.getPreviousSibling();
            parent.remove();
            if ($isElementNode(listNext)) {
              listNext.selectStart();
            } else if ($isElementNode(listPrev)) {
              listPrev.selectEnd();
            } else {
              const p = $createParagraphNode();
              $getRoot().append(p);
              p.selectEnd();
            }
          } else if ($isElementNode(next)) {
            next.selectStart();
          } else if ($isElementNode(prev)) {
            prev.selectEnd();
          } else {
            const root = $getRoot();
            if (root.getChildrenSize() === 0) {
              const p = $createParagraphNode();
              root.append(p);
              p.selectEnd();
            }
          }
          trackedBlockKeyRef.current = null;
          ok = true;
        });
        requestAnimationFrame(() => syncTrackedBlockFromSelection());
        return ok;
      },
      getCurrentBlockMarkdown: () => {
        const editor = bridgeRef.current?.activeEditor;
        const ed = editorRef.current;
        if (!editor || !ed) return '';
        const key = trackedBlockKeyRef.current;
        if (key) {
          selectBlockByKey(editor, key);
        } else {
          runOnCurrentBlock((block) => {
            const size = block.getChildrenSize();
            if (size > 0) block.select(0, size);
            else block.selectEnd();
            trackedBlockKeyRef.current = block.getKey();
          });
        }
        return ed.getSelectionMarkdown() || '';
      },
      insertParagraphBelow: () => {
        const ok = runOnCurrentBlock((block) => {
          const p = $createParagraphNode();
          block.insertAfter(p);
          p.selectEnd();
          trackedBlockKeyRef.current = p.getKey();
        });
        requestAnimationFrame(() => syncTrackedBlockFromSelection());
        return ok;
      },
      refreshBlockGeometry: () => {
        const editor = bridgeRef.current?.activeEditor;
        if (!editor) {
          onBlockGeometryChangeRef.current?.(null);
          return;
        }
        emitGeometryForKey(editor, trackedBlockKeyRef.current);
      },
    }),
    [emitGeometryForKey, getScrollParent, runOnCurrentBlock, selectBlockByKey, syncTrackedBlockFromSelection],
  );


  // Enter / new paragraph: start plain — do not inherit bold/color/highlight/etc.
  useEffect(() => {
    let unregister: (() => void) | undefined;
    let tries = 0;
    const attach = () => {
      const editor = bridgeRef.current?.activeEditor;
      if (!editor) {
        if (tries++ < 40) {
          window.setTimeout(attach, 50);
        }
        return;
      }
      unregister = editor.registerCommand(
        INSERT_PARAGRAPH_COMMAND,
        () => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return false;
          // Clear pending caret formats before/while splitting.
          selection.setFormat(0);
          selection.setStyle('');
          const newBlock = selection.insertParagraph();
          if (newBlock && $isElementNode(newBlock)) {
            newBlock.setTextFormat(0);
            newBlock.setTextStyle('');
            $plainifyElement(newBlock);
            $cleanAndMergeTextTree(newBlock);
          }
          const anchorBlock = $getHandleBlock(selection.anchor.getNode());
          if (anchorBlock) $cleanAndMergeTextTree(anchorBlock);
          const after = $getSelection();
          if ($isRangeSelection(after)) {
            after.setFormat(0);
            after.setStyle('');
          }
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      );
    };
    attach();
    return () => unregister?.();
  }, []);

  // Selection + update listener for caret block tracking
  useEffect(() => {
    let unregister: (() => void) | undefined;
    let tries = 0;
    const attach = () => {
      const editor = bridgeRef.current?.activeEditor;
      if (!editor) {
        if (tries++ < 40) {
          window.setTimeout(attach, 50);
        }
        return;
      }
      unregister = editor.registerUpdateListener(() => {
        syncTrackedBlockFromSelection();
      });
      syncTrackedBlockFromSelection();
    };
    attach();
    return () => unregister?.();
  }, [syncTrackedBlockFromSelection]);

  // Hover: track block under pointer so the handle follows the hovered block
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const onMove = (event: MouseEvent) => {
      if (lockBlockTracking) return;
      const editor = bridgeRef.current?.activeEditor;
      const editable = getContentEditable();
      if (!editor || !editable) return;
      const target = event.target as HTMLElement | null;
      if (!target || !editable.contains(target)) return;

      let el: HTMLElement | null = target;
      const li = target.closest('li');
      if (li && editable.contains(li)) {
        el = li as HTMLElement;
      } else {
        while (el && el !== editable && el.parentElement !== editable) {
          el = el.parentElement;
        }
      }
      if (!el || el === editable) return;

      let key: string | null = null;
      editor.getEditorState().read(() => {
        const lexicalNode = $getNearestNodeFromDOMNode(el!);
        if (!lexicalNode) return;
        const block = $getHandleBlock(lexicalNode) || ($isElementNode(lexicalNode) ? lexicalNode : null);
        if (!block) return;
        key = block.getKey();
      });
      if (!key) return;
      trackedBlockKeyRef.current = key;
      emitGeometryForKey(editor, key);
    };

    root.addEventListener('mousemove', onMove);
    return () => root.removeEventListener('mousemove', onMove);
  }, [emitGeometryForKey, getContentEditable, lockBlockTracking]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const scroller = getScrollParent();
    if (!scroller) return;
    const handler = () => {
      onScroll?.();
      const editor = bridgeRef.current?.activeEditor;
      if (editor) emitGeometryForKey(editor, trackedBlockKeyRef.current);
    };
    scroller.addEventListener('scroll', handler, { passive: true });
    window.addEventListener('resize', handler);
    return () => {
      scroller.removeEventListener('scroll', handler);
      window.removeEventListener('resize', handler);
    };
  }, [emitGeometryForKey, getScrollParent, onScroll]);

  useEffect(() => {
    if (markdown === lastEmittedRef.current) return;
    lastEmittedRef.current = markdown;
    editorRef.current?.setMarkdown(markdown);
  }, [markdown]);

  const rootClass = ['ln-wysiwyg-root', 'min-h-0', 'min-w-0', 'flex-1', 'overflow-auto', className ?? '']
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={rootRef} className={rootClass} style={{ fontSize }}>
      <MDXEditor
        ref={editorRef}
        markdown={markdown}
        onChange={(value, initialMarkdownNormalize) => {
          lastEmittedRef.current = value;
          onChange(value, { initialNormalize: initialMarkdownNormalize });
        }}
        plugins={plugins}
        contentEditableClassName="ln-wysiwyg-content markdown-preview outline-none px-4 py-4"
        placeholder={placeholder}
        className="ln-mdx-editor border-0"
        suppressHtmlProcessing={false}
      />
    </div>
  );
});
