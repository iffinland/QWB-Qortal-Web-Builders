import { describe, expect, it } from 'vitest';

import {
  newIdentifier,
  setHidden,
  slugFromTitle,
  movedOrder,
  tombstone,
} from '../src/content/edit';
import { validateEntity, isValidIdentifier, MAX_IDENTIFIER_LENGTH } from '../src/content/schema';
import { seedBundle } from '../src/content/seed';

describe('edit helpers', () => {
  it('creates identifiers that satisfy the policy and never exceed the length limit', () => {
    const id = newIdentifier('work', 'a'.repeat(200), 1789430400000, 'k3f9');
    expect(isValidIdentifier(id)).toBe(true);
    expect(id.length).toBeLessThanOrEqual(MAX_IDENTIFIER_LENGTH);
    expect(id.startsWith('qwb_work_')).toBe(true);
  });

  it('derives URL-safe slugs from titles', () => {
    expect(slugFromTitle('Qortal Suomi – Finland!')).toBe('qortal-suomi-finland');
    expect(slugFromTitle('Ääkkönen')).toBe('aakkonen');
    expect(slugFromTitle('!!!')).toBe('item');
  });

  it('advances the revision for hide, show and delete', () => {
    const work = seedBundle.works[0]!;
    const hidden = setHidden(work, true, 5);
    expect(hidden).toMatchObject({ hidden: true, rev: work.rev + 1, updatedAt: 5 });
    expect(validateEntity(hidden).ok).toBe(true);

    const deleted = tombstone(work, 6);
    expect(deleted).toMatchObject({ state: 'deleted', deletedAt: 6, rev: work.rev + 1 });
    expect(validateEntity(deleted).ok).toBe(true);
  });

  it('moves an entry between its new neighbours by changing only its own order', () => {
    const list = seedBundle.works.slice(0, 4);
    const orders = list.map((work) => work.order);
    expect(movedOrder(list, list[2]!.id, 'up')).toBe((orders[0]! + orders[1]!) / 2);
    expect(movedOrder(list, list[1]!.id, 'up')).toBeLessThan(orders[0]!);
    expect(movedOrder(list, list[2]!.id, 'down')).toBeGreaterThan(orders[3]!);
    expect(movedOrder(list, list[0]!.id, 'up')).toBeNull();
    expect(movedOrder(list, list[3]!.id, 'down')).toBeNull();
  });
});
