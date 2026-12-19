/**
 * Safe auto-formatters for LockNote code blocks.
 * On failure the caller keeps the original code unchanged.
 */

export type FormatResult =
  | { ok: true; code: string }
  | { ok: false; reason: 'unsupported' | 'parse_error' | 'unchanged' };

function normalizeLang(language: string): string {
  return (language || '').trim().toLowerCase();
}

function indentLines(lines: string[], size = 2): string {
  const pad = ' '.repeat(size);
  let level = 0;
  const out: string[] = [];
  for (const raw of lines) {
    const trimmed = raw.replace(/\s+$/, "").trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    if (/^[\]\}\)]/.test(trimmed)) {
      level = Math.max(0, level - 1);
    }
    out.push(pad.repeat(level) + trimmed);
    const opens = (trimmed.match(/[\{\(\[]/g) || []).length;
    const closes = (trimmed.match(/[\}\)\]]/g) || []).length;
    level = Math.max(0, level + opens - closes);
  }
  return out.join('\n');
}

function formatJson(code: string): FormatResult {
  try {
    const parsed = JSON.parse(code);
    const formatted = JSON.stringify(parsed, null, 2);
    if (formatted.trim() === code.trim()) return { ok: false, reason: 'unchanged' };
    return { ok: true, code: formatted };
  } catch {
    return { ok: false, reason: 'parse_error' };
  }
}

export function formatMarkup(code: string): FormatResult {
  try {
    const tokens = code
      .replace(/>\s+</g, '><')
      .replace(/(>)([^<]+)/g, '$1\n$2')
      .replace(/(<[^>]+>)/g, '\n$1\n')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const voidish =
      /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;
    let level = 0;
    const pad = '  ';
    const out: string[] = [];
    for (const token of tokens) {
      const isClose = /^<\//.test(token);
      const isComment =
        /^<!--/.test(token) || /^<\?/.test(token) || /^<!DOCTYPE/i.test(token);
      const selfClosing = /\/>$/.test(token);
      const m = /^<([a-zA-Z][\w:-]*)\b/.exec(token);
      const isVoid = m ? voidish.test(m[1]) : false;
      if (isClose) level = Math.max(0, level - 1);
      out.push(pad.repeat(level) + token);
      if (!isClose && !selfClosing && !isVoid && !isComment && /^<[a-zA-Z]/.test(token)) {
        level += 1;
      }
    }
    const formatted = out.join('\n');
    if (formatted.trim() === code.trim()) return { ok: false, reason: 'unchanged' };
    return { ok: true, code: formatted };
  } catch {
    return { ok: false, reason: 'parse_error' };
  }
}

function formatCss(code: string): FormatResult {
  try {
    let s = code.replace(/\s+/g, ' ').trim();
    s = s.replace(/\s*\{\s*/g, ' {\n').replace(/\s*;\s*/g, ';\n').replace(/\s*\}\s*/g, '\n}\n');
    const formatted = indentLines(s.split('\n')).trim();
    if (formatted.trim() === code.trim()) return { ok: false, reason: 'unchanged' };
    return { ok: true, code: formatted };
  } catch {
    return { ok: false, reason: 'parse_error' };
  }
}

function formatBracedCode(code: string): FormatResult {
  try {
    let out = '';
    let inStr: '"' | "'" | '`' | null = null;
    let escape = false;
    for (let i = 0; i < code.length; i += 1) {
      const ch = code[i];
      if (inStr) {
        out += ch;
        if (escape) {
          escape = false;
        } else if (ch === '\\' && inStr !== '`') {
          escape = true;
        } else if (ch === inStr) {
          inStr = null;
        }
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inStr = ch as '"' | "'" | "`";
        out += ch;
        continue;
      }
      if (ch === '{' || ch === '}') {
        out += '\n' + ch + '\n';
        continue;
      }
      if (ch === ';') {
        out += ';\n';
        continue;
      }
      out += ch;
    }
    const formatted = indentLines(out.split('\n')).replace(/\n{3,}/g, '\n\n').trim();
    if (formatted.trim() === code.trim()) return { ok: false, reason: 'unchanged' };
    return { ok: true, code: formatted };
  } catch {
    return { ok: false, reason: 'parse_error' };
  }
}

export function formatCodeBlock(language: string, code: string): FormatResult {
  const lang = normalizeLang(language);
  const trimmed = code.replace(/^\uFEFF/, '');
  if (!trimmed.trim()) return { ok: false, reason: 'unchanged' };

  if (lang === 'json' || lang === 'jsonc') return formatJson(trimmed);
  if (lang === 'html' || lang === 'xml' || lang === 'svg') return formatMarkup(trimmed);
  if (lang === 'css' || lang === 'scss' || lang === 'less') return formatCss(trimmed);

  if (
    lang === 'js' ||
    lang === 'javascript' ||
    lang === 'ts' ||
    lang === 'typescript' ||
    lang === 'jsx' ||
    lang === 'tsx'
  ) {
    if (/^\s*[\{\[]/.test(trimmed)) {
      const asJson = formatJson(trimmed);
      if (asJson.ok) return asJson;
    }
    return formatBracedCode(trimmed);
  }

  if (!lang || lang === 'plain text' || lang === 'text') {
    const asJson = formatJson(trimmed);
    if (asJson.ok) return asJson;
    return { ok: false, reason: 'unsupported' };
  }

  return { ok: false, reason: 'unsupported' };
}
