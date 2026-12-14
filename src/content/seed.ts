/**
 * Built-in starting content.
 *
 * The app shows it until the owner publishes a changed version of an entry on QDN
 * (see `qdn-source.ts`). It names no prices: every project is quoted separately.
 * The sources of the pictures are listed in docs/attribution.md.
 */

import type {
  ArticleEntity,
  ContentBundle,
  PriceEntity,
  ServiceEntity,
  SiteEntity,
  StepEntity,
  WorkEntity,
} from './schema';
import { SCHEMA_VERSION, identifierPrefixFor } from './schema';
import { DEFAULT_SITE_UI } from './site-ui';
import { OWNER_QMAIL } from './contact-link';
import type { EntityKind } from './schema';

/** Deterministic timestamps: the seed snapshot is not "created over time". */
const SEED_AT = 1789430400000; // 2026-09-15T00:00:00Z
const SEED_TS36 = SEED_AT.toString(36);

/** Builds a seed identifier that satisfies the identifier policy. */
function seedId(kind: EntityKind, slug: string, random: string): string {
  return `${identifierPrefixFor(kind)}${slug}-${SEED_TS36}-${random}`;
}

const QDN_SELF = 'qortal://WEBSITE/Qortal%20Web%20Builders';
const QDN_TEMPLATE_GALLERY = 'qortal://WEBSITE/HTML-web';
const QDN_GROUP = 'qortal://use-group/action-join/groupid-745';
const QDN_QMAIL = OWNER_QMAIL;
const QUOTE_PAGE = '#/quote';
const WORDPRESS_PAGE = '#/post/wordpress-to-qortal';

function base<K extends EntityKind>(kind: K, id: string, order: number, title: string) {
  return {
    schema: SCHEMA_VERSION,
    id,
    kind,
    rev: 1,
    state: 'active' as const,
    hidden: false,
    createdAt: SEED_AT,
    updatedAt: SEED_AT,
    deletedAt: null,
    order,
    title,
  };
}

/* -------------------------------------------------------------------------- */
/* site                                                                        */
/* -------------------------------------------------------------------------- */

const site: SiteEntity = {
  ...base('site', 'qwb_site_v1', 10, 'Qortal Web Builders'),
  payload: {
    brand: {
      name: 'Qortal Web Builders',
      tagline: 'Custom websites and custom Qortal apps, built around your project.',
      since: 'since 2025',
    },
    logo: {
      source: 'bundled',
      src: 'asset:logo',
      alt: 'Qortal Web Builders logo: the QWB emblem above the Qortal Web Builders wordmark',
    },
    mark: {
      source: 'bundled',
      src: 'asset:mark',
      alt: 'Qortal Web Builders icon: the QWB hexagon',
    },
    nav: [
      { label: 'Services', href: '#services' },
      { label: 'Portfolio', href: '#portfolio' },
      { label: 'How it works', href: '#how-it-works' },
      { label: 'Pricing', href: '#pricing' },
      { label: 'Articles', href: '#/posts' },
      { label: 'Contact', href: '#contact' },
    ],
    hero: {
      heading: 'Custom websites and Qortal apps, built around your project',
      subtitle:
        'We design and build individually tailored websites and Qortal applications: visual identity, layout, functions and behaviour shaped around what your project actually needs.',
      primaryCta: { label: 'Request a free quote', href: QUOTE_PAGE },
      secondaryCta: { label: 'See our portfolio', href: '#portfolio' },
    },
    sections: [
      { id: 'hero', label: 'Home', visible: true },
      { id: 'services', label: 'Services', visible: true },
      { id: 'portfolio', label: 'Portfolio', visible: true },
      { id: 'how-it-works', label: 'How It Works', visible: true },
      { id: 'pricing', label: 'Pricing & Quotes', visible: true },
      { id: 'contact', label: 'Contact', visible: true },
    ],
    contact: {
      heading: 'Contact',
      intro:
        'Send us a Q-Mail to request a free, no-obligation quote, or ask a question in the Qortal Web Builders group.',
      columns: [
        {
          title: 'Write to us',
          rows: [
            { label: 'Free quote', value: 'Describe your project', href: QUOTE_PAGE },
            { label: 'Q-Mail', value: 'Open Q-Mail', href: QDN_QMAIL },
          ],
        },
        {
          title: 'Community',
          rows: [{ label: 'Group', value: 'Qortal Web Builders (ID 745)', href: QDN_GROUP }],
        },
      ],
    },
    footer: {
      credit: [
        {
          text: 'Hosted on the Qortal Data Network (QDN). This site does not use cookies. Built by ',
        },
        { text: 'Qortal Web Builders', href: QDN_SELF },
        { text: '.' },
      ],
      creditNote: 'Custom websites, custom Qortal apps and design work by Qortal Web Builders.',
    },
    meta: {
      title: 'QWB - Qortal Web Builders | Custom websites and Qortal apps',
      description:
        'Qortal Web Builders designs and builds custom websites and custom Qortal apps, shaped around each project’s visual and functional requirements. Request a free quote.',
    },
    ui: DEFAULT_SITE_UI,
  },
};

