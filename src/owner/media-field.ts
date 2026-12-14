/**
 * Image, gallery and video fields: thumbnails with their description, buttons to
 * reorder and remove, and a drop zone. A chosen file shows at once from the
 * owner's device; it is published together with the entry.
 */

import { resolveImageUrl, videoUrl } from '../content/media';
import type { ImageRef, VideoRef } from '../content/schema';
import { placeholderCover } from '../ui/placeholder';
import type { FieldContext, FieldControl } from './fields';
import type { PlainField } from './forms';
import { icon } from './icons';

type Item = ImageRef | VideoRef;

const isVideo = (item: Item): item is VideoRef => !('source' in item);

export function createMediaField(
  field: PlainField,
  initial: readonly Item[],
  context: FieldContext,
): Omit<FieldControl, 'field' | 'setError' | 'hasError'> {
  const video = field.type === 'video';
  const many = field.type === 'images';
  let items: Item[] = [...initial];

  const element = document.createElement('div');
  element.className = 'qe-media';
  const list = document.createElement('div');
  list.className = `qe-media__list${many ? ' qe-media__list--many' : ''}`;
  const drop = document.createElement('label');
  drop.className = 'qe-drop';
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = video ? 'video/*' : 'image/*';
  input.multiple = many;
  input.dataset.mediaField = field.name;
  const prompt = document.createElement('span');
  drop.append(input, prompt);
  element.append(list, drop);

  const change = (next: Item[]): void => {
    items = next;
    render();
    context.onChange();
  };

  const add = async (files: readonly File[]): Promise<void> => {
    const errors: string[] = [];
    for (const file of many ? files : files.slice(0, 1)) {
      prompt.textContent = `Preparing ${file.name}…`;
      try {
        const ref = await context.uploads.add(file, video ? 'VIDEO' : 'IMAGE');
        const item: Item = video
          ? { ...ref, title: '' }
          : { source: 'qdn', service: 'IMAGE', ...ref, alt: '' };
        // A real picture takes the place of the drawn placeholder cover.
        const kept = items.filter((other) => isVideo(other) || other.source !== 'placeholder');
        change(many ? [...kept, item] : [item]);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : 'The file could not be read.');
      }
    }
    render();
    context.onError(field.name, errors.length === 0 ? null : errors.join(' '));
  };

  const tool = (name: string, label: string, run: () => void): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'qe-tool';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = icon(name);
    button.addEventListener('click', run);
    return button;
  };

  const move = (index: number, step: number): void => {
    const next = [...items];
    const [item] = next.splice(index, 1);
    if (item === undefined) return;
    next.splice(index + step, 0, item);
    change(next);
  };

  const renderItem = (item: Item, index: number): HTMLElement => {
    const card = document.createElement('figure');
    card.className = 'qe-media__item';
    const media = document.createElement(isVideo(item) ? 'video' : 'img');
    const stored = isVideo(item) || item.source === 'qdn' ? item : null;
    const local = stored === null ? undefined : context.uploads.localUrl(stored.identifier);
    media.src = local ?? (isVideo(item) ? videoUrl(item) : resolveImageUrl(item, placeholderCover));
    if (stored !== null && local === undefined) {
      media.dataset.qdnService = isVideo(item) ? 'VIDEO' : 'IMAGE';
      media.dataset.qdnName = stored.name;
      media.dataset.qdnIdentifier = stored.identifier;
    }
    if (media instanceof HTMLVideoElement) {
      media.controls = true;
      media.preload = 'metadata';
    } else {
      media.alt = '';
    }
    const tools = document.createElement('div');
    tools.className = 'qe-media__tools';
    if (many && index === 0) {
      const badge = document.createElement('span');
      badge.className = 'qe-chip';
      badge.textContent = 'Cover';
      tools.append(badge);
    }
    if (many) {
      const earlier = tool('left', 'Move earlier', () => move(index, -1));
      const later = tool('right', 'Move later', () => move(index, 1));
      earlier.disabled = index === 0;
      later.disabled = index === items.length - 1;
      tools.append(earlier, later);
    }
    const remove = tool('remove', isVideo(item) ? 'Remove video' : 'Remove image', () =>
      change(items.filter((_, position) => position !== index)),
    );
    remove.dataset.mediaRemove = field.name;
    tools.append(remove);
    card.append(media, tools);

    if (isVideo(item) || item.source !== 'placeholder') {
      const text = document.createElement('input');
      text.type = 'text';
      text.value = isVideo(item) ? item.title : item.alt;
      text.placeholder = isVideo(item) ? 'Title of the video' : 'What is in the picture?';
      text.setAttribute('aria-label', isVideo(item) ? 'Video title' : 'Image description');
      text.addEventListener('input', () => {
        items = items.map((other, position) =>
          position !== index
            ? other
            : isVideo(other)
              ? { ...other, title: text.value }
              : { ...other, alt: text.value },
        );
        context.onChange();
      });
      card.append(text);
    }
    return card;
  };

  function render(): void {
    list.replaceChildren(...items.map(renderItem));
    list.hidden = items.length === 0;
    const what = video ? 'a video' : many ? 'images' : 'an image';
    const limit = video ? '200 MB' : '10 MB';
    prompt.innerHTML = `${icon(video ? 'add' : 'image')} <strong>${items.length > 0 && !many ? 'Replace' : 'Add'}</strong> ${what} or drop ${many ? 'them' : 'it'} here <small>up to ${limit}</small>`;
  }

  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    input.value = '';
    void add(files);
  });
  drop.addEventListener('dragover', (event) => {
    event.preventDefault();
    drop.classList.add('is-over');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (event) => {
    event.preventDefault();
    drop.classList.remove('is-over');
    void add([...(event.dataTransfer?.files ?? [])]);
  });
  render();

  return {
    element,
    read: (values) => {
      if (video) values.video[field.name] = items.find(isVideo) ?? null;
      else values.images[field.name] = items.filter((item): item is ImageRef => !isVideo(item));
    },
    focus: () => input.focus(),
  };
}
