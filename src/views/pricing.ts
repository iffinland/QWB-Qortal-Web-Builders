import type { PriceEntity } from '../content/schema';
import { escapeHtml, hrefAttributes } from '../ui/html';
import { richContent } from '../ui/rich-text';

/**
 * Pricing & Quotes: one card per package. The built-in packages name no figures,
 * because every project is quoted separately.
 */
export function renderPricing(prices: readonly PriceEntity[], heading: string): string {
  const cards =
    prices.length === 0
      ? `              <p class="lead-text text-center">Pricing is agreed per project. <a href="#contact">Contact us</a> for a free, no-obligation quote.</p>`
      : prices.map(renderPriceCard).join('\n');

  return `        <section class="price-section section-padding" id="pricing" aria-labelledby="pricing-heading">
          <div class="container">
            <h2 id="pricing-heading" class="section-title">${escapeHtml(heading)}</h2>
            <div class="row justify-content-center">
${cards}
            </div>
          </div>
        </section>`;
}

export function renderPriceCard(price: PriceEntity): string {
  const { intro, lines, note, cta } = price.payload;
  const items = lines
    .map((line) => {
      const icon = line.icon === '' ? '✓' : line.icon;
      return `                    <li><span class="icon" aria-hidden="true">${escapeHtml(icon)}</span><span>${escapeHtml(line.text)}</span></li>`;
    })
    .join('\n');

  return `              <div class="col-lg-4 col-md-6 col-12 mb-4">
                <article class="custom-block bg-white shadow-lg price-card" data-owner-collection="prices" data-owner-id="${escapeHtml(price.id)}">
                  <h3 class="card-title">${escapeHtml(price.title)}</h3>
                  <div class="rich-content">${richContent(price, 'intro', intro)}</div>
                  <ul class="pricing-lines">
${items}
                  </ul>
                  <div class="card-meta rich-content">${richContent(price, 'note', note)}</div>
                  <a class="btn custom-btn card-cta" ${hrefAttributes(cta.href)}>${escapeHtml(cta.label)}</a>
                </article>
              </div>`;
}
