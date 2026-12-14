/**
 * Small rendering helpers.
 *
 * All view modules build HTML strings. Every value that comes from content is
 * escaped here, and only allowed addresses become links (content/links.ts).
 */

import type { Inline } from '../content/schema';
import { isAllowedHref, isExternalHref } from '../content/links';

const ESCAPE_MAP: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPE_MAP[char] ?? char);
}

/** The `href` attribute, plus a hint on links that are copied instead of opened. */
export function hrefAttributes(href: string): string {
  const hint = isExternalHref(href) ? ' title="Web address: click to copy it"' : '';
  return `href="${escapeHtml(href)}"${hint}`;
}

export function renderInline(segments: Inline): string {
  return segments
    .map((segment) => {
      const text = escapeHtml(segment.text);
      const href = segment.href;
      if (href === undefined || !isAllowedHref(href)) return text;
      return `<a ${hrefAttributes(href)}>${text}</a>`;
    })
    .join('');
}

export function classNames(...values: readonly (string | false | undefined)[]): string {
  return values.filter((value): value is string => Boolean(value)).join(' ');
}
