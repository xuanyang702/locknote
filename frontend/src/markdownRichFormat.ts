/**
 * Markdown / limited-HTML helpers for LockNote's Yuque-style notes toolbar.
 * Storage stays Markdown + a small set of class-based HTML tags (no scripts, no inline style).
 */

export type BlockKind =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'bullet'
  | 'ordered'
  | 'task'
  | 'quote'
  | 'code'
  | 'highlight'
  | 'collapse'
  | 'columns';

export const TEXT_COLORS = [
  { id: 'default', className: '' },
  { id: 'gray', className: 'ln-color-gray' },
  { id: 'red', className: 'ln-color-red' },
  { id: 'orange', className: 'ln-color-orange' },
  { id: 'yellow', className: 'ln-color-yellow' },
  { id: 'green', className: 'ln-color-green' },
  { id: 'blue', className: 'ln-color-blue' },
  { id: 'purple', className: 'ln-color-purple' },
] as const;

export const HIGHLIGHT_COLORS = [
  { id: 'none', className: '' },
  { id: 'yellow', className: 'ln-bg-yellow' },
  { id: 'green', className: 'ln-bg-green' },
  { id: 'blue', className: 'ln-bg-blue' },
  { id: 'pink', className: 'ln-bg-pink' },
  { id: 'purple', className: 'ln-bg-purple' },
  { id: 'gray', className: 'ln-bg-gray' },
] as const;

export const FONT_SIZES = [12, 13, 14, 15, 16, 19, 22, 24, 29, 32] as const;

export const ALIGNMENTS = [
  { id: 'left', className: 'ln-align-left' },
  { id: 'center', className: 'ln-align-center' },
  { id: 'right', className: 'ln-align-right' },
  { id: 'justify', className: 'ln-align-justify' },
] as const;

const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const BULLET_RE = /^(\s*)([-*+])\s+(.*)$/;
const ORDERED_RE = /^(\s*)(\d+)\.\s+(.*)$/;
const TASK_RE = /^(\s*)([-*+])\s+\[([ xX])\]\s+(.*)$/;
const QUOTE_RE = /^(\s*)>\s?(.*)$/;

export function stripBlockPrefix(line: string): string {
  const task = line.match(TASK_RE);
  if (task) return task[4];
  const heading = line.match(HEADING_RE);
  if (heading) return heading[2];
  const quote = line.match(QUOTE_RE);
  if (quote) return quote[2];
  const bullet = line.match(BULLET_RE);
  if (bullet) return bullet[3];
  const ordered = line.match(ORDERED_RE);
  if (ordered) return ordered[3];
  return line;
}

export function detectBlockKind(line: string): BlockKind {
  const trimmed = line.trim();
  if (trimmed.startsWith('```')) return 'code';
  if (trimmed.startsWith('<div class="ln-callout')) return 'highlight';
  if (trimmed.startsWith('<details')) return 'collapse';
  if (trimmed.startsWith('<div class="ln-columns"')) return 'columns';
  const heading = line.match(HEADING_RE);
  if (heading) {
    return ('h' + String(heading[1].length)) as BlockKind;
  }
  if (TASK_RE.test(line)) return 'task';
  if (BULLET_RE.test(line)) return 'bullet';
  if (ORDERED_RE.test(line)) return 'ordered';
  if (QUOTE_RE.test(line)) return 'quote';
  return 'paragraph';
}

export function convertLinesToBlock(lines: string[], kind: BlockKind): string {
  const bodyLines = lines.map(stripBlockPrefix);
  const body = bodyLines.join('\n');
  const first = bodyLines[0] ?? '';

  switch (kind) {
    case 'paragraph':
      return body;
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const level = Number(kind.slice(1));
      return bodyLines.map((line) => (line.trim() ? '#'.repeat(level) + ' ' + line : line)).join('\n');
    }
    case 'bullet':
      return bodyLines.map((line) => (line.trim() ? '- ' + line : line)).join('\n');
    case 'ordered':
      return bodyLines
        .map((line, index) => (line.trim() ? String(index + 1) + '. ' + line : line))
        .join('\n');
    case 'task':
      return bodyLines.map((line) => (line.trim() ? '- [ ] ' + line : line)).join('\n');
    case 'quote':
      return bodyLines.map((line) => '> ' + line).join('\n');
    case 'code':
      return '```\n' + body + '\n```';
    case 'highlight':
      return '<div class="ln-callout ln-callout-yellow">\n\n' + (body || '高亮内容') + '\n\n</div>';
    case 'collapse':
      return (
        '<details class="ln-collapse">\n<summary>' +
        (first || '折叠标题') +
        '</summary>\n\n' +
        (bodyLines.slice(1).join('\n') || '折叠内容') +
        '\n\n</details>'
      );
    case 'columns':
      return (
        '<div class="ln-columns">\n<div class="ln-col">\n\n' +
        (body || '左栏') +
        '\n\n</div>\n<div class="ln-col">\n\n右栏\n\n</div>\n</div>'
      );
    default:
      return body;
  }
}

