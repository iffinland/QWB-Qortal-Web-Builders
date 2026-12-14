/** Builds the form controls for the fields that `forms.ts` describes. */

import { checkLink } from '../content/links';
import { createMediaField } from './media-field';
import { createRichEditor } from './rich-editor';
import type { Column, Field, FormValues, RowsField } from './forms';
import { icon } from './icons';
import type { Uploads } from './uploads';

export interface FieldContext {
  readonly uploads: Uploads;
  /** Id of the datalist with the addresses inside this site. */
  readonly linksId: string;
  /** The page address of a published entry never changes: links to it would break. */
  readonly slugLocked: boolean;
  readonly slugPrefix: string;
  readonly onChange: () => void;
  readonly onError: (field: string, message: string | null) => void;
}

export interface FieldControl {
  readonly field: Field;
  readonly element: HTMLElement;
  read(values: FormValues): void;
  setError(message: string | null): void;
  hasError(): boolean;
  focus(): void;
  destroy?(): void;
}

type Inner = Omit<FieldControl, 'field' | 'setError' | 'hasError'> & {
  /** The id of the single input that the field label belongs to. */
  readonly inputId?: string;
};

export function createField(field: Field, values: FormValues, context: FieldContext): FieldControl {
  const inner = createInner(field, values, context);
  const element = document.createElement('div');
  element.className = `qe-field qe-field--${field.type}`;
  element.dataset.field = field.name;

  if (field.type !== 'checkbox') {
    const label = document.createElement(inner.inputId === undefined ? 'div' : 'label');
    label.className = 'qe-label';
    label.textContent = field.label;
    if (label instanceof HTMLLabelElement && inner.inputId !== undefined) {
      label.htmlFor = inner.inputId;
    } else {
      inner.element.setAttribute('role', 'group');
      inner.element.setAttribute('aria-label', field.label);
    }
    element.append(label);
  }
  element.append(inner.element);
  if (field.help !== undefined) {
    const help = document.createElement('p');
    help.className = 'qe-help';
    help.textContent = field.help;
    element.append(help);
  }
  const error = document.createElement('p');
  error.className = 'qe-error';
  error.setAttribute('role', 'alert');
  error.hidden = true;
  element.append(error);

  return {
    ...inner,
    field,
    element,
    hasError: () => !error.hidden,
    setError: (message) => {
      error.textContent = message ?? '';
      error.hidden = message === null;
      element.classList.toggle('has-error', message !== null);
    },
  };
}

function createInner(field: Field, values: FormValues, context: FieldContext): Inner {
  switch (field.type) {
    case 'text':
    case 'textarea':
    case 'slug':
      return createText(field.name, field.type, values.text[field.name] ?? '', context);
    case 'checkbox':
      return createSwitch(field, values.flags[field.name] === true, context);
    case 'tags':
      return createTags(field, values.rows[field.name] ?? [], context);
    case 'rows':
      return createRows(field, values.rows[field.name] ?? [], context);
    case 'image':
    case 'images':
      return createMediaField(field, values.images[field.name] ?? [], context);
    case 'video': {
      const video = values.video[field.name] ?? null;
      return createMediaField(field, video === null ? [] : [video], context);
    }
    case 'rich': {
      const editor = createRichEditor({
        label: field.label,
        html: values.rich[field.name] ?? '',
        tools: field.tools,
        uploads: context.uploads,
        onChange: context.onChange,
        onError: (message) => context.onError(field.name, message),
      });
      return {
        element: editor.element,
        read: (into) => {
          into.rich[field.name] = editor.getHtml();
        },
        focus: editor.focus,
        destroy: editor.destroy,
      };
    }
  }
}

function createText(
  name: string,
  type: 'text' | 'textarea' | 'slug',
  value: string,
  context: FieldContext,
): Inner {
  const inputId = `qe-${name}`;
  const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
  input.id = inputId;
  input.name = name;
  input.value = value;
  if (input instanceof HTMLTextAreaElement) input.rows = 3;
  else input.type = 'text';
  input.addEventListener('input', context.onChange);
  let element: HTMLElement = input;
  if (type === 'slug') {
    element = document.createElement('div');
    const address = document.createElement('p');
    address.className = 'qe-help';
    const describe = (): void => {
      address.textContent = context.slugLocked
        ? `${context.slugPrefix}${input.value} – fixed, so that shared links keep working.`
        : `${context.slugPrefix}${input.value || '…'} – cannot be changed after publishing.`;
    };
    input.readOnly = context.slugLocked;
    input.addEventListener('input', describe);
    describe();
    element.append(input, address);
  }
  return {
    element,
    inputId,
    read: (values) => {
      values.text[name] = input.value;
    },
    focus: () => input.focus(),
  };
}

function createSwitch(field: Field, checked: boolean, context: FieldContext): Inner {
  const element = document.createElement('label');
  element.className = 'qe-switch';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.name = field.name;
  input.checked = checked;
  input.addEventListener('change', context.onChange);
  element.append(input, field.label);
  return {
    element,
    read: (values) => {
      values.flags[field.name] = input.checked;
    },
    focus: () => input.focus(),
  };
}

