/**
 * wonderful-gtm · useGtmPageView(), page views driven by your router
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
'use client';

import { useEffect, useRef } from 'react';
import { markPageSeen, trackPageView } from '../core/pageview';
import type { GtmParams } from '../core/types';

/** Options of `useGtmPageView`. */
export interface UseGtmPageViewOptions {
  /**
   * Also send an event for the page the visitor landed on. Off by default because the
   * Google tag in GTM normally sends the first page view itself.
   * @default false
   */
  initial?: boolean;
  /** Extra params for every page view sent by this hook. */
  params?: GtmParams;
}

/**
 * Sends a page view each time `path` changes. Pass the current path from your router.
 * Use it instead of the `trackPageViews` prop when you want the router to be the source
 * of truth. Using both is harmless when they report the same URL: a repeat is dropped.
 *
 * @param path Current path, with query string if you want it counted,
 *   for example `location.pathname + location.search`. Defaults to the browser location.
 * @param options `initial` and extra `params`.
 * @example
 * // React Router
 * function PageViews() {
 *   const location = useLocation();
 *   useGtmPageView(location.pathname + location.search);
 *   return null;
 * }
 */
export function useGtmPageView(path?: string | null, options: UseGtmPageViewOptions = {}): void {
  const first = useRef(true);
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const url = path ?? undefined;
    if (first.current) {
      first.current = false;
      if (!latest.current.initial) {
        // Remember the landing page so a later history event for it is not counted.
        markPageSeen(url);
        return;
      }
    }
    trackPageView(url, latest.current.params);
  }, [path]);
}
