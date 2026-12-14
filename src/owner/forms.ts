/**
 * Form model of the editor.
 *
 * `FORMS` describes the fields of every entity kind, `toValues` reads an entity
 * into field values and `fromValues` builds the next revision from them. Values
 * keep their structure (rows, image references, HTML); nothing is packed into
 * text, so a `|` or a line break in a title cannot damage the content. Whatever a
 * form does not show is kept from the base entity.
 */

import type {
  AnyEntity,
  ContactColumn,
  EntityKind,
  ImageRef,
  LinkRef,
  SiteEntity,
  SiteUiCopy,
  VideoRef,
} from '../content/schema';
import { SECTION_IDS, isValidSlug } from '../content/schema';
import { checkLink } from '../content/links';
import { siteUi } from '../content/site-ui';
import { blocksToRich, plainToHtml, richToBlocks, richToLines } from '../ui/rich-text';

/** An image that renders as nothing, for places where the schema requires one. */
export const NO_IMAGE: ImageRef = { source: 'placeholder', label: 'No image', alt: 'No image' };

export interface Column {
  readonly label: string;
  readonly kind: 'text' | 'link' | 'toggle' | 'fixed';
  readonly optional?: boolean;
  readonly placeholder?: string;
}

interface FieldBase {
  readonly name: string;
  readonly label: string;
  readonly help?: string;
  readonly required?: boolean;
  /** Short settings go to the side column, the text itself to the main one. */
  readonly side?: boolean;
}

export type PlainField = FieldBase & {
  readonly type: 'text' | 'textarea' | 'checkbox' | 'slug' | 'tags' | 'image' | 'images' | 'video';
};
export type RichField = FieldBase & { readonly type: 'rich'; readonly tools: 'basic' | 'full' };
export type RowsField = FieldBase & {
  readonly type: 'rows';
  readonly columns: readonly Column[];
  /** Exactly one row, without add and remove. */
  readonly single?: boolean;
  /** The rows themselves are set by the app; only their cells change. */
  readonly locked?: boolean;
  readonly addLabel?: string;
};
export type Field = PlainField | RichField | RowsField;

export interface FieldGroup {
  readonly id: string;
  readonly title: string;
  readonly fields: readonly Field[];
}

export interface FormValues {
  readonly text: Record<string, string>;
  readonly flags: Record<string, boolean>;
  readonly rich: Record<string, string>;
  readonly rows: Record<string, readonly (readonly string[])[]>;
  readonly images: Record<string, readonly ImageRef[]>;
  readonly video: Record<string, VideoRef | null>;
}

export interface FieldError {
  readonly field: string;
  readonly message: string;
}

export type FormResult =
  | { readonly ok: true; readonly entity: AnyEntity }
  | { readonly ok: false; readonly errors: readonly FieldError[] };

const LABEL: Column = { label: 'Button text', kind: 'text' };
const LINK: Column = { label: 'Address', kind: 'link' };

const TITLE: Field = { name: 'title', label: 'Title', type: 'text', required: true };
const SLUG: Field = {
  name: 'slug',
  label: 'Page address',
  type: 'slug',
  required: true,
  side: true,
};

function button(name: string, label: string, required = true): RowsField {
  return { name, label, type: 'rows', single: true, required, columns: [LABEL, LINK] };
}

const UI_FIELDS: readonly (readonly [Exclude<keyof SiteUiCopy, 'worksCta'>, string])[] = [
  ['homeLabel', 'Home link'],
  ['portfolioLabel', 'Portfolio link'],
  ['articlesLabel', 'Articles link'],
  ['portfolioIntro', 'Home page: portfolio introduction'],
  ['portfolioEmpty', 'Home page: text when there are no projects'],
  ['viewAllProjects', 'Home page: button to all projects ({count} = number)'],
  ['viewProject', 'Project card: button'],
  ['worksHeading', 'Portfolio page: heading'],
  ['worksNote', 'Portfolio page: introduction'],
  ['worksDescription', 'Portfolio page: search description'],
  ['galleryHeading', 'Project page: gallery heading'],
  ['aboutProjectHeading', 'Project page: description heading'],
  ['openProjectHeading', 'Project page: links heading'],
  ['backToProjects', 'Project page: back button'],
  ['postsHeading', 'Articles page: heading'],
  ['postsNote', 'Articles page: introduction'],
  ['postsDescription', 'Articles page: search description'],
  ['readMore', 'Article card: button'],
  ['notFoundTitle', 'Missing page: browser title'],
  ['notFoundHeading', 'Missing page: heading'],
  ['notFoundMessage', 'Missing page: message ({path} = address)'],
  ['backHome', 'Missing page: button'],
];
const LONG_UI = new Set(['worksNote', 'worksDescription', 'postsNote', 'postsDescription']);

