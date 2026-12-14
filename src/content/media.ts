/**
 * Media reference resolution.
 *
 * An entity stores an explicit reference, and the display URL is derived at render
 * time. QDN media is always requested through an **absolute**
 * `/arbitrary/<service>/<name>/<identifier>/<file>` path. A relative path would
 * resolve against the frame's base and return the app shell instead of the file.
 */

import { bundledAssetUrl } from './bundled-assets';
import type { ImageRef, VideoRef } from './schema';

export function isQdnAbsolutePath(href: string): boolean {
  return href.startsWith('/arbitrary/');
}

/**
 * IMAGE, VIDEO and THUMBNAIL publishes are raw single-file resources. The stored
 * device file name is display metadata, not a path inside the resource.
 */
export function qdnFileUrl(service: string, name: string, identifier: string): string {
  return `/arbitrary/${service}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;
}

export function qdnMediaUrl(ref: Extract<ImageRef, { source: 'qdn' }>): string {
  return qdnFileUrl(ref.service, ref.name, ref.identifier);
}

export function videoUrl(ref: VideoRef): string {
  return qdnFileUrl('VIDEO', ref.name, ref.identifier);
}

export function resolveImageUrl(ref: ImageRef, placeholderFor: (label: string) => string): string {
  switch (ref.source) {
    case 'bundled':
      return bundledAssetUrl(ref.src);
    case 'qdn':
      return qdnMediaUrl(ref);
    case 'placeholder':
      return placeholderFor(ref.label);
  }
}
