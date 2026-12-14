import type { SiteEntity } from '../content/schema';
import { escapeHtml, hrefAttributes, renderInline } from '../ui/html';
import { renderImage } from '../ui/image';
import { siteUi } from '../content/site-ui';

/** Footer: icon mark, the one-page links, the credit row and the aquamarine border motif. */
export function renderFooter(site: SiteEntity): string {
  const { brand, footer, nav } = site.payload;

  const articles = { label: siteUi(site).articlesLabel, href: '#/posts' };
  const links = (nav.some((item) => item.href === articles.href) ? nav : [...nav, articles])
    .map(
      (item) =>
        `              <li><a class="site-footer-link" ${hrefAttributes(item.href)}>${escapeHtml(item.label)}</a></li>`,
    )
    .join('\n');

  return `        <footer class="site-footer section-padding">
          <div class="container">
            <div class="site-footer-brand mb-4">
              ${renderImage(site.payload.mark, { className: 'site-footer-mark', width: 64, height: 64 })}
              <span>${escapeHtml(brand.since)} | ${escapeHtml(site.title)}</span>
            </div>
            <ul class="site-footer-links mb-4" aria-label="Footer">
${links}
            </ul>
            <hr class="footer-divider">
            <p class="site-footer-credit mb-2">${renderInline(footer.credit)}</p>
            <p class="site-footer-credit mb-0">${escapeHtml(footer.creditNote)}</p>
          </div>
        </footer>`;
}
