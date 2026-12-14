import { describe, expect, it, vi } from 'vitest';

import { createQdnSource } from '../src/content/qdn-source';
import { createSeedSource } from '../src/content/repository';
import { seedBundle } from '../src/content/seed';
import { memoryReader, publishedStore } from './helpers';

const options = (reader: ReturnType<typeof memoryReader>) => ({
  reader,
  name: 'Qortal Web Builders',
  prefix: 'qwb_',
  limit: 500,
  fallback: createSeedSource(),
});

describe('QDN content source', () => {
  it('loads the published entities as ready, hiding hidden and deleted ones from visitors', async () => {
    const store = publishedStore();
    const hidden = { ...seedBundle.services[0]!, hidden: true };
    const deleted = { ...seedBundle.services[1]!, state: 'deleted' as const, deletedAt: 1 };
    store.set(hidden.id, hidden);
    store.set(deleted.id, deleted);

    const result = await createQdnSource(options(memoryReader(store))).load();
    expect(result.origin).toBe('qdn');
    expect(result.status).toBe('ready');
    expect(result.bundle.services.map((service) => service.id)).not.toContain(hidden.id);
    expect(result.bundle.services.map((service) => service.id)).not.toContain(deleted.id);
    expect(result.raw.services.map((service) => service.id)).toEqual(
      expect.arrayContaining([hidden.id, deleted.id]),
    );
  });

  it('falls back to the seed with a reason when QDN cannot be reached', async () => {
    const reader = memoryReader(new Map(), { searchError: new Error('HTTP 404') });
    const result = await createQdnSource(options(reader)).load();
    expect(result.origin).toBe('seed');
    expect(result.status).toBe('partial');
    expect(result.diagnostics[0]).toContain('QDN is unavailable');
    expect(result.bundle.works.length).toBeGreaterThan(0);
  });

  it('uses the built-in site text, without a warning, until the owner publishes one', async () => {
    const service = { ...seedBundle.services[0]!, rev: 2, title: 'Published service title' };
    const result = await createQdnSource(options(memoryReader(publishedStore([service])))).load();
    expect(result).toMatchObject({ status: 'ready', origin: 'qdn', publishedIds: [service.id] });
    expect(result.raw.site).toEqual(seedBundle.site);
    expect(result.raw.services.find((item) => item.id === service.id)?.title).toBe(service.title);
  });

  it('skips an entry in an old format without troubling the visitor', async () => {
    const store = publishedStore();
    store.set(seedBundle.works[0]!.id, { ...seedBundle.works[0]!, payload: { broken: true } });
    const result = await createQdnSource(options(memoryReader(store))).load();
    expect(result.status).toBe('ready');
    expect(result.diagnostics.join(' ')).toContain('skipped');
    expect(result.bundle.works).toHaveLength(seedBundle.works.length - 1);
  });

  it('leaves out an entry that the node cannot deliver in time, and says so', async () => {
    const store = publishedStore();
    const slow = seedBundle.works[0]!.id;
    const reader = memoryReader(store);
    const result = await createQdnSource({
      ...options({
        ...reader,
        fetchJson: (name, id) =>
          id === slow ? new Promise(() => undefined) : reader.fetchJson(name, id),
      }),
      deadlineMs: 50,
    }).load();
    expect(result).toMatchObject({ status: 'partial', unreadIds: [slow] });
    expect(result.raw.works.map((work) => work.id)).not.toContain(slow);
  });

  it('rejects a payload whose id does not match the identifier it was read under', async () => {
    const store = publishedStore();
    const moved = { ...seedBundle.services[0]! };
    store.set(seedBundle.services[1]!.id, moved);
    const result = await createQdnSource(options(memoryReader(store))).load();
    expect(result.diagnostics.join(' ')).toContain('does not match its identifier');
  });

  it('shows one of two entries with the same address', async () => {
    const store = publishedStore();
    const [first, second] = seedBundle.works;
    store.set(second!.id, {
      ...second!,
      payload: { ...second!.payload, slug: first!.payload.slug },
    });
    const result = await createQdnSource(options(memoryReader(store))).load();
    expect(result.status).toBe('ready');
    expect(result.bundle.works).toHaveLength(seedBundle.works.length - 1);
    expect(result.diagnostics.join(' ')).toContain('already in use');
  });

  it('never throws, so the app always has content to show', async () => {
    const reader = {
      searchIdentifiers: vi.fn(() => Promise.reject(new Error('boom'))),
      fetchJson: vi.fn(),
    };
    await expect(createQdnSource(options(reader)).load()).resolves.toMatchObject({
      origin: 'seed',
    });
  });
});
