/**
 * Versions the owner published that the node may not show yet.
 *
 * Qortal accepts a publish at once, but a node can take a minute or more (until
 * the next block, or until the data has arrived) before it serves the new
 * version. Until then the page keeps showing the owner's own version, and the
 * next save builds on it instead of on the older version the node still has.
 * The list survives a reload on this device and forgets an entry once the node
 * shows that revision, or after a while.
 */

import type { AnyEntity } from './schema';
import { validateEntity } from './schema';

export interface PendingStore {
  /** The owner's newest unconfirmed version of this entry, if any. */
  get(id: string): AnyEntity | undefined;
  set(entity: AnyEntity): void;
  remove(id: string): void;
  all(): readonly AnyEntity[];
}

interface StoredStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** How long an unconfirmed version is kept on this device. */
export const PENDING_MAX_AGE_MS = 60 * 60 * 1000;

export function createPendingStore(
  name: string,
  storage: StoredStorage | null = defaultStorage(),
  now: () => number = Date.now,
): PendingStore {
  const key = `qwb-pending:${name}`;
  const memory = new Map<string, { entity: AnyEntity; at: number }>();

  const read = (): void => {
    memory.clear();
    let stored: unknown;
    try {
      stored = JSON.parse(storage?.getItem(key) ?? '{}');
    } catch {
      return;
    }
    if (typeof stored !== 'object' || stored === null) return;
    for (const [id, item] of Object.entries(stored)) {
      if (typeof item !== 'object' || item === null) continue;
      const { entity, at } = item as { entity?: unknown; at?: unknown };
      if (typeof at !== 'number' || now() - at > PENDING_MAX_AGE_MS) continue;
      const checked = validateEntity(entity, id);
      if (checked.ok && checked.value.id === id) memory.set(id, { entity: checked.value, at });
    }
  };
  const write = (): void => {
    try {
      if (memory.size === 0) storage?.removeItem(key);
      else storage?.setItem(key, JSON.stringify(Object.fromEntries(memory)));
    } catch {
      // Without storage the list lasts until the page is closed.
    }
  };
  read();

  return {
    get: (id) => memory.get(id)?.entity,
    set: (entity) => {
      memory.set(entity.id, { entity, at: now() });
      write();
    },
    remove: (id) => {
      if (memory.delete(id)) write();
    },
    all: () => [...memory.values()].map((item) => item.entity),
  };
}

function defaultStorage(): StoredStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
