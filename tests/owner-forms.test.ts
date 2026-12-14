import { describe, expect, it } from 'vitest';
import { resolvePublishingName } from '../src/config';
import { validateEntity } from '../src/content/schema';
import type { AnyEntity } from '../src/content/schema';
import { fromValues, toValues } from '../src/owner/forms';
import { allSeedEntities } from './helpers';

const STAMP = 1_800_000_000_000;

function sampleOf<K extends AnyEntity['kind']>(kind: K): Extract<AnyEntity, { kind: K }> {
  const found = allSeedEntities().find((entity) => entity.kind === kind);
  if (found === undefined) throw new Error(`seed has no ${kind}`);
  return found as Extract<AnyEntity, { kind: K }>;
}

describe('owner form model', () => {
  it('takes the publishing name from the render path only', () => {
    expect(resolvePublishingName('/render/WEBSITE/Qortal%20Web%20Builders/')).toBe(
      'Qortal Web Builders',
    );
    expect(resolvePublishingName('/render/APP/x/')).toBe('x');
    expect(resolvePublishingName('/render/signature/abc')).toBeNull();
    expect(resolvePublishingName('/')).toBeNull();
  });

  it.each(allSeedEntities().map((entity) => [entity.id, entity] as const))(
    'round-trips %s without losing data',
    (_id, entity) => {
      const values = toValues(entity);
      const result = fromValues(entity, values, STAMP, entity.rev);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.entity.rev).toBe(entity.rev + 1);
      expect(validateEntity(result.entity)).toMatchObject({ ok: true });
      expect(toValues(result.entity)).toEqual(values);
    },
  );

  it('keeps separators and line breaks in texts as they were typed', () => {
    const entity = sampleOf('work');
    const values = toValues(entity);
    values.text.title = 'SVIK | Kommuuni';
    values.rows.links = [['Open | now', 'qortal://APP/A']];
    const result = fromValues(entity, values, STAMP, null);
    if (!result.ok || result.entity.kind !== 'work') throw new Error('expected a project');
    expect(result.entity.rev).toBe(1);
    expect(result.entity.title).toBe('SVIK | Kommuuni');
    expect(result.entity.payload.links).toEqual([{ label: 'Open | now', href: 'qortal://APP/A' }]);
  });

  it('names every missing field', () => {
    const entity = sampleOf('work');
    const values = toValues(entity);
    values.text.slug = '';
    values.rows.links = [['', '']];
    const result = fromValues(entity, values, STAMP, entity.rev);
    if (result.ok) throw new Error('expected errors');
    expect(result.errors.map((error) => error.field).sort()).toEqual(['links', 'slug']);
  });

  it('rejects unsafe addresses and completes web addresses', () => {
    const entity = sampleOf('service');
    const values = toValues(entity);
    values.rows.cta = [['Click', 'javascript:alert(1)']];
    expect(fromValues(entity, values, STAMP, entity.rev).ok).toBe(false);
    values.rows.cta = [['Click', 'example.org/a']];
    const result = fromValues(entity, values, STAMP, entity.rev);
    if (!result.ok || result.entity.kind !== 'service') throw new Error('expected a service');
    expect(result.entity.payload.cta?.href).toBe('https://example.org/a');
  });

  it('writes plain article blocks next to the formatted body', () => {
    const entity = sampleOf('article');
    const values = toValues(entity);
    values.rich.body =
      '<h2>Title</h2><p>First</p><ul><li><p>one</p></li></ul><blockquote><p>note</p></blockquote>';
    const result = fromValues(entity, values, STAMP, entity.rev);
    if (!result.ok || result.entity.kind !== 'article') throw new Error('expected an article');
    expect(result.entity.payload.blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'bullets',
      'note',
    ]);
  });
});
