import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildEnquiry } from '../src/content/enquiry';
import { checkLink, isAllowedHref } from '../src/content/links';
import { mountExternalLinks } from '../src/ui/external-links';

describe('link rules', () => {
  it('allows site, Qortal and web addresses only', () => {
    for (const href of ['#/works', 'qortal://APP/Q-Mail', 'https://example.org'])
      expect(isAllowedHref(href)).toBe(true);
    for (const href of ['javascript:alert(1)', 'data:text/html,x', '//example.org'])
      expect(isAllowedHref(href)).toBe(false);
  });
  it('completes what the owner typed', () => {
    expect(checkLink('example.org')).toMatchObject({ ok: true, href: 'https://example.org' });
    expect(checkLink('qortal://APP/A b')).toMatchObject({ ok: true, href: 'qortal://APP/A%20b' });
    for (const bad of ['', 'hello', 'qortal://', 'javascript:alert(1)', 'mailto:a@b.c'])
      expect(checkLink(bad).ok).toBe(false);
  });
});

describe('web address clicks', () => {
  let unmount = (): void => undefined;
  afterEach(() => {
    unmount();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });
  const click = (html: string): boolean => {
    document.body.innerHTML = html;
    unmount = mountExternalLinks();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('a')!.firstElementChild!.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('copies the address and shows the badge', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(click('<a href="https://example.org/?a=1&amp;b=2"><b>x</b></a>')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('https://example.org/?a=1&b=2');
    await vi.waitFor(() =>
      expect(document.querySelector('#toast.is-visible')?.textContent).toContain('Link copied!'),
    );
  });
  it('says so when copying is refused', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.reject(new Error('no')) } });
    click('<a href="https://example.org"><b>x</b></a>');
    await vi.waitFor(() => expect(document.getElementById('toast')?.dataset.kind).toBe('error'));
  });
  it('leaves Qortal links alone', () => {
    expect(click('<a href="qortal://APP/A"><b>x</b></a>')).toBe(false);
  });
});

describe('quote request text', () => {
  it('contains the answers that were given', () => {
    const empty = { features: '', existing: ' ', look: '', timing: '', name: '' };
    expect(buildEnquiry({ ...empty, type: 'Website', goal: 'One\nTwo', name: 'juku' })).toBe(
      'Hello! I would like a free quote.\n\nProject: Website\n\nWhat it is for:\nOne\nTwo\n\nMy Qortal name: juku',
    );
  });
});
