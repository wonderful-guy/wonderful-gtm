/**
 * wonderful-gtm · <TrackedForm>, a <form> that writes the data-gtm attributes for you
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
'use client';

import { forwardRef, type ComponentPropsWithoutRef } from 'react';

/** Props of `<TrackedForm>`: every `<form>` prop plus the tracking props below. */
export interface TrackedFormProps extends ComponentPropsWithoutRef<'form'> {
  /** Value for `form_name`. Rendered as `data-gtm-name`. */
  gtmName?: string;
  /** Event name for this form. Rendered as `data-gtm-event`. */
  gtmEvent?: string;
  /**
   * Extra params for this form. Each key is rendered as `data-gtm-param-<key>`,
   * so values arrive in GTM as strings.
   */
  gtmParams?: Record<string, string | number | boolean | null | undefined>;
  /** Skip this form completely. Rendered as `data-gtm-ignore`. */
  gtmIgnore?: boolean;
  /**
   * Turn the automatic event off for this form because you call `trackFormSubmit`
   * yourself (for example on success). Rendered as `data-gtm-manual`.
   */
  gtmManual?: boolean;
}

/** `planTier` and `plan_tier` both become the attribute suffix `plan-tier`. */
function attributeSuffix(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

/**
 * A plain `<form>` with typed props for the tracking attributes. It adds no listener of
 * its own: the delegated listener of `<GtmProvider>` reads the attributes on submit.
 *
 * ```
 * ┌────────────────────────────┬──────────────────────────────┐
 * │ prop                       │ rendered attribute           │
 * ├────────────────────────────┼──────────────────────────────┤
 * │ gtmName="newsletter"       │ data-gtm-name="newsletter"   │
 * │ gtmEvent="lead_form"       │ data-gtm-event="lead_form"   │
 * │ gtmParams={{ plan: 'pro' }}│ data-gtm-param-plan="pro"    │
 * │ gtmIgnore                  │ data-gtm-ignore              │
 * │ gtmManual                  │ data-gtm-manual              │
 * └────────────────────────────┴──────────────────────────────┘
 * ```
 *
 * @param props Form props and tracking props.
 * @returns A `<form>` element. The ref points at it.
 * @example
 * <TrackedForm gtmName="newsletter" gtmEvent="lead_form" gtmParams={{ placement: 'footer' }}>
 *   <input name="email" type="email" required />
 *   <button>Subscribe</button>
 * </TrackedForm>
 */
export const TrackedForm = forwardRef<HTMLFormElement, TrackedFormProps>(function TrackedForm(
  { gtmName, gtmEvent, gtmParams, gtmIgnore, gtmManual, children, ...formProps },
  ref,
) {
  const attributes: Record<string, string> = {};
  if (gtmName) attributes['data-gtm-name'] = gtmName;
  if (gtmEvent) attributes['data-gtm-event'] = gtmEvent;
  if (gtmIgnore) attributes['data-gtm-ignore'] = '';
  if (gtmManual) attributes['data-gtm-manual'] = '';
  for (const [key, value] of Object.entries(gtmParams ?? {})) {
    const suffix = attributeSuffix(key);
    if (suffix && value !== null && value !== undefined) attributes[`data-gtm-param-${suffix}`] = String(value);
  }
  return (
    <form ref={ref} {...formProps} {...attributes}>
      {children}
    </form>
  );
});
