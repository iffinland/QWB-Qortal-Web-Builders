/**
 * Owner tools: the controls beside the content, and what they do.
 *
 * `main.ts` loads this module only after the owner signed in; visitors never
 * download it. Every change goes through `saveEntity`, which checks the owner, the
 * schema and the revision, and reads the published entry back.
 */

import '../styles/owner.css';

import { movedOrder, newIdentifier } from '../content/edit';
import type { ContentLoadResult } from '../content/repository';
import { publicBundle, sortForDisplay } from '../content/repository';
import type { SaveDeps } from '../content/save';
import { confirmPublished, saveEntity } from '../content/save';
import type {
  AnyEntity,
  CollectionKey,
  ContentBundle,
  EntityKind,
  SectionId,
  SiteEntity,
} from '../content/schema';
import { COLLECTION_KINDS, SCHEMA_VERSION } from '../content/schema';
import { showToast } from '../ui/toast';
import { renderFooter } from '../views/footer';
import { createHomeView } from '../views/home';
import { renderStepCard } from '../views/how-it-works';
import { createPostView } from '../views/post-page';
import { renderPriceCard } from '../views/pricing';
import { renderServiceCard } from '../views/services';
import { createWorkView } from '../views/work-page';
import { ask } from './dialog';
import type { Editor } from './editor';
import { KIND_LABELS, describeOutcome, openEditor } from './editor';
import { NO_IMAGE } from './forms';
import { icon } from './icons';

export interface OwnerToolsOptions {
  readonly app: HTMLElement;
  readonly deps: Omit<SaveDeps, 'onStage'>;
  readonly content: () => ContentLoadResult;
  /** Receives every published entry; the app shows it at once. */
  readonly onSaved: (entity: AnyEntity) => void;
  readonly mountMedia: (root: HTMLElement) => () => void;
  readonly now?: () => number;
  readonly random?: () => string;
}

export interface OwnerTools {
  /** Adds the controls to the freshly rendered page. */
  decorate(): void;
  editSite(group?: string): void;
  isEditing(): boolean;
  /** True when leaving the page now would lose something. */
  isBusy(): boolean;
  /** Closes the editor, asking first when needed. */
  closeEditor(): Promise<boolean>;
  dispose(): void;
}

const KEYS = Object.keys(COLLECTION_KINDS) as readonly CollectionKey[];

/** Starting values of a new entry. The form asks for whatever is still empty. */
const EMPTY_PAYLOADS: Readonly<Record<Exclude<EntityKind, 'site'>, object>> = {
  service: {
    summary: '',
    bullets: [],
    icon: '✨',
    cta: { label: 'Request a free quote', href: '#/quote' },
  },
  step: { description: '', illustration: NO_IMAGE },
  work: {
    slug: '',
    summary: '',
    description: [],
    categories: [],
    images: [],
    links: [{ label: 'Open the project', href: 'qortal://APP/' }],
    featured: true,
  },
  price: {
    intro: '',
    lines: [],
    cta: { label: 'Request a free quote', href: '#/quote' },
    note: '',
  },
  article: { slug: '', summary: '', heroImage: NO_IMAGE, blocks: [], tags: [] },
};

const SITE_GROUP: Readonly<Partial<Record<SectionId, string>>> = {
  hero: 'welcome',
  contact: 'contact',
};
const SECTION_COLLECTION: Readonly<Partial<Record<SectionId, CollectionKey>>> = {
  services: 'services',
  portfolio: 'works',
  'how-it-works': 'steps',
  pricing: 'prices',
};