/* -------------------------------------------------------------------------- */
/* services                                                                    */
/* -------------------------------------------------------------------------- */

const services: readonly ServiceEntity[] = [
  {
    ...base('service', seedId('service', 'custom-websites', 'b1'), 10, 'Custom Websites'),
    payload: {
      summary:
        'Static websites and Web2-to-Qortal recreations, designed for your project and published on the Qortal Data Network.',
      bullets: [
        'Static websites designed from scratch: layout, colours, typography and content',
        'Web2-to-Qortal recreations: an existing website rebuilt as a Qortal-hosted site',
        'Responsive layouts that work on phones, tablets and desktops',
        'Hosted on QDN, so no hosting account is needed',
      ],
      icon: '🌐',
      cta: { label: 'Request a free quote', href: QUOTE_PAGE },
    },
  },
  {
    ...base('service', seedId('service', 'custom-qortal-apps', 'b2'), 20, 'Custom Qortal Apps'),
    payload: {
      summary:
        'QDN-hosted applications with the functions your project needs, from a focused tool to an app with owner-managed content.',
      bullets: [
        'Applications that read and publish QDN data through Qortal platform APIs',
        'Owner-only editing, so you can update texts, projects and articles yourself',
        'Integrations with Qortal features such as Q-Mail links and groups',
        'Built and tested for the Qortal host environment',
      ],
      icon: '🧩',
      cta: { label: 'Request a free quote', href: QUOTE_PAGE },
    },
  },
  {
    ...base('service', seedId('service', 'wordpress-to-qortal', 'b3'), 30, 'WordPress to Qortal'),
    payload: {
      summary:
        'Move an existing WordPress site to the Qortal Data Network and keep writing in an editor that feels familiar.',
      bullets: [
        'Posts, pages, categories, tags and images are carried over',
        'Every published file is read back and compared with the original',
        'You publish under your own Qortal name, with your own keys',
        'An admin area for new posts and pages, inside Qortal',
      ],
      icon: '📦',
      cta: { label: 'See how it works', href: WORDPRESS_PAGE },
    },
  },
];

/* -------------------------------------------------------------------------- */
/* how it works                                                               */
/* -------------------------------------------------------------------------- */

