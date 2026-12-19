import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const editorSource = readFileSync('src/components/NoteEditor.tsx', 'utf8');
const mainLayoutSource = readFileSync('src/components/MainLayout.tsx', 'utf8');
const zhCNSource = readFileSync('src/i18n/locales/zh-CN.ts', 'utf8');
const zhTWSource = readFileSync('src/i18n/locales/zh-TW.ts', 'utf8');
const enUSSource = readFileSync('src/i18n/locales/en-US.ts', 'utf8');

test('note editor shows a localized body character count before zoom controls', () => {
  assert.equal(/const bodyCharacterCount = content\.trim\(\)\.length/.test(editorSource), true);
  assert.equal(/formatMessage\(t\.editor\.wordCount, \{ count: bodyCharacterCount \}\)/.test(editorSource), true);

  const toolbarStart = editorSource.indexOf('{isSaving &&');
  const zoomOutStart = editorSource.indexOf('onClick={handleZoomOut}', toolbarStart);
  const beforeZoomOutSource = editorSource.slice(toolbarStart, zoomOutStart);
  assert.equal(beforeZoomOutSource.includes('t.editor.wordCount'), true);
  assert.equal(beforeZoomOutSource.includes('handleZoomOut'), false);
});

test('word count labels are localized for Chinese and English', () => {
  assert.equal(/wordCount:\s*'\{count\} 字'/.test(zhCNSource), true);
  assert.equal(/wordCount:\s*'\{count\} 字'/.test(zhTWSource), true);
  assert.equal(/wordCount:\s*'Words \{count\}'/.test(enUSSource), true);
});

test('note editor block handle follows rendered WYSIWYG block geometry', () => {
  assert.equal(editorSource.includes('onBlockGeometryChange'), true);
  assert.equal(editorSource.includes('activeBlockGeometry'), true);
  assert.equal(editorSource.includes('deleteCurrentBlock'), true);
  assert.equal(editorSource.includes('getCurrentBlockMarkdown'), true);
  assert.equal(editorSource.includes('insertParagraphBelow'), true);
  // Source-line fixed-height gutter must not drive the block handle anymore.
  assert.equal(/editorLineNumbers\.map/.test(editorSource), false);
  assert.equal(/LINE_NUMBERS_STORAGE_KEY/.test(editorSource), false);
  assert.equal(/showLineNumbers/.test(editorSource), false);
  const wysiwyg = readFileSync('src/components/NoteWysiwygEditor.tsx', 'utf8');
  assert.equal(wysiwyg.includes(".cm-line"), true);
  assert.equal(wysiwyg.includes('firstLine'), true);
});

test('split editor uses an explicit two column workspace that can shrink', () => {
  assert.equal(/variant === 'modal' \? 'flex h-full min-h-0 min-w-0' : 'flex-1 flex min-h-0 min-w-0 overflow-hidden'/.test(editorSource), true);
  assert.equal(/<main className="min-w-0 flex-1 flex flex-col overflow-hidden">/.test(mainLayoutSource), true);
  assert.equal(/<div className="min-w-0 flex-1 flex overflow-hidden">/.test(mainLayoutSource), true);
  assert.equal(/<div className="flex min-w-0 flex-1 overflow-hidden">/.test(mainLayoutSource), true);
  assert.equal(/style=\{\{\s*gridTemplateColumns: editorMode === 'split' \? 'minmax\(0, 1fr\) minmax\(0, 1fr\)' : undefined,\s*\}\}/.test(editorSource), true);
  assert.equal(/data-editor-pane="markdown"/.test(editorSource), true);
  assert.equal(/data-editor-pane="preview"/.test(editorSource), true);
  assert.equal(/editorMode === 'split' \? 'min-w-0 border-r border-gray-100' : 'min-w-0 flex-1'/.test(editorSource), true);
  assert.equal(editorSource.includes('<NoteWysiwygEditor'), true);
  assert.equal(editorSource.includes('data-editor-pane="markdown"'), true);
});

test('markdown toolbar no longer exposes a dead source line-number toggle', () => {
  assert.equal(editorSource.includes('<NoteMarkdownToolbar'), true);
  assert.equal(editorSource.includes('onToggleLineNumbers'), false);
  const toolbarComponent = readFileSync('src/components/NoteMarkdownToolbar.tsx', 'utf8');
  assert.equal(toolbarComponent.includes('onToggleLineNumbers'), false);
  assert.equal(toolbarComponent.includes('showLineNumbers'), false);
});