export function createOwnerTools(options: OwnerToolsOptions): OwnerTools {
  const now = options.now ?? Date.now;
  const random = options.random ?? (() => Math.random().toString(36).slice(2, 6).padEnd(4, '0'));
  const { app, deps } = options;
  let editor: Editor | null = null;
  let working = false;

  const raw = (): ContentBundle => options.content().raw;

  /** The revision of each entry that this page published last. */
  const lastSent = new Map<string, number>();

  /**
   * Records a publish. One that the node did not show yet is checked in the
   * background, and the owner hears of it only if it went wrong. A later
   * publish of the same entry replaces that check with its own.
   */
  const afterSave = (entity: AnyEntity, confirmed: boolean): void => {
    lastSent.set(entity.id, entity.rev);
    if (confirmed) return;
    void confirmPublished(deps, entity).then((result) => {
      if (lastSent.get(entity.id) !== entity.rev) return;
      if (result === 'different') {
        showToast('A change did not arrive as published', {
          detail: `Qortal now shows another version of “${entity.title}”. Reload the page and check it.`,
          kind: 'error',
          durationMs: 20_000,
        });
      } else if (result === 'not-yet') {
        showToast('Qortal has not confirmed a change yet', {
          detail: `“${entity.title}” was sent, but this node does not show it after ten minutes. Reload the page later to check it.`,
          kind: 'error',
          durationMs: 20_000,
        });
      }
    });
  };
  const publishedText = (confirmed: boolean): string =>
    confirmed
      ? 'Saved on Qortal and checked.'
      : 'Sent to Qortal. It appears for everyone within a few minutes; you can keep working.';
  const publishedRev = (entity: AnyEntity): number | null =>
    options.content().publishedIds.includes(entity.id) ? entity.rev : null;

  /* Editing ----------------------------------------------------------------- */

  const edit = (base: AnyEntity, isNew: boolean, group?: string): void => {
    if (editor !== null || working) return;
    if (options.content().unreadIds.includes(base.id)) {
      showToast('This text is still loading', {
        detail: 'Please reload the page in a moment, then edit.',
        kind: 'error',
      });
      return;
    }
    const key = KEYS.find((item) => COLLECTION_KINDS[item] === base.kind);
    editor = openEditor({
      base,
      isNew,
      expectedRev: isNew ? null : publishedRev(base),
      name: deps.name,
      writer: deps.writer,
      now,
      ...(group === undefined ? {} : { group }),
      links: siteLinks(raw()),
      slugTaken: (slug) =>
        key !== undefined &&
        raw()[key].some(
          (entity) =>
            entity.id !== base.id &&
            entity.state === 'active' &&
            'slug' in entity.payload &&
            entity.payload.slug === slug,
        ),
      preview: (entity) => previewOf(raw(), entity),
      mountMedia: options.mountMedia,
      save: async (entity, expectedRev, onStage) => {
        const outcome = await saveEntity({ ...deps, onStage }, entity, expectedRev);
        if (outcome.status === 'saved') {
          // The editor closes first; then the page shows the new version.
          setTimeout(() => {
            options.onSaved(outcome.entity);
            showToast(isNew ? 'Published!' : 'Changes published!', {
              detail: publishedText(outcome.confirmed),
            });
            afterSave(outcome.entity, outcome.confirmed);
          });
        }
        return outcome;
      },
      onClosed: () => {
        editor = null;
      },
    });
  };

  const createNew = (key: CollectionKey): void => {
    const kind = COLLECTION_KINDS[key];
    const stamp = now();
    const last = Math.max(0, ...raw()[key].map((entity) => entity.order));
    const base = {
      schema: SCHEMA_VERSION,
      id: newIdentifier(kind, 'new', stamp, random()),
      kind,
      rev: 0,
      state: 'active',
      hidden: false,
      createdAt: stamp,
      updatedAt: stamp,
      deletedAt: null,
      order: Math.floor(last / 10) * 10 + 10,
      title: '',
      payload: EMPTY_PAYLOADS[kind],
    } as unknown as AnyEntity;
    edit(base, true);
  };

  /* Quick changes ------------------------------------------------------------ */

  /** Publishes one changed property without opening the editor. */
  const change = async (
    entity: AnyEntity,
    properties: Partial<AnyEntity>,
    done: string,
  ): Promise<void> => {
    if (working || editor !== null) return;
    working = true;
    app.classList.add('qo-working');
    const expectedRev = publishedRev(entity);
    const next = {
      ...entity,
      ...properties,
      rev: (expectedRev ?? 0) + 1,
      updatedAt: now(),
    } as AnyEntity;
    showToast('Publishing…', {
      detail: 'Please approve it in Qortal.',
      kind: 'progress',
      durationMs: 600_000,
    });
    try {
      const outcome = await saveEntity(deps, next, expectedRev);
      if (outcome.status === 'saved') {
        options.onSaved(outcome.entity);
        showToast(done, outcome.confirmed ? {} : { detail: publishedText(false) });
        afterSave(outcome.entity, outcome.confirmed);
      } else {
        showToast(
          outcome.status === 'verification-failed' ? 'Published, not visible yet' : 'Not published',
          { detail: describeOutcome(outcome), kind: 'error' },
        );
      }
    } finally {
      working = false;
      app.classList.remove('qo-working');
    }
  };

  const toggleHidden = (entity: AnyEntity): void =>
    void change(
      entity,
      { hidden: !entity.hidden },
      entity.hidden ? 'Visible to visitors again' : 'Hidden from visitors',
    );
  const remove = async (entity: AnyEntity): Promise<void> => {
    if (working || editor !== null) return;
    const confirmed = await ask({
      title: `Delete “${entity.title}”?`,
      text: 'It disappears from the site and cannot be restored here. To take it away for a while, use Hide instead.',
      confirm: 'Delete',
      danger: true,
    });
    if (confirmed) await change(entity, { state: 'deleted', deletedAt: now() }, 'Deleted');
  };
  const toggleSection = (id: SectionId): void => {
    const { site } = raw();
    const section = site.payload.sections.find((item) => item.id === id);
    const sections = site.payload.sections.map((item) =>
      item.id === id ? { ...item, visible: !item.visible } : item,
    );
    changeSite(
      site,
      { sections },
      section?.visible === false ? 'Section is visible again' : 'Section hidden from visitors',
    );
  };
  const toggleFooter = (): void => {
    const { site } = raw();
    const footerVisible = site.payload.footerVisible === false;
    changeSite(
      site,
      { footerVisible },
      footerVisible ? 'Footer is visible again' : 'Footer hidden',
    );
  };
  const changeSite = (
    site: SiteEntity,
    payload: Partial<SiteEntity['payload']>,
    done: string,
  ): void => {
    if (options.content().unreadIds.includes(site.id)) return edit(site, false);
    void change(site, { payload: { ...site.payload, ...payload } }, done);
  };

  /* Controls on the page ------------------------------------------------------ */

  const button = (
    action: string,
    label: string,
    run: () => void,
    iconName?: string,
  ): HTMLButtonElement => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = `qo-btn${iconName === undefined ? '' : ' qo-btn--icon'}`;
    element.dataset.action = action;
    if (iconName === undefined) element.textContent = label;
    else {
      element.innerHTML = icon(iconName);
      element.title = label;
      element.setAttribute('aria-label', label);
    }
    element.addEventListener('click', run);
    return element;
  };
  const bar = (label: string, ...buttons: readonly HTMLElement[]): HTMLElement => {
    const element = document.createElement('div');
    element.className = 'qo-bar';
    element.setAttribute('role', 'group');
    element.setAttribute('aria-label', label);
    element.append(...buttons);
    return element;
  };
  const place = (target: HTMLElement, element: HTMLElement): void => {
    (target.querySelector(':scope > .container') ?? target).prepend(element);
  };

  const decorateEntries = (): void => {
    for (const key of KEYS) {
      const targets = [
        ...app.querySelectorAll<HTMLElement>(`[data-owner-collection="${key}"][data-owner-id]`),
      ];
      const shown = targets.flatMap(
        (target) => raw()[key].find((entity) => entity.id === target.dataset.ownerId) ?? [],
      );
      targets.forEach((target) => {
        const entity = shown.find((item) => item.id === target.dataset.ownerId);
        if (entity === undefined) return;
        const buttons = [button('edit', 'Edit', () => edit(entity, false))];
        for (const [direction, label, iconName] of [
          ['up', 'Move earlier', 'left'],
          ['down', 'Move later', 'right'],
        ] as const) {
          const order = movedOrder(shown, entity.id, direction);
          if (order === null) continue;
          buttons.push(
            button(
              `move-${direction}`,
              label,
              () => void change(entity, { order }, 'Moved'),
              iconName,
            ),
          );
        }
        buttons.push(
          button('toggle-hidden', 'Hide', () => toggleHidden(entity)),
          button('delete', 'Delete', () => void remove(entity), 'remove'),
        );
        place(target, bar(`Change ${entity.title}`, ...buttons));
      });
    }
  };

  const addButton = (key: CollectionKey): HTMLButtonElement => {
    const element = button('new', `+ Add ${KIND_LABELS[COLLECTION_KINDS[key]]}`, () =>
      createNew(key),
    );
    element.dataset.collection = key;
    return element;
  };

  const decorateSections = (): void => {
    const { site } = raw();
    for (const section of site.payload.sections) {
      const target = app.querySelector<HTMLElement>(`#${section.id}`);
      if (target === null) continue;
      const buttons: HTMLElement[] = [];
      const group = SITE_GROUP[section.id];
      if (group !== undefined) {
        buttons.push(button('edit-site', 'Edit', () => edit(raw().site, false, group)));
      }
      const key = SECTION_COLLECTION[section.id];
      if (key !== undefined) buttons.push(addButton(key));
      buttons.push(
        button('toggle-section', section.visible ? 'Hide section' : 'Show section', () =>
          toggleSection(section.id),
        ),
      );
      place(target, bar(`Change section ${section.label}`, ...buttons));
      target.classList.toggle('qo-hidden', !section.visible);
    }
    for (const [selector, key] of [
      ['.works-section', 'works'],
      ['.posts-section', 'articles'],
    ] as const) {
      const target = app.querySelector<HTMLElement>(selector);
      if (target !== null) place(target, bar('Add', addButton(key)));
    }
    const footer = app.querySelector<HTMLElement>('.site-footer');
    if (footer !== null) {
      const visible = site.payload.footerVisible !== false;
      place(
        footer,
        bar(
          'Change footer',
          button('edit-site', 'Edit', () => edit(raw().site, false, 'footer')),
          button('toggle-footer', visible ? 'Hide footer' : 'Show footer', toggleFooter),
        ),
      );
      footer.classList.toggle('qo-hidden', !visible);
    }
  };

  const decorateHiddenList = (): void => {
    const hidden = KEYS.flatMap((key) =>
      raw()[key].filter((entity: AnyEntity) => entity.hidden && entity.state === 'active'),
    );
    if (hidden.length === 0) return;
    const details = document.createElement('details');
    details.className = 'qo-hidden-list container';
    const summary = document.createElement('summary');
    summary.textContent = `Hidden from visitors (${hidden.length})`;
    details.append(summary);
    for (const entity of hidden) {
      const name = document.createElement('span');
      name.textContent = `${entity.title} – ${KIND_LABELS[entity.kind]}`;
      details.append(
        bar(
          `Change ${entity.title}`,
          name,
          button('toggle-hidden', 'Show', () => toggleHidden(entity)),
          button('edit', 'Edit', () => edit(entity, false)),
          button('delete', 'Delete', () => void remove(entity), 'remove'),
        ),
      );
    }
    app.querySelector('main')?.append(details);
  };

  return {
    decorate: () => {
      decorateEntries();
      decorateSections();
      decorateHiddenList();
    },
    editSite: (group) => edit(raw().site, false, group),
    isEditing: () => editor !== null || working,
    isBusy: () => editor?.busy() ?? false,
    closeEditor: () => editor?.close() ?? Promise.resolve(true),
    dispose: () => editor?.destroy(),
  };
}

