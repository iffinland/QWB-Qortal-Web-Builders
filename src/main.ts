/**
 * QWB application boot.
 *
 * 1. Load the content: published QDN entries (public, no account) over the
 *    built-in content.
 * 2. Render the page. Nobody is asked for an account to read it.
 * 3. Only when the owner presses "Owner login" (or did so before on this device):
 *    ask Qortal for the account and, for the verified owner, load the editing tools.
 */

import 'bootstrap/dist/css/bootstrap.min.css';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/theme.css';
import './styles/components.css';

import { CONTENT_PREFIX, SEARCH_LIMIT, resolvePublishingName } from './config';
import {
  OWNER_QMAIL,
  normalizeContactLink,
  resolveOwnerContactLinks,
} from './content/contact-link';
import { createPendingStore } from './content/pending';
import { createQdnSource } from './content/qdn-source';
import { createSeedSource, publicBundle } from './content/repository';
import type { ContentLoadResult, ContentSource } from './content/repository';
import type { AnyEntity, ContentBundle } from './content/schema';
import { COLLECTION_KINDS, SECTION_IDS } from './content/schema';
import type { OwnerTools } from './owner/tools';
import {
  createBridgeWriter,
  createHttpReader,
  detectBridge,
  fetchNameOwner,
} from './qortal/adapter';
import { VISITOR_REASON_TEXT, isOwner, resolveOwner } from './qortal/owner';
import { parseRoute, routeKey } from './router';
import type { Route } from './router';
import { escapeHtml } from './ui/html';
import { mountExternalLinks } from './ui/external-links';
import { mountNavbar } from './ui/nav';
import { mountQdnMedia } from './ui/qdn-media';
import { mountScrollToTop } from './ui/scroll-to-top';
import { RESERVED_FOCUS_HASHES, focusMainContent, mountSkipLink } from './ui/skip-link';
import { renderFooter } from './views/footer';
import { renderNavbar } from './views/navbar';
import { resolveView } from './views/resolve';
import type { View } from './views/types';

/** Pauses before trying again to read entries that the node did not have yet. */
const RETRY_DELAYS_MS = [8_000, 20_000, 45_000];

function applyMeta(view: View): void {
  document.title = view.title;
  const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (description !== null) description.content = view.description;
}

function scrollToAnchor(anchor: string): boolean {
  const target = document.getElementById(anchor);
  if (target === null) return false;
  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return true;
}

/** The content after one entry was published. */
function withEntity(loaded: ContentLoadResult, entity: AnyEntity): ContentLoadResult {
  let raw: ContentBundle;
  if (entity.kind === 'site') {
    raw = { ...loaded.raw, site: entity };
  } else {
    const key = (Object.keys(COLLECTION_KINDS) as (keyof typeof COLLECTION_KINDS)[]).find(
      (item) => COLLECTION_KINDS[item] === entity.kind,
    )!;
    const others = (loaded.raw[key] as readonly AnyEntity[]).filter(
      (item) => item.id !== entity.id,
    );
    raw = { ...loaded.raw, [key]: [...others, entity] };
  }
  return {
    ...loaded,
    raw,
    bundle: publicBundle(raw),
    publishedIds: [...new Set([...loaded.publishedIds, entity.id])],
  };
}

/** Remembers on this device that the owner signed in. Storage can be blocked. */
function ownerMemory(name: string) {
  const key = `qwb-owner:${name}`;
  return {
    get: (): boolean => {
      try {
        return localStorage.getItem(key) === '1';
      } catch {
        return false;
      }
    },
    set: (signedIn: boolean): void => {
      try {
        if (signedIn) localStorage.setItem(key, '1');
        else localStorage.removeItem(key);
      } catch {
        // The owner signs in by hand next time.
      }
    },
  };
}