const SITE_GROUPS: readonly FieldGroup[] = [
  {
    id: 'welcome',
    title: 'Welcome',
    fields: [
      { name: 'heroHeading', label: 'Heading', type: 'text', required: true },
      { name: 'heroSubtitle', label: 'Introduction', type: 'rich', tools: 'basic' },
      button('heroPrimary', 'First button'),
      button('heroSecondary', 'Second button'),
    ],
  },
  {
    id: 'brand',
    title: 'Brand',
    fields: [
      { name: 'title', label: 'Site name', type: 'text', required: true },
      { name: 'since', label: 'Text before the name in the footer', type: 'text' },
      { name: 'logo', label: 'Logo', type: 'image' },
      { name: 'mark', label: 'Footer icon', type: 'image' },
    ],
  },
  {
    id: 'menu',
    title: 'Menu and sections',
    fields: [
      {
        name: 'nav',
        label: 'Menu',
        type: 'rows',
        addLabel: 'Add menu item',
        columns: [{ label: 'Text', kind: 'text' }, LINK],
      },
      {
        name: 'sections',
        label: 'Sections of the home page',
        type: 'rows',
        locked: true,
        columns: [
          { label: 'Section', kind: 'fixed' },
          { label: 'Heading', kind: 'text' },
          { label: 'Shown to visitors', kind: 'toggle' },
        ],
      },
    ],
  },
  {
    id: 'contact',
    title: 'Contact',
    fields: [
      { name: 'contactHeading', label: 'Heading', type: 'text', required: true },
      { name: 'contactIntro', label: 'Introduction', type: 'rich', tools: 'basic' },
      {
        name: 'contactRows',
        label: 'Contact details',
        type: 'rows',
        addLabel: 'Add contact detail',
        help: 'Rows with the same group name are shown together.',
        columns: [
          { label: 'Group', kind: 'text' },
          { label: 'Label', kind: 'text' },
          { label: 'Text', kind: 'text' },
          LINK,
        ],
      },
    ],
  },
  {
    id: 'footer',
    title: 'Footer',
    fields: [
      {
        name: 'footerCredit',
        label: 'Credit line',
        type: 'rows',
        addLabel: 'Add text',
        help: 'The parts are joined into one line. Add a space where two parts meet.',
        columns: [
          { label: 'Text', kind: 'text' },
          { label: 'Address (optional)', kind: 'link', optional: true },
        ],
      },
      { name: 'creditNote', label: 'Second line', type: 'text' },
    ],
  },
  {
    id: 'texts',
    title: 'Page texts',
    fields: [
      ...UI_FIELDS.map(([name, label]): PlainField => ({
        name,
        label,
        type: LONG_UI.has(name) ? 'textarea' : 'text',
        required: true,
      })),
      button('worksCta', 'Portfolio page: button'),
    ],
  },
  {
    id: 'search',
    title: 'Browser and search',
    fields: [
      { name: 'metaTitle', label: 'Browser title', type: 'text', required: true },
      { name: 'metaDescription', label: 'Search description', type: 'textarea' },
    ],
  },
];

const single = (id: string, title: string, fields: readonly Field[]): readonly FieldGroup[] => [
  { id, title, fields },
];