/** Addresses inside the site, as suggestions for link fields. */
function siteLinks(content: ContentBundle): { label: string; href: string }[] {
  const visible = (entity: AnyEntity): boolean => entity.state === 'active' && !entity.hidden;
  return [
    { label: 'Front page', href: '#/' },
    ...content.site.payload.sections
      .filter((section) => section.id !== 'hero')
      .map((section) => ({ label: section.label, href: `#${section.id}` })),
    { label: 'Request a free quote', href: '#/quote' },
    { label: 'All projects', href: '#/works' },
    { label: 'All articles', href: '#/posts' },
    ...content.works
      .filter(visible)
      .map((work) => ({ label: work.title, href: `#/work/${work.payload.slug}` })),
    ...content.articles
      .filter(visible)
      .map((article) => ({ label: article.title, href: `#/post/${article.payload.slug}` })),
  ];
}

/** How visitors will see the entry. */
function previewOf(content: ContentBundle, entity: AnyEntity): string {
  const bundle = publicBundle(content);
  const cards = (html: string): string =>
    `<div class="container section-padding"><div class="row justify-content-center">${html}</div></div>`;
  switch (entity.kind) {
    case 'site':
      return `${createHomeView({ ...bundle, site: entity }).html}${renderFooter(entity)}`;
    case 'service':
      return cards(renderServiceCard(entity));
    case 'step': {
      const others = content.steps.filter((step) => step.id !== entity.id && !step.hidden);
      const position = sortForDisplay([...others, entity]).indexOf(entity);
      return cards(renderStepCard(entity, position + 1));
    }
    case 'price':
      return cards(renderPriceCard(entity));
    case 'work':
      return createWorkView(bundle, entity).html;
    case 'article':
      return createPostView(bundle, entity).html;
  }
}