async function boot(): Promise<void> {
  const app = document.getElementById('app');
  if (app === null) throw new Error('#app is missing from index.html');

  // The publishing identity comes from the render URL, never from the build.
  const publishingName = resolvePublishingName(window.location.pathname);
  const seed = createSeedSource();
  // The owner's publishes that the node may not show yet (see content/pending.ts).
  const pending = publishingName === null ? undefined : createPendingStore(publishingName);
  const source: ContentSource =
    publishingName === null
      ? seed
      : createQdnSource({
          reader: createHttpReader(),
          name: publishingName,
          prefix: CONTENT_PREFIX,
          limit: SEARCH_LIMIT,
          fallback: seed,
          ...(pending === undefined ? {} : { pending }),
        });
  const bridge = detectBridge(window);

  let loaded = await source.load();
  let retriesLeft = RETRY_DELAYS_MS.length;
  let currentRoute = parseRoute(window.location.hash);
  let currentHash = window.location.hash;
  let teardownNavbar: (() => void) | null = null;
  let teardownMedia: (() => void) | null = null;
  let tools: OwnerTools | null = null;
  let login: 'idle' | 'waiting' = 'idle';
  let loginMessage = '';

  const notice = (): string => {
    if (loaded.status === 'ready') return '';
    const text =
      retriesLeft > 0
        ? 'Some content is still arriving from Qortal…'
        : 'Some content could not be loaded from Qortal. Reload the page to try again.';
    return `<p class="content-notice" role="status">${text}</p>`;
  };

  /** A quiet row at the very end of the page, and the owner's status once signed in. */
  const ownerStrip = (): string => {
    if (publishingName === null) return '';
    const inner =
      tools !== null
        ? `<span>Signed in as <strong>${escapeHtml(publishingName)}</strong></span>
          <button type="button" data-owner="edit">Edit site</button>
          <button type="button" data-owner="exit">Exit</button>`
        : login === 'waiting'
          ? '<span role="status">Waiting for Qortal. Please approve the request…</span>'
          : `<button type="button" data-owner="login">Owner login</button><span role="status">${escapeHtml(loginMessage)}</span>`;
    return `<div class="owner-strip${tools === null ? '' : ' owner-strip--active'}">${inner}</div>`;
  };
  const refreshStrip = (): void => {
    const strip = app.querySelector('.owner-strip');
    if (strip !== null) strip.outerHTML = ownerStrip();
  };

  /** What the page shows: the owner also sees sections that are hidden. */
  const shownContent = (): ContentBundle => {
    const { bundle } = loaded;
    if (tools === null) return resolveOwnerContactLinks(bundle, publishingName);
    const sections = bundle.site.payload.sections.map((item) => ({ ...item, visible: true }));
    const site = { ...bundle.site, payload: { ...bundle.site.payload, sections } };
    return resolveOwnerContactLinks({ ...bundle, site }, publishingName);
  };

  const render = (route: Route): void => {
    teardownMedia?.();
    teardownNavbar?.();
    const content = shownContent();
    const view = resolveView(route, content);
    const activeHref =
      route.kind === 'home' && route.anchor !== undefined
        ? `#${route.anchor}`
        : route.kind === 'posts' || route.kind === 'post'
          ? '#/posts'
          : '';
    const footer =
      tools !== null || content.site.payload.footerVisible !== false
        ? renderFooter(content.site)
        : '';

    app.innerHTML = `${renderNavbar(content.site, activeHref)}
${view.html}
${footer}
${ownerStrip()}
${notice()}`;

    applyMeta(view);
    // Formatted text can hold Q-Mail links of an earlier publisher.
    for (const link of app.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      const href = link.getAttribute('href') ?? '';
      const corrected = normalizeContactLink(href, publishingName);
      if (corrected !== href) link.setAttribute('href', corrected);
    }
    view.mount?.(app, { content, publishingName });
    teardownMedia = mountQdnMedia(app, bridge);
    tools?.decorate();
    teardownNavbar = mountNavbar(route.kind === 'home' ? { scrollSpySectionIds: SECTION_IDS } : {});
  };

  const renderInPlace = (): void => {
    const { scrollY } = window;
    render(currentRoute);
    window.scrollTo({ top: scrollY, behavior: 'instant' });
  };

  /* Owner ------------------------------------------------------------------- */

  const signIn = async (remembered: boolean): Promise<void> => {
    if (publishingName === null || tools !== null || login === 'waiting') return;
    login = 'waiting';
    refreshStrip();
    const owner = await resolveOwner({
      ownerName: publishingName,
      bridge,
      nameOwner: (name) => fetchNameOwner(name),
    });
    const memory = ownerMemory(publishingName);
    login = 'idle';
    if (!isOwner(owner) || bridge === null) {
      memory.set(false);
      loginMessage = remembered || isOwner(owner) ? '' : VISITOR_REASON_TEXT[owner.reason];
      refreshStrip();
      return;
    }
    try {
      const { createOwnerTools } = await import('./owner/tools');
      tools = createOwnerTools({
        app,
        deps: {
          owner,
          name: publishingName,
          reader: createHttpReader(),
          writer: createBridgeWriter(bridge),
          ...(pending === undefined ? {} : { pending }),
        },
        content: () => loaded,
        onSaved: (entity) => {
          loaded = withEntity(loaded, entity);
          renderInPlace();
        },
        mountMedia: (root) => mountQdnMedia(root, bridge),
      });
      memory.set(true);
      loginMessage = '';
      renderInPlace();
    } catch (error) {
      console.error('QWB owner tools failed to load:', error);
      loginMessage = 'The editing tools could not be loaded. Please reload the page.';
      refreshStrip();
    }
  };
  const signOut = async (): Promise<void> => {
    if (tools === null || !(await tools.closeEditor())) return;
    tools.dispose();
    tools = null;
    if (publishingName !== null) ownerMemory(publishingName).set(false);
    renderInPlace();
  };
  app.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const action = event.target.closest<HTMLElement>('[data-owner]')?.dataset.owner;
    if (action === 'login') void signIn(false);
    else if (action === 'edit') tools?.editSite();
    else if (action === 'exit') void signOut();
  });

  /* Navigation -------------------------------------------------------------- */

  const handleHashChange = (): void => {
    const { hash } = window.location;
    // A focus target is not a route: honour the focus and keep the current view.
    if (RESERVED_FOCUS_HASHES.includes(hash)) {
      focusMainContent();
      return;
    }
    if (hash === currentHash) return;
    if (tools?.isBusy() === true) {
      // Stay on the page until the owner decides about the unpublished changes.
      window.history.replaceState(null, '', currentHash === '' ? '#/' : currentHash);
      void tools.closeEditor().then((closed) => {
        if (closed) window.location.hash = hash;
      });
      return;
    }
    void tools?.closeEditor();

    const next = parseRoute(hash);
    const sameView = routeKey(next) === routeKey(currentRoute);
    currentRoute = next;
    currentHash = hash;
    if (!sameView) {
      render(next);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (next.kind === 'home' && next.anchor !== undefined) scrollToAnchor(next.anchor);
  };

  /* Entries that were not on the node yet ------------------------------------- */

  const retryLater = (): void => {
    const delay = RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - retriesLeft];
    if (loaded.status !== 'partial' || delay === undefined) return;
    setTimeout(() => {
      const start = loaded;
      void source.load().then((fresh) => {
        retriesLeft -= 1;
        // Published something meanwhile: what was read may be older.
        if (loaded !== start) return retryLater();
        // Never replace the page under an open editor or a half-written enquiry.
        const typing = currentRoute.kind === 'quote';
        if (tools?.isEditing() === true) return retryLater();
        const before = JSON.stringify(loaded.bundle);
        const better = fresh.status === 'ready' || fresh.origin === 'qdn';
        if (better) loaded = fresh;
        if (!typing && JSON.stringify(loaded.bundle) !== before) renderInPlace();
        else {
          app.querySelector('.content-notice')?.remove();
          app.insertAdjacentHTML('beforeend', notice());
        }
        retryLater();
      });
    }, delay);
  };

  if (loaded.diagnostics.length > 0) console.warn('QWB content diagnostics:', loaded.diagnostics);

  mountSkipLink();
  mountScrollToTop();
  mountExternalLinks();
  render(currentRoute);
  if (currentRoute.kind === 'home' && currentRoute.anchor !== undefined) {
    scrollToAnchor(currentRoute.anchor);
  }
  window.addEventListener('hashchange', handleHashChange);
  retryLater();
  if (publishingName !== null && ownerMemory(publishingName).get()) void signIn(true);
}

/**
 * Last-resort guard: an unexpected failure must never leave the page blank. The
 * fallback still names the site and gives a working way to make contact.
 */
function renderBootFailure(error: unknown): void {
  console.error('QWB boot failed:', error);
  const app = document.getElementById('app');
  if (app === null) return;
  const mail = normalizeContactLink(OWNER_QMAIL, resolvePublishingName(window.location.pathname));
  app.innerHTML = `<main id="main-content" class="container py-5" tabindex="-1">
<h1>Qortal Web Builders</h1>
<p>Custom websites and custom Qortal apps. The page could not be shown. Please reload it, or write to us.</p>
<p><a href="${escapeHtml(mail)}">Write a Q-Mail</a></p>
</main>`;
}

void boot().catch(renderBootFailure);
