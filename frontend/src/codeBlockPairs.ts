import { EditorView } from '@codemirror/view';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { keymap } from '@codemirror/view';
import type { Extension } from '@codemirror/state';

const VOID_TAGS = new Set([
  'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr',
]);

/**
 * When the user types ">" to finish an opening HTML/XML tag, insert the matching
 * closing tag and place the caret between them. Skips if a closer is already next.
 */
export const htmlTagAutoClose = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== '>' || from !== to) return false;
  const doc = view.state.doc;
  const line = doc.lineAt(from);
  const before = doc.sliceString(line.from, from);
  // Already a closing or self-closing tag
  if (/\/\s*$/.test(before) || /<\/[\w:-]*\s*$/.test(before)) return false;
  const open = /<([A-Za-z][\w:-]*)(?:\s[^>]*)?$/.exec(before);
  if (!open) return false;
  const tag = open[1];
  if (VOID_TAGS.has(tag.toLowerCase())) return false;
  // Do not double-insert if </tag> is already right after the caret
  const after = doc.sliceString(to, Math.min(doc.length, to + tag.length + 3));
  if (after.startsWith('</' + tag + '>')) {
    // Still insert '>' only (default) — let normal typing proceed
    return false;
  }
  const insert = '>' + '</' + tag + '>';
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + 1 },
  });
  return true;
});

/** Bracket/quote pairing + HTML/XML tag autoclose for code blocks. */
export function codeBlockPairExtensions(): Extension[] {
  return [closeBrackets(), keymap.of(closeBracketsKeymap), htmlTagAutoClose];
}
