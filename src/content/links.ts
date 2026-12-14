/**
 * Link rules shared by the schema, the renderer and the editor.
 *
 * Qortal opens `#…` and `qortal://` links. It blocks ordinary web addresses, so
 * the site copies those to the visitor's clipboard instead (ui/external-links.ts).
 */

export function isExternalHref(href: string): boolean {
  return /^https?:\/\/[^\s/]/i.test(href);
}

export function isAllowedHref(href: string): boolean {
  return href.startsWith('#') || /^qortal:\/\//i.test(href) || isExternalHref(href);
}

export type LinkCheck =
  | { readonly ok: true; readonly href: string; readonly note: string }
  | { readonly ok: false; readonly error: string };

/** Turns what the owner typed into a stored address, and says what a visitor gets. */
export function checkLink(value: string): LinkCheck {
  const raw = value.trim();
  if (raw === '') return { ok: false, error: 'Enter an address.' };
  if (raw.startsWith('#')) {
    return { ok: true, href: raw, note: 'Opens a page or section of this site.' };
  }
  if (/^qortal:/i.test(raw)) {
    const href = raw.replace(/\s/g, '%20');
    return /^qortal:\/\/[a-z0-9_-]+\/\S+/i.test(href)
      ? { ok: true, href, note: 'Opens inside Qortal.' }
      : { ok: false, error: 'Not complete yet. Example: qortal://APP/Name' };
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[^/:]+:\d/.test(raw);
  const address = hasScheme ? raw : `https://${raw}`;
  try {
    const url = new URL(address);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { ok: false, error: 'Use a # link, a qortal:// link or a web address.' };
    }
    if (/\s/.test(raw) || !url.hostname.includes('.')) {
      return { ok: false, error: 'This is not a web address yet.' };
    }
    return {
      ok: true,
      href: address,
      note: 'Qortal does not open web pages, so a click copies this address for the visitor.',
    };
  } catch {
    return { ok: false, error: 'This is not a web address yet.' };
  }
}