export const FORMS: Readonly<Record<EntityKind, readonly FieldGroup[]>> = {
  site: SITE_GROUPS,
  service: single('service', 'Service', [
    TITLE,
    { name: 'summary', label: 'Description', type: 'rich', tools: 'basic', required: true },
    {
      name: 'bullets',
      label: 'What is included',
      type: 'rows',
      addLabel: 'Add point',
      columns: [{ label: 'Point', kind: 'text' }],
    },
    { name: 'icon', label: 'Icon (emoji)', type: 'text', required: true, side: true },
    { ...button('cta', 'Button (optional)', false), side: true },
  ]),
  step: single('step', 'Step', [
    TITLE,
    { name: 'description', label: 'Description', type: 'rich', tools: 'basic', required: true },
    { name: 'illustration', label: 'Illustration', type: 'image', side: true },
  ]),
  work: single('work', 'Project', [
    TITLE,
    {
      name: 'summary',
      label: 'Short summary',
      type: 'rich',
      tools: 'basic',
      required: true,
      help: 'Shown on the project card. One or two sentences work best.',
    },
    { name: 'description', label: 'Description', type: 'rich', tools: 'full', required: true },
    {
      name: 'links',
      label: 'Links to the project',
      type: 'rows',
      addLabel: 'Add link',
      required: true,
      columns: [LABEL, LINK],
    },
    {
      name: 'images',
      label: 'Images',
      type: 'images',
      side: true,
      help: 'The first image is the cover of the project card.',
    },
    { name: 'video', label: 'Video', type: 'video', side: true },
    { name: 'categories', label: 'Categories', type: 'tags', required: true, side: true },
    { name: 'featured', label: 'Show on the home page', type: 'checkbox', side: true },
    SLUG,
  ]),
  price: single('price', 'Package', [
    TITLE,
    { name: 'intro', label: 'Introduction', type: 'rich', tools: 'basic', required: true },
    {
      name: 'lines',
      label: 'What is included',
      type: 'rows',
      addLabel: 'Add point',
      columns: [
        { label: 'Icon', kind: 'text', optional: true, placeholder: '✅' },
        { label: 'Text', kind: 'text' },
      ],
    },
    { name: 'note', label: 'Note', type: 'rich', tools: 'basic', required: true },
    { ...button('cta', 'Button'), side: true },
  ]),
  article: single('article', 'Article', [
    TITLE,
    {
      name: 'summary',
      label: 'Short summary',
      type: 'rich',
      tools: 'basic',
      required: true,
      help: 'Shown in the article list and above the article.',
    },
    { name: 'body', label: 'Article', type: 'rich', tools: 'full', required: true },
    { name: 'heroImage', label: 'Cover image', type: 'image', side: true },
    { name: 'tags', label: 'Tags', type: 'tags', side: true },
    SLUG,
  ]),
};

export function fieldsOf(kind: EntityKind): readonly Field[] {
  return FORMS[kind].flatMap((group) => group.fields);
}

/* ------------------------------------------------------------------------ */
/* Entity -> values                                                          */
/* ------------------------------------------------------------------------ */

export function emptyValues(): FormValues {
  return { text: {}, flags: {}, rich: {}, rows: {}, images: {}, video: {} };
}

const linkRow = (link: LinkRef | undefined): string[][] =>
  link === undefined ? [] : [[link.label, link.href]];
const shownImage = (image: ImageRef): ImageRef[] =>
  image.source === 'placeholder' && image.label === NO_IMAGE.alt ? [] : [image];

