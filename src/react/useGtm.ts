/**
 * wonderful-gtm · useGtm(), the hook that hands out the tracking functions
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
'use client';

import { pushData, pushEvent, setConsent } from '../core/datalayer';
import { setFormConfig, trackFormSubmit } from '../core/forms';
import { trackPageView } from '../core/pageview';
import type { ConsentState, GtmEventMap, GtmFormOptions, GtmParams, PushEvent } from '../core/types';

/** What `useGtm()` returns. Every function is stable, so it is safe in dependency arrays. */
export interface GtmApi<M = GtmEventMap> {
  /** Sends `{ event: name, ...params }`. Typed by your event map when you declared one. */
  pushEvent: PushEvent<M>;
  /** Pushes a raw object, no event name added. */
  pushData: (data: GtmParams) => void;
  /** Sends the form event by hand. Never double counts inside a submit handler. */
  trackFormSubmit: (formOrName: HTMLFormElement | string | null | undefined, params?: GtmParams) => void;
  /** Sends a page view. The same URL twice in a row is sent once. */
  trackPageView: (url?: string, params?: GtmParams) => boolean;
  /** Sends a Consent Mode v2 update. */
  setConsent: (consent: ConsentState) => void;
  /** Changes form tracking options (event name, params and so on) at runtime. */
  setFormConfig: (options: Partial<GtmFormOptions>) => void;
}

// One frozen object for every caller: the functions hold no per component state.
const api: GtmApi = Object.freeze({
  pushEvent,
  pushData,
  trackFormSubmit,
  trackPageView,
  setConsent,
  setFormConfig,
});

/**
 * Returns the tracking functions.
 *
 * It does not read React context, so it also works in components rendered outside the
 * provider (portals, micro frontends) and when GTM was started with `initGtm()`.
 * Calls made before GTM started are kept and sent in order once it starts.
 *
 * @typeParam M Optional event map for this call only. Without it the global
 *   `GtmEventMap` applies.
 * @returns `{ pushEvent, pushData, trackFormSubmit, trackPageView, setConsent, setFormConfig }`
 * @example
 * const { trackFormSubmit, pushEvent } = useGtm();
 *
 * async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
 *   e.preventDefault();
 *   trackFormSubmit(e.currentTarget, { plan: 'pro' });
 * }
 */
export function useGtm<M = GtmEventMap>(): GtmApi<M> {
  return api as unknown as GtmApi<M>;
}
