/**
 * wonderful-gtm · SPA page views (History API listener and manual call)
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { push } from './datalayer';
import { effective, getState } from './state';
import type { GtmParams, PageViewPayload } from './types';
import { sanitizeUrl } from './url';

function resolve(url: string | undefined): URL {
  return new URL(url || window.location.href, window.location.href);
}

/** Path plus query. Two navigations with the same key are one page view. */
function pageKey(url: URL): string {
  return url.pathname + url.search;
}

/**
 * Remembers a URL as "already counted" without sending anything.
 * Used for the first page load, which the Google tag in GTM normally counts itself.
 */
export function markPageSeen(url?: string): void {
  const state = getState();
  if (state) state.lastPage = pageKey(resolve(url));
}

/**
 * Sends a page view event. The same URL is never sent twice in a row, so it is safe to
 * call from several places (history listener, router hook, your own code).
 *
 * @param url Path or full URL of the page. Defaults to the current location.
 * @param params Extra params for the event.
 * @returns `true` when an event was sent, `false` when it was a repeat or GTM is off.
 * @example
 * trackPageView('/pricing', { page_type: 'marketing' });
 */
export function trackPageView(url?: string, params?: GtmParams): boolean {
  const state = getState();
  if (!state || state.status === 'off') return false;
  const options = effective(state);
  const target = resolve(url);
  const key = pageKey(target);
  if (state.lastPage === key) return false;
  state.lastPage = key;
  const payload: PageViewPayload = {
    ...params,
    event: options.pageViewEvent,
    page_path: target.pathname,
    page_location: sanitizeUrl(target.href, options.sensitiveQueryParams),
  };
  return push(payload);
}

type HistoryMethod = History['pushState'];

/**
 * Starts watching the History API. Returns a function that stops it.
 *
 * ```
 *   router calls history.pushState('/pricing')
 *                 │
 *                 ▼
 *   our wrapper ──▶ original pushState ──▶ URL is now /pricing
 *                 │
 *                 ▼
 *   trackPageView()  ── same URL as last time? ── yes ──▶ nothing
 *                                              └─ no ───▶ { event: 'page_view', ... }
 * ```
 *
 * Back and forward buttons are covered by the `popstate` listener.
 */
export function attachHistoryListener(): () => void {
  const history = window.history;
  const originalPush = history.pushState;
  const originalReplace = history.replaceState;
  let active = true;

  const onChange = (): void => {
    const state = getState();
    if (!active || !state || state.status !== 'on' || !effective(state).trackPageViews) return;
    trackPageView();
  };

  const wrap = (original: HistoryMethod): HistoryMethod =>
    function wrapped(this: History, ...args: Parameters<HistoryMethod>): void {
      original.apply(this, args);
      onChange();
    };

  const wrappedPush = wrap(originalPush);
  const wrappedReplace = wrap(originalReplace);
  history.pushState = wrappedPush;
  history.replaceState = wrappedReplace;
  window.addEventListener('popstate', onChange);

  return () => {
    active = false;
    window.removeEventListener('popstate', onChange);
    // Only put the originals back when nobody wrapped the methods after us.
    // Otherwise our wrapper stays in the chain, switched off by `active`.
    if (history.pushState === wrappedPush) history.pushState = originalPush;
    if (history.replaceState === wrappedReplace) history.replaceState = originalReplace;
  };
}