const steps: readonly StepEntity[] = [
  {
    ...base('step', seedId('step', 'tell-us', 'c1'), 10, 'Tell us about your project'),
    payload: {
      description:
        'Share your goal, your audience, the visual direction and the functions you need. We plan the work before any code is written.',
      illustration: {
        source: 'bundled',
        src: 'asset:planning',
        alt: 'Illustration of a designer and a developer planning a website layout together',
      },
    },
  },
  {
    ...base('step', seedId('step', 'design-and-build', 'c2'), 20, 'We design and build'),
    payload: {
      description:
        'We build a first version you can review inside a Qortal host, then refine it with you until the result is right.',
      illustration: {
        source: 'bundled',
        src: 'asset:design',
        alt: 'Illustration of a designer reviewing and reshaping a website layout',
      },
    },
  },
  {
    ...base('step', seedId('step', 'launch-and-handover', 'c3'), 30, 'Launch and handover'),
    payload: {
      description:
        'We run final checks and hand over the finished work, ready to be published under your own Qortal account.',
      illustration: {
        source: 'bundled',
        src: 'asset:handover',
        alt: 'Illustration of a finished project being handed over',
      },
    },
  },
];

/* -------------------------------------------------------------------------- */
/* works (portfolio): the owner's published list                              */
/* -------------------------------------------------------------------------- */

type WorkSeed = {
  readonly slug: string;
  readonly title: string;
  readonly categories: readonly string[];
  readonly href: string;
  readonly featured: boolean;
  readonly summary: string;
  readonly description?: readonly string[];
  readonly link?: string;
  readonly order?: number;
};

const workSeeds: readonly WorkSeed[] = [
  {
    slug: 'asot-a-state-of-trance',
    title: 'ASOT | A State Of Trance',
    categories: ['Custom website'],
    href: 'qortal://WEBSITE/ASOT%20-%20A%20State%20Of%20Trance',
    featured: true,
    summary: 'A custom website published on the Qortal Data Network.',
  },
  {
    slug: 'html-web-gallery',
    title: 'HTML web @ Qortal Web Builders',
    categories: ['Website', 'Template gallery'],
    href: QDN_TEMPLATE_GALLERY,
    featured: true,
    summary: 'Our HTML template gallery, published as a Qortal website.',
  },
  {
    slug: 'iffi-vaba-mees',
    title: 'iffi vaba mees',
    categories: ['Custom website'],
    href: 'qortal://WEBSITE/iffi%20vaba%20mees',
    featured: true,
    summary: 'A custom personal website published on the Qortal Data Network.',
  },
  {
    slug: 'qortal-suomi-finland',
    title: 'Qortal Suomi - Finland',
    categories: ['Content website'],
    href: 'qortal://WEBSITE/Suomi%20-%20Finland',
    featured: false,
    summary: 'A content website for the Qortal community in Finland.',
  },
  {
    slug: 'svik-kommuuni',
    title: 'SVIK | Suomen Vapaiden Ihmisten Kommuuni',
    categories: ['Content website'],
    href: 'qortal://WEBSITE/suomen%20vapaiden%20ihmisten%20kommuuni',
    featured: false,
    summary: 'A content website published on the Qortal Data Network.',
  },
  {
    slug: 'iffi-forest-life',
    title: 'iffi forest life',
    categories: ['Content website'],
    href: 'qortal://WEBSITE/iffi%20forest%20life',
    featured: false,
    summary: 'A content website published on the Qortal Data Network.',
  },
  {
    slug: 'eestlased-qortalis',
    title: 'Eestlased Qortalis',
    categories: ['Content website'],
    href: 'qortal://WEBSITE/Eestlased%20Qortalis',
    featured: false,
    summary: 'A content website for Estonians on Qortal.',
  },
  {
    slug: 'our-own-website',
    title: 'Of course our own website',
    categories: ['Custom website'],
    href: QDN_SELF,
    featured: false,
    summary: 'The Qortal Web Builders website itself, published on QDN.',
  },
  {
    slug: 'discussion-boards',
    title: 'Discussion Boards',
    categories: ['Qortal app', 'Community'],
    href: 'qortal://APP/Discussion_Boards',
    featured: true,
    summary: 'A forum that lives on Qortal: topics, replies, images and moderators.',
    description: [
      'Chat messages disappear under newer ones. A community also needs a place where an answer can still be found a year later.',
      'Discussion Boards gives it one: topics with sub-topics, replies with images, and moderators whose rights depend on their role.',
      'Everything is published on the Qortal Data Network, so the forum has no server that somebody must keep running.',
    ],
    link: 'Open Discussion Boards',
    order: 95,
  },
];

