/**
 * The editor: one dialog for adding and changing every kind of entry.
 *
 * It works on a copy. Nothing is published before the owner presses Publish, and
 * nothing typed is thrown away without asking. The order of a publish is: check the
 * fields, publish the chosen files, then publish the entry itself (content/save.ts).
 */

import {
  normalizeContactLink,
  OWNER_QMAIL,
  resolveOwnerContactLinks,
} from '../content/contact-link';
import { slugFromTitle } from '../content/edit';
import type { SaveOutcome } from '../content/save';
import type { AnyEntity, EntityKind } from '../content/schema';
import { validateEntity } from '../content/schema';
import type { QdnWriter } from '../qortal/adapter';
import { ask, createDialog, removeDialog, showDialog } from './dialog';
import type { FieldControl } from './fields';
import { createField } from './fields';
import { FORMS, emptyValues, fromValues, toValues } from './forms';
import type { FormValues } from './forms';
import { icon } from './icons';
import { Uploads } from './uploads';

export type SaveStage = 'checking' | 'publishing' | 'verifying';

export interface EditorOptions {
  readonly base: AnyEntity;
  /** The published revision, or null when the entry is not on QDN yet. */
  readonly expectedRev: number | null;
  readonly isNew: boolean;
  /** The Qortal name everything is published under. */
  readonly name: string;
  readonly writer: QdnWriter;
  readonly now: () => number;
  /** For the site: the tab that opens first. */
  readonly group?: string;
  /** Addresses inside the site, offered while typing a link. */
  readonly links: readonly { readonly label: string; readonly href: string }[];
  readonly slugTaken: (slug: string) => boolean;
  /** The public pages or cards that show the entry. */
  readonly preview: (entity: AnyEntity) => string;
  /** Loads QDN pictures and videos inside `root`; returns a stop function. */
  readonly mountMedia: (root: HTMLElement) => () => void;
  readonly save: (
    entity: AnyEntity,
    expectedRev: number | null,
    onStage: (stage: SaveStage) => void,
  ) => Promise<SaveOutcome>;
  readonly onClosed: () => void;
}

export interface Editor {
  /** True when something would be lost, or a publish is running. */
  readonly busy: () => boolean;
  /** Closes the editor, asking first when needed. Resolves to true when closed. */
  close(): Promise<boolean>;
  /** Removes the editor without asking. */
  destroy(): void;
}

export const KIND_LABELS: Readonly<Record<EntityKind, string>> = {
  site: 'site',
  service: 'service',
  step: 'step',
  work: 'project',
  price: 'package',
  article: 'article',
};

const STAGE_TEXT: Readonly<Record<SaveStage, string>> = {
  checking: 'Checking the published version…',
  publishing: 'Publishing the text. Please approve it in Qortal…',
  verifying: 'Published. Reading it back to make sure it is correct…',
};

