/**
 * Rich text field: a Tiptap editor with an icon toolbar, modelled on the editor of
 * the Generic CMS. `basic` is for short texts on cards, `full` adds headings,
 * quotes, code, images and tables for long texts.
 *
 * Images inside the text are stored by their final QDN address. Until the entry is
 * saved, the picture itself comes from the owner's device (uploads.ts).
 */

import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import Underline from '@tiptap/extension-underline';
import { checkLink } from '../content/links';
import { qdnFileUrl } from '../content/media';
import { escapeHtml } from '../ui/html';
import { sanitizeRichText } from '../ui/rich-text';
import { icon } from './icons';
import type { Uploads } from './uploads';

export interface RichEditorOptions {
  readonly label: string;
  readonly html: string;
  readonly tools: 'basic' | 'full';
  readonly uploads: Uploads;
  readonly onChange: () => void;
  readonly onError: (message: string) => void;
}

export interface RichEditor {
  readonly element: HTMLElement;
  /** The formatted text, or an empty string. */
  readonly getHtml: () => string;
  readonly focus: () => void;
  readonly destroy: () => void;
}

interface Tool {
  readonly icon: string;
  readonly label: string;
  readonly run: () => void;
  readonly active?: () => boolean;
  readonly enabled?: () => boolean;
}

