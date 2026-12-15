import type { SiteEntity } from './schema';

/** Resolved from the WEBSITE/APP publishing name at runtime, never the viewer. */
export const OWNER_QMAIL = 'qortal://APP/Q-Mail/to/@site-owner';

const QMAIL = /^qortal:\/\/APP\/Q-Mail\/to\/([^/?#]+)/i;
/**
 * Recipients that mean "the owner of this site": the placeholder of the built-in
 * content and a misspelt default of an early version. Any other recipient was
 * chosen by the owner and is kept as it is.
 */
const SITE_OWNER_RECIPIENTS = new Set(['@site-owner', 'qortal20web%20builders']);

export function normalizeContactLink(href: string, publishingName: string | null): string {
  const match = QMAIL.exec(href);
  if (!match) return href;
  if (!SITE_OWNER_RECIPIENTS.has((match[1] ?? '').toLowerCase())) return href;
  if (!publishingName?.trim()) return '#contact';
  return `qortal://APP/Q-Mail/to/${encodeURIComponent(publishingName)}${href.slice(match[0].length)}`;
}

/** Resolve only link destinations, retaining entity revisions and all other content. */
export function resolveOwnerContactLinks<T>(value: T, publishingName: string | null): T {
  const visit = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(visit);
    if (item !== null && typeof item === 'object') {
      return Object.fromEntries(
        Object.entries(item).map(([key, child]) => [
          key,
          key === 'href' && typeof child === 'string'
            ? normalizeContactLink(child, publishingName)
            : visit(child),
        ]),
      );
    }
    return item;
  };
  return visit(value) as T;
}

/** The Q-Mail address of the contact section, or the site owner when there is none. */
export function siteQmailLink(site: SiteEntity, publishingName: string | null): string {
  for (const column of site.payload.contact.columns) {
    for (const row of column.rows) {
      if (row.href !== undefined && QMAIL.test(row.href)) {
        const href = normalizeContactLink(row.href, publishingName);
        if (QMAIL.test(href)) return href.replace(/[?#].*$/, '');
      }
    }
  }
  return normalizeContactLink(OWNER_QMAIL, publishingName);
}
