/**
 * wonderful-gtm · <GtmProvider>, the one component for the app root
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
'use client';

import { useEffect, useLayoutEffect, type ReactNode } from 'react';
import { configureGtm, initGtm } from '../core/init';
import type { GtmOptions } from '../core/types';

/** Props of `<GtmProvider>`: every `GtmOptions` field plus `children`. */
export interface GtmProviderProps extends GtmOptions {
  children?: ReactNode;
}

/**
 * Layout effects run before normal effects. Starting GTM in a layout effect means a
 * child that sends an event from its own `useEffect` on first mount already finds GTM
 * started. On the server `useLayoutEffect` only prints a warning, so use `useEffect` there.
 */
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Loads Google Tag Manager and turns on automatic form tracking for the whole page.
 * Mount it once, around your app.
 *
 * ```
 *   mount ──▶ initGtm(props) ──▶ dataLayer + gtm.start + <script> + submit listener
 *   render ─▶ configureGtm(props)   new event name, params or debug apply at once
 *   unmount ▶ listeners removed     (the script stays, GTM cannot be unloaded)
 * ```
 *
 * React StrictMode runs effects twice in development. That is fine here: the script is
 * added once per container and the listener is counted, not stacked.
 *
 * @param props Container id and options. See `GtmOptions`.
 * @returns Its children, unchanged. It adds no DOM element.
 * @example
 * <GtmProvider gtmId="GTM-ABC1234" formEvent="form_submit" debug>
 *   <App />
 * </GtmProvider>
 */
export function GtmProvider({ children, ...options }: GtmProviderProps) {
  // Keep the stored options in step with the props on every render. This is one cheap
  // assignment, and it lets inline objects and functions (formParams) change freely
  // without restarting anything.
  useIsomorphicLayoutEffect(() => {
    configureGtm(options);
  });

  // Start (and stop) only when a prop changes that affects loading or listeners.
  useIsomorphicLayoutEffect(
    () => initGtm(options),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      options.gtmId,
      options.dataLayerName,
      options.auth,
      options.preview,
      options.nonce,
      options.scriptUrl,
      options.enabled,
      options.injectScript,
      options.trackPageViews,
      options.trackInitialPageView,
    ],
  );

  return <>{children}</>;
}