test('note editor limits long titles and scales the title font by length', () => {
  assert.equal(/const MAX_TITLE_LENGTH = 80;/.test(editorSource), true);
  assert.equal(/const getLimitedTitle = \(value: string\) => value\.slice\(0, MAX_TITLE_LENGTH\);/.test(editorSource), true);
  assert.equal(/const getTitleFontSize = \(titleLength: number, scale: number\) => \{/.test(editorSource), true);
  assert.equal(/if \(titleLength > 60\) return `\$\{1\.25 \* scale\}rem`;/.test(editorSource), true);
  assert.equal(/if \(titleLength > 40\) return `\$\{1\.5 \* scale\}rem`;/.test(editorSource), true);
  assert.equal(/if \(titleLength > 20\) return `\$\{1\.75 \* scale\}rem`;/.test(editorSource), true);
  assert.equal(/return `\$\{2 \* scale\}rem`;/.test(editorSource), true);
  assert.equal(/const handleTitleChange = \(value: string\) => \{\s*const nextTitle = getLimitedTitle\(value\);/.test(editorSource), true);
  assert.equal(/if \(nextTitle === title\) return;[\s\S]*pushUndoSnapshot\(\);[\s\S]*setTitle\(nextTitle\);/.test(editorSource), true);
  assert.equal(/onChange=\{\(e\) => handleTitleChange\(e\.target\.value\)\}/.test(editorSource), true);
});

test('editor undo shortcut falls back to native undo when no internal snapshot is available', () => {
  const shortcutStart = editorSource.indexOf('const handleEditorUndoShortcut = ');
  const shortcutEnd = editorSource.indexOf('const handleTitleKeyDown', shortcutStart);
  const shortcutSource = editorSource.slice(shortcutStart, shortcutEnd);
  const undoBranchStart = shortcutSource.indexOf("key === 'z' && !event.shiftKey");
  const undoBranch = shortcutSource.slice(undoBranchStart);

  assert.equal(/const didUndo = undoLastEdit\(event\.currentTarget\);/.test(undoBranch), true);
  assert.equal(/if \(!didUndo\) return false;/.test(undoBranch), true);
  assert.equal(
    undoBranch.indexOf('undoLastEdit(event.currentTarget)') < undoBranch.indexOf('event.preventDefault()'),
    true,
  );
  assert.equal(undoBranch.includes('return undoLastEdit(event.currentTarget);'), false);
});

test('history versions open in a right drawer with a scrollable list', () => {
  assert.equal(/className="fixed inset-0 z-50 flex justify-end bg-black\/40"/.test(editorSource), true);
  assert.equal(/className="flex h-full w-full max-w-\[420px\] flex-col bg-white shadow-2xl"/.test(editorSource), true);
  assert.equal(/className="min-h-0 flex-1 overflow-y-scroll"/.test(editorSource), true);
  assert.equal(/className="divide-y divide-gray-100"/.test(editorSource), true);
  assert.equal(/className="p-4 transition-colors hover:bg-gray-50"/.test(editorSource), true);
  assert.equal(/className="min-w-0 flex-1"/.test(editorSource), true);
  assert.equal(/className="truncate text-sm font-medium text-gray-800"/.test(editorSource), true);
});

test('history drawer displays total count and loads visible rows in batches', () => {
  assert.equal(/const HISTORY_BATCH_SIZE = 8;/.test(editorSource), true);
  assert.equal(/const \[visibleHistoryCount, setVisibleHistoryCount\] = useState\(HISTORY_BATCH_SIZE\)/.test(editorSource), true);
  assert.equal(/const visibleHistory = history\.slice\(0, visibleHistoryCount\);/.test(editorSource), true);
  assert.equal(/const hasMoreHistory = visibleHistoryCount < history\.length;/.test(editorSource), true);
  assert.equal(/const handleHistoryScroll = \(event: ReactUIEvent<HTMLDivElement>\) => \{/.test(editorSource), true);
  assert.equal(/setVisibleHistoryCount\(\(count\) => Math\.min\(count \+ HISTORY_BATCH_SIZE, history\.length\)\)/.test(editorSource), true);
  assert.equal(/formatMessage\(t\.editor\.historyCount, \{ count: history\.length \}\)/.test(editorSource), true);
  assert.equal(/onScroll=\{handleHistoryScroll\}/.test(editorSource), true);
  assert.equal(/\{visibleHistory\.map\(\(h\) =>/.test(editorSource), true);
});

test('history drawer can preview a read-only history version', () => {
  assert.equal(/const \[previewHistory, setPreviewHistory\] = useState<notes\.Note \| null>\(null\)/.test(editorSource), true);
  assert.equal(/onClick=\{\(\) => setPreviewHistory\(h\)\}/.test(editorSource), true);
  assert.equal(/\{t\.editor\.historyPreview\}/.test(editorSource), true);
  assert.equal(/\{t\.editor\.historyBackupTime\}/.test(editorSource), true);
  assert.equal(/<PreviewMarkdown markdown=\{previewHistory\.content \|\| `\*\$\{t\.noteList\.noContent\}\*`\} fontSize=\{previewFontSize\} \/>/.test(editorSource), true);
});

test('history drawer count and preview labels are localized', () => {
  assert.equal(/historyCount:\s*'共 \{count\} 个版本'/.test(zhCNSource), true);
  assert.equal(/historyPreview:\s*'预览'/.test(zhCNSource), true);
  assert.equal(/historyBackupTime:\s*'备份时间'/.test(zhCNSource), true);
  assert.equal(/historyLoadMore:\s*'继续下拉加载更多'/.test(zhCNSource), true);
  assert.equal(/historyCount:\s*'共 \{count\} 個版本'/.test(zhTWSource), true);
  assert.equal(/historyPreview:\s*'預覽'/.test(zhTWSource), true);
  assert.equal(/historyBackupTime:\s*'備份時間'/.test(zhTWSource), true);
  assert.equal(/historyLoadMore:\s*'繼續下拉載入更多'/.test(zhTWSource), true);
  assert.equal(/historyCount:\s*'\{count\} versions'/.test(enUSSource), true);
  assert.equal(/historyPreview:\s*'Preview'/.test(enUSSource), true);
  assert.equal(/historyBackupTime:\s*'Backup time'/.test(enUSSource), true);
  assert.equal(/historyLoadMore:\s*'Scroll down to load more'/.test(enUSSource), true);
});

test('editor top-right icon buttons use localized hover names and accessible labels', () => {
  assert.equal(/title=\{formatMessage\(t\.editor\.zoomOutTooltip, \{ percent: fontPercent \}\)\}/.test(editorSource), true);
  assert.equal(/aria-label=\{formatMessage\(t\.editor\.zoomOutTooltip, \{ percent: fontPercent \}\)\}/.test(editorSource), true);
  assert.equal(/title=\{formatMessage\(t\.editor\.zoomInTooltip, \{ percent: fontPercent \}\)\}/.test(editorSource), true);
  assert.equal(/aria-label=\{formatMessage\(t\.editor\.zoomInTooltip, \{ percent: fontPercent \}\)\}/.test(editorSource), true);
  assert.equal(/title=\{showMarkdownToolbar \? t\.editor\.collapseMarkdownToolbar : t\.editor\.expandMarkdownToolbar\}/.test(editorSource), true);
  assert.equal(/aria-label=\{showMarkdownToolbar \? t\.editor\.collapseMarkdownToolbar : t\.editor\.expandMarkdownToolbar\}/.test(editorSource), true);
  assert.equal(/title=\{t\.editor\.tagsTooltip\}/.test(editorSource), true);
  assert.equal(/aria-label=\{t\.editor\.tagsTooltip\}/.test(editorSource), true);
  assert.equal(/title=\{t\.editor\.historyTooltip\}/.test(editorSource), true);
  assert.equal(/aria-label=\{t\.editor\.historyTooltip\}/.test(editorSource), true);
  assert.equal(/title=\{t\.editor\.exportTooltip\}/.test(editorSource), true);
  assert.equal(/aria-label=\{t\.editor\.exportTooltip\}/.test(editorSource), true);
});

test('editor top-right toolbar hover labels are localized', () => {
  assert.equal(/zoomOutTooltip:\s*'缩小字体（当前 \{percent\}）'/.test(zhCNSource), true);
  assert.equal(/zoomInTooltip:\s*'放大字体（当前 \{percent\}）'/.test(zhCNSource), true);
  assert.equal(/expandMarkdownToolbar:\s*'展开 Markdown 工具栏'/.test(zhCNSource), true);
  assert.equal(/collapseMarkdownToolbar:\s*'收起 Markdown 工具栏'/.test(zhCNSource), true);
  assert.equal(/tagsTooltip:\s*'标签'/.test(zhCNSource), true);
  assert.equal(/historyTooltip:\s*'历史版本'/.test(zhCNSource), true);
  assert.equal(/exportTooltip:\s*'导出'/.test(zhCNSource), true);

  assert.equal(/zoomOutTooltip:\s*'縮小字體（目前 \{percent\}）'/.test(zhTWSource), true);
  assert.equal(/zoomInTooltip:\s*'放大字體（目前 \{percent\}）'/.test(zhTWSource), true);
  assert.equal(/expandMarkdownToolbar:\s*'展開 Markdown 工具列'/.test(zhTWSource), true);
  assert.equal(/collapseMarkdownToolbar:\s*'收起 Markdown 工具列'/.test(zhTWSource), true);
  assert.equal(/tagsTooltip:\s*'標籤'/.test(zhTWSource), true);
  assert.equal(/historyTooltip:\s*'歷史版本'/.test(zhTWSource), true);
  assert.equal(/exportTooltip:\s*'匯出'/.test(zhTWSource), true);

  assert.equal(/zoomOutTooltip:\s*'Decrease font size \(current \{percent\}\)'/.test(enUSSource), true);
  assert.equal(/zoomInTooltip:\s*'Increase font size \(current \{percent\}\)'/.test(enUSSource), true);
  assert.equal(/expandMarkdownToolbar:\s*'Expand Markdown toolbar'/.test(enUSSource), true);
  assert.equal(/collapseMarkdownToolbar:\s*'Collapse Markdown toolbar'/.test(enUSSource), true);
  assert.equal(/tagsTooltip:\s*'Tags'/.test(enUSSource), true);
  assert.equal(/historyTooltip:\s*'Version history'/.test(enUSSource), true);
  assert.equal(/exportTooltip:\s*'Export'/.test(enUSSource), true);
});

test('split editor gives both panes a shrinkable grid row and independent scrolling', () => {
  assert.equal(/grid grid-rows-\[minmax\(0,1fr\)\]/.test(editorSource), true);
  assert.equal(/className={`flex min-h-0 flex-col \$\{editorMode === 'split'/.test(editorSource), true);
  assert.equal(/className={`flex min-h-0 flex-col overflow-hidden \$\{editorMode === 'split'/.test(editorSource), true);
  assert.equal(/className="min-h-0 flex-1 px-6 py-4 markdown-preview overflow-y-auto"/.test(editorSource), true);
});

test('wysiwyg enter starts a plain paragraph and toolbar formats toggle', () => {
  const wysiwyg = readFileSync('src/components/NoteWysiwygEditor.tsx', 'utf8');
  const toolbar = readFileSync('src/components/NoteMarkdownToolbar.tsx', 'utf8');
  const rich = readFileSync('src/markdownRichFormat.ts', 'utf8');
  assert.equal(wysiwyg.includes('INSERT_PARAGRAPH_COMMAND'), true);
  assert.equal(wysiwyg.includes('$plainifyElement'), true);
  assert.equal(wysiwyg.includes('FORMAT_TEXT_COMMAND'), true);
  assert.equal(wysiwyg.includes('$unwrapMatchingInlineWrap'), true);
  assert.equal(toolbar.includes('onMouseDown={(event) => event.preventDefault()}'), true);
  assert.equal(rich.includes('toggleClassWrap'), true);
  assert.equal(rich.includes('unwrapClassWrap'), true);
  assert.equal(rich.includes('clearClassWrap'), true);
});

test('wysiwyg cleans composition gaps on bold and ships code-block format control', () => {
  const wysiwyg = readFileSync('src/components/NoteWysiwygEditor.tsx', 'utf8');
  const codeEditor = readFileSync('src/components/LockNoteCodeBlockEditor.tsx', 'utf8');
  const cleanup = readFileSync('src/compositionTextCleanup.ts', 'utf8');
  const pairs = readFileSync('src/codeBlockPairs.ts', 'utf8');
  assert.equal(cleanup.includes('stripCompositionGaps'), true);
  assert.equal(wysiwyg.includes('stripCompositionGaps'), true);
  assert.equal(wysiwyg.includes('$cleanAndMergeTextTree'), true);
  assert.equal(wysiwyg.includes('LockNoteCodeBlockEditor'), true);
  assert.equal(codeEditor.includes('formatCodeBlock'), true);
  assert.equal(codeEditor.includes('codeBlockPairExtensions'), true);
  assert.equal(pairs.includes('htmlTagAutoClose'), true);
});

