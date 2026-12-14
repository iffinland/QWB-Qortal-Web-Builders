import type { ContentBundle } from '../content/schema';
import { findArticleBySlug, findWorkBySlug } from '../content/repository';
import type { Route } from '../router';
import { createHomeView } from './home';
import { createNotFoundView } from './not-found';
import { createPostView } from './post-page';
import { createPostsView } from './posts-page';
import { createQuoteView } from './quote-page';
import type { View } from './types';
import { createWorkView } from './work-page';
import { createWorksView } from './works-page';

export function resolveView(route: Route, content: ContentBundle): View {
  switch (route.kind) {
    case 'home':
      return createHomeView(content);
    case 'works':
      return createWorksView(content);
    case 'work': {
      const work = findWorkBySlug(content, route.slug);
      return work === undefined
        ? createNotFoundView(content, `/work/${route.slug}`)
        : createWorkView(content, work);
    }
    case 'posts':
      return createPostsView(content);
    case 'post': {
      const article = findArticleBySlug(content, route.slug);
      return article === undefined
        ? createNotFoundView(content, `/post/${route.slug}`)
        : createPostView(content, article);
    }
    case 'quote':
      return createQuoteView(content);
    case 'not-found':
      return createNotFoundView(content, route.hash);
  }
}
