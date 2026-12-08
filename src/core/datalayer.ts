/**
 * wonderful-gtm · writing to the data layer (pushEvent, pushData, setConsent)
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { getState, isDev, warnOnce, type GtmState } from './state';
import type { ConsentDefault, ConsentState, GtmEventMap, GtmParams, PushEvent } from './types';

/** Most pushes we keep while waiting for the first init. Protects memory if init never comes. */
const MAX_QUEUE = 500;

/** Returns the data layer array, creating it when the page does not have one yet. */
export function ensureDataLayer(name: string): unknown[] {
  const holder = window as unknown as Record<string, unknown>;
  if (!Array.isArray(holder[name])) holder[name] = [];
  return holder[name] as unknown[];
}

function log(state: GtmState, label: string, item: unknown): void {
  if (!state.base.debug) return;
  // Consent commands are `arguments` objects. Print them as arrays so they are readable.
  const shown = isArguments(item) ? Array.from(item) : item;
  console.log(`[wonderful-gtm] ${label}`, shown);
}

function isArguments(item: unknown): item is IArguments {
  return Object.prototype.toString.call(item) === '[object Arguments]';
}

/** Writes one item straight to the data layer, no status checks. Init uses it for its own pushes. */
export function writeNow(state: GtmState, item: unknown): void {
  ensureDataLayer(state.base.dataLayerName).push(item);
  log(state, 'push', item);
}

/**
 * The single door every push goes through.
 *
 * ```
 *   pushEvent / trackFormSubmit / page view / setConsent
 *                        │
 *                        ▼
 *                 ┌─────────────┐   idle   ┌───────┐  first init
 *                 │   status?   ├─────────▶│ queue ├─────────────┐
 *                 └──┬───────┬──┘          └───────┘             │
 *                on  │       │ off                               ▼
 *                    ▼       ▼                          window.dataLayer
 *        window.dataLayer   dropped                     (after gtm.start,
 *                                                        in call order)
 * ```
 *
 * @returns `true` when the item reached the data layer or the queue.
 */
export function push(item: unknown): boolean {
  const state = getState();
  if (!state) return false; // server render: nothing to do
  if (state.status === 'off') {
    log(state, 'skipped (disabled)', item);
    return false;
  }
  if (state.status === 'idle') {
    if (state.queue.length >= MAX_QUEUE) {
      warnOnce(`More than ${MAX_QUEUE} events were sent before GTM was set up. Mount <GtmProvider> or call initGtm(). Extra events are dropped.`);
      return false;
    }
    state.queue.push(item);
    return true;
  }
  writeNow(state, item);
  return true;
}

function pushEventImpl(name: string, params?: GtmParams): void {
  if (typeof name !== 'string' || name === '') {
    if (isDev()) warnOnce('pushEvent needs a non empty event name.');
    return;
  }
  // `event` goes last so a stray `event` key in params cannot rename the event.
  push({ ...params, event: name });
}

/**
 * Sends a custom event to the data layer: `{ event: name, ...params }`.
 * Safe to call before GTM has loaded and during server rendering (no-op there).
 *
 * @param name The event name. It is what a Custom Event trigger in GTM matches.
 * @param params Any extra keys. Read them in GTM with Data Layer Variables.
 * @example
 * pushEvent('sign_up', { method: 'email' });
 */
export const pushEvent = pushEventImpl as PushEvent<GtmEventMap>;

/**
 * Pushes a raw object to the data layer, with no event name added.
 * Use it to set values that later tags read, for example the user id.
 *
 * @param data The object to push.
 * @example
 * pushData({ user_id: 'u_123', plan: 'pro' });
 */
export function pushData(data: GtmParams): void {
  if (data === null || typeof data !== 'object') return;
  push(data);
}

/**
 * Builds a `gtag()` style command.
 * Consent commands only work when the real `arguments` object is pushed, not an array,
 * which is why this is a classic function and not an arrow function.
 */
export function gtagCommand(..._args: unknown[]): IArguments {
  // eslint-disable-next-line prefer-rest-params
  return arguments;
}

/**
 * Sends a Consent Mode v2 update, for example after the visitor answered your cookie
 * banner. Same as `gtag('consent', 'update', {...})`.
 *
 * @param consent The signals that changed.
 * @example
 * setConsent({ analytics_storage: 'granted', ad_storage: 'denied' });
 */
export function setConsent(consent: ConsentState): void {
  push(gtagCommand('consent', 'update', { ...consent }));
}

/** Builds the `consent default` command that init pushes before `gtm.start`. */
export function consentDefaultCommand(consent: ConsentDefault): IArguments {
  return gtagCommand('consent', 'default', { ...consent });
}
