import type { ContentBundle } from '../content/schema';

/**
 * A view is a pure render function plus an optional mount hook.
 */
export interface View {
  readonly title: string;
  readonly description: string;
  readonly html: string;
  mount?(root: HTMLElement, context: ViewContext): void;
}

export interface ViewContext {
  readonly content: ContentBundle;
  /** The Qortal name this site is published under, or null outside Qortal. */
  readonly publishingName: string | null;
}
