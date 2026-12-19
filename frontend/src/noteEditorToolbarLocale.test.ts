import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { zhCN } from './i18n/locales/zh-CN.ts';
import { zhTW } from './i18n/locales/zh-TW.ts';
import { enUS } from './i18n/locales/en-US.ts';

const keys = [
  'heading1', 'heading2', 'heading3', 'heading4', 'heading5', 'heading6',
  'body', 'bold', 'italic', 'strikethrough', 'underline', 'unorderedList', 'orderedList',
  'quote', 'inlineCode', 'codeBlock', 'link', 'image', 'taskList', 'divider',
  'undo', 'redo', 'insert', 'indent', 'outdent', 'textColor', 'highlight', 'align',
  'highlightBlock', 'collapseBlock', 'columns',
] as const;
const source = readFileSync('src/components/NoteEditor.tsx', 'utf8');
const toolbarSource = readFileSync('src/components/NoteMarkdownToolbar.tsx', 'utf8');

test('note editor wires the rich markdown toolbar component', () => {
  assert.equal(source.includes('NoteMarkdownToolbar'), true);
  assert.equal(source.includes('labels={toolbarLabels}'), true);
  assert.equal(toolbarSource.includes('aria-label={title}'), true);
});

test('markdown toolbar labels are translated in all three languages', () => {
  for (const key of keys) {
    assert.equal(typeof zhCN.editor.markdownToolbar[key], 'string');
    assert.equal(typeof zhTW.editor.markdownToolbar[key], 'string');
    assert.equal(typeof enUS.editor.markdownToolbar[key], 'string');
  }
  assert.equal(zhCN.editor.markdownToolbar.body, '正文');
  assert.equal(zhCN.editor.blockMenu.convert, '转化为');
  assert.equal(enUS.editor.blockMenu.convert, 'Turn into');
});
