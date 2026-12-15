/**
 * QDN-backed content source.
 *
 * Reads the published `JSON` resources of the publishing name whose identifiers
 * start with `qwb_` (public, no authentication), validates each one and lays them
 * over the built-in content. Degradation is controlled:
 *  - built-in entries that were never published stay as they are;
 *  - a published entry that the node cannot deliver yet is left out and listed in
 *    `unreadIds`, because its built-in version may be deleted or outdated;
 *  - an entry in an unknown or old format is skipped with a diagnostic. A visitor
 *    can do nothing about it, so it does not count as a loading problem.
 * The views never see an unvalidated entity.
 */

import type { QdnReader } from '../qortal/adapter';
import type { PendingStore } from './pending';
import type { ContentLoadResult, ContentSource } from './repository';
import { publicBundle, sortBundle } from './repository';
import type { AnyEntity, SiteEntity } from './schema';
import { SITE_IDENTIFIER, validateEntity } from './schema';

export interface QdnSourceOptions {
  readonly reader: QdnReader;
  readonly name: string;
  readonly prefix: string;
  readonly limit: number;
  /** The built-in content that published entries are laid over. */
  readonly fallback: ContentSource;
  /** Payload reads that run at the same time. */
  readonly concurrency?: number;
  /** After this time the page is shown with what has arrived. */
  readonly deadlineMs?: number;
  /** The owner's published versions that this node may not show yet. */
  readonly pending?: PendingStore;
}

const UNREAD = Symbol('unread');

export function createQdnSource(options: QdnSourceOptions): ContentSource {
  const concurrency = Math.max(1, options.concurrency ?? 8);
  const deadlineMs = options.deadlineMs ?? 10_000;

  /** Reads every identifier; one that fails or is too late becomes `UNREAD`. */
  const readAll = async (identifiers: readonly string[]): Promise<Map<string, unknown>> => {
    const values = new Map<string, unknown>(identifiers.map((id) => [id, UNREAD]));
    const queue = [...identifiers];
    let closed = false;
    const worker = async (): Promise<void> => {
      for (let id = queue.shift(); id !== undefined && !closed; id = queue.shift()) {
        try {
          const value = await options.reader.fetchJson(options.name, id);
          // The search listed it, so "not found" means "not on this node yet".
          if (!closed && value !== null) values.set(id, value);
        } catch {
          // Stays unread; the app tries again later.
        }
      }
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, deadlineMs);
    });
    await Promise.race([Promise.all(Array.from({ length: concurrency }, worker)), deadline]);
    closed = true;
    clearTimeout(timer);
    return values;
  };

  return {
    id: 'qdn',
    describe: `published JSON resources under "${options.name}"`,
    async load(): Promise<ContentLoadResult> {
      const seed = await options.fallback.load();

      let identifiers: readonly string[];
      try {
        identifiers = await options.reader.searchIdentifiers({
          name: options.name,
          prefix: options.prefix,
          limit: options.limit,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'unknown error';
        return {
          ...seed,
          status: 'partial',
          diagnostics: [
            `QDN is unavailable (${message}); showing built-in content.`,
            ...seed.diagnostics,
          ],
        };
      }

      const diagnostics: string[] = [];
      const unreadIds: string[] = [];
      const published: AnyEntity[] = [];
      for (const [identifier, value] of await readAll(identifiers)) {
        if (value === UNREAD) {
          unreadIds.push(identifier);
          diagnostics.push(`${identifier}: could not be read yet`);
          continue;
        }
        const validation = validateEntity(value, identifier);
        if (!validation.ok) {
          diagnostics.push(...validation.errors.map((error) => `skipped: ${error}`));
        } else if (validation.value.id !== identifier) {
          diagnostics.push(`${identifier}: payload id does not match its identifier; skipped`);
        } else {
          published.push(validation.value);
        }
      }

      // The owner's own newer versions replace what the node still shows. One the
      // node already shows (or has replaced) is forgotten.
      for (const own of options.pending?.all() ?? []) {
        const index = published.findIndex((entity) => entity.id === own.id);
        const remote = index >= 0 ? published[index] : undefined;
        if (remote !== undefined && remote.rev >= own.rev) {
          options.pending?.remove(own.id);
          continue;
        }
        if (remote !== undefined) published[index] = own;
        else published.push(own);
        const unread = unreadIds.indexOf(own.id);
        if (unread >= 0) unreadIds.splice(unread, 1);
      }

      const listed = new Set([...identifiers, ...published.map((entity) => entity.id)]);
      const usedSlugs = new Set<string>();
      const merge = <E extends AnyEntity>(base: readonly E[], kind: E['kind']): E[] => {
        const own = (published.filter((entity) => entity.kind === kind) as E[]).sort(
          (a, b) => a.createdAt - b.createdAt,
        );
        return [...own, ...base.filter((entity) => !listed.has(entity.id))].filter((entity) => {
          if (entity.state !== 'active' || !('slug' in entity.payload)) return true;
          const key = `${kind}/${entity.payload.slug}`;
          if (usedSlugs.has(key)) {
            diagnostics.push(`${entity.id}: the address "${key}" is already in use; skipped`);
            return false;
          }
          usedSlugs.add(key);
          return true;
        });
      };

      const site = published.find(
        (entity): entity is SiteEntity => entity.kind === 'site' && entity.id === SITE_IDENTIFIER,
      );
      const raw = sortBundle({
        site: site ?? seed.raw.site,
        services: merge(seed.raw.services, 'service'),
        steps: merge(seed.raw.steps, 'step'),
        works: merge(seed.raw.works, 'work'),
        prices: merge(seed.raw.prices, 'price'),
        articles: merge(seed.raw.articles, 'article'),
      });

      return {
        status: unreadIds.length > 0 ? 'partial' : 'ready',
        origin: 'qdn',
        bundle: publicBundle(raw),
        raw,
        diagnostics,
        publishedIds: published.map((entity) => entity.id),
        unreadIds,
      };
    },
  };
}
