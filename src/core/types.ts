/**
 * wonderful-gtm · public types (options, payloads, consent, typed event map)
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */

/** Any bag of event params. Keys become Data Layer Variables in GTM. */
export type GtmParams = Record<string, unknown>;

/** When the automatic listener is allowed to send a form event. See `GtmFormOptions.trackOn`. */
export type TrackOn = 'submit' | 'valid';

/**
 * Extra params merged into every form event.
 * Either a fixed object or a function that receives the form.
 * The form is `null` when `trackFormSubmit('some-name')` was called with a name only.
 *
 * @example
 * formParams: (form) => ({ site_section: form?.closest('section')?.id ?? 'unknown' })
 */
export type FormParams = GtmParams | ((form: HTMLFormElement | null) => GtmParams | null | undefined);

/**
 * Options that control form tracking. All of them can be changed at runtime with
 * `setFormConfig()`.
 */
export interface GtmFormOptions {
  /**
   * Listen for every form submission on the page and send an event for it.
   * @default true
   */
  trackForms?: boolean;
  /**
   * Event name for form submissions.
   * A form can override it with `data-gtm-event="lead_form"`.
   * @default 'form_submit'
   */
  formEvent?: string;
  /** Extra params merged into every form event. Object, or function of the form. */
  formParams?: FormParams;
  /**
   * When the automatic listener sends the event.
   *
   * - `'submit'` (default): on every `submit` event. The browser only fires `submit`
   *   after its own validation passed, unless the form has `novalidate`.
   * - `'valid'`: also require all fields to pass HTML constraint validation. This matters
   *   for `novalidate` forms (most React form libraries set it).
   *
   * Neither mode can see validation done in your own JavaScript. For that, track manually
   * with `trackFormSubmit()` on success.
   * @default 'submit'
   */
  trackOn?: TrackOn;
  /**
   * Also send the event when a submit handler called `event.preventDefault()`.
   * Keep it `true` in single page apps, where every JS handled form calls it.
   * Set it to `false` on classic server rendered sites, where `preventDefault()` usually
   * means "a script blocked this submission".
   * @default true
   */
  trackPrevented?: boolean;
  /** CSS selector. Forms that match it, or sit inside an element that matches it, are skipped. */
  ignoreSelector?: string;
  /**
   * Field names whose VALUES may be sent, as `form_values`. Empty by default: no value
   * ever leaves the page unless its field name is listed here. Password, token and
   * card like fields are skipped even when listed.
   * @default []
   */
  includeFieldValues?: readonly string[];
  /**
   * Extra query string param names to remove from `page_location`, on top of the
   * built in list (token, email, password and so on).
   * @default []
   */
  sensitiveQueryParams?: readonly string[];
}

/** One Consent Mode v2 signal. */
export type ConsentValue = 'granted' | 'denied';

/**
 * Consent Mode v2 signals.
 *
 * ```
 * ┌─────────────────────────┬───────────────────────────────────────────┐
 * │ key                     │ covers                                    │
 * ├─────────────────────────┼───────────────────────────────────────────┤
 * │ ad_storage              │ advertising cookies                       │
 * │ ad_user_data            │ sending user data to Google for ads       │
 * │ ad_personalization      │ personalised ads (remarketing)            │
 * │ analytics_storage       │ analytics cookies                         │
 * │ functionality_storage   │ site function storage (language and so on)│
 * │ personalization_storage │ personalisation storage                   │
 * │ security_storage        │ security storage (auth, fraud prevention) │
 * └─────────────────────────┴───────────────────────────────────────────┘
 * ```
 */
export interface ConsentState {
  ad_storage?: ConsentValue;
  ad_user_data?: ConsentValue;
  ad_personalization?: ConsentValue;
  analytics_storage?: ConsentValue;
  functionality_storage?: ConsentValue;
  personalization_storage?: ConsentValue;
  security_storage?: ConsentValue;
}

/** Consent defaults. Same signals plus the two settings Google allows on `default` only. */
export interface ConsentDefault extends ConsentState {
  /** Milliseconds tags wait for a `setConsent()` update before they fire. */
  wait_for_update?: number;
  /** ISO 3166-2 region codes these defaults apply to, for example `['ES', 'US-CA']`. */
  region?: string[];
}

