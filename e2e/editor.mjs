/**
 * Browser test of the site and the editor in Chrome, against the dev server.
 * The Qortal host and the QDN node are simulated; nothing is published.
 *
 *   npm run dev            (in another terminal)
 *   npm run test:browser
 */
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const baseUrl = process.env.QWB_TEST_URL || 'http://127.0.0.1:5173';
const artifacts = 'test-results';
mkdirSync(artifacts, { recursive: true });
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: ['--no-sandbox'],
});

/** A Qortal host with an in-memory node. It survives a reload through sessionStorage. */
function simulateHost() {
  const load = (key, empty) => JSON.parse(sessionStorage.getItem(key) || empty);
  window.testStore = load('testStore', '{}');
  window.testPublishes = load('testPublishes', '[]');
  window.testActions = [];
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (url, options) => {
    const path = String(url);
    if (path.startsWith('/arbitrary/resources/search')) {
      const listed = Object.keys(window.testStore).map((identifier) => ({ identifier }));
      return new Response(JSON.stringify(listed));
    }
    if (path.startsWith('/arbitrary/JSON/')) {
      const id = decodeURIComponent(path.split('/')[4].split('?')[0]);
      const value = window.testStore[id];
      return value
        ? new Response(btoa(unescape(encodeURIComponent(JSON.stringify(value)))))
        : new Response('', { status: 404 });
    }
    return nativeFetch(url, options);
  };
  window.qortalRequest = async (request) => {
    window.testActions.push(request.action);
    switch (request.action) {
      case 'GET_USER_ACCOUNT':
        if (window.testDecline) throw new Error('User declined');
        return { address: 'QTEST' };
      case 'GET_ACCOUNT_NAMES':
        return [{ name: 'juku' }];
      case 'GET_QDN_RESOURCE_STATUS':
        return { status: 'READY' };
      case 'GET_QDN_RESOURCE_URL':
        return `${window.location.origin}/test-qdn/${request.service}/${request.identifier}`;
      case 'PUBLISH_QDN_RESOURCE': {
        if (request.service === 'JSON' && window.testFailNext) {
          window.testFailNext = false;
          throw new Error('Simulated node failure');
        }
        window.testPublishes.push(request);
        if (request.service === 'JSON') {
          window.testStore[request.identifier] = JSON.parse(
            decodeURIComponent(escape(atob(request.data64))),
          );
        }
        sessionStorage.setItem('testStore', JSON.stringify(window.testStore));
        sessionStorage.setItem('testPublishes', JSON.stringify(window.testPublishes));
        return { signature: 'test-signature' };
      }
      default:
        throw new Error(`Unexpected request ${request.action}`);
    }
  };
}