export function createRichEditor(options: RichEditorOptions): RichEditor {
  const { uploads } = options;
  const full = options.tools === 'full';

  const element = document.createElement('div');
  element.className = `qe-rich qe-rich--${options.tools}`;
  element.innerHTML = `<div class="qe-rich__bar" role="toolbar" aria-label="Formatting: ${escapeHtml(options.label)}"></div>
    <div class="qe-rich__table" role="toolbar" aria-label="Table" hidden></div>
    <div class="qe-rich__link" role="group" aria-label="Link" hidden>
      <label class="qe-rich__link-text">Text <input type="text" data-link-text placeholder="Shown to the visitor"></label>
      <label>Address <input type="text" data-link-address placeholder="https://…, qortal://… or #/…" autocomplete="off" spellcheck="false" autocapitalize="off"></label>
      <p class="qe-help" role="status" data-link-note></p>
      <div class="qe-rich__link-actions">
        <button type="button" class="qe-btn qe-btn--primary" data-link-apply>Save link</button>
        <button type="button" class="qe-btn" data-link-remove>Remove link</button>
        <button type="button" class="qe-btn" data-link-cancel>Cancel</button>
      </div>
    </div>
    <div class="qe-rich__text rich-content"></div>
    <input type="file" accept="image/*" multiple hidden>`;
  const find = <E extends HTMLElement>(selector: string): E => {
    const found = element.querySelector<E>(selector);
    if (found === null) throw new Error(`missing ${selector}`);
    return found;
  };
  const bar = find('.qe-rich__bar');
  const tableBar = find('.qe-rich__table');
  const linkPanel = find('.qe-rich__link');
  const linkText = find<HTMLInputElement>('[data-link-text]');
  const linkAddress = find<HTMLInputElement>('[data-link-address]');
  const linkNote = find('[data-link-note]');
  const linkApply = find<HTMLButtonElement>('[data-link-apply]');
  const linkRemove = find<HTMLButtonElement>('[data-link-remove]');
  const fileInput = find<HTMLInputElement>('input[type="file"]');

  const insertImages = async (files: readonly File[], at?: number): Promise<void> => {
    for (const file of files) {
      try {
        const ref = await uploads.add(file, 'IMAGE');
        if (editor.isDestroyed) return;
        const node = {
          type: 'image',
          attrs: { src: qdnFileUrl('IMAGE', ref.name, ref.identifier), alt: '' },
        };
        editor
          .chain()
          .focus()
          .insertContentAt(at ?? editor.state.selection.to, node)
          .run();
      } catch (error) {
        options.onError(error instanceof Error ? error.message : 'The image could not be read.');
      }
    }
  };
  const imagesOf = (data: DataTransfer | null): File[] =>
    [...(data?.files ?? [])].filter((file) => file.type.startsWith('image/'));

  const editor = new Editor({
    element: find('.qe-rich__text'),
    content: sanitizeRichText(options.html),
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        // Short texts are shown on cards, where larger blocks would not fit.
        ...(full ? {} : { blockquote: false, codeBlock: false, horizontalRule: false }),
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        protocols: ['qortal'],
        HTMLAttributes: { target: null, rel: null },
      }),
      Placeholder.configure({ placeholder: full ? 'Write here…' : 'Write a short text…' }),
      ...(full
        ? [
            editableImage(uploads),
            Table.configure({ resizable: false }),
            TableRow,
            TableHeader,
            TableCell,
          ]
        : []),
    ],
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': options.label,
      },
      handleKeyDown: (_view, event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
          event.preventDefault();
          openLink();
          return true;
        }
        return false;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = imagesOf(event.dataTransfer);
        if (moved || files.length === 0) return false;
        event.preventDefault();
        if (full) {
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
          void insertImages(files, at?.pos);
        }
        return true;
      },
      handlePaste: (_view, event) => {
        const files = imagesOf(event.clipboardData);
        // Word and web pages add a picture of the text to the text itself.
        if (files.length === 0 || event.clipboardData?.types.includes('text/html') === true) {
          return false;
        }
        event.preventDefault();
        if (full) void insertImages(files);
        return true;
      },
    },
    onUpdate: options.onChange,
    onTransaction: () => refresh(),
  });

  /* Toolbar ---------------------------------------------------------------- */

  const run = () => editor.chain().focus();
  const groups: Tool[][] = [
    [
      {
        icon: 'bold',
        label: 'Bold',
        run: () => run().toggleBold().run(),
        active: () => editor.isActive('bold'),
      },
      {
        icon: 'italic',
        label: 'Italic',
        run: () => run().toggleItalic().run(),
        active: () => editor.isActive('italic'),
      },
      {
        icon: 'underline',
        label: 'Underline',
        run: () => run().toggleUnderline().run(),
        active: () => editor.isActive('underline'),
      },
      {
        icon: 'strike',
        label: 'Strikethrough',
        run: () => run().toggleStrike().run(),
        active: () => editor.isActive('strike'),
      },
      { icon: 'link', label: 'Link', run: () => openLink(), active: () => editor.isActive('link') },
    ],
    [
      {
        icon: 'bullets',
        label: 'Bullet list',
        run: () => run().toggleBulletList().run(),
        active: () => editor.isActive('bulletList'),
      },
      {
        icon: 'numbers',
        label: 'Numbered list',
        run: () => run().toggleOrderedList().run(),
        active: () => editor.isActive('orderedList'),
      },
    ],
    [
      {
        icon: 'clear',
        label: 'Clear formatting',
        run: () => run().unsetAllMarks().clearNodes().run(),
      },
      {
        icon: 'undo',
        label: 'Undo',
        run: () => run().undo().run(),
        enabled: () => editor.can().undo(),
      },
      {
        icon: 'redo',
        label: 'Redo',
        run: () => run().redo().run(),
        enabled: () => editor.can().redo(),
      },
    ],
  ];
  if (full) {
    groups.unshift([
      {
        icon: 'h2',
        label: 'Heading',
        run: () => run().toggleHeading({ level: 2 }).run(),
        active: () => editor.isActive('heading', { level: 2 }),
      },
      {
        icon: 'h3',
        label: 'Small heading',
        run: () => run().toggleHeading({ level: 3 }).run(),
        active: () => editor.isActive('heading', { level: 3 }),
      },
    ]);
    groups[2]?.push(
      {
        icon: 'quote',
        label: 'Highlighted note',
        run: () => run().toggleBlockquote().run(),
        active: () => editor.isActive('blockquote'),
      },
      {
        icon: 'code',
        label: 'Code',
        run: () => run().toggleCodeBlock().run(),
        active: () => editor.isActive('codeBlock'),
      },
    );
    groups.splice(3, 0, [
      { icon: 'image', label: 'Image', run: () => fileInput.click() },
      {
        icon: 'table',
        label: 'Table',
        run: () => insertTable(),
        enabled: () => !editor.isActive('table'),
      },
      {
        icon: 'divider',
        label: 'Dividing line',
        run: () => run().setHorizontalRule().run(),
      },
    ]);
  }

  const insertTable = (): void => {
    run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    // A table at the very end would leave no place to write below it.
    const { doc, schema, tr } = editor.state;
    const paragraph = schema.nodes.paragraph;
    if (doc.lastChild?.type.name === 'table' && paragraph !== undefined) {
      editor.view.dispatch(tr.insert(doc.content.size, paragraph.create()));
    }
  };

  const toolButtons: [HTMLButtonElement, Tool][] = [];
  for (const group of groups) {
    const holder = document.createElement('span');
    holder.className = 'qe-rich__group';
    for (const tool of group) {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'qe-tool';
      control.title = tool.label;
      control.setAttribute('aria-label', tool.label);
      control.innerHTML = icon(tool.icon);
      control.addEventListener('click', tool.run);
      holder.append(control);
      toolButtons.push([control, tool]);
    }
    bar.append(holder);
  }
  const tableTools: readonly (readonly [string, () => void])[] = [
    ['Add row', () => run().addRowAfter().run()],
    ['Add column', () => run().addColumnAfter().run()],
    ['Delete row', () => run().deleteRow().run()],
    ['Delete column', () => run().deleteColumn().run()],
    ['Heading row on/off', () => run().toggleHeaderRow().run()],
    ['Delete table', () => run().deleteTable().run()],
  ];
  for (const [label, action] of tableTools) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'qe-btn';
    control.textContent = label;
    control.addEventListener('click', action);
    tableBar.append(control);
  }
  // The text stays selected while a toolbar button is pressed.
  for (const toolbar of [bar, tableBar]) {
    toolbar.addEventListener('mousedown', (event) => event.preventDefault());
  }

  function refresh(): void {
    for (const [control, tool] of toolButtons) {
      if (tool.active !== undefined) {
        const active = tool.active();
        control.classList.toggle('is-active', active);
        control.setAttribute('aria-pressed', String(active));
      }
      if (tool.enabled !== undefined) control.disabled = !tool.enabled();
    }
    tableBar.hidden = !full || !editor.isActive('table');
  }

  fileInput.addEventListener('change', () => {
    const files = [...(fileInput.files ?? [])];
    fileInput.value = '';
    void insertImages(files);
  });

  /* Link panel -------------------------------------------------------------- */

  let linkRange: { from: number; to: number } | null = null;

  function openLink(): void {
    const active = editor.isActive('link');
    if (active) editor.chain().extendMarkRange('link').run();
    const { from, to } = editor.state.selection;
    linkRange = { from, to };
    const href: unknown = active ? editor.getAttributes('link').href : '';
    linkAddress.value = typeof href === 'string' ? href : '';
    linkText.value = '';
    linkText.parentElement?.toggleAttribute('hidden', from !== to);
    linkRemove.hidden = !active;
    linkPanel.hidden = false;
    describeLink();
    (from === to ? linkText : linkAddress).focus();
  }
  function describeLink(): void {
    const check = checkLink(linkAddress.value);
    linkApply.disabled = !check.ok;
    linkNote.textContent = check.ok
      ? check.note
      : linkAddress.value.trim() === ''
        ? 'Paste a web address, a Qortal link or the address of a page on this site.'
        : check.error;
  }
  function closeLink(): void {
    linkPanel.hidden = true;
    linkRange = null;
    editor.commands.focus();
  }
  function applyLink(): void {
    const check = checkLink(linkAddress.value);
    if (!check.ok || linkRange === null) return;
    const { from, to } = linkRange;
    if (from === to) {
      const text = linkText.value.trim() || check.href;
      const marks = [{ type: 'link', attrs: { href: check.href } }];
      run()
        .insertContentAt(from, [
          { type: 'text', text, marks },
          { type: 'text', text: ' ' },
        ])
        .run();
    } else {
      run().setTextSelection({ from, to }).setLink({ href: check.href }).setTextSelection(to).run();
    }
    closeLink();
  }
  linkAddress.addEventListener('input', describeLink);
  linkApply.addEventListener('click', applyLink);
  linkRemove.addEventListener('click', () => {
    if (linkRange !== null) run().setTextSelection(linkRange).unsetLink().run();
    closeLink();
  });
  find('[data-link-cancel]').addEventListener('click', closeLink);
  linkPanel.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      applyLink();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeLink();
    }
  });

  refresh();

  return {
    element,
    getHtml: () => (editor.isEmpty ? '' : sanitizeForStorage(editor.getHTML())),
    focus: () => void editor.commands.focus(),
    destroy: () => editor.destroy(),
  };
}

