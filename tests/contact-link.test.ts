import { describe, expect, it } from 'vitest';
import {
  normalizeContactLink,
  OWNER_QMAIL,
  resolveOwnerContactLinks,
  siteQmailLink,
} from '../src/content/contact-link';
import { seedBundle } from '../src/content/seed';
import { resolvePublishingName } from '../src/config';

describe('publisher Q-Mail recipient', () => {
  it('sends the placeholder and the old misspelt default to the publishing name', () => {
    const publisher = resolvePublishingName('/render/WEBSITE/juku/');
    for (const href of [OWNER_QMAIL, 'qortal://APP/Q-Mail/to/Qortal20Web%20Builders']) {
      expect(normalizeContactLink(href, publisher)).toBe('qortal://APP/Q-Mail/to/juku');
    }
  });
  it('keeps a recipient the owner chose', () => {
    for (const href of [
      'qortal://APP/Q-Mail/to/iffi%20vaba%20mees',
      'qortal://APP/Q-Mail/to/Qortal%20Web%20Builders',
      'qortal://APP/Q-Mail/to/malle?subject=Hi',
    ]) {
      expect(normalizeContactLink(href, 'Q-Website')).toBe(href);
    }
  });
  it('sends quote requests to the Q-Mail address of the contact section', () => {
    const site = seedBundle.site;
    expect(siteQmailLink(site, 'juku')).toBe('qortal://APP/Q-Mail/to/juku');
    const chosen = JSON.parse(
      JSON.stringify(site).replace(OWNER_QMAIL, 'qortal://APP/Q-Mail/to/iffi%20vaba%20mees'),
    ) as typeof site;
    expect(siteQmailLink(chosen, 'juku')).toBe('qortal://APP/Q-Mail/to/iffi%20vaba%20mees');
  });
  it('encodes the publishing name once and preserves subject parameters', () => {
    expect(normalizeContactLink(`${OWNER_QMAIL}?subject=Quote`, 'Jüri Web Builders')).toBe(
      `qortal://APP/Q-Mail/to/${encodeURIComponent('Jüri Web Builders')}?subject=Quote`,
    );
  });
  it('resolves nested contact rows without mutating stored content', () => {
    const resolved = resolveOwnerContactLinks(seedBundle, 'juku');
    expect(resolved.site.payload.contact.columns[0]!.rows[1]!.href).toBe(
      'qortal://APP/Q-Mail/to/juku',
    );
    expect(seedBundle.site.payload.contact.columns[0]!.rows[1]!.href).toBe(OWNER_QMAIL);
  });
  it('does not guess an owner outside Qortal or change non-mail links', () => {
    expect(normalizeContactLink(OWNER_QMAIL, null)).toBe('#contact');
    expect(normalizeContactLink('qortal://WEBSITE/Other', 'juku')).toBe('qortal://WEBSITE/Other');
  });
});