async function openSite(viewport, hash = '') {
  const context = await browser.newContext({
    viewport,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.addInitScript(simulateHost);
  await page.route('**/test-qdn/**', async (route) => {
    const [, , service, id] = new URL(route.request().url()).pathname.split('/');
    const data = await page
      .evaluate(
        ([s, i]) =>
          window.testPublishes.find((item) => item.service === s && item.identifier === i)?.data64,
        [service, id],
      )
      .catch(() => undefined); // The page was left meanwhile.
    if (!data) return route.fulfill({ status: 404, body: 'Missing media' });
    await route.fulfill({
      contentType: service === 'VIDEO' ? 'video/mp4' : 'image/webp',
      body: Buffer.from(data, 'base64'),
    });
  });
  await page.goto(`${baseUrl}/render/WEBSITE/juku/${hash}`);
  await page.locator('#site-navbar').waitFor();
  return { page, problems, close: () => context.close() };
}
const store = (page) => page.evaluate(() => Object.values(window.testStore));
const shot = (page, name) => page.screenshot({ path: join(artifacts, `${name}.png`) });
const wait = (page, ms = 400) => page.waitForTimeout(ms);

async function signIn(page) {
  await page.getByRole('button', { name: 'Owner login' }).click();
  await page.getByText('Signed in as').waitFor();
}
/** A picture of 2400 x 1200, so that the upload has to make it smaller. */
const picture = (page, color) =>
  page
    .evaluate(async (fill) => {
      const canvas = document.createElement('canvas');
      canvas.width = 2400;
      canvas.height = 1200;
      const pen = canvas.getContext('2d');
      for (let x = 0; x < 2400; x += 40) {
        pen.fillStyle = (x / 40) % 2 ? fill : '#fff';
        pen.fillRect(x, 0, 40, 1200);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, color)
    .then((data) => Buffer.from(data, 'base64'));

/* 1. Visitor ------------------------------------------------------------------- */
{
  const { page, problems, close } = await openSite({ width: 1280, height: 900 });
  assert.ok(
    !(await page.evaluate(() => window.testActions)).includes('GET_USER_ACCOUNT'),
    'a visitor is never asked for an account',
  );
  assert.equal(await page.locator('.content-notice').count(), 0);
  assert.equal(await page.locator('#pricing .price-card').count(), 3);
  assert.equal(await page.locator('.qo-btn').count(), 0);
  await shot(page, 'home-desktop');

  await page.evaluate(() => {
    document
      .querySelector('.hero-subtitle')
      .insertAdjacentHTML(
        'beforeend',
        '<p><a id="web" href="https://example.org/a?b=1">web</a></p>',
      );
  });
  await page.locator('#web').click();
  await page.locator('#toast.is-visible').waitFor();
  assert.match(await page.locator('#toast').innerText(), /Link copied!/);
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    'https://example.org/a?b=1',
  );
  await wait(page);
  await shot(page, 'link-copied');

  await page.goto(`${baseUrl}/render/WEBSITE/juku/#/quote`);
  const mail = page.locator('[data-quote-mail]');
  assert.equal(await mail.getAttribute('href'), null);
  await page.getByText('Qortal app', { exact: true }).click();
  await page.locator('#quote-goal').fill('A radio for my village');
  assert.equal(await mail.getAttribute('href'), 'qortal://APP/Q-Mail/to/juku');
  await page.locator('[data-quote-copy]').click();
  await page.getByText('Message copied!').waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    'Hello! I would like a free quote.\n\nProject: Qortal app\n\nWhat it is for: A radio for my village',
  );
  await page.screenshot({ path: join(artifacts, 'quote.png'), fullPage: true });

  await page.evaluate(() => {
    window.testDecline = true;
  });
  await page.getByRole('button', { name: 'Owner login' }).click();
  await page.getByText('declined').waitFor();
  assert.deepEqual(problems, []);
  await close();
}

/* 2. Owner on a desktop screen --------------------------------------------------- */
{
  const { page, problems, close } = await openSite({ width: 1280, height: 900 });
  await signIn(page);
  await shot(page, 'owner-hero');
  const dialog = page.locator('dialog.qe-dialog');

  // The hero button works and opens the right part of the site editor.
  await page.locator('#hero [data-action="edit-site"]').click();
  await dialog.waitFor();
  assert.equal(await dialog.locator('[data-group="welcome"]').getAttribute('aria-pressed'), 'true');
  await shot(page, 'editor-site');
  await dialog.locator('[data-group="menu"]').click();
  await shot(page, 'editor-site-menu');
  await dialog.locator('[data-group="contact"]').click();
  await shot(page, 'editor-site-contact');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await dialog.waitFor({ state: 'detached' });

  // A new project with every kind of content.
  await page.locator('#portfolio [data-action="new"]').click();
  await dialog.getByRole('button', { name: 'Publish' }).click();
  assert.ok((await dialog.locator('.qe-error:visible').count()) >= 4, 'missing fields are marked');
  await shot(page, 'editor-errors');
  await dialog.locator('[name="title"]').fill('Village | Radio');
  assert.equal(await dialog.locator('[name="slug"]').inputValue(), 'village-radio');

  const text = (field) => dialog.locator(`[data-field="${field}"] .ProseMirror`);
  await text('summary').fill('Music for the whole village');
  await dialog.locator('[data-field="categories"] input').fill('Radio, Qortal app');
  await dialog.locator('[data-field="categories"] input').press('Enter');
  assert.equal(await dialog.locator('[data-field="categories"] .qe-chip').count(), 2);
  await dialog.locator('[data-field="links"] input').nth(1).fill('example.org/radio');
  assert.match(
    await dialog.locator('[data-field="links"] small').innerText(),
    /copies this address/,
  );

  // Formatted text: every button of the full toolbar.
  const description = dialog.locator('[data-field="description"]');
  const tool = (name) =>
    description.getByRole('toolbar').first().getByRole('button', { name, exact: true });
  const body = text('description');
  await body.click();
  await tool('Heading').click();
  await page.keyboard.type('The idea');
  await page.keyboard.press('Enter');
  for (const name of ['Bold', 'Italic', 'Underline', 'Strikethrough']) await tool(name).click();
  await page.keyboard.type('styled');
  for (const name of ['Bold', 'Italic', 'Underline', 'Strikethrough']) await tool(name).click();
  await page.keyboard.press('Enter');
  await tool('Bullet list').click();
  await page.keyboard.type('point');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await tool('Numbered list').click();
  await page.keyboard.type('first');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await tool('Highlighted note').click();
  await page.keyboard.type('note');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await tool('Code').click();
  await page.keyboard.type('let a = 1');
  await page.keyboard.press('ArrowDown');
  await tool('Dividing line').click();
  await page.keyboard.type('A link: ');
  await page.keyboard.press('Control+k');
  await description.locator('[data-link-text]').fill('our site');
  await description.locator('[data-link-address]').fill('example.org');
  await description.locator('[data-link-address]').press('Enter');
  await page.keyboard.press('Enter');
  await tool('Table').click();
  await page.keyboard.type('Day');
  await description.getByRole('button', { name: 'Add column' }).click();
  assert.equal(await body.locator('tr').first().locator('th').count(), 4);
  await description.getByRole('button', { name: 'Delete row' }).waitFor();
  const before = await body.innerHTML();
  await description.getByRole('button', { name: 'Add row' }).click();
  await tool('Undo').click();
  assert.equal(await body.innerHTML(), before);
  await tool('Redo').click();
  assert.equal(await body.locator('tr').count(), 4);
  await page.keyboard.press('Control+End');
  await description
    .locator('input[type="file"]')
    .setInputFiles({ name: 'in.png', mimeType: 'image/png', buffer: await picture(page, 'teal') });
  await body.locator('.qe-image img').waitFor();
  await body.locator('.qe-image input').fill('Inside the text');

  // Gallery and video.
  const media = dialog.locator('[data-field="images"]');
  await media.locator('input[type="file"]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: await picture(page, 'navy') },
    { name: 'two.png', mimeType: 'image/png', buffer: await picture(page, 'red') },
  ]);
  await media.locator('.qe-media__item').nth(1).waitFor();
  await media.getByRole('textbox', { name: 'Image description' }).nth(1).fill('Second');
  await media.getByRole('button', { name: 'Move earlier' }).nth(1).click();
  const alts = media.getByRole('textbox', { name: 'Image description' });
  assert.equal(await alts.first().inputValue(), 'Second');
  await media
    .locator('input[type="file"]')
    .setInputFiles({ name: 'wrong.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await media.getByText('is not an image').waitFor();
  const video = execFileSync(
    'ffmpeg',
    '-v error -f lavfi -i color=c=blue:s=160x120:d=1 -c:v libx264 -pix_fmt yuv420p -movflags frag_keyframe+empty_moov -f mp4 pipe:1'.split(
      ' ',
    ),
  );
  await dialog
    .locator('[data-field="video"] input[type="file"]')
    .setInputFiles({ name: 'tour.mp4', mimeType: 'video/mp4', buffer: video });
  await page.waitForFunction(
    () => document.querySelector('[data-field="video"] video')?.videoWidth === 160,
  );
  await dialog.locator('.qe-body').evaluate((element) => (element.scrollTop = 0));
  await shot(page, 'editor-project');
  await body.locator('table').scrollIntoViewIfNeeded();
  await shot(page, 'editor-project-text');

  // Preview shows the pictures that are not published yet.
  await dialog.getByRole('button', { name: 'Preview' }).click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.qe-preview .work-gallery img')].every((i) => i.naturalWidth),
  );
  await shot(page, 'editor-preview');
  assert.match(await dialog.locator('.qe-status').innerText(), /5 approvals/);
  await dialog.getByRole('button', { name: 'Edit', exact: true }).click();

  // Unpublished work is never lost silently.
  await page.keyboard.press('Escape');
  const ask = page.locator('dialog.qe-ask');
  await ask.waitFor();
  await shot(page, 'editor-ask');
  await ask.getByRole('button', { name: 'Keep editing' }).click();
  await page.evaluate(() => (window.location.hash = '#/works'));
  await ask.getByRole('button', { name: 'Keep editing' }).click();
  assert.equal(await page.evaluate(() => window.location.hash), '#/');
  assert.equal(await dialog.locator('[name="title"]').inputValue(), 'Village | Radio');

  // A failure keeps everything, and the files are not sent twice.
  await page.evaluate(() => (window.testFailNext = true));
  await dialog.getByRole('button', { name: 'Publish' }).click();
  await dialog.getByText('Simulated node failure').waitFor();
  await dialog.getByRole('button', { name: 'Publish' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.getByText('Published!', { exact: true }).waitFor();
  const publishes = await page.evaluate(() => window.testPublishes);
  assert.deepEqual(publishes.map((item) => item.service).sort(), [
    'IMAGE',
    'IMAGE',
    'IMAGE',
    'JSON',
    'VIDEO',
  ]);
  const [project] = await store(page);
  assert.equal(project.title, 'Village | Radio');
  assert.equal(project.rev, 1);
  assert.equal(project.payload.links[0].href, 'https://example.org/radio');
  assert.deepEqual(
    project.payload.images.map((image) => image.alt),
    ['Second', 'Village | Radio'],
  );
  const html = project.richText.description;
  for (const part of [
    /<h2>The idea<\/h2>/,
    /<strong><em><s><u>styled|<(strong|em|s|u)>.*styled/,
    /<ul><li><p>point/,
    /<ol><li><p>first/,
    /<blockquote><p>note/,
    /<pre><code>let a = 1/,
    /<hr>/,
    /<a href="https:\/\/example\.org">our site<\/a>/,
    /<table/,
    /<img src="\/arbitrary\/IMAGE\/juku\/[^"]+" alt="Inside the text">/,
  ]) {
    assert.match(html, part);
  }
  assert.equal(await page.evaluate(() => document.documentElement.className), '');

  // The public project page, after a reload. The owner is recognised again.
  await page.evaluate(() => (window.location.hash = '#/work/village-radio'));
  await page.reload();
  await page.getByText('Signed in as').waitFor();
  await page.waitForFunction(() => {
    const ready = [...document.querySelectorAll('main img')].every((i) => i.naturalWidth > 0);
    return ready && document.querySelector('.work-gallery video')?.videoWidth === 160;
  });
  assert.equal(
    await page
      .locator('.work-gallery img')
      .first()
      .evaluate((image) => image.naturalWidth),
    1920,
  );
  await page.screenshot({ path: join(artifacts, 'project-page.png'), fullPage: true });

  // Change it: the address is fixed, pictures and video can be removed.
  await page.locator('[data-owner-collection="works"] [data-action="edit"]').click();
  assert.equal(await dialog.locator('[name="slug"]').evaluate((input) => input.readOnly), true);
  await dialog.locator('[data-field="images"] [data-media-remove]').first().click();
  await dialog.locator('[data-field="video"] [data-media-remove]').click();
  await dialog.getByRole('button', { name: 'Publish' }).click();
  await dialog.waitFor({ state: 'detached' });
  const changed = (await store(page))[0];
  assert.equal(changed.rev, 2);
  assert.equal(changed.payload.images.length, 1);
  assert.equal(changed.payload.video, undefined);
  assert.equal(
    changed.richText.description,
    html.replaceAll(' </p>', '</p>'),
    'opening and saving does not change the text',
  );

  // Move, hide, show and delete from the page.
  await page.evaluate(() => (window.location.hash = '#services'));
  const cards = page.locator('#services [data-owner-id]');
  const titles = () => cards.locator('.card-title').allInnerTexts();
  const order = await titles();
  await cards.first().locator('[data-action="move-down"]').click();
  await page.getByText('Moved', { exact: true }).waitFor();
  assert.deepEqual(await titles(), [order[1], order[0], order[2]]);
  await cards.first().locator('[data-action="toggle-hidden"]').click();
  await page.locator('.qo-hidden-list').waitFor();
  assert.equal(await cards.count(), 2);
  await page.locator('.qo-hidden-list summary').click();
  await page.locator('.qo-hidden-list [data-action="toggle-hidden"]').click();
  await page.locator('.qo-hidden-list').waitFor({ state: 'detached' });
  assert.deepEqual(await titles(), [order[1], order[0], order[2]]);
  await cards.first().locator('[data-action="delete"]').click();
  await ask.getByRole('button', { name: 'Delete' }).click();
  await page.getByText('Deleted', { exact: true }).waitFor();
  assert.equal(await cards.count(), 2);
  await page.locator('#services').screenshot({ path: join(artifacts, 'owner-services.png') });

  await page.locator('#pricing [data-action="toggle-section"]').click();
  await page.locator('#pricing.qo-hidden').waitFor();
  await page.getByRole('button', { name: 'Exit' }).click();
  await page.locator('#pricing').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.qo-btn').count(), 0);
  assert.deepEqual(
    problems.filter((text) => !/404/.test(text)),
    [],
  );
  await close();
}

/* 3. Phone --------------------------------------------------------------------------- */
{
  const { page, problems, close } = await openSite({ width: 390, height: 844 });
  await shot(page, 'home-mobile');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  assert.equal(overflow, 0, 'the page does not scroll sideways');
  await signIn(page);
  await page.evaluate(() => (window.location.hash = '#/post/wordpress-to-qortal'));
  await page.locator('[data-owner-collection="articles"] [data-action="edit"]').click();
  const dialog = page.locator('dialog.qe-dialog');
  await dialog.locator('[data-field="body"] .ProseMirror').waitFor();
  await shot(page, 'editor-mobile');
  const inside = await dialog.evaluate((element) => {
    const body = element.querySelector('.qe-body');
    return body.scrollWidth - body.clientWidth;
  });
  assert.equal(inside, 0, 'the editor does not scroll sideways');
  await dialog.locator('.qe-body').evaluate((element) => (element.scrollTop = 700));
  await shot(page, 'editor-mobile-text');
  await dialog.getByRole('button', { name: 'Publish' }).click();
  await dialog.waitFor({ state: 'detached' });
  const [article] = await store(page);
  assert.ok(article.payload.blocks.some((block) => block.type === 'bullets'));
  await wait(page);
  await shot(page, 'article-mobile');
  assert.deepEqual(problems, []);
  await close();
}

console.log('PASS: visitor, owner on desktop, phone (simulated Qortal host and node).');
await browser.close();