const WORK_SLUG_RANDOM = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9'] as const;

const works: readonly WorkEntity[] = workSeeds.map((seed, index) => ({
  ...base(
    'work',
    seedId('work', seed.slug, WORK_SLUG_RANDOM[index] ?? 'dx'),
    seed.order ?? (index + 1) * 10,
    seed.title,
  ),
  payload: {
    slug: seed.slug,
    summary: seed.summary,
    description: seed.description ?? [
      `${seed.title} is published on the Qortal Data Network as a live website. Open the live site to browse it in the Qortal host.`,
      'Every project starts from its own goal, audience and visual direction, so no two sites are the same.',
    ],
    categories: seed.categories,
    images: [{ source: 'placeholder', label: seed.title, alt: `Preview of ${seed.title}` }],
    links: [{ label: seed.link ?? 'Open the live website', href: seed.href }],
    featured: seed.featured,
  },
}));

/* -------------------------------------------------------------------------- */
/* pricing: per project, no specific figures                                  */
/* -------------------------------------------------------------------------- */

const prices: readonly PriceEntity[] = [
  {
    ...base('price', seedId('price', 'website', 'g1'), 10, 'Website'),
    payload: {
      intro: 'A site that presents you, your project or your community.',
      lines: [
        { icon: '', text: 'Design made for you: layout, colours and fonts' },
        { icon: '', text: 'Works on phones, tablets and desktops' },
        { icon: '', text: 'A first version in Qortal that you can try and comment on' },
        { icon: '', text: 'Finished files, ready to publish under your own name' },
      ],
      cta: { label: 'Request a free quote', href: QUOTE_PAGE },
      note: 'The price depends on the number of pages and on how much content is ready.',
    },
  },
  {
    ...base('price', seedId('price', 'qortal-app', 'g2'), 20, 'Qortal app'),
    payload: {
      intro: 'An app that does something: publishes, plays, lists, sells or discusses.',
      lines: [
        { icon: '', text: 'We agree the functions before any code is written' },
        { icon: '', text: 'Reads and publishes data on the Qortal Data Network' },
        { icon: '', text: 'You manage the content yourself, inside the app' },
        { icon: '', text: 'Tested in a real Qortal host' },
      ],
      cta: { label: 'Request a free quote', href: QUOTE_PAGE },
      note: 'The price depends on the functions that the app must have.',
    },
  },
  {
    ...base('price', seedId('price', 'wordpress-to-qortal', 'g3'), 30, 'WordPress to Qortal'),
    payload: {
      intro: 'Your WordPress site, moved to Qortal with its content.',
      lines: [
        { icon: '', text: 'Posts, pages, categories, tags and images' },
        { icon: '', text: 'A design that suits the content' },
        { icon: '', text: 'An admin area where you keep publishing' },
        { icon: '', text: 'Help with the first publication' },
      ],
      cta: { label: 'Request a free quote', href: QUOTE_PAGE },
      note: 'The price depends on the size of the site and on the design you want.',
    },
  },
];

/* -------------------------------------------------------------------------- */
/* articles (posts)                                                           */
/* -------------------------------------------------------------------------- */