function createTags(
  field: Field,
  initial: readonly (readonly string[])[],
  context: FieldContext,
): Inner {
  const inputId = `qe-${field.name}`;
  const element = document.createElement('div');
  element.className = 'qe-tags';
  const input = document.createElement('input');
  input.type = 'text';
  input.id = inputId;
  input.placeholder = 'Type and press Enter';
  let tags = initial.map((row) => row[0] ?? '').filter((tag) => tag !== '');

  const render = (): void => {
    for (const chip of element.querySelectorAll('.qe-chip')) chip.remove();
    for (const tag of tags) {
      const chip = document.createElement('span');
      chip.className = 'qe-chip';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove ${tag}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        tags = tags.filter((other) => other !== tag);
        render();
        context.onChange();
        input.focus();
      });
      chip.append(tag, remove);
      input.before(chip);
    }
  };
  const commit = (): void => {
    const typed = input.value.split(',').map((tag) => tag.trim());
    const added = typed.filter((tag) => tag !== '');
    input.value = '';
    if (added.length === 0) return;
    tags = [...new Set([...tags, ...added])];
    render();
    context.onChange();
  };
  input.addEventListener('input', () => {
    if (input.value.includes(',')) commit();
    else context.onChange();
  });
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
    } else if (event.key === 'Backspace' && input.value === '' && tags.length > 0) {
      tags = tags.slice(0, -1);
      render();
      context.onChange();
    }
  });
  element.append(input);
  render();
  return {
    element,
    inputId,
    read: (values) => {
      commit();
      values.rows[field.name] = tags.map((tag) => [tag]);
    },
    focus: () => input.focus(),
  };
}

function createRows(
  field: RowsField,
  initial: readonly (readonly string[])[],
  context: FieldContext,
): Inner {
  const element = document.createElement('div');
  element.className = `qe-rows qe-rows--${field.columns.length}`;
  const list = document.createElement('div');
  list.className = 'qe-rows__list';
  element.append(list);
  const fixedRows = field.single === true || field.locked === true;

  const refresh = (): void => {
    if (fixedRows) return;
    const rows = [...list.children];
    rows.forEach((row, index) => {
      const up = row.querySelector<HTMLButtonElement>('[data-row="up"]');
      const down = row.querySelector<HTMLButtonElement>('[data-row="down"]');
      if (up) up.disabled = index === 0;
      if (down) down.disabled = index === rows.length - 1;
    });
  };
  const add = (cells: readonly string[]): HTMLElement => {
    const row = document.createElement('div');
    row.className = 'qe-row';
    const inputs = document.createElement('div');
    inputs.className = 'qe-row__cells';
    inputs.append(
      ...field.columns.map((column, index) => createCell(column, cells[index] ?? '', context)),
    );
    row.append(inputs);
    if (!fixedRows) {
      const tools = document.createElement('div');
      tools.className = 'qe-row__tools';
      const tool = (name: 'up' | 'down' | 'remove', label: string, run: () => void): void => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'qe-tool';
        button.dataset.row = name;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.innerHTML = icon(name);
        button.addEventListener('click', () => {
          run();
          refresh();
          context.onChange();
        });
        tools.append(button);
      };
      tool('up', 'Move up', () => row.previousElementSibling?.before(row));
      tool('down', 'Move down', () => row.nextElementSibling?.after(row));
      tool('remove', 'Remove', () => row.remove());
      row.append(tools);
    }
    list.append(row);
    return row;
  };

  for (const row of initial) add(row);
  if (field.single === true && initial.length === 0) add([]);
  if (!fixedRows) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'qe-btn qe-btn--add';
    button.innerHTML = `${icon('add')} `;
    button.append(field.addLabel ?? 'Add');
    button.addEventListener('click', () => {
      add([]).querySelector('input')?.focus();
      refresh();
      context.onChange();
    });
    element.append(button);
  }
  refresh();

  return {
    element,
    read: (values) => {
      values.rows[field.name] = [...list.children].map((row) =>
        [...row.querySelectorAll<HTMLElement>('[data-cell]')].map((cell) => {
          if (!(cell instanceof HTMLInputElement)) return cell.dataset.cell ?? '';
          return cell.type === 'checkbox' ? String(cell.checked) : cell.value;
        }),
      );
    },
    focus: () => element.querySelector<HTMLElement>('input, button')?.focus(),
  };
}

function createCell(column: Column, value: string, context: FieldContext): HTMLElement {
  if (column.kind === 'fixed') {
    const name = document.createElement('strong');
    name.className = 'qe-cell qe-cell--fixed';
    name.dataset.cell = value;
    name.textContent = value.replaceAll('-', ' ');
    return name;
  }
  const cell = document.createElement('label');
  const input = document.createElement('input');
  input.dataset.cell = '';
  if (column.kind === 'toggle') {
    cell.className = 'qe-cell qe-switch';
    input.type = 'checkbox';
    input.checked = value === 'true';
    input.addEventListener('change', context.onChange);
    cell.append(input, column.label);
    return cell;
  }
  cell.className = `qe-cell qe-cell--${column.kind}`;
  input.type = 'text';
  input.value = value;
  if (column.placeholder !== undefined) input.placeholder = column.placeholder;
  input.addEventListener('input', context.onChange);
  cell.append(column.label, input);
  if (column.kind === 'link') {
    input.setAttribute('list', context.linksId);
    input.placeholder = 'https://…, qortal://… or #/…';
    input.spellcheck = false;
    input.autocapitalize = 'off';
    const note = document.createElement('small');
    const describe = (): void => {
      const check = input.value.trim() === '' ? null : checkLink(input.value);
      note.textContent = check === null ? '' : check.ok ? check.note : check.error;
      note.classList.toggle('is-wrong', check !== null && !check.ok);
    };
    input.addEventListener('input', describe);
    describe();
    cell.append(note);
  }
  return cell;
}
