/**
 * Web addresses. Qortal blocks them, so a click copies the address and a badge
 * confirms it at once. The listener covers every link of the page, including the
 * ones in rich text and in the editor preview, but not text that is being edited.
 */

import { isExternalHref } from '../content/links';
import { copyText } from './clipboard';
import { showToast } from './toast';

export function mountExternalLinks(root: Document = document): () => void {
  const onClick = (event: Event): void => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest('a[href]');
    const href = link?.getAttribute('href') ?? '';
    if (link === null || !isExternalHref(href)) return;
    event.preventDefault();
    if (link.closest('[contenteditable="true"]') !== null) return;
    void copyText(href).then((copied) => {
      if (copied) {
        showToast('Link copied!', { detail: `Paste it into your web browser: ${href}` });
      } else {
        showToast('The link could not be copied', {
          detail: `Please copy it yourself: ${href}`,
          kind: 'error',
        });
      }
    });
  };
  root.addEventListener('click', onClick, true);
  return () => root.removeEventListener('click', onClick, true);
}
