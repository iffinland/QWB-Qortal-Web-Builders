/** One large, short-lived badge at the top of the page, also above open dialogs. */

export interface ToastOptions {
  readonly detail?: string;
  readonly kind?: 'success' | 'error' | 'progress';
  readonly durationMs?: number;
}

let hideTimer: ReturnType<typeof setTimeout> | undefined;

function toastElement(): HTMLElement {
  const existing = document.getElementById('toast');
  if (existing !== null) return existing;
  const toast = document.createElement('div');
  toast.id = 'toast';
  toast.className = 'toast-badge';
  toast.setAttribute('role', 'status');
  // A popover is drawn in the top layer, so an open dialog cannot cover it.
  toast.setAttribute('popover', 'manual');
  document.body.append(toast);
  return toast;
}

export function showToast(message: string, options: ToastOptions = {}): void {
  const kind = options.kind ?? 'success';
  const toast = toastElement();
  const icon = document.createElement('span');
  icon.className = 'toast-badge__icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = { success: '✓', error: '!', progress: '…' }[kind];
  const text = document.createElement('span');
  const title = document.createElement('strong');
  title.textContent = message;
  text.append(title);
  if (options.detail !== undefined) {
    const detail = document.createElement('span');
    detail.className = 'toast-badge__detail';
    detail.textContent = options.detail;
    text.append(detail);
  }
  hideToast(toast);
  toast.dataset.kind = kind;
  toast.replaceChildren(icon, text);
  toast.classList.add('is-visible');
  if (typeof toast.showPopover === 'function') toast.showPopover();
  clearTimeout(hideTimer);
  hideTimer = setTimeout(
    () => hideToast(toast),
    options.durationMs ?? (kind === 'success' ? 4500 : 9000),
  );
}

function hideToast(toast: HTMLElement): void {
  if (!toast.classList.contains('is-visible')) return;
  toast.classList.remove('is-visible');
  if (typeof toast.hidePopover === 'function') toast.hidePopover();
}
