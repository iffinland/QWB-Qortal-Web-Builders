import { describe, expect, it, vi } from 'vitest';

import { createPendingStore, PENDING_MAX_AGE_MS } from '../src/content/pending';
import { createQdnSource } from '../src/content/qdn-source';
import { createSeedSource } from '../src/content/repository';
import { confirmPublished, saveEntity } from '../src/content/save';
import type { WorkEntity } from '../src/content/schema';
import { seedBundle } from '../src/content/seed';
import type { QdnWriter } from '../src/qortal/adapter';
import { memoryReader, publishedStore } from './helpers';

const OWNER = { status: 'owner' as const, name: 'owner', address: 'QOWNER' };
const NAME = 'Qortal Web Builders';
const sleep = vi.fn(() => Promise.resolve());

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

/** A node that accepts publishes but shows them only after `release()`. */
function slowNode(store: Map<string, unknown>) {
  const waiting = new Map<string, unknown>();
  const writer: QdnWriter = {
    publishJson: ({ identifier, value }) => {
      waiting.set(identifier, structuredClone(value));
      return Promise.resolve();
    },
  };
  const release = () => {
    for (const [id, value] of waiting) store.set(id, value);
    waiting.clear();
  };
  return { writer, release };
}

const work = (rev: number, title: string): WorkEntity => ({
  ...seedBundle.works[0]!,
  rev,
  updatedAt: rev,
  title,
});

describe('publishes the node does not show yet', () => {
  it('accepts the next save on top of the owner’s own unconfirmed version', async () => {
    const store = publishedStore();
    const node = slowNode(store);
    const pending = createPendingStore(NAME, memoryStorage());
    const deps = {
      owner: OWNER,
      name: NAME,
      reader: memoryReader(store),
      writer: node.writer,
      pending,
      readBackAttempts: 2,
      sleep,
    };
    const first = await saveEntity(deps, work(2, 'Q-Mail changed'), 1);
    expect(first).toMatchObject({ status: 'saved', confirmed: false });
    expect(pending.get(work(2, '').id)?.rev).toBe(2);

    // The node still has revision 1: this is not a conflict.
    const second = await saveEntity(deps, work(3, 'Q-Mail changed TEST'), 2);
    expect(second).toMatchObject({ status: 'saved', confirmed: false });

    node.release();
    await expect(confirmPublished(deps, work(3, 'Q-Mail changed TEST'), 1)).resolves.toBe(
      'confirmed',
    );
    expect(pending.get(work(3, '').id)).toBeUndefined();
  });

  it('still refuses a save over a version someone else published', async () => {
    const store = publishedStore();
    store.set(work(1, '').id, work(4, 'From another device'));
    const pending = createPendingStore(NAME, memoryStorage());
    pending.set(work(2, 'Mine'));
    const writer = { publishJson: vi.fn(() => Promise.resolve()) };
    const outcome = await saveEntity(
      { owner: OWNER, name: NAME, reader: memoryReader(store), writer, pending, sleep },
      work(3, 'Mine again'),
      2,
    );
    expect(outcome.status).toBe('conflict');
    expect(writer.publishJson).not.toHaveBeenCalled();
  });

  it('reports a different version of the same revision as not arrived', async () => {
    const store = publishedStore();
    const pending = createPendingStore(NAME, memoryStorage());
    const writer: QdnWriter = {
      publishJson: ({ identifier, value }) => {
        store.set(identifier, { ...(value as unknown as WorkEntity), title: 'Something else' });
        return Promise.resolve();
      },
    };
    const outcome = await saveEntity(
      { owner: OWNER, name: NAME, reader: memoryReader(store), writer, pending, sleep },
      work(2, 'Mine'),
      1,
    );
    expect(outcome.status).toBe('verification-failed');
  });

  it('shows the owner’s version after a reload until the node has it', async () => {
    const store = publishedStore();
    const storage = memoryStorage();
    createPendingStore(NAME, storage).set(work(2, 'Not on the node yet'));
    const source = () =>
      createQdnSource({
        reader: memoryReader(store),
        name: NAME,
        prefix: 'qwb_',
        limit: 500,
        fallback: createSeedSource(),
        pending: createPendingStore(NAME, storage),
      });

    let loaded = await source().load();
    const shown = loaded.raw.works.find((entity) => entity.id === work(2, '').id);
    expect(shown).toMatchObject({ rev: 2, title: 'Not on the node yet' });
    expect(loaded.publishedIds).toContain(work(2, '').id);

    store.set(work(2, '').id, work(2, 'Not on the node yet'));
    loaded = await source().load();
    expect(createPendingStore(NAME, storage).all()).toEqual([]);
    expect(loaded.raw.works.find((entity) => entity.id === work(2, '').id)?.rev).toBe(2);
  });

  it('forgets an old unconfirmed version', () => {
    const storage = memoryStorage();
    let time = 1_000;
    createPendingStore(NAME, storage, () => time).set(work(2, 'Old'));
    time += PENDING_MAX_AGE_MS + 1;
    expect(createPendingStore(NAME, storage, () => time).all()).toEqual([]);
  });
});