export function toValues(entity: AnyEntity): FormValues {
  const values = emptyValues();
  const { text, flags, rich, rows, images, video } = values;
  const formatted = (field: string, plain: string): void => {
    rich[field] = entity.richText?.[field] ?? plainToHtml(plain);
  };
  text.title = entity.title;

  switch (entity.kind) {
    case 'site': {
      const p = entity.payload;
      const ui = siteUi(entity);
      text.title = p.brand.name;
      text.since = p.brand.since;
      text.heroHeading = p.hero.heading;
      text.contactHeading = p.contact.heading;
      text.creditNote = p.footer.creditNote;
      text.metaTitle = p.meta.title;
      text.metaDescription = p.meta.description;
      for (const [name] of UI_FIELDS) text[name] = ui[name];
      formatted('heroSubtitle', p.hero.subtitle);
      formatted('contactIntro', p.contact.intro);
      images.logo = shownImage(p.logo);
      images.mark = shownImage(p.mark);
      rows.heroPrimary = linkRow(p.hero.primaryCta);
      rows.heroSecondary = linkRow(p.hero.secondaryCta);
      rows.worksCta = linkRow(ui.worksCta);
      rows.nav = p.nav.map((item) => [item.label, item.href]);
      rows.sections = p.sections.map((item) => [item.id, item.label, String(item.visible)]);
      rows.contactRows = p.contact.columns.flatMap((column) =>
        column.rows.map((row) => [column.title, row.label, row.value, row.href]),
      );
      rows.footerCredit = p.footer.credit.map((part) => [part.text, part.href ?? '']);
      break;
    }
    case 'service': {
      const p = entity.payload;
      text.icon = p.icon;
      formatted('summary', p.summary);
      rows.bullets = p.bullets.map((bullet) => [bullet]);
      rows.cta = linkRow(p.cta);
      break;
    }
    case 'step':
      formatted('description', entity.payload.description);
      images.illustration = shownImage(entity.payload.illustration);
      break;
    case 'work': {
      const p = entity.payload;
      text.slug = p.slug;
      flags.featured = p.featured;
      formatted('summary', p.summary);
      formatted('description', p.description.join('\n'));
      rows.categories = p.categories.map((item) => [item]);
      rows.links = p.links.map((link) => [link.label, link.href]);
      images.images = p.images.flatMap(shownImage);
      video.video = p.video ?? null;
      break;
    }
    case 'price': {
      const p = entity.payload;
      formatted('intro', p.intro);
      formatted('note', p.note);
      rows.lines = p.lines.map((line) => [line.icon, line.text]);
      rows.cta = linkRow(p.cta);
      break;
    }
    case 'article': {
      const p = entity.payload;
      text.slug = p.slug;
      formatted('summary', p.summary);
      rich.body = entity.richText?.body ?? blocksToRich(p.blocks);
      images.heroImage = shownImage(p.heroImage);
      rows.tags = p.tags.map((item) => [item]);
      break;
    }
  }
  return values;
}

/* ------------------------------------------------------------------------ */
/* Values -> next revision                                                   */
/* ------------------------------------------------------------------------ */

/** Complete rows of a field with checked addresses; empty rows are dropped. */
function readRows(field: RowsField, values: FormValues, errors: FieldError[]): string[][] {
  const result: string[][] = [];
  const typed = (column: Column): boolean => column.kind === 'text' || column.kind === 'link';
  for (const row of values.rows[field.name] ?? []) {
    const entered = field.columns.some(
      (column, index) => typed(column) && (row[index] ?? '').trim() !== '',
    );
    if (!entered && field.locked !== true) continue;
    result.push(
      field.columns.map((column, index) => {
        const cell = row[index] ?? '';
        if (cell.trim() === '') {
          if (column.optional !== true) {
            errors.push({
              field: field.name,
              message: `${field.label}: fill in "${column.label}".`,
            });
          }
          return '';
        }
        if (column.kind !== 'link') return cell;
        const link = checkLink(cell);
        if (link.ok) return link.href;
        errors.push({ field: field.name, message: `${field.label}: ${link.error}` });
        return cell;
      }),
    );
  }
  return result;
}

