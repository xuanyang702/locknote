import { useEffect, useRef, useState } from 'react';
import {
  useCodeBlockEditorContext,
  useTranslation,
  codeBlockLanguages$,
  codeMirrorExtensions$,
  codeMirrorAutoLoadLanguageSupport$,
  readOnly$,
  iconComponentFor$,
  Select,
  type CodeBlockEditorProps,
} from '@mdxeditor/editor';
import { useCellValues } from '@mdxeditor/gurx';
import { languages } from '@codemirror/language-data';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { basicLight } from 'cm6-theme-basic-light';
import { basicSetup } from 'codemirror';
import { $setSelection } from 'lexical';
import { formatCodeBlock } from '../codeBlockFormat';
import { codeBlockPairExtensions } from '../codeBlockPairs';

const EMPTY_VALUE = '__EMPTY_VALUE__';

function stopPropagationHandler(ev: KeyboardEvent) {
  ev.stopPropagation();
}

export function LockNoteCodeBlockEditor({ language, nodeKey, code, focusEmitter }: CodeBlockEditorProps) {
  const t = useTranslation();
  const { parentEditor, lexicalNode, setCode } = useCodeBlockEditorContext();
  const [readOnly, codeMirrorExtensions, autoLoadLanguageSupport, iconComponentFor, codeBlockLanguages] =
    useCellValues(
      readOnly$,
      codeMirrorExtensions$,
      codeMirrorAutoLoadLanguageSupport$,
      iconComponentFor$,
      codeBlockLanguages$,
    );

  const editorViewRef = useRef<EditorView | null>(null);
  const elRef = useRef<HTMLDivElement | null>(null);
  const setCodeRef = useRef(setCode);
  setCodeRef.current = setCode;
  const [formatMessage, setFormatMessage] = useState<string | null>(null);

  useEffect(() => {
    focusEmitter.subscribe(() => {
      editorViewRef.current?.focus();
    });
  }, [focusEmitter]);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    let cancelled = false;

    void (async () => {
      const extensions = [
        ...codeMirrorExtensions,
        ...codeBlockPairExtensions(),
        basicSetup,
        basicLight,
        lineNumbers(),
        keymap.of([indentWithTab]),
        EditorView.lineWrapping,
        // Only sync doc text; selection-only updates must not dirty Lexical (avoids re-renders).
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            setCodeRef.current(update.state.doc.toString());
          }
        }),
        EditorView.domEventHandlers({
          focus: () => {
            parentEditor.update(() => {
              $setSelection(null);
            });
          },
        }),
      ];

      if (readOnly) {
        extensions.push(EditorState.readOnly.of(true));
      }

      if (language !== '' && autoLoadLanguageSupport) {
        const languageData = languages.find((l) => {
          return l.name === language || l.alias.includes(language) || l.extensions.includes(language);
        });
        if (languageData) {
          try {
            const languageSupport = await languageData.load();
            if (!cancelled) extensions.push(languageSupport.extension);
          } catch {
            console.warn('failed to load language support for', language);
          }
        }
      }

      if (cancelled || !elRef.current) return;
      el.innerHTML = '';
      editorViewRef.current = new EditorView({
        parent: el,
        state: EditorState.create({ doc: code, extensions }),
      });
      el.addEventListener('keydown', stopPropagationHandler);
    })();

    return () => {
      cancelled = true;
      editorViewRef.current?.destroy();
      editorViewRef.current = null;
      el.removeEventListener('keydown', stopPropagationHandler);
    };
    // Spread extensions like upstream CodeMirrorEditor: RealmWithPlugins calls
    // plugin.update every render and codeMirrorPlugin pubs a fresh [] each time.
    // Depending on the array identity would destroy/recreate the EditorView on
    // every click/focus (selection jump to doc start). Spreading an empty list
    // keeps deps stable; non-empty lists still track individual extension refs.
    // parentEditor / autoLoadLanguageSupport are referentially stable booleans/objects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly, language, autoLoadLanguageSupport, parentEditor, ...codeMirrorExtensions]);

  const handleFormat = () => {
    const view = editorViewRef.current;
    if (!view || readOnly) return;
    const current = view.state.doc.toString();
    const result = formatCodeBlock(language, current);
    if (!result.ok) {
      if (result.reason === 'unsupported') {
        setFormatMessage(t('codeblock.formatUnsupported', '无法格式化该语言'));
      } else if (result.reason === 'parse_error') {
        setFormatMessage(t('codeblock.formatFailed', '格式化失败，已保留原文'));
      } else {
        setFormatMessage(null);
      }
      window.setTimeout(() => setFormatMessage(null), 2500);
      return;
    }
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: result.code },
    });
    setCode(result.code);
    setFormatMessage(null);
  };

  return (
    <div className="ln-codeblock my-3 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-2 py-1.5">
        <Select
          disabled={readOnly}
          value={language}
          onChange={(language2) => {
            parentEditor.update(() => {
              lexicalNode.setLanguage(language2 === EMPTY_VALUE ? '' : language2);
              setTimeout(() => {
                parentEditor.update(() => {
                  lexicalNode.getLatest().select();
                });
              });
            });
          }}
          triggerTitle={t('codeBlock.selectLanguage', 'Select code block language')}
          placeholder={t('codeBlock.inlineLanguage', 'Language')}
          items={Object.entries(codeBlockLanguages).map(([value, label]) => ({
            value: value ? value : EMPTY_VALUE,
            label,
          }))}
        />
        <button
          type="button"
          disabled={readOnly}
          className="rounded-md border border-gray-200 bg-white px-2 py-1 text-xs text-gray-700 hover:border-accent hover:text-accent disabled:opacity-50"
          title={t('codeblock.format', 'Format code')}
          onClick={(e) => {
            e.preventDefault();
            handleFormat();
          }}
        >
          {t('codeblock.format', '格式化')}
        </button>
        <button
          type="button"
          disabled={readOnly}
          className="ml-auto rounded-md p-1 text-gray-500 hover:bg-gray-100 hover:text-red-600 disabled:opacity-50"
          title={t('codeblock.delete', 'Delete code block')}
          onClick={(e) => {
            e.preventDefault();
            parentEditor.update(() => {
              lexicalNode.remove();
            });
          }}
        >
          {iconComponentFor("delete_small")}
        </button>
      </div>
      {formatMessage && (
        <div className="border-b border-amber-100 bg-amber-50 px-3 py-1 text-xs text-amber-800">{formatMessage}</div>
      )}
      <div ref={elRef} className="ln-codeblock-cm min-h-[4rem] bg-white text-sm" data-node-key={nodeKey} />
    </div>
  );
}

export default LockNoteCodeBlockEditor;
