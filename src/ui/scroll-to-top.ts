/** Scroll-to-top button (index.html). It stays hidden until the page is scrolled. */
export function mountScrollToTop(): void {
  const button = document.getElementById('to-top');
  if (!(button instanceof HTMLButtonElement)) return;

  const syncVisibility = (): void => {
    button.hidden = window.scrollY <= 20;
  };

  button.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  syncVisibility();
  window.addEventListener('scroll', syncVisibility, { passive: true });
}
