/**
 * Formatted text: sanitising for display and conversion to and from plain text.
 *
 * An entity keeps a plain-text payload (search descriptions, older versions of the
 * app) and, next to it, the formatted HTML in `richText`. The HTML is untrusted and
 * passes this allowlist every time it is shown.
 */

import DOMPurify from 'dompurify';
import { isAllowedHref } from '../content/links';
import type { AnyEntity, ArticleBlock, Inline, InlineSegment } from '../content/schema';
import { escapeHtml, hrefAttributes, renderInline } from './html';

const QDN_IMAGE = /^\/arbitrary\/IMAGE\/([^/?#]+)\/([^/?#]+)$/;

function decodePart(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function sanitizeRichText(html: string): string {
  const fragment = DOMPurify.sanitize(html, {
    // prettier-ignore
    ALLOWED_TAGS: [
      'p', 'br', 'div', 'strong', 'b', 'em', 'i', 'u', 's', 'h2', 'h3', 'ul', 'ol', 'li',
      'blockquote', 'a', 'code', 'pre', 'hr', 'img',
      'table', 'thead', 'tbody', 'tr', 'th', 'td',
    ],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'colspan', 'rowspan'],
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|qortal):|#|\/arbitrary\/IMAGE\/)/i,
    RETURN_DOM_FRAGMENT: true,
  });
  if (fragment === null) return '';
  for (const image of fragment.querySelectorAll('img')) {
    // Only pictures published on QDN; a web address would reveal the reader.
    const match = QDN_IMAGE.exec(image.getAttribute('src') ?? '');
    if (match?.[1] === undefined || match[2] === undefined) {
      image.remove();
      continue;
    }
    image.dataset.qdnService = 'IMAGE';
    image.dataset.qdnName = decodePart(match[1]);
    image.dataset.qdnIdentifier = decodePart(match[2]);
  }
  for (const link of fragment.querySelectorAll('a[href]')) {
    if (/^https?:/i.test(link.getAttribute('href') ?? '')) {
      link.setAttribute('title', 'Web address: click to copy it');
    }
  }
  const holder = document.createElement('div');
  holder.append(fragment);
  return holder.innerHTML;
}

export function richContent(entity: AnyEntity, field: string, fallback: string): string {
  const html = entity.richText?.[field];
  return html === undefined ? escapeHtml(fallback) : sanitizeRichText(html);
}

export function plainToHtml(text: string): string {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join('');
}

const BLOCK_TAGS = new Set(['P', 'DIV', 'H2', 'H3', 'LI', 'BLOCKQUOTE', 'PRE', 'TR', 'UL', 'OL']);

function parse(html: string): HTMLElement {
  return new DOMParser().parseFromString(html, 'text/html').body;
}

function linesOf(node: Node): string[] {
  let text = '';
  const visit = (current: Node): void => {
    for (const child of current.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) text += (child.textContent ?? '').replace(/\n/g, ' ');
      else if (child.nodeName === 'BR') text += '\n';
      else {
        const block = BLOCK_TAGS.has(child.nodeName);
        if (block) text += '\n';
        visit(child);
        if (block) text += '\n';
        if (child.nodeName === 'TD' || child.nodeName === 'TH') text += ' ';
      }
    }
  };
  visit(node);
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '');
}

/** The readable lines of formatted text. */
export function richToLines(html: string): string[] {
  return linesOf(parse(html));
}

function inlineOf(node: Node): Inline {
  const segments: InlineSegment[] = [];
  const visit = (current: Node, href: string | undefined): void => {
    for (const child of current.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent ?? '';
        if (text.trim() !== '') segments.push(href === undefined ? { text } : { text, href });
        continue;
      }
      const own = child instanceof HTMLAnchorElement ? child.getAttribute('href') : null;
      visit(child, own !== null && isAllowedHref(own) ? own : href);
    }
  };
  visit(node, undefined);
  return segments;
}

/** Plain article blocks for the payload, next to the formatted body. */
export function richToBlocks(html: string): ArticleBlock[] {
  const blocks: ArticleBlock[] = [];
  for (const node of parse(html).childNodes) {
    if (node.nodeName === 'UL' || node.nodeName === 'OL') {
      const items = [...node.childNodes].map(inlineOf).filter((item) => item.length > 0);
      if (items.length > 0) blocks.push({ type: 'bullets', items });
      continue;
    }
    const type =
      node.nodeName === 'H2' || node.nodeName === 'H3'
        ? 'heading'
        : node.nodeName === 'BLOCKQUOTE'
          ? 'note'
          : 'paragraph';
    const holder = document.createElement('div');
    holder.append(node.cloneNode(true));
    for (const text of linesOf(holder)) blocks.push({ type, text });
  }
  return blocks;
}

/** Article blocks as the HTML that the editor starts from. */
export function blocksToRich(blocks: readonly ArticleBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case 'paragraph':
          return `<p>${escapeHtml(block.text)}</p>`;
        case 'heading':
          return `<h2>${escapeHtml(block.text)}</h2>`;
        case 'bullets':
          return `<ul>${block.items.map((item) => `<li><p>${renderInline(item)}</p></li>`).join('')}</ul>`;
        case 'note': {
          const action =
            block.action === undefined
              ? ''
              : `<p><a ${hrefAttributes(block.action.href)}>${escapeHtml(block.action.label)}</a></p>`;
          return `<blockquote><p>${escapeHtml(block.text)}</p>${action}</blockquote>`;
        }
      }
    })
    .join('');
}