export function openEditor(options: EditorOptions): Editor {
  const { base } = options;
  const uploads = new Uploads(options.name, base.id, options.now);
  const label = KIND_LABELS[base.kind];
  const groups = FORMS[base.kind];
  const dialog = createDialog('qe-dialog', `${options.isNew ? 'New' : 'Edit'} ${label}`);
  const status = options.isNew
    ? 'New'
    : base.hidden
      ? 'Hidden from visitors'
      : options.expectedRev === null
        ? 'Built-in text'
        : 'Published';

  dialog.innerHTML = `<form class="qe-form" novalidate>
      <header class="qe-head">
        <h2 class="qe-title"></h2>
        <span class="qe-chip qe-chip--status"></span>
        <div class="qe-tabs" role="group" aria-label="View">
          <button type="button" data-view="edit" aria-pressed="true">Edit</button>
          <button type="button" data-view="preview" aria-pressed="false">Preview</button>
        </div>
        <button type="button" class="qe-tool qe-close" data-action="cancel" aria-label="Close" title="Close">${icon('close')}</button>
      </header>
      <nav class="qe-groups" aria-label="Parts of the site"></nav>
      <div class="qe-body"></div>
      <div class="qe-preview" hidden></div>
      <footer class="qe-foot">
        <p class="qe-status" role="status" aria-live="polite"></p>
        <button type="button" class="qe-btn" data-action="cancel">Cancel</button>
        <button type="submit" class="qe-btn qe-btn--primary">Publish</button>
      </footer>
      <datalist id="qe-links"></datalist>
    </form>`;
  const find = <E extends HTMLElement>(selector: string): E => {
    const found = dialog.querySelector<E>(selector);
    if (found === null) throw new Error(`missing ${selector}`);
    return found;
  };
  const form = find<HTMLFormElement>('form');
  const body = find('.qe-body');
  const previewBox = find('.qe-preview');
  const statusLine = find('.qe-status');
  const submit = find<HTMLButtonElement>('[type="submit"]');
  const groupBar = find('.qe-groups');
  const viewButtons = [...dialog.querySelectorAll<HTMLButtonElement>('[data-view]')];

  find('.qe-title').textContent = options.isNew
    ? `New ${label}`
    : base.kind === 'site'
      ? 'Edit site'
      : base.title;
  find('.qe-chip--status').textContent = status;
  find('#qe-links').append(...options.links.map(({ label: text, href }) => new Option(text, href)));

  let dirty = false;
  let saving = false;
  let published = false;
  let closed = false;
  let stopPreviewMedia: (() => void) | null = null;

  const say = (text: string, kind: 'info' | 'error' | 'busy' = 'info'): void => {
    statusLine.textContent = text;
    statusLine.dataset.kind = kind;
  };

  /* Fields ------------------------------------------------------------------ */

  const controls = new Map<string, FieldControl>();
  const groupOf = new Map<string, string>();
  const sections = new Map<string, HTMLElement>();
  const values = toValues(resolveOwnerContactLinks(base, options.name));
  for (const [field, html] of Object.entries(values.rich)) {
    values.rich[field] = html.replaceAll(
      OWNER_QMAIL,
      normalizeContactLink(OWNER_QMAIL, options.name),
    );
  }

  const approvals = (): void => {
    const files = uploads.pending(readValues()).length;
    say(
      files === 0
        ? 'Publishing asks for one approval in Qortal.'
        : `Publishing asks for ${files + 1} approvals in Qortal: ${files} ${files === 1 ? 'file' : 'files'} and the text.`,
    );
  };
  const context = {
    uploads,
    linksId: 'qe-links',
    slugLocked: !options.isNew,
    slugPrefix: base.kind === 'article' ? '#/post/' : '#/work/',
    onError: (field: string, message: string | null) => controls.get(field)?.setError(message),
  };

  for (const group of groups) {
    const section = document.createElement('section');
    section.className = 'qe-group';
    section.setAttribute('aria-label', group.title);
    const main = document.createElement('div');
    main.className = 'qe-main';
    const side = document.createElement('aside');
    side.className = 'qe-side';
    for (const field of group.fields) {
      const onChange = (): void => {
        dirty = true;
        controls.get(field.name)?.setError(null);
        // What was wrong is being corrected: back to the normal line.
        const wrong = [...controls.values()].some((control) => control.hasError());
        if (statusLine.dataset.kind === 'error' && !wrong && !published) approvals();
      };
      const control = createField(field, values, { ...context, onChange });
      controls.set(field.name, control);
      groupOf.set(field.name, group.id);
      (field.side === true ? side : main).append(control.element);
    }
    section.append(main);
    if (side.childElementCount > 0) section.append(side);
    else section.classList.add('qe-group--single');
    sections.set(group.id, section);
    body.append(section);

    const tab = document.createElement('button');
    tab.type = 'button';
    tab.dataset.group = group.id;
    tab.textContent = group.title;
    tab.addEventListener('click', () => showGroup(group.id));
    groupBar.append(tab);
  }
  groupBar.hidden = groups.length < 2;

  // The address of a new page follows its title until the owner types another one.
  const titleInput = dialog.querySelector<HTMLInputElement>('[name="title"]');
  const slugInput = dialog.querySelector<HTMLInputElement>('[name="slug"]');
  if (options.isNew && titleInput !== null && slugInput !== null) {
    let follows = true;
    slugInput.addEventListener('input', (event) => {
      if (event.isTrusted) follows = slugInput.value === '';
    });
    titleInput.addEventListener('input', () => {
      if (!follows) return;
      slugInput.value = titleInput.value.trim() === '' ? '' : slugFromTitle(titleInput.value);
      slugInput.dispatchEvent(new Event('input'));
    });
  }

  function readValues(): FormValues {
    const read = emptyValues();
    for (const control of controls.values()) control.read(read);
    return read;
  }

  function showGroup(id: string): void {
    for (const [group, section] of sections) section.hidden = group !== id;
    for (const tab of groupBar.querySelectorAll<HTMLButtonElement>('[data-group]')) {
      const current = tab.dataset.group === id;
      tab.setAttribute('aria-pressed', String(current));
      if (current) tab.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
    body.scrollTop = 0;
  }

  /** The next revision, or null after showing what is missing. */
  const build = (): AnyEntity | null => {
    for (const control of controls.values()) control.setError(null);
    const result = fromValues(base, readValues(), options.now(), options.expectedRev);
    const errors = result.ok ? [] : [...result.errors];
    const slug = slugInput?.value.trim() ?? '';
    if (options.isNew && slug !== '' && options.slugTaken(slug)) {
      errors.push({ field: 'slug', message: 'Another page already uses this address.' });
    }
    for (const { field, message } of errors) controls.get(field)?.setError(message);
    const first = errors[0];
    if (first !== undefined) {
      showView('edit');
      const group = groupOf.get(first.field);
      if (group !== undefined) showGroup(group);
      const control = controls.get(first.field);
      control?.element.scrollIntoView?.({ block: 'center' });
      control?.focus();
      say(
        errors.length === 1 ? first.message : `${errors.length} fields still need your attention.`,
        'error',
      );
      return null;
    }
    if (!result.ok) return null;
    const checked = validateEntity(result.entity);
    if (!checked.ok) {
      say(`This cannot be published: ${checked.errors.join('; ')}`, 'error');
      return null;
    }
    return result.entity;
  };

  /* Edit and preview -------------------------------------------------------- */

  function showView(view: 'edit' | 'preview'): void {
    stopPreviewMedia?.();
    stopPreviewMedia = null;
    const preview = view === 'preview';
    body.hidden = preview;
    groupBar.hidden = preview || groups.length < 2;
    previewBox.hidden = !preview;
    if (!preview) previewBox.replaceChildren();
    for (const button of viewButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    }
  }
  const openPreview = (): void => {
    const entity = build();
    if (entity === null) return;
    showView('preview');
    const page = document.createElement('div');
    // Shown, not used: links and forms in the preview do nothing.
    page.inert = true;
    page.innerHTML = options.preview(entity);
    for (const element of page.querySelectorAll('[id]')) element.removeAttribute('id');
    for (const media of page.querySelectorAll<HTMLImageElement | HTMLVideoElement>(
      '[data-qdn-identifier]',
    )) {
      const local = uploads.localUrl(media.dataset.qdnIdentifier ?? '');
      if (local === undefined) continue;
      media.src = local;
      media.removeAttribute('data-qdn-identifier');
    }
    previewBox.replaceChildren(page);
    previewBox.scrollTop = 0;
    stopPreviewMedia = options.mountMedia(previewBox);
    approvals();
  };
  for (const button of viewButtons) {
    button.addEventListener('click', () => {
      if (button.dataset.view === 'preview') openPreview();
      else {
        showView('edit');
        approvals();
      }
    });
  }

  /* Publish ----------------------------------------------------------------- */

  const setSaving = (value: boolean): void => {
    saving = value;
    body.inert = value;
    groupBar.inert = value;
    form.classList.toggle('is-saving', value);
    for (const button of dialog.querySelectorAll<HTMLButtonElement>(
      '.qe-head button, .qe-foot button',
    )) {
      button.disabled = value;
    }
    submit.textContent = value ? 'Publishing…' : 'Publish';
  };

  const publish = async (): Promise<void> => {
    if (saving || published) return;
    const entity = build();
    if (entity === null) return;
    setSaving(true);
    let message: string;
    try {
      await uploads.publish(
        uploads.pending(entity),
        options.writer,
        entity.title,
        (index, total, filename) =>
          say(
            `Publishing file ${index} of ${total}: ${filename}. Please approve it in Qortal…`,
            'busy',
          ),
      );
      const outcome = await options.save(entity, options.expectedRev, (stage) =>
        say(STAGE_TEXT[stage], 'busy'),
      );
      if (outcome.status === 'saved') {
        setSaving(false);
        destroy();
        return;
      }
      // It is on its way: sending it again would only collide with itself.
      if (outcome.status === 'verification-failed') {
        published = true;
        dirty = false;
      }
      message = describeOutcome(outcome);
    } catch (error) {
      message = `Not published: ${error instanceof Error ? error.message : 'unknown error'}. Your text is still here; you can try again.`;
    }
    setSaving(false);
    submit.disabled = published;
    say(message, 'error');
  };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void publish();
  });
  // Enter in a one-line field must not publish by accident.
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void publish();
    }
  });

  /* Closing ----------------------------------------------------------------- */

  const beforeUnload = (event: BeforeUnloadEvent): void => {
    if (dirty || saving) event.preventDefault();
  };
  window.addEventListener('beforeunload', beforeUnload);

  function destroy(): void {
    if (closed) return;
    closed = true;
    window.removeEventListener('beforeunload', beforeUnload);
    stopPreviewMedia?.();
    for (const control of controls.values()) control.destroy?.();
    removeDialog(dialog);
    uploads.dispose();
    options.onClosed();
  }
  let asking = false;
  const close = async (): Promise<boolean> => {
    if (closed) return true;
    if (saving || asking) return false;
    if (dirty) {
      asking = true;
      const discard = await ask({
        title: 'Close without publishing?',
        text: 'Your changes are not published yet. If you close now, they are lost.',
        confirm: 'Discard changes',
        cancel: 'Keep editing',
        danger: true,
      });
      asking = false;
      if (!discard) return false;
    }
    destroy();
    return true;
  };
  for (const button of dialog.querySelectorAll('[data-action="cancel"]')) {
    button.addEventListener('click', () => void close());
  }
  dialog.addEventListener('cancel', (event) => {
    if (event.target !== dialog) return;
    event.preventDefault();
    void close();
  });
  // A browser may close the dialog on a repeated Escape without asking.
  dialog.addEventListener('close', () => {
    if (closed) return;
    showDialog(dialog);
    void close();
  });

  showGroup(groups.find((group) => group.id === options.group)?.id ?? groups[0]?.id ?? '');
  showView('edit');
  showDialog(dialog);
  approvals();
  // Count the approvals again whenever files were added or removed.
  form.addEventListener('focusout', () => {
    if (statusLine.dataset.kind === 'info') approvals();
  });
  dirty = false;
  if (options.isNew) titleInput?.focus();

  return { busy: () => !closed && (dirty || saving), close, destroy };
}

export function describeOutcome(outcome: SaveOutcome): string {
  switch (outcome.status) {
    case 'saved':
      return 'Published.';
    case 'unauthorized':
      return 'Not published: you are no longer signed in as the owner of this site.';
    case 'invalid':
      return `Not published: ${outcome.errors.join('; ')}`;
    case 'conflict':
      return 'Not published: a newer version of this entry exists on Qortal. Copy your text, reload the page and edit again.';
    case 'read-failed':
      return `Not published: the current version could not be read (${outcome.message}). Please try again.`;
    case 'publish-failed':
      return `Not published: ${outcome.message}. Your text is still here; you can try again.`;
    case 'verification-failed':
      return 'Published, but this node does not show the new version yet. You can close the editor; reload the page in a few minutes to check.';
  }
}
