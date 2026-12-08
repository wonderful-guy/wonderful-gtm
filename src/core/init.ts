/**
 * wonderful-gtm · start up (data layer, gtm.start, script tag, listeners) and tear down
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { consentDefaultCommand, ensureDataLayer, writeNow } from './datalayer';
import { attachFormListeners } from './forms';
import { attachHistoryListener, markPageSeen, trackPageView } from './pageview';
import { clearState, DEFAULTS, defined, getState, warnOnce, type GtmState, type ResolvedOptions } from './state';
import type { GtmOptions } from './types';
import { describeBadGtmId, gtmScriptUrl } from './url';

const SCRIPT_MARK = 'data-wonderful-gtm';

function resolveOptions(options: GtmOptions): ResolvedOptions {
  return { ...DEFAULTS, ...defined(options) } as ResolvedOptions;
}

/**
 * Stores options without starting anything. `<GtmProvider>` calls it on every render so
 * that changed props (event name, params, debug) apply to the next event.
 *
 * @param options The same options `initGtm` takes.
 */
export function configureGtm(options: GtmOptions): void {
  const state = getState();
  if (state) state.base = resolveOptions(options);
}

/** Is a gtm.js script for this container already in the page (ours or the site's own)? */
function scriptPresent(gtmId: string): boolean {
  return Array.from(document.scripts).some((script) => {
    const src = script.getAttribute('src') || '';
    return script.getAttribute(SCRIPT_MARK) === gtmId || src.includes(`id=${gtmId}`);
  });
}

/** Pushes consent defaults and `gtm.start`, then adds the script tag. Once per container. */
function loadContainer(state: GtmState, options: ResolvedOptions): void {
  const layer = options.dataLayerName;

  // Consent defaults must sit in the data layer before gtm.js reads it.
  if (options.defaultConsent && !state.consentDone.has(layer)) {
    state.consentDone.add(layer);
    writeNow(state, consentDefaultCommand(options.defaultConsent));
  }

  if (!options.injectScript) return; // the page loads GTM itself

  const problem = describeBadGtmId(options.gtmId);
  if (problem) {
    warnOnce(`${problem} GTM was not loaded. Events still go to window.${layer}.`);
    return;
  }

  const key = `${options.gtmId}|${layer}`;
  if (state.containers.has(key)) return; // StrictMode second run, or a second provider
  state.containers.add(key);

  if (scriptPresent(options.gtmId)) {
    warnOnce(
      `A gtm.js script for ${options.gtmId} is already on the page, so a second one was not added. ` +
        'Pass injectScript={false} if the HTML already contains the GTM snippet.',
    );
    return;
  }

  writeNow(state, { 'gtm.start': Date.now(), event: 'gtm.js' });

  const script = document.createElement('script');
  script.async = true;
  script.src = gtmScriptUrl(options);
  script.setAttribute(SCRIPT_MARK, options.gtmId);
  if (options.nonce) {
    script.nonce = options.nonce;
    script.setAttribute('nonce', options.nonce);
  }
  document.head.appendChild(script);
}

/**
 * Starts Google Tag Manager without React. `<GtmProvider>` calls this for you.
 *
 * What happens, in order:
 *
 * ```
 *   1. window.dataLayer = window.dataLayer || []
 *   2. push consent defaults              (only with `defaultConsent`)
 *   3. push { 'gtm.start': now, event: 'gtm.js' }
 *   4. add <script async src=".../gtm.js?id=GTM-XXXX"> to <head>   (once per container)
 *   5. push events that were sent before this call, in their original order
 *   6. attach the delegated submit listener and, if asked, the History listener
 * ```
 *
 * Calling it again with the same container is safe: nothing is added twice.
 *
 * @param options Container id and settings. See `GtmOptions`.
 * @returns A function that removes the listeners. The script tag and the data layer
 *   stay, because GTM cannot be unloaded from a page.
 * @example
 * import { initGtm } from 'wonderful-gtm/core';
 *
 * const stop = initGtm({ gtmId: 'GTM-ABC1234', formEvent: 'lead_form' });
 */
export function initGtm(options: GtmOptions): () => void {
  const state = getState();
  if (!state) return () => {}; // server render

  const resolved = resolveOptions(options);
  state.base = resolved;

  if (!resolved.enabled) {
    // Off means off: drop what was waiting, so nothing from before consent leaks out later.
    state.status = 'off';
    state.queue = [];
    return () => {};
  }

  ensureDataLayer(resolved.dataLayerName);
  loadContainer(state, resolved);

  state.status = 'on';
  const waiting = state.queue;
  state.queue = [];
  for (const item of waiting) writeNow(state, item);

  // Listeners are shared and counted, so two providers still mean one listener.
  state.listenerCount += 1;
  if (!state.detachListeners) state.detachListeners = attachFormListeners();

  const wantsHistory = resolved.trackPageViews;
  if (wantsHistory) {
    state.historyCount += 1;
    if (!state.detachHistory) {
      state.detachHistory = attachHistoryListener();
      if (resolved.trackInitialPageView) trackPageView();
      else if (state.lastPage === null) markPageSeen();
    }
  }

  let stopped = false;
  return () => {
    if (stopped) return; // calling the clean up twice must not unbalance the counters
    stopped = true;
    const current = getState();
    if (!current || current !== state) return;
    current.listenerCount = Math.max(0, current.listenerCount - 1);
    if (current.listenerCount === 0 && current.detachListeners) {
      current.detachListeners();
      current.detachListeners = null;
    }
    if (wantsHistory) {
      current.historyCount = Math.max(0, current.historyCount - 1);
      if (current.historyCount === 0 && current.detachHistory) {
        current.detachHistory();
        current.detachHistory = null;
      }
    }
  };
}

/**
 * Puts the library back to its starting point: listeners removed, History API restored,
 * state cleared, script tags added by the library removed. Meant for tests.
 * It cannot undo what gtm.js itself did after it loaded.
 *
 * @param options `clearDataLayer` also empties the data layer array (default `true`).
 * @example
 * afterEach(() => resetGtm());
 */
export function resetGtm(options: { clearDataLayer?: boolean } = {}): void {
  const state = getState();
  if (!state) return;
  state.detachListeners?.();
  state.detachHistory?.();
  document.querySelectorAll(`script[${SCRIPT_MARK}]`).forEach((script) => script.remove());
  if (options.clearDataLayer !== false) {
    const layer = (window as unknown as Record<string, unknown>)[state.base.dataLayerName];
    if (Array.isArray(layer)) layer.length = 0;
  }
  clearState();
}
