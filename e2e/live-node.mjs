/**
 * Owner check of every editor against the real content of a published site.
 *
 * Reads come from a real Qortal node; publishes are simulated and kept in memory,
 * so nothing is written to QDN. Each published JSON becomes readable after
 * QWB_PUBLISH_DELAY_MS, like a node that has not indexed the new version yet.
 *
 *   npx vite --host 127.0.0.1 --port 5199     (in another terminal)
 *   QWB_NODE=http://localhost:12391 QWB_SITE='Q-Website' node e2e/live-node.mjs
 */
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const baseUrl = process.env.QWB_TEST_URL || 'http://127.0.0.1:5199';
const node = process.env.QWB_NODE || 'http://localhost:12391';
const site = process.env.QWB_SITE || 'Qortal Web Builders';
const delayMs = Number(process.env.QWB_PUBLISH_DELAY_MS || 0);
const artifacts = 'test-results/live';
mkdirSync(artifacts, { recursive: true });

const nameRecord = await (await fetch(`${node}/names/${encodeURIComponent(site)}`)).json();
const address = nameRecord.owner;
const accountNames = (await (await fetch(`${node}/names/address/${address}`)).json()).map(
  (entry) => entry.name,
);

/** Published in this run: `${name}|${identifier}` -> { value, visibleAt }. */
const overlay = new Map();
const publishes = [];
const unexpected = [];
const errorToasts = [];

const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: ['--no-sandbox'],
});

async function host(request) {
  switch (request.action) {
    case 'GET_USER_ACCOUNT':
      return { address };
    case 'GET_ACCOUNT_NAMES':
      return accountNames.map((name) => ({ name }));
    case 'GET_QDN_RESOURCE_STATUS':
      return { status: 'READY' };
    case 'GET_QDN_RESOURCE_URL':
      return `${baseUrl}/arbitrary/${request.service}/${encodeURIComponent(request.name)}/${encodeURIComponent(request.identifier)}`;
    case 'PUBLISH_QDN_RESOURCE': {
      publishes.push({ ...request, data64: undefined, file: undefined, at: Date.now() });
      if (request.service === 'JSON') {
        const value = JSON.parse(Buffer.from(request.data64, 'base64').toString('utf8'));
        overlay.set(`${request.name}|${request.identifier}`, {
          value,
          visibleAt: Date.now() + delayMs,
        });
      } else if (request.data64) {
        overlay.set(`${request.name}|${request.identifier}`, {
          bytes: Buffer.from(request.data64, 'base64'),
          visibleAt: Date.now(),
        });
      }
      return { signature: `simulated-${publishes.length}` };
    }
    default:
      unexpected.push(request.action);
      throw new Error(`Unexpected request ${request.action}`);
  }
}

async function openSite(viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/status of 404/.test(message.text()))
      problems.push(message.text());
  });
  await page.exposeFunction('__qwbHost', (request) => host(request));
  await page.addInitScript(() => {
    window.qortalRequest = (request) => window.__qwbHost(request);
  });
  const proxy = async (route) => {
    const url = new URL(route.request().url());
    const parts = url.pathname.split('/').map(decodeURIComponent);
    // /arbitrary/<service>/<name>/<identifier>
    if (parts[1] === 'arbitrary' && parts[2] !== 'resources') {
      const kept = overlay.get(`${parts[3]}|${parts[4]}`);
      if (kept && kept.visibleAt <= Date.now()) {
        if (kept.value !== undefined) {
          const text = JSON.stringify(kept.value);
          const body =
            url.searchParams.get('encoding') === 'base64'
              ? Buffer.from(text).toString('base64')
              : text;
          return route.fulfill({ status: 200, body });
        }
        return route.fulfill({ status: 200, body: kept.bytes });
      }
    }
    const response = await fetch(`${node}${url.pathname}${url.search}`);
    let body = Buffer.from(await response.arrayBuffer());
    if (url.pathname === '/arbitrary/resources/search' && response.ok) {
      const rows = JSON.parse(body.toString('utf8'));
      const name = url.searchParams.get('name');
      for (const [key, kept] of overlay) {
        const [owner, identifier] = key.split('|');
        if (owner !== name || kept.visibleAt > Date.now() || kept.value === undefined) continue;
        if (!rows.some((row) => row.identifier === identifier))
          rows.unshift({ name: owner, service: 'JSON', identifier });
      }
      body = Buffer.from(JSON.stringify(rows));
    }
    return route.fulfill({
      status: response.status,
      body,
      contentType: response.headers.get('content-type') || undefined,
    });
  };
  // Every error badge the owner would see, also the late ones of background checks.
  await page.exposeFunction('__qwbErrorToast', (text) => errorToasts.push(text));
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const toast = document.getElementById('toast');
      if (toast?.dataset.kind !== 'error' || !toast.classList.contains('is-visible')) return;
      const text = toast.innerText;
      if (text && text !== window.__qwbLastError) window.__qwbErrorToast(text);
      window.__qwbLastError = text;
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await page.route('**/arbitrary/**', proxy);
  await page.route('**/names/**', proxy);
  await page.goto(`${baseUrl}/render/WEBSITE/${encodeURIComponent(site)}/`);
  await page.locator('#site-navbar').waitFor();
  return { page, problems, close: () => context.close() };
}

