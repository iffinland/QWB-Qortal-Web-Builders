import { afterEach, describe, expect, it, vi } from 'vitest';
import { publicBundle, sortBundle } from '../src/content/repository';
import type { ContentLoadResult } from '../src/content/repository';
import type { AnyEntity } from '../src/content/schema';
import { seedBundle } from '../src/content/seed';
import { createOwnerTools } from '../src/owner/tools';
import { createHomeView } from '../src/views/home';
import { memoryReader } from './helpers';

function setup(unreadIds: readonly string[] = []) {
  const raw = sortBundle(seedBundle);
  const content: ContentLoadResult = {
    status: 'ready',
    origin: 'qdn',
    raw,
    bundle: publicBundle(raw),
    diagnostics: [],
    publishedIds: [],
    unreadIds,
  };
  const store = new Map<string, unknown>();
  const onSaved = vi.fn<(entity: AnyEntity) => void>();
  const app = document.createElement('div');
  document.body.append(app);
  app.innerHTML = createHomeView(content.bundle).html;
  const tools = createOwnerTools({
    app,
    deps: {
      owner: { status: 'owner', name: 'Owner', address: 'QOwner' },
      name: 'Owner',
      reader: memoryReader(store),
      writer: {
        publishJson: (request) => {
          store.set(request.identifier, request.value);
          return Promise.resolve();
        },
      },
    },
    content: () => content,
    onSaved,
    mountMedia: () => () => undefined,
  });
  tools.decorate();
  const press = (selector: string): void =>
    document.querySelector<HTMLButtonElement>(selector)!.click();
  return { tools, store, onSaved, press };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('owner tools', () => {
  const service = seedBundle.services[0]!;
  const card = `[data-owner-id="${service.id}"]`;

  it('hides a built-in entry by publishing it as revision one', async () => {
    const { store, onSaved, press } = setup();
    press(`${card} [data-action="toggle-hidden"]`);
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(store.get(service.id)).toMatchObject({ rev: 1, hidden: true });
  });

  it('deletes only after a confirmation', async () => {
    const { store, onSaved, press } = setup();
    press(`${card} [data-action="delete"]`);
    press('dialog [data-answer="no"]');
    await Promise.resolve();
    expect(store.size).toBe(0);
    press(`${card} [data-action="delete"]`);
    press('dialog [data-answer="yes"]');
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(store.get(service.id)).toMatchObject({ rev: 1, state: 'deleted' });
  });

  it('asks before closing an editor with changes, and not otherwise', async () => {
    const { tools, press } = setup();
    press(`${card} [data-action="edit"]`);
    expect(tools.isBusy()).toBe(false);
    expect(await tools.closeEditor()).toBe(true);

    press(`${card} [data-action="edit"]`);
    const title = document.querySelector<HTMLInputElement>('.qe-dialog [name="title"]')!;
    title.value = 'Changed';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    expect(tools.isBusy()).toBe(true);
    const closing = tools.closeEditor();
    press('.qe-ask [data-answer="no"]');
    expect(await closing).toBe(false);
    expect(title.isConnected).toBe(true);
    tools.dispose();
    expect(document.documentElement.classList.contains('qe-open')).toBe(false);
  });

  it('does not edit an entry that the node has not delivered', () => {
    const { tools, press } = setup([service.id]);
    press(`${card} [data-action="edit"]`);
    expect(tools.isEditing()).toBe(false);
    expect(document.getElementById('toast')?.textContent).toContain('still loading');
  });
});