const articles: readonly ArticleEntity[] = [
  {
    ...base(
      'article',
      seedId('article', 'wordpress-to-qortal', 'f5'),
      5,
      'How a WordPress site moves to Qortal',
    ),
    payload: {
      slug: 'wordpress-to-qortal',
      summary: 'What is carried over, what is not, and how you keep publishing after the move.',
      heroImage: {
        source: 'bundled',
        src: 'asset:design',
        alt: 'Illustration of a designer reviewing and reshaping a website layout',
      },
      blocks: [
        {
          type: 'paragraph',
          text: 'A WordPress site depends on a server, a database and somebody who pays for both. On Qortal the content is published on the network itself, under your own name.',
        },
        { type: 'heading', text: 'What is carried over' },
        {
          type: 'bullets',
          items: [
            [{ text: 'Posts and pages with their text, dates and formatting.' }],
            [{ text: 'Categories and tags.' }],
            [{ text: 'Images, each one published once even when several posts use it.' }],
          ],
        },
        { type: 'heading', text: 'What is not' },
        {
          type: 'paragraph',
          text: 'Plugins, web shops, contact forms and user accounts need a server, so they do not move. If your site depends on one of them, we look together for a way to do it in Qortal.',
        },
        { type: 'heading', text: 'How it goes' },
        {
          type: 'bullets',
          items: [
            [{ text: 'We look at your site and tell you what can move and what it costs.' }],
            [
              {
                text: 'We prepare the content with Qortal Migration Studio, our free and open-source migration tool.',
              },
            ],
            [{ text: 'You check the result, and we finish the design.' }],
            [
              {
                text: 'You publish under your own Qortal name. Each published file is read back and compared with the original.',
              },
            ],
          ],
        },
        { type: 'heading', text: 'After the move' },
        {
          type: 'paragraph',
          text: 'You write new posts in an admin area inside Qortal. Your old site can stay online for as long as you like.',
        },
        {
          type: 'note',
          text: 'Tell us the address of your site and we will look at it.',
          action: { label: 'Request a free quote', href: QUOTE_PAGE },
        },
      ],
      tags: ['wordpress', 'migration'],
    },
  },
  {
    ...base(
      'article',
      seedId('article', 'order-reception-and-planning', 'f1'),
      10,
      'How we build your website, step by step',
    ),
    payload: {
      slug: 'order-reception-and-planning',
      summary:
        'From your first message to the finished files: what happens after you get in touch, and what we need from you along the way.',
      heroImage: {
        source: 'bundled',
        src: 'asset:planning',
        alt: 'Illustration of a designer and a developer planning a website layout together',
      },
      blocks: [
        {
          type: 'note',
          text: 'Here is an overview of the process from the first message to the finished, delivered website.',
        },
        {
          type: 'bullets',
          items: [
            [
              { text: 'You get in touch through ' },
              { text: 'Q-Mail', href: QDN_QMAIL },
              { text: ' and describe the website or app you want.' },
            ],
            [
              { text: 'Joining the ' },
              { text: 'Qortal Web Builders group (ID 745)', href: QDN_GROUP },
              { text: ' is optional and makes questions faster to answer.' },
            ],
            [
              {
                text: 'We build a first visual version and publish it to a test resource, so you see it in a real Qortal host rather than in a screenshot.',
              },
            ],
            [
              {
                text: 'You review it and tell us what to change. We adjust and show you the next version until the design is yours.',
              },
            ],
            [
              {
                text: 'When everything matches your plan, we do a final check and hand over the finished files, ready to publish under your own Qortal account.',
              },
            ],
          ],
        },
        {
          type: 'note',
          text: 'A short checklist helps you prepare in advance. The result improves when the thinking happens before the building.',
          action: {
            label: 'Read the preparation checklist',
            href: '#/post/what-information-do-we-want-first',
          },
        },
      ],
      tags: ['process', 'getting started'],
    },
  },
  {
    ...base(
      'article',
      seedId('article', 'why-do-you-need-your-own-website', 'f2'),
      20,
      'Why do you need your own website?',
    ),
    payload: {
      slug: 'why-do-you-need-your-own-website',
      summary:
        'A website is the one place where your project is presented completely, on your own terms, and in minutes rather than in fragments.',
      heroImage: {
        source: 'bundled',
        src: 'asset:planning',
        alt: 'Illustration of a designer and a developer planning a website layout together',
      },
      blocks: [
        {
          type: 'paragraph',
          text: 'A website is your digital business card: a place where the important information is presented quickly and clearly, without making visitors search for it.',
        },
        { type: 'heading', text: 'But isn’t social media or a blog enough?' },
        {
          type: 'paragraph',
          text: 'Social pages and blogs are valuable, but a visitor who wants a quick introduction often has to follow several links and read long texts before understanding what you do.',
        },
        {
          type: 'bullets',
          items: [
            [{ text: 'Your information is scattered across several places.' }],
            [{ text: 'Long texts take time, and most visitors do not have that time.' }],
            [{ text: 'A ready-made profile cannot show your project the way you intend.' }],
          ],
        },
        { type: 'heading', text: 'That is where a website comes in.' },
        {
          type: 'paragraph',
          text: 'With one well-structured website you present everything essential at a glance, hosted on the Qortal Data Network without a hosting provider in between.',
        },
        {
          type: 'note',
          text: 'Want your project to be clearly represented? Tell us what it needs and we will quote it.',
          action: { label: 'Request a free quote', href: QUOTE_PAGE },
        },
      ],
      tags: ['positioning', 'qdn hosting'],
    },
  },
  {
    ...base('article', seedId('article', 'valuing-your-time', 'f3'), 30, 'Valuing your time'),
    payload: {
      slug: 'valuing-your-time',
      summary:
        'What you gain when you commission a custom website: planning, design decisions made once, and tooling that keeps the work short.',
      heroImage: {
        source: 'bundled',
        src: 'asset:design',
        alt: 'Illustration of a designer reviewing and reshaping a website layout',
      },
      blocks: [
        { type: 'heading', text: 'How we help you value your time' },
        {
          type: 'bullets',
          items: [
            [
              {
                text: 'We plan before we build, so the important decisions are made once instead of twice.',
              },
            ],
            [
              {
                text: 'We look for the solution that suits your case, not the one we sell most often.',
              },
            ],
            [
              {
                text: 'We bring the right tools to the work: layout, code, illustration and Qortal know-how.',
              },
            ],
          ],
        },
        {
          type: 'note',
          text: 'Need a website or an app for your project? Look at what we have built so far, then tell us what yours has to do.',
          action: { label: 'See our portfolio', href: '#/works' },
        },
      ],
      tags: ['process', 'custom design'],
    },
  },
  {
    ...base(
      'article',
      seedId('article', 'what-information-do-we-want-first', 'f4'),
      40,
      'What information do we want first?',
    ),
    payload: {
      slug: 'what-information-do-we-want-first',
      summary:
        'A checklist you can prepare in advance, so the first conversation already starts from something concrete.',
      heroImage: {
        source: 'bundled',
        src: 'asset:planning',
        alt: 'Illustration of a designer and a developer planning a website layout together',
      },
      blocks: [
        {
          type: 'bullets',
          items: [
            [{ text: 'The display name for the site, if it should differ from your Qortal name.' }],
            [{ text: 'A slogan or tagline, if you have one.' }],
            [{ text: 'Whether it is a single-page site, a multi-page site, or a Qortal app.' }],
            [{ text: 'Who the site is aimed at and what its purpose is.' }],
            [
              {
                text: 'The initial texts you want on the site, and any existing website to recreate.',
              },
            ],
            [{ text: 'What the design should feel like, and any examples you like.' }],
            [{ text: 'Whether you need a logo, banner or other graphic elements.' }],
          ],
        },
        {
          type: 'note',
          text: 'Nothing has to be perfect from the start. The result takes shape step by step.',
          action: { label: 'Send your details via Q-Mail', href: QDN_QMAIL },
        },
      ],
      tags: ['process', 'checklist'],
    },
  },
];

/* -------------------------------------------------------------------------- */

export const seedBundle: ContentBundle = {
  site,
  services,
  steps,
  works,
  prices,
  articles,
};
