/** Modal dialogs of the owner tools: plain `<dialog>` elements outside `#app`. */

export function createDialog(className: string, label: string): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = className;
  dialog.setAttribute('aria-label', label);
  document.body.append(dialog);
  return dialog;
}

export function showDialog(dialog: HTMLDialogElement): void {
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  // The page behind the dialog must not scroll.
  document.documentElement.classList.add('qe-open');
}

export function removeDialog(dialog: HTMLDialogElement): void {
  dialog.remove();
  if (document.querySelector('dialog[open]') === null) {
    document.documentElement.classList.remove('qe-open');
  }
}

export interface Question {
  readonly title: string;
  readonly text: string;
  readonly confirm: string;
  readonly cancel?: string;
  readonly danger?: boolean;
}

/** Asks a yes/no question. `window.confirm` can be blocked inside the Qortal frame. */
export function ask(question: Question): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = createDialog('qe-ask', question.title);
    const title = document.createElement('h2');
    title.textContent = question.title;
    const text = document.createElement('p');
    text.textContent = question.text;
    const actions = document.createElement('div');
    actions.className = 'qe-ask__actions';
    const finish = (answer: boolean): void => {
      removeDialog(dialog);
      resolve(answer);
    };
    const add = (label: string, className: string, answer: boolean): HTMLButtonElement => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `qe-btn ${className}`;
      button.textContent = label;
      button.dataset.answer = answer ? 'yes' : 'no';
      button.addEventListener('click', () => finish(answer));
      actions.append(button);
      return button;
    };
    const cancel = add(question.cancel ?? 'Cancel', '', false);
    add(
      question.confirm,
      question.danger === true ? 'qe-btn--danger-fill' : 'qe-btn--primary',
      true,
    );
    dialog.append(title, text, actions);
    dialog.addEventListener('close', () => finish(false));
    showDialog(dialog);
    cancel.focus();
  });
}
