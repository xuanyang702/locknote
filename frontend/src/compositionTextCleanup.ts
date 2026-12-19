/**
 * WebKit / Wails uses Lexical COMPOSITION_SUFFIX = NBSP during CJK IME.
 * Those NBSPs sometimes stick between characters and show up as gaps,
 * especially after bold/italic toggles. Strip them safely.
 */

const CJK_CHAR = /[\u3400-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/;
const GAP_CHARS = /[\u00A0\u200B\uFEFF]/;

/** Remove NBSP / ZWSP stuck between CJK (or CJK-adjacent) characters. */
export function stripCompositionGaps(text: string): string {
  if (!text) return text;
  let next = text.replace(/\u200B|\uFEFF/g, "");
  const between = new RegExp(
    '(' + CJK_CHAR.source + ')(?:' + GAP_CHARS.source + ')+(' + CJK_CHAR.source + ')',
    'g',
  );
  let prev = "";
  while (prev !== next) {
    prev = next;
    next = next.replace(between, '$1$2');
  }
  if (next === '\u00A0' || next === '\u200B') return '';
  return next;
}

export function textHasCompositionGaps(text: string): boolean {
  return stripCompositionGaps(text) !== text;
}
