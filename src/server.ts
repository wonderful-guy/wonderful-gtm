/**
 * wonderful-gtm · server-safe entry (`wonderful-gtm/server`), no hooks and no DOM
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 *
 * Import from here inside React Server Components. The main entry is a client module.
 */
export { GtmNoScript } from './react/GtmNoScript';
export type { GtmNoScriptProps } from './react/GtmNoScript';
export { isValidGtmId, gtmScriptUrl, gtmNoScriptUrl, sanitizeUrl } from './core/url';
export type { GtmUrlOptions } from './core/url';