/** Stored HTML carries no display attributes; those are added whenever it is shown. */
function sanitizeForStorage(html: string): string {
  const holder = document.createElement('div');
  holder.innerHTML = sanitizeRichText(html);
  for (const node of holder.querySelectorAll('[title], [data-qdn-identifier]')) {
    for (const name of [
      'title',
      'data-qdn-service',
      'data-qdn-name',
      'data-qdn-identifier',
    ] as const) {
      node.removeAttribute(name);
    }
  }
  return holder.innerHTML;
}

/** An image with its description and a remove button below it. */
function editableImage(uploads: Uploads) {
  return Image.extend({
    addNodeView() {
      return ({ node, editor, getPos }) => {
        let current = node;
        const dom = document.createElement('div');
        dom.className = 'qe-image';
        const picture = document.createElement('img');
        const tools = document.createElement('div');
        tools.className = 'qe-image__tools';
        const alt = document.createElement('input');
        alt.type = 'text';
        alt.placeholder = 'Describe the image for people who cannot see it';
        alt.setAttribute('aria-label', 'Image description');
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'qe-btn qe-btn--danger';
        remove.textContent = 'Remove';
        tools.append(alt, remove);
        dom.append(picture, tools);

        const show = (): void => {
          const src = String(current.attrs.src ?? '');
          const url = uploads.localUrlFor(src) ?? src;
          if (picture.getAttribute('src') !== url) picture.src = url;
          const description = String(current.attrs.alt ?? '');
          picture.alt = description;
          if (alt.value !== description) alt.value = description;
        };
        show();
        alt.addEventListener('input', () => {
          const position = typeof getPos === 'function' ? getPos() : undefined;
          if (position === undefined) return;
          editor.view.dispatch(editor.state.tr.setNodeAttribute(position, 'alt', alt.value));
        });
        remove.addEventListener('click', () => {
          const position = typeof getPos === 'function' ? getPos() : undefined;
          if (position === undefined) return;
          editor
            .chain()
            .focus()
            .deleteRange({ from: position, to: position + current.nodeSize })
            .run();
        });

        return {
          dom,
          update: (next) => {
            if (next.type !== current.type) return false;
            current = next;
            show();
            return true;
          },
          stopEvent: (event) => event.target instanceof Node && tools.contains(event.target),
          ignoreMutation: () => true,
        };
      };
    },
  });
}