const say = (...text) => console.log(...text);
const shot = (page, name) =>
  page.screenshot({ path: join(artifacts, `${name.replace(/[^a-z0-9-]+/gi, '_')}.png`) });

/** Appends " TEST" to every editable text of the open editor. Returns how many. */
async function appendEverywhere(dialog) {
  let count = 0;
  const visibleGroups = [];
  for (const group of await dialog.locator('[data-group]').all())
    if (await group.isVisible()) visibleGroups.push(group);
  for (const group of visibleGroups.length ? visibleGroups : [null]) {
    if (group) await group.click();
    const fields = dialog.locator(
      '.qe-body input:visible:not([readonly]):not([name="slug"]), .qe-body textarea:visible',
    );
    for (const field of await fields.all()) {
      const type = await field.getAttribute('type');
      if (type && !['text', 'search'].includes(type)) continue;
      const value = await field.inputValue();
      // Addresses and links stay valid; only words are appended.
      if (value === '' || /^(#|qortal:|https?:|asset:|[a-z0-9-]+\.[a-z]{2,}(\/|$))/i.test(value))
        continue;
      await field.fill(`${value} TEST`);
      count += 1;
    }
    for (const editor of await dialog.locator('.qe-body .ProseMirror:visible').all()) {
      await editor.click();
      await editor.press('Control+End');
      await editor.pressSequentially(' TEST');
      count += 1;
    }
  }
  return count;
}

/** Publishes the open editor and returns what the owner sees. */
async function publishOpenEditor(page, dialog) {
  await dialog.getByRole('button', { name: 'Publish' }).click();
  const outcome = await Promise.race([
    dialog.waitFor({ state: 'detached', timeout: 120_000 }).then(() => 'closed'),
    dialog
      .locator('.qe-status[data-kind="error"]')
      .waitFor({ timeout: 120_000 })
      .then(() => 'error'),
  ]);
  if (outcome === 'closed') return { ok: true, text: 'closed after publish' };
  return { ok: false, text: await dialog.locator('.qe-status').innerText() };
}

const results = [];
const { page, problems, close } = await openSite();
say(`Site ${site} (${address}), account names: ${accountNames.join(', ')}`);
await page.getByRole('button', { name: 'Owner login' }).click();
await page.getByText('Signed in as').waitFor();
const notices = await page.locator('.content-notice').allInnerTexts();
if (notices.length) say('Notices:', notices);

const dialog = page.locator('dialog.qe-dialog');
const editButtons = page.locator('[data-action="edit"], [data-action="edit-site"]');
const total = process.env.QWB_SKIP_EDITORS ? 0 : await editButtons.count();
say(`${total} edit buttons`);
for (let index = 0; index < total; index += 1) {
  const buttonEl = editButtons.nth(index);
  if (!(await buttonEl.isVisible())) await buttonEl.scrollIntoViewIfNeeded().catch(() => {});
  const where = await buttonEl.evaluate((element) => {
    const owner = element.closest('[data-owner-id]');
    const section = element.closest('section');
    return owner?.getAttribute('data-owner-id') || section?.id || element.dataset.action;
  });
  await buttonEl.click();
  const opened = await dialog.waitFor({ timeout: 5000 }).then(
    () => true,
    () => false,
  );
  if (!opened) {
    const toast = await page
      .locator('#toast')
      .innerText()
      .catch(() => '');
    results.push({ where, ok: false, text: `editor did not open: ${toast}` });
    continue;
  }
  const changed = await appendEverywhere(dialog);
  const result = await publishOpenEditor(page, dialog);
  results.push({ where, changed, ...result });
  if (!result.ok) {
    await shot(page, `fail-${where}`);
    await dialog
      .getByRole('button', { name: 'Cancel' })
      .first()
      .click()
      .catch(() => {});
    const discard = page.getByRole('button', { name: 'Discard changes' });
    if (await discard.isVisible().catch(() => false)) await discard.click();
    await dialog.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  }
  await page.waitForTimeout(300);
}

/** Runs one scenario; a failure is recorded with a screenshot and the run goes on. */
async function scenario(where, run) {
  try {
    const text = await run();
    results.push({ where, ok: true, text: text ?? 'ok' });
  } catch (error) {
    await shot(page, `fail-${where}`).catch(() => {});
    results.push({ where, ok: false, text: String(error?.message ?? error).split('\n')[0] });
    if (await dialog.isVisible().catch(() => false)) {
      await dialog
        .getByRole('button', { name: 'Cancel' })
        .first()
        .click()
        .catch(() => {});
      const discard = page.getByRole('button', { name: 'Discard changes' });
      if (await discard.isVisible().catch(() => false)) await discard.click();
      await dialog.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    }
  }
}
const toastText = async () => {
  const final = page.locator('#toast.is-visible:not([data-kind="progress"])');
  await final.waitFor({ timeout: 120_000 });
  return final.innerText();
};
const waitToastGone = () =>
  page
    .locator('#toast.is-visible')
    .waitFor({ state: 'hidden', timeout: 30_000 })
    .catch(() => {});
const home = async () => {
  await page.evaluate(() => (window.location.hash = '#/'));
  await page.locator('#hero').waitFor();
};
const openSiteGroup = async (group) => {
  await home();
  await page.locator('[data-owner="edit"]').click();
  await dialog.waitFor();
  await dialog.locator(`[data-group="${group}"]`).click();
};
/** Fills every required field the editor marks as missing, then publishes. */
async function fillMissingAndPublish() {
  for (let round = 0; round < 4; round += 1) {
    await dialog.getByRole('button', { name: 'Publish' }).click();
    const state = await Promise.race([
      dialog.waitFor({ state: 'detached', timeout: 120_000 }).then(() => 'closed'),
      dialog
        .locator('.qe-status[data-kind="error"]')
        .waitFor({ timeout: 120_000 })
        .then(() => 'error'),
    ]);
    if (state === 'closed') return 'closed after publish';
    const names = await dialog
      .locator('[data-field]:has(.qe-error:visible)')
      .evaluateAll((fields) => fields.map((field) => field.getAttribute('data-field')));
    if (names.length === 0) throw new Error(await dialog.locator('.qe-status').innerText());
    for (const name of names) {
      const field = dialog.locator(`[data-field="${name}"]`);
      const rich = field.locator('.ProseMirror');
      if (await rich.count()) {
        await rich.first().click();
        await rich.first().pressSequentially('Live check text');
        continue;
      }
      const inputs = () => field.locator('input:visible:not([type="checkbox"]):not([type="file"])');
      if ((await inputs().count()) === 0) await field.getByRole('button').first().click();
      const n = await inputs().count();
      for (let i = 0; i < n; i += 1) {
        const input = inputs().nth(i);
        const placeholder = (await input.getAttribute('placeholder')) ?? '';
        const link = /https|qortal/i.test(placeholder);
        // A new link row starts with "qortal://APP/" for the owner to complete.
        if (link) await input.fill('qortal://APP/Q-Mail');
        else if ((await input.inputValue()) === '') await input.fill(`Live ${name}`);
        else continue;
        if (name === 'categories' || name === 'tags') {
          await input.press('Enter', { timeout: 5000 });
          break;
        }
      }
    }
  }
  throw new Error(await dialog.locator('.qe-status').innerText());
}

// Q-Mail recipient chosen by the owner: shown in the contact section and the quote page.
await scenario('qmail-recipient', async () => {
  await openSiteGroup('contact');
  const field = dialog.locator('input').filter({ hasNot: page.locator('[readonly]') });
  let changed = false;
  for (const input of await field.all()) {
    if (/^qortal:\/\/APP\/Q-Mail\/to\//i.test(await input.inputValue())) {
      await input.fill('qortal://APP/Q-Mail/to/Mail%20Check');
      changed = true;
      break;
    }
  }
  assert.ok(changed, 'no Q-Mail address field in the contact group');
  const text = await publishOpenEditor(page, dialog);
  assert.ok(text.ok, text.text);
  await page.waitForTimeout(500);
  const hrefs = await page
    .locator('#contact a[href^="qortal://APP/Q-Mail"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  assert.deepEqual(hrefs, ['qortal://APP/Q-Mail/to/Mail%20Check']);
  await page.evaluate(() => (window.location.hash = '#/quote'));
  await page.getByText('Qortal app', { exact: true }).click();
  await page.locator('#quote-goal').fill('Check');
  assert.equal(
    await page.locator('[data-quote-mail]').getAttribute('href'),
    'qortal://APP/Q-Mail/to/Mail%20Check',
  );
  await home();
  return 'contact and quote page use the chosen recipient';
});

// Edit, publish, reload before the node shows it, edit again.
await scenario('reload-before-confirmation', async () => {
  await openSiteGroup('welcome');
  const heading = dialog.locator('[name="heroHeading"]');
  await heading.fill('Reload check 1');
  assert.ok((await publishOpenEditor(page, dialog)).ok);
  await page.reload();
  await page.getByText('Signed in as').waitFor({ timeout: 30_000 });
  assert.match(await page.locator('#hero h1').innerText(), /Reload check 1/);
  await openSiteGroup('welcome');
  assert.equal(await heading.inputValue(), 'Reload check 1');
  await heading.fill('Reload check 2');
  const second = await publishOpenEditor(page, dialog);
  assert.ok(second.ok, second.text);
  assert.match(await page.locator('#hero h1').innerText(), /Reload check 2/);
  return 'own unconfirmed version kept over a reload; next save accepted';
});

// Quick actions, then editing the same entry again.
await scenario('hide-show-edit', async () => {
  await waitToastGone();
  const card = page.locator('[data-owner-collection="services"][data-owner-id]').first();
  const id = await card.getAttribute('data-owner-id');
  const title = (await card.locator('h3').first().innerText()).trim();
  await card.locator('[data-action="toggle-hidden"]').click();
  assert.match(await toastText(), /Hidden from visitors/);
  await waitToastGone();
  const hiddenList = page.locator('details.qo-hidden-list');
  if (!(await hiddenList.evaluate((element) => element.open)))
    await hiddenList.locator('summary').click();
  const row = hiddenList.locator(`[aria-label="Change ${title}"]`);
  await row.locator('[data-action="edit"]').click();
  await dialog.waitFor();
  await dialog.locator('[name="title"]').fill(`${title} again`);
  assert.ok((await publishOpenEditor(page, dialog)).ok);
  await waitToastGone();
  if (!(await hiddenList.evaluate((element) => element.open)))
    await hiddenList.locator('summary').click();
  await hiddenList
    .locator(`[aria-label="Change ${title} again"] [data-action="toggle-hidden"]`)
    .click();
  assert.match(await toastText(), /Visible to visitors again/);
  await waitToastGone();
  return `${id}: hide, edit, show`;
});
await scenario('move', async () => {
  const button = page.locator('#services [data-action="move-down"]').first();
  await button.click();
  assert.match(await toastText(), /Moved/);
  await waitToastGone();
  return 'moved';
});
await scenario('section-hide-show', async () => {
  await home();
  await page.locator('#pricing [data-action="toggle-section"]').click();
  assert.match(await toastText(), /Section hidden/);
  await waitToastGone();
  await page.locator('#pricing [data-action="toggle-section"]').click();
  assert.match(await toastText(), /visible again/);
  await waitToastGone();
  return 'pricing hidden and shown';
});

// New entries of each collection.
for (const [where, hash, selector] of [
  ['new-service', '#/', '#services [data-action="new"]'],
  ['new-step', '#/', '#how-it-works [data-action="new"]'],
  ['new-work', '#/', '#portfolio [data-action="new"]'],
  ['new-price', '#/', '#pricing [data-action="new"]'],
  ['new-article', '#/posts', '[data-action="new"]'],
]) {
  await scenario(where, async () => {
    await page.evaluate((next) => (window.location.hash = next), hash);
    await page.waitForTimeout(400);
    await page.locator(selector).first().click();
    await dialog.waitFor();
    await dialog.locator('[name="title"]').fill(`Live ${where}`);
    const text = await fillMissingAndPublish();
    await waitToastGone();
    // The new entry can be edited at once, before the node shows it.
    const created = page.getByText(`Live ${where}`).first();
    await created.waitFor({ timeout: 10_000 });
    return text;
  });
}
await scenario('edit-new-article-again', async () => {
  await page.evaluate(() => (window.location.hash = '#/posts'));
  const card = page.locator('[data-owner-id]').filter({ hasText: 'Live new-article' }).first();
  await card.locator('[data-action="edit"]').click();
  await dialog.waitFor();
  const title = dialog.locator('[name="title"]');
  await title.fill('Live new-article TEST');
  const result = await publishOpenEditor(page, dialog);
  assert.ok(result.ok, result.text);
  return 'second save of a new, unconfirmed article';
});

// Background checks of unconfirmed publishes run every ten seconds; let them finish.
await page.waitForTimeout(delayMs + 25_000);
for (const text of errorToasts)
  results.push({ where: 'error badge', ok: false, text: text.replace(/\s+/g, ' ') });

for (const result of results)
  say(
    `${result.ok ? 'OK  ' : 'FAIL'} ${result.where} (${result.changed ?? 0} fields): ${result.text}`,
  );
say(`publishes: ${publishes.length}, unexpected host requests: ${unexpected.join(', ') || 'none'}`);
if (problems.length) say('Page errors:', problems);
await close();
await browser.close();
assert.ok(results.length > 0, 'no editors were found');
assert.deepEqual(
  results.filter((result) => !result.ok).map((result) => `${result.where}: ${result.text}`),
  [],
);
assert.deepEqual(problems, []);
say('PASS');
