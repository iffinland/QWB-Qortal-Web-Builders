import type { ContentBundle } from '../content/schema';
import { PROJECT_TYPES, buildEnquiry } from '../content/enquiry';
import { siteQmailLink } from '../content/contact-link';
import { siteUi } from '../content/site-ui';
import { copyText } from '../ui/clipboard';
import { escapeHtml } from '../ui/html';
import { showToast } from '../ui/toast';
import { renderPageHeader } from './page-header';
import type { View, ViewContext } from './types';

interface Question {
  readonly name: 'goal' | 'features' | 'existing' | 'look' | 'timing' | 'name';
  readonly label: string;
  readonly hint: string;
  readonly long?: boolean;
  readonly required?: boolean;
}

const QUESTIONS: readonly Question[] = [
  {
    name: 'goal',
    label: 'What is the project for?',
    hint: 'For example: a website for my podcast, so new listeners find every episode.',
    long: true,
    required: true,
  },
  {
    name: 'features',
    label: 'What must it be able to do?',
    hint: 'Pages, functions, who will update the content…',
    long: true,
  },
  { name: 'existing', label: 'Existing website', hint: 'Its address, if you have one' },
  { name: 'look', label: 'Look', hint: 'Colours, feeling, websites that you like' },
  { name: 'timing', label: 'Timing', hint: 'For example: no hurry, or before March' },
  { name: 'name', label: 'Your Qortal name', hint: 'So we know who is asking' },
];

/** `#/quote`: a few questions that become a ready message for Q-Mail. */
export function createQuoteView(content: ContentBundle): View {
  const { site } = content;
  const types = PROJECT_TYPES.map(
    (type, index) =>
      `                  <label class="quote-type"><input type="radio" name="type" value="${escapeHtml(type)}"${index === 0 ? ' checked' : ''}> <span>${escapeHtml(type)}</span></label>`,
  ).join('\n');
  const questions = QUESTIONS.map(({ name, label, hint, long, required }) => {
    const attributes = `id="quote-${name}" name="${name}" placeholder="${escapeHtml(hint)}"${required === true ? ' required' : ''}`;
    const control =
      long === true
        ? `<textarea ${attributes} rows="4"></textarea>`
        : `<input type="text" ${attributes} autocomplete="off">`;
    const optional = required === true ? '' : ' <small>(optional)</small>';
    return `                <div class="quote-field${long === true ? ' quote-field--wide' : ''}"><label for="quote-${name}">${escapeHtml(label)}${optional}</label>${control}</div>`;
  }).join('\n');

  return {
    title: `Request a free quote | ${site.title}`,
    description: 'Describe your website or Qortal app in a few answers and ask for a free quote.',
    html: `      <main id="main-content">
${renderPageHeader({
  breadcrumbs: [{ label: siteUi(site).homeLabel, href: '#/' }, { label: 'Free quote' }],
  heading: 'Request a free quote',
  note: 'A few answers are enough. The quote is free and you are not committed to anything.',
})}
        <section class="quote-section section-padding">
          <div class="container">
            <form class="quote-form" novalidate>
              <fieldset class="quote-types">
                <legend>What do you need?</legend>
${types}
              </fieldset>
              <div class="quote-fields">
${questions}
              </div>
              <div class="quote-message">
                <label for="quote-text">Your message</label>
                <textarea id="quote-text" rows="8" readonly></textarea>
                <p class="card-meta">Nothing is sent or stored by this page. Copy the message, then paste it into Q-Mail and send it.</p>
                <div class="quote-actions">
                  <a class="btn custom-btn" role="button" data-quote-mail>Copy and open Q-Mail</a>
                  <button class="btn custom-btn custom-btn--quiet" type="button" data-quote-copy>Copy only</button>
                </div>
                <p class="quote-hint" role="status" data-quote-hint></p>
              </div>
            </form>
          </div>
        </section>
      </main>`,
    mount: mountQuoteForm,
  };
}

function mountQuoteForm(root: HTMLElement, { content, publishingName }: ViewContext): void {
  const form = root.querySelector<HTMLFormElement>('.quote-form');
  const output = root.querySelector<HTMLTextAreaElement>('#quote-text');
  const mail = root.querySelector<HTMLAnchorElement>('[data-quote-mail]');
  const copy = root.querySelector<HTMLButtonElement>('[data-quote-copy]');
  const hint = root.querySelector<HTMLElement>('[data-quote-hint]');
  const goal = root.querySelector<HTMLTextAreaElement>('#quote-goal');
  if (!form || !output || !mail || !copy || !hint || !goal) return;

  // The same recipient as the contact section, so the owner sets it in one place.
  const mailHref = siteQmailLink(content.site, publishingName);
  const update = (): void => {
    const data = new FormData(form);
    const read = (name: string): string => {
      const value = data.get(name);
      return typeof value === 'string' ? value : '';
    };
    output.value = buildEnquiry({
      type: read('type'),
      goal: read('goal'),
      features: read('features'),
      existing: read('existing'),
      look: read('look'),
      timing: read('timing'),
      name: read('name'),
    });
    const ready = goal.value.trim() !== '';
    copy.disabled = !ready;
    // Without an address Qortal has nothing to open, so a click does nothing yet.
    if (ready) mail.setAttribute('href', mailHref);
    else mail.removeAttribute('href');
    mail.setAttribute('aria-disabled', String(!ready));
    hint.textContent = ready ? '' : 'Please tell us first what the project is for.';
  };
  const copyMessage = async (): Promise<void> => {
    if (await copyText(output.value)) {
      showToast('Message copied!', { detail: 'Paste it into a new Q-Mail and send it.' });
      return;
    }
    output.select();
    showToast('The message could not be copied', {
      detail: 'It is selected now: please copy it yourself.',
      kind: 'error',
    });
  };

  form.addEventListener('input', update);
  form.addEventListener('submit', (event) => event.preventDefault());
  copy.addEventListener('click', () => void copyMessage());
  mail.addEventListener('click', () => {
    if (mail.hasAttribute('href')) void copyMessage();
    else goal.focus();
  });
  update();
}
