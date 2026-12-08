/**
 * wonderful-gtm · the one shared runtime state object, kept on `window`
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import type { GtmFormOptions, GtmOptions } from './types';

/**
 * Lifecycle of the library on one page.
 *
 * ```
 *            initGtm({ enabled: true })
 *   idle ──────────────────────────────▶ on ◀──┐
 *    │                                    │    │ initGtm again
 *    │ initGtm({ enabled: false })        │    │ with enabled true
 *    └──────────────────────────────────▶ off ─┘
 *
 *   idle  pushes wait in `queue`       (nothing is in the data layer yet)
 *   on    pushes go to the data layer  (queue is flushed first, in order)
 *   off   pushes are dropped           (queue is thrown away)
 * ```
 */
export type Status = 'idle' | 'on' | 'off';

/** A submit event seen in the capture phase that has not been sent or dropped yet. */
export interface PendingSubmit {
  form: HTMLFormElement;
  name: string;
  payload: Record<string, unknown>;
  /** Set when `trackFormSubmit` was called for this form while the event was in flight. */
  claimed: boolean;
}

/** Options after defaults were applied. */
export type ResolvedOptions = Required<
  Omit<GtmOptions, 'auth' | 'preview' | 'nonce' | 'formParams' | 'ignoreSelector' | 'defaultConsent'>
> &
  Pick<GtmOptions, 'auth' | 'preview' | 'nonce' | 'formParams' | 'ignoreSelector' | 'defaultConsent'>;

export interface GtmState {
  status: Status;
  /** Options from the latest `initGtm` or `<GtmProvider>`. */
  base: ResolvedOptions;
  /** Runtime changes from `setFormConfig`. They win over `base`. */
  overrides: Partial<GtmFormOptions>;
  /** Pushes made before the first init. Flushed in order right after `gtm.start`. */
  queue: unknown[];
  /** Containers that already got their `gtm.start` push and script tag. */
  containers: Set<string>;
  /** Data layers that already got the consent defaults. */
  consentDone: Set<string>;
  /** How many live `initGtm` calls want the DOM listeners. Listeners go away at zero. */
  listenerCount: number;
  detachListeners: (() => void) | null;
  /** How many live `initGtm` calls asked for History API page views. */
  historyCount: number;
  detachHistory: (() => void) | null;
  pending: Map<Event, PendingSubmit>;
  /** Forms and form names the developer tracks by hand. The listener leaves them alone. */
  manualForms: WeakSet<HTMLFormElement>;
  manualNames: Set<string>;
  /** Time of the last automatic event per form. Only used for the double count warning. */
  lastAuto: WeakMap<HTMLFormElement, number>;
  /** Path + query of the last page view, so the same URL is never sent twice in a row. */
  lastPage: string | null;
  warned: Set<string>;
}

export const DEFAULTS: ResolvedOptions = {
  gtmId: '',
  dataLayerName: 'dataLayer',
  scriptUrl: 'https://www.googletagmanager.com',
  enabled: true,
  debug: false,
  injectScript: true,
  trackForms: true,
  formEvent: 'form_submit',
  trackOn: 'submit',
  trackPrevented: true,
  includeFieldValues: [],
  sensitiveQueryParams: [],
  trackPageViews: false,
  pageViewEvent: 'page_view',
  trackInitialPageView: false,
  auth: undefined,
  preview: undefined,
  nonce: undefined,
  formParams: undefined,
  ignoreSelector: undefined,
  defaultConsent: undefined,
};

const KEY = '__wonderfulGtm__';

type Holder = { [KEY]?: GtmState };

function createState(): GtmState {
  return {
    status: 'idle',
    base: { ...DEFAULTS },
    overrides: {},
    queue: [],
    containers: new Set(),
    consentDone: new Set(),
    listenerCount: 0,
    detachListeners: null,
    historyCount: 0,
    detachHistory: null,
    pending: new Map(),
    manualForms: new WeakSet(),
    manualNames: new Set(),
    lastAuto: new WeakMap(),
    lastPage: null,
    warned: new Set(),
  };
}

/** True in a browser (or jsdom). False during server rendering. */
export function hasDom(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

/**
 * Returns the shared state, or `null` on the server.
 *
 * Why on `window` and not in a module variable: the package ships several bundles
 * (ESM, CJS, `wonderful-gtm`, `wonderful-gtm/core`). A page can end up with two copies of
 * this file. With module state each copy would inject its own script and attach its own
 * listener. One object on `window` makes every copy agree.
 */
export function getState(): GtmState | null {
  if (!hasDom()) return null;
  const holder = window as unknown as Holder;
  return (holder[KEY] ??= createState());
}

/** Drops the shared state. Only `resetGtm` calls this. */
export function clearState(): void {
  if (!hasDom()) return;
  delete (window as unknown as Holder)[KEY];
}

/** Copy of `source` without keys whose value is `undefined`, so they do not hide defaults. */
export function defined<T extends object>(source: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(source) as (keyof T)[]) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

/** The options in force right now: defaults, then init options, then runtime overrides. */
export function effective(state: GtmState): ResolvedOptions {
  return { ...state.base, ...defined(state.overrides) } as ResolvedOptions;
}

/**
 * True unless the bundler replaced `process.env.NODE_ENV` with `'production'`.
 * The try/catch covers plain browsers where `process` does not exist.
 */
export function isDev(): boolean {
  try {
    return process.env.NODE_ENV !== 'production';
  } catch {
    return true;
  }
}

/** Prints a console warning once per message, in development only. */
export function warnOnce(message: string): void {
  if (!isDev()) return;
  const state = getState();
  if (state) {
    if (state.warned.has(message)) return;
    state.warned.add(message);
  }
  console.warn(`[wonderful-gtm] ${message}`);
}
