import type { ImageRef } from '../content/schema';
import { resolveImageUrl } from '../content/media';
import { escapeHtml, classNames } from './html';
import { placeholderCover } from './placeholder';
import { qdnAttributes } from './qdn-media';

export interface ImageOptions {
  readonly className?: string;
  readonly width?: number;
  readonly height?: number;
}

export function renderImage(ref: ImageRef, options: ImageOptions = {}): string {
  if (ref.source === 'placeholder' && ref.label === 'No image') return '';
  const src = resolveImageUrl(ref, placeholderCover);
  const classes = classNames(options.className);
  const attributes = [
    `src="${escapeHtml(src)}"`,
    `alt="${escapeHtml(ref.alt)}"`,
    classes === '' ? '' : `class="${classes}"`,
    options.width === undefined ? '' : `width="${options.width}"`,
    options.height === undefined ? '' : `height="${options.height}"`,
  ]
    .filter((value) => value !== '')
    .join(' ');

  return `<img ${attributes}${ref.source === 'qdn' ? ` ${qdnAttributes(ref.service, ref.name, ref.identifier)}` : ''}>`;
}