/** Options for `initGtm()` and props of `<GtmProvider>`. */
export interface GtmOptions extends GtmFormOptions {
  /** Your container id, for example `GTM-ABC1234`. */
  gtmId: string;
  /**
   * Name of the global data layer array.
   * @default 'dataLayer'
   */
  dataLayerName?: string;
  /** `gtm_auth` value of a GTM environment. Use together with `preview`. */
  auth?: string;
  /** `gtm_preview` value of a GTM environment, for example `env-3`. */
  preview?: string;
  /** CSP nonce put on the injected script tag. */
  nonce?: string;
  /**
   * Where gtm.js is loaded from. Set it for server side tagging,
   * for example `https://sgtm.example.com`. A full URL that ends in `.js` is used as is.
   * @default 'https://www.googletagmanager.com'
   */
  scriptUrl?: string;
  /**
   * Master switch. When `false` nothing is loaded, nothing is pushed and no listener
   * is attached. Events sent while disabled are dropped, not saved for later.
   * @default true
   */
  enabled?: boolean;
  /**
   * Log every data layer push to the console.
   * @default false
   */
  debug?: boolean;
  /**
   * Set to `false` when the page already loads GTM (for example from a snippet in the
   * HTML). The library then only uses the existing data layer.
   * @default true
   */
  injectScript?: boolean;
  /** Consent Mode v2 defaults, pushed before gtm.js starts. */
  defaultConsent?: ConsentDefault;
  /**
   * Send a page view event when the URL changes through the History API
   * (`pushState`, `replaceState`, back and forward).
   * @default false
   */
  trackPageViews?: boolean;
  /**
   * Event name for page views.
   * @default 'page_view'
   */
  pageViewEvent?: string;
  /**
   * Also send a page view for the first page load. Off by default because the Google
   * tag in GTM normally sends the first page view itself.
   * @default false
   */
  trackInitialPageView?: boolean;
}

/** A value read from a form field. Only produced for allow listed field names. */
export type FieldValue = string | boolean | string[];

/**
 * What a form event looks like in the data layer.
 *
 * ```
 * ┌───────────────┬──────────┬──────────────────────────────────────────────────┐
 * │ key           │ type     │ value                                            │
 * ├───────────────┼──────────┼──────────────────────────────────────────────────┤
 * │ event         │ string   │ 'form_submit', or formEvent, or data-gtm-event   │
 * │ form_id       │ string   │ id attribute, '' when missing                    │
 * │ form_name     │ string   │ data-gtm-name, name, aria-label or id            │
 * │ form_action   │ string   │ action URL, no query string, no hash             │
 * │ form_method   │ string   │ 'get' or 'post'                                  │
 * │ form_fields   │ string[] │ field NAMES only                                 │
 * │ form_values   │ object   │ only when includeFieldValues is set              │
 * │ form_trigger  │ string   │ 'auto' (listener) or 'manual' (trackFormSubmit)  │
 * │ page_path     │ string   │ location.pathname                                │
 * │ page_location │ string   │ URL with sensitive query params removed          │
 * │ timestamp     │ string   │ ISO 8601 time of the submission                  │
 * │ ...           │ any      │ formParams, data-gtm-param-*, manual params      │
 * └───────────────┴──────────┴──────────────────────────────────────────────────┘
 * ```
 */
export interface FormSubmitPayload extends GtmParams {
  event: string;
  form_id: string;
  form_name: string;
  form_action: string;
  form_method: string;
  form_fields: string[];
  form_values?: Record<string, FieldValue | undefined>;
  form_trigger: 'auto' | 'manual';
  page_path: string;
  page_location: string;
  timestamp: string;
}

/** What a page view event looks like in the data layer. */
export interface PageViewPayload extends GtmParams {
  event: string;
  page_path: string;
  page_location: string;
}

/**
 * Declare your own events here to get autocomplete and type checks on `pushEvent`.
 * It is empty by default, which means any event name and any params are accepted.
 *
 * @example
 * declare module 'wonderful-gtm' {
 *   interface GtmEventMap {
 *     sign_up: { method: 'email' | 'google' };
 *     add_to_cart: { item_id: string; value: number };
 *     logout: undefined;
 *   }
 * }
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface GtmEventMap {}

/** Params tuple for one event of a map: optional when the event has no required params. */
export type EventArgs<M, K extends keyof M> = undefined extends M[K]
  ? [params?: M[K]]
  : Record<string, never> extends M[K]
    ? [params?: M[K]]
    : [params: M[K]];

/**
 * Signature of `pushEvent`.
 * With an empty event map it accepts anything. With a declared map it only accepts the
 * declared names and checks their params.
 */
export type PushEvent<M = GtmEventMap> = [keyof M] extends [never]
  ? (name: string, params?: GtmParams) => void
  : <K extends keyof M & string>(name: K, ...args: EventArgs<M, K>) => void;
