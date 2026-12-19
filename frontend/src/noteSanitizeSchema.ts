import type { Options as SanitizeOptions } from 'rehype-sanitize';
import { defaultSchema } from 'rehype-sanitize';

/** Allow LockNote's class-based rich HTML without scripts or inline event handlers. */
export const noteSanitizeSchema: SanitizeOptions = {
  ...defaultSchema,
  tagNames: Array.from(
    new Set([
      ...(defaultSchema.tagNames || []),
      'u',
      'mark',
      'span',
      'div',
      'details',
      'summary',
      'input',
    ]),
  ),
  attributes: {
    ...defaultSchema.attributes,
    a: [...(defaultSchema.attributes?.a || []), 'className', 'class'],
    code: [...(defaultSchema.attributes?.code || []), 'className', 'class'],
    pre: [...(defaultSchema.attributes?.pre || []), 'className', 'class'],
    p: [...(defaultSchema.attributes?.p || []), 'className', 'class'],
    div: ['className', 'class', 'data*'],
    span: ['className', 'class'],
    mark: ['className', 'class'],
    u: ['className', 'class'],
    details: ['className', 'class', 'open'],
    summary: ['className', 'class'],
    input: ['type', 'checked', 'disabled', 'className', 'class'],
    li: [...(defaultSchema.attributes?.li || []), 'className', 'class'],
    ul: [...(defaultSchema.attributes?.ul || []), 'className', 'class'],
    ol: [...(defaultSchema.attributes?.ol || []), 'className', 'class'],
    h1: [...(defaultSchema.attributes?.h1 || []), 'className', 'class', 'id'],
    h2: [...(defaultSchema.attributes?.h2 || []), 'className', 'class', 'id'],
    h3: [...(defaultSchema.attributes?.h3 || []), 'className', 'class', 'id'],
    h4: [...(defaultSchema.attributes?.h4 || []), 'className', 'class', 'id'],
    h5: [...(defaultSchema.attributes?.h5 || []), 'className', 'class', 'id'],
    h6: [...(defaultSchema.attributes?.h6 || []), 'className', 'class', 'id'],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ['http', 'https', 'mailto', 'attachment'],
    src: ['http', 'https', 'attachment', 'locknote-attachment', 'data'],
  },
};