export function wrapWithClass(text: string, className: string, tag: 'span' | 'mark' | 'div' = 'span'): string {
  if (!className) return text;
  return '<' + tag + ' class="' + className + '">' + text + '</' + tag + '>';
}

export function wrapUnderline(text: string): string {
  return '<u>' + text + '</u>';
}

export function wrapStrike(text: string): string {
  return '~~' + text + '~~';
}

export function wrapFontSize(text: string, size: number): string {
  return wrapWithClass(text, 'ln-fs-' + String(size));
}

export function wrapAlignment(block: string, alignClass: string): string {
  if (!alignClass) return block;
  return '<div class="' + alignClass + '">\n\n' + block + '\n\n</div>';
}

export function insertDividerMarkdown(): string {
  return '\n\n---\n\n';
}

export function getSelectedLineRange(value: string, start: number, end: number) {
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  let lineEnd = value.indexOf('\n', end);
  if (lineEnd === -1) lineEnd = value.length;
  return { lineStart, lineEnd };
}

export function lineIndexAt(value: string, offset: number): number {
  let line = 0;
  for (let i = 0; i < offset && i < value.length; i += 1) {
    if (value[i] === '\n') line += 1;
  }
  return line;
}

export function deleteSelectedLines(value: string, start: number, end: number) {
  const { lineStart, lineEnd } = getSelectedLineRange(value, start, end);
  let removeEnd = lineEnd;
  if (removeEnd < value.length && value[removeEnd] === '\n') {
    removeEnd += 1;
    return {
      nextValue: value.slice(0, lineStart) + value.slice(removeEnd),
      cursor: lineStart,
    };
  }
  if (lineStart > 0) {
    return {
      nextValue: value.slice(0, lineStart - 1) + value.slice(removeEnd),
      cursor: Math.max(0, lineStart - 1),
    };
  }
  return {
    nextValue: value.slice(0, lineStart) + value.slice(removeEnd),
    cursor: lineStart,
  };
}

export function insertLineBelow(value: string, start: number, end: number, text = '') {
  const { lineEnd } = getSelectedLineRange(value, start, end);
  const insertion = '\n' + text;
  const nextValue = value.slice(0, lineEnd) + insertion + value.slice(lineEnd);
  const cursor = lineEnd + 1 + text.length;
  return { nextValue, cursor };
}


/** If text is exactly wrapped by <tag class="className">...</tag>, return inner text; else null. */
export function unwrapClassWrap(text: string, className: string, tag: 'span' | 'mark' | 'div' | 'u' = 'span'): string | null {
  if (!text || !className) return null;
  const open = '<' + tag + ' class="' + className + '">';
  const close = '</' + tag + '>';
  if (text.startsWith(open) && text.endsWith(close)) {
    return text.slice(open.length, text.length - close.length);
  }
  return null;
}

/** Strip a matching class wrap when present; otherwise apply wrapWithClass (toggle). */
export function toggleClassWrap(text: string, className: string, tag: 'span' | 'mark' | 'div' = 'span'): string {
  if (!className) return text;
  const unwrapped = unwrapClassWrap(text, className, tag);
  if (unwrapped !== null) return unwrapped;
  return wrapWithClass(text, className, tag);
}

/** Remove any wrap whose class starts with prefix (e.g. ln-bg-, ln-color-, ln-fs-). */
export function clearClassWrap(text: string, prefix: string, tag: 'span' | 'mark' | 'div' = 'span'): string {
  const re = new RegExp('^<' + tag + ' class="(' + prefix + '[^"]+)">' + '([\\s\\S]*)' + '</' + tag + '>$');
  const match = text.match(re);
  if (match) return match[2];
  return text;
}
