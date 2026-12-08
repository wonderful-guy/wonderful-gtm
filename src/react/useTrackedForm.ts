/**
 * wonderful-gtm · useTrackedForm(), manual tracking for one form without double counting
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
'use client';

import { useCallback, useRef } from 'react';
import { trackFormSubmit } from '../core/forms';
import type { GtmParams } from '../core/types';

/** Options of `useTrackedForm`. */
export interface UseTrackedFormOptions {
  /** Value for `form_name`. Falls back to the form's own name or id. */
  name?: string;
  /** Event name for this form. Falls back to the global `formEvent`. */
  event?: string;
  /** Params sent with every event of this form. */
  params?: GtmParams;
}

/** What `useTrackedForm` returns. */
export interface TrackedFormHandle {
  /** Put it on the `<form>`. It marks the form so the automatic listener skips it. */
  ref: (form: HTMLFormElement | null) => void;
  /** Sends the form event now. Call it when the submission really succeeded. */
  track: (params?: GtmParams) => void;
}

/**
 * For forms where you decide when the event is sent, for example after the server
 * answered. The ref puts `data-gtm-manual` on the form, so the automatic listener
 * ignores it and `track()` is the only event.
 *
 * ```
 *   automatic listener ──▶ sees data-gtm-manual ──▶ skips the form
 *   your code ──▶ await save() ──▶ track() ──▶ one event in the data layer
 * ```
 *
 * @param options Optional name, event name and fixed params.
 * @returns `{ ref, track }`
 * @example
 * const form = useTrackedForm({ name: 'signup' });
 *
 * <form ref={form.ref} onSubmit={handleSubmit(async (values) => {
 *   await api.signUp(values);
 *   form.track({ plan: values.plan });
 * })}>
 */
export function useTrackedForm(options: UseTrackedFormOptions = {}): TrackedFormHandle {
  const element = useRef<HTMLFormElement | null>(null);
  // Latest options in a ref, so `ref` and `track` keep one identity for the whole life
  // of the component and React does not detach and re-attach the ref on every render.
  const latest = useRef(options);
  latest.current = options;

  const ref = useCallback((form: HTMLFormElement | null) => {
    element.current = form;
    if (!form) return;
    form.setAttribute('data-gtm-manual', '');
    const { name, event } = latest.current;
    if (name && !form.hasAttribute('data-gtm-name')) form.setAttribute('data-gtm-name', name);
    if (event && !form.hasAttribute('data-gtm-event')) form.setAttribute('data-gtm-event', event);
  }, []);

  const track = useCallback((params?: GtmParams) => {
    const { name, event, params: fixed } = latest.current;
    const merged: GtmParams = { ...fixed, ...params };
    if (event && merged.event === undefined) merged.event = event;
    trackFormSubmit(element.current ?? name ?? null, merged);
  }, []);

  return { ref, track };
}
