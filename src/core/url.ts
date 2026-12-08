/**
 * wonderful-gtm · pure URL helpers (container id check, script URLs, URL clean up)
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 *
 * Nothing in this file touches `window` or `document`, so it is safe on the server.
 */

const DEFAULT_ORIGIN = 'https://www.googletagmanager.com';

/** Options that decide where GTM is loaded from. */
export interface GtmUrlOptions {
  gtmId: string;
  dataLayerName?: string;
  auth?: string;
  preview?: string;
  scriptUrl?: string;
}

/**
 * Checks the shape of a GTM container id: `GTM-` followed by capital letters and digits.
 *
 * @param id The value to check.
 * @returns `true` when it looks like a container id.
 * @example
 * isValidGtmId('GTM-ABC1234'); // true
 * isValidGtmId('G-ABC1234');   // false, that is a GA4 measurement id
 */
export function isValidGtmId(id: unknown): id is string {
  return typeof id === 'string' && /^GTM-[A-Z0-9]{4,12}$/.test(id);
}

/**
 * Explains what is wrong with a container id, for the development warning.
 * Returns `null` when the id is fine.
 */
export function describeBadGtmId(id: unknown): string | null {
  if (isValidGtmId(id)) return null;
  if (typeof id !== 'string' || id.trim() === '') {
    return 'gtmId is missing. Pass your container id, for example gtmId="GTM-ABC1234".';
  }
  if (isValidGtmId(id.trim().toUpperCase())) {
    return `gtmId "${id}" has stray spaces or lower case letters. Use "${id.trim().toUpperCase()}".`;
  }
  if (/^(G|AW|UA|DC)-/i.test(id.trim())) {
    return `gtmId "${id}" is a Google tag or Analytics id, not a Tag Manager container id. A container id starts with "GTM-". Find it in the top bar of tagmanager.google.com.`;
  }
  return `gtmId "${id}" is not a valid container id. It must look like "GTM-ABC1234".`;
}

function trimSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function query(options: GtmUrlOptions, withLayer: boolean): string {
  const parts = [`id=${encodeURIComponent(options.gtmId)}`];
  if (withLayer && options.dataLayerName && options.dataLayerName !== 'dataLayer') {
    parts.push(`l=${encodeURIComponent(options.dataLayerName)}`);
  }
  // A GTM environment needs all three params, the same ones the GTM snippet uses.
  if (options.auth) parts.push(`gtm_auth=${encodeURIComponent(options.auth)}`);
  if (options.preview) parts.push(`gtm_preview=${encodeURIComponent(options.preview)}`);
  if (options.auth || options.preview) parts.push('gtm_cookies_win=x');
  return parts.join('&');
}

/**
 * Builds the URL of gtm.js.
 *
 * @param options Container id plus optional data layer name, environment and host.
 * @returns The script URL.
 * @example
 * gtmScriptUrl({ gtmId: 'GTM-ABC1234' });
 * // 'https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234'
 */
export function gtmScriptUrl(options: GtmUrlOptions): string {
  const base = trimSlash(options.scriptUrl || DEFAULT_ORIGIN);
  // A full path to a script (custom loader on a tagging server) is used as given.
  const file = /\.js$/i.test(base) ? base : `${base}/gtm.js`;
  return `${file}?${query(options, true)}`;
}

/**
 * Builds the URL of the noscript iframe (`ns.html`).
 *
 * @param options Container id plus optional environment and host.
 * @returns The iframe URL.
 * @example
 * gtmNoScriptUrl({ gtmId: 'GTM-ABC1234' });
 * // 'https://www.googletagmanager.com/ns.html?id=GTM-ABC1234'
 */
export function gtmNoScriptUrl(options: GtmUrlOptions): string {
  let base = trimSlash(options.scriptUrl || DEFAULT_ORIGIN);
  if (/\.js$/i.test(base)) base = base.replace(/\/[^/]*$/, '');
  return `${base}/ns.html?${query(options, false)}`;
}

/** Query param names that often carry secrets or personal data. Matched as substrings. */
const SENSITIVE_QUERY = /token|secret|passw|pwd|auth|session|signature|api[-_]?key|access[-_]?key|e-?mail|phone|ssn|jwt|otp|card|cvv|iban/i;
/** Short names that are only sensitive as a whole word (`code` is the OAuth code). */
const SENSITIVE_QUERY_EXACT = new Set(['code', 'key', 'sig', 'sid', 'state', 'hash', 'pass', 'user', 'username', 'name']);

/**
 * Removes the parts of a URL that should not reach analytics.
 *
 * ```
 * in   https://user:pw@shop.com/reset?token=abc&utm_source=mail&email=a%40b.co#access_token=x
 * out  https://shop.com/reset?utm_source=mail
 *      └ credentials gone   └ token, email gone             └ hash with key=value gone
 * ```
 *
 * @param href The URL to clean. Relative URLs need `base`.
 * @param extraParams More query param names to remove.
 * @param base Base URL for relative input.
 * @returns The cleaned URL, or the input without query and hash when it cannot be parsed.
 * @example
 * sanitizeUrl('https://a.com/x?token=1&page=2'); // 'https://a.com/x?page=2'
 */
export function sanitizeUrl(href: string, extraParams: readonly string[] = [], base?: string): string {
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return href.split(/[?#]/)[0] ?? '';
  }
  url.username = '';
  url.password = '';
  const extra = new Set(extraParams.map((name) => name.toLowerCase()));
  for (const name of Array.from(new Set(url.searchParams.keys()))) {
    const lower = name.toLowerCase();
    const values = url.searchParams.getAll(name);
    const looksPersonal = values.some((value) => value.includes('@'));
    if (SENSITIVE_QUERY.test(name) || SENSITIVE_QUERY_EXACT.has(lower) || extra.has(lower) || looksPersonal) {
      url.searchParams.delete(name);
    }
  }
  // A plain hash is routing or an anchor. A hash with key=value pairs may hold tokens.
  if (url.hash.includes('=')) url.hash = '';
  return url.toString();
}

/**
 * Returns a URL without query string, hash and credentials. Used for `form_action`.
 *
 * @example
 * stripQuery('https://a.com/send?x=1#top'); // 'https://a.com/send'
 */
export function stripQuery(href: string, base?: string): string {
  try {
    const url = new URL(href, base);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return href.split(/[?#]/)[0] ?? '';
  }
}