export function fromValues(
  base: AnyEntity,
  values: FormValues,
  stamp: number,
  expectedRev: number | null,
): FormResult {
  const errors: FieldError[] = [];
  const rows: Record<string, string[][]> = {};
  const richText: Record<string, string> = { ...base.richText };
  const text = (name: string): string => (values.text[name] ?? '').trim();
  const plain = (name: string): string => richToLines(values.rich[name] ?? '').join('\n');
  const title = text('title');
  /** Every image needs a description; the title is the best guess. */
  const named = (ref: ImageRef): ImageRef =>
    ref.alt.trim() === '' ? { ...ref, alt: title || 'Image' } : ref;
  const image = (name: string): ImageRef => named(values.images[name]?.[0] ?? NO_IMAGE);
  const link = (name: string): LinkRef | undefined => links(name)[0];
  const links = (name: string): LinkRef[] =>
    (rows[name] ?? []).map(([label = '', href = '']) => ({ label: label.trim(), href }));
  const list = (name: string): string[] =>
    (values.rows[name] ?? []).map((row) => (row[0] ?? '').trim()).filter((item) => item !== '');

  for (const field of fieldsOf(base.kind)) {
    const { name, label } = field;
    const before = errors.length;
    let missing = false;
    switch (field.type) {
      case 'rows': {
        const complete = readRows(field, values, errors);
        rows[name] = complete;
        missing = complete.length === 0;
        break;
      }
      case 'rich':
        richText[name] = values.rich[name] ?? '';
        missing = plain(name) === '';
        break;
      case 'tags':
        missing = list(name).length === 0;
        break;
      case 'text':
      case 'textarea':
      case 'slug':
        missing = text(name) === '';
        break;
      default:
        break;
    }
    if (errors.length > before) continue;
    if (field.required === true && missing) {
      errors.push({ field: name, message: `Please fill in “${label}”.` });
    } else if (field.type === 'slug' && !isValidSlug(text(name))) {
      errors.push({
        field: name,
        message: `${label}: use lowercase letters, digits and single dashes.`,
      });
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  let payload: unknown;
  switch (base.kind) {
    case 'site': {
      const p = base.payload;
      const currentUi = siteUi(base);
      const ui: Record<string, unknown> = { ...currentUi };
      for (const [name] of UI_FIELDS) ui[name] = text(name);
      ui.worksCta = link('worksCta') ?? currentUi.worksCta;
      payload = {
        ...p,
        brand: { ...p.brand, name: title, since: text('since') },
        logo: image('logo'),
        mark: image('mark'),
        nav: links('nav'),
        sections: readSections(rows.sections ?? []),
        hero: {
          ...p.hero,
          heading: text('heroHeading'),
          subtitle: plain('heroSubtitle'),
          primaryCta: link('heroPrimary'),
          secondaryCta: link('heroSecondary'),
        },
        contact: {
          ...p.contact,
          heading: text('contactHeading'),
          intro: plain('contactIntro'),
          columns: readColumns(rows.contactRows ?? []),
        },
        footer: {
          credit: (rows.footerCredit ?? []).map(([part = '', href = '']) =>
            href === '' ? { text: part } : { text: part, href },
          ),
          creditNote: text('creditNote'),
        },
        meta: { title: text('metaTitle'), description: text('metaDescription') },
        ui,
      };
      break;
    }
    case 'service': {
      const cta = link('cta');
      payload = {
        summary: plain('summary'),
        bullets: list('bullets'),
        icon: text('icon'),
        ...(cta === undefined ? {} : { cta }),
      };
      break;
    }
    case 'step':
      payload = { description: plain('description'), illustration: image('illustration') };
      break;
    case 'work': {
      const video = values.video.video ?? null;
      payload = {
        slug: text('slug'),
        summary: plain('summary'),
        description: richToLines(values.rich.description ?? ''),
        categories: list('categories'),
        images: (values.images.images ?? []).map(named),
        ...(video === null
          ? {}
          : { video: video.title.trim() === '' ? { ...video, title } : video }),
        links: links('links'),
        featured: values.flags.featured === true,
      };
      break;
    }
    case 'price':
      payload = {
        intro: plain('intro'),
        lines: (rows.lines ?? []).map(([icon = '', body = '']) => ({
          icon: icon.trim(),
          text: body.trim(),
        })),
        cta: link('cta'),
        note: plain('note'),
      };
      break;
    case 'article':
      payload = {
        slug: text('slug'),
        summary: plain('summary'),
        heroImage: image('heroImage'),
        blocks: richToBlocks(values.rich.body ?? ''),
        tags: list('tags'),
      };
      break;
  }

  const entity = {
    ...base,
    rev: (expectedRev ?? 0) + 1,
    updatedAt: stamp,
    title,
    payload,
    richText,
  } as AnyEntity;
  return { ok: true, entity };
}

function readSections(rows: readonly string[][]): SiteEntity['payload']['sections'] {
  return SECTION_IDS.map((id) => {
    const row = rows.find((item) => item[0] === id);
    return { id, label: (row?.[1] ?? id).trim(), visible: row?.[2] === 'true' };
  });
}

function readColumns(rows: readonly string[][]): ContactColumn[] {
  const columns = new Map<string, { label: string; value: string; href: string }[]>();
  for (const [group = '', label = '', value = '', href = ''] of rows) {
    const key = group.trim();
    const column = columns.get(key) ?? [];
    column.push({ label: label.trim(), value: value.trim(), href });
    columns.set(key, column);
  }
  return [...columns].map(([title, items]) => ({ title, rows: items }));
}
