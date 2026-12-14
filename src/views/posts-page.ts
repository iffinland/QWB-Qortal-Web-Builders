import type { ContentBundle } from '../content/schema';
import { escapeHtml } from '../ui/html';
import { richContent } from '../ui/rich-text';
import { renderImage } from '../ui/image';
import { renderPageHeader } from './page-header';
import type { View } from './types';
import { siteUi } from '../content/site-ui';

/**
 * Article index, with the same cards as the portfolio grid.
 */
export function createPostsView(content: ContentBundle): View {
  const { site, articles } = content;
  const first = articles[0];
  const ui = siteUi(site);

  const cards = articles
    .map(
      (article) => `              <div class="col-lg-4 col-md-6 col-12 mb-4 mb-lg-3">
                <article class="custom-block bg-white shadow-lg" data-owner-collection="articles" data-owner-id="${escapeHtml(article.id)}">
                  <h2 class="card-title mb-2"><a class="card-link" href="#/post/${escapeHtml(article.payload.slug)}">${escapeHtml(article.title)}</a></h2>
                  <div class="card-meta rich-content">${richContent(article, 'summary', article.payload.summary)}</div>
                  ${renderImage(article.payload.heroImage, { className: 'custom-block-image img-fluid' })}
                  <a class="btn custom-btn card-cta" href="#/post/${escapeHtml(article.payload.slug)}">${escapeHtml(ui.readMore)}</a>
                </article>
              </div>`,
    )
    .join('\n');

  return {
    title: `${ui.articlesLabel} | ${site.title}`,
    description: ui.postsDescription,
    html: `      <main id="main-content">
${renderPageHeader({
  breadcrumbs: [{ label: ui.homeLabel, href: '#/' }, { label: ui.articlesLabel }],
  heading: ui.postsHeading,
  ...(first === undefined ? {} : { cover: first.payload.heroImage }),
  note: ui.postsNote,
})}
        <section class="posts-section section-padding">
          <div class="container">
            <div class="row">
${cards}
            </div>
          </div>
        </section>
      </main>`,
  };
}
